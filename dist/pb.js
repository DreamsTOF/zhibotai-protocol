// protobuf 解码：SEND_GIFT_V2 / INTERACT_WORD_V2 / ONLINE_RANK_V3 的载荷在 data.pb。
// 字段号不在这里手写：.proto 是唯一真源（docs/reference/protocol/*.proto），运行时由 protobufjs 解析并解码；本文件只保留「生成类型 → 本仓业务结构」的映射与口径归一（数量缺省 1、0 级舰长归一 null）。
import protobuf from 'protobufjs';
import { AppError } from './error.js';
import { isPositiveUid, uidText } from './shared/json.js';
import { INTERACT_WORD_V2_PROTO, ONLINE_RANK_V3_PROTO, SEND_GIFT_V2_PROTO } from './proto-text.js';
// proto 原文由 tools/codegen/proto-text.mjs 从 docs/reference/protocol 生成内联（见 proto-text.ts 头部）。
// 不在运行时 readFileSync：主进程模块加载期就要有定义，而仓库相对路径在安装包里不存在。
/** 每个 .proto 一个独立 Root。
 * why 不共用一个 Root：两份 .proto 各自定义 Base / UserInfo / Medal / GroupMedalBrief 等同名 message，塞进同一个 Root 会在解析第二份时就以 duplicate name 失败；两份都无 import，独立 Root 语义等价。 */
function loadType(source, typeName) {
    const root = new protobuf.Root();
    root.resolvePath = (_origin, target) => target;
    // keepCase：默认会把 snake_case 字段名转成 camelCase，而本文件的映射按 .proto 原名取值。
    protobuf.parse(source, root, { keepCase: true });
    return root.lookupType(typeName);
}
const SendGiftV2Type = loadType(SEND_GIFT_V2_PROTO, 'SendGiftV2');
const InteractWordV2Type = loadType(INTERACT_WORD_V2_PROTO, 'InteractWordV2');
const OnlineRankV3Type = loadType(ONLINE_RANK_V3_PROTO, 'OnlineRankV3');
function recordOf(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
}
function numberOf(value) {
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : 0;
    }
    // protobufjs 用 Long 表示 int64：统一取数（B 站这些字段都远小于 2^53）。
    if (value !== null && typeof value === 'object') {
        const asLong = value;
        if (typeof asLong.toNumber === 'function')
            return asLong.toNumber();
    }
    return 0;
}
/** int64 字段的 uid 文本：protobufjs 用 Long 表示 int64，Long.toString() 十进制精确，绝不 toNumber()。 */
function pbUid(value) {
    if (value !== null && typeof value === 'object')
        return uidText(String(value));
    return uidText(value);
}
/** pb uid：缺失/0 归一为 '0'（未知）。 */
function pbUidOf(value) {
    const text = pbUid(value);
    return isPositiveUid(text) ? text : '0';
}
/** 可空的正 uid（0/缺字段归一 null）。 */
function positiveUidOrNull(value) {
    const text = pbUid(value);
    return isPositiveUid(text) ? text : null;
}
function firstPositiveUid(...values) {
    for (const value of values)
        if (isPositiveUid(value))
            return value;
    return '';
}
function textOf(value) {
    return typeof value === 'string' ? value : '';
}
function optionalText(value) {
    const text = textOf(value);
    return text === '' ? null : text;
}
/**
 * proto3 标量缺省不在 own property 上（protobufjs 读缺省值返回 Long(0)）：先用 own 判定「上游确实给了」，
 * 给了才用 numberOf 转布尔——int64 是 Long 对象，直接 typeof === 'number' 恒假。
 */
