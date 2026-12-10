import assert from 'node:assert/strict'
import test from 'node:test'
import { byName, message, plan, projection } from '../src/board.js'
import { SwarmRuntime } from '../src/runtime.js'

function fixture(t, start, quietMs = 60_000, manual = true) {
  const session = { header: { id: 'root' } }
  const coordinatorInbox = [], sent = [], starts = [], interrupts = [], resolvedRoutes = []
  const root = { id: 'root', session, status: 'idle', model: { current: () => ({ provider: 'test', model: 'base' }) },
    steer: msg => coordinatorInbox.push(msg), followup: msg => coordinatorInbox.push(msg) }
  let seq = 0
  let state = projection.init(session.header, 0)
  state = projection.apply(state, { seq: seq++, type: 'subagent/model-selection-policy', data: {
    allowedModels: [{ provider: 'test', model: 'base' }, { provider: 'test', model: 'fast' }, { provider: 'test', model: 'missing' }],
  } })
  const ctx = {
    agents: { list: () => [root], get: id => id === 'root' ? root : undefined },
    sessions: { flush: async () => true }, logger: { warn: () => {} },
    llm: { listModels: async provider => provider === 'test' ? [{ id: 'base' }, { id: 'fast' }] : [],
      async resolveCallConfig(route) { resolvedRoutes.push(route); return route } },
    subagents: { rootOf: () => root, getProvider: () => ({}), resolveMaxDepth: () => 1,
      async startActivation(spec) {
        starts.push(spec)
        await start?.(spec, starts)
        return { childId: spec.childId, result: Promise.resolve({ stopReason: 'completed' }), dispose: async () => {} }
      },
      async sendMessage(_, id, content) { sent.push({ id, text: content[0].text }); return 'accepted' },
      interrupt(id) { interrupts.push(id) },
    },
  }
  const write = (_, type, data) => {
    state = projection.apply(state, { seq: seq++, type, ignorable: true, data: structuredClone(data) })
  }
  const rt = new SwarmRuntime(ctx, { stateOf: () => state }, quietMs, write)
  if (manual) rt.start(root, 'Compare two independent files', [])
  t.after(() => rt.dispose())
  const read = () => rt.board(root)
  const publish = delta => rt.publish(root, read().id, delta)
  return { rt, root, ctx, read, publish, starts, sent, interrupts, coordinatorInbox, resolvedRoutes }
}
const two = { workers: [{ name: 'left', brief: 'Read left.md' }, { name: 'right', brief: 'Read right.md' }] }

test('distinct children enter admission together, and mentions resume the original id', { timeout: 5000 }, async t => {
  const both = Promise.withResolvers()
  const release = Promise.withResolvers()
  const f = fixture(t, async (_spec, starts) => { if (starts.length === 2) both.resolve(); await release.promise })
  const started = f.publish(plan(f.read(), two))
  await both.promise
  assert.equal(f.read().posts.filter(p => p.kind === 'brief').length, 3)
  assert.ok(f.starts.every(s => s.delivery === 'caller' && s.provider === 'spawn'))
  assert.equal(f.starts.some(s => s.label === '@verifier'), false)
  release.resolve()
  await started
  const left = byName(f.read(), 'left')
  await f.publish(message(f.read(), 'user', '@left verify line 2'))
  assert.deepEqual(f.sent.map(item => item.id), [left.id])
  assert.equal(f.starts.length, 2)
  await f.rt.deliver(f.root, f.read().id)
  assert.equal(f.sent.length, 1)
})

test('capacity pressure leaves work queued and the next end edge admits it', { timeout: 5000 }, async t => {
  let room = false
  const resumed = Promise.withResolvers()
  const f = fixture(t, async spec => {
    if (spec.label !== '@right') return
    if (!room) throw Object.assign(new Error('full'), { code: 'ACTIVATION_LIMIT_REACHED' })
    resumed.resolve()
  })
  await f.publish(plan(f.read(), two))
  assert.equal(byName(f.read(), 'right').started, false)
  room = true
  f.rt.onEnd({ parentSessionId: f.root.id, id: byName(f.read(), 'left').id, runId: 'r1', stopReason: 'completed' })
  await resumed.promise
  await f.rt.deliver(f.root, f.read().id)
  assert.equal(byName(f.read(), 'right').started, true)
})

