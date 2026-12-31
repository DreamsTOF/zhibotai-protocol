// B 站直播协议：BLC 帧构建/解包 + zlib/brotli 多子包展开。
// 坏帧隔离：头损坏 / 帧截断 / 解压失败 / 嵌套超限 / 解压产出超限都只跳过那一帧并上报，同批其它帧照常产出——协议层没有「连接级失败」这种语义，连接级失败只由 WebSocket 读写上报。
// 预算是整帧级的硬上限：解压尝试（成功与失败都计）、协议包数量、全部正文总字节与解压产出字节都必须扣减；命中上限即终止本帧解析并上报。
import { brotliDecompressSync, inflateSync } from 'node:zlib';
import { BLC_HEADER_LEN, DECOMPRESS_LIMIT_PER_FRAME, DECOMPRESS_LIMIT_TOTAL, HEARTBEAT_TRAFFIC_BYTES, MAX_EMBED_DEPTH, MAX_INFLATE_ATTEMPTS, MAX_OUTPUT_BYTES, MAX_PACKETS_PER_FRAME, PROTO_VER_BROTLI, PROTO_VER_HEARTBEAT, PROTO_VER_PLAIN, PROTO_VER_ZLIB, } from './constants.js';
/** 构建 BLC 头（16 字节，大端）：len=16+payload, header_len=16, protover, op, seq=1。 */
export function buildHeader(len, version, op) {
    const out = Buffer.alloc(BLC_HEADER_LEN);
    out.writeUInt32BE(BLC_HEADER_LEN + len, 0);
    out.writeUInt16BE(BLC_HEADER_LEN, 4);
    out.writeUInt16BE(version, 6);
    out.writeUInt32BE(op, 8);
    out.writeUInt32BE(1, 12);
    return out;
}
/** 解一帧 BLC 头（全模块唯一一份头解析）。 */
export function blcHeader(bytes) {
    if (bytes.length < BLC_HEADER_LEN)
        return { kind: 'incomplete' };
    const total = bytes.readUInt32BE(0);
    const headerLen = bytes.readUInt16BE(4);
    // 帧长比头还短：长度字段本身坏了，下一帧从哪开始不可知。
    if (total < BLC_HEADER_LEN)
        return { kind: 'corrupt', skip: null };
    // 帧边界仍可信（total 自洽）：只跳过这一帧，后面的帧照解。
    if (headerLen < BLC_HEADER_LEN || headerLen > total) {
        return { kind: 'corrupt', skip: total <= bytes.length ? total : null };
    }
    // 帧被截断：payload 不完整，后续字节无法定位帧起点。
    if (total > bytes.length)
        return { kind: 'corrupt', skip: null };
    return {
        kind: 'frame',
        header: { total, headerLen, protoVer: bytes.readUInt16BE(6), op: bytes.readUInt32BE(8) },
    };
}
/**
 * 解压一段压缩正文。
 *
 * why 传 maxOutputLength：先解完再比大小正是压缩炸弹打死进程的路径；上限必须作用在解压器内部。
 * why 失败也扣 limit：失败尝试同样分配并解压到上限，不扣的话同帧重试次数无上界。
 */
