import type { JsonValue } from './shared/json.js';
/** 从 cookie 头按精确键名取值，缺键返回 null。 */
export declare function cookieValue(cookie: string, key: string): string | null;
/** 构造 op=7 认证帧：16B 头 + JSON；uid 以十进制文本直填数字位避免大整数舍入。 */
export declare function buildAuthPayload(roomId: number, token: string, cookie: string): Buffer;
/** 构造 op=2 心跳帧（固定正文）。 */
export declare function buildHeartbeatPayload(): Buffer;
/** 弹幕服务器候选地址（按 host_list 去重）与鉴权 token。 */
export interface WsTarget {
    readonly url: string;
    readonly urls: readonly string[];
    readonly token: string;
}
export declare function wsUrlAndToken(info: JsonValue): WsTarget | null;
/** 从 get_info 响应取主播 uid：仅接受 code=0 且为正 uid 文本。 */
export declare function roomStreamerUid(info: JsonValue): string | null;
