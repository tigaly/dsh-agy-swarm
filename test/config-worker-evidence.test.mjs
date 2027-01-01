import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { Config } from '../index.js'
import { openBoard, plan, projection } from '../src/board.js'
import {
  WORKER_PRESET_LIMITS, normalizeConfig, resolveAutoAssignment,
} from '../src/config.js'
import { SwarmRemote } from '../src/remote.js'
import { SwarmRuntime, bareNotice, proposalText } from '../src/runtime.js'

const ROUTE_FIELDS = ['narratorRoute', 'verifierRoute', 'auditorRoute']

const fullRoute = { provider: 'test', model: 'fast', reasoningEffort: 'medium' }
const otherRoute = { provider: 'test', model: 'base' }

function baseRule(workers = [{ name: 'alpha', brief: 'Build the API layer' }]) {
  return {
    id: 'api-rule', name: 'API', enabled: true, match: 'any', keywords: ['api'], workers,
  }
}

function remoteFixture(t, options = {}) {
  const session = { header: { id: 'root' } }
  const root = {
    id: 'root',
    session,
    status: 'idle',
    model: { current: () => ({ provider: 'test', model: 'base' }) },
    steer() {},
    followup() {},
    cancel() {},
  }
  let seq = 0
  let state = projection.init(session.header, 0)
  state = projection.apply(state, {
    seq: seq++, type: 'subagent/model-selection-policy',
    data: { allowedModels: [{ provider: 'test', model: 'base' }, { provider: 'test', model: 'fast' }] },
  })
  const initialStored = options.stored ?? {
    ...normalizeConfig(options.config ?? { quietMs: 60_000, autoAssign: true, rules: [baseRule()] }),
    legacy: 'preserve-me',
    customBlock: { owner: 'team-x', nested: [1, 2] },
  }
  let storedOnDisk = structuredClone(initialStored)
  let currentConfig = normalizeConfig(options.config ?? initialStored)
  const edits = []
  const editor = {
    async edit(entry, update) {
      const before = structuredClone(storedOnDisk)
      const written = update(storedOnDisk)
      storedOnDisk = structuredClone(written)
      edits.push({ entry, before, written: structuredClone(written) })
      return written
    },
  }
  const ctx = {
    fiber: { entry: 'plugin-entry' },
    get: key => key === 'configEditor' ? editor : undefined,
    agents: { list: () => [root], get: id => id === 'root' ? root : undefined },
    sessions: { flush: async () => true },
    logger: { warn: () => {} },
    llm: {
      listProviders: () => [{ id: 'test', name: 'Test provider' }],
      listModels: async provider => provider === 'test'
        ? [{ provider: 'test', id: 'base', name: 'Base' }, { provider: 'test', id: 'fast', name: 'Fast' }] : [],
      resolveModelInfo: async (provider, model) => ({ provider, model }),
      resolveCallConfig: async route => route,
    },
    subagents: {
      rootOf: () => root,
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
  const rt = new SwarmRuntime(ctx, { stateOf: () => state }, currentConfig.quietMs, write, () => currentConfig)
  const remote = new SwarmRemote(ctx, rt, () => currentConfig, next => { currentConfig = next; rt.quietMs = next.quietMs })
  t.after(() => rt.dispose())
  return {
    remote, rt, edits,
    stored: () => structuredClone(storedOnDisk),
    getConfig: () => currentConfig,
  }
}

function formConfig(f, overrides = {}) {
  const stored = f.stored()
  return {
    quietMs: stored.quietMs ?? 60_000,
    autoAssign: stored.autoAssign ?? true,
    rules: stored.rules ?? [baseRule()],
    ...overrides,
  }
}

function persistToTempAndReload(t, persisted) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-config-reload-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'settings.json')
  fs.writeFileSync(file, JSON.stringify(persisted, null, 2), 'utf8')
  // Simulate a full plugin restart that loads persisted settings from disk.
  const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'))
  return { onDisk, viaNormalize: normalizeConfig(onDisk), viaSchema: Config(onDisk) }
}

// ---------------------------------------------------------------------------
// BUG-2: clearing narratorRoute / verifierRoute / auditorRoute must survive persistence & reload
// ---------------------------------------------------------------------------