test('model failure pauses once; a fresh directed post wakes that member', async t => {
  const f = fixture(t)
  await f.publish(plan(f.read(), two))
  const left = byName(f.read(), 'left')
  f.rt.onEnd({ parentSessionId: f.root.id, id: left.id, runId: 'r1', stopReason: 'error' })
  await f.rt.deliver(f.root, f.read().id)
  assert.equal(byName(f.read(), 'left').state, 'paused')
  assert.equal(f.sent.length, 0)
  await f.publish(message(f.read(), 'user', '@left quota restored, continue'))
  assert.equal(f.sent.length, 1)
  assert.equal(f.sent[0].id, left.id)
})

test('a quiet swarm receives one monitor alert until work changes', { timeout: 5000 }, async t => {
  const f = fixture(t, undefined, 15)
  await f.publish(plan(f.read(), two))
  const startsAfterPlan = f.starts.length
  const noticed = Promise.withResolvers()
  f.root.steer = () => noticed.resolve()
  f.rt.monitor(f.root, f.read().id)
  // The production timer is unref'ed. Keep this test alive until its observable wake.
  const deadline = setTimeout(() => noticed.reject(new Error('no monitor alert')), 2000)
  try { await noticed.promise } finally { clearTimeout(deadline) }
  await new Promise(resolve => setTimeout(resolve, 80))
  assert.equal(f.read().posts.filter(p => p.kind === 'monitor').length, 1)
  assert.equal(f.starts.length, startsAfterPlan, '提醒本身不启动任何子会话')
})

test('matching configuration validates routes, auto-plans workers and inherits verifier route', async t => {
  const f = fixture(t, undefined, 60_000, false)
  const config = { autoAssign: true, rules: [
    { id: 'api', name: 'API', enabled: true, match: 'any', keywords: ['api'], workers: [
      { name: 'api-worker', brief: 'Fix API', provider: 'test', model: 'fast', reasoningEffort: 'max', group: 'devs', cwd: 'D:\\api' },
    ] },
    { id: 'docs', name: 'Docs', enabled: true, match: 'all', keywords: ['fix', 'docs'], workers: [
      { name: 'doc-worker', brief: 'Write docs', provider: 'test', model: 'base' },
    ] },
  ] }
  const attachment = { type: 'text', text: 'attached context' }
  const result = await f.rt.startConfigured(f.root, 'Fix API and write docs', [attachment], config, new AbortController().signal, 'prompt')
  assert.equal(result.mode, 'auto')
  assert.deepEqual(result.board.members.filter(m => m.role === 'worker').map(m => m.name), ['api-worker', 'doc-worker'])
  assert.deepEqual(byName(result.board, 'api-worker').route, { provider: 'test', model: 'fast', reasoningEffort: 'max' })
  assert.deepEqual(byName(result.board, 'verifier').route, { provider: 'test', model: 'base' })
  assert.deepEqual(f.resolvedRoutes, [{ provider: 'test', model: 'fast', reasoningEffort: 'max' }])
  assert.deepEqual(f.starts.map(start => start.label), ['@api-worker', '@doc-worker'])
  assert.equal(f.starts[0].cwd, 'D:\\api')
  // 自动建队不再插一条 user 消息；说明改由系统提示下发（附件已随用户自己的消息在会话里）
  assert.equal(f.coordinatorInbox.length, 0)
  assert.match(f.rt.roundNote(f.root), /API, Docs/)
  assert.doesNotMatch(f.rt.roundNote(f.root), /using swarm_assign/)
})

