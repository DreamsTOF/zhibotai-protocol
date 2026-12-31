// 构造认证/心跳帧与解析弹幕服务器地址（纯函数，无网络访问）。

import type { JsonValue } from './shared/json'
import { isPositiveUid, uidText } from './shared/json'
import {
  AUTH_PROTO_VER,
  HEARTBEAT_BODY,
  OP_AUTH,
  OP_HEARTBEAT,
  PROTO_VER_HEARTBEAT,
  WSS_PATH_SUB,
} from './constants'
import { buildHeader } from './protocol'

function recordOf(value: JsonValue | undefined): Record<string, JsonValue> | null {
  return value !== null && value !== undefined && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, JsonValue>)
    : null
}

/** 从 cookie 头按精确键名取值，缺键返回 null。 */
export function cookieValue(cookie: string, key: string): string | null {
  for (const pair of cookie.split(';')) {
    const trimmed = pair.trim()
    const index = trimmed.indexOf('=')
    if (index <= 0) continue
    if (trimmed.slice(0, index).trim() === key) return trimmed.slice(index + 1).trim()
  }
  return null
}

/** 构造 op=7 认证帧：16B 头 + JSON；uid 以十进制文本直填数字位避免大整数舍入。 */
export function buildAuthPayload(roomId: number, token: string, cookie: string): Buffer {
  const rawUid = uidText(cookieValue(cookie, 'DedeUserID') ?? '')
  const uidLiteral = isPositiveUid(rawUid) ? rawUid : '0'
  const rest = JSON.stringify({
    roomid: roomId,
    protover: AUTH_PROTO_VER,
    buvid: cookieValue(cookie, 'buvid3') ?? '',
    platform: 'web',
    type: 2,
    key: token,
  })
  const body = Buffer.from('{"uid":' + uidLiteral + ',' + rest.slice(1), 'utf8')
  return Buffer.concat([buildHeader(body.length, PROTO_VER_HEARTBEAT, OP_AUTH), body])
}

/** 构造 op=2 心跳帧（固定正文）。 */
export function buildHeartbeatPayload(): Buffer {
  const body = Buffer.from(HEARTBEAT_BODY, 'utf8')
  return Buffer.concat([buildHeader(body.length, PROTO_VER_HEARTBEAT, OP_HEARTBEAT), body])
}

/** 弹幕服务器候选地址（按 host_list 去重）与鉴权 token。 */
export interface WsTarget {
  readonly url: string
  readonly urls: readonly string[]
  readonly token: string
}

export function wsUrlAndToken(info: JsonValue): WsTarget | null {
  const data = recordOf(recordOf(info)?.data)
  if (data === null) return null
  const token = data.token
  if (typeof token !== 'string') return null
  const hosts = Array.isArray(data.host_list) ? data.host_list : []
  const urls: string[] = []
  for (const entry of hosts) {
    const record = recordOf(entry)
    const host = record?.host
    const port = record?.wss_port
    if (typeof host !== 'string' || host === '' || typeof port !== 'number' || !Number.isFinite(port)) continue
    const url = 'wss://' + host + ':' + String(port) + WSS_PATH_SUB
    if (!urls.includes(url)) urls.push(url)
  }
  const first = urls[0]
  if (first === undefined) return null
  return { url: first, urls, token }
}

/** 从 get_info 响应取主播 uid：仅接受 code=0 且为正 uid 文本。 */
export function roomStreamerUid(info: JsonValue): string | null {
  const obj = recordOf(info)
  if (obj === null || obj.code !== 0) return null
  const uid = uidText(recordOf(obj.data)?.uid)
  return isPositiveUid(uid) ? uid : null
}