test('BUG-2 saveConfig: clearing each role route individually persists deletion and survives disk reload', async t => {
  for (const field of ROUTE_FIELDS) {
    const stored = {
      quietMs: 60_000,
      autoAssign: true,
      rules: [baseRule()],
      narratorRoute: { ...fullRoute },
      verifierRoute: { ...fullRoute },
      auditorRoute: { ...fullRoute },
      legacy: 'preserve-me',
      customBlock: { owner: 'team-x', nested: [1, 2] },
    }
    const f = remoteFixture(t, { stored })
    const result = await f.remote.saveConfig({ config: formConfig(f, { [field]: null }) })

    const persisted = f.stored()
    assert.equal(Object.hasOwn(persisted, field), false, `persisted object must not contain cleared ${field}`)
    assert.equal(Object.hasOwn(result.config, field), false, `returned config must omit cleared ${field}`)
    assert.equal(Object.hasOwn(f.getConfig(), field), false, `live config must omit cleared ${field}`)
    for (const other of ROUTE_FIELDS.filter(name => name !== field)) {
      assert.deepEqual(persisted[other], { ...fullRoute }, `unrelated route ${other} stays intact`)
      assert.deepEqual(result.config[other], { ...fullRoute })
    }
    assert.equal(persisted.legacy, 'preserve-me', 'custom stored fields are preserved')
    assert.deepEqual(persisted.customBlock, { owner: 'team-x', nested: [1, 2] })
    assert.equal(f.edits.length, 1)
    assert.equal(f.edits[0].entry, 'plugin-entry')

    const { onDisk, viaNormalize, viaSchema } = persistToTempAndReload(t, persisted)
    assert.equal(Object.hasOwn(onDisk, field), false)
    assert.equal(Object.hasOwn(viaNormalize, field), false, `normalizeConfig after reload must not revive ${field}`)
    assert.equal(Object.hasOwn(viaSchema, field), false, `schema Config after reload must not revive ${field}`)
    for (const other of ROUTE_FIELDS.filter(name => name !== field)) {
      assert.deepEqual(viaSchema[other], { ...fullRoute })
    }
  }
})

test('BUG-2 saveConfig: clearing all three role routes at once leaves none of them on disk after reload', async t => {
  const stored = {
    quietMs: 90_000,
    autoAssign: false,
    rules: [baseRule()],
    narratorRoute: { ...fullRoute },
    verifierRoute: { ...otherRoute },
    auditorRoute: { ...fullRoute },
    maxWorkersPerRound: 6,
    blockedModels: ['test/blocked-other'],
    legacy: 'keep-across-clear',
  }
  const f = remoteFixture(t, { stored })
  const result = await f.remote.saveConfig({
    config: formConfig(f, { quietMs: 90_000, autoAssign: false, narratorRoute: '', verifierRoute: { provider: '', model: '' }, auditorRoute: null }),
  })

  const persisted = f.stored()
  for (const field of ROUTE_FIELDS) {
    assert.equal(Object.hasOwn(persisted, field), false, `${field} deleted from persisted object`)
    assert.equal(Object.hasOwn(result.config, field), false)
  }
  assert.equal(persisted.legacy, 'keep-across-clear')
  assert.deepEqual(persisted.blockedModels, ['test/blocked-other'])
  assert.equal(persisted.maxWorkersPerRound, 6)

  const { onDisk, viaNormalize, viaSchema } = persistToTempAndReload(t, persisted)
  for (const field of ROUTE_FIELDS) {
    assert.equal(Object.hasOwn(onDisk, field), false)
    assert.equal(Object.hasOwn(viaNormalize, field), false)
    assert.equal(Object.hasOwn(viaSchema, field), false)
  }
  assert.equal(viaSchema.quietMs, 90_000)
  assert.equal(viaSchema.autoAssign, false)
})

