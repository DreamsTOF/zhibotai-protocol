#!/usr/bin/env node
// 把 docs/reference/protocol/*.proto 内联成 TS 常量。
//
// why 生成而不是运行时读文件：插件在主进程模块加载期就要有 proto 定义，而运行时按仓库相对路径
// readFileSync 在打包后必然 ENOENT（安装包里没有 docs/）——这正是打包版「进程起来一句话不打就退」的根因。
// 内联后 protobuf 解析只依赖包内字符串，开发/打包/测试三态一致。
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const protoDir = resolve(root, 'docs/reference/protocol')
const out = resolve(root, 'packages/plugins/bili-receiver/src/proto-text.ts')

const FILES = [
  ['SEND_GIFT_V2_PROTO', 'SEND_GIFT_V2.proto'],
  ['INTERACT_WORD_V2_PROTO', 'INTERACT_WORD_V2.proto'],
  ['ONLINE_RANK_V3_PROTO', 'ONLINE_RANK_V3.proto'],
]

const lines = [
  '// 生成物，勿手改。重新生成：node tools/codegen/proto-text.mjs',
  '// 唯一真源：docs/reference/protocol/*.proto。',
  '//',
  '// why 内联：插件在主进程模块加载期就需要 proto 定义；运行时按仓库路径读文件在打包后必然 ENOENT。',
]
for (const pair of FILES) {
  const name = pair[0]
  const file = pair[1]
  const text = readFileSync(resolve(protoDir, file), 'utf8')
  lines.push('')
  lines.push('/** ' + file + ' 的原文。 */')
  lines.push('export const ' + name + ' = ' + JSON.stringify(text))
}
writeFileSync(out, lines.join('\n') + '\n')
console.log('generated', out)