test('no match and autoAssign=false preserve the original coordinator followup', async t => {
  const unmatched = fixture(t, undefined, 60_000, false)
  const rules = [{ id: 'api', name: 'API', keywords: ['api'], workers: [
    { name: 'api-worker', brief: 'Fix API', provider: 'test', model: 'base' },
  ] }]
  const first = await unmatched.rt.startConfigured(unmatched.root, 'Write documentation', [], { autoAssign: true, rules })
  assert.equal(first.mode, 'followup')
  assert.equal(first.board.members.length, 2)
  assert.match(unmatched.coordinatorInbox[0].content[0].text, /using swarm_assign/)
  const disabled = fixture(t, undefined, 60_000, false)
  const second = await disabled.rt.startConfigured(disabled.root, 'Fix API', [], { autoAssign: false, rules })
  assert.equal(second.mode, 'followup')
  assert.equal(second.board.members.length, 2)
  assert.match(disabled.coordinatorInbox[0].content[0].text, /using swarm_assign/)
})

test('a configured reasoningEffort on the current model is validated before opening a board', async t => {
  const f = fixture(t, undefined, 60_000, false)
  const route = { provider: 'test', model: 'base', reasoningEffort: 'definitely-invalid' }
  let attempted
  f.ctx.llm.resolveCallConfig = async value => {
    attempted = structuredClone(value)
    throw new Error('Unsupported reasoning effort: definitely-invalid')
  }
  const config = { rules: [{ id: 'effort', name: 'Effort', keywords: ['api'], workers: [
    { name: 'api-worker', brief: 'Fix API', ...route },
  ] }] }
  await assert.rejects(f.rt.startConfigured(f.root, 'Fix API', [], config), /Unsupported reasoning effort/)
  assert.deepEqual(attempted, route)
  assert.equal(f.read(), null)
  assert.equal(f.coordinatorInbox.length, 0)
  assert.equal(f.starts.length, 0)
})

test('invalid configured routes and cancellation leave no active board behind', async t => {
  const f = fixture(t, undefined, 60_000, false)
  const config = { rules: [{ id: 'bad', name: 'Bad', keywords: ['api'], workers: [
    { name: 'api-worker', brief: 'Fix API', provider: 'test', model: 'missing' },
  ] }] }
  await assert.rejects(f.rt.startConfigured(f.root, 'Fix API', [], config), /absent from the selected provider/)
  assert.equal(f.read(), null)
  assert.equal(f.coordinatorInbox.length, 0)
  assert.equal(f.starts.length, 0)
  const current = { rules: [{ ...config.rules[0], workers: [{ ...config.rules[0].workers[0], model: 'base' }] }] }
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(f.rt.startConfigured(f.root, 'Fix API', [], current, controller.signal), { name: 'AbortError' })
  assert.equal(f.read(), null)
})

