import assert from 'node:assert/strict'
import test from 'node:test'
import { projection } from '../src/board.js'
import { SwarmRuntime } from '../src/runtime.js'
import { formatSimulation, parseArgs, parseConfiguration, parseYaml, simulateTeam } from '../tools/simulate-team.mjs'

const coordinatorRoute = { provider: 'test', model: 'base', reasoningEffort: 'max' }
const worker = (name, fields = {}) => ({ name, role: 'debugger', brief: `Work for ${name}`, provider: 'test', model: 'base', ...fields })
const configWith = (workers, fields = {}) => ({
  maxWorkersPerRound: 8,
  rules: [{ id: 'api', name: 'API', keywords: ['api'], taskTypes: [], workers }],
  ...fields,
})

function publicMembers(members) {
  return members.map(member => ({
    name: member.name,
    role: member.role,
    route: member.route ? {
      provider: member.route.provider,
      model: member.route.model,
      reasoningEffort: member.route.reasoningEffort ?? null,
    } : null,
  }))
}

function runtimeFixture(t) {
  const session = { header: { id: 'root' } }
  const calls = { listModels: 0, resolveCallConfig: 0, startActivation: 0 }
  const root = { id: 'root', session, status: 'idle', model: { current: () => coordinatorRoute },
    followup() {}, steer() {} }
  let sequence = 0
  let state = projection.init(session.header, 0)
  state = projection.apply(state, { seq: sequence++, type: 'subagent/model-selection-policy',
    data: { allowedModels: [{ provider: 'test', model: 'base' }] } })
  const ctx = {
    agents: { get: id => id === 'root' ? root : undefined },
    sessions: { flush: async () => true },
    logger: { warn() {} },
    llm: {
      listModels: async () => { calls.listModels++; return [{ id: 'base' }] },
      resolveCallConfig: async route => { calls.resolveCallConfig++; return route },
    },
    subagents: {
      rootOf: () => root,
      getProvider: () => ({}),
      resolveMaxDepth: () => 1,
      startActivation: async spec => {
        calls.startActivation++
        return { childId: spec.childId, result: Promise.resolve({ stopReason: 'completed' }), dispose: async () => {} }
      },
      sendMessage: async () => 'accepted',
      interrupt() {},
    },
  }
  const append = (_, type, data) => {
    state = projection.apply(state, { seq: sequence++, type, ignorable: true, data: structuredClone(data) })
  }
  const rt = new SwarmRuntime(ctx, { stateOf: () => state }, 60_000, append)
  t.after(() => rt.dispose())
  return { rt, root, calls }
}

test('standalone YAML supports the configuration block subset without dependencies', () => {
  const parsed = parseYaml(`
autoAssign: true
blockedModels: []
rules:
  - id: stable-rule
    name: "API team"
    enabled: true
    match: any
    taskTypes: ["backend"]
    keywords:
      - API
      - '接口'
    workers:
      - name: backend
        role: backend
        brief: Fix the API # this is a comment
        provider: test
        model: base
        reasoningEffort: max
`)
  assert.equal(parsed.rules[0].taskTypes[0], 'backend')
  assert.equal(parsed.rules[0].workers[0].brief, 'Fix the API')
  assert.deepEqual(parsed.rules[0].keywords, ['API', '接口'])
  assert.deepEqual(parsed.blockedModels, [])
  assert.throws(() => parseYaml('rules:\n  - id: bad\n    brief: |\n      unsupported\n'), /Unsupported YAML feature/)
})

test('profile loading reads only agy-swarm and coordinator defaults from a patch', () => {
  const parsed = parseConfiguration(`
- id: unrelated
  config:
    expression: !!js/function () => ignored
- id: agent-default-model
  name: "@deepseek-ai/dsh-agent-default-model"
  config:
    provider: test
    model: base
    reasoningEffort: max
- id: agy-swarm
  name: dsh-agy-swarm
  config:
    quietMs: 30000
    autoAssign: true
    rules:
      - id: stable-rule
        name: API
        enabled: true
        match: any
        taskTypes: []
        keywords: ["api"]
        workers:
          - name: api
            role: backend
            brief: Fix API
            provider: test
            model: base
`)
  assert.deepEqual(parsed.coordinatorRoute, coordinatorRoute)
  assert.equal(parsed.config.rules[0].workers[0].name, 'api')
  assert.equal(parsed.config.rules[0].keywords[0], 'api')
  const json = parseConfiguration(JSON.stringify({ ...configWith([worker('json')]), coordinatorRoute }))
  assert.deepEqual(json.coordinatorRoute, coordinatorRoute)
  assert.equal(json.config.rules[0].workers[0].name, 'json')
})

test('JSON preview is deterministic despite random ids and timestamps in board planning', () => {
  const config = configWith([worker('one'), worker('two')], { rules: [{ name: 'Generated id', keywords: ['api'], workers: [worker('one'), worker('two')] }] })
  const first = simulateTeam(config, 'Fix API', coordinatorRoute)
  const second = simulateTeam(config, 'Fix API', coordinatorRoute)
  assert.equal(JSON.stringify(first), JSON.stringify(second))
  assert.deepEqual(Object.keys(first), ['version', 'ok', 'objective', 'mode', 'coordinatorRoute', 'matchedRules',
    'members', 'counts', 'limit', 'notices'])
  assert.equal(JSON.stringify(first).includes('"id"'), false)
  assert.equal(JSON.stringify(first).includes('"at"'), false)
  assert.deepEqual(first.members.map(member => member.name), ['coordinator', 'monitor', 'verifier', 'one', 'two'])
  assert.equal(first.counts.totalMembers, 5)
})

