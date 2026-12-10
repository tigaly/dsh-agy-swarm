import assert from 'node:assert/strict'
import test from 'node:test'
import { projection } from '../src/board.js'
import { normalizeConfig } from '../src/config.js'
import { SwarmRemote } from '../src/remote.js'
import { SwarmRuntime } from '../src/runtime.js'
import { createSwarmService } from '../src/service.js'

const autoConfig = () => ({ quietMs: 60_000, autoAssign: true, rules: [
  { id: 'api', name: 'API', enabled: true, match: 'any', keywords: ['api'], workers: [
    { name: 'alpha', brief: 'Fix the API', provider: 'test', model: 'fast' },
  ] },
] })

function fixture(t, options = {}) {
  const session = { header: { id: 'root' } }
  const root = { id: 'root', session, status: 'idle', model: { current: () => ({ provider: 'test', model: 'base' }) },
    steer() {}, followup() {}, cancel: reason => cancels.push(reason) }
  const child = { id: 'child', session: { header: { id: 'child', origin: 'subagent', parentSession: 'root' } } }
  const cancels = [], prompts = [], edits = [], starts = []
  let seq = 0
  let state = projection.init(session.header, 0)
  state = projection.apply(state, { seq: seq++, type: 'subagent/model-selection-policy', data: {
    allowedModels: [{ provider: 'test', model: 'base' }, { provider: 'test', model: 'fast' }],
  } })
  const editor = options.editor === false ? undefined : {
    async edit(entry, update) {
      const current = { quietMs: 30_000, legacy: 'preserve-me' }
      const next = update(current)
      edits.push({ entry, current, next })
      return next
    },
  }
  const ctx = {
    fiber: { entry: options.entry === undefined ? 'plugin-entry' : options.entry },
    get: key => key === 'configEditor' ? editor : undefined,
    agents: { list: () => [root], get: id => id === 'root' ? root : id === 'child' ? child : undefined },
    sessions: { flush: async () => true }, logger: { warn: () => {} },
    llm: { listProviders: () => { if (options.providerError) throw new Error(options.providerError); return [{ id: 'test', name: 'Test provider' }] },
      listModels: async provider => provider === 'test' ? [{ provider, id: 'base', name: 'Base' }, { provider, id: 'fast', name: 'Fast' }] : [],
      resolveModelInfo: async (provider, model) => ({ provider, model, reasoning: { defaultEffort: 'medium', efforts: [{ id: 'medium', name: 'Medium' }, { id: 'max', name: 'Max' }] } }),
      resolveCallConfig: async route => route },
    subagents: { rootOf: () => root, getProvider: () => ({}), resolveMaxDepth: () => 1,
      async startActivation(spec) { starts.push(spec); return { childId: spec.childId,
        result: Promise.resolve({ stopReason: 'completed' }), dispose: async () => {} } },
      async sendMessage() { return 'accepted' },
      async prompt(request) { prompts.push(request); return { ok: true } },
      interrupt() {},
    },
  }
  const write = (_, type, data) => {
    state = projection.apply(state, { seq: seq++, type, ignorable: true, data: structuredClone(data) })
  }
  let currentConfig = normalizeConfig(options.config)
  const rt = new SwarmRuntime(ctx, { stateOf: () => state }, currentConfig.quietMs, write)
  const remote = new SwarmRemote(ctx, rt, () => currentConfig, next => { currentConfig = next; rt.quietMs = next.quietMs })
  t.after(() => rt.dispose())
  return { remote, rt, root, edits, prompts, starts, cancels, getConfig: () => currentConfig }
}

test('Service wrapper binds the frozen typertRemote in its constructor and delegates every endpoint', async () => {
  const calls = []
  class BaseService { constructor(ctx, key) { this.ctx = ctx; this.key = key } }
  const remote = Object.fromEntries(['config', 'saveConfig', 'options', 'models', 'modelInfo', 'start', 'post', 'tell', 'revise', 'removeMember', 'stop'].map(method =>
    [method, async args => { calls.push([method, args]); return { method } }]))
  const ServiceClass = createSwarmService(BaseService, remote)
  const service = new ServiceClass({ plugin: true })
  assert.equal(service.key, 'dsh-agy-swarm')
  assert.deepEqual(service.typertRemote, { service, serviceKey: 'dsh-agy-swarm', namespace: 'dsh-agy-swarm' })
  assert.equal(Object.isFrozen(service.typertRemote), true)
  for (const method of Object.keys(remote)) assert.deepEqual(await service[method]({ value: method }), { method })
  assert.deepEqual(calls.map(call => call[0]), Object.keys(remote))
})

