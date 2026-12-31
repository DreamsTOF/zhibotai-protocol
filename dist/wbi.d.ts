import type { JsonValue } from './shared/json.js';
/** 从 nav 响应取 (img_key, sub_key)：取 data.wbi_img 的两个 URL 的文件名主体。 */
export declare function keysFromNav(payload: JsonValue): {
    imgKey: string;
    subKey: string;
} | null;
/** 原始 key 按固定混淆表重排，取前 32 字符作为 mixin key。 */
export declare function mixinKey(imgKey: string, subKey: string): string;
/** 签名：参数按键排序 + wts，md5(排序串 + mixinKey) 即 w_rid。 */
export declare function sign(params: ReadonlyArray<readonly [string, string]>, imgKey: string, subKey: string, wts: number): Array<[string, string]>;