test('BUG-2 saveConfig: empty-string clear via schema Config also round-trips without reviving stored routes', async t => {
  const f = remoteFixture(t, {
    stored: {
      quietMs: 60_000, autoAssign: true, rules: [baseRule()],
      verifierRoute: { ...fullRoute }, legacy: 'still-here',
    },
  })
  const cleared = Config({
    quietMs: 60_000, autoAssign: true, rules: [baseRule()], verifierRoute: '',
  })
  assert.equal(Object.hasOwn(cleared, 'verifierRoute'), false)
  // Settings page submits explicit clear (`verifierRoute: ''`) alongside the form fields;
  // legacy partial payloads that omit the key are covered separately below.
  await f.remote.saveConfig({ config: { ...cleared, verifierRoute: '' } })

  const persisted = f.stored()
  assert.equal(Object.hasOwn(persisted, 'verifierRoute'), false)
  assert.equal(persisted.legacy, 'still-here')
  const { onDisk } = persistToTempAndReload(t, persisted)
  assert.equal(Object.hasOwn(onDisk, 'verifierRoute'), false)
})

test('BUG-2 saveConfig: legacy partial payload omitting routes preserves stored routes (no accidental wipe)', async t => {
  const f = remoteFixture(t, {
    stored: {
      quietMs: 60_000, autoAssign: true, rules: [baseRule()],
      narratorRoute: { ...fullRoute }, verifierRoute: { ...otherRoute },
      auditorRoute: { ...fullRoute }, legacy: 'custom-value',
    },
  })
  await f.remote.saveConfig({ config: { quietMs: 120_000 } })

  const persisted = f.stored()
  assert.equal(persisted.quietMs, 120_000)
  assert.deepEqual(persisted.narratorRoute, { ...fullRoute })
  assert.deepEqual(persisted.verifierRoute, { ...otherRoute })
  assert.deepEqual(persisted.auditorRoute, { ...fullRoute })
  assert.equal(persisted.legacy, 'custom-value')
})

test('BUG-2 saveConfig: replacing one route updates its value without dropping the other routes or reviving it later', async t => {
  const f = remoteFixture(t, {
    stored: {
      quietMs: 60_000, autoAssign: true, rules: [baseRule()],
      narratorRoute: { ...fullRoute }, verifierRoute: { ...fullRoute }, auditorRoute: { ...fullRoute },
    },
  })
  await f.remote.saveConfig({
    config: formConfig(f, { verifierRoute: { provider: 'test', model: 'base' }, narratorRoute: '' }),
  })
  const persisted = f.stored()
  assert.equal(Object.hasOwn(persisted, 'narratorRoute'), false)
  assert.deepEqual(persisted.verifierRoute, { provider: 'test', model: 'base' })
  assert.deepEqual(persisted.auditorRoute, { ...fullRoute })
})

test('BUG-2 saveConfig with baseline: deletion diff is persisted and reload keeps the deleted route absent', async t => {
  const base = {
    quietMs: 60_000, autoAssign: true, rules: [baseRule()],
    verifierRoute: { ...fullRoute }, auditorRoute: { ...fullRoute }, legacy: 'base-legacy',
  }
  const f = remoteFixture(t, { stored: structuredClone(base) })
  await f.remote.saveConfig({
    baseline: base,
    config: formConfig(f, { verifierRoute: '', quietMs: 60_000, autoAssign: true }),
  })

  const persisted = f.stored()
  assert.equal(Object.hasOwn(persisted, 'verifierRoute'), false)
  assert.deepEqual(persisted.auditorRoute, { ...fullRoute })
  assert.equal(persisted.legacy, 'base-legacy')
  const { viaSchema, viaNormalize } = persistToTempAndReload(t, persisted)
  assert.equal(Object.hasOwn(viaSchema, 'verifierRoute'), false)
  assert.equal(Object.hasOwn(viaNormalize, 'verifierRoute'), false)
})

test('BUG-2 saveConfig with baseline: concurrent external edit to the same route conflicts without writing', async t => {
  const base = {
    quietMs: 60_000, autoAssign: true, rules: [baseRule()],
    auditorRoute: { provider: 'test', model: 'base' },
  }
  const stored = {
    ...base,
    auditorRoute: { provider: 'test', model: 'fast' }, // changed externally since baseline
    customField: 42,
  }
  const f = remoteFixture(t, { stored })
  const snapshotBefore = f.stored()
  await assert.rejects(f.remote.saveConfig({
    baseline: base,
    config: formConfig(f, { auditorRoute: '' }),
  }), /changed in another editor/)

  assert.deepEqual(f.stored(), snapshotBefore, 'failed edit must not write to persistent storage')
  assert.equal(f.stored().customField, 42)
  assert.equal(f.edits.length, 0, 'failed updater rolls back before editor records a write')
})

