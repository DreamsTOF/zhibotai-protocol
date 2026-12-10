// TypeScript 解析的薄封装：只在需要 AST 的门禁里按需加载 typescript（node_modules 已有）。
let cachedTs = null

/** 懒加载 typescript（CJS 默认导出经 ESM interop）。 */
export async function loadTs() {
  if (!cachedTs) {
    const mod = await import('typescript')
    cachedTs = mod.default ?? mod
  }
  return cachedTs
}

/** 把一段源码解析成 SourceFile（出错也返回带 parseDiagnostics 的树，调用方自行判断）。 */
export async function parseSource(text, filename = 'file.ts') {
  const ts = await loadTs()
  return ts.createSourceFile(filename, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
}

/** 从 .vue 单文件组件里取出 <script> 正文（无 script 返回空串）。 */
export function extractVueScript(text) {
  const match = text.match(/<script[^>]*>([\s\S]*?)<\/script>/i)
  return match ? match[1] : ''
}

/** 用正则抽取 import / export-from 的模块说明符（覆盖静态与动态 import；不做完整 AST，够门禁用）。 */
export function importSpecifiers(text) {
  const specs = new Set()
  const patterns = [
    /\bimport\s[^'"]*?from\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bexport\s[^'"]*?from\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ]
  for (const re of patterns) {
    let m
    while ((m = re.exec(text)) !== null) specs.add(m[1])
  }
  return [...specs]
}
