import type { JsonValue } from './shared/json.js';
import type { CanonicalEvent } from './domain/events.js';
import type { OnlineRankSnapshot } from './pb.js';
export type BiliRoomStatus = 'live' | 'preparing' | 'cutoff' | 'lock';
/** 关注事实：canonical 事件词表没有 follow kind，作为附带事实由采集聚合 newFollowers。 */
export interface FollowFact {
    readonly uid: string;
    readonly name: string;
    readonly followType: number;
}
/** 一帧归一化结果：canonical 事件 + 不进入 canonical 词表的采集附带事实。 */
export interface NormalizedBiliFrame {
    readonly cmd: string;
    readonly events: readonly CanonicalEvent[];
    readonly follow: FollowFact | null;
    readonly roomStatus: BiliRoomStatus | null;
    readonly watched: number | null;
    /** ONLINE_RANK_V3 解码出的高能榜快照（canonical 词表无对应 kind，作为采集附带事实）。 */
    readonly onlineRank: OnlineRankSnapshot | null;
}
/** 上游 cmd 可能带冒号后缀，按第一段归类。 */
export declare function baseCmd(cmd: string): string;
export declare function isDanmakuCmd(cmd: string): boolean;
export declare function isFollowMsgType(msgType: number): boolean;
/** 一帧原始 B 站消息 → 归一化结果；输入不是合法 JSON 或缺 cmd 返回 null。 */
export declare function normalizeBiliMessage(input: string | Record<string, JsonValue>, receivedAt: number, options?: {
    readonly anchorUid?: string;
}): NormalizedBiliFrame | null;
