import assert from 'node:assert/strict'
import test from 'node:test'
import { SwarmAutoStart, objectiveOf } from '../src/auto.js'
import { projection } from '../src/board.js'
import { MODE_EVENT, MODE_KEY, SwarmMode, modeProjection } from '../src/mode.js'
import { SwarmRemote } from '../src/remote.js'
import { SwarmRuntime } from '../src/runtime.js'

const userMessage = text => ({ source: { kind: 'user' }, content: [{ type: 'text', text }] })

/** One Session log feeding both registered projections, like the Host registry does. */
function fixture(t, { rules = [], autoAssign = true, quietMs = 60_000 } = {}) {
  const session = { header: { id: 'root' } }
  const childSession = { header: { id: 'child', origin: 'subagent', parentSession: 'root' } }
  const inbox = [], log = [], warnings = [], flushes = []
  const root = { id: 'root', session, status: 'idle', model: { current: () => ({ provider: 'test', model: 'base' }) },
    steer: message => inbox.push(message), followup: message => inbox.push(message), cancel() {} }
  const child = { id: 'child', session: childSession }
  let seq = 0
  let boardState = projection.init(session.header, 0)
  let modeState = modeProjection.init(session.header, 0)
  const append = (_, type, data) => {
    const event = { seq: seq++, time: Date.now(), type, ignorable: true, data: structuredClone(data) }
    log.push(event)
    boardState = projection.apply(boardState, event)
    modeState = modeProjection.apply(modeState, event)
    return event.seq
  }
  const ctx = {
    agents: { list: () => [root, child], get: id => id === 'root' ? root : id === 'child' ? child : undefined },
    sessions: { flush: async session => { flushes.push(session) } },
    logger: { warn: message => warnings.push(message) },
    llm: { listModels: async provider => provider === 'test' ? [{ id: 'base' }] : [],
      resolveCallConfig: async route => route },
    subagents: { rootOf: () => root, getProvider: () => ({}), resolveMaxDepth: () => 1,
      async startActivation(spec) {
        return { childId: spec.childId, result: Promise.resolve({ stopReason: 'completed' }), dispose: async () => {} }
      },
      async sendMessage() { return 'accepted' },
      interrupt() {},
    },
  }
  const rt = new SwarmRuntime(ctx, { stateOf: () => boardState }, quietMs, append)
  const mode = new SwarmMode({ stateOf: session => session === childSession ? modeState : modeState }, append)
  const config = () => ({ quietMs, autoAssign, rules })
  const remote = new SwarmRemote(ctx, rt, config, () => {}, mode)
  const auto = new SwarmAutoStart({ rt, mode, config })
  t.after(() => rt.dispose())
  return { rt, auto, mode, remote, root, child, ctx, log, inbox, warnings, flushes, append,
    board: () => rt.board(root), enable: enabled => append(root.session, MODE_EVENT, { enabled }),
    replay: () => log.reduce((state, event) => modeProjection.apply(state, event), modeProjection.init(session.header, 0)) }
}

test('the mode projection defaults off, folds its own record and ignores unrelated events', () => {
  const header = { id: 'root' }
  const initial = modeProjection.init(header, 0)
  assert.deepEqual({ ...initial }, { enabled: false, inherited: 0 })
  assert.equal(modeProjection.key, MODE_KEY)
  const other = modeProjection.apply(initial, { seq: 0, type: 'turn/start', data: { turn: 1 } })
  assert.equal(other, initial, 'unrelated events keep the state reference')
  const off = modeProjection.apply(initial, { seq: 1, type: MODE_EVENT, data: { enabled: false } })
  assert.equal(off, initial, 'a redundant record keeps the state reference')
  const on = modeProjection.apply(initial, { seq: 2, type: MODE_EVENT, data: { enabled: true } })
  assert.equal(on.enabled, true)
  assert.equal(modeProjection.apply(on, { seq: 3, type: MODE_EVENT, data: { enabled: 'yes' } }).enabled, true,
    'a malformed record cannot flip the selection')
  const forked = modeProjection.apply(modeProjection.init(header, 5), { seq: 2, type: MODE_EVENT, data: { enabled: true } })
  assert.equal(forked.enabled, false, 'inherited records belong to the parent Session')
  assert.equal(modeProjection.wire.view(on).enabled, true)
  assert.equal(modeProjection.wire.view(on), modeProjection.wire.view(on), 'the client view is reference stable')
})