test('options, models and modelInfo expose real catalogs with validated arguments and isolated snapshots', async t => {
  const f = fixture(t, { config: autoConfig() })
  const options = await f.remote.options({})
  assert.deepEqual(options.providers, [{ id: 'test', name: 'Test provider' }])
  assert.equal(options.taskTypes.length, 8)
  assert.equal(options.roles.length, 10)
  assert.equal(options.teamTemplates.length, 6)
  assert.ok(options.roles.every(role => role.alias && role.brief.zh && role.brief.en))
  options.providers[0].name = 'mutated'
  options.roles[0].alias = 'mutated'
  assert.equal((await f.remote.options({})).providers[0].name, 'Test provider')
  assert.equal((await f.remote.options({})).roles[0].alias, 'developer')
  const models = await f.remote.models({ provider: 'test' })
  assert.deepEqual(models.models.map(model => model.id), ['base', 'fast'])
  assert.deepEqual(await f.remote.models({ provider: 'missing' }), { provider: 'missing', models: [] })
  const info = await f.remote.modelInfo({ provider: 'test', model: 'fast' })
  assert.equal(info.defaultEffort, 'medium')
  assert.deepEqual(info.efforts.map(effort => effort.id), ['medium', 'max'])
  await assert.rejects(f.remote.options({ extra: true }), /Unexpected endpoint argument/)
  await assert.rejects(f.remote.models({}), /provider requires text/)
  await assert.rejects(f.remote.models({ provider: [] }), /provider requires text/)
  await assert.rejects(f.remote.modelInfo({ provider: 'test' }), /model requires text/)
  await assert.rejects(f.remote.modelInfo({ provider: 'test', model: 'fast', extra: true }), /Unexpected endpoint argument/)
})

test('Provider catalog failure degrades options without hiding static choices or saved configuration', async t => {
  const f = fixture(t, { config: autoConfig(), providerError: 'Provider directory offline' })
  const options = await f.remote.options({})
  assert.deepEqual(options.providers, [])
  assert.equal(options.providerError, 'Provider directory offline')
  assert.equal(options.taskTypes.length, 8)
  assert.equal(options.roles.length, 10)
  assert.equal(options.teamTemplates.length, 6)
  const before = f.remote.config({})
  assert.deepEqual(before.config, normalizeConfig(autoConfig()))
  // A route unrelated to the unavailable directory remains saveable and unchanged.
  const saved = await f.remote.saveConfig({ config: { ...before.config, quietMs: 45_000 } })
  assert.equal(saved.config.rules[0].workers[0].provider, 'test')
  assert.equal(saved.config.rules[0].workers[0].model, 'fast')
  assert.equal(saved.config.quietMs, 45_000)
})

test('saveConfig uses the plugin entry, preserves existing editor fields and affects the next start', async t => {
  const f = fixture(t, { config: { autoAssign: false, rules: [] } })
  const initial = f.remote.config({})
  initial.config.rules.push({ name: 'mutating a snapshot must not persist' })
  assert.equal(f.getConfig().rules.length, 0)
  const saved = await f.remote.saveConfig({ config: autoConfig() })
  assert.equal(saved.config.quietMs, 60_000)
  assert.equal(f.rt.quietMs, 60_000)
  assert.equal(f.edits.length, 1)
  assert.equal(f.edits[0].entry, 'plugin-entry')
  assert.equal(f.edits[0].next.legacy, 'preserve-me')
  assert.deepEqual(f.getConfig(), saved.config)
  const started = await f.remote.start({ sessionId: 'root', objective: 'Fix API now' })
  assert.equal(started.mode, 'auto')
  assert.equal(started.board.members.some(member => member.name === 'alpha'), true)
  assert.throws(() => f.remote.config({ extra: true }), /Unexpected endpoint argument/)
  await assert.rejects(f.remote.saveConfig({}), /config is required/)
  await assert.rejects(f.remote.saveConfig({ config: { quietMs: -1 } }), /quietMs/)
  assert.equal(f.edits.length, 1)
})

