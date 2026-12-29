import { describe, expect, it } from 'vitest'
import { keysFromNav, mixinKey, sign } from './wbi'

/** 官方文档里的 nav 响应片段（wbi_img 的两个 URL）。 */
const NAV = {
  code: 0,
  data: {
    wbi_img: {
      img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
      sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png',
    },
  },
}

describe('WBI 签名', () => {
  it('从 nav 的 URL 文件名取 img_key / sub_key', () => {
    expect(keysFromNav(NAV)).toEqual({
      imgKey: '7cd084941338484aae1ad9425b84077c',
      subKey: '4932caff0ff746eab6f01bf08b70ac45',
    })
  })

  it('未登录或形状不符返回 null（不猜）', () => {
    expect(keysFromNav({ code: -101, data: {} })).toBeNull()
    expect(keysFromNav(null)).toBeNull()
  })

  it('mixin key 是按固定混淆表重排后的前 32 字符', () => {
    const key = mixinKey('7cd084941338484aae1ad9425b84077c', '4932caff0ff746eab6f01bf08b70ac45')
    expect(key).toHaveLength(32)
    // 每次调用必须一致（纯函数，无隐藏状态）。
    expect(mixinKey('7cd084941338484aae1ad9425b84077c', '4932caff0ff746eab6f01bf08b70ac45')).toBe(key)
  })

  it('签名按参数名排序并附 wts，产出稳定的 w_rid', () => {
    const signed = sign(
      [
        ['id', '22306827'],
        ['type', '0'],
        ['web_location', '444.8'],
      ],
      '7cd084941338484aae1ad9425b84077c',
      '4932caff0ff746eab6f01bf08b70ac45',
      1_800_000_000,
    )
    const keys = signed.map(([key]) => key)
    // 排序发生在追加 w_rid 之前：顺序是 id / type / web_location / wts，w_rid 最后。
    expect(keys).toEqual(['id', 'type', 'web_location', 'wts', 'w_rid'])
    const rid = signed.find(([key]) => key === 'w_rid')?.[1]
    expect(rid).toMatch(/^[0-9a-f]{32}$/)
    // 同一输入同一 wts 必须得到同一 w_rid（幂等，便于测试与重放）。
    expect(
      sign(
        [
          ['id', '22306827'],
          ['type', '0'],
          ['web_location', '444.8'],
        ],
        '7cd084941338484aae1ad9425b84077c',
        '4932caff0ff746eab6f01bf08b70ac45',
        1_800_000_000,
      ),
    ).toEqual(signed)
  })
})