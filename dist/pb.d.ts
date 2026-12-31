/** SEND_GIFT_V2 的一条礼物快照（协议层口径，不做金额换算）。 */
export interface GiftItemSnapshot {
    readonly giftId: number;
    readonly giftName: string;
    /** 上游本次送礼行为的唯一标识（SEND_GIFT_V2 的 GiftItem.tid）：收礼去重的逐件身份。 */
    readonly tid: string;
    /** 礼物件数：缺字段按 1（绝不落数量 0 的行）。 */
    readonly num: number;
    readonly price: number;
    readonly totalCoin: number;
    readonly coinType: string;
    readonly action: string;
    /** 礼物图：img_basic → webp → img_gif 回落，全空为空串。 */
    readonly giftImg: string;
    readonly batchComboId: string;
    readonly comboTotalCoin: number | null;
    readonly comboStayTime: number | null;
}
/** SEND_GIFT_V2 顶层快照。 */
export interface SendGiftSnapshot {
    readonly uid: string;
    readonly uname: string;
    readonly face: string | null;
    readonly guardLevel: number;
    readonly medalLevel: number;
    readonly wealthLevel: number | null;
    readonly medalName: string | null;
    readonly medalColor: number | null;
    readonly medalIsLight: boolean | null;
    readonly medalTargetId: string | null;
    /** 盲盒原始礼物名（非盲盒为 null）。 */
    readonly blindGiftName: string | null;
    /** 盲盒盒价（original_gift_price，金瓜子）；缺省 0。 */
    readonly blindGiftPrice: number;
    readonly gifts: readonly GiftItemSnapshot[];
}
/** INTERACT_WORD_V2 顶层快照。 */
export interface InteractWordSnapshot {
    readonly uid: string;
    readonly uname: string;
    /** 1 进入 / 2 关注 / 3 分享 / 4 特别加入粉丝团 / 5 互关。 */
    readonly msgType: number;
    readonly timestamp: number;
    readonly face: string | null;
    readonly medalLevel: number;
    readonly guardLevel: number | null;
    /** 粉丝牌所属主播 uid（判定「戴的是不是本房间的牌子」的输入）。 */
    readonly fansMedalTargetId: string | null;
    readonly fansMedalRoomId: number | null;
    readonly medalName: string | null;
    readonly medalColor: number | null;
    readonly medalGuardIcon: string | null;
    readonly medalIsLight: boolean | null;
}
/** 解码 SEND_GIFT_V2 的 data.pb。 */
export declare function decodeSendGiftV2(bytes: Uint8Array): SendGiftSnapshot;
/** 解码 INTERACT_WORD_V2 的 data.pb。 */
export declare function decodeInteractWord(bytes: Uint8Array): InteractWordSnapshot;
/** ONLINE_RANK_V3 的一条高能榜用户。 */
export interface OnlineRankUserSnapshot {
    /** 神秘用户（is_mystery）没有 uid：样本里 33/586 项缺此字段。 */
    readonly uid: string;
    readonly uname: string;
    readonly face: string | null;
    /** 上游给的是字符串数字（如 "520"）：可能是 64 位贡献值，原样保留避免 Number 精度损失。 */
    readonly score: string;
    readonly rank: number;
    readonly guardLevel: number | null;
    readonly isMystery: boolean;
    readonly medalLevel: number;
    readonly medalName: string | null;
    readonly medalColor: number | null;
    readonly medalGuardLevel: number | null;
    readonly wealthLevel: number | null;
}
/** ONLINE_RANK_V3 的高能榜快照。 */
export interface OnlineRankSnapshot {
    readonly rankType: string;
    readonly users: readonly OnlineRankUserSnapshot[];
}
/** 解码 ONLINE_RANK_V3 的 data.pb（高能榜）。 */
export declare function decodeOnlineRankV3(bytes: Uint8Array): OnlineRankSnapshot;
