import assert from 'node:assert/strict'
import test from 'node:test'
import { apply } from '../index.js'
import { byName, plan, projection } from '../src/board.js'
import { MODE_EVENT, MODE_KEY, modeProjection } from '../src/mode.js'

/**
 * Wiring harness for the plugin entry: a Cordis-shaped Context records what the
 * plugin registers, without a Host store, provider catalog or browser client.
 */
function harness(t) {
  const inbox = [], warnings = [], registrations = [], commands = [], tools = [], listeners = {}
  const root = { id: 'root', session: { id: 'root', header: { id: 'root' } }, status: 'idle', inbox,
    model: { current: () => ({ provider: 'test', model: 'base' }) },
    steer: message => inbox.push(message), followup: message => inbox.push(message), cancel() {} }
  const child = { id: 'child', session: { id: 'child', header: { id: 'child', origin: 'subagent', parentSession: 'root' } }, inbox }
  const states = new Map()
  const ctx = {
    on(name, listener) { (listeners[name] ||= []).push(listener) },
    effect(create) { create() },
    plugin(service) { ctx.service = service },
    get() { return undefined },
    fiber: { entry: 'entry' },
    agents: { list: () => [root, child], get: id => id === 'root' ? root : id === 'child' ? child : undefined },
    sessions: { flush: async () => {} },
    logger: { warn: message => warnings.push(message) },
    llm: { listModels: async () => [{ id: 'base' }], resolveCallConfig: async route => route },
    subagents: { rootOf: agent => agent.session.header.origin === 'subagent' ? root : agent, getProvider: () => ({}),
      resolveMaxDepth: () => 1, async sendMessage() { return 'accepted' }, interrupt() {},
      async startActivation(spec) {
        return { childId: spec.childId, result: Promise.resolve({ stopReason: 'completed' }), dispose: async () => {} }
      } },
    sessionProjections: {
      async register(definition) {
        registrations.push(definition.key)
        states.set(definition.key, definition.init(root.session.header, 0))
        return { stateOf: session => states.get(definition.key) }
      },
    },
    commands: { register: command => commands.push(command) },
    tools: { register: tool => tools.push(tool), guard() {}, get() {} },
    systemPrompt: { section() {}, getSectionOrder() { return 100 } },
  }
  const emit = (session, event) => {
    for (const listener of listeners['session/event'] ?? []) listener(session, event)
  }
  const mode = enabled => {
    states.set(MODE_KEY, modeProjection.apply(states.get(MODE_KEY),
      { seq: 1, type: MODE_EVENT, data: { enabled } }))
  }
  t.after(() => {})
  return { ctx, root, child, inbox, warnings, registrations, commands, tools, listeners, emit, mode, states }
}

test('the plugin entry registers both projections, the command, the tools and the Session observers', async t => {
  const f = harness(t)
  const returned = await apply(f.ctx, {})
  assert.equal(returned, undefined,
    'Cordis validates the apply return value as an effect: a value here fails the whole plugin with "Invalid effect"')
  assert.deepEqual(f.registrations, ['agySwarm', MODE_KEY])
  assert.deepEqual(f.commands.map(command => command.name), ['swarm'])
  assert.equal(f.tools.length, 7)
  assert.equal(typeof f.ctx.service, 'function', 'the Remote service class is handed to Cordis')
  for (const name of ['subagent/start', 'subagent/end', 'agent/created', 'agent/disposed', 'agent/status', 'session/event']) {
    assert.equal((f.listeners[name] ?? []).length, 1, `${name} has one observer`)
  }
})

test('a committed user message only reaches the automatic start when the Session enabled it', async t => {
  const f = harness(t)
  await apply(f.ctx, {})
  const message = { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Fix the flaky test' }] } }
  f.emit(f.root.session, message)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.inbox.length, 0, 'the default selection is off')
  f.mode(true)
  f.emit(f.root.session, message)
  await new Promise(resolve => setImmediate(resolve))
  // The harness Session cannot accept plugin records, so the attempt is contained
  // and logged; the assertion proves the enabled message reached the start path.
  assert.equal(f.warnings.length, 1)
  assert.match(f.warnings[0], /agy-swarm auto start: /)
  assert.equal(f.inbox.length, 0, 'a failed automatic start never sends guidance')
})

test('only a turn the user cancelled is recorded as one', async t => {
  const f = harness(t)
  await apply(f.ctx, {})
  const runtime = f.ctx.__agySwarmRuntime
  const end = (session, reason) => f.emit(session, { type: 'turn/end', data: { turn: 1, reason } })

  end(f.child.session, { kind: 'aborted', reason: { kind: 'user' } })
  assert.equal(runtime.cancelledByUser(f.root, f.child.id), true, 'a stopped member Session is recorded')

  end(f.root.session, { kind: 'aborted', reason: { kind: 'parent' } })
  end(f.root.session, { kind: 'error', error: { code: 'TIMEOUT' } })
  end(f.root.session, { kind: 'completed' })
  assert.equal(runtime.cancelledByUser(f.root, 'someone-else'), false,
    'a parent cancel, an error or a normal end is not a user cancel')
})

