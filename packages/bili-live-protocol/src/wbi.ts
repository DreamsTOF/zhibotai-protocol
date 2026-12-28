// WBI 签名：取弹幕服务器信息等接口需要 wts 与 w_rid 才能通过风控。

import { createHash } from 'node:crypto'
import type { JsonValue } from '@zbt/core'
import { WBI_MIXIN_TAB } from './constants'

function recordOf(value: JsonValue | undefined): Record<string, JsonValue> | null {
  return value !== null && value !== undefined && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, JsonValue>)
    : null
}

/** 从 nav 响应解析 WBI 的 img/sub key（取 URL 文件名主体）。 */
export function keysFromNav(payload: JsonValue): { imgKey: string; subKey: string } | null {
  const data = recordOf(recordOf(payload)?.data)
  const wbi = recordOf(data?.wbi_img)
  const img = wbi?.img_url
  const sub = wbi?.sub_url
  if (typeof img !== 'string' || typeof sub !== 'string') return null
  const imgKey = img.split('/').pop()?.split('.')[0]
  const subKey = sub.split('/').pop()?.split('.')[0]
  if (imgKey === undefined || subKey === undefined || imgKey === '' || subKey === '') return null
  return { imgKey, subKey }
}

/** 用固定置换表重排 img/sub key 并截取 32 位 mixin key。 */
export function mixinKey(imgKey: string, subKey: string): string {
  const raw = imgKey + subKey
  let key = ''
  for (const index of WBI_MIXIN_TAB) {
    const char = raw[index]
    if (char !== undefined) key += char
  }
  return key.slice(0, 32)
}

/** 生成 WBI 签名：参数排序补 wts 后拼接 mixinKey 求 md5。 */
export function sign(
  params: ReadonlyArray<readonly [string, string]>,
  imgKey: string,
  subKey: string,
  wts: number,
): Array<[string, string]> {
  const withTime: Array<[string, string]> = [...params.map(([key, value]) => [key, value] as [string, string]), ['wts', String(wts)]]
  withTime.sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0))
  const query = withTime.map(([key, value]) => key + '=' + value).join('&')
  const rid = createHash('md5').update(query + mixinKey(imgKey, subKey)).digest('hex')
  return [...withTime, ['w_rid', rid]]
}
