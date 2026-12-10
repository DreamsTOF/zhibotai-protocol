// 注释扫描与稳定指纹：六条「靠人读注释」的门禁共用这一层，避免各自实现一套前缀规则。
import path from 'node:path'

/** 各扩展名的注释前缀（长前缀在前：/// 先于 //）。 */
export function commentPrefixes(ext) {
  switch (ext) {
    case 'ts':
    case 'tsx':
    case 'mts':
    case 'cts':
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
    case 'vue':
    case 'css':
      return ['///', '//!', '//', '/*', '*']
    case 'sh':
    case 'ps1':
      return ['#']
    default:
      return []
  }
}

function extOf(file) {
  const base = file.split('/').pop() ?? file
  const dot = base.lastIndexOf('.')
  return dot < 0 ? '' : base.slice(dot + 1)
}

/** 该文件里每一行注释：(行号 1 起, 前缀后的正文)。非注释行不返回。 */
export function commentLines(file, text) {
  const prefixes = commentPrefixes(extOf(file))
  if (prefixes.length === 0) return []
  const out = []
  text.split('\n').forEach((raw, index) => {
    const trimmed = raw.trimStart()
    const prefix = prefixes.find((p) => trimmed.startsWith(p))
    if (prefix) out.push({ line: index + 1, body: trimmed.slice(prefix.length).trimStart() })
  })
  return out
}

/** 连续注释行构成的注释块（只合并相邻行号）。 */
export function commentBlocks(file, text) {
  const blocks = []
  for (const { line, body } of commentLines(file, text)) {
    const last = blocks[blocks.length - 1]
    if (last && line === last.end + 1) {
      last.end = line
      last.lines.push(body)
    } else {
      blocks.push({ start: line, end: line, lines: [body] })
    }
  }
  return blocks
}

/** 折叠空白：逐字重复 / 基线键都基于它，避免缩进差异让键漂移。 */
export function normalized(text) {
  return text.split(/\s+/).filter(Boolean).join(' ')
}

/**
 * 稳定指纹（FNV-1a 64）。基线入库必须跨机器、跨 Node 版本稳定，
 * 因此不用任何带随机种子或实现未定义的哈希。
 */
export function fingerprint(text) {
  let hash = 0xcbf29ce484222325n
  const prime = 0x100000001b3n
  const mask = 0xffffffffffffffffn
  for (const byte of Buffer.from(text, 'utf8')) {
    hash ^= BigInt(byte)
    hash = (hash * prime) & mask
  }
  return hash.toString(16).padStart(16, '0')
}

/** 报错用的 root 相对 posix 路径。 */
export function displayPath(file) {
  return file.split(path.sep).join('/').replace(/^\.\//, '')
}
