// B 站直播协议与归一化的常量真源：帧头 / 操作码 / 协议版本 / 预算上限 / 心跳与重连 / WBI / 礼物与互动口径。

/** 弹幕服务器信息接口：需 WBI 签名，否则被风控拒绝。 */
export const PATH_DANMU_INFO = '/xlive/web-room/v1/index/getDanmuInfo'
/** 主站 nav 接口：WBI 密钥来源。 */
export const PATH_NAV = '/x/web-interface/nav'
/** getDanmuInfo 的 web_location 签名参数。 */
export const WBI_WEB_LOCATION = '444.8'
export const API_BASE_LIVE = 'https://api.live.bilibili.com'
export const API_BASE_WEB = 'https://api.bilibili.com'
/** 上游请求使用的浏览器 UA（B 站风控要求）。 */
export const HTTP_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36'
/** 上游 HTTP 请求超时（毫秒）。 */
export const HTTP_TIMEOUT_MS = 10_000
/** WBI 重排索引表：64 项固定置换。 */
export const WBI_MIXIN_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28,
  14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21,
  56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
] as const

export const BLC_HEADER_LEN = 16
/** 解压递归层数上限：超过即视为坏帧。 */
export const MAX_EMBED_DEPTH = 4
/** 单次解压输出上限（4 MiB），限制解压炸弹。 */
export const DECOMPRESS_LIMIT_PER_FRAME = 4 * 1024 * 1024
/** 单个 WebSocket 帧累计解压输出上限（16 MiB）。 */
export const DECOMPRESS_LIMIT_TOTAL = 16 * 1024 * 1024
/** 单帧解压尝试上限（失败尝试同样计数）。 */
export const MAX_INFLATE_ATTEMPTS = 64
/** 单帧可产出的协议包数量上限。 */
export const MAX_PACKETS_PER_FRAME = 4096
/** 单帧产出的协议包正文总字节上限。 */
export const MAX_OUTPUT_BYTES = 16 * 1024 * 1024
/** WebSocket 传输层单条消息上限（64 MiB）。 */
export const WS_MAX_PAYLOAD = 64 * 1024 * 1024

export const OP_HEARTBEAT = 2
export const OP_HEARTBEAT_REPLY = 3
export const OP_MESSAGE = 5
export const OP_AUTH = 7
export const OP_AUTH_REPLY = 8
/** 心跳回包人气值前缀字节数（大端 uint32）。 */
export const HEARTBEAT_TRAFFIC_BYTES = 4

/** 帧协议版本：0 明文 / 1 心跳 / 2 zlib / 3 brotli。 */
export const PROTO_VER_PLAIN = 0
export const PROTO_VER_HEARTBEAT = 1
export const PROTO_VER_ZLIB = 2
export const PROTO_VER_BROTLI = 3
/** 认证包声明的 protover：3 表示可收 brotli 多子包。 */
export const AUTH_PROTO_VER = 3
/** 心跳帧正文固定文本。 */
export const HEARTBEAT_BODY = '[object Object]'
export const WSS_PATH_SUB = '/sub'

/** 心跳发送间隔（秒）。 */
export const HEARTBEAT_INTERVAL_SECS = 30
/** 入站静默超过该秒数即判定链路失效。 */
export const HEALTH_CHECK_SECS = 60
/** 重连初始延迟（秒） / 上限（秒）：7×24 采集不设永久放弃次数，退避到上限后继续重试。 */
export const RECONNECT_INITIAL_SECS = 1
export const RECONNECT_MAX_SECS = 100
/** 连接循环检查心跳与健康状态的节拍（毫秒）。 */
export const CONNECT_TICK_MS = 500

export const PLATFORM_BILIBILI = 'bilibili'
/** 关注类互动 msg_type：2 关注 / 4 加团 / 5 互关。 */
export const FOLLOW_MSG_TYPES = [2, 4, 5] as const
/** 计入弹幕计数的 cmd 名称集合。 */
export const DANMAKU_CMD_NAMES = ['DANMU_MSG', 'DANMU_MSG_V2', 'DANMU_MSG_MIRROR'] as const
/** 上舰礼物的礼物 id 到大航海等级映射（1 总督 / 2 提督 / 3 舰长）。 */
export const GUARD_GIFT_NAMES: Readonly<Record<number, number>> = {
  10005: 1,
  10004: 2,
  10003: 3,
}
