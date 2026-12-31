import type { LiveEventKind } from './constants'
import type { GuardTier, LiveUser, Money, PlatformId } from './value-objects'

// 所有 canonical 事件的公共基座：kind 是判别键，receivedAt 提供时间轴，platform 标明来源。
export interface LiveEventBase<K extends LiveEventKind> {
  readonly kind: K
  readonly platform: PlatformId
  readonly receivedAt: number
  /** 回放标记：true = 从 raw_feed 历史帧重算出的 canonical 事件，不是现场到达的新事实。
   * why 长期契约：只有现场新事实才允许触发真实外部副作用（自动答谢、抽奖、加班机、点歌入队）；
   * 历史重放必须能被域插件与现场事件区分开。缺省 / false = 现场事件。写者（core-data）照常幂等落库。 */
  readonly replayed?: boolean
  /** 平台无关的落库上下文：写者（core-data）据此落到具体列；生产者填它，消费者原样读取。
   * why 用开放式载荷而不是把 DB 列塞进具名字段：canonical 事件是跨平台词汇，列级事实只对写者有意义的放这里。 */
  readonly data?: Record<string, unknown>
}

export interface DanmakuReceivedEvent extends LiveEventBase<'danmaku.received'> {
  readonly user: LiveUser
  readonly text: string
}

export interface GiftReceivedEvent extends LiveEventBase<'gift.received'> {
  readonly user: LiveUser
  readonly giftId: string
  readonly giftName: string
  readonly count: number
  readonly price: Money
  readonly totalPrice: Money
}

export interface GuardPurchasedEvent extends LiveEventBase<'guard.purchased'> {
  readonly user: LiveUser
  readonly tier: GuardTier
  readonly months: number
  readonly price: Money
}

export interface EngagementLikedEvent extends LiveEventBase<'engagement.liked'> {
  readonly user: LiveUser
  readonly totalLikes: number
}

/** 在线人数采样：平台按固定间隔给出的人数点（不是点赞累计）。 */
export interface EngagementOnlineEvent extends LiveEventBase<'engagement.online'> {
  readonly count: number
  readonly timestamp: number
}

// canonical 事件判别联合：域按 kind 订阅，编译期即可窄化到具体事件形状。
export type CanonicalEvent =
  | DanmakuReceivedEvent
  | GiftReceivedEvent
  | GuardPurchasedEvent
  | EngagementLikedEvent
  | EngagementOnlineEvent

// 从判别联合中按 kind 提取具体事件类型（类型化通道据此给订阅方精确形状）。
export type EventOf<K extends LiveEventKind> = Extract<CanonicalEvent, { kind: K }>