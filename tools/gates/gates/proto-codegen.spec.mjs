import { test } from 'node:test'
import assert from 'node:assert/strict'
import { messagesOf } from './proto-codegen.mjs'

test('抽出顶层 message', () => {
  assert.deepEqual(messagesOf('message SendGiftV2 {\n}\nmessage Base {}'), ['SendGiftV2', 'Base'])
})

test('空文本返回空数组', () => {
  assert.deepEqual(messagesOf('syntax = "proto3";'), [])
})