test('injected coordinator guidance never starts with a slash command', async () => {
  const { guidance } = await import('../src/runtime.js')
  for (const objective of ['修一下按钮', '/swarm 修一下按钮', '  /swarm   多空格  ', '/鲸群 中文前缀']) {
    const text = guidance(objective, 'Coordinate this objective using swarm_assign.')
    assert.ok(!/^\s*\//.test(text), `guidance starts with a slash command: ${text.slice(0, 40)}`)
    assert.ok(text.startsWith('Swarm objective: '), text.slice(0, 40))
    assert.ok(!text.includes('\n/swarm '))
  }
  // 前缀被剥掉，目标正文保留，避免/重复执行命令把用户自己的话吞掉
  assert.match(guidance('/swarm 修一下按钮', 'X'), /Swarm objective: 修一下按钮/)
  assert.match(guidance('/鲸群 多语言前缀', 'X'), /Swarm objective: 多语言前缀/)
})

test('injected coordinator copy is stamped as a plugin notice, not as user input', async () => {
  const { GUIDANCE_SOURCE } = await import('../src/runtime.js')
  assert.notEqual(GUIDANCE_SOURCE.kind, 'user', 'the Host parses user messages for slash commands')
  assert.deepEqual(Object.keys(GUIDANCE_SOURCE).sort(), ['form', 'kind', 'summary'])
})

const autoConfig = {
  autoAssign: true, quietMs: 60_000,
  rules: [{ id: 'rule-fix', name: '调试修复', enabled: true, match: 'any', keywords: ['fix'],
    workers: [{ name: 'left', brief: 'Read left.md', provider: 'test', model: 'base' }] }],
}

test('automatic staffing no longer queues a user message, it rides the system prompt', { timeout: 5000 }, async t => {
  const f = fixture(t, undefined, 60_000, false)
  const signal = new AbortController().signal
  const result = await f.rt.startConfigured(f.root, 'please fix the parser', [], autoConfig, signal, 'prompt')
  assert.equal(result.mode, 'auto')
  // 关键回归：不再有「Swarm objective: … Assignments were created automatically…」这条插队消息
  assert.deepEqual(f.coordinatorInbox, [])
  const board = f.read()
  assert.equal(board.phase, 'active')
  assert.equal(board.members.some(member => member.name === 'left'), true)
  // 说明改成系统提示片段，且注明规则名与「不要重复建队」
  const note = f.rt.roundNote(f.root)
  assert.match(note, /调试修复/)
  assert.match(note, /do not create duplicate assignments/)
})

test('a finished round is replaced by the next message, a live one is not', { timeout: 5000 }, async t => {
  const f = fixture(t)
  const board = f.read()
  const realNow = Date.now
  try {
    // 这一轮还在跑（刚建队，有 goal 帖）→ 拒绝
    assert.throws(() => f.rt.open(f.root, 'another objective'), /A swarm is active/)
    // 十分钟后：没有子会话在跑 → 允许新一轮接管旧的 active board
    Date.now = () => realNow() + 10 * 60_000
    const next = f.rt.open(f.root, 'another objective')
    assert.notEqual(next.id, board.id)
    assert.equal(f.read().objective, 'another objective')
    assert.equal(f.read().phase, 'active')
  } finally { Date.now = realNow }
})

test('the manual command path still hands the objective over with a followup', { timeout: 5000 }, async t => {
  const f = fixture(t, undefined, 60_000, false)
  const result = await f.rt.startConfigured(f.root, 'please fix the parser', [], autoConfig, new AbortController().signal, 'followup')
  assert.equal(result.mode, 'auto')
  // 命令文本不会进入模型上下文（宿主把 /swarm … 交给了插件），所以必须显式交接
  assert.equal(f.coordinatorInbox.length, 1)
  assert.match(f.coordinatorInbox[0].content[0].text, /^Swarm objective: please fix the parser/)
  assert.doesNotMatch(f.coordinatorInbox[0].content[0].text, /^\s*\//)
})

test('a board with no workers never nags the conversation', { timeout: 5000 }, async t => {
  // 没有 worker 的 board（命令回退 / 等待协调者派工）不该提醒：真机上这条提醒会作为
  // 一条 user 消息插进会话（用户看到「All members are quiet while the swarm is open…」）。
  const f = fixture(t, undefined, 15)
  let steers = 0
  f.root.steer = () => { steers += 1 }
  f.rt.monitor(f.root, f.read().id)
  await new Promise(resolve => setTimeout(resolve, 200))
  assert.equal(f.read().posts.filter(post => post.kind === 'monitor').length, 0)
  assert.equal(steers, 0)
})

test('a human board post mentioning @lead is handed to the coordinator asynchronously', { timeout: 5000 }, async t => {
  const f = fixture(t)
  await f.publish(plan(f.read(), two))
  const before = f.coordinatorInbox.length
  await f.publish(message(f.read(), 'user', '@lead the ranking numbers look stale, re-check 2026 Q2'))
  const post = f.read().posts.at(-1)
  assert.equal(post.from, 'user', '发言人是人类')
  assert.deepEqual(post.to, ['coordinator'])
  assert.equal(f.coordinatorInbox.length, before + 1, '协调者收到一次投递（异步，不插队）')
  assert.match(f.coordinatorInbox.at(-1).content[0].text, /ranking numbers look stale/)
  // 只唤醒被点名的人：两个 worker 不会因此被重新拉起
  assert.equal(f.sent.length, 0)
})
