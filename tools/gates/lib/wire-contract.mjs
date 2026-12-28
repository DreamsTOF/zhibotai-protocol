// 线格式契约目录：wire 契约按域拆在 packages/contract/src/wire/ 下（单文件 1500 行红线由 file-size 门禁约束，禁止再堆回单文件）。
export const WIRE_DIR = 'packages/contract/src/wire'

/** 拼接全部契约分片（按路径排序，结果确定）；目录缺失或没有分片返回 null。 */
export function readWireContract(ctx) {
  const files = ctx.listFiles(WIRE_DIR, { exts: ['ts'] }).filter((file) => !file.endsWith('.spec.ts'))
  if (files.length === 0) return null
  return files.map((file) => ctx.readFile(file)).join('\n')
}

/** 目录真源的完整性：wire.ts 不得复活（会遮蔽 wire/ 目录），wire/*.ts 每个分片都必须被 index.ts 重导出（孤儿分片不能污染门禁拼出的假契约）。 */
export function wireContractProblems(ctx) {
  const problems = []
  const legacy = WIRE_DIR + '.ts'
  if (ctx.readMaybe(legacy) !== null) {
    problems.push(legacy + ' 仍存在：TypeScript 解析 ./wire 会优先同名文件而不是 wire/ 目录，契约真源分叉')
  }
  const files = ctx.listFiles(WIRE_DIR, { exts: ['ts'] }).filter((file) => !file.endsWith('.spec.ts'))
  const index = files.find((file) => file.endsWith('/index.ts'))
  if (index === undefined) {
    problems.push('缺少 ' + WIRE_DIR + '/index.ts')
    return problems
  }
  const indexText = ctx.readFile(index)
  for (const file of files) {
    if (file === index) continue
    const base = file.slice(WIRE_DIR.length + 1, -3)
    const naming = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (!new RegExp("from\\s+['\"]\\./" + naming + "['\"]").test(indexText)) {
      problems.push(file + ' 未被 wire/index.ts 重导出：孤儿分片会污染门禁读取的契约真源，请加入 export 或删除')
    }
  }
  return problems
}
