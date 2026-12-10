// proto-codegen：.proto 真源存在且覆盖预期 message。新栈编解码目标改由 TS 插件实现（生成物由该工作线负责），
// 本门禁守住「真源不被裁剪」这一前提。
export const meta = {
  name: 'proto-codegen',
  description: '.proto 真源存在且覆盖预期顶层 message（裁剪即红）',
  inCi: true,
  ciOrder: 67,
}

const TARGETS = [
  { proto: 'docs/reference/protocol/SEND_GIFT_V2.proto', required: ['SendGiftV2'] },
  { proto: 'docs/reference/protocol/INTERACT_WORD_V2.proto', required: ['InteractWordV2'] },
]

/** 顶层 message 名清单。 */
export function messagesOf(text) {
  const names = []
  const re = /^\s*message\s+([A-Za-z0-9_]+)/gm
  let m
  while ((m = re.exec(text)) !== null) names.push(m[1])
  return names
}

export async function run(ctx) {
  const problems = []
  const notes = []
  for (const target of TARGETS) {
    const text = ctx.readMaybe(target.proto)
    if (text === null) {
      problems.push('缺少 proto 真源 ' + target.proto)
      continue
    }
    const messages = new Set(messagesOf(text))
    for (const required of target.required) {
      if (!messages.has(required)) problems.push(target.proto + ': 缺少预期 message ' + required + '（真源被裁剪？）')
    }
    notes.push(target.proto + ': ' + messages.size + ' 个顶层 message')
  }
  notes.push('生成物（TS 解码类型）由对应插件工作线产出，本门禁只守真源完整性')
  if (problems.length > 0) return { ok: false, problems, notes }
  return { ok: true, problems: [], notes }
}
