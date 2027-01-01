// CLI executor 垂直切片的配置/板/Remote 选项契约测试。
// 覆盖：CLI 路由规范化与持久化、混用/未知 executor/narrator CLI 拒绝、规则候选与
// verifier/auditor 角色路由透传、blockedModels 不作用于 CLI、board plan/retire 透传
// （含真实 projection 回放）以及 Remote options.executors。
import assert from 'node:assert/strict'
import test from 'node:test'
import { EVENT, boardText, byName, openBoard, plan, projection, retire } from '../src/board.js'
import { assertRouteAllowed, normalizeConfig, resolveAutoAssignment } from '../src/config.js'
import { SwarmRemote } from '../src/remote.js'
import { SwarmRuntime } from '../src/runtime.js'

const root = { id: 'root-cli', model: { current: () => ({ provider: 'test', model: 'base' }) } }

function journal(target = root) {
  let seq = 0
  let state = projection.init({ id: target.id }, 0)
  const initial = openBoard(target, 'CLI round')
  function append(delta) {
    const event = { seq: seq++, type: EVENT, ignorable: true, data: {
      version: 1, rootId: target.id, boardId: initial.id, ...delta,
    } }
    state = projection.apply(state, event)
    return state.board
  }
  append({ open: initial })
  return { get board() { return state.board }, append }
}

function remoteFixture(t, options = {}) {
  const session = { header: { id: 'root' } }
  const rootAgent = { id: 'root', session, status: 'idle',
    model: { current: () => ({ provider: 'test', model: 'base' }) }, steer() {}, followup() {} }
  let seq = 0
  let state = projection.init(session.header, 0)
  state = projection.apply(state, { seq: seq++, type: 'subagent/model-selection-policy', data: {
    allowedModels: [{ provider: 'test', model: 'base' }],
  } })
  const edits = []
  const editor = {
    async edit(entry, update) {
      const current = options.stored ?? { ...currentConfig, legacy: 'preserve-me' }
      const next = update(current)
      edits.push({ entry, current, next })
      return next
    },
  }
  const ctx = {
    fiber: { entry: 'plugin-entry' },
    get: key => key === 'configEditor' ? editor : undefined,
    agents: { list: () => [rootAgent], get: id => id === 'root' ? rootAgent : undefined },
    sessions: { flush: async () => true },
    logger: { warn() {} },
    llm: {
      listProviders: async () => {
        if (options.providerError) throw new Error(options.providerError)
        return [{ id: 'test', name: 'Test provider' }]
      },
    },
    subagents: {
      rootOf: () => rootAgent,
      getProvider: () => ({}),
      resolveMaxDepth: () => 1,
      async startActivation(spec) {
        return { childId: spec.childId, result: Promise.resolve({ stopReason: 'completed' }), dispose: async () => {} }
      },
      async sendMessage() { return 'accepted' },
      interrupt() {},
    },
  }
  const write = (_, type, data) => {
    state = projection.apply(state, { seq: seq++, type, ignorable: true, data: structuredClone(data) })
  }
  let currentConfig = normalizeConfig(options.config)
  const rt = new SwarmRuntime(ctx, { stateOf: () => state }, currentConfig.quietMs, write, () => currentConfig)
  const remote = new SwarmRemote(ctx, rt, () => currentConfig, next => { currentConfig = next; rt.quietMs = next.quietMs })
  t.after(() => rt.dispose())
  return { remote, rt, edits, getConfig: () => currentConfig }
}

