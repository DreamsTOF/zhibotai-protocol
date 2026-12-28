import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { INTERACT_WORD_V2_PROTO, ONLINE_RANK_V3_PROTO, SEND_GIFT_V2_PROTO } from './proto-text'

// 内联 proto 是 docs 真源的本地副本：漂移会让字段号对不上，这里逐字对账。
const PROTO_DIR = fileURLToPath(new URL('../../../docs/reference/protocol/', import.meta.url))

describe('内联 proto 与真源一致', () => {
  it('SEND_GIFT_V2.proto 与内联常量逐字相同', () => {
    const file = PROTO_DIR + 'SEND_GIFT_V2.proto'
    expect(existsSync(file), file).toBe(true)
    expect(SEND_GIFT_V2_PROTO).toBe(readFileSync(file, 'utf8'))
  })

  it('INTERACT_WORD_V2.proto 与内联常量逐字相同', () => {
    const file = PROTO_DIR + 'INTERACT_WORD_V2.proto'
    expect(existsSync(file), file).toBe(true)
    expect(INTERACT_WORD_V2_PROTO).toBe(readFileSync(file, 'utf8'))
  })

  it('ONLINE_RANK_V3.proto 与内联常量逐字相同', () => {
    const file = PROTO_DIR + 'ONLINE_RANK_V3.proto'
    expect(existsSync(file), file).toBe(true)
    expect(ONLINE_RANK_V3_PROTO).toBe(readFileSync(file, 'utf8'))
  })
})
