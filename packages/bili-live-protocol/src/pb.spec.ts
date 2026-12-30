import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { decodeInteractWord, decodeOnlineRankV3, decodeSendGiftV2 } from './pb'

//
// 手工拼 wire 格式：与被测解码（protobufjs）独立，字段号取自 docs/reference/protocol/*.proto。
//
function varint(value: number): Buffer {
  const out: number[] = []
  let rest = BigInt(value)
  while (rest >= 0x80n) {
    out.push(Number((rest & 0x7fn) | 0x80n))
    rest >>= 7n
  }
  out.push(Number(rest))
  return Buffer.from(out)
}

function varintField(field: number, value: number): Buffer {
  return Buffer.concat([varint(field * 8), varint(value)])
}

function bytesField(field: number, payload: Buffer): Buffer {
  return Buffer.concat([varint(field * 8 + 2), varint(payload.length), payload])
}

function stringField(field: number, value: string): Buffer {
  return bytesField(field, Buffer.from(value, 'utf8'))
}

describe('SEND_GIFT_V2 解码', () => {
  it('uid / 昵称 / 礼物项 / 礼物图 / 件数都取自 proto 字段号', () => {
    const giftItem = Buffer.concat([
      varintField(1, 31036),
      stringField(2, '人气票'),
      varintField(3, 2),
      varintField(5, 100),
      varintField(7, 200),
      stringField(8, 'gold'),
      bytesField(35, stringField(1, 'https://i0.hdslb.com/gift.png')),
    ])
    const bytes = Buffer.concat([
      varintField(1, 42),
      stringField(2, '甲'),
      stringField(3, 'https://i0.hdslb.com/face.jpg'),
      varintField(5, 3),
      bytesField(8, varintField(5, 21)),
      bytesField(10, giftItem),
      bytesField(13, varintField(1, 8)),
    ])
    const decoded = decodeSendGiftV2(bytes)
    expect(decoded.uid).toBe('42')
    expect(decoded.uname).toBe('甲')
    expect(decoded.face).toBe('https://i0.hdslb.com/face.jpg')
    expect(decoded.guardLevel).toBe(3)
    expect(decoded.medalLevel).toBe(21)
    expect(decoded.wealthLevel).toBe(8)
    expect(decoded.gifts).toHaveLength(1)
    const item = decoded.gifts[0]
    expect(item?.giftId).toBe(31036)
    expect(item?.giftName).toBe('人气票')
    expect(item?.num).toBe(2)
    expect(item?.price).toBe(100)
    expect(item?.totalCoin).toBe(200)
    expect(item?.coinType).toBe('gold')
    expect(item?.giftImg).toBe('https://i0.hdslb.com/gift.png')
  })

  it('proto3 无 presence：num=0 与缺字段同形，一律按 1（绝不丢礼物）', () => {
    const giftItem = Buffer.concat([varintField(1, 7), varintField(3, 0)])
    const bytes = Buffer.concat([varintField(1, 1), bytesField(10, giftItem)])
    expect(decodeSendGiftV2(bytes).gifts[0]?.num).toBe(1)
  })

  it('礼物图按 img_basic → webp → img_gif 回落', () => {
    const onlyGif = Buffer.concat([varintField(1, 7), bytesField(35, stringField(5, 'https://x/g.gif'))])
    const onlyWebp = Buffer.concat([varintField(1, 7), bytesField(35, stringField(2, 'https://x/g.webp'))])
    expect(decodeSendGiftV2(Buffer.concat([varintField(1, 1), bytesField(10, onlyGif)])).gifts[0]?.giftImg).toBe(
      'https://x/g.gif',
    )
    expect(decodeSendGiftV2(Buffer.concat([varintField(1, 1), bytesField(10, onlyWebp)])).gifts[0]?.giftImg).toBe(
      'https://x/g.webp',
    )
  })

  it('坏字节抛显式错误（不是 panic、不是空对象）', () => {
    // 截断的 varint（两字节都是续位）必须显式失败，而不是悄悄返回空对象。
    expect(() => decodeSendGiftV2(Buffer.from([0xff, 0xff]))).toThrowError()
  })
})

describe('INTERACT_WORD_V2 解码', () => {
  it('msg_type / 时间戳 / 粉丝牌归属 / 舰长等级四处回落', () => {
    const fansMedal = Buffer.concat([
      varintField(1, 424242),
      varintField(2, 21),
      varintField(9, 3),
      varintField(12, 1844416791),
    ])
    const base = stringField(2, 'https://i0.hdslb.com/avatar.jpg')
    const uinfo = Buffer.concat([varintField(1, 12345), bytesField(2, base)])
    const bytes = Buffer.concat([
      varintField(1, 12345),
      stringField(2, '进场的'),
      varintField(5, 2),
      varintField(7, 1_600_000_000),
      bytesField(9, fansMedal),
      bytesField(22, uinfo),
    ])
    const decoded = decodeInteractWord(bytes)
    expect(decoded.uid).toBe('12345')
    expect(decoded.uname).toBe('进场的')
    expect(decoded.msgType).toBe(2)
    expect(decoded.timestamp).toBe(1_600_000_000)
    expect(decoded.face).toBe('https://i0.hdslb.com/avatar.jpg')
    expect(decoded.fansMedalTargetId).toBe('424242')
    expect(decoded.fansMedalRoomId).toBe(1844416791)
    expect(decoded.guardLevel).toBe(3)
  })

  it('顶层 privilege_type 优先于 uinfo.guard（多份同义快照）', () => {
    const uinfo = bytesField(6, varintField(1, 2))
    const bytes = Buffer.concat([varintField(1, 9), varintField(16, 1), bytesField(22, uinfo)])
    expect(decodeInteractWord(bytes).guardLevel).toBe(1)
  })
})

