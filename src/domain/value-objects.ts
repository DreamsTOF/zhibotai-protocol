// 平台标识：与采集适配器 provider 一一对应，新增平台在此收口，避免各处散落字符串。
export type PlatformId = 'bilibili' | 'huya' | 'douyin' | 'xiaohongshu'

// 直播用户值对象：跨事件复用，字段稳定。
export interface LiveUser {
  readonly uid: string
  readonly name: string
  readonly avatarUrl?: string
}

// 直播间值对象。
export interface LiveRoom {
  readonly platform: PlatformId
  readonly roomId: string
  readonly anchorUid?: string
}

// 金额值对象：一律以最小货币单位整数表达，杜绝浮点误差。
export interface Money {
  readonly amount: number
  readonly currency: 'gold' | 'coin'
}

// 大航海档位。
export type GuardTier = 'captain' | 'admiral' | 'governor'