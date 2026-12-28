import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import protobuf from 'protobufjs'
import { describe, expect, it } from 'vitest'
import { decodeInteractWord, decodeOnlineRankV3, decodeSendGiftV2 } from './pb'
import { INTERACT_WORD_V2_PROTO, ONLINE_RANK_V3_PROTO, SEND_GIFT_V2_PROTO } from './proto-text'

// 用 protobufjs 按 .proto 原文编码输入：与解码器共用 schema，但不手写字段号。
function encode(proto: string, typeName: string, value: Record<string, unknown>): Uint8Array {
  const root = new protobuf.Root()
  root.resolvePath = (_origin: string, target: string) => target
  const type = protobuf.parse(proto, root, { keepCase: true }).root.lookupType(typeName)
  return type.encode(type.fromObject(value)).finish()
}

const encodeGift = (value: Record<string, unknown>): Uint8Array => encode(SEND_GIFT_V2_PROTO, 'SendGiftV2', value)
const encodeInteract = (value: Record<string, unknown>): Uint8Array => encode(INTERACT_WORD_V2_PROTO, 'InteractWordV2', value)
const encodeOnlineRank = (value: Record<string, unknown>): Uint8Array => encode(ONLINE_RANK_V3_PROTO, 'OnlineRankV3', value)

describe('SEND_GIFT_V2 解码', () => {
  it('uid / 昵称 / 礼物项 / 礼物图 / 件数 / 勋章都取自 proto 字段号', () => {
    const bytes = encodeGift({
      uid: 42,
      uname: '甲',
      face: 'https://i0.hdslb.com/face.jpg',
      guard_level: 3,
      wealth_info: { level: 8 },
      medal_info: { medal_level: 21, medal_name: '牌', medal_color: 123, is_lighted: 1, target_id: 42 },
      blind_gift: { original_gift_name: '心动盲盒', original_gift_price: 1314 },
      gift_list: [
        {
          gift_id: 31036,
          gift_name: '人气票',
          num: 2,
          price: 100,
          total_coin: 200,
          coin_type: 'gold',
          tid: 'tid-1',
          action: 'text',
          batch_combo_id: 'batch-1',
          combo_total_coin: 300,
          combo_stay_time: 5,
          gift_info: { img_basic: 'https://i0.hdslb.com/gift.png' },
        },
      ],
    })
    const decoded = decodeSendGiftV2(bytes)
    expect(decoded.uid).toBe('42')
    expect(decoded.uname).toBe('甲')
    expect(decoded.face).toBe('https://i0.hdslb.com/face.jpg')
    expect(decoded.guardLevel).toBe(3)
    expect(decoded.medalLevel).toBe(21)
    expect(decoded.medalName).toBe('牌')
    expect(decoded.medalColor).toBe(123)
    expect(decoded.medalIsLight).toBe(true)
    expect(decoded.medalTargetId).toBe('42')
    expect(decoded.wealthLevel).toBe(8)
    expect(decoded.blindGiftName).toBe('心动盲盒')
    expect(decoded.blindGiftPrice).toBe(1314)
    expect(decoded.gifts).toHaveLength(1)
    const item = decoded.gifts[0]
    expect(item?.giftId).toBe(31036)
    expect(item?.giftName).toBe('人气票')
    expect(item?.num).toBe(2)
    expect(item?.price).toBe(100)
    expect(item?.totalCoin).toBe(200)
    expect(item?.coinType).toBe('gold')
    expect(item?.tid).toBe('tid-1')
    expect(item?.action).toBe('text')
    expect(item?.giftImg).toBe('https://i0.hdslb.com/gift.png')
    expect(item?.batchComboId).toBe('batch-1')
    expect(item?.comboTotalCoin).toBe(300)
    expect(item?.comboStayTime).toBe(5)
  })

  it('proto3 无 presence：num=0 与缺字段同形，一律按 1；缺 uid 归一 0', () => {
    const decoded = decodeSendGiftV2(encodeGift({ gift_list: [{ gift_id: 7, num: 0 }] }))
    expect(decoded.gifts[0]?.num).toBe(1)
    expect(decoded.uid).toBe('0')
  })

  it('礼物图按 img_basic → webp → img_gif 回落', () => {
    const withImage = (giftInfo: Record<string, unknown>) => encodeGift({ gift_list: [{ gift_id: 7, gift_info: giftInfo }] })
    expect(decodeSendGiftV2(withImage({ webp: 'https://x/g.webp' })).gifts[0]?.giftImg).toBe('https://x/g.webp')
    expect(decodeSendGiftV2(withImage({ img_gif: 'https://x/g.gif' })).gifts[0]?.giftImg).toBe('https://x/g.gif')
  })

  it('坏字节抛显式错误（不是 panic、不是空对象）', () => {
    expect(() => decodeSendGiftV2(Buffer.from([0xff, 0xff]))).toThrowError()
  })
})

