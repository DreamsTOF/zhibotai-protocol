/** JSON 值（线格式可用集合）。 */
export type JsonValue = null | boolean | number | string | JsonValue[] | {
    [key: string]: JsonValue;
};
/** 规范十进制 uid 文本（无前导零、无符号/空白）：与 uidText 的字符串分支同一判据。 */
export declare function isUidText(value: string): boolean;
/** 十进制 uid 文本提取：字符串按规范十进制校验后原样返回（绝不 Number() 大数，18 位 uid 因此无损），number 只接受安全非负整数；其余返回空串。 */
export declare function uidText(value: unknown): string;
/** 是否为正 uid：必须是规范十进制文本且非 '0'（替代旧的 `uid > 0`，不经数值比较）。 */
export declare function isPositiveUid(uid: string): boolean;
/**
 * 无损解析上游 JSON 文本：字符串之外、绝对值超出安全整数的整数字面量先包成字符串再 JSON.parse。
 * why：18 位 uid 在 JSON.parse 阶段就会被 double 舍入，之后无论怎么 String() 都还原不了原十进制串；
 * 该边界是唯一能让大整数活下来的位置，解析后由 uidText 原样取出。
 */
export declare function parseJsonLossless(text: string): JsonValue;
