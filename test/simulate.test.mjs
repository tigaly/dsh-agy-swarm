import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { projection } from '../src/board.js'
import { SwarmRuntime } from '../src/runtime.js'
import { formatSimulation, parseArgs, parseConfiguration, parseYaml, simulateTeam } from '../tools/simulate-team.mjs'

const TOOL = fileURLToPath(new URL('../tools/simulate-team.mjs', import.meta.url))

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

test('standalone YAML reads plain, quoted, block and flow configuration', () => {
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
  assert.equal(parseYaml('brief: |\n  line one\n  line two\n').brief, 'line one\nline two\n')
  assert.throws(() => parseYaml('name: @tigaly/dsh-whale-pod'), /YAML/)
  assert.equal(parseConfiguration('{quietMs: 5000, rules: []}', '.yml').config.quietMs, 5000)
  assert.throws(() => parseConfiguration('{quietMs: 5000, rules: []}', '.json'), /Invalid JSON configuration/)
  assert.throws(() => parseConfiguration('- id: agy-swarm\n  name: dsh-agy-swarm\n'), /name mismatch/i)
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
  name: '@tigaly/dsh-whale-pod'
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

// v0.7.11 评审 P1：loader patch 的条目键可以是 `- id: x`（紧跟短横线），不能只认缩进两格。
test('a loader patch may name entries on the dash line and still yields the coordinator route', () => {
  const parsed = parseConfiguration(`
- id: agy-swarm
  config:
    quietMs: 30000
    rules: []
- id: agent-default-model
  config:
    provider: test
    model: base
    reasoningEffort: max
`)
  assert.deepEqual(parsed.coordinatorRoute, coordinatorRoute)
  assert.deepEqual(parsed.config, { quietMs: 30000, rules: [] })
})

test('BOM JSON is parsed and duplicate agy-swarm entries are rejected as ambiguous', () => {
  const bom = '\uFEFF' + JSON.stringify({ quietMs: 1000, rules: [] })
  assert.deepEqual(parseConfiguration(bom), { config: { quietMs: 1000, rules: [] }, coordinatorRoute: null, disabled: false })
  // 第一条把 ID 写在短横线上、关闭自动组队；第二条用缩进的 name 声明同一插件条目。
  assert.throws(() => parseConfiguration(`
- id: agy-swarm
  config:
    autoAssign: false
    rules: []
- id: another
  name: agy-swarm
  config:
    autoAssign: true
    rules: []
`), /more than one agy-swarm entry/)
})

test('loader overrides must target the installed id, and the default model can start on the dash line', () => {
  const config = "  name: '@tigaly/dsh-whale-pod'\n  config:\n    quietMs: 5000\n    rules: []"
  assert.throws(() => parseConfiguration('- id: unrelated-entry\n' + config), /id mismatch/)
  assert.throws(() => parseConfiguration("- name: '@tigaly/dsh-whale-pod'\n  config: {}"), /id mismatch/)
  assert.equal(parseConfiguration('- id: agy-swarm\n' + config).config.quietMs, 5000)
  // 默认模型条目用短横线内联 id 声明。
  const withDefault = parseConfiguration(`
- id: agy-swarm
  config:
    rules: []
- id: agent-default-model
  config:
    provider: test
    model: base
`)
  assert.deepEqual(withDefault.coordinatorRoute, { provider: 'test', model: 'base' })
})

test('a disabled loader entry is refused instead of previewed as a runnable team', () => {
  const source = `
- id: agy-swarm
  disabled: true
  config:
    rules:
      - id: api
        name: API
        keywords: ["api"]
        workers:
          - name: one
            brief: Fix API
            provider: test
            model: base
- id: agent-default-model
  disabled: true
  config:
    provider: test
    model: base
`
  const parsed = parseConfiguration(source)
  assert.equal(parsed.disabled, true)
  assert.equal(parsed.coordinatorRoute, null, '禁用的默认模型条目不会生效')
  assert.throws(() => simulateTeam(parsed, 'Fix API'), /disabled \(disabled: true\)/)

  const directory = mkdtempSync(join(tmpdir(), 'agy-swarm-disabled-'))
  try {
    const config = join(directory, 'swarm.yml')
    writeFileSync(config, source)
    const out = join(directory, 'preview.json')
    const result = spawnSync(process.execPath, [TOOL, '--config', config, '--text', 'Fix API', '--json', '--out', out],
      { encoding: 'utf8' })
    assert.equal(result.status, 1)
    assert.match(result.stderr, /disabled/)
    assert.equal(existsSync(out), false, '禁用配置不能生成“可启动”的预演文件')
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('an unknown coordinator route is reported instead of silently previewing inheritance', () => {
  const parsed = parseConfiguration(`
- id: agy-swarm
  config:
    quietMs: 30000
    rules: []
`)
  const result = simulateTeam(parsed, 'Fix API', parsed.coordinatorRoute)
  assert.equal(result.coordinatorRoute, null)
  assert.ok(result.notices.some(notice => /Coordinator route is unknown/.test(notice)))
  assert.match(formatSimulation(result), /Notice: Coordinator route is unknown/)
})

test('--out cannot overwrite the input and an error never writes the requested file', () => {
  const directory = mkdtempSync(join(tmpdir(), 'agy-swarm-simulate-'))
  try {
    const config = join(directory, 'swarm.json')
    const configText = JSON.stringify(configWith([worker('one')]))
    writeFileSync(config, configText)
    const samePath = spawnSync(process.execPath, [TOOL, '--config', config, '--text', 'Fix API', '--out', config],
      { encoding: 'utf8' })
    assert.equal(samePath.status, 1)
    assert.match(samePath.stderr, /must not overwrite the input configuration/)
    assert.equal(readFileSync(config, 'utf8'), configText, '输入字节不变')

    const broken = join(directory, 'broken.json')
    writeFileSync(broken, '{ not json')
    const report = join(directory, 'report.json')
    const failed = spawnSync(process.execPath, [TOOL, '--config', broken, '--text', 'Fix API', '--json', '--out', report],
      { encoding: 'utf8' })
    assert.equal(failed.status, 1)
    assert.equal(existsSync(report), false, '失败时不能写 --out')
    assert.match(failed.stderr, /Invalid JSON configuration/)
    assert.equal(readFileSync(broken, 'utf8'), '{ not json')

    const good = spawnSync(process.execPath, [TOOL, '--config', config, '--text', 'Fix API', '--json', '--out', report],
      { encoding: 'utf8' })
    assert.equal(good.status, 0, good.stderr)
    assert.equal(readFileSync(report, 'utf8'), good.stdout, '成功时 --out 与标准输出一致')
  } finally { rmSync(directory, { recursive: true, force: true }) }
})
