import { describe, expect, it } from 'vitest'
import { HEARTBEAT_BODY, OP_AUTH, OP_HEARTBEAT, PROTO_VER_HEARTBEAT } from './constants'
import { buildAuthPayload, buildHeartbeatPayload, cookieValue, roomStreamerUid, wsUrlAndToken } from './frames'
import { keysFromNav, mixinKey, sign } from './wbi'

describe('认证帧与心跳帧', () => {
  it('认证包是 op=7 的 16B 头 + JSON 正文', () => {
    const packet = buildAuthPayload(22306827, 'tok', 'DedeUserID=42; buvid3=abc')
    expect(packet.readUInt32BE(0)).toBe(packet.length)
    expect(packet.readUInt16BE(6)).toBe(PROTO_VER_HEARTBEAT)
    expect(packet.readUInt32BE(8)).toBe(OP_AUTH)
    const body = JSON.parse(packet.subarray(16).toString('utf8')) as Record<string, unknown>
    expect(body).toEqual({ uid: 42, roomid: 22306827, protover: 3, buvid: 'abc', platform: 'web', type: 2, key: 'tok' })
  })

  it('18 位 uid 原样进入 JSON 数字位不被舍入', () => {
    const packet = buildAuthPayload(1, 'tok', 'DedeUserID=123456789012345678')
    const text = packet.subarray(16).toString('utf8')
    expect(text.startsWith('{"uid":123456789012345678,')).toBe(true)
  })

  it('缺 DedeUserID 时 uid 回落 0', () => {
    const packet = buildAuthPayload(1, 'tok', 'buvid3=x')
    const text = packet.subarray(16).toString('utf8')
    expect(text.startsWith('{"uid":0,')).toBe(true)
  })

  it('心跳包 op=2，正文是固定字符串', () => {
    const packet = buildHeartbeatPayload()
    expect(packet.readUInt32BE(8)).toBe(OP_HEARTBEAT)
    expect(packet.subarray(16).toString('utf8')).toBe(HEARTBEAT_BODY)
  })

  it('cookie 取值按分号分隔且键名精确匹配', () => {
    expect(cookieValue('a=1; DedeUserID=7; buvid3=x', 'DedeUserID')).toBe('7')
    expect(cookieValue('a=1', 'absent')).toBeNull()
    expect(cookieValue('DedeUserID=1', 'DedeUserID2')).toBeNull()
  })
})

describe('弹幕服务器地址与主播 uid', () => {
  it('从 getDanmuInfo 响应取候选地址与 token', () => {
    const info = { data: { token: 'tok', host_list: [{ host: 'a.b.com', wss_port: 443 }, { host: 'b.b.com', wss_port: 443 }] } }
    expect(wsUrlAndToken(info)).toEqual({
      url: 'wss://a.b.com:443/sub',
      urls: ['wss://a.b.com:443/sub', 'wss://b.b.com:443/sub'],
      token: 'tok',
    })
    expect(wsUrlAndToken({ data: {} })).toBeNull()
  })

  it('主播 uid 只认 code=0 且 data.uid 为正 uid 文本', () => {
    expect(roomStreamerUid({ code: 0, data: { uid: 392317867 } })).toBe('392317867')
    expect(roomStreamerUid({ code: -352, data: { uid: 1 } })).toBeNull()
    expect(roomStreamerUid({ code: 0, data: { uid: 0 } })).toBeNull()
  })
})

describe('WBI 签名', () => {
  it('从 nav 响应取 img/sub key', () => {
    expect(
      keysFromNav({ data: { wbi_img: { img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png', sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png' } } }),
    ).toEqual({ imgKey: '7cd084941338484aae1ad9425b84077c', subKey: '4932caff0ff746eab6f01bf08b70ac45' })
    expect(keysFromNav({ data: {} })).toBeNull()
  })

  it('mixinKey 按固定混淆表重排取前 32 位', () => {
    expect(mixinKey('imgkey123', 'subkey456')).toBe('g34ukysyke256ime1b')
  })

  it('sign 按键排序追加 wts 后计算 md5', () => {
    const signed = sign([['z', '1'], ['a', '2']], 'imgkey123', 'subkey456', 1700000000)
    expect(signed).toEqual([
      ['a', '2'],
      ['wts', '1700000000'],
      ['z', '1'],
      ['w_rid', 'da048571aa8f1b37a20ddc5f9a2f339f'],
    ])
  })
})
