import assert from 'node:assert/strict'
import test from 'node:test'

import { TASK_TYPES } from '../src/options.js'

const keywords = id => TASK_TYPES.find(item => item.id === id).keywords

test('frontend task type matches how users actually describe UI defects', () => {
  const list = keywords('frontend')
  for (const word of ['页面', '配置页面', '设置页', '样式', '按钮', '布局', '错位', '配色', '间距', '交互', '响应式', '组件', 'CSS']) {
    assert.ok(list.includes(word), `frontend keywords should include ${word}`)
  }
})

test('task type catalog keeps stable ids and non-empty keywords', () => {
  const ids = TASK_TYPES.map(item => item.id)
  assert.deepEqual(ids, ['frontend', 'backend', 'debug', 'refactor', 'testing', 'docs', 'research', 'security'])
  for (const item of TASK_TYPES) {
    assert.ok(item.keywords.length >= 3, `${item.id} needs at least three keywords`)
    for (const keyword of item.keywords) assert.ok(keyword.trim().length > 0)
  }
})