test('CLI executor routes normalize and round-trip while legacy DSH output stays byte-identical', () => {
  const legacy = normalizeConfig({
    narratorRoute: { provider: 'test', model: 'fast' },
    verifierRoute: { provider: 'test', model: 'fast', reasoningEffort: 'low' },
    auditorRoute: { provider: 'test', model: 'fast' },
    rules: [{ id: 'api', name: 'API', keywords: ['api'], workers: [
      { name: 'alice', brief: 'Task for alice', provider: 'test', model: 'base', reasoningEffort: 'high' },
    ] }],
  })
  assert.deepEqual(legacy.rules[0].workers[0],
    { name: 'alice', brief: 'Task for alice', provider: 'test', model: 'base', reasoningEffort: 'high' })
  assert.equal('executor' in legacy.rules[0].workers[0], false, '旧规则 worker 不被强加 executor')
  assert.deepEqual(legacy.narratorRoute, { provider: 'test', model: 'fast' })
  assert.deepEqual(legacy.verifierRoute, { provider: 'test', model: 'fast', reasoningEffort: 'low' })
  assert.deepEqual(legacy.auditorRoute, { provider: 'test', model: 'fast' })
  for (const field of ['narratorRoute', 'verifierRoute', 'auditorRoute']) {
    assert.equal('executor' in legacy[field], false, `旧 ${field} 不被强加 executor`)
  }
  assert.deepEqual(normalizeConfig(JSON.parse(JSON.stringify(legacy))), legacy)

  for (const executor of ['codex', 'agy', 'grok', 'opencode']) {
    const other = executor === 'codex' ? 'agy' : executor === 'agy' ? 'grok' : executor === 'grok' ? 'codex' : 'opencode'
    const config = normalizeConfig({
      verifierRoute: { executor },
      auditorRoute: { executor: other },
      rules: [{
        id: `cli-${executor}`, name: `CLI ${executor}`, keywords: [executor],
        workers: [{ name: `cli-${executor}`, brief: 'Do the CLI work', executor }],
      }],
    })
    const worker = config.rules[0].workers[0]
    assert.deepEqual(worker, { name: `cli-${executor}`, brief: 'Do the CLI work', executor })
    assert.equal('provider' in worker, false, 'CLI worker 规范化后不出现 provider 字段')
    assert.equal('model' in worker, false, 'CLI worker 规范化后不出现 model 字段')
    assert.deepEqual(config.verifierRoute, { executor })
    assert.deepEqual(config.auditorRoute, { executor: other })
    assert.deepEqual(normalizeConfig(JSON.parse(JSON.stringify(config))), config, 'CLI 配置可无损往返')

    const assignment = resolveAutoAssignment(config, executor)
    assert.equal(assignment.mode, 'auto')
    assert.deepEqual(assignment.workers[0].route, { executor })
    assert.equal('provider' in assignment.workers[0].route, false)
  }

  // 冻结契约也把规则 worker 的路由写作 rules[].workers[].route；嵌套 executor 归一成扁平 executor。
  const nested = normalizeConfig({
    rules: [{ id: 'nested', name: 'Nested', keywords: ['nested'], workers: [
      { name: 'nested-worker', brief: 'Nested route', route: { executor: 'codex' } },
    ] }],
  })
  assert.deepEqual(nested.rules[0].workers[0],
    { name: 'nested-worker', brief: 'Nested route', executor: 'codex' })
  assert.deepEqual(resolveAutoAssignment(nested, 'nested').workers[0].route, { executor: 'codex' })

  // executor 缺省/null/空串/'dsh' 都是旧 DSH 路由，规范化时不写 executor。
  for (const executor of [undefined, null, '', 'dsh']) {
    const extra = executor === undefined ? {} : { executor }
    const config = normalizeConfig({
      verifierRoute: { provider: 'test', model: 'fast', ...extra },
      rules: [{ id: 'dsh', name: 'DSH', keywords: ['dsh'], workers: [
        { name: 'dsh-worker', brief: 'DSH work', provider: 'test', model: 'base', ...extra },
      ] }],
    })
    assert.deepEqual(config.rules[0].workers[0],
      { name: 'dsh-worker', brief: 'DSH work', provider: 'test', model: 'base' })
    assert.equal('executor' in config.rules[0].workers[0], false)
    assert.deepEqual(config.verifierRoute, { provider: 'test', model: 'fast' })
    assert.equal('executor' in config.verifierRoute, false)
  }
  // 只带 executor:'dsh' 的空角色路由按未配置处理，不写字段。
  for (const field of ['narratorRoute', 'verifierRoute', 'auditorRoute']) {
    assert.equal(field in normalizeConfig({ [field]: { executor: 'dsh' } }), false)
  }
})