test('BUG-2 saveConfig: invalid route payload rejects and leaves both stored config and live config untouched', async t => {
  const f = remoteFixture(t, {
    stored: {
      quietMs: 60_000, autoAssign: true, rules: [baseRule()],
      narratorRoute: { ...fullRoute }, legacy: 'untouched',
    },
  })
  const beforeStored = f.stored()
  const beforeLive = f.getConfig()
  await assert.rejects(f.remote.saveConfig({
    config: formConfig(f, { narratorRoute: { provider: 'test', model: '' } }),
  }), /provider and model/)
  await assert.rejects(f.remote.saveConfig({
    config: formConfig(f, { narratorRoute: 'not-an-object-route' }),
  }), /must be/)

  assert.deepEqual(f.stored(), beforeStored)
  assert.deepEqual(f.getConfig(), beforeLive)
  assert.deepEqual(f.getConfig().narratorRoute, { ...fullRoute })
})

test('BUG-2 saveConfig: missing configEditor or entry refuses cleanly instead of silently dropping updates', async t => {
  const f = remoteFixture(t)
  f.rt.ctx.get = () => undefined
  await assert.rejects(f.remote.saveConfig({ config: formConfig(f, { auditorRoute: '' }) }), /cannot be saved/i)
  f.rt.ctx.get = key => key === 'configEditor' ? { edit: async () => ({}) } : undefined
  f.rt.ctx.fiber = { entry: null }
  await assert.rejects(f.remote.saveConfig({ config: formConfig(f, { auditorRoute: '' }) }), /cannot be saved/i)
})

test('BUG-2 saveConfig: stored rules lacking persisted id still inherit live rule id while clearing a route', async t => {
  const ruleWithoutId = { name: 'API', enabled: true, match: 'any', keywords: ['api'], workers: [{ name: 'alpha', brief: 'Build the API layer' }] }
  const f = remoteFixture(t, {
    stored: {
      quietMs: 60_000, autoAssign: true, rules: [ruleWithoutId],
      auditorRoute: { ...fullRoute }, legacy: 'x',
    },
    config: { quietMs: 60_000, autoAssign: true, rules: [baseRule()] },
  })
  await f.remote.saveConfig({ config: { quietMs: 60_000, autoAssign: true, auditorRoute: '' } })
  const persisted = f.stored()
  assert.equal(Object.hasOwn(persisted, 'auditorRoute'), false)
  assert.equal(persisted.rules[0].id, 'api-rule', 'rule id backfill from cached config still works')
  assert.equal(persisted.legacy, 'x')
})

// ---------------------------------------------------------------------------
// F4: rule preset owns / acceptance schema, normalization, resolution, proposal wiring
// ---------------------------------------------------------------------------

test('F4 limits: WORKER_PRESET_LIMITS is frozen and matches index.js schema bounds', () => {
  assert.deepEqual({ ...WORKER_PRESET_LIMITS }, {
    owns: 32, ownsPath: 512, acceptance: 16, command: 2000, expect: 2000,
  })
  assert.equal(Object.isFrozen(WORKER_PRESET_LIMITS), true)
})

test('F4 Config schema: workerConfig accepts owns and acceptance and normalizeConfig preserves them', () => {
  const parsed = Config({
    rules: [{
      id: 'api', name: 'API', keywords: ['api'],
      workers: [{
        name: 'api-1', brief: 'Build API',
        owns: ['src/api.js', 'src/routes/'],
        acceptance: [
          { command: 'node --test test/api.test.js', expect: '0 failed' },
          { command: 'npm run lint', expect: 'exit code 0' },
        ],
      }],
    }],
  })
  const worker = parsed.rules[0].workers[0]
  assert.deepEqual(worker.owns, ['src/api.js', 'src/routes/'])
  assert.deepEqual(worker.acceptance, [
    { command: 'node --test test/api.test.js', expect: '0 failed' },
    { command: 'npm run lint', expect: 'exit code 0' },
  ])
})