test('Remote endpoints reject non-root sessions, malformed arguments and operations without an active board', async t => {
  const f = fixture(t, { config: { autoAssign: false, rules: [] } })
  await assert.rejects(f.remote.start({ sessionId: 'child', objective: 'task' }), /real root coordinator/)
  await assert.rejects(f.remote.start({ sessionId: 'missing', objective: 'task' }), /live root coordinator/)
  await assert.rejects(f.remote.start({ sessionId: 'root', objective: ' ' }), /objective requires text/)
  await assert.rejects(f.remote.start({ sessionId: 'root', objective: 'x'.repeat(50_001) }), /objective exceeds/)
  await assert.rejects(f.remote.start({ sessionId: 'root', objective: 'task', extra: true }), /Unexpected endpoint argument/)
  await assert.rejects(f.remote.post({ sessionId: 'root', text: '@nobody hello' }), /unavailable/)
  await assert.rejects(f.remote.post([]), /plain object/)
  const started = await f.remote.start({ sessionId: 'root', objective: 'Manual task' })
  assert.equal(started.mode, 'followup')
  await assert.rejects(f.remote.start({ sessionId: 'root', objective: 'second' }), /A swarm is active/)
  await f.remote.stop({ sessionId: 'root' })
  await assert.rejects(f.remote.post({ sessionId: 'root', text: 'late' }), /unavailable/)
})

test('post, tell, revise, removeMember and stop operate on the authenticated active board', async t => {
  const f = fixture(t, { config: autoConfig() })
  const started = await f.remote.start({ sessionId: 'root', objective: 'Fix API' })
  const alpha = started.board.members.find(member => member.name === 'alpha')
  assert.equal(alpha.started, true)
  const posted = await f.remote.post({ sessionId: 'root', text: '@alpha please check the tests' })
  assert.deepEqual(posted.board.posts.at(-1).to, ['alpha'])
  const told = await f.remote.tell({ sessionId: 'root', name: 'alpha', text: 'direct detail' })
  assert.deepEqual(told, { ok: true })
  // 给协调者的「定向消息」没有私有通道：落成板上的定向帖（发起者是 user），由投递链异步交给它
  const toLead = await f.remote.tell({ sessionId: 'root', name: 'coordinator', text: 'please review the ranking first' })
  const leadPost = toLead.board.posts.at(-1)
  assert.equal(leadPost.from, 'user')
  assert.deepEqual(leadPost.to, ['coordinator'])
  assert.equal(leadPost.text, 'please review the ranking first')
  assert.equal(f.prompts.length, 1, '给协调者不产生子会话 prompt')
  assert.equal(f.prompts.length, 1)
  assert.match(f.prompts[0].requestId, /^[0-9a-f-]{36}$/)
  assert.equal(f.prompts[0].childSessionId, alpha.id)
  assert.equal(f.prompts[0].delivery, 'steer')
  const revised = await f.remote.revise({ sessionId: 'root', name: 'alpha', brief: 'Fix API and add regression tests' })
  assert.equal(revised.board.members.find(member => member.name === 'alpha').brief, 'Fix API and add regression tests')
  const removed = await f.remote.removeMember({ sessionId: 'root', name: 'alpha' })
  assert.equal(removed.board.members.find(member => member.name === 'alpha').state, 'killed')
  await assert.rejects(f.remote.tell({ sessionId: 'root', name: 'alpha', text: 'late' }), /started member/)
  f.root.status = 'running'
  const stopped = await f.remote.stop({ sessionId: 'root' })
  assert.equal(stopped.board.phase, 'stopped')
  assert.deepEqual(f.cancels, [{ kind: 'user' }])
})

test('saveConfig reports an unavailable editor or plugin entry without changing runtime config', async t => {
  const noEditor = fixture(t, { editor: false, config: autoConfig() })
  await assert.rejects(noEditor.remote.saveConfig({ config: autoConfig() }), /cannot be saved/)
  assert.equal(noEditor.edits.length, 0)
  const noEntry = fixture(t, { entry: null, config: autoConfig() })
  await assert.rejects(noEntry.remote.saveConfig({ config: autoConfig() }), /cannot be saved/)
  assert.equal(noEntry.edits.length, 0)
})
