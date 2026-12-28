// proto-codegen：.proto 真源与内联生成物逐字对账，且仓库内每个 proto 都在生成清单里。
// why 不再手抄 TARGETS：真源清单只存在于 tools/codegen/proto-text.mjs，门禁核目录与清单的差集，新增 proto 漏登记即红。
import { PROTO_DIR, PROTO_FILES, OUTPUT_FILE, renderProtoText } from '../../codegen/proto-text.mjs'

export const meta = {
  name: 'proto-codegen',
  description: '.proto 真源与 proto-text.ts 生成物逐字一致，且每个 proto 都在生成清单里',
  inCi: true,
  ciOrder: 67,
}

/** 顶层 message 名清单。 */
export function messagesOf(text) {
  const names = []
  const re = /^\s*message\s+([A-Za-z0-9_]+)/gm
  let m
  while ((m = re.exec(text)) !== null) names.push(m[1])
  return names
}

/** 由 proto 文件名派生主 message 名（SEND_GIFT_V2.proto -> SendGiftV2）：判据不另抄一份名字表。 */
export function primaryMessageOf(fileName) {
  return fileName
    .replace(/\.proto$/, '')
    .split('_')
    .filter((part) => part !== '')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join('')
}

/** 纯判据：目录里的 proto 与生成清单必须双向覆盖（漏登记、清单缺文件都报）。 */
export function coverageProblems(listed, present) {
  const listedSet = new Set(listed)
  const presentSet = new Set(present)
  const problems = []
  for (const file of present) if (!listedSet.has(file)) problems.push(file + ': 目录里有该 proto 却未登记进生成清单（tools/codegen/proto-text.mjs 的 PROTO_FILES）')
  for (const file of listed) if (!presentSet.has(file)) problems.push(file + ': 生成清单登记了但 ' + PROTO_DIR + ' 下没有该文件')
  return problems
}

/** 纯判据：生成物必须与真源渲染结果逐字相同。 */
export function generationProblems(actual, expected) {
  if (actual === null) return [OUTPUT_FILE + ': 生成物不存在（运行 node tools/codegen/proto-text.mjs）']
  if (actual !== expected) return [OUTPUT_FILE + ' 与 .proto 真源不一致（运行 node tools/codegen/proto-text.mjs 重新生成）']
  return []
}

export async function run(ctx) {
  const problems = []
  const notes = []
  const listed = PROTO_FILES.map(([, file]) => file)
  const present = ctx.listFiles(PROTO_DIR, { exts: ['proto'] }).map((file) => file.slice(file.lastIndexOf('/') + 1))
  problems.push(...coverageProblems(listed, present))
  const contents = new Map()
  for (const file of listed) {
    const text = ctx.readMaybe(PROTO_DIR + '/' + file)
    if (text === null) continue
    contents.set(file, text)
    const messages = new Set(messagesOf(text))
    const primary = primaryMessageOf(file)
    if (!messages.has(primary)) problems.push(file + ': 缺少主 message ' + primary + '（真源被裁剪？）')
    notes.push(file + ': ' + messages.size + ' 个顶层 message')
  }
  if (contents.size === listed.length && listed.length > 0) {
    const expected = renderProtoText(PROTO_FILES, (file) => contents.get(file))
    problems.push(...generationProblems(ctx.readMaybe(OUTPUT_FILE), expected))
    if (problems.length === 0) notes.push(OUTPUT_FILE + ' 与 ' + listed.length + ' 个 proto 真源逐字一致')
  }
  if (problems.length > 0) return { ok: false, problems, notes }
  return { ok: true, problems: [], notes, scanned: listed.length + contents.size }
}