export type PlatformId = 'bilibili' | 'huya' | 'douyin' | 'xiaohongshu';
export interface LiveUser {
    readonly uid: string;
    readonly name: string;
    readonly avatarUrl?: string;
}
export interface LiveRoom {
    readonly platform: PlatformId;
    readonly roomId: string;
    readonly anchorUid?: string;
}
export interface Money {
    readonly amount: number;
    readonly currency: 'gold' | 'coin';
}
export type GuardTier = 'captain' | 'admiral' | 'governor';