test('the Session turn/end alone already parks a user-stopped member as such', async t => {
  const f = harness(t)
  await apply(f.ctx, {})
  const runtime = f.ctx.__agySwarmRuntime
  // The harness writes no plugin records, so stand in for the Host store and let a real board exist.
  let seq = 1000
  runtime.appendRecord = (session, type, data) => {
    f.states.set('agySwarm', projection.apply(f.states.get('agySwarm'),
      { seq: seq++, type, ignorable: true, data: structuredClone(data) }))
  }
  runtime.start(f.root, 'Verify the parser', [])
  const boardId = runtime.board(f.root).id
  await runtime.publish(f.root, boardId,
    plan(runtime.board(f.root), { workers: [{ name: 'left', brief: 'Read left.md' }] }))
  const left = byName(runtime.board(f.root), 'left')
  const childSession = { id: left.id, header: { id: left.id, origin: 'subagent', parentSession: 'root' } }
  const child = { id: left.id, session: childSession }
  f.ctx.agents.get = id => id === 'root' ? f.root : id === left.id ? child : undefined

  // The Host commits turn/end before the run settles: this is the event that has to name it.
  f.emit(childSession, { type: 'turn/end', data: { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } } })
  for (let tick = 0; tick < 3; tick++) await new Promise(resolve => setImmediate(resolve))

  const parked = runtime.board(f.root).members.find(member => member.id === left.id)
  assert.equal(parked.state, 'paused',
    'the generic turn/end branch must still run: an early return would leave the member running')
  assert.equal(parked.fault, 'user-cancelled',
    'the first pause has to carry the user reason, because pause() never overwrites one')
})

test('a recorded user cancel only relabels an aborted turn, never a real failure', async t => {
  const f = harness(t)
  await apply(f.ctx, {})
  const runtime = f.ctx.__agySwarmRuntime
  let seq = 1000
  runtime.appendRecord = (session, type, data) => {
    f.states.set('agySwarm', projection.apply(f.states.get('agySwarm'),
      { seq: seq++, type, ignorable: true, data: structuredClone(data) }))
  }
  runtime.start(f.root, 'Verify the parser', [])
  const boardId = runtime.board(f.root).id
  await runtime.publish(f.root, boardId,
    plan(runtime.board(f.root), { workers: [{ name: 'left', brief: 'Read left.md' }] }))
  const left = byName(runtime.board(f.root), 'left')
  const childSession = { id: left.id, header: { id: left.id, origin: 'subagent', parentSession: 'root' } }
  f.ctx.agents.get = id => id === 'root' ? f.root : id === left.id ? { id: left.id, session: childSession } : undefined

  // The user stopped something within the window, but THIS turn ended with a provider error.
  runtime.noteUserCancel(left.id)
  f.emit(childSession, { type: 'turn/end', data: { turn: 1, reason: { kind: 'error', error: { code: 'RATE_LIMIT', message: '429' } } } })
  for (let tick = 0; tick < 3; tick++) await new Promise(resolve => setImmediate(resolve))

  const parked = runtime.board(f.root).members.find(member => member.id === left.id)
  assert.equal(parked.state, 'paused')
  assert.equal(parked.fault, 'RATE_LIMIT 429', 'an unrelated failure must keep its own reason')
})

test('a turn that ended before the user cancelled is not relabelled', async t => {
  const f = harness(t)
  await apply(f.ctx, {})
  const runtime = f.ctx.__agySwarmRuntime
  let seq = 1000
  runtime.appendRecord = (session, type, data) => {
    f.states.set('agySwarm', projection.apply(f.states.get('agySwarm'),
      { seq: seq++, type, ignorable: true, data: structuredClone(data) }))
  }
  runtime.start(f.root, 'Verify the parser', [])
  const boardId = runtime.board(f.root).id
  await runtime.publish(f.root, boardId,
    plan(runtime.board(f.root), { workers: [{ name: 'left', brief: 'Read left.md' }] }))
  const left = byName(runtime.board(f.root), 'left')
  const childSession = { id: left.id, header: { id: left.id, origin: 'subagent', parentSession: 'root' } }
  f.ctx.agents.get = id => id === 'root' ? f.root : id === left.id ? { id: left.id, session: childSession } : undefined

  // The turn/end event itself is stamped five seconds BEFORE the cancellation: the event time is
  // what the lower bound compares (processing order alone would have counted it).
  const at = Date.now()
  runtime.noteUserCancel(left.id, at)
  f.emit(childSession, { type: 'turn/end', time: at - 5000, data: { turn: 1, reason: { kind: 'aborted', reason: { kind: 'parent' } } } })
  for (let tick = 0; tick < 3; tick++) await new Promise(resolve => setImmediate(resolve))

  const parked = runtime.board(f.root).members.find(member => member.id === left.id)
  assert.equal(parked.state, 'paused')
  assert.equal(parked.fault, 'aborted', 'an edge older than the cancellation keeps its own reason')
})
