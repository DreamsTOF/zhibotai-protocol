export declare const API_BASE_LIVE = "https://api.live.bilibili.com";
/** B 站主站 API 基址（WBI 密钥来源 nav）。 */
export declare const API_BASE_WEB = "https://api.bilibili.com";
export declare const PATH_NAV = "/x/web-interface/nav";
/** 弹幕服务器信息接口（裸 cookie 返回 -352，必须用 wbi 签名）。 */
export declare const PATH_DANMU_INFO = "/xlive/web-room/v1/index/getDanmuInfo";
/** getDanmuInfo 的 web_location 签名参数（444.8）。 */
export declare const WBI_WEB_LOCATION = "444.8";
/** 请求 UA（B 站风控要求常见浏览器 UA）。 */
export declare const HTTP_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36";
/** 上游请求超时（毫秒）。 */
export declare const HTTP_TIMEOUT_MS = 10000;
/** WBI mixin key 混淆表（B 站固定 64 项）。 */
export declare const WBI_MIXIN_TAB: readonly [46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52];
export declare const BLC_HEADER_LEN = 16;
/** BLC 帧解压嵌套层数上限：上游正常只压一层，更深只可能是坏帧。 */
export declare const MAX_EMBED_DEPTH = 4;
/** 单次解压产出上限（4 MiB）：挡住解压炸弹。 */
export declare const DECOMPRESS_LIMIT_PER_FRAME: number;
/** 一次 WebSocket 帧内累计解压产出上限（16 MiB）。 */
export declare const DECOMPRESS_LIMIT_TOTAL: number;
/** 一次 WS 帧内允许的解压尝试次数（成功与失败都计，压缩炸弹不能靠失败重试空转）。 */
export declare const MAX_INFLATE_ATTEMPTS = 64;
/** 单次 WS 帧可产出的协议包数量上限（16B 空帧铺满整帧会放大成百万 packet）。 */
export declare const MAX_PACKETS_PER_FRAME = 4096;
/** 单次 WS 帧产出的全部协议包正文总字节上限（明文与解压产出同算）。 */
export declare const MAX_OUTPUT_BYTES: number;
/** WebSocket 传输层单条消息上限（显著宽于解压上限，避免「丢一帧」升级成「断线」）。 */
export declare const WS_MAX_PAYLOAD: number;
export declare const OP_HEARTBEAT = 2;
export declare const OP_HEARTBEAT_REPLY = 3;
export declare const OP_MESSAGE = 5;
export declare const OP_AUTH = 7;
export declare const OP_AUTH_REPLY = 8;
/** 心跳回包人气值前缀长度（前 4 字节大端 uint32）。 */
export declare const HEARTBEAT_TRAFFIC_BYTES = 4;
/** 协议版本：明文 / 心跳 / zlib 多子包 / brotli 多子包。 */
export declare const PROTO_VER_PLAIN = 0;
export declare const PROTO_VER_HEARTBEAT = 1;
export declare const PROTO_VER_ZLIB = 2;
export declare const PROTO_VER_BROTLI = 3;
/** 心跳正文（B 站约定字符串）。 */
export declare const WSS_PATH_SUB = "/sub";
/** 心跳间隔（秒）。 */
export declare const HEARTBEAT_INTERVAL_SECS = 30;
/** 健康检查阈值（秒）：超过该时长没有任何入站帧（含心跳回包）即判定链路已死。 */
export declare const HEALTH_CHECK_SECS = 60;
/** 重连初始延迟（秒） / 上限（秒） / 最大次数。 */
export declare const RECONNECT_INITIAL_SECS = 1;
export declare const RECONNECT_MAX_SECS = 100;
/** 连接循环 tick（毫秒）：暂停/重连标志轮询与健康检查的公共节拍。 */
export declare const CONNECT_TICK_MS = 500;
/** zbt_auth.platform 的 B 站取值。 */
export declare const PLATFORM_BILIBILI = "bilibili";
/** 关注族 msg_type：2 关注 / 4 特别加入粉丝团 / 5 互关。 */
export declare const FOLLOW_MSG_TYPES: readonly [2, 4, 5];
/** 上舰类礼物的礼物名（决定 guard_level）。 */
export declare const GUARD_GIFT_NAMES: Readonly<Record<number, number>>;
/** 认证包声明的 protover：3 表示可收 brotli 多子包。 */
export declare const AUTH_PROTO_VER = 3;
/** 心跳帧正文固定文本。 */
export declare const HEARTBEAT_BODY = "[object Object]";
/** 计入弹幕计数的 cmd 名称集合。 */
export declare const DANMAKU_CMD_NAMES: readonly ["DANMU_MSG", "DANMU_MSG_V2", "DANMU_MSG_MIRROR"];