function inflate(kind, data, budget) {
    if (budget.inflateAttempts <= 0)
        return { kind: 'failed', detail: 'attempt_budget', exhausted: true };
    budget.inflateAttempts -= 1;
    const limit = Math.min(DECOMPRESS_LIMIT_PER_FRAME, budget.decompressRemaining);
    if (limit <= 0)
        return { kind: 'failed', detail: 'budget_exhausted', exhausted: true };
    try {
        const raw = kind === 'zlib' ? inflateSync(data, { maxOutputLength: limit }) : brotliDecompressSync(data, { maxOutputLength: limit });
        budget.decompressRemaining -= raw.length;
        return { kind: 'ok', raw };
    }
    catch (error) {
        budget.decompressRemaining -= limit;
        return { kind: 'failed', detail: String(error), exhausted: budget.decompressRemaining <= 0 || budget.inflateAttempts <= 0 };
    }
}
/** 推一条协议包：先过包数与正文总字节上限。超限由调用方按 halted 终止整帧解析。 */
function pushPacket(out, op, payload, budget, onBadFrame) {
    if (budget.packetsRemaining <= 0) {
        budget.halted = true;
        onBadFrame('blc_packet_limit', String(MAX_PACKETS_PER_FRAME));
        return;
    }
    if (payload.length > budget.outputBytesRemaining) {
        budget.halted = true;
        onBadFrame('blc_output_budget', String(MAX_OUTPUT_BYTES));
        return;
    }
    budget.packetsRemaining -= 1;
    budget.outputBytesRemaining -= payload.length;
    out.push({ op, payload });
}
function expand(bytes, depth, budget, onBadFrame, out) {
    if (budget.halted)
        return;
    if (depth > MAX_EMBED_DEPTH) {
        onBadFrame('blc_embed_depth', String(depth));
        return;
    }
    let cursor = bytes;
    while (cursor.length > 0 && !budget.halted) {
        const parsed = blcHeader(cursor);
        if (parsed.kind === 'incomplete') {
            // parsePackets 是整帧入口：末尾不足 16 字节不是「还要等续包」，而是截断的残帧，必须上报而不是静默丢。
            onBadFrame('blc_trailer', String(cursor.length));
            return;
        }
        if (parsed.kind === 'corrupt') {
            onBadFrame('blc_header', parsed.skip === null ? 'total' : 'header_len');
            if (parsed.skip === null)
                return;
            cursor = cursor.subarray(parsed.skip);
            continue;
        }
        const { total, headerLen, protoVer, op } = parsed.header;
        const body = cursor.subarray(headerLen, total);
        cursor = cursor.subarray(total);
        switch (protoVer) {
            case PROTO_VER_PLAIN:
            case PROTO_VER_HEARTBEAT:
                pushPacket(out, op, body, budget, onBadFrame);
                break;
            case PROTO_VER_ZLIB:
            case PROTO_VER_BROTLI: {
                const inflated = inflate(protoVer === PROTO_VER_ZLIB ? 'zlib' : 'brotli', body, budget);
                if (inflated.kind === 'failed') {
                    onBadFrame(protoVer === PROTO_VER_ZLIB ? 'blc_zlib' : 'blc_brotli', inflated.detail);
                    if (inflated.exhausted)
                        budget.halted = true;
                    break;
                }
                expand(inflated.raw, depth + 1, budget, onBadFrame, out);
                break;
            }
            default:
                onBadFrame('blc_proto_ver', String(protoVer));
                break;
        }
    }
}
/** 展开一个 WebSocket 帧：按 protover 递归解压，产出全部明文包（受整帧包数 / 字节预算约束）。 */
export function parsePackets(bytes, onBadFrame = () => { }) {
    const out = [];
    expand(bytes, 0, {
        decompressRemaining: DECOMPRESS_LIMIT_TOTAL,
        inflateAttempts: MAX_INFLATE_ATTEMPTS,
        packetsRemaining: MAX_PACKETS_PER_FRAME,
        outputBytesRemaining: MAX_OUTPUT_BYTES,
        halted: false,
    }, onBadFrame, out);
    return out;
}
/** 心跳回包（OP_HEARTBEAT_REPLY）正文前 4 字节是大端 uint32 人气值，其后是心跳原文。
 * why 不能按 JSON 解：官方示例正文形如 \x00\x00\x09\xa2[object Object]，整包按 UTF-8/JSON 解必然失败。
 * 不足 4 字节说明帧被截断：返回 null（由调用方告警，不静默当 0）。 */
export function heartbeatTraffic(payload) {
    if (payload.length < HEARTBEAT_TRAFFIC_BYTES)
        return null;
    return payload.readUInt32BE(0);
}
