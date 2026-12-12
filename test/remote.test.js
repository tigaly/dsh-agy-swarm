import assert from 'node:assert/strict'
import test from 'node:test'
import { projection } from '../src/board.js'
import { normalizeConfig } from '../src/config.js'
import { SwarmRemote } from '../src/remote.js'
import { SwarmRuntime } from '../src/runtime.js'
import { pendingForMember, recoveryTicket } from '../src/delivery.js'
import { ENDPOINTS } from '../src/rpc-contract.js'
import { plan } from '../src/board.js'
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
  const cancels = [], prompts = [], signals = [], edits = [], starts = []
  let seq = 0
  let state = projection.init(session.header, 0)
  state = projection.apply(state, { seq: seq++, type: 'subagent/model-selection-policy', data: {
    allowedModels: [{ provider: 'test', model: 'base' }, { provider: 'test', model: 'fast' }],
  } })
  const editor = options.editor === false ? undefined : {
    async edit(entry, update) {
      const current = options.stored ?? { ...currentConfig, legacy: 'preserve-me' }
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
      async prompt(request, signal) { prompts.push(request); signals.push(signal); return { messageId: 'm-1' } },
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
  return { remote, rt, root, edits, prompts, signals, starts, cancels, getConfig: () => currentConfig }
}

function recoveryArgs(f, name = 'alpha') {
  const board = f.rt.board(f.root)
  const member = board.members.find(item => item.name === name)
  return { sessionId: f.root.id, boardId: board.id, name, memberId: member.id,
    expected: recoveryTicket(member, pendingForMember(board, member)) }
}

test('recovery retries only the original target and reports a queued receipt until the Host accepts', async t => {
  const f = fixture(t)
  const board = f.rt.open(f.root, 'Recovery')
  f.rt.change(f.root, board.id, plan(board, { workers: [
    { name: 'alpha', brief: 'Implement' }, { name: 'beta', brief: 'Verify' },
  ] }))
  const count = f.rt.board(f.root).posts.length
  const args = recoveryArgs(f)
  const targets = []
  let room = false
  f.rt.ctx.subagents.startActivation = async request => {
    targets.push(request.childId)
    if (!room) throw Object.assign(new Error('Full'), { code: 'ACTIVATION_LIMIT_REACHED' })
    return { result: Promise.resolve(), dispose() {} }
  }
  const [first, duplicate] = await Promise.all([f.remote.recoverMember(args), f.remote.recoverMember(args)])
  assert.deepEqual(first, duplicate)
  assert.equal(first.status, 'queued')
  assert.equal(first.cursor, 0)
  assert.equal(f.rt.board(f.root).members.find(item => item.name === 'alpha').deliveryHold, 'capacity')
  assert.deepEqual(targets, [args.memberId])
  room = true
  const accepted = await f.remote.recoverMember(args)
  assert.equal(accepted.status, 'accepted')
  assert.equal(accepted.cursor, args.expected.through)
  assert.equal(f.rt.board(f.root).posts.length, count)
  assert.deepEqual(targets, [args.memberId, args.memberId])
  await assert.rejects(f.remote.recoverMember(args), /Delivery changed/)
  assert.equal(targets.length, 2)
})

test('paused recovery without an outbox adds only one directed wake and rejects a wrong board or member id', async t => {
  const f = fixture(t, { config: autoConfig() })
  await f.remote.start({ sessionId: 'root', objective: 'Fix API' })
  const board = f.rt.board(f.root)
  const member = board.members.find(item => item.name === 'alpha')
  f.rt.change(f.root, board.id, { update: [{ id: member.id, state: 'paused', fault: 'model paused' }] })
  const args = recoveryArgs(f)
  await assert.rejects(f.remote.recoverMember({ ...args, boardId: 'other' }), /out of date/)
  await assert.rejects(f.remote.recoverMember({ ...args, memberId: 'other' }), /member changed/)
  const result = await f.remote.recoverMember(args)
  assert.equal(result.status, 'accepted')
  await assert.rejects(f.remote.recoverMember(args), /Delivery changed/)
  const current = f.rt.board(f.root)
  assert.equal(current.posts.length, board.posts.length + 1)
  assert.deepEqual(current.posts.at(-1).to, ['alpha'])
})

test('a recovery that loses its member mid-delivery rejects instead of writing the retired member', async t => {
  const f = fixture(t, { config: autoConfig() })
  await f.remote.start({ sessionId: 'root', objective: 'Fix API' })
  const board = f.rt.board(f.root)
  const args = recoveryArgs(f)
  f.rt.change(f.root, board.id, { update: [{ id: args.memberId, state: 'paused', fault: 'model paused' }] })
  const send = f.rt.ctx.subagents.sendMessage
  const entered = Promise.withResolvers(), release = Promise.withResolvers()
  f.rt.ctx.subagents.sendMessage = async (...rest) => { entered.resolve(); await release.promise; return send(...rest) }
  const pending = f.remote.recoverMember(args)
  await entered.promise
  // Retire the member while the recovery is still awaiting its delivery. The post-delivery
  // re-check must reject; dropping it would report a status for a member that no longer exists.
  const removing = f.rt.remove(f.root, board, 'alpha')
  release.resolve()
  await removing
  await assert.rejects(pending, /changed/)
  const current = f.rt.board(f.root)
  assert.equal(current.members.find(item => item.name === 'alpha').state, 'killed')
  assert.equal(current.posts.some(post => post.text.includes('Resume your existing assignment')), true, 'the retried wake stays on the durable board')
})

test('a stale recovery cannot wake a newly revised task, and policy refusal preserves a paused outbox', async t => {
  const f = fixture(t)
  const board = f.rt.open(f.root, 'Changing assignment')
  f.rt.change(f.root, board.id, plan(board, { workers: [{ name: 'alpha', brief: 'Original' }] }))
  const args = recoveryArgs(f)
  f.rt.change(f.root, board.id, { update: [{ id: args.memberId, state: 'paused' }] })
  const next = f.rt.board(f.root)
  await f.remote.saveConfig({ config: { blockedModels: ['test/base'] } })
  await assert.rejects(f.remote.recoverMember(args), /blocked/)
  assert.equal(f.rt.board(f.root), next)
  await f.remote.saveConfig({ config: { blockedModels: [] } })
  await f.remote.revise({ sessionId: 'root', boardId: board.id, memberId: args.memberId, name: args.name, brief: 'Replacement' })
  const starts = f.starts.length
  await assert.rejects(f.remote.recoverMember(args), /Delivery changed/)
  assert.equal(f.starts.length, starts)
})

test('Service wrapper binds the frozen typertRemote in its constructor and delegates every endpoint', async () => {
  const calls = []
  class BaseService { constructor(ctx, key) { this.ctx = ctx; this.key = key } }
  // Drive the mock from the real endpoint table: adding a Remote without delegating it fails here.
  const remote = Object.fromEntries(ENDPOINTS.map(method =>
    [method, async args => { calls.push([method, args]); return { method } }]))
  const ServiceClass = createSwarmService(BaseService, remote)
  const service = new ServiceClass({ plugin: true })
  assert.equal(service.key, 'dsh-whale-pod')
  assert.deepEqual(service.typertRemote, { service, serviceKey: 'dsh-whale-pod', namespace: 'dsh-whale-pod' })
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
  assert.deepEqual(options.blockedModels, [])
  assert.equal(options.maxWorkersPerRound, 8)
  assert.ok(options.roles.every(role => role.alias && role.brief.zh && role.brief.en))
  options.providers[0].name = 'mutated'
  options.roles[0].alias = 'mutated'
  options.blockedModels.push('mutated/model')
  assert.equal((await f.remote.options({})).providers[0].name, 'Test provider')
  assert.equal((await f.remote.options({})).roles[0].alias, 'developer')
  assert.deepEqual((await f.remote.options({})).blockedModels, [])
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

// v0.7.11 评审 P1：0.7.10 的旧设置页只提交它认识的字段，不能把新策略归一成默认值。
test('an older settings page that omits new fields keeps the current model policy', async t => {
  const f = fixture(t, { config: { autoAssign: false, rules: [], blockedModels: ['gateway/slow'], maxWorkersPerRound: 2 } })
  assert.deepEqual(f.getConfig().blockedModels, ['gateway/slow'])
  assert.equal(f.getConfig().maxWorkersPerRound, 2)
  // 0.7.10 的 cleanConfig 只有 autoAssign / quietMs / rules。
  const legacy = await f.remote.saveConfig({ config: { autoAssign: false, quietMs: 12_000, rules: [] } })
  assert.equal(legacy.config.quietMs, 12_000)
  assert.deepEqual(legacy.config.blockedModels, ['gateway/slow'], '旧页面没提交的字段沿用当前策略')
  assert.equal(legacy.config.maxWorkersPerRound, 2)
  assert.deepEqual(f.getConfig().blockedModels, ['gateway/slow'])
  assert.equal(f.getConfig().maxWorkersPerRound, 2)
  assert.equal(f.edits.length, 1)
  assert.equal(f.edits[0].next.legacy, 'preserve-me', '宿主自己的字段仍要保留')
  // 新页面显式提交空数组仍然表示“清空”，两种语义必须可区分。
  const cleared = await f.remote.saveConfig({
    config: { autoAssign: false, quietMs: 12_000, rules: [], blockedModels: [], maxWorkersPerRound: 5 },
  })
  assert.deepEqual(cleared.config.blockedModels, [])
  assert.equal(cleared.config.maxWorkersPerRound, 5)
  await assert.rejects(f.remote.saveConfig({ config: [] }), /config must be an object/)
  assert.equal(f.edits.length, 2)
})

test('saveConfig uses the plugin entry, preserves existing editor fields and affects the next start', async t => {
  const f = fixture(t, { config: { autoAssign: false, rules: [] } })
  const initial = f.remote.config({})
  initial.config.rules.push({ name: 'mutating a snapshot must not persist' })
  assert.equal(f.getConfig().rules.length, 0)
  const requested = { ...autoConfig(), blockedModels: [' gateway/moma/kimi-k3.1-pro '], maxWorkersPerRound: 4 }
  const saved = await f.remote.saveConfig({ config: requested })
  assert.equal(saved.config.quietMs, 60_000)
  assert.deepEqual(saved.config.blockedModels, ['gateway/moma/kimi-k3.1-pro'])
  assert.equal(saved.config.maxWorkersPerRound, 4)
  assert.equal(f.rt.quietMs, 60_000)
  assert.equal(f.edits.length, 1)
  assert.equal(f.edits[0].entry, 'plugin-entry')
  assert.equal(f.edits[0].next.legacy, 'preserve-me')
  assert.deepEqual(f.getConfig(), saved.config)
  assert.deepEqual(f.remote.config({}).config, saved.config)
  const options = await f.remote.options({})
  assert.deepEqual(options.blockedModels, ['gateway/moma/kimi-k3.1-pro'])
  assert.equal(options.maxWorkersPerRound, 4)
  const started = await f.remote.start({ sessionId: 'root', objective: 'Fix API now' })
  assert.equal(started.mode, 'auto')
  assert.equal(started.board.members.some(member => member.name === 'alpha'), true)
  assert.throws(() => f.remote.config({ extra: true }), /Unexpected endpoint argument/)
  await assert.rejects(f.remote.saveConfig({}), /config is required/)
  await assert.rejects(f.remote.saveConfig({ config: { quietMs: -1 } }), /quietMs/)
  await assert.rejects(f.remote.saveConfig({ config: { ...autoConfig(), blockedModels: ['test/fast'] } }),
    /Model test\/fast is blocked for this Whale Pod/)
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
  await f.remote.stop({ sessionId: 'root', boardId: started.board.id })
  await assert.rejects(f.remote.post({ sessionId: 'root', text: 'late' }), /unavailable/)
})

test('post, tell, revise, removeMember and stop operate on the authenticated active board', async t => {
  const f = fixture(t, { config: autoConfig() })
  const started = await f.remote.start({ sessionId: 'root', objective: 'Fix API' })
  const alpha = started.board.members.find(member => member.name === 'alpha')
  assert.equal(alpha.started, true)
  const posted = await f.remote.post({ sessionId: 'root', boardId: started.board.id, text: '@alpha please check the tests' })
  assert.deepEqual(posted.addressed, ['alpha'])
  const told = await f.remote.tell({ sessionId: 'root', name: 'alpha', boardId: started.board.id, memberId: alpha.id, text: 'direct detail' })
  assert.equal(told.ok, true)
  assert.equal(told.messageId, 'm-1')
  // 给协调者的「定向消息」没有私有通道：落成板上的定向帖（发起者是 user），由投递链异步交给它
  const leadTarget = { sessionId: 'root', name: 'coordinator', boardId: started.board.id, memberId: f.root.id }
  const before = f.rt.board(f.root).posts.length
  await assert.rejects(f.remote.tell({ ...leadTarget, text: 'private draft' }), /visibility/)
  assert.equal(f.rt.board(f.root).posts.length, before)
  const toLead = await f.remote.tell({ ...leadTarget, visibility: 'board', text: 'please review the ranking first' })
  assert.deepEqual(toLead.addressed, ['coordinator'])
  const leadPost = f.rt.board(f.root).posts.at(-1)
  assert.equal(leadPost.from, 'user')
  assert.deepEqual(leadPost.to, ['coordinator'])
  assert.equal(leadPost.text, 'please review the ranking first')
  assert.equal(f.prompts.length, 1, '给协调者不产生子会话 prompt')
  assert.equal(f.prompts.length, 1)
  assert.match(f.prompts[0].requestId, /^[0-9a-f-]{36}$/)
  assert.equal(f.prompts[0].childSessionId, alpha.id)
  assert.equal(f.prompts[0].delivery, 'steer')
  const revised = await f.remote.revise({ sessionId: 'root', name: 'alpha', boardId: started.board.id, memberId: alpha.id, brief: 'Fix API and add regression tests' })
  assert.equal(revised.board.members.find(member => member.name === 'alpha').brief, 'Fix API and add regression tests')
  const target = { sessionId: 'root', name: 'alpha', boardId: started.board.id, memberId: alpha.id }
  const beforeConflict = f.rt.board(f.root).posts.length
  await assert.rejects(f.remote.revise({ ...target, brief: 'stale second editor', expectedBriefNo: alpha.briefNo }), /changed while you were editing/)
  assert.equal(f.rt.board(f.root).posts.length, beforeConflict)
  const currentBrief = revised.board.members.find(member => member.id === alpha.id)
  const fresh = await f.remote.revise({ ...target, brief: 'based on the latest', expectedBriefNo: currentBrief.briefNo })
  assert.equal(fresh.board.members.find(member => member.id === alpha.id).brief, 'based on the latest')
  const removed = await f.remote.removeMember({ sessionId: 'root', name: 'alpha', boardId: started.board.id, memberId: alpha.id })
  assert.equal(removed.board.members.find(member => member.name === 'alpha').state, 'killed')
  await assert.rejects(f.remote.tell({ sessionId: 'root', name: 'alpha', boardId: started.board.id, memberId: alpha.id, text: 'late' }), /started member/)
  f.root.status = 'running'
  const stopped = await f.remote.stop({ sessionId: 'root', boardId: started.board.id })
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

// v0.7.8 评审 P1：宿主 prompt(request, signal) 的第二参数是 AbortSignal，漏传会在真机抛 TypeError。
test('direct messages pass an AbortSignal and return the host message id', async t => {
  const f = fixture(t, { config: autoConfig() })
  const started = await f.remote.start({ sessionId: 'root', objective: 'Fix API' })
  const alpha = started.board.members.find(member => member.name === 'alpha')
  const told = await f.remote.tell({ sessionId: 'root', name: 'alpha', boardId: started.board.id, memberId: alpha.id, text: 'please re-run the failing case' })
  assert.equal(f.signals.length, 1)
  assert.ok(f.signals[0] instanceof AbortSignal, '必须把 AbortSignal 作为第二个参数传给宿主 prompt')
  assert.equal(f.signals[0].aborted, false)
  assert.equal(told.ok, true)
  assert.equal(told.messageId, 'm-1')
  assert.equal(f.prompts[0].childSessionId, alpha.id)
})

test('Web tell rejects a newly blocked member route without prompting, while allowing the same route before policy changes', async t => {
  const f = fixture(t, { config: autoConfig() })
  const started = await f.remote.start({ sessionId: 'root', objective: 'Fix API' })
  const member = started.board.members.find(item => item.name === 'alpha')
  const allowed = await f.remote.tell({ sessionId: 'root', name: 'alpha', memberId: member.id, boardId: started.board.id, text: 'allowed detail' })
  assert.equal(allowed.messageId, 'm-1')
  assert.equal(f.prompts.length, 1)
  await f.remote.saveConfig({ config: { ...autoConfig(), rules: [], blockedModels: ['test/fast'] } })
  await assert.rejects(f.remote.tell({ sessionId: 'root', name: 'alpha', memberId: member.id, boardId: started.board.id, text: 'blocked detail' }), {
    message: 'Model test/fast is blocked for this Whale Pod. Remove it from blockedModels or pick another model.',
  })
  assert.equal(f.prompts.length, 1, 'the blocked call adds no Host prompt')
  const current = f.rt.board(f.root).members.find(item => item.id === member.id)
  assert.equal(current.state, 'waiting')
  assert.equal(current.cursor, member.cursor)
})

// v0.7.8 评审 P1：旧面板的写操作不能作用到新一轮。
test('a stale panel cannot stop or mutate a newer round', async t => {
  const f = fixture(t, { config: autoConfig() })
  const first = await f.remote.start({ sessionId: 'root', objective: 'Fix API' })
  const stale = first.board.id
  await f.remote.stop({ sessionId: 'root', boardId: stale })
  const second = await f.remote.start({ sessionId: 'root', objective: 'Fix API again' })
  assert.notEqual(second.board.id, stale)
  await assert.rejects(f.remote.stop({ sessionId: 'root' }), /boardId requires text/)
  await assert.rejects(f.remote.tell({ sessionId: 'root', boardId: second.board.id, name: 'alpha', memberId: 'expired', text: 'private' }), /member changed/)
  assert.equal(f.prompts.length, 0)
  for (const call of [
    () => f.remote.stop({ sessionId: 'root', boardId: stale }),
    () => f.remote.revise({ sessionId: 'root', name: 'alpha', brief: 'new brief', boardId: stale }),
    () => f.remote.removeMember({ sessionId: 'root', name: 'alpha', boardId: stale }),
    () => f.remote.post({ sessionId: 'root', text: 'late note', boardId: stale }),
    () => f.remote.tell({ sessionId: 'root', name: 'alpha', text: 'late note', boardId: stale }),
  ]) await assert.rejects(call, /out of date/)
  assert.equal(f.rt.board(f.root).phase, 'active', '新一轮不能被旧面板停掉')
  // 同一轮次带上当前 boardId 仍然可用
  const ok = await f.remote.stop({ sessionId: 'root', boardId: second.board.id })
  assert.equal(ok.board.phase, 'stopped')
})

// v0.7.8 评审 P2：并发发帖时回执要按本帖编号取帖，而不是「最后一帖」。
test('post returns its own new post number', async t => {
  const f = fixture(t, { config: autoConfig() })
  const started = await f.remote.start({ sessionId: 'root', objective: 'Fix API' })
  const before = started.board.posts.length
  const first = await f.remote.post({ sessionId: 'root', boardId: started.board.id, text: '@alpha left one' })
  const second = await f.remote.post({ sessionId: 'root', boardId: started.board.id, text: '@alpha right two' })
  assert.equal(first.post, before + 1)
  assert.equal(second.post, before + 2)
  const byNo = no => f.rt.board(f.root).posts.find(post => post.no === no)
  assert.equal(byNo(first.post).text, '@alpha left one')
  assert.equal(byNo(second.post).text, '@alpha right two')
  assert.deepEqual(byNo(first.post).to, ['alpha'])
})

test('a partial save uses the locked editor values and rejects conflicting updates to the same field', async t => {
  const f = fixture(t, { stored: { blockedModels: ['p/m'], maxWorkersPerRound: 2, quietMs: 700 } })
  const initial = f.remote.config({}).config
  const saved = await f.remote.saveConfig({ config: { ...initial, autoAssign: false }, baseline: initial })
  assert.deepEqual(saved.config.blockedModels, ['p/m'])
  assert.equal(saved.config.maxWorkersPerRound, 2)
  assert.equal(saved.config.quietMs, 700)
  await assert.rejects(f.remote.saveConfig({ config: { ...initial, quietMs: 900 }, baseline: initial }), /changed in another editor/)
  assert.equal(f.edits.length, 1)
})

test('concurrent RPC retries return the same receipt and never publish another copy', async t => {
  const f = fixture(t, { config: autoConfig() })
  const { board } = await f.remote.start({ sessionId: 'root', objective: 'Fix API' })
  const request = { sessionId: 'root', boardId: board.id, text: '@alpha one post', clientRequestId: '54df4d66-38d8-48db-83fd-2d4ed0c1505d' }
  const [a, b] = await Promise.all([f.remote.post(request), f.remote.post(request)])
  assert.deepEqual(a, b)
  assert.deepEqual(a.addressed, ['alpha'])
  assert.equal(f.rt.board(f.root).posts.filter(p => p.text === request.text).length, 1)
  await assert.rejects(f.remote.post({ ...request, text: 'another draft' }), /another draft/)
  assert.equal((await f.remote.post(request)).post, a.post)
})

test('catalog reads use Host lifetime and release their callers when the plugin unloads', async t => {
  const f = fixture(t)
  const pending = Promise.withResolvers()
  let receivedSignal
  Object.assign(f.rt.ctx.llm, {
    listProviders: () => pending.promise,
    listModels: () => pending.promise,
    resolveModelInfo(provider, model, signal) { receivedSignal = signal; return pending.promise },
  })
  const calls = [
    f.remote.options({}), f.remote.models({ provider: 'test' }),
    f.remote.modelInfo({ provider: 'test', model: 'base' }),
  ]
  assert.equal(receivedSignal, f.rt.lifetime.signal)
  const checks = calls.map(call => assert.rejects(call, { name: 'AbortError' }))
  await f.rt.dispose()
  await Promise.all(checks)
  pending.resolve([])
})