test('CLI executor routes reject mixed DSH fields, unknown executors and CLI narrator routes', () => {
  const mixedRoleRoutes = [
    { executor: 'codex', provider: 'test', model: 'base' },
    { executor: 'codex', provider: 'test' },
    { executor: 'agy', model: 'base' },
    { executor: 'agy', reasoningEffort: 'high' },
  ]
  for (const field of ['verifierRoute', 'auditorRoute']) {
    for (const route of mixedRoleRoutes) {
      assert.throws(() => normalizeConfig({ [field]: route }),
        new RegExp(`${field}: executor "[a-z]+" cannot be combined with provider, model or reasoningEffort`))
    }
  }
  for (const [label, route] of [
    ['provider+model', { provider: 'test', model: 'base' }],
    ['provider only', { provider: 'test' }],
    ['model only', { model: 'base' }],
    ['reasoningEffort only', { reasoningEffort: 'high' }],
  ]) {
    assert.throws(() => normalizeConfig({ rules: [{ id: 'bad', name: 'Bad', keywords: ['k'], workers: [
      { name: 'bad-worker', brief: 'b', executor: 'codex', ...route },
    ] }] }), /rules\[0\]\.workers\[0\]: executor "codex" cannot be combined with provider, model or reasoningEffort/,
    `CLI rule worker must reject ${label}`)
  }
  assert.throws(() => normalizeConfig({ rules: [{ id: 'bad', name: 'Bad', keywords: ['k'], workers: [
    { name: 'bad-worker', brief: 'b', route: { executor: 'codex' }, provider: 'test', model: 'base' },
  ] }] }), /cannot be combined/)
  assert.throws(() => normalizeConfig({ rules: [{ id: 'bad', name: 'Bad', keywords: ['k'], workers: [
    { name: 'bad-worker', brief: 'b', route: { executor: 'agy', reasoningEffort: 'high' } },
  ] }] }), /cannot be combined/)

  for (const executor of ['claude', 'CODEX', 'Codex', 42, true, {}]) {
    assert.throws(() => normalizeConfig({ verifierRoute: { executor } }),
      /verifierRoute\.executor must be one of dsh, codex, agy, grok or opencode/)
    assert.throws(() => normalizeConfig({ auditorRoute: { executor } }),
      /auditorRoute\.executor must be one of dsh, codex, agy, grok or opencode/)
    assert.throws(() => normalizeConfig({ rules: [{ id: 'bad', name: 'Bad', keywords: ['k'], workers: [
      { name: 'bad-worker', brief: 'b', executor },
    ] }] }), /workers\[0\]\.executor must be one of dsh, codex, agy, grok or opencode/)
  }

  for (const executor of ['codex', 'agy', 'grok', 'opencode']) {
    assert.throws(() => normalizeConfig({ narratorRoute: { executor } }),
      /narratorRoute: Only worker, verifier and auditor can use a CLI executor; narratorRoute only accepts a DSH route/)
    assert.throws(() => normalizeConfig({ narratorRoute: { executor, provider: 'test', model: 'base' } }),
      /narratorRoute: executor "[a-z]+" cannot be combined with provider, model or reasoningEffort/)
  }
  // narrator 的旧 DSH 路由（含显式 dsh）仍被接受。
  assert.deepEqual(normalizeConfig({ narratorRoute: { provider: 'test', model: 'fast', executor: 'dsh' } }).narratorRoute,
    { provider: 'test', model: 'fast' })
})

test('blockedModels applies only to DSH routes and never to CLI executor routes', () => {
  assert.doesNotThrow(() => assertRouteAllowed({ executor: 'codex' }, ['test/base']))
  const config = normalizeConfig({
    blockedModels: ['test/base', 'gateway/slow'],
    verifierRoute: { executor: 'codex' },
    auditorRoute: { executor: 'agy' },
    rules: [{ id: 'cli', name: 'CLI', keywords: ['cli'], workers: [
      { name: 'cli-worker', brief: 'CLI work', executor: 'codex' },
    ] }],
  })
  assert.deepEqual(config.verifierRoute, { executor: 'codex' })
  assert.deepEqual(config.auditorRoute, { executor: 'agy' })
  assert.equal(config.rules[0].workers[0].executor, 'codex')
  // 同一黑名单对 DSH 路由仍然生效。
  assert.throws(() => normalizeConfig({ blockedModels: ['test/base'], rules: [{ id: 'dsh', name: 'DSH', keywords: ['k'], workers: [
    { name: 'dsh-worker', brief: 'b', provider: 'test', model: 'base' },
  ] }] }), /Model test\/base is blocked for this Whale Pod/)
  assert.throws(() => normalizeConfig({ blockedModels: ['test/base'], verifierRoute: { provider: 'test', model: 'base' } }),
    /verifierRoute: Model test\/base is blocked/)
})

