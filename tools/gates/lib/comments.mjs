// 注释类门禁共用的扫描面：源码目录 + 扩展名 + 生成物/测试夹具的排除。
export const COMMENT_ROOTS = ['packages', 'apps', 'tools']
export const COMMENT_EXTS = ['ts', 'tsx', 'vue', 'mts', 'js', 'mjs', 'css']

/** 注释扫描文件清单：排除声明生成物与测试夹具（fixture 里的反例是数据，不是真实注释）。 */
export function commentScanFiles(ctx) {
  return ctx.collect(COMMENT_ROOTS, { exts: COMMENT_EXTS }).filter(
    (file) =>
      !file.endsWith('.d.ts') &&
      !file.includes('/generated/') &&
      !file.startsWith('tools/gates/') &&
      !file.endsWith('.spec.mjs') &&
      !file.endsWith('.spec.ts') &&
      !file.endsWith('.test.mjs') &&
      !file.endsWith('.test.ts'),
  )
}
