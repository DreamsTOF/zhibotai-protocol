import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createContext } from '../lib/context.mjs'
import { messagesOf, primaryMessageOf, coverageProblems, generationProblems, run } from './proto-codegen.mjs'

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

test('抽出顶层 message', () => {
  assert.deepEqual(messagesOf('message SendGiftV2 {\n}\nmessage Base {}'), ['SendGiftV2', 'Base'])
})

test('空文本返回空数组', () => {
  assert.deepEqual(messagesOf('syntax = "proto3";'), [])
})

test('主 message 名由文件名派生', () => {
  assert.equal(primaryMessageOf('SEND_GIFT_V2.proto'), 'SendGiftV2')
  assert.equal(primaryMessageOf('ONLINE_RANK_V3.proto'), 'OnlineRankV3')
})

test('生成清单与目录 proto 双向覆盖', () => {
  assert.deepEqual(coverageProblems(['A.proto'], ['A.proto']), [])
  assert.ok(coverageProblems(['A.proto'], ['A.proto', 'B.proto']).some((p) => p.includes('B.proto') && p.includes('未登记')))
  assert.ok(coverageProblems(['A.proto', 'C.proto'], ['A.proto']).some((p) => p.includes('C.proto') && p.includes('没有该文件')))
})

test('生成物篡改一个字符必报', () => {
  assert.deepEqual(generationProblems('abc\n', 'abc\n'), [])
  assert.equal(generationProblems('abd\n', 'abc\n').length, 1)
  assert.equal(generationProblems(null, 'abc\n').length, 1)
})

test('真实仓库快照：真源与生成物对账且判据非空转', async () => {
  const result = await run(createContext({ root: REPO_ROOT }))
  assert.equal(result.ok, true, JSON.stringify(result.problems))
  assert.ok(result.notes.some((note) => note.includes('逐字一致')))
  assert.ok(result.notes.some((note) => note.startsWith('ONLINE_RANK_V3.proto:')))
})
