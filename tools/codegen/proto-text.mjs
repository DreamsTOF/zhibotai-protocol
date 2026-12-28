#!/usr/bin/env node
// 把 docs/reference/protocol/*.proto 内联成 TS 常量。
//
// why 生成而不是运行时读文件：插件在主进程模块加载期就要有 proto 定义，而运行时按仓库相对路径
// readFileSync 在打包后必然 ENOENT（安装包里没有 docs/）——这正是打包版「进程起来一句话不打就退」的根因。
// 内联后 protobuf 解析只依赖包内字符串，开发/打包/测试三态一致。
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PROTO_DIR = 'docs/reference/protocol'
export const OUTPUT_FILE = 'packages/plugins/bili-receiver/src/proto-text.ts'
/** 真源清单：新增 proto 必须同时登记到这里，proto-codegen 门禁会核对目录里没有漏网文件。 */
export const PROTO_FILES = [
  ['SEND_GIFT_V2_PROTO', 'SEND_GIFT_V2.proto'],
  ['INTERACT_WORD_V2_PROTO', 'INTERACT_WORD_V2.proto'],
  ['ONLINE_RANK_V3_PROTO', 'ONLINE_RANK_V3.proto'],
]

/** 生成物正文：门禁与写盘共用同一份渲染，避免两处各拼一次模板。 */
export function renderProtoText(files, readProto) {
  const lines = [
    '// 生成物，勿手改。重新生成：node tools/codegen/proto-text.mjs；唯一真源：docs/reference/protocol/*.proto。',
    '// why 内联：插件在主进程模块加载期就需要 proto 定义；运行时按仓库路径读文件在打包后必然 ENOENT。',
  ]
  for (const [name, file] of files) {
    lines.push('', '/** ' + file + ' 的原文。 */', 'export const ' + name + ' = ' + JSON.stringify(readProto(file)))
  }
  return lines.join('\n') + '\n'
}

const isDirectRun = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isDirectRun) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
  const expected = renderProtoText(PROTO_FILES, (file) => readFileSync(resolve(root, PROTO_DIR, file), 'utf8'))
  const out = resolve(root, OUTPUT_FILE)
  if (process.argv.includes('--check')) {
    let existing = null
    try {
      existing = readFileSync(out, 'utf8')
    } catch {
      existing = null
    }
    if (existing !== expected) {
      process.stderr.write('proto-text 生成物过期：' + OUTPUT_FILE + '（运行 node tools/codegen/proto-text.mjs 重新生成）\n')
      process.exit(1)
    }
    process.stdout.write('proto-text 校验通过：' + PROTO_FILES.length + ' 个 proto 与生成物逐字一致\n')
    process.exit(0)
  }
  writeFileSync(out, expected)
  process.stdout.write('已生成 ' + OUTPUT_FILE + '\n')
}
