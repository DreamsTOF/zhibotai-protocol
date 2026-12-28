// 线格式契约目录：wire 契约按域拆在 packages/contract/src/wire/ 下（单文件 1500 行红线由 file-size 门禁约束，禁止再堆回单文件）。
export const WIRE_DIR = 'packages/contract/src/wire'

/** 拼接全部契约分片（按路径排序，结果确定）；目录缺失或没有分片返回 null。 */
export function readWireContract(ctx) {
  const files = ctx.listFiles(WIRE_DIR, { exts: ['ts'] }).filter((file) => !file.endsWith('.spec.ts'))
  if (files.length === 0) return null
  return files.map((file) => ctx.readFile(file)).join('\n')
}
