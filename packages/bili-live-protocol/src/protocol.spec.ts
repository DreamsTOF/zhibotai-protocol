import { describe, expect, it } from 'vitest'
import { brotliCompressSync, deflateSync } from 'node:zlib'
import {
  BLC_HEADER_LEN,
  DECOMPRESS_LIMIT_PER_FRAME,
  DECOMPRESS_LIMIT_TOTAL,
  MAX_OUTPUT_BYTES,
  MAX_PACKETS_PER_FRAME,
  OP_HEARTBEAT_REPLY,
  OP_MESSAGE,
  PROTO_VER_BROTLI,
  PROTO_VER_HEARTBEAT,
  PROTO_VER_PLAIN,
  PROTO_VER_ZLIB,
} from './constants'
import { blcHeader, buildHeader, heartbeatTraffic, parsePackets } from './protocol'

function frame(version: number, op: number, body: Buffer): Buffer {
  return Buffer.concat([buildHeader(body.length, version, op), body])
}

describe('BLC 帧头', () => {
  it('四个字段按大端写入且总长含 16 字节头', () => {
    const header = buildHeader(5, PROTO_VER_PLAIN, OP_MESSAGE)
    expect(header.length).toBe(BLC_HEADER_LEN)
    expect(header.readUInt32BE(0)).toBe(BLC_HEADER_LEN + 5)
    expect(header.readUInt16BE(4)).toBe(BLC_HEADER_LEN)
    expect(header.readUInt16BE(6)).toBe(PROTO_VER_PLAIN)
    expect(header.readUInt32BE(8)).toBe(OP_MESSAGE)
    expect(header.readUInt32BE(12)).toBe(1)
  })

  it('不足一帧报 incomplete，长度字段自相矛盾报 corrupt', () => {
    expect(blcHeader(Buffer.alloc(3))).toEqual({ kind: 'incomplete' })
    const brokenTotal = Buffer.alloc(BLC_HEADER_LEN)
    brokenTotal.writeUInt32BE(8, 0)
    expect(blcHeader(brokenTotal)).toEqual({ kind: 'corrupt', skip: null })
    const badHeaderLen = Buffer.alloc(BLC_HEADER_LEN)
    badHeaderLen.writeUInt32BE(BLC_HEADER_LEN, 0)
    badHeaderLen.writeUInt16BE(4, 4)
    expect(blcHeader(badHeaderLen)).toEqual({ kind: 'corrupt', skip: BLC_HEADER_LEN })
  })

  it('帧被截断报 corrupt 且不给出跳过长度', () => {
    const truncated = Buffer.alloc(BLC_HEADER_LEN)
    truncated.writeUInt32BE(BLC_HEADER_LEN + 20, 0)
    truncated.writeUInt16BE(BLC_HEADER_LEN, 4)
    expect(blcHeader(truncated)).toEqual({ kind: 'corrupt', skip: null })
  })
})

describe('拆包', () => {
  it('明文单帧直接产出明文包', () => {
    const packets = parsePackets(frame(PROTO_VER_PLAIN, OP_MESSAGE, Buffer.from('{"cmd":"LIVE"}', 'utf8')))
    expect(packets).toHaveLength(1)
    expect(packets[0]?.op).toBe(OP_MESSAGE)
    expect(packets[0]?.payload.toString('utf8')).toBe('{"cmd":"LIVE"}')
  })

  it('zlib 帧解开后是一条多子包流，逐个展开', () => {
    const inner = Buffer.concat([
      frame(PROTO_VER_PLAIN, OP_MESSAGE, Buffer.from('{"cmd":"A"}', 'utf8')),
      frame(PROTO_VER_PLAIN, OP_MESSAGE, Buffer.from('{"cmd":"B"}', 'utf8')),
    ])
    const packets = parsePackets(frame(PROTO_VER_ZLIB, OP_MESSAGE, deflateSync(inner)))
    expect(packets.map((packet) => packet.payload.toString('utf8'))).toEqual(['{"cmd":"A"}', '{"cmd":"B"}'])
  })

  it('brotli 帧同样展开', () => {
    const inner = frame(PROTO_VER_PLAIN, OP_MESSAGE, Buffer.from('{"cmd":"C"}', 'utf8'))
    const packets = parsePackets(frame(PROTO_VER_BROTLI, OP_MESSAGE, brotliCompressSync(inner)))
    expect(packets.map((packet) => packet.payload.toString('utf8'))).toEqual(['{"cmd":"C"}'])
  })

  it('坏帧只跳过自己，同批其它帧照解', () => {
    const good = frame(PROTO_VER_PLAIN, OP_MESSAGE, Buffer.from('{"cmd":"OK"}', 'utf8'))
    const broken = Buffer.alloc(BLC_HEADER_LEN)
    broken.writeUInt32BE(BLC_HEADER_LEN, 0)
    broken.writeUInt16BE(4, 4)
    broken.writeUInt32BE(OP_MESSAGE, 8)
    const reasons: string[] = []
    const packets = parsePackets(Buffer.concat([good, broken, good]), (reason) => reasons.push(reason))
    expect(packets).toHaveLength(2)
    expect(reasons).toEqual(['blc_header'])
  })

  it('尾部残留不足 16 字节按坏帧上报（不静默丢弃）', () => {
    const good = frame(PROTO_VER_PLAIN, OP_MESSAGE, Buffer.from('{"cmd":"OK"}', 'utf8'))
    const reasons: string[] = []
    const packets = parsePackets(Buffer.concat([good, Buffer.alloc(5)]), (reason) => reasons.push(reason))
    expect(packets).toHaveLength(1)
    expect(reasons).toEqual(['blc_trailer'])
  })

  it('未知 protover 按坏帧跳过', () => {
    const reasons: string[] = []
    expect(parsePackets(frame(9, OP_MESSAGE, Buffer.from('x')), (reason) => reasons.push(reason))).toEqual([])
    expect(reasons).toEqual(['blc_proto_ver'])
  })

  it('解压产出超上限即整帧丢弃并上报', () => {
    const bomb = deflateSync(Buffer.alloc(5 * 1024 * 1024, 0x41))
    const reasons: string[] = []
    const packets = parsePackets(frame(PROTO_VER_ZLIB, OP_MESSAGE, bomb), (reason) => reasons.push(reason))
    expect(packets).toEqual([])
    expect(reasons[0]).toBe('blc_zlib')
  })

  it('压缩炸弹的失败尝试同样消耗预算', () => {
    const bomb = deflateSync(Buffer.alloc(5 * 1024 * 1024, 0x41))
    const one = frame(PROTO_VER_ZLIB, OP_MESSAGE, bomb)
    const reasons: string[] = []
    parsePackets(Buffer.concat(Array.from({ length: 20 }, () => one)), (reason) => reasons.push(reason))
    expect(reasons.length).toBeGreaterThan(0)
    expect(reasons.length).toBeLessThanOrEqual(Math.ceil(DECOMPRESS_LIMIT_TOTAL / DECOMPRESS_LIMIT_PER_FRAME))
  })

  it('明文帧数量有上限，超限即终止并上报', () => {
    const empty = buildHeader(0, PROTO_VER_PLAIN, OP_MESSAGE)
    const reasons: string[] = []
    const packets = parsePackets(Buffer.concat(Array.from({ length: MAX_PACKETS_PER_FRAME + 100 }, () => empty)), (reason) => reasons.push(reason))
    expect(packets).toHaveLength(MAX_PACKETS_PER_FRAME)
    expect(reasons).toEqual(['blc_packet_limit'])
  })

  it('明文正文总量超限即终止整帧解析', () => {
    const huge = frame(PROTO_VER_PLAIN, OP_MESSAGE, Buffer.alloc(MAX_OUTPUT_BYTES + 1))
    const reasons: string[] = []
    expect(parsePackets(huge, (reason) => reasons.push(reason))).toEqual([])
    expect(reasons).toEqual(['blc_output_budget'])
  })
})

describe('心跳回包人气值', () => {
  it('前 4 字节是大端 uint32', () => {
    const payload = Buffer.alloc(8)
    payload.writeUInt32BE(2466, 0)
    expect(heartbeatTraffic(payload)).toBe(2466)
  })

  it('不足 4 字节返回 null', () => {
    expect(heartbeatTraffic(Buffer.from([1, 2]))).toBeNull()
    expect(heartbeatTraffic(Buffer.alloc(0))).toBeNull()
  })

  it('心跳回包整包可直接从帧流派生', () => {
    const body = Buffer.alloc(8)
    body.writeUInt32BE(777, 0)
    const packets = parsePackets(frame(PROTO_VER_HEARTBEAT, OP_HEARTBEAT_REPLY, body))
    expect(packets).toHaveLength(1)
    expect(heartbeatTraffic(packets[0]?.payload ?? Buffer.alloc(0))).toBe(777)
  })
})