test('SwarmMode writes one idempotent record and reads the folded selection back', t => {
  const f = fixture(t)
  assert.equal(f.mode.enabled(f.root.session), false)
  assert.equal(f.mode.save(f.root.session, false), false)
  assert.equal(f.log.length, 0)
  assert.equal(f.mode.save(f.root.session, true), true)
  assert.equal(f.log.filter(event => event.type === MODE_EVENT).length, 1)
  assert.equal(f.mode.enabled(f.root.session), true)
  assert.equal(f.mode.save(f.root.session, true), false)
  assert.equal(f.log.filter(event => event.type === MODE_EVENT).length, 1)
  assert.deepEqual(f.log[0].data, { enabled: true })
})

test('an enabled Session starts exactly one swarm from a user message with non-command guidance', async t => {
  const f = fixture(t)
  f.enable(true)
  await f.auto.maybeStart(f.root, userMessage('Compare two independent files'))
  const board = f.board()
  assert.ok(board, 'a board is opened from the message')
  assert.equal(board.objective, 'Compare two independent files')
  assert.equal(board.phase, 'active')
  assert.equal(board.posts[0].kind, 'goal')
  assert.equal(f.inbox.length, 1)
  // 注入的是协调者副本，不能以斜杠命令开头：宿主会把 user/message 当命令再解析一次，
  // 那会让用户看到一条自己没写过的 /swarm 消息（历史上真实发生过）。
  assert.match(f.inbox[0].content[0].text, /^Swarm objective: Compare two independent files/)
  assert.doesNotMatch(f.inbox[0].content[0].text, /^\s*\//)
  assert.match(f.inbox[0].content[0].text, /Coordinate this objective using swarm_assign/)
  // The same conversation sends another message while the board is open.
  await f.auto.maybeStart(f.root, userMessage('and now the second question'))
  assert.equal(f.board().id, board.id, 'the open board is never replaced')
  assert.equal(f.board().posts.filter(post => post.kind === 'goal').length, 1)
  assert.equal(f.inbox.length, 1, 'no second guidance is injected')
})

test('a disabled Session, synthetic context and the manual command never auto-start', async t => {
  const off = fixture(t)
  await off.auto.maybeStart(off.root, userMessage('Compare two files'))
  assert.equal(off.board(), null, 'the selection defaults off in a new Session')
  assert.equal(off.inbox.length, 0)

  const on = fixture(t)
  on.enable(true)
  await on.auto.maybeStart(on.root, { source: { kind: 'skill' }, content: [{ type: 'text', text: 'Skill body' }] })
  assert.equal(on.board(), null, 'injected context is not a human prompt')
  await on.auto.maybeStart(on.root, userMessage('/swarm board'))
  assert.equal(on.board(), null, 'a manual /swarm command keeps its own path')
  await on.auto.maybeStart(on.root, { source: { kind: 'user' }, content: [{ type: 'image', data: 'x' }] })
  assert.equal(on.board(), null, 'a message without text has no objective')
})

test('a message beyond the objective limit is logged instead of opening a board', async t => {
  const f = fixture(t)
  f.enable(true)
  await f.auto.maybeStart(f.root, userMessage('x'.repeat(50_001)))
  assert.equal(f.board(), null)
  assert.equal(f.warnings.length, 1)
  assert.match(f.warnings[0], /objective limit/)
})

test('concurrent messages share one in-flight start and a subagent turn starts nothing', async t => {
  assert.equal(objectiveOf(userMessage('Fix API')), 'Fix API')
  // The rule path awaits route validation before opening the board, so the second
  // message arrives while the first start is still in flight.
  const rules = [{ id: 'api', name: 'API', enabled: true, match: 'any', keywords: ['api'], taskTypes: [],
    workers: [{ name: 'api-worker', brief: 'Fix API', provider: 'test', model: 'base' }] }]
  const f = fixture(t, { rules })
  f.enable(true)
  const first = f.auto.maybeStart(f.root, userMessage('Fix API'))
  const second = f.auto.maybeStart(f.root, userMessage('Fix API again'))
  assert.equal(first, second, 'concurrent messages share one in-flight start')
  await Promise.all([first, second])
  assert.equal(f.log.filter(event => event.type === 'plugin:dsh-agy-swarm/change' && event.data?.open).length, 1,
    'only one board is opened')
  // 自动建队不再往会话里插一条 user 消息（曾经排在用户消息后面「插队」）
  assert.equal(f.inbox.length, 0)
  assert.match(f.rt.roundNote(f.root), /API/)
  assert.deepEqual(f.board().members.filter(member => member.role === 'worker').map(member => member.name), ['api-worker'])
  const childOnly = new SwarmAutoStart({ rt: f.rt, mode: { enabled: () => true },
    config: () => ({ rules: [], autoAssign: true, quietMs: 60_000 }) })
  await childOnly.maybeStart(f.child, userMessage('Steps run inside a subagent'))
  assert.equal(f.board().posts.filter(post => post.kind === 'goal').length, 1,
    'a subagent turn never starts its own swarm')
})

test('a failed automatic start is logged instead of breaking the turn', async t => {
  const f = fixture(t, { rules: [{ id: 'bad', name: 'Bad', enabled: true, match: 'any', keywords: ['api'],
    taskTypes: [], workers: [{ name: 'api-worker', brief: 'Fix API', provider: 'test', model: 'fast' }] }] })
  f.append(f.root.session, 'subagent/model-selection-policy', {
    allowedModels: [{ provider: 'test', model: 'base' }, { provider: 'test', model: 'fast' }] })
  f.enable(true)
  await f.auto.maybeStart(f.root, userMessage('Fix API'))
  assert.equal(f.board(), null, 'the rejected route leaves no open board')
  assert.equal(f.inbox.length, 0)
  assert.equal(f.warnings.length, 1)
  assert.match(f.warnings[0], /agy-swarm auto start: .*absent from the selected provider/)
})

test('the saved selection survives a restart or fork replay of the Session log', async t => {
  const f = fixture(t)
  f.enable(true)
  assert.equal(f.replay().enabled, true, 'replaying the log restores the selection')
  const restarted = new SwarmMode({ stateOf: () => f.replay() }, () => {})
  assert.equal(restarted.enabled(f.root.session), true)
  assert.equal(f.replay().enabled, true, 'a second read is idempotent')
  const fork = f.log.reduce((state, event) => modeProjection.apply(state, event),
    modeProjection.init({ id: 'fork' }, f.log.length))
  assert.equal(fork.enabled, false, 'a new Session starts with the selection off')
})

test('Remote setMode validates the root Session, flushes, and reports the saved value', async t => {
  const f = fixture(t)
  assert.deepEqual(await f.remote.setMode({ sessionId: 'root', enabled: true }), { enabled: true })
  assert.equal(f.flushes.length, 1)
  assert.equal(f.mode.enabled(f.root.session), true)
  assert.deepEqual(await f.remote.setMode({ sessionId: 'root', enabled: false }), { enabled: false })
  assert.equal(f.flushes.length, 2)
  assert.equal(f.log.filter(event => event.type === MODE_EVENT).length, 2)
  await assert.rejects(f.remote.setMode({ sessionId: 'child', enabled: true }), /real root coordinator/)
  await assert.rejects(f.remote.setMode({ sessionId: 'missing', enabled: true }), /live root coordinator/)
  await assert.rejects(f.remote.setMode({ sessionId: 'root', enabled: 'yes' }), /boolean/)
  await assert.rejects(f.remote.setMode({ sessionId: 'root', enabled: true, extra: true }), /Unexpected endpoint argument/)
  const disabled = new SwarmRemote(f.ctx, f.rt, () => ({ rules: [] }), () => {}, undefined)
  await assert.rejects(disabled.setMode({ sessionId: 'root', enabled: true }), /automation is unavailable/)
})
