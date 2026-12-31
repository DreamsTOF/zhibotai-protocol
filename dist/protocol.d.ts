/** 一条已展开的协议包（op + 明文正文）。 */
export interface DecodedPacket {
    readonly op: number;
    readonly payload: Buffer;
}
/** 坏帧上报回调：只用于计数与日志，不改变控制流。 */
export type BadFrameSink = (reason: string, detail: string) => void;
/** 构建 BLC 头（16 字节，大端）：len=16+payload, header_len=16, protover, op, seq=1。 */
export declare function buildHeader(len: number, version: number, op: number): Buffer;
interface BlcHeader {
    readonly total: number;
    readonly headerLen: number;
    readonly protoVer: number;
    readonly op: number;
}
type HeaderParse = {
    readonly kind: 'frame';
    readonly header: BlcHeader;
} | {
    readonly kind: 'incomplete';
} | {
    readonly kind: 'corrupt';
    readonly skip: number | null;
};
/** 解一帧 BLC 头（全模块唯一一份头解析）。 */
export declare function blcHeader(bytes: Buffer): HeaderParse;
/** 展开一个 WebSocket 帧：按 protover 递归解压，产出全部明文包（受整帧包数 / 字节预算约束）。 */
export declare function parsePackets(bytes: Buffer, onBadFrame?: BadFrameSink): DecodedPacket[];
/** 心跳回包（OP_HEARTBEAT_REPLY）正文前 4 字节是大端 uint32 人气值，其后是心跳原文。
 * why 不能按 JSON 解：官方示例正文形如 \x00\x00\x09\xa2[object Object]，整包按 UTF-8/JSON 解必然失败。
 * 不足 4 字节说明帧被截断：返回 null（由调用方告警，不静默当 0）。 */
export declare function heartbeatTraffic(payload: Buffer): number | null;
export {};
