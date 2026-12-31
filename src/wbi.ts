// WBI 签名：B 站接口（getDanmuInfo）必须带 wts + w_rid 才能通过风控。

import { createHash } from 'node:crypto'
import type { JsonValue } from './shared/json'
import { WBI_MIXIN_TAB } from './constants'

/** 从 nav 响应取 (img_key, sub_key)：取 data.wbi_img 的两个 URL 的文件名主体。 */
export function keysFromNav(payload: JsonValue): { imgKey: string; subKey: string } | null {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return null
  const data = (payload as Record<string, JsonValue>).data
  if (data === null || data === undefined || typeof data !== 'object' || Array.isArray(data)) return null
  const wbi = (data as Record<string, JsonValue>).wbi_img
  if (wbi === null || wbi === undefined || typeof wbi !== 'object' || Array.isArray(wbi)) return null
  const img = (wbi as Record<string, JsonValue>).img_url
  const sub = (wbi as Record<string, JsonValue>).sub_url
  if (typeof img !== 'string' || typeof sub !== 'string') return null
  const imgKey = img.split('/').pop()?.split('.')[0]
  const subKey = sub.split('/').pop()?.split('.')[0]
  if (imgKey === undefined || subKey === undefined || imgKey === '' || subKey === '') return null
  return { imgKey, subKey }
}

/** 原始 key 按固定混淆表重排，取前 32 字符作为 mixin key。 */
export function mixinKey(imgKey: string, subKey: string): string {
  const raw = imgKey + subKey
  let key = ''
  for (const index of WBI_MIXIN_TAB) {
    const char = raw[index]
    if (char !== undefined) key += char
  }
  return key.slice(0, 32)
}

/** 签名：参数按键排序 + wts，md5(排序串 + mixinKey) 即 w_rid。 */
export function sign(params: ReadonlyArray<readonly [string, string]>, imgKey: string, subKey: string, wts: number): Array<[string, string]> {
  const withTime: Array<[string, string]> = [...params.map(([key, value]) => [key, value] as [string, string]), ['wts', String(wts)]]
  withTime.sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0))
  const query = withTime.map(([key, value]) => key + '=' + value).join('&')
  const rid = createHash('md5').update(query + mixinKey(imgKey, subKey)).digest('hex')
  return [...withTime, ['w_rid', rid]]
}