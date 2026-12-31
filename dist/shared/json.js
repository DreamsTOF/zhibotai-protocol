/** 规范十进制 uid 文本（无前导零、无符号/空白）：与 uidText 的字符串分支同一判据。 */
export function isUidText(value) {
    return /^(0|[1-9][0-9]*)$/.test(value);
}
/** 十进制 uid 文本提取：字符串按规范十进制校验后原样返回（绝不 Number() 大数，18 位 uid 因此无损），number 只接受安全非负整数；其余返回空串。 */
export function uidText(value) {
    if (typeof value === 'string') {
        const text = value.trim();
        return isUidText(text) ? text : '';
    }
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
        return String(value);
    return '';
}
/** 是否为正 uid：必须是规范十进制文本且非 '0'（替代旧的 `uid > 0`，不经数值比较）。 */
export function isPositiveUid(uid) {
    return isUidText(uid) && uid !== '0';
}
function isSafeIntegerToken(token) {
    if (token.length <= 15)
        return true;
    const value = BigInt(token);
    return value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER);
}
/**
 * 无损解析上游 JSON 文本：字符串之外、绝对值超出安全整数的整数字面量先包成字符串再 JSON.parse。
 * why：18 位 uid 在 JSON.parse 阶段就会被 double 舍入，之后无论怎么 String() 都还原不了原十进制串；
 * 该边界是唯一能让大整数活下来的位置，解析后由 uidText 原样取出。
 */
export function parseJsonLossless(text) {
    let out = '';
    let i = 0;
    let inString = false;
    while (i < text.length) {
        const ch = text.charAt(i);
        if (inString) {
            out += ch;
            if (ch === '\\') {
                i += 1;
                if (i < text.length)
                    out += text.charAt(i);
            }
            else if (ch === '"') {
                inString = false;
            }
            i += 1;
            continue;
        }
        if (ch === '"') {
            inString = true;
            out += ch;
            i += 1;
            continue;
        }
        if (ch === '-' || (ch >= '0' && ch <= '9')) {
            const start = i;
            if (ch === '-')
                i += 1;
            while (i < text.length && isDigit(text.charAt(i)))
                i += 1;
            let integer = true;
            if (i < text.length && text.charAt(i) === '.') {
                integer = false;
                i += 1;
                while (i < text.length && isDigit(text.charAt(i)))
                    i += 1;
            }
            if (i < text.length && (text.charAt(i) === 'e' || text.charAt(i) === 'E')) {
                integer = false;
                i += 1;
                if (i < text.length && (text.charAt(i) === '+' || text.charAt(i) === '-'))
                    i += 1;
                while (i < text.length && isDigit(text.charAt(i)))
                    i += 1;
            }
            const token = text.slice(start, i);
            out += integer && !isSafeIntegerToken(token) ? '"' + token + '"' : token;
            continue;
        }
        out += ch;
        i += 1;
    }
    return JSON.parse(out);
}
function isDigit(ch) {
    return ch >= '0' && ch <= '9';
}