test('resolveAutoAssignment, plan() and retire() carry CLI executors with explicit origins', () => {
  const config = normalizeConfig({
    verifierRoute: { executor: 'agy' },
    auditorRoute: { executor: 'codex' },
    rules: [{
      id: 'release', name: 'Release', keywords: ['release'],
      workers: [
        { name: 'impl-cli', brief: 'Implement', executor: 'codex' },
        { name: 'audit-cli', role: 'auditor', brief: 'Audit', executor: 'agy' },
      ],
    }],
  })
  const assignment = resolveAutoAssignment(config, 'release the round')
  assert.equal(assignment.mode, 'auto')
  assert.deepEqual(assignment.workers.map(worker => worker.route),
    [{ executor: 'codex' }, { executor: 'agy' }])

  const j = journal()
  const delta = plan(j.board, { workers: assignment.workers }, { provider: 'test', model: 'base' },
    'inherited', { verifierRoute: config.verifierRoute, auditorRoute: config.auditorRoute })
  const board = j.append(delta)
  const verifier = byName(board, 'verifier')
  assert.deepEqual(verifier.route, { executor: 'agy' })
  assert.equal(verifier.routeOrigin, 'explicit')
  const impl = byName(board, 'impl-cli')
  assert.deepEqual(impl.route, { executor: 'codex' })
  assert.equal(impl.routeOrigin, 'explicit')
  const auditor = byName(board, 'audit-cli')
  assert.equal(auditor.role, 'auditor')
  assert.deepEqual(auditor.route, { executor: 'agy' })
  assert.equal(auditor.routeOrigin, 'explicit')

  const roster = boardText(board)
  assert.match(roster, /@impl-cli .*CLI: codex/)
  assert.match(roster, /@audit-cli .*CLI: agy/)
  assert.match(roster, /@verifier .*CLI: agy/)

  // 真实 retire()：替补验收员继承 CLI route 与 explicit origin，且经 projection 回放后保留。
  const handoff = retire(board, verifier)
  const replacement = handoff.add[0]
  assert.equal(replacement.name, 'verifier-2')
  assert.deepEqual(replacement.route, { executor: 'agy' })
  assert.equal(replacement.routeOrigin, 'explicit')
  const next = j.append(handoff)
  assert.deepEqual(byName(next, 'verifier-2').route, { executor: 'agy' })
  assert.equal(byName(next, 'verifier-2').routeOrigin, 'explicit')
  assert.equal(byName(next, 'verifier').state, 'killed')
  assert.deepEqual(byName(next, 'impl-cli').route, { executor: 'codex' })

  // 直接派工：worker.route 与 verifier_route 为 CLI 时同样 explicit，且 DSH 字段不混入。
  const direct = journal({ id: 'root-direct', model: { current: () => ({ provider: 'test', model: 'base' }) } })
  const directBoard = direct.append(plan(direct.board, {
    workers: [{ name: 'direct-cli', brief: 'Direct CLI', route: { executor: 'agy' } }],
    verifier_route: { executor: 'codex' },
  }, { provider: 'test', model: 'base' }, 'inherited'))
  assert.deepEqual(byName(directBoard, 'direct-cli').route, { executor: 'agy' })
  assert.equal(byName(directBoard, 'direct-cli').routeOrigin, 'explicit')
  assert.deepEqual(byName(directBoard, 'verifier').route, { executor: 'codex' })
  assert.equal(byName(directBoard, 'verifier').routeOrigin, 'explicit')

  // 旧 DSH 路由行为/字节保持不变：不新增 executor，routeOrigin 仍按继承记录。
  const legacy = journal({ id: 'root-legacy', model: { current: () => ({ provider: 'test', model: 'base' }) } })
  const legacyBoard = legacy.append(plan(legacy.board, {
    workers: [{ name: 'legacy-worker', brief: 'Legacy' }],
  }, { provider: 'test', model: 'base', reasoningEffort: 'max' }, 'inherited'))
  const legacyWorker = byName(legacyBoard, 'legacy-worker')
  assert.deepEqual(legacyWorker.route, { provider: 'test', model: 'base', reasoningEffort: 'max' })
  assert.equal('executor' in legacyWorker.route, false)
  assert.equal(legacyWorker.routeOrigin, 'inherited')
  assert.deepEqual(byName(legacyBoard, 'verifier').route,
    { provider: 'test', model: 'base', reasoningEffort: 'max' })
  assert.equal('executor' in byName(legacyBoard, 'verifier').route, false)
})

