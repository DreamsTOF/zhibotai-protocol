// live 领域事件 kind 的词汇真源：canonical 事件判别键与类型化通道订阅键共用这一份联合。
// 该类型随协议包自包含，管理端与桌面端都从 @zbt/bili-live-protocol 引用。
export type LiveEventKind =
  | 'danmaku.received'
  | 'gift.received'
  | 'guard.purchased'
  | 'engagement.liked'
  | 'engagement.online'