test('preview members and routes equal actual startConfigured with zero preview Host calls', async t => {
  const config = configWith([
    worker('override', { reasoningEffort: 'low' }),
    worker('inherited', { provider: '', model: '' }),
  ])
  const fixture = runtimeFixture(t)
  const preview = simulateTeam(config, 'Fix API', coordinatorRoute)
  assert.deepEqual(fixture.calls, { listModels: 0, resolveCallConfig: 0, startActivation: 0 },
    'preview must not validate models, resolve model configs or activate children')

  const actual = await fixture.rt.startConfigured(fixture.root, 'Fix API', [], config)
  assert.equal(actual.mode, 'auto')
  assert.deepEqual(publicMembers(preview.members), publicMembers(actual.board.members))
  assert.deepEqual(preview.members.map(member => member.name), actual.board.members.map(member => member.name))
  assert.equal(fixture.calls.startActivation, 2, 'runtime sanity check: both workers activated; the verifier waits for a real report')
})

for (const [kind, planned] of [
  ['explicit non-blocked worker', worker('explicit', { model: 'fast' })],
  ['inherited worker and verifier', worker('inherited', { provider: '', model: '' })],
]) {
  test(`blocked coordinator rejects ${kind} exactly like startConfigured`, async t => {
    const expected = 'Model test/base is blocked for this Whale Pod. Remove it from blockedModels or pick another model.'
    const sameError = error => { assert.equal(error.message, expected); return true }
    const config = configWith([planned], { blockedModels: ['test/base'] })
    assert.throws(() => simulateTeam(config, 'Fix API', coordinatorRoute), sameError)

    const fixture = runtimeFixture(t)
    await assert.rejects(fixture.rt.startConfigured(fixture.root, 'Fix API', [], config), sameError)
    assert.equal(fixture.rt.board(fixture.root), null, 'production runtime must reject before opening a board')
    assert.deepEqual(fixture.calls, { listModels: 0, resolveCallConfig: 0, startActivation: 0 })
  })
}

test('over-limit preview identifies overflow workers without implementing admission', () => {
  const config = configWith([worker('one'), worker('two'), worker('three')], { maxWorkersPerRound: 2 })
  const result = simulateTeam(config, 'Fix API', coordinatorRoute)
  assert.equal(result.ok, false)
  assert.equal(result.limit.exceeded, true)
  assert.deepEqual(result.limit.overflowWorkers, ['three'])
  assert.equal(result.limit.message, 'Too many workers: 3 (maxWorkersPerRound 2). Finish or retire workers first.')
  assert.deepEqual(result.members.filter(member => member.overLimit).map(member => member.name), ['three'])
  assert.match(formatSimulation(result), /Over limit/)
  assert.match(formatSimulation(result), /@three/)
  assert.match(formatSimulation(result), /Too many workers: 3/)
})

test('no-match and autoAssign=false previews retain the real coordinator-only fallback', () => {
  const noMatch = simulateTeam(configWith([worker('one')]), 'Unrelated objective', coordinatorRoute)
  assert.equal(noMatch.mode, 'followup')
  assert.equal(noMatch.ok, true)
  assert.deepEqual(noMatch.members.map(member => member.name), ['coordinator', 'monitor'])
  assert.equal(noMatch.counts.workers, 0)
  assert.match(noMatch.notices[0], /No rules matched/)
  assert.match(formatSimulation(noMatch), /No rules matched/)

  const disabled = simulateTeam(configWith([worker('one')], { autoAssign: false }), 'Fix API', coordinatorRoute)
  assert.equal(disabled.mode, 'followup')
  assert.deepEqual(disabled.matchedRules, [])
  assert.match(disabled.notices[0], /autoAssign is false/)
})

test('preview delegates blocked-model rejection to production configuration validation', () => {
  const blocked = configWith([worker('one')], { blockedModels: ['test/base'] })
  assert.throws(() => simulateTeam(blocked, 'Fix API', coordinatorRoute), /blocked/i)
})

test('CLI arguments split provider/model once and reject incomplete input', () => {
  const options = parseArgs(['--text', 'Fix API', '--json', '--coordinator', 'moma/moma/kimi-k3.1-pro', '--effort', 'max'])
  assert.equal(options.json, true)
  assert.deepEqual(options.coordinatorRoute, { provider: 'moma', model: 'moma/kimi-k3.1-pro', reasoningEffort: 'max' })
  assert.throws(() => parseArgs(['--json']), /--text requires/)
  assert.throws(() => parseArgs(['--text', 'x', '--effort', 'max']), /requires --coordinator/)
  assert.throws(() => parseArgs(['--text', 'x', '--unknown']), /Unknown argument/)
})