test('plan() rejects mixed or unknown executor routes fail-closed', () => {
  const j = journal()
  assert.throws(() => plan(j.board, { workers: [
    { name: 'mixed', brief: 'Mixed', route: { executor: 'codex', provider: 'test', model: 'base' } },
  ] }), /Invalid route: executor "codex" cannot be combined with provider, model or reasoningEffort/)
  assert.throws(() => plan(j.board, { workers: [
    { name: 'unknown', brief: 'Unknown', route: { executor: 'claude' } },
  ] }), /Invalid route executor "claude": expected dsh, codex, agy, grok or opencode/)
  assert.throws(() => plan(j.board, { workers: [
    { name: 'narrator-cli', brief: 'Narrator', route: { executor: 'codex' } },
  ], verifier_route: { executor: 'unknown' } }), /Invalid route executor/)
  // 被拒绝的批次不会写入任何成员/帖子。
  assert.equal(j.board.members.filter(m => m.role === 'worker' || m.role === 'verifier').length, 0)
})

test('Remote saveConfig persists CLI executor routes and rejects invalid ones without editing', async t => {
  const f = remoteFixture(t, { config: { autoAssign: false, rules: [] } })
  const requested = {
    quietMs: 45_000,
    autoAssign: false,
    rules: [{
      id: 'cli', name: 'CLI', keywords: ['cli'],
      workers: [{ name: 'cli-worker', brief: 'Do CLI work', executor: 'codex' }],
    }],
    verifierRoute: { executor: 'agy' },
    auditorRoute: { executor: 'codex' },
  }
  const saved = await f.remote.saveConfig({ config: requested })
  assert.deepEqual(saved.config.rules[0].workers[0],
    { name: 'cli-worker', brief: 'Do CLI work', executor: 'codex' })
  assert.equal('provider' in saved.config.rules[0].workers[0], false)
  assert.equal('model' in saved.config.rules[0].workers[0], false)
  assert.deepEqual(saved.config.verifierRoute, { executor: 'agy' })
  assert.deepEqual(saved.config.auditorRoute, { executor: 'codex' })
  assert.deepEqual(f.remote.config({}).config, saved.config)
  assert.deepEqual(f.getConfig(), saved.config)
  assert.equal(f.edits.length, 1)
  assert.equal(f.edits[0].next.legacy, 'preserve-me', '宿主字段仍被保留')

  const before = f.remote.config({}).config
  const editsBefore = f.edits.length
  for (const bad of [
    { verifierRoute: { executor: 'codex', provider: 'test', model: 'base' } },
    { auditorRoute: { executor: 'claude' } },
    { narratorRoute: { executor: 'codex' } },
    { rules: [{ id: 'bad', name: 'Bad', keywords: ['k'], workers: [
      { name: 'bad-worker', brief: 'b', executor: 'agy', provider: 'test', model: 'base' },
    ] }] },
  ]) {
    await assert.rejects(f.remote.saveConfig({ config: { ...before, ...bad } }), /Invalid swarm configuration/)
  }
  assert.equal(f.edits.length, editsBefore, '非法 CLI 路由不会被写入编辑器')
  assert.deepEqual(f.remote.config({}).config, before, '非法保存不会改变当前配置')

  // 旧 DSH 配置保存后仍保持旧形状。
  const legacySaved = await f.remote.saveConfig({ config: {
    quietMs: 30_000, autoAssign: false,
    verifierRoute: undefined, auditorRoute: undefined,
    rules: [{ id: 'dsh', name: 'DSH', keywords: ['dsh'], workers: [
      { name: 'dsh-worker', brief: 'DSH work', provider: 'test', model: 'base' },
    ] }],
  } })
  assert.deepEqual(legacySaved.config.rules[0].workers[0],
    { name: 'dsh-worker', brief: 'DSH work', provider: 'test', model: 'base' })
  assert.equal('executor' in legacySaved.config.rules[0].workers[0], false)
  assert.equal('verifierRoute' in legacySaved.config, false)
  assert.equal('auditorRoute' in legacySaved.config, false)
})