describe('INTERACT_WORD_V2 解码', () => {
  it('msg_type / 时间戳 / 粉丝牌归属 / 舰长等级四处回落', () => {
    const bytes = encodeInteract({
      uid: 12345,
      uname: '进场的',
      msg_type: 2,
      timestamp: 1_600_000_000,
      privilege_type: 3,
      fans_medal: { target_id: 424242, medal_level: 21, guard_level: 1, anchor_roomid: 1844416791 },
      uinfo: { uid: 12345, base: { face: 'https://i0.hdslb.com/avatar.jpg' }, medal: { name: '牌', level: 5, color: 16777215, is_light: 1 } },
    })
    const decoded = decodeInteractWord(bytes)
    expect(decoded.uid).toBe('12345')
    expect(decoded.uname).toBe('进场的')
    expect(decoded.msgType).toBe(2)
    expect(decoded.timestamp).toBe(1_600_000_000)
    expect(decoded.face).toBe('https://i0.hdslb.com/avatar.jpg')
    expect(decoded.fansMedalTargetId).toBe('424242')
    expect(decoded.fansMedalRoomId).toBe(1844416791)
    expect(decoded.guardLevel).toBe(3)
    expect(decoded.medalLevel).toBe(5)
    expect(decoded.medalIsLight).toBe(true)
  })

  it('顶层 privilege_type 优先于 uinfo.guard（多份同义快照），缺省为 null', () => {
    const withTop = encodeInteract({ uid: 9, privilege_type: 1, uinfo: { guard: { level: 2 } } })
    expect(decodeInteractWord(withTop).guardLevel).toBe(1)
    expect(decodeInteractWord(encodeInteract({ uid: 9, uinfo: { guard: { level: 2 } } })).guardLevel).toBe(2)
    expect(decodeInteractWord(encodeInteract({ uid: 9 })).guardLevel).toBeNull()
  })

  it('坏字节抛显式错误', () => {
    expect(() => decodeInteractWord(Buffer.from([0xff, 0xff]))).toThrowError()
  })
})

describe('ONLINE_RANK_V3 解码', () => {
  it('rank_type / online_list / 榜单项(uid/face/score/uname/rank/guard_level/uinfo) 全取自 proto 字段号', () => {
    const bytes = encodeOnlineRank({
      rank_type: 'online_rank',
      online_list: [
        {
          uid: 7,
          face: 'https://i0.hdslb.com/f.jpg',
          score: '520',
          uname: '话话',
          rank: 1,
          guard_level: 3,
          uinfo: {
            uid: 7,
            base: { name: '话话', face: 'https://i0.hdslb.com/f.jpg' },
            medal: { name: '牌子', level: 21, color: 16777215, guard_level: 3 },
            wealth: { level: 8 },
          },
        },
      ],
    })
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
    const item = { uid: 1, uname: '甲', rank: 1 }
    expect(decodeOnlineRankV3(encodeOnlineRank({ rank_type: 'online_rank', list: [item] })).users).toHaveLength(1)
    expect(decodeOnlineRankV3(encodeOnlineRank({ rank_type: 'online_rank' })).users).toHaveLength(0)
  })

  it('真实抓包帧解出榜单，score 保持字符串', () => {
    const file = fileURLToPath(new URL('../../../docs/reference/protocol/fixtures/online-rank-v3.sample.hex', import.meta.url))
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
