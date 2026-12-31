// 构建后处理：把 dist 里相对导入/导出的无扩展名说明符补成 .js（ESM 运行时要求显式扩展名）。
// why 不手写 .js 进源码：src 的相对导入保持与历史一致，测试与类型检查不用为构建形态让步。
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const distDir = fileURLToPath(new URL('../dist/', import.meta.url))
const SPEC_RE = /((?:from|import)\s*\(?\s*['"])(\.[^'"]+)(['"])/g

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}

function fixSpecifier(spec) {
  if (/\.[a-z0-9]+$/i.test(spec)) return spec
  return spec + '.js'
}

let changed = 0
for (const file of walk(distDir)) {
  if (!file.endsWith('.js') && !file.endsWith('.d.ts')) continue
  const before = readFileSync(file, 'utf8')
  const after = before.replace(SPEC_RE, (_m, head, spec, tail) => head + fixSpecifier(spec) + tail)
  if (after !== before) { writeFileSync(file, after); changed += 1 }
}
console.log('[fix-esm-extensions] 处理 ' + changed + ' 个产物文件')