test('Remote options exposes real and mock CLI executors without dropping existing fields', async t => {
  const f = remoteFixture(t, { config: { autoAssign: false, rules: [] } })
  const options = await f.remote.options({})
  assert.deepEqual(options.executors.map(item => item.id), ['codex', 'agy', 'grok', 'opencode'])
  assert.deepEqual(options.executors.map(item => item.label), ['Codex CLI', 'agy CLI（Mock）', 'Grok CLI', 'OpenCode CLI'])
  for (const item of options.executors.filter(entry => entry.id === 'agy')) {
    assert.equal(item.available, true)
    assert.equal(item.mock, true)
  }
  assert.equal(options.executors[2].mock, false)
  assert.equal(typeof options.executors[2].available, 'boolean')
  assert.equal(options.executors[3].mock, false)
  assert.equal(typeof options.executors[3].available, 'boolean')
  assert.deepEqual(options.providers, [{ id: 'test', name: 'Test provider' }])
  assert.equal(options.providerError, '')
  assert.equal(options.taskTypes.length, 8)
  assert.equal(options.roles.length, 10)
  assert.equal(options.teamTemplates.length, 6)
  assert.deepEqual(options.blockedModels, [])
  assert.equal(options.maxWorkersPerRound, 8)
  assert.equal(typeof options.narrator, 'boolean')
  assert.ok(options.roles.every(role => role.alias && role.brief.zh && role.brief.en))

  // 每次返回新对象/数组：调用方修改不会污染下一次读取。
  const codexAvailable = options.executors[0].available
  assert.equal(typeof codexAvailable, 'boolean')
  assert.equal(options.executors[0].mock, false)
  if (!codexAvailable) assert.match(options.executors[0].reason, /Codex/)
  options.executors[0].label = 'mutated'
  options.executors[0].available = false
  options.executors.push({ id: 'evil' })
  const again = await f.remote.options({})
  assert.deepEqual(again.executors.map(item => item.id), ['codex', 'agy', 'grok', 'opencode'])
  assert.equal(again.executors[0].label, 'Codex CLI')
  assert.equal(again.executors[0].available, codexAvailable)
  await assert.rejects(f.remote.options({ extra: true }), /Unexpected endpoint argument/)
})

test('Remote options keeps executors when the provider catalog is unavailable', async t => {
  const offline = remoteFixture(t, { config: { autoAssign: false, rules: [] }, providerError: 'Provider directory offline' })
  const options = await offline.remote.options({})
  assert.deepEqual(options.providers, [])
  assert.equal(options.providerError, 'Provider directory offline')
  assert.deepEqual(options.executors.map(item => item.id), ['codex', 'agy', 'grok', 'opencode'])
  assert.ok(options.executors.filter(item => item.id === 'agy').every(item => item.available === true && item.mock === true))
  assert.equal(options.executors.find(item => item.id === 'grok').mock, false)
  assert.equal(options.executors.find(item => item.id === 'opencode').mock, false)
  assert.equal(options.taskTypes.length, 8)
  assert.equal(options.roles.length, 10)
  assert.equal(options.teamTemplates.length, 6)
})

test('CLI policy round-trips through remote editing without changing omitted defaults', async t => {
  const f = remoteFixture(t)
  for (const cliPermission of ['read-only', 'workspace-write', 'danger-full-access']) {
    const config = { cliPermission, cliTimeoutMs: 19000, allowUnsandboxedGrok: false, allowUnsandboxedOpencode: true }
    const saved = await f.remote.saveConfig({ config })
    for (const key of Object.keys(config)) assert.equal(saved.config[key], config[key])
  }
  assert.throws(() => normalizeConfig({ cliPermission: 'off' }), /cliPermission/)
  assert.throws(() => normalizeConfig({ allowUnsandboxedGrok: 'yes' }), /allowUnsandboxedGrok/)
  assert.throws(() => normalizeConfig({ allowUnsandboxedOpencode: 'yes' }), /allowUnsandboxedOpencode/)
  for (const cliTimeoutMs of [-1, 0, 1.5, '3', 86400001]) {
    assert.throws(() => normalizeConfig({ cliTimeoutMs }), /cliTimeoutMs/)
  }
})