test('F4 Config schema: owns-only and acceptance-only presets are each accepted independently', () => {
  const ownsOnly = Config({
    rules: [{ id: 'r1', name: 'R1', keywords: ['a'], workers: [{ name: 'w1', brief: 'b', owns: ['src/a.ts'] }] }],
  })
  assert.deepEqual(ownsOnly.rules[0].workers[0].owns, ['src/a.ts'])
  assert.equal(Object.hasOwn(ownsOnly.rules[0].workers[0], 'acceptance'), false)

  const acceptOnly = Config({
    rules: [{ id: 'r2', name: 'R2', keywords: ['b'], workers: [{
      name: 'w2', brief: 'b2', acceptance: [{ command: 'npm test', expect: 'pass' }],
    }] }],
  })
  assert.deepEqual(acceptOnly.rules[0].workers[0].acceptance, [{ command: 'npm test', expect: 'pass' }])
  assert.equal(Object.hasOwn(acceptOnly.rules[0].workers[0], 'owns'), false)
})

test('F4 Config schema: enforces array bounds, string lengths, and command/expect item shape', () => {
  const wrap = worker => ({ rules: [{ id: 'r', name: 'R', keywords: ['k'], workers: [{ name: 'w', brief: 'ok', ...worker }] }] })
  assert.throws(() => Config(wrap({ owns: Array.from({ length: WORKER_PRESET_LIMITS.owns + 1 }, (_, i) => `src/f${i}.js`) })), /owns/)
  assert.throws(() => Config(wrap({ owns: ['x'.repeat(WORKER_PRESET_LIMITS.ownsPath + 1)] })), /owns/)
  assert.throws(() => Config(wrap({ acceptance: Array.from({ length: WORKER_PRESET_LIMITS.acceptance + 1 }, (_, i) => ({ command: `c${i}`, expect: 'ok' })) })), /acceptance/)
  assert.throws(() => Config(wrap({ acceptance: [{ command: 'c'.repeat(WORKER_PRESET_LIMITS.command + 1), expect: 'ok' }] })), /command/)
  assert.throws(() => Config(wrap({ acceptance: [{ command: 'ok', expect: 'e'.repeat(WORKER_PRESET_LIMITS.expect + 1) }] })), /expect/)
  assert.throws(() => Config(wrap({ acceptance: [{ command: 'npm test' }] })), /expect/)
  assert.throws(() => Config(wrap({ acceptance: [{ expect: 'pass' }] })), /command/)
  assert.throws(() => Config(wrap({ acceptance: ['npm test'] })), /object/)
  assert.throws(() => Config(wrap({ owns: 'src/a.js' })), /array/)
})

test('F4 normalizeWorker: trims and dedupes owns, trims command/expect, omits empty/null presets', () => {
  const config = normalizeConfig({
    rules: [baseRule([
      { name: 'alpha', brief: 'A', owns: [' src/a.js ', 'src/a.js', 'src/b.js'], acceptance: [{ command: ' npm test ', expect: ' all pass ' }] },
      { name: 'beta', brief: 'B', owns: [], acceptance: [] },
      { name: 'gamma', brief: 'G', owns: null, acceptance: null },
    ])],
  })
  const [alpha, beta, gamma] = config.rules[0].workers
  assert.deepEqual(alpha.owns, ['src/a.js', 'src/b.js'])
  assert.deepEqual(alpha.acceptance, [{ command: 'npm test', expect: 'all pass' }])
  assert.equal(Object.hasOwn(beta, 'owns'), false, 'empty owns array is omitted from normalized worker')
  assert.equal(Object.hasOwn(beta, 'acceptance'), false, 'empty acceptance array is omitted from normalized worker')
  assert.equal(Object.hasOwn(gamma, 'owns'), false)
  assert.equal(Object.hasOwn(gamma, 'acceptance'), false)
})

test('F4 normalizeConfig validation: rejects non-array owns, blank/oversized entries, and non-object acceptance items', () => {
  const wrap = worker => ({ rules: [baseRule([{ name: 'w1', brief: 'brief', ...worker }])] })
  assert.throws(() => normalizeConfig(wrap({ owns: 'src/a.js' })), /owns must be an array/)
  assert.throws(() => normalizeConfig(wrap({ owns: ['  '] })), /owns\[0\] requires text/)
  assert.throws(() => normalizeConfig(wrap({ owns: [123] })), /owns\[0\] must be a string/)
  assert.throws(() => normalizeConfig(wrap({ owns: Array.from({ length: WORKER_PRESET_LIMITS.owns + 1 }, (_, i) => `p${i}`) })), /exceeds 32 entries/)
  assert.throws(() => normalizeConfig(wrap({ owns: ['x'.repeat(WORKER_PRESET_LIMITS.ownsPath + 1)] })), /exceeds 512 characters/)
  assert.throws(() => normalizeConfig(wrap({ acceptance: 'npm test' })), /acceptance must be an array/)
  assert.throws(() => normalizeConfig(wrap({ acceptance: ['npm test'] })), /must be an object/)
  assert.throws(() => normalizeConfig(wrap({ acceptance: [{ command: 'npm test', expect: '  ' }] })), /expect requires text/)
  assert.throws(() => normalizeConfig(wrap({ acceptance: [{ command: '', expect: 'pass' }] })), /command requires text/)
  assert.throws(() => normalizeConfig(wrap({
    acceptance: Array.from({ length: WORKER_PRESET_LIMITS.acceptance + 1 }, (_, i) => ({ command: `c${i}`, expect: 'ok' })),
  })), /exceeds 16 entries/)
})

test('F4 rules round-trip through saveConfig persistence: rule owns/acceptance survive disk reload', async t => {
  const f = remoteFixture(t)
  const rules = [baseRule([{
    name: 'alpha', brief: 'Build API',
    owns: ['src/server.js'],
    acceptance: [{ command: 'node --check src/server.js', expect: 'exit 0' }],
  }])]
  await f.remote.saveConfig({ config: formConfig(f, { rules }) })
  const persisted = f.stored()
  const { viaSchema } = persistToTempAndReload(t, persisted)
  assert.deepEqual(viaSchema.rules[0].workers[0].owns, ['src/server.js'])
  assert.deepEqual(viaSchema.rules[0].workers[0].acceptance, [{ command: 'node --check src/server.js', expect: 'exit 0' }])
})

test('F4 resolveAutoAssignment: matched rule workers carry owns/acceptance as independent deep copies', () => {
  const input = {
    autoAssign: true,
    rules: [baseRule([
      { name: 'alpha', brief: 'Build API', provider: 'test', model: 'fast', owns: ['src/api/'], acceptance: [{ command: 'npm test', expect: 'pass' }] },
      { name: 'beta', brief: 'Plain brief', provider: 'test', model: 'base' },
    ])],
  }
  const assignment = resolveAutoAssignment(input, 'Please refactor the API endpoints')
  assert.equal(assignment.mode, 'auto')
  assert.equal(assignment.workers.length, 2)
  assert.deepEqual(assignment.workers[0].owns, ['src/api/'])
  assert.deepEqual(assignment.workers[0].acceptance, [{ command: 'npm test', expect: 'pass' }])
  assert.equal(Object.hasOwn(assignment.workers[1], 'owns'), false)
  assert.equal(Object.hasOwn(assignment.workers[1], 'acceptance'), false)

  assignment.workers[0].owns.push('src/mutated.js')
  assignment.workers[0].acceptance[0].expect = 'mutated'
  assert.deepEqual(assignment.config.rules[0].workers[0].owns, ['src/api/'], 'mutating assignment copy cannot mutate config')
  assert.equal(assignment.config.rules[0].workers[0].acceptance[0].expect, 'pass')

  const missed = resolveAutoAssignment(input, 'unrelated cooking recipe')
  assert.equal(missed.mode, 'followup')
  assert.deepEqual(missed.workers, [])
})

test('F4 end-to-end rule -> proposal -> plan: preset owns/acceptance land on real board members', () => {
  const input = {
    autoAssign: true,
    rules: [baseRule([
      { name: 'alpha', brief: 'Build API', provider: 'test', model: 'fast', owns: ['src/api/', 'src/types.ts'], acceptance: [{ command: 'node --test test/api.test.mjs', expect: 'pass 4' }] },
    ])],
  }
  const assignment = resolveAutoAssignment(input, 'Implement API endpoint')
  const text = proposalText(assignment, { provider: 'test', model: 'base' })
  assert.match(text, /- owns: src\/api\/, src\/types\.ts/)
  assert.match(text, /- acceptance: node --test test\/api\.test\.mjs -> pass 4/)

  const root = {
    id: 'root',
    session: { header: { id: 'root' } },
    model: { current: () => ({ provider: 'test', model: 'base' }) },
  }
  const board = openBoard(root, 'Implement API endpoint')
  const delta = plan(board, { workers: assignment.workers.map(worker => ({ ...worker })) })
  const added = delta.add.find(member => member.name === 'alpha')
  assert.deepEqual(added.owns, ['src/api/', 'src/types.ts'])
  assert.deepEqual(added.acceptance, [{ command: 'node --test test/api.test.mjs', expect: 'pass 4' }])
})