describe('ONLINE_RANK_V3 解码', () => {
  it('rank_type / online_list / 榜单项(uid/face/score/uname/rank/guard_level/uinfo) 全取自 proto 字段号', () => {
    const base = Buffer.concat([stringField(1, '话话'), stringField(2, 'https://i0.hdslb.com/f.jpg')])
    const medal = Buffer.concat([stringField(1, '牌子'), varintField(2, 21), varintField(6, 16777215), varintField(11, 3)])
    const uinfo = Buffer.concat([varintField(1, 7), bytesField(2, base), bytesField(3, medal), bytesField(4, varintField(1, 8))])
    const item = Buffer.concat([
      varintField(1, 7),
      stringField(2, 'https://i0.hdslb.com/f.jpg'),
      stringField(3, '520'),
      stringField(4, '话话'),
      varintField(5, 1),
      varintField(6, 3),
      bytesField(8, uinfo),
    ])
    const bytes = Buffer.concat([stringField(1, 'online_rank'), bytesField(3, item)])
    const decoded = decodeOnlineRankV3(bytes)
    expect(decoded.rankType).toBe('online_rank')
    expect(decoded.users).toHaveLength(1)
    const user = decoded.users[0]
    expect(user?.uid).toBe('7')
    expect(user?.uname).toBe('话话')
    expect(user?.face).toBe('https://i0.hdslb.com/f.jpg')
    expect(user?.score).toBe('520')
    expect(user?.rank).toBe(1)
    expect(user?.guardLevel).toBe(3)
    expect(user?.medalLevel).toBe(21)
    expect(user?.medalName).toBe('牌子')
    expect(user?.medalColor).toBe(16777215)
    expect(user?.medalGuardLevel).toBe(3)
    expect(user?.wealthLevel).toBe(8)
  })

  it('list(2) 为空时回落 online_list(3)；两个都空给空数组', () => {
    const item = Buffer.concat([varintField(1, 1), stringField(4, '甲'), varintField(5, 1)])
    expect(decodeOnlineRankV3(Buffer.concat([stringField(1, 'online_rank'), bytesField(2, item)])).users).toHaveLength(1)
    expect(decodeOnlineRankV3(stringField(1, 'online_rank')).users).toHaveLength(0)
  })

  it('真实抓包帧（docs/reference/protocol/fixtures）解出榜单，score 保持字符串', () => {
    const file = fileURLToPath(new URL('../../../docs/reference/protocol/fixtures/online-rank-v3.sample.hex', import.meta.url))
    expect(existsSync(file), file).toBe(true)
    const decoded = decodeOnlineRankV3(Buffer.from(readFileSync(file, 'utf8').trim(), 'hex'))
    expect(decoded.rankType).toBe('online_rank')
    expect(decoded.users).toHaveLength(7)
    expect(decoded.users[0]?.uname).toBe('话话的杯贝')
    expect(decoded.users[0]?.score).toBe('520')
    expect(decoded.users[0]?.guardLevel).toBe(3)
    expect(decoded.users[1]?.rank).toBe(2)
  })

  it('坏字节抛显式错误', () => {
    expect(() => decodeOnlineRankV3(Buffer.from([0xff, 0xff]))).toThrowError()
  })
})

describe('medal.is_light(ed) 的 int64 Long 转布尔', () => {
  it('SEND_GIFT_V2 的 medal.is_lighted 正确转布尔，缺省为 null', () => {
    const lit = decodeSendGiftV2(Buffer.concat([varintField(1, 42), bytesField(8, Buffer.concat([varintField(5, 5), varintField(11, 1)]))]))
    expect(lit.medalIsLight).toBe(true)
    const unlit = decodeSendGiftV2(Buffer.concat([varintField(1, 42), bytesField(8, Buffer.concat([varintField(5, 5), varintField(11, 0)]))]))
    expect(unlit.medalIsLight).toBe(false)
    const absent = decodeSendGiftV2(Buffer.concat([varintField(1, 42), bytesField(8, varintField(5, 5))]))
    expect(absent.medalIsLight).toBeNull()
  })

  it('INTERACT_WORD_V2 的 uinfo.medal.is_light 正确转布尔，缺省为 null', () => {
    const medal = (light?: number) => Buffer.concat([stringField(1, '牌'), varintField(2, 5), ...(light === undefined ? [] : [varintField(9, light)])])
    const bytesWith = (m: Buffer) => Buffer.concat([varintField(1, 9), stringField(2, '乙'), varintField(5, 1), bytesField(22, bytesField(3, m))])
    expect(decodeInteractWord(bytesWith(medal(1))).medalIsLight).toBe(true)
    expect(decodeInteractWord(bytesWith(medal(0))).medalIsLight).toBe(false)
    expect(decodeInteractWord(bytesWith(medal())).medalIsLight).toBeNull()
  })
})