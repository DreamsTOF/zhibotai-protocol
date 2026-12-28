// BLC 帧头构建/解包 + zlib/brotli 多子包展开。
// 坏帧隔离：头损坏 / 帧截断 / 解压失败 / 嵌套超限 / 产出超限都只跳过那一帧并上报，同批其它帧照常产出。
// 预算是整帧级硬上限：解压尝试（成功与失败都计）、协议包数量、正文总字节都必须扣减；命中即终止本帧解析。

import { brotliDecompressSync, inflateSync } from 'node:zlib'
import {
  BLC_HEADER_LEN,
  DECOMPRESS_LIMIT_PER_FRAME,
  DECOMPRESS_LIMIT_TOTAL,
  HEARTBEAT_TRAFFIC_BYTES,
  MAX_EMBED_DEPTH,
  MAX_INFLATE_ATTEMPTS,
  MAX_OUTPUT_BYTES,
  MAX_PACKETS_PER_FRAME,
  PROTO_VER_BROTLI,
  PROTO_VER_HEARTBEAT,
  PROTO_VER_PLAIN,
  PROTO_VER_ZLIB,
} from './constants'

/** 解包产物：操作码与明文正文。 */
export interface DecodedPacket {
  readonly op: number
  readonly payload: Buffer
}

/** 坏帧回调：仅记录计数与日志，不改变解析控制流。 */
export type BadFrameSink = (reason: string, detail: string) => void

/** 写一个 16 字节 BLC 头：总长、头长 16、协议版本、操作码与序号 1。 */
export function buildHeader(len: number, version: number, op: number): Buffer {
  const out = Buffer.alloc(BLC_HEADER_LEN)
  out.writeUInt32BE(BLC_HEADER_LEN + len, 0)
  out.writeUInt16BE(BLC_HEADER_LEN, 4)
  out.writeUInt16BE(version, 6)
  out.writeUInt32BE(op, 8)
  out.writeUInt32BE(1, 12)
  return out
}

interface BlcHeader {
  readonly total: number
  readonly headerLen: number
  readonly protoVer: number
  readonly op: number
}

type HeaderParse =
  | { readonly kind: 'frame'; readonly header: BlcHeader }
  | { readonly kind: 'incomplete' }
  | { readonly kind: 'corrupt'; readonly skip: number | null }

/** 解析一个 BLC 帧头并判定帧边界是否可信。 */
export function blcHeader(bytes: Buffer): HeaderParse {
  if (bytes.length < BLC_HEADER_LEN) return { kind: 'incomplete' }
  const total = bytes.readUInt32BE(0)
  const headerLen = bytes.readUInt16BE(4)
  // total 小于头长说明长度字段已损坏，无法定位后续帧。
  if (total < BLC_HEADER_LEN) return { kind: 'corrupt', skip: null }
  // total 自洽时帧边界可信，仅跳过这一帧继续解析后续帧。
  if (headerLen < BLC_HEADER_LEN || headerLen > total) {
    return { kind: 'corrupt', skip: total <= bytes.length ? total : null }
  }
  // 帧体不足说明被截断，后续字节无法再切帧。
  if (total > bytes.length) return { kind: 'corrupt', skip: null }
  return {
    kind: 'frame',
    header: { total, headerLen, protoVer: bytes.readUInt16BE(6), op: bytes.readUInt32BE(8) },
  }
}

/** 单帧解析预算：解压、包数、正文总量共享同一份上限。 */
interface ParseBudget {
  decompressRemaining: number
  inflateAttempts: number
  packetsRemaining: number
  outputBytesRemaining: number
  halted: boolean
}

type Inflated =
  | { readonly kind: 'ok'; readonly raw: Buffer }
  | { readonly kind: 'failed'; readonly detail: string; readonly exhausted: boolean }