test('F4 proposalText: shows owns/acceptance only for workers that have them, never as blank lines for bare ones', () => {
  const assignment = {
    rules: [{ name: 'Mixed rule' }],
    workers: [
      { name: 'preset', brief: 'Preset brief', route: { provider: 'test', model: 'fast' }, owns: ['src/x.js'], acceptance: [{ command: 'npm run check', expect: 'clean' }] },
      { name: 'bare', brief: 'Bare brief' },
    ],
  }
  const text = proposalText(assignment, { provider: 'test', model: 'base' })
  const blocks = text.split(/\n(?=\d+\. @)/)
  const presetBlock = blocks.find(block => block.startsWith('1. @preset'))
  const bareBlock = blocks.find(block => block.startsWith('2. @bare'))
  assert.ok(presetBlock && presetBlock.includes('src/x.js') && presetBlock.includes('npm run check -> clean'))
  assert.match(presetBlock, /- owns: src\/x\.js/)
  assert.match(presetBlock, /- acceptance: npm run check -> clean/)
  assert.ok(bareBlock, 'second worker block present')
  assert.doesNotMatch(bareBlock.split('\nThis candidate roster')[0], /- owns:|- acceptance:/, 'bare worker block has no preset lines')
  assert.match(text, /Candidate roster \(2\)/)
})

test('F4 proposalText + bareNotice: bare-only roster gets accurate bare notice and non-stale header', () => {
  const workers = [{ name: 'onlybare', brief: 'Template brief' }]
  const assignment = { rules: [{ name: 'Bare rule' }], workers }
  const notice = bareNotice(workers)
  assert.match(notice, /@onlybare/)
  assert.match(notice, /no acceptance checks and no file ownership/)

  const text = proposalText(assignment, undefined)
  assert.ok(text.includes(notice.trim()), 'proposalText includes bareNotice guidance for bare candidates')
  assert.match(text, /briefs come from the matched rule without owns\/acceptance presets/)
  assert.doesNotMatch(text, /- owns:/)
  assert.doesNotMatch(text, /- acceptance:/)
})

test('F4 proposalText + bareNotice: fully preset roster omits bare notice entirely and header cites presets', () => {
  const workers = [{
    name: 'covered', brief: 'Covered brief', owns: ['src/a.js'], acceptance: [{ command: 'npm test', expect: 'pass' }],
  }]
  assert.equal(bareNotice(workers), '', 'fully preset worker is not bare')
  const assignment = { rules: [{ name: 'Preset rule' }], workers }
  const text = proposalText(assignment, { provider: 'test', model: 'base' })
  assert.doesNotMatch(text, /carry no acceptance checks/)
  assert.doesNotMatch(text, /nothing in them is machine-checkable/)
  assert.match(text, /preset owns\/acceptance come from the matched rule/)
  assert.match(text, /- owns: src\/a\.js/)
  assert.match(text, /- acceptance: npm test -> pass/)
})

test('F4 bareNotice: owns-only or acceptance-only workers are not flagged as bare, but are listed in partial rosters', () => {
  const workers = [
    { name: 'hasowns', brief: 'Owns only', owns: ['src/only.js'] },
    { name: 'hasacc', brief: 'Acceptance only', acceptance: [{ command: 'npm test', expect: 'pass' }] },
  ]
  assert.equal(bareNotice(workers), '')
  const mixed = [...workers, { name: 'reallybare', brief: 'No preset' }]
  const notice = bareNotice(mixed)
  assert.match(notice, /@reallybare/)
  assert.doesNotMatch(notice, /@hasowns/)
  assert.doesNotMatch(notice, /@hasacc/)
  assert.equal(bareNotice([]), '')
})