function optionalBool(record, key) {
    if (!Object.prototype.hasOwnProperty.call(record, key))
        return null;
    return numberOf(record[key]) !== 0;
}
/** 0 与缺字段都归一为 null：不造 0 级舰长、不造 0 秒连击窗口。 */
function positiveOrAbsent(value) {
    const parsed = numberOf(value);
    return parsed > 0 ? parsed : null;
}
function decodeError(error) {
    return new AppError('upstream.response_invalid', 'protobuf 解码失败: ' + String(error));
}
function mapGiftItem(value) {
    const item = recordOf(value) ?? {};
    const material = recordOf(item.gift_info) ?? {};
    const imgBasic = textOf(material.img_basic);
    const webp = textOf(material.webp);
    const gif = textOf(material.img_gif);
    const giftImg = imgBasic !== '' ? imgBasic : webp !== '' ? webp : gif;
    return {
        giftId: numberOf(item.gift_id),
        giftName: textOf(item.gift_name),
        tid: textOf(item.tid),
        // proto3 的裸标量没有 presence：0 与缺字段同形，统一按缺字段解释（=1），绝不丢礼物。
        num: positiveOrAbsent(item.num) ?? 1,
        price: numberOf(item.price),
        totalCoin: numberOf(item.total_coin),
        coinType: textOf(item.coin_type),
        action: textOf(item.action),
        giftImg,
        batchComboId: textOf(item.batch_combo_id),
        comboTotalCoin: positiveOrAbsent(item.combo_total_coin),
        comboStayTime: positiveOrAbsent(item.combo_stay_time),
    };
}
/** 解码 SEND_GIFT_V2 的 data.pb。 */
export function decodeSendGiftV2(bytes) {
    let message;
    try {
        message = SendGiftV2Type.decode(bytes);
    }
    catch (error) {
        throw decodeError(error);
    }
    const top = recordOf(message) ?? {};
    const medal = recordOf(top.medal_info) ?? {};
    const blind = recordOf(top.blind_gift) ?? {};
    const wealth = recordOf(top.wealth_info) ?? {};
    const sender = recordOf(top.sender_uinfo) ?? {};
    const senderBase = recordOf(sender.base) ?? {};
    const face = optionalText(top.face) ?? optionalText(senderBase.face);
    const gifts = Array.isArray(top.gift_list) ? top.gift_list.map(mapGiftItem) : [];
    return {
        uid: pbUidOf(top.uid),
        uname: textOf(top.uname),
        face,
        guardLevel: numberOf(top.guard_level),
        medalLevel: numberOf(medal.medal_level),
        wealthLevel: positiveOrAbsent(wealth.level),
        medalName: optionalText(medal.medal_name),
        medalColor: positiveOrAbsent(medal.medal_color),
        medalIsLight: optionalBool(medal, 'is_lighted'),
        medalTargetId: positiveUidOrNull(medal.target_id),
        blindGiftName: optionalText(blind.original_gift_name),
        blindGiftPrice: numberOf(blind.original_gift_price),
        gifts,
    };
}
/** 解码 INTERACT_WORD_V2 的 data.pb。 */
export function decodeInteractWord(bytes) {
    let message;
    try {
        message = InteractWordV2Type.decode(bytes);
    }
    catch (error) {
        throw decodeError(error);
    }
    const top = recordOf(message) ?? {};
    const uinfo = recordOf(top.uinfo) ?? {};
    const base = recordOf(uinfo.base) ?? {};
    const medal = recordOf(uinfo.medal) ?? {};
    const guard = recordOf(uinfo.guard) ?? {};
    const fansMedal = recordOf(top.fans_medal) ?? {};
    const privilege = positiveOrAbsent(top.privilege_type);
    const uinfoGuard = positiveOrAbsent(guard.level);
    const medalGuard = positiveOrAbsent(medal.guard_level);
    const fansGuard = positiveOrAbsent(fansMedal.guard_level);
    // 舰长等级四处同义快照：顶层 privilege_type 最权威，其后 uinfo.guard / uinfo.medal / fans_medal。
    return {
        uid: pbUidOf(top.uid),
        uname: textOf(top.uname),
        msgType: numberOf(top.msg_type),
        timestamp: numberOf(top.timestamp),
        face: optionalText(base.face),
        medalLevel: numberOf(medal.level),
        guardLevel: privilege ?? uinfoGuard ?? medalGuard ?? fansGuard,
        fansMedalTargetId: positiveUidOrNull(fansMedal.target_id) ?? positiveUidOrNull(medal.ruid),
        fansMedalRoomId: positiveOrAbsent(fansMedal.anchor_roomid),
        medalName: optionalText(medal.name),
        medalColor: positiveOrAbsent(medal.color),
        medalGuardIcon: optionalText(medal.guard_icon),
        medalIsLight: optionalBool(medal, 'is_light'),
    };
}
function mapOnlineRankUser(value) {
    const item = recordOf(value) ?? {};
    const uinfo = recordOf(item.uinfo) ?? {};
    const base = recordOf(uinfo.base) ?? {};
    const medal = recordOf(uinfo.medal) ?? {};
    const wealth = recordOf(uinfo.wealth) ?? {};
    const guard = recordOf(uinfo.guard) ?? {};
    return {
        uid: firstPositiveUid(pbUid(item.uid), pbUid(uinfo.uid)) || '0',
        uname: textOf(item.uname) || textOf(base.name),
        face: optionalText(item.face) ?? optionalText(base.face),
        score: textOf(item.score),
        rank: numberOf(item.rank),
        guardLevel: positiveOrAbsent(item.guard_level) ?? positiveOrAbsent(guard.level),
        isMystery: item.is_mystery === true,
        medalLevel: numberOf(medal.level),
        medalName: optionalText(medal.name),
        medalColor: positiveOrAbsent(medal.color),
        medalGuardLevel: positiveOrAbsent(medal.guard_level),
        wealthLevel: positiveOrAbsent(wealth.level),
    };
}
/** 解码 ONLINE_RANK_V3 的 data.pb（高能榜）。 */
export function decodeOnlineRankV3(bytes) {
    let message;
    try {
        message = OnlineRankV3Type.decode(bytes);
    }
    catch (error) {
        throw decodeError(error);
    }
    const top = recordOf(message) ?? {};
    const onlineList = Array.isArray(top.online_list) ? top.online_list : [];
    const list = Array.isArray(top.list) ? top.list : [];
    // V3 帧把榜单放在 online_list；list 是 ONLINE_RANK_V2 的字段号，留作非空兜底。
    const rows = onlineList.length > 0 ? onlineList : list;
    return { rankType: textOf(top.rank_type), users: rows.map(mapOnlineRankUser) };
}
