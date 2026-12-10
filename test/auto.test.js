import assert from 'node:assert/strict'
import test from 'node:test'
import { LIVE_WINDOW_MS, boardIsLive, objectiveOf } from '../src/auto.js'

const NOW = Date.parse('2026-12-10T12:00:00Z')
const board = (overrides = {}) => ({
  id: 'b1', phase: 'active',
  members: [
    { id: 'c', name: 'coordinator', role: 'coordinator', state: 'working' },
    { id: 'm', name: 'monitor', role: 'monitor', state: 'waiting' },
    { id: 'w', name: 'tester', role: 'worker', state: 'waiting', report: 0, verdict: 'pending' },
  ],
  posts: [{ no: 1, at: '2026-12-10T11:58:00Z', from: 'user', to: ['coordinator'], kind: 'goal', text: 'x' }],
  ...overrides,
})

test('a board is live only while a child runs or it saw activity recently', () => {
  // 协调者自己的 state 恒为 working（宿主每轮都把它标成跑动），不能当作这一轮还在进行
  assert.equal(boardIsLive(board({ posts: [{ no: 1, at: '2026-12-10T11:00:00Z' }] }), NOW), false)
  // 有 worker 在跑 → 还在进行
  assert.equal(boardIsLive(board({ members: [
    { id: 'c', name: 'coordinator', role: 'coordinator', state: 'working' },
    { id: 'w', name: 'tester', role: 'worker', state: 'working' },
  ], posts: [{ no: 1, at: '2026-12-10T11:00:00Z' }] }), NOW), true)
  // 最近窗口内有动态 → 还在进行
  const recent = board({ posts: [{ no: 1, at: new Date(NOW - 30_000).toISOString() }] })
  assert.equal(boardIsLive(recent, NOW), true)
  const old = board({ posts: [{ no: 1, at: new Date(NOW - LIVE_WINDOW_MS - 1).toISOString() }] })
  assert.equal(boardIsLive(old, NOW), false)
  // 非 active 的 board 一律不拦
  assert.equal(boardIsLive({ ...old, phase: 'complete' }, NOW), false)
  assert.equal(boardIsLive({ ...old, phase: 'stopped' }, NOW), false)
  assert.equal(boardIsLive(null, NOW), false)
  // 配置的 quietMs 更大时按它算
  assert.equal(boardIsLive(board({ posts: [{ no: 1, at: new Date(NOW - 100_000).toISOString() }] }), NOW, 600_000), true)
  // 没有帖子（刚建队）视为活动
  assert.equal(boardIsLive({ ...board({ posts: [] }) }, NOW), false)
})

test('objectiveOf only accepts direct human prompts', () => {
  assert.equal(objectiveOf({ source: { kind: 'user' }, content: [{ type: 'text', text: '  do it  ' }] }), 'do it')
  assert.equal(objectiveOf({ source: { kind: 'agy-swarm' }, content: [{ type: 'text', text: 'do it' }] }), '')
  assert.equal(objectiveOf({ source: { kind: 'user' }, content: [{ type: 'image' }] }), '')
  assert.equal(objectiveOf(undefined), '')
})