/** 解压压缩正文：输出上限交给解压器本身执行，失败尝试也扣预算。 */
function inflate(kind: 'zlib' | 'brotli', data: Buffer, budget: ParseBudget): Inflated {
  if (budget.inflateAttempts <= 0) return { kind: 'failed', detail: 'attempt_budget', exhausted: true }
  budget.inflateAttempts -= 1
  const limit = Math.min(DECOMPRESS_LIMIT_PER_FRAME, budget.decompressRemaining)
  if (limit <= 0) return { kind: 'failed', detail: 'budget_exhausted', exhausted: true }
  try {
    const raw = kind === 'zlib' ? inflateSync(data, { maxOutputLength: limit }) : brotliDecompressSync(data, { maxOutputLength: limit })
    budget.decompressRemaining -= raw.length
    return { kind: 'ok', raw }
  } catch (error) {
    budget.decompressRemaining -= limit
    return { kind: 'failed', detail: String(error), exhausted: budget.decompressRemaining <= 0 || budget.inflateAttempts <= 0 }
  }
}

/** 产出一条协议包前先校验包数与正文总量预算。 */
function pushPacket(out: DecodedPacket[], op: number, payload: Buffer, budget: ParseBudget, onBadFrame: BadFrameSink): void {
  if (budget.packetsRemaining <= 0) {
    budget.halted = true
    onBadFrame('blc_packet_limit', String(MAX_PACKETS_PER_FRAME))
    return
  }
  if (payload.length > budget.outputBytesRemaining) {
    budget.halted = true
    onBadFrame('blc_output_budget', String(MAX_OUTPUT_BYTES))
    return
  }
  budget.packetsRemaining -= 1
  budget.outputBytesRemaining -= payload.length
  out.push({ op, payload })
}

function expand(bytes: Buffer, depth: number, budget: ParseBudget, onBadFrame: BadFrameSink, out: DecodedPacket[]): void {
  if (budget.halted) return
  if (depth > MAX_EMBED_DEPTH) {
    onBadFrame('blc_embed_depth', String(depth))
    return
  }
  let cursor = bytes
  while (cursor.length > 0 && !budget.halted) {
    const parsed = blcHeader(cursor)
    if (parsed.kind === 'incomplete') {
      // 末尾不足一个帧头属于截断残帧，必须上报而非静默丢弃。
      onBadFrame('blc_trailer', String(cursor.length))
      return
    }
    if (parsed.kind === 'corrupt') {
      onBadFrame('blc_header', parsed.skip === null ? 'total' : 'header_len')
      if (parsed.skip === null) return
      cursor = cursor.subarray(parsed.skip)
      continue
    }
    const { total, headerLen, protoVer, op } = parsed.header
    const body = cursor.subarray(headerLen, total)
    cursor = cursor.subarray(total)
    switch (protoVer) {
      case PROTO_VER_PLAIN:
      case PROTO_VER_HEARTBEAT:
        pushPacket(out, op, body, budget, onBadFrame)
        break
      case PROTO_VER_ZLIB:
      case PROTO_VER_BROTLI: {
        const inflated = inflate(protoVer === PROTO_VER_ZLIB ? 'zlib' : 'brotli', body, budget)
        if (inflated.kind === 'failed') {
          onBadFrame(protoVer === PROTO_VER_ZLIB ? 'blc_zlib' : 'blc_brotli', inflated.detail)
          if (inflated.exhausted) budget.halted = true
          break
        }
        expand(inflated.raw, depth + 1, budget, onBadFrame, out)
        break
      }
      default:
        onBadFrame('blc_proto_ver', String(protoVer))
        break
    }
  }
}

/** 展开一条 WebSocket 帧并返回全部明文包，全程受整帧预算约束。 */
export function parsePackets(bytes: Buffer, onBadFrame: BadFrameSink = () => {}): DecodedPacket[] {
  const out: DecodedPacket[] = []
  expand(
    bytes,
    0,
    {
      decompressRemaining: DECOMPRESS_LIMIT_TOTAL,
      inflateAttempts: MAX_INFLATE_ATTEMPTS,
      packetsRemaining: MAX_PACKETS_PER_FRAME,
      outputBytesRemaining: MAX_OUTPUT_BYTES,
      halted: false,
    },
    onBadFrame,
    out,
  )
  return out
}

/** 读取心跳回包人气值：不足 4 字节返回 null，由调用方告警。 */
export function heartbeatTraffic(payload: Buffer): number | null {
  if (payload.length < HEARTBEAT_TRAFFIC_BYTES) return null
  return payload.readUInt32BE(0)
}
