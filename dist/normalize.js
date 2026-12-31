// B 站原始消息 → 本包 canonical 事件（纯函数：不读时钟、不碰网络与库）。
// 只做最小可用子集：明文 JSON 的 DANMU_MSG / SEND_GIFT / INTERACT_WORD / GUARD_BUY / SUPER_CHAT_MESSAGE / 点赞 / 在线人数 / 播态，以及 data.pb 的 SEND_GIFT_V2 / INTERACT_WORD_V2 / ONLINE_RANK_V3。
// 缺字段一律不臆造：认不出的 cmd 与缺关键字段的帧返回空事件。
import { isPositiveUid, parseJsonLossless, uidText } from './shared/json.js';
import { DANMAKU_CMD_NAMES, FOLLOW_MSG_TYPES, GUARD_GIFT_NAMES, PLATFORM_BILIBILI } from './constants.js';
import { decodeInteractWord, decodeOnlineRankV3, decodeSendGiftV2 } from './pb.js';
function recordOf(value) {
    return value !== null && value !== undefined && typeof value === 'object' && !Array.isArray(value)
        ? value
        : null;
}
function arrayOf(value) {
    return Array.isArray(value) ? value : [];
}
function numberOf(value) {
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : 0;
    }
    return 0;
}
function textOf(value) {
    return typeof value === 'string' ? value : '';
}
function has(value) {
    return value !== undefined && value !== null;
}
function uidOf(value) {
    const text = uidText(value);
    return text === '' ? '0' : text;
}
function idText(value) {
    if (typeof value === 'string')
        return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
        return String(value);
    return '';
}
function firstPositiveUid(...values) {
    for (const value of values)
        if (isPositiveUid(value))
            return value;
    return '';
}
/** 上游 cmd 可能带冒号后缀，按第一段归类。 */
export function baseCmd(cmd) {
    return cmd.split(':')[0] ?? cmd;
}
export function isDanmakuCmd(cmd) {
    return DANMAKU_CMD_NAMES.includes(baseCmd(cmd));
}
export function isFollowMsgType(msgType) {
    return FOLLOW_MSG_TYPES.includes(msgType);
}
function guardGiftLevel(giftId) {
    const level = GUARD_GIFT_NAMES[giftId];
    return level === undefined ? 0 : level;
}
function guardTier(level) {
    if (level === 1)
        return 'governor';
    if (level === 2)
        return 'admiral';
    return 'captain';
}
function httpsUrl(raw) {
    const text = raw.trim();
    const rest = text.startsWith('https://') ? text.slice(8) : text.startsWith('http://') ? text.slice(7) : text.startsWith('//') ? text.slice(2) : null;
    if (rest === null || rest === '')
        return null;
    return 'https://' + rest;
}
function secToMs(seconds) {
    return seconds > 0 ? seconds * 1000 : 0;
}
function giftNum(value) {
    const parsed = numberOf(value);
    return parsed > 0 ? parsed : 1;
}
function frameMsgId(payload) {
    const top = idText(payload.msg_id);
    if (top !== '')
        return top;
    return idText(recordOf(payload.data)?.msg_id);
}
/** 币种归一到 gold/silver：未知取值按银瓜子并标记降级，避免虚增收入。 */
function coinTypeOf(value) {
    const raw = textOf(value).trim();
    if (raw === '' || raw === 'gold')
        return { coinType: 'gold', currency: 'gold', raw: 'gold', unknown: false };
    if (raw === 'silver')
        return { coinType: 'silver', currency: 'coin', raw, unknown: false };
    return { coinType: 'silver', currency: 'coin', raw, unknown: true };
}
function liveUser(uid, name, face) {
    return face === null ? { uid, name } : { uid, name, avatarUrl: face };
}
function frame(cmd, events, extra = {}) {
    return { cmd, events, follow: null, roomStatus: null, watched: null, onlineRank: null, ...extra };
}
function normalizeDanmu(cmd, payload, receivedAt, anchorUid) {
    const data = recordOf(payload.data);
    const info = arrayOf(payload.info).length > 0 ? arrayOf(payload.info) : arrayOf(data?.info);
    const head = arrayOf(info[0]);
    const user = arrayOf(info[2]);
    const medal = arrayOf(info[3]);
    const mode = recordOf(head[15]);
    const uid = uidOf(user[0]);
    const uname = textOf(user[1]);
    const text = textOf(info[1]);
    const face = httpsUrl(textOf(recordOf(recordOf(mode?.user)?.base)?.face));
    const medalTarget = uidText(medal[12]);
    const medalLevel = numberOf(medal[0]);
    const guardLevel = numberOf(info[7]);
    const wealthLevel = numberOf(arrayOf(info[16])[0]);
    const fields = { cmd: cmd === 'DANMU_MSG_MIRROR' ? 'DANMU_MSG_MIRROR' : 'DANMU_MSG' };
    if (face !== null)
        fields.face = face;
    if (medalLevel > 0)
        fields.medalLevel = medalLevel;
    if (isPositiveUid(medalTarget))
        fields.medalRuid = medalTarget;
    fields.isFanMedal = isPositiveUid(medalTarget) && medalTarget === anchorUid;
    if (guardLevel > 0)
        fields.guardLevel = guardLevel;
    if (wealthLevel > 0)
        fields.wealthLevel = wealthLevel;
    const event = {
        kind: 'danmaku.received',
        platform: PLATFORM_BILIBILI,
        receivedAt,
        user: liveUser(uid, uname, face),
        text,
        data: fields,
    };
    return frame(cmd, [event]);
}
function normalizeInteract(cmd, payload, receivedAt, anchorUid) {
    const data = recordOf(payload.data) ?? {};
    const uid = uidOf(data.uid);
    const uname = textOf(data.uname);
    const msgType = numberOf(data.msg_type);
    if (uid === '0' && msgType === 0)
        return frame(cmd, []);
    const uinfo = recordOf(data.uinfo);
    const base = recordOf(uinfo?.base);
    const medalRaw = recordOf(uinfo?.medal);
    const fansMedal = recordOf(data.fans_medal);
    const face = httpsUrl(textOf(base?.face));
    const guardLevel = numberOf(data.privilege_type) || numberOf(recordOf(uinfo?.guard)?.level) || numberOf(medalRaw?.guard_level);
    const medalTarget = firstPositiveUid(uidText(medalRaw?.ruid), uidText(fansMedal?.target_id));
    const medalLevel = numberOf(medalRaw?.level);
    const isFollow = isFollowMsgType(msgType);
    const fields = { cmd: 'INTERACT_WORD', msgType, isFollow };
    if (guardLevel > 0)
        fields.guardLevel = guardLevel;
    if (medalLevel > 0)
        fields.medalLevel = medalLevel;
    if (isPositiveUid(medalTarget))
        fields.medalRuid = medalTarget;
    fields.isFanMedal = isPositiveUid(medalTarget) && medalTarget === anchorUid;
    const event = {
        kind: 'danmaku.received',
        platform: PLATFORM_BILIBILI,
        receivedAt,
        user: liveUser(uid, uname, face),
        text: '',
        data: fields,
    };
    return frame(cmd, [event], { follow: isFollow ? { uid, name: uname, followType: msgType } : null });
}
function normalizeGift(cmd, payload, receivedAt, anchorUid) {
    const data = recordOf(payload.data) ?? {};
    const giftId = numberOf(data.giftId) || numberOf(data.gift_id);
    const giftName = textOf(data.giftName) || textOf(data.gift_name);
    if (giftId <= 0 && giftName === '')
        return frame(cmd, []);
    const uid = uidOf(data.uid);
    const uname = textOf(data.uname);
    const num = giftNum(data.num);
    const price = numberOf(data.price);
    const totalCoin = numberOf(data.total_coin);
    const blind = recordOf(data.blind_gift);
    const blindName = textOf(blind?.original_gift_name) || textOf(data.blind_gift_name);
    const blindOriginal = numberOf(blind?.original_gift_price) || numberOf(data.blind_price);
    const isBlind = blindName !== '' || blindOriginal > 0;
    // 盲盒总额按开出单价 × 件数；普通礼物优先 total_coin，缺省用 price × num。
    const totalPrice = isBlind ? price * num : totalCoin > 0 ? totalCoin : price * num;
    const coin = coinTypeOf(data.coin_type);
    const guardLevel = guardGiftLevel(giftId);
    const face = httpsUrl(textOf(data.face));
    const medalInfo = recordOf(data.medal_info);
    const medalTarget = medalInfo === null ? '' : uidText(medalInfo.target_id);
    const medalLevel = medalInfo === null ? 0 : numberOf(medalInfo.medal_level);
    const fields = {
        cmd: cmd === 'SEND_GIFT_V2' ? 'SEND_GIFT_V2' : 'SEND_GIFT',
        coinType: coin.coinType,
        guardLevel,
        isBlindGift: isBlind,
        blindGiftName: blindName,
        blindPrice: blindOriginal,
        msgId: frameMsgId(payload) || idText(data.tid),
        isFanMedal: isPositiveUid(medalTarget) && medalTarget === anchorUid,
    };
    if (medalLevel > 0)
        fields.medalLevel = medalLevel;
    if (isPositiveUid(medalTarget))
        fields.medalRuid = medalTarget;
    if (coin.unknown)
        fields.degraded = 'gift_coin_type=' + coin.raw;
    const priceMoney = { amount: price, currency: coin.currency };
    const totalMoney = { amount: totalPrice, currency: coin.currency };
    const event = {
        kind: 'gift.received',
        platform: PLATFORM_BILIBILI,
        receivedAt,
        user: liveUser(uid, uname, face),
        giftId: String(giftId),
        giftName,
        count: num,
        price: priceMoney,
        totalPrice: totalMoney,
        data: fields,
    };
    return frame(cmd, [event]);
}
function normalizeGuardBuy(cmd, payload, receivedAt, anchorUid) {
    const data = recordOf(payload.data) ?? {};
    const guardLevel = numberOf(data.guard_level);
    if (guardLevel < 1 || guardLevel > 3)
        return frame(cmd, []);
    const uid = uidOf(data.uid);
    const senderBase = recordOf(recordOf(data.sender_uinfo)?.base);
    const uname = textOf(data.username) || textOf(data.uname) || textOf(senderBase?.name);
    const face = httpsUrl(textOf(data.face)) ?? httpsUrl(textOf(senderBase?.face));
    const months = giftNum(data.num);
    const price = numberOf(data.price);
    const startMs = secToMs(numberOf(data.start_time));
    const endMs = secToMs(numberOf(data.end_time));
    const medalInfo = recordOf(data.medal_info);
    const medalTarget = medalInfo === null ? '' : uidText(medalInfo.target_id);
    const fields = {
        cmd: 'GUARD_BUY',
        guardLevel,
        giftId: numberOf(data.gift_id) || numberOf(data.giftId),
        giftName: textOf(data.gift_name) || textOf(data.giftName),
        months,
        startMs: startMs > 0 ? startMs : null,
        endMs: endMs > 0 ? endMs : null,
        source: 'guard_buy',
        msgId: frameMsgId(payload),
        isFanMedal: isPositiveUid(medalTarget) && medalTarget === anchorUid,
    };
    const event = {
        kind: 'guard.purchased',
        platform: PLATFORM_BILIBILI,
        receivedAt,
        user: liveUser(uid, uname, face),
        tier: guardTier(guardLevel),
        months,
        price: { amount: price, currency: 'gold' },
        data: fields,
    };
    return frame(cmd, [event]);
}
function normalizeSuperChat(cmd, payload, receivedAt, anchorUid) {
    const data = recordOf(payload.data) ?? {};
    const userInfo = recordOf(data.user_info) ?? {};
    const uid = uidOf(data.uid);
    const uname = textOf(userInfo.uname) || textOf(data.uname);
    const priceYuan = numberOf(data.price);
    const priceCoin = priceYuan * 1000;
    const message = textOf(data.message);
    const face = httpsUrl(textOf(userInfo.face) || textOf(data.face));
    const scGift = recordOf(data.gift) ?? {};
    const scGiftId = numberOf(scGift.gift_id);
    const scGiftNum = numberOf(scGift.num) || 1;
    const giftName = textOf(scGift.gift_name) || '醒目留言';
    const medalInfo = recordOf(data.medal_info);
    const medalTarget = medalInfo === null ? '' : uidText(medalInfo.target_id);
    const fields = {
        cmd: 'SUPER_CHAT_MESSAGE',
        priceYuan,
        message,
        scId: numberOf(data.id),
        durationMs: secToMs(numberOf(data.time)),
        startMs: secToMs(numberOf(data.start_time)),
        endMs: secToMs(numberOf(data.end_time)),
        guardLevel: numberOf(userInfo.guard_level),
        msgId: frameMsgId(payload),
        isFanMedal: isPositiveUid(medalTarget) && medalTarget === anchorUid,
    };
    const event = {
        kind: 'gift.received',
        platform: PLATFORM_BILIBILI,
        receivedAt,
        user: liveUser(uid, uname, face),
        giftId: String(scGiftId),
        giftName,
        count: scGiftNum,
        price: { amount: priceCoin, currency: 'gold' },
        totalPrice: { amount: priceCoin, currency: 'gold' },
        data: fields,
    };
    return frame(cmd, [event]);
}
function normalizeLike(cmd, payload, receivedAt) {
    const data = recordOf(payload.data) ?? {};
    const uid = uidOf(data.uid);
    const uname = textOf(data.uname);
    const dmscore = numberOf(data.dmscore);
    const fields = { cmd: 'LIKE_INFO_V3_CLICK' };
    const likeText = textOf(data.like_text);
    if (likeText !== '')
        fields.likeText = likeText;
    const likeIcon = httpsUrl(textOf(data.like_icon));
    if (likeIcon !== null)
        fields.likeIcon = likeIcon;
    const unameColor = textOf(data.uname_color);
    if (unameColor !== '')
        fields.unameColor = unameColor;
    const event = {
        kind: 'engagement.liked',
        platform: PLATFORM_BILIBILI,
        receivedAt,
        user: { uid, name: uname },
        totalLikes: dmscore,
        data: fields,
    };
    return frame(cmd, [event]);
}
function normalizeOnlineCount(cmd, payload, receivedAt) {
    const data = recordOf(payload.data) ?? {};
    const raw = has(data.count) ? data.count : has(data.online_count) ? data.online_count : null;
    if (raw === null)
        return frame(cmd, []);
    const count = numberOf(raw);
    const event = {
        kind: 'engagement.online',
        platform: PLATFORM_BILIBILI,
        receivedAt,
        count,
        timestamp: Math.floor(receivedAt / 1000),
        data: { cmd: 'ONLINE_RANK_COUNT' },
    };
    return frame(cmd, [event]);
}
/** data.pb 的 base64 文本 → 字节；缺字段或空串返回 null。 */
function pbPayloadBytes(payload) {
    const data = recordOf(payload.data);
    if (data === null)
        return null;
    const pb = data.pb;
    if (typeof pb !== 'string' || pb === '')
        return null;
    return Buffer.from(pb, 'base64');
}
/** 盲盒盒价：original_gift_price 优先，缺省按 total_coin / num 向上取整。 */
function resolveBlindPrice(original, totalCoin, num) {
    if (original > 0)
        return original;
    if (totalCoin > 0 && num > 0)
        return Math.ceil(totalCoin / num);
    return 0;
}
/** SEND_GIFT_V2 的 data.pb → 逐件 gift.received：盲盒按 price×num，普通礼物优先 total_coin，缺省 price×num。 */
function normalizeGiftPb(cmd, payload, receivedAt, anchorUid, pb) {
    const data = recordOf(payload.data) ?? {};
    const frameId = frameMsgId(payload);
    const uid = pb.uid;
    const uname = pb.uname;
    const face = httpsUrl(pb.face ?? '');
    const guardLevel = numberOf(data.guard_level) || pb.guardLevel || (pb.gifts[0] === undefined ? 0 : guardGiftLevel(pb.gifts[0].giftId));
    const medalTarget = pb.medalTargetId ?? '';
    const isFanMedal = isPositiveUid(medalTarget) && medalTarget === anchorUid;
    const blindName = pb.blindGiftName ?? '';
    const isBlind = blindName !== '';
    const events = pb.gifts.map((item, index) => {
        const coin = coinTypeOf(item.coinType);
        const totalPrice = isBlind ? item.price * item.num : item.totalCoin > 0 ? item.totalCoin : item.price * item.num;
        const blindPrice = isBlind ? resolveBlindPrice(pb.blindGiftPrice, item.totalCoin, item.num) : 0;
        const msgId = item.tid !== '' ? item.tid : frameId === '' ? '' : pb.gifts.length > 1 ? frameId + ':' + String(index) : frameId;
        const fields = {
            cmd: 'SEND_GIFT_V2',
            coinType: coin.coinType,
            guardLevel,
            isBlindGift: isBlind,
            blindGiftName: blindName,
            blindPrice,
            msgId,
            isFanMedal,
        };
        if (pb.medalLevel > 0)
            fields.medalLevel = pb.medalLevel;
        if (isPositiveUid(medalTarget))
            fields.medalRuid = medalTarget;
        if (pb.wealthLevel !== null && pb.wealthLevel > 0)
            fields.wealthLevel = pb.wealthLevel;
        if (coin.unknown)
            fields.degraded = 'gift_coin_type=' + coin.raw;
        return {
            kind: 'gift.received',
            platform: PLATFORM_BILIBILI,
            receivedAt,
            user: liveUser(uid, uname, face),
            giftId: String(item.giftId),
            giftName: item.giftName,
            count: item.num,
            price: { amount: item.price, currency: coin.currency },
            totalPrice: { amount: totalPrice, currency: coin.currency },
            data: fields,
        };
    });
    return frame(cmd, events);
}
/** INTERACT_WORD_V2 的 data.pb → danmaku.received；msgType / 舰长等级 / 粉丝牌归属与明文帧同口径。 */
function normalizeInteractPb(cmd, receivedAt, anchorUid, pb) {
    const uid = pb.uid;
    const uname = pb.uname;
    const msgType = pb.msgType;
    if (uid === '0' && msgType === 0)
        return frame(cmd, []);
    const face = httpsUrl(pb.face ?? '');
    const guardLevel = pb.guardLevel ?? 0;
    const medalTarget = pb.fansMedalTargetId ?? '';
    const medalLevel = pb.medalLevel;
    const isFollow = isFollowMsgType(msgType);
    const fields = { cmd: 'INTERACT_WORD', msgType, isFollow };
    if (guardLevel > 0)
        fields.guardLevel = guardLevel;
    if (medalLevel > 0)
        fields.medalLevel = medalLevel;
    if (isPositiveUid(medalTarget))
        fields.medalRuid = medalTarget;
    fields.isFanMedal = isPositiveUid(medalTarget) && medalTarget === anchorUid;
    const event = {
        kind: 'danmaku.received',
        platform: PLATFORM_BILIBILI,
        receivedAt,
        user: liveUser(uid, uname, face),
        text: '',
        data: fields,
    };
    return frame(cmd, [event], { follow: isFollow ? { uid, name: uname, followType: msgType } : null });
}
const ROOM_STATUS = {
    LIVE: 'live',
    PREPARING: 'preparing',
    CUT_OFF: 'cutoff',
    ROOM_LOCK: 'lock',
};
/** 一帧原始 B 站消息 → 归一化结果；输入不是合法 JSON 或缺 cmd 返回 null。 */
export function normalizeBiliMessage(input, receivedAt, options = {}) {
    let payload;
    if (typeof input === 'string') {
        let parsed;
        try {
            parsed = parseJsonLossless(input);
        }
        catch {
            return null;
        }
        payload = recordOf(parsed);
    }
    else {
        payload = recordOf(input);
    }
    if (payload === null)
        return null;
    const rawCmd = payload.cmd;
    if (typeof rawCmd !== 'string' || rawCmd === '')
        return null;
    const cmd = baseCmd(rawCmd);
    const anchorUid = options.anchorUid ?? '';
    switch (cmd) {
        case 'DANMU_MSG':
        case 'DANMU_MSG_V2':
        case 'DANMU_MSG_MIRROR':
            return normalizeDanmu(cmd, payload, receivedAt, anchorUid);
        case 'SEND_GIFT':
            return normalizeGift(cmd, payload, receivedAt, anchorUid);
        case 'SEND_GIFT_V2': {
            const bytes = pbPayloadBytes(payload);
            if (bytes === null)
                return normalizeGift(cmd, payload, receivedAt, anchorUid);
            try {
                return normalizeGiftPb(cmd, payload, receivedAt, anchorUid, decodeSendGiftV2(bytes));
            }
            catch {
                return frame(cmd, []);
            }
        }
        case 'INTERACT_WORD':
            return normalizeInteract(cmd, payload, receivedAt, anchorUid);
        case 'INTERACT_WORD_V2': {
            const bytes = pbPayloadBytes(payload);
            if (bytes === null)
                return normalizeInteract(cmd, payload, receivedAt, anchorUid);
            try {
                return normalizeInteractPb(cmd, receivedAt, anchorUid, decodeInteractWord(bytes));
            }
            catch {
                return frame(cmd, []);
            }
        }
        case 'GUARD_BUY':
            return normalizeGuardBuy(cmd, payload, receivedAt, anchorUid);
        case 'SUPER_CHAT_MESSAGE':
            return normalizeSuperChat(cmd, payload, receivedAt, anchorUid);
        case 'LIKE_INFO_V3_CLICK':
        case 'LIKE_CLICK':
            return normalizeLike(cmd, payload, receivedAt);
        case 'ONLINE_RANK_COUNT':
            return normalizeOnlineCount(cmd, payload, receivedAt);
        case 'ONLINE_RANK_V3': {
            const bytes = pbPayloadBytes(payload);
            if (bytes === null)
                return frame(cmd, []);
            try {
                return frame(cmd, [], { onlineRank: decodeOnlineRankV3(bytes) });
            }
            catch {
                return frame(cmd, []);
            }
        }
        case 'WATCHED_CHANGE': {
            const data = recordOf(payload.data) ?? {};
            return frame(cmd, [], { watched: has(data.num) ? numberOf(data.num) : null });
        }
        default: {
            const status = ROOM_STATUS[cmd];
            return status === undefined ? frame(cmd, []) : frame(cmd, [], { roomStatus: status });
        }
    }
}
