// 门禁编排入口（纯 JavaScript，Node 直接运行，无构建步骤）。
//
// 子命令清单不手写：`gates` 现场 import 每个门禁模块并读取其 meta，"谁在守什么、是否在 ci 内"
// 永远与模块同源。每条门禁一个子命令，`ci` 按各模块自报的 ciOrder 顺序跑 inCi 门禁。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createContext } from './lib/context.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '../..')
const GATES_DIR = path.join(HERE, 'gates')

/** 反射门禁目录：排除 .spec.mjs 与下划线开头的共享模块。 */
async function loadGates() {
  const files = fs
    .readdirSync(GATES_DIR)
    .filter((name) => name.endsWith('.mjs') && !name.endsWith('.spec.mjs') && !name.startsWith('_'))
    .sort()
  const gates = []
  for (const file of files) {
    const modulePath = path.join(GATES_DIR, file)
    let mod
    try {
      mod = await import(pathToFileURL(modulePath))
    } catch (error) {
      throw new Error(`加载门禁模块 ${file} 失败: ${error instanceof Error ? error.message : String(error)}`)
    }
    const meta = mod.meta
    if (!meta || typeof meta !== 'object') throw new Error(`门禁 ${file} 缺少导出 meta`)
    if (typeof meta.name !== 'string' || meta.name === '') throw new Error(`门禁 ${file} 的 meta.name 非法`)
    if (typeof meta.description !== 'string') throw new Error(`门禁 ${file} 的 meta.description 缺失`)
    if (typeof meta.inCi !== 'boolean') throw new Error(`门禁 ${file} 的 meta.inCi 必须是布尔`)
    if (typeof mod.run !== 'function') throw new Error(`门禁 ${file} 缺少导出函数 run(ctx)`)
    const expected = file.replace(/\.mjs$/, '')
    if (meta.name !== expected) throw new Error(`门禁 ${file} 的 meta.name(${meta.name}) 必须与文件名一致`)
    gates.push({ meta, run: mod.run, file })
  }
  return gates
}

/** 规范化单次运行结果：run 允许返回 {ok, problems, notes}，也允许直接抛错。 */
async function runOne(gate, ctx) {
  try {
    const result = (await gate.run(ctx)) ?? {}
    const problems = Array.isArray(result.problems) ? result.problems : []
    const notes = Array.isArray(result.notes) ? result.notes : []
    const scanned = typeof result.scanned === 'number' ? result.scanned : null
    if (problems.length === 0) {
      if (scanned === null) problems.push('门禁未上报 scanned 扫描面计数（无法证明判据非空转）')
      else if (scanned <= 0) problems.push('扫描面为空（scanned=' + scanned + '）：判据可能已与代码脱节')
    }
    const ok = result.ok ?? problems.length === 0
    return { ok: ok && problems.length === 0, problems, notes }
  } catch (error) {
    return { ok: false, problems: [error instanceof Error ? error.message : String(error)], notes: [] }
  }
}

function printResult(name, result) {
  const head = result.ok ? `门禁 ${name}: OK` : `门禁 ${name}: FAIL`
  console.log(head)
  for (const note of result.notes) console.log(`  · ${note}`)
  for (const problem of result.problems) console.log(`  ✗ ${problem}`)
}

/** 子命令 gates：现场反射自述表。 */
async function commandGates(gates) {
  const rows = gates
    .slice()
    .sort((a, b) => (a.meta.ciOrder ?? 999) - (b.meta.ciOrder ?? 999) || a.meta.name.localeCompare(b.meta.name))
  console.log('门禁自述表（现场反射自 gates/ 目录，唯一权威清单）')
  console.log('名称'.padEnd(20) + 'ci'.padEnd(6) + '说明')
  console.log('-'.repeat(72))
  for (const gate of rows) {
    const ci = gate.meta.inCi ? 'yes' : '-'
    console.log(gate.meta.name.padEnd(20) + ci.padEnd(6) + gate.meta.description)
  }
  const inCi = gates.filter((g) => g.meta.inCi).length
  console.log('-'.repeat(72))
  console.log(`共 ${gates.length} 条门禁，其中 ${inCi} 条在 ci 内。`)
  return 0
}

/** 子命令 ci：按 ciOrder 顺序跑全部 inCi 门禁，任一失败即非零退出。 */
async function commandCi(gates, ctx) {
  const selected = gates
    .filter((g) => g.meta.inCi)
    .sort((a, b) => (a.meta.ciOrder ?? 999) - (b.meta.ciOrder ?? 999) || a.meta.name.localeCompare(b.meta.name))
  const failures = []
  for (const gate of selected) {
    const result = await runOne(gate, ctx)
    printResult(gate.meta.name, result)
    if (!result.ok) failures.push(gate.meta.name)
  }
  console.log('='.repeat(72))
  if (failures.length === 0) {
    console.log(`ci 通过：${selected.length} 条门禁全绿`)
    return 0
  }
  console.log(`ci 失败：${failures.length}/${selected.length} 条门禁红 -> ${failures.join(', ')}`)
  return 1
}

async function main() {
  const rawArgs = process.argv.slice(2)
  const sub = rawArgs[0] ?? 'ci'
  const gateArgs = rawArgs.slice(1)
  const gates = await loadGates()

  if (sub === 'gates' || sub === '--help' || sub === '-h') return commandGates(gates)

  // ci 里文档门禁走 --check（只比对不写盘），与旧仓 `run_docs(&[CHECK_FLAG])` 一致。
  const effectiveArgs = sub === 'ci' ? [...gateArgs, '--check'] : gateArgs
  const ctx = createContext({ root: REPO_ROOT, args: effectiveArgs })

  if (sub === 'ci') return commandCi(gates, ctx)

  const gate = gates.find((g) => g.meta.name === sub)
  if (!gate) {
    console.error(`未知子命令: ${sub}`)
    console.error('可用子命令：' + gates.map((g) => g.meta.name).join(', ') + ', gates, ci')
    return 2
  }
  const result = await runOne(gate, ctx)
  printResult(gate.meta.name, result)
  return result.ok ? 0 : 1
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error('门禁编排器崩溃:', error instanceof Error ? error.stack ?? error.message : String(error))
    process.exit(3)
  })