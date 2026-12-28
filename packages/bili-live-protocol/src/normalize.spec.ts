import { describe, expect, it } from 'vitest'
import type { CanonicalEvent } from '@zbt/live-domain-model'
import { normalizeBiliMessage } from './normalize'
import type { NormalizedBiliFrame } from './normalize'
import protobuf from 'protobufjs'
import { INTERACT_WORD_V2_PROTO, ONLINE_RANK_V3_PROTO, SEND_GIFT_V2_PROTO } from './proto-text'

const NOW = 1_800_000_000_000
const ANCHOR = '42'

function normalized(message: Record<string, unknown>): NormalizedBiliFrame {
  const result = normalizeBiliMessage(message as never, NOW, { anchorUid: ANCHOR })
  if (result === null) throw new Error('消息应归一化成功')
  return result
}

function firstEvent(result: NormalizedBiliFrame): CanonicalEvent {
  const event = result.events[0]
  if (event === undefined) throw new Error('应产出 canonical 事件')
  return event
}

describe('DANMU_MSG', () => {
  it('info 数组映射为 danmaku.received，粉丝牌与舰长进 data', () => {
    const result = normalized({
      cmd: 'DANMU_MSG:4:0:2',
      info: [
        [0, 1, 2, 3, NOW, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, { user: { base: { face: 'http://i0.hdslb.com/f.jpg' } } }],
        '你好',
        [1001, '观众甲'],
        [12, '牌子', 'x', 'x', 16_777_215, 'x', 'x', 'x', 'x', 'x', 'x', 1, ANCHOR],
        [],
        [],
        0,
        3,
        null,
        NOW,
        [],
        [],
        [],
        [],
        [],
        [],
        [20],
      ],
    })
    expect(result.cmd).toBe('DANMU_MSG')
    expect(result.events).toHaveLength(1)
    expect(firstEvent(result)).toMatchObject({
      kind: 'danmaku.received',
      platform: 'bilibili',
      receivedAt: NOW,
      user: { uid: '1001', name: '观众甲', avatarUrl: 'https://i0.hdslb.com/f.jpg' },
      text: '你好',
      data: { cmd: 'DANMU_MSG', guardLevel: 3, medalLevel: 12, medalRuid: ANCHOR, isFanMedal: true, wealthLevel: 20 },
    })
  })
})

describe('SEND_GIFT', () => {
  it('金瓜子普通礼物按 total_coin 计总额，缺 num 按 1', () => {
    const result = normalized({
      cmd: 'SEND_GIFT',
      data: { uid: 9, uname: '丙', giftId: 31036, giftName: '人气票', price: 100, coin_type: 'gold' },
    })
    expect(firstEvent(result)).toMatchObject({
      kind: 'gift.received',
      user: { uid: '9', name: '丙' },
      giftId: '31036',
      giftName: '人气票',
      count: 1,
      price: { amount: 100, currency: 'gold' },
      totalPrice: { amount: 100, currency: 'gold' },
      data: { cmd: 'SEND_GIFT', coinType: 'gold', guardLevel: 0, isBlindGift: false },
    })
  })

  it('盲盒按开出礼物单价 × 件数计总额，银瓜子币种映射为 coin', () => {
    const blind = normalized({
      cmd: 'SEND_GIFT',
      data: { uid: 9, uname: '丙', giftId: 32128, giftName: '爱心抱枕', num: 2, price: 16000, coin_type: 'gold', total_coin: 99999, blind_gift: { original_gift_name: '心动盲盒', original_gift_price: 1314 } },
    })
    expect(firstEvent(blind)).toMatchObject({
      count: 2,
      price: { amount: 16000, currency: 'gold' },
      totalPrice: { amount: 32000, currency: 'gold' },
      data: { isBlindGift: true, blindGiftName: '心动盲盒', blindPrice: 1314 },
    })
    const silver = normalized({ cmd: 'SEND_GIFT', data: { uid: 9, uname: '丙', giftId: 1, giftName: '免费礼物', price: 10, coin_type: 'silver' } })
    expect(firstEvent(silver)).toMatchObject({ price: { amount: 10, currency: 'coin' }, data: { coinType: 'silver' } })
  })
})

describe('INTERACT_WORD', () => {
  it('关注族 msg_type 产出 isFollow 与 follow 事实', () => {
    const result = normalized({
      cmd: 'INTERACT_WORD',
      data: { uid: 888, uname: '乙', msg_type: 2, timestamp: NOW, privilege_type: 3, uinfo: { base: { face: '//i1.hdslb.com/f.jpg' }, medal: { name: '牌', level: 12, color: 16_777_215, ruid: ANCHOR, is_light: 1 } }, fans_medal: { target_id: ANCHOR } },
    })
    expect(firstEvent(result)).toMatchObject({
      kind: 'danmaku.received',
      text: '',
      user: { uid: '888', name: '乙', avatarUrl: 'https://i1.hdslb.com/f.jpg' },
      data: { cmd: 'INTERACT_WORD', msgType: 2, isFollow: true, guardLevel: 3, medalLevel: 12, isFanMedal: true },
    })
    expect(result.follow).toEqual({ uid: '888', name: '乙', followType: 2 })
  })

  it('普通进房 msg_type=1 不产 follow 事实', () => {
    const result = normalized({ cmd: 'INTERACT_WORD', data: { uid: 7, uname: '丁', msg_type: 1, timestamp: NOW } })
    expect(result.follow).toBeNull()
    expect(firstEvent(result)).toMatchObject({ data: { isFollow: false, msgType: 1 } })
  })
})

describe('GUARD_BUY', () => {
  it('guard_level 映射 GuardTier，价格按金瓜子/月记录', () => {
    const result = normalized({
      cmd: 'GUARD_BUY',
      data: { uid: 5, username: '舰长甲', guard_level: 3, num: 2, price: 198000, gift_id: 10003, gift_name: '舰长', start_time: 1700000000, end_time: 1705184000 },
    })
    expect(firstEvent(result)).toEqual({
      kind: 'guard.purchased',
      platform: 'bilibili',
      receivedAt: NOW,
      user: { uid: '5', name: '舰长甲' },
      tier: 'captain',
      months: 2,
      price: { amount: 198000, currency: 'gold' },
      data: {
        cmd: 'GUARD_BUY',
        guardLevel: 3,
        giftId: 10003,
        giftName: '舰长',
        months: 2,
        startMs: 1700000000000,
        endMs: 1705184000000,
        source: 'guard_buy',
        msgId: '',
        isFanMedal: false,
      },
    })
    const governor = normalized({ cmd: 'GUARD_BUY', data: { uid: 5, username: '总督甲', guard_level: 1, num: 1, price: 19998000 } })
    expect(firstEvent(governor)).toMatchObject({ tier: 'governor', months: 1 })
  })

  it('非法 guard_level 不产出事件', () => {
    const result = normalized({ cmd: 'GUARD_BUY', data: { uid: 5, guard_level: 9, price: 1 } })
    expect(result.events).toEqual([])
  })
})

describe('SUPER_CHAT_MESSAGE', () => {
  it('醒目留言映射为金瓜子 gift.received，价格元 ×1000', () => {
    const result = normalized({
      cmd: 'SUPER_CHAT_MESSAGE',
      data: { uid: 12, user_info: { uname: '老板', face: 'https://i0.hdslb.com/s.jpg', guard_level: 2 }, price: 30, message: '点歌', id: 99, time: 60, start_time: 1700000000, end_time: 1700000060, gift: { gift_id: 12000, gift_name: '醒目留言', num: 1 } },
    })
    expect(firstEvent(result)).toMatchObject({
      kind: 'gift.received',
      user: { uid: '12', name: '老板', avatarUrl: 'https://i0.hdslb.com/s.jpg' },
      giftId: '12000',
      giftName: '醒目留言',
      count: 1,
      price: { amount: 30000, currency: 'gold' },
      totalPrice: { amount: 30000, currency: 'gold' },
      data: { cmd: 'SUPER_CHAT_MESSAGE', priceYuan: 30, message: '点歌', scId: 99, durationMs: 60_000, guardLevel: 2 },
    })
  })
})

describe('在线人数 / 点赞 / 播态 / 无效输入', () => {
  it('ONLINE_RANK_COUNT 映射为 engagement.online', () => {
    const result = normalized({ cmd: 'ONLINE_RANK_COUNT', data: { count: 55 } })
    expect(firstEvent(result)).toMatchObject({ kind: 'engagement.online', count: 55, timestamp: NOW / 1000 })
  })

  it('LIKE_INFO_V3_CLICK 映射为 engagement.liked', () => {
    const result = normalized({ cmd: 'LIKE_INFO_V3_CLICK', data: { uid: 3, uname: '丁', dmscore: 5, like_text: '点赞了' } })
    expect(firstEvent(result)).toMatchObject({ kind: 'engagement.liked', user: { uid: '3', name: '丁' }, totalLikes: 5, data: { cmd: 'LIKE_INFO_V3_CLICK', likeText: '点赞了' } })
  })

  it('LIVE / PREPARING / CUT_OFF / ROOM_LOCK 只产出播态事实', () => {
    expect(normalized({ cmd: 'LIVE' })).toMatchObject({ events: [], roomStatus: 'live' })
    expect(normalized({ cmd: 'PREPARING' })).toMatchObject({ events: [], roomStatus: 'preparing' })
    expect(normalized({ cmd: 'CUT_OFF' })).toMatchObject({ events: [], roomStatus: 'cutoff' })
    expect(normalized({ cmd: 'ROOM_LOCK' })).toMatchObject({ events: [], roomStatus: 'lock' })
  })

  it('WATCHED_CHANGE 只产出 watched，未知 cmd 产出空事件', () => {
    expect(normalized({ cmd: 'WATCHED_CHANGE', data: { num: 1234 } })).toMatchObject({ events: [], watched: 1234 })
    expect(normalized({ cmd: 'PK_BATTLE_PRE_NEW' })).toMatchObject({ events: [], roomStatus: null, watched: null })
  })

  it('非法 JSON 或缺失 cmd 返回 null', () => {
    expect(normalizeBiliMessage('{bad', NOW)).toBeNull()
    expect(normalizeBiliMessage({ data: {} }, NOW)).toBeNull()
  })
})

function encodePb(proto: string, typeName: string, value: Record<string, unknown>): Uint8Array {
  const root = new protobuf.Root()
  root.resolvePath = (_origin: string, target: string) => target
  const type = protobuf.parse(proto, root, { keepCase: true }).root.lookupType(typeName)
  return type.encode(type.fromObject(value)).finish()
}

function pbField(bytes: Uint8Array): Record<string, string> {
  return { pb: Buffer.from(bytes).toString('base64') }
}

describe('SEND_GIFT_V2 data.pb', () => {
  it('data.pb 解码为 gift.received：金额/勋章/舰长/盲盒口径与 bili-receiver 一致', () => {
    const bytes = encodePb(SEND_GIFT_V2_PROTO, 'SendGiftV2', {
      uid: 42,
      uname: '甲',
      face: '//i0.hdslb.com/face.jpg',
      guard_level: 3,
      medal_info: { medal_level: 21, medal_name: '牌', medal_color: 123, is_lighted: 1, target_id: 42 },
      blind_gift: { original_gift_name: '心动盲盒', original_gift_price: 1314 },
      gift_list: [{ gift_id: 31036, gift_name: '人气票', num: 2, price: 100, total_coin: 200, coin_type: 'gold', tid: 'tid-1' }],
    })
    const result = normalized({ cmd: 'SEND_GIFT_V2', data: pbField(bytes) })
    expect(result.cmd).toBe('SEND_GIFT_V2')
    expect(firstEvent(result)).toMatchObject({
      kind: 'gift.received',
      user: { uid: '42', name: '甲', avatarUrl: 'https://i0.hdslb.com/face.jpg' },
      giftId: '31036',
      giftName: '人气票',
      count: 2,
      price: { amount: 100, currency: 'gold' },
      totalPrice: { amount: 200, currency: 'gold' },
      data: {
        cmd: 'SEND_GIFT_V2',
        coinType: 'gold',
        guardLevel: 3,
        isBlindGift: true,
        blindGiftName: '心动盲盒',
        blindPrice: 1314,
        msgId: 'tid-1',
        isFanMedal: true,
        medalLevel: 21,
        medalRuid: '42',
      },
    })
  })

  it('非盲盒优先 total_coin、缺省用 price × num；num 缺省按 1', () => {
    const withTotal = encodePb(SEND_GIFT_V2_PROTO, 'SendGiftV2', {
      uid: 9,
      uname: '丙',
      gift_list: [{ gift_id: 7, gift_name: '票', num: 2, price: 100, total_coin: 150, coin_type: 'gold' }],
    })
    expect(firstEvent(normalized({ cmd: 'SEND_GIFT_V2', data: pbField(withTotal) }))).toMatchObject({ totalPrice: { amount: 150, currency: 'gold' } })
    const noTotal = encodePb(SEND_GIFT_V2_PROTO, 'SendGiftV2', {
      uid: 9,
      uname: '丙',
      gift_list: [{ gift_id: 7, gift_name: '票', num: 2, price: 100, coin_type: 'gold' }],
    })
    expect(firstEvent(normalized({ cmd: 'SEND_GIFT_V2', data: pbField(noTotal) }))).toMatchObject({ totalPrice: { amount: 200, currency: 'gold' } })
    const noNum = encodePb(SEND_GIFT_V2_PROTO, 'SendGiftV2', {
      uid: 9,
      uname: '丙',
      gift_list: [{ gift_id: 7, gift_name: '票', price: 100, coin_type: 'gold' }],
    })
    expect(firstEvent(normalized({ cmd: 'SEND_GIFT_V2', data: pbField(noNum) }))).toMatchObject({ count: 1 })
  })

  it('多件礼物逐件出 gift.received；缺 tid 时 msgId 用帧号拆序号', () => {
    const bytes = encodePb(SEND_GIFT_V2_PROTO, 'SendGiftV2', {
      uid: 9,
      uname: '丙',
      gift_list: [
        { gift_id: 1, gift_name: '甲礼物', num: 1, price: 1, coin_type: 'gold' },
        { gift_id: 2, gift_name: '乙礼物', num: 1, price: 2, coin_type: 'gold' },
      ],
    })
    const result = normalizeBiliMessage({ cmd: 'SEND_GIFT_V2', msg_id: 'm1', data: pbField(bytes) }, NOW, { anchorUid: ANCHOR })
    expect(result?.events).toHaveLength(2)
    expect(result?.events[0]).toMatchObject({ giftId: '1', giftName: '甲礼物', data: { msgId: 'm1:0' } })
    expect(result?.events[1]).toMatchObject({ giftId: '2', giftName: '乙礼物', data: { msgId: 'm1:1' } })
  })

  it('缺 uid 归一 0；空 gift_list 产出空事件；坏 pb 不抛崩溃', () => {
    const noUid = encodePb(SEND_GIFT_V2_PROTO, 'SendGiftV2', { uname: '无主', gift_list: [{ gift_id: 7, gift_name: '票', coin_type: 'gold' }] })
    const result = normalized({ cmd: 'SEND_GIFT_V2', data: pbField(noUid) })
    expect(firstEvent(result)).toMatchObject({ user: { uid: '0', name: '无主' } })
    expect(normalized({ cmd: 'SEND_GIFT_V2', data: pbField(encodePb(SEND_GIFT_V2_PROTO, 'SendGiftV2', { uid: 1 })) }).events).toEqual([])
    expect(() => normalized({ cmd: 'SEND_GIFT_V2', data: { pb: 'AAAA' } })).not.toThrow()
    expect(normalized({ cmd: 'SEND_GIFT_V2', data: { pb: 'AAAA' } }).events).toEqual([])
  })
})

describe('INTERACT_WORD_V2 data.pb', () => {
  it('data.pb 的 uid/uname/msgType/guardLevel/medal 进入 danmaku.received 与 follow 事实', () => {
    const bytes = encodePb(INTERACT_WORD_V2_PROTO, 'InteractWordV2', {
      uid: 700,
      uname: '辛',
      msg_type: 2,
      timestamp: 1_600_000_000,
      privilege_type: 3,
      fans_medal: { target_id: 42, medal_level: 12, anchor_roomid: 1844416791 },
      uinfo: { base: { face: '//i1.hdslb.com/f.jpg' }, medal: { name: '牌', level: 12, color: 123, guard_level: 1, is_light: 1, ruid: 42 } },
    })
    const result = normalized({ cmd: 'INTERACT_WORD_V2', data: pbField(bytes) })
    expect(firstEvent(result)).toMatchObject({
      kind: 'danmaku.received',
      text: '',
      user: { uid: '700', name: '辛', avatarUrl: 'https://i1.hdslb.com/f.jpg' },
      data: { cmd: 'INTERACT_WORD', msgType: 2, isFollow: true, guardLevel: 3, medalLevel: 12, medalRuid: '42', isFanMedal: true },
    })
    expect(result.follow).toEqual({ uid: '700', name: '辛', followType: 2 })
  })

  it('普通进房 msg_type=1 不产 follow 事实；缺省字段的 pb 帧产出空事件；坏 pb 不抛崩溃', () => {
    const enter = encodePb(INTERACT_WORD_V2_PROTO, 'InteractWordV2', { uid: 700, uname: '辛', msg_type: 1, timestamp: 1 })
    const result = normalized({ cmd: 'INTERACT_WORD_V2', data: pbField(enter) })
    expect(result.follow).toBeNull()
    expect(firstEvent(result)).toMatchObject({ data: { msgType: 1, isFollow: false } })
    expect(normalized({ cmd: 'INTERACT_WORD_V2', data: pbField(encodePb(INTERACT_WORD_V2_PROTO, 'InteractWordV2', {})) }).events).toEqual([])
    expect(() => normalized({ cmd: 'INTERACT_WORD_V2', data: { pb: 'AAAA' } })).not.toThrow()
    expect(normalized({ cmd: 'INTERACT_WORD_V2', data: { pb: 'AAAA' } }).events).toEqual([])
  })
})

describe('ONLINE_RANK_V3 data.pb', () => {
  it('data.pb 的高能榜快照放进 onlineRank 附带事实（canonical 词表无对应 kind，不造假在线人数）', () => {
    const bytes = encodePb(ONLINE_RANK_V3_PROTO, 'OnlineRankV3', {
      rank_type: 'online_rank',
      online_list: [
        { uid: 7, uname: '话话', face: '//i0.hdslb.com/f.jpg', score: '520', rank: 1, guard_level: 3, uinfo: { medal: { name: '牌子', level: 21, color: 16777215 } } },
      ],
    })
    const result = normalized({ cmd: 'ONLINE_RANK_V3', data: pbField(bytes) })
    expect(result.events).toEqual([])
    expect(result.onlineRank?.rankType).toBe('online_rank')
    expect(result.onlineRank?.users).toHaveLength(1)
    expect(result.onlineRank?.users[0]).toMatchObject({ uid: '7', uname: '话话', score: '520', rank: 1, guardLevel: 3, medalLevel: 21 })
  })

  it('缺 data.pb 或坏字节时 onlineRank 为 null，不抛崩溃', () => {
    expect(normalized({ cmd: 'ONLINE_RANK_V3' }).onlineRank).toBeNull()
    expect(() => normalized({ cmd: 'ONLINE_RANK_V3', data: { pb: 'AAAA' } })).not.toThrow()
    expect(normalized({ cmd: 'ONLINE_RANK_V3', data: { pb: 'AAAA' } }).onlineRank).toBeNull()
  })
})