test('real CLI preflight blocks missing binaries before any assignment, including Grok on Windows', t => {
  const f = remoteFixture(t)
  const rt = f.rt
  for (const name of ['WHALE_CODEX_BIN', 'WHALE_GROK_BIN', 'WHALE_OPENCODE_BIN']) {
    const before = process.env[name]
    t.after(() => { if (before === undefined) delete process.env[name]; else process.env[name] = before })
    process.env[name] = process.cwd()
  }
  assert.throws(() => rt.assertCliReady('codex'), /Codex CLI/)
  assert.throws(() => rt.assertCliReady('grok'), /Grok CLI/)
  assert.throws(() => rt.assertCliReady('opencode'), /OpenCode CLI/)
  process.env.WHALE_CODEX_BIN = process.execPath
  process.env.WHALE_GROK_BIN = process.execPath
  process.env.WHALE_OPENCODE_BIN = process.execPath
  rt.assertCliReady('codex')
  if (process.platform === 'win32') {
    assert.throws(() => rt.assertCliReady('grok'), /allowUnsandboxedGrok/)
    rt.getConfig = () => ({ allowUnsandboxedGrok: true })
    rt.assertCliReady('grok')
    rt.getConfig = () => ({ allowUnsandboxedGrok: true, cliPermission: 'read-only' })
    assert.throws(() => rt.assertCliReady('grok'), /read-only/)
  }
  // OpenCode: default configuration (workspace-write, no opt-in) refuses to run.
  rt.getConfig = () => ({})
  assert.throws(() => rt.assertCliReady('opencode'), /allowUnsandboxedOpencode/)
  rt.getConfig = () => ({ cliPermission: 'read-only' })
  rt.assertCliReady('opencode')
  rt.getConfig = () => ({ cliPermission: 'danger-full-access' })
  assert.throws(() => rt.assertCliReady('opencode'), /allowUnsandboxedOpencode/)
  rt.getConfig = () => ({ allowUnsandboxedOpencode: true })
  rt.assertCliReady('opencode')
  rt.getConfig = () => ({ allowUnsandboxedOpencode: true, cliPermission: 'danger-full-access' })
  rt.assertCliReady('opencode')
})

test('remote save, assignment, projection and role defaults preserve separate CLI overrides', async t => {
  const f = remoteFixture(t)
  const a = { executor: 'codex', cliModel: 'sol', cliReasoningEffort: 'low' }
  const b = { executor: 'codex', cliModel: 'luna', cliReasoningEffort: 'high' }
  const verifierRoute = { executor: 'grok', cliReasoningEffort: 'medium' }
  const auditorRoute = { executor: 'grok', cliModel: 'grok-one' }
  const config = { verifierRoute, auditorRoute, rules: [{ id: 'models', name: 'Models', keywords: ['models'],
    workers: [{ name: 'first', brief: 'First', ...a }, { name: 'second', brief: 'Second', route: b }] }] }
  await f.remote.saveConfig({ config })
  const saved = f.remote.config({}).config
  const assignment = resolveAutoAssignment(saved, 'models')
  assert.deepEqual(assignment.workers.map(w => w.route), [a, b])
  const j = journal()
  const board = j.append(plan(j.board, { workers: [...assignment.workers, { name: 'audit', role: 'auditor', brief: 'Audit' }] },
    undefined, 'inherited', saved))
  for (const [name, expected] of Object.entries({ first: a, second: b, verifier: verifierRoute, audit: auditorRoute })) {
    assert.deepEqual(byName(board, name).route, expected)
  }
  assert.match(boardText(board), /CLI: codex · luna · high/)
  await f.remote.saveConfig({ config: { ...saved, verifierRoute: { executor: 'grok', cliModel: '', cliReasoningEffort: '' } } })
  assert.deepEqual(f.remote.config({}).config.verifierRoute, { executor: 'grok' })
  await assert.rejects(f.remote.models({ executor: 'codex', provider: 'test' }), /either provider or executor/)
  await assert.rejects(f.remote.models({ executor: 'agy' }), /codex, grok or opencode/)
  const mock = { executor: 'codex', models: [{ id: 'sol', efforts: ['high'] }], efforts: ['high'] }
  f.rt.cliCatalog = async () => mock
  const listed = await f.remote.models({ executor: 'codex' })
  assert.deepEqual(listed, mock)
  listed.models.length = 0
  assert.equal(mock.models.length, 1)
})
