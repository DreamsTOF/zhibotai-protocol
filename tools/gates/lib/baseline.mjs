// 注释类门禁的基线比对：存量写进基线，新增 / 复制扩散 / 条目失效都必红。
import { fingerprint, normalized } from './scan.mjs'

const BASELINE_DIR = 'tools/gates/baselines'

/** 基线文件相对路径。 */
export function baselinePath(gate) {
  return `${BASELINE_DIR}/${gate}.txt`
}

/**
 * 解析基线：每行「键 <TAB> 次数 [<TAB> 理由]」，空行与 # 开头是注释。
 * why 次数必填：键只由内容决定，同一文件里出现 N 份相同注释会落同一个键；
 * 只记录「存在」会把「把坏注释复制一份」判成没变化——复制正是最常见的扩散方式。
 */
export function parseBaseline(text, rel) {
  const entries = new Map()
  text.split('\n').forEach((raw, index) => {
    const line = raw.replace(/\s+$/, '')
    if (line.trim() === '' || line.trimStart().startsWith('#')) return
    const [key, countField, ...reasonParts] = line.split('\t')
    const reason = reasonParts.join('\t').trim()
    if (!key || key.trim() === '') throw new Error(`${rel}:${index + 1}: 基线条目为空`)
    const count = Number(countField)
    if (!Number.isInteger(count) || count < 1) {
      throw new Error(`${rel}:${index + 1}: 必须写成「键<TAB>次数<TAB>理由」（次数为 ≥1 的整数）`)
    }
    if (entries.has(key)) {
      throw new Error(`${rel}:${index + 1}: 同一个键登记了两次（合并成一条并写总次数）：${key}`)
    }
    entries.set(key, { count, reason })
  })
  return entries
}

/** 读基线；缺失即报错（基线必须入库，先跑 <gate> --report 生成）。 */
export function readBaseline(ctx, gate) {
  const rel = baselinePath(gate)
  const text = ctx.readMaybe(rel)
  if (text === null) {
    throw new Error(`缺少基线文件 ${rel}：注释类门禁的基线必须入库（先跑「<子命令> --report」，再逐键登记）`)
  }
  return parseBaseline(text, rel)
}

/** 基线多重集比对：新违规 / 同键份数变多 / 份数变少 / 条目失效，全部报问题。 */
export function baselineProblems(gate, found, baseline) {
  const rel = baselinePath(gate)
  const grouped = new Map()
  for (const { key, location } of found) {
    const list = grouped.get(key) ?? []
    list.push(location)
    grouped.set(key, list)
  }
  const problems = []
  for (const [key, locations] of grouped) {
    const expected = baseline.get(key)?.count ?? 0
    if (locations.length > expected) {
      for (const location of locations.slice(expected)) {
        problems.push(`${location}: 未登记的重复出现（该键在 ${rel} 登记 ${expected} 份，当前 ${locations.length} 份）——复制注释同样要登记`)
      }
    } else if (locations.length < expected) {
      problems.push(`${rel}: 键 ${key} 登记 ${expected} 份，当前只有 ${locations.length} 份：请下调次数或删除条目`)
    }
  }
  for (const [key, entry] of baseline) {
    if (!grouped.has(key)) {
      problems.push(`${rel}: 键 ${key} 登记 ${entry.count} 份，当前 0 份（条目失效，请删除）`)
    }
  }
  return problems
}

/**
 * 基线闸口：report 模式只打印命中；否则比对基线。
 * found 元素形如 { key, location }。
 */
export function enforceBaseline(ctx, gate, found, options = {}) {
  const { report = false, requireReason = false } = options
  if (report) {
    const counts = new Map()
    for (const { key } of found) counts.set(key, (counts.get(key) ?? 0) + 1)
    console.log(`${gate}：命中 ${found.length} 条（${counts.size} 个键）`)
    for (const { key, location } of found) console.log(`${key}\t${counts.get(key)}\t${location}`)
    return { tolerated: found.length }
  }
  const baseline = readBaseline(ctx, gate)
  if (requireReason) {
    const missing = [...baseline.entries()].filter(([, entry]) => !entry.reason).map(([key]) => key)
    if (missing.length > 0) {
      throw new Error(`${gate}：基线条目必须写理由，缺失 ${missing.length} 条：\n  ${missing.join('\n  ')}`)
    }
  }
  const problems = baselineProblems(gate, found, baseline)
  return { tolerated: found.length, problems }
}

/** 由注释块正文生成基线键（文件 + 归一文本指纹）。 */
export function blockKey(file, blockLines) {
  return `${file}|${fingerprint(normalized(blockLines.join(' ')))}`
}
