import assert from 'node:assert/strict'
import test from 'node:test'
import { registerSwarmTools, switchModel } from '../src/tools.js'

function harness(options = {}) {
  const root = { id: 'root', role: 'coordinator' }
  const baseBoard = () => ({
    id: 'round', phase: 'active', title: 'Tools CLI', objective: 'Tools CLI',
    posts: [{ no: 1, at: new Date().toISOString(), from: 'user', to: ['coordinator'], kind: 'goal', text: 'Tools CLI objective' }],
    members: [
      { id: 'root', name: 'coordinator', role: 'coordinator', state: 'waiting', started: true, cursor: 0, report: 0, verdict: 'pending', brief: 'coordinate' },
      { id: 'monitor', name: 'monitor', role: 'monitor', state: 'waiting', started: false, cursor: 0, report: 0, verdict: 'pending', brief: 'monitor' },
    ],
  })
  let activeBoard = options.board ?? baseBoard()
  const calls = { validateRoute: [], resolveDefaultRoute: 0, assertRouteAuthorized: [], validateAssignments: [], publish: [], schedulerSelect: [] }
  let policy = { quietMs: 30_000, blockedModels: [], maxWorkersPerRound: 8, rules: [], ...(options.policy ?? {}) }
  const defaultRoute = options.defaultRoute ?? { provider: 'test', model: 'base' }
  const tools = new Map()
  const ctx = {
    agents: new Map([[root.id, root]]),
    tools: { register(tool) { tools.set(tool.name, tool) }, guard() {}, get() { return undefined }, getRegistration() { return undefined } },
    systemPrompt: { section() {}, getSectionOrder() { return 10 } },
  }
  ctx.get = name => name === 'workingDirectory' ? { get: () => options.cwd ?? process.cwd() } : undefined
  const rt = {
    closed: false, assertCliReady() {},
    locate(agent) {
      if (agent !== root) return undefined
      return { root, board: activeBoard, member: activeBoard.members.find(member => member.id === root.id) }
    },
    require(agent, roles) {
      const found = rt.locate(agent)
      if (!found || !roles.includes(found.member.role)) throw new Error('This action is unavailable to this swarm member.')
      return found
    },
    current() { return activeBoard },
    policy() { return policy },
    async validateRoute(_, route) { calls.validateRoute.push(structuredClone(route)) },
    async resolveDefaultRoute() { calls.resolveDefaultRoute += 1; return { origin: 'inherited', route: defaultRoute } },
    assertRouteAuthorized(_, route) { calls.assertRouteAuthorized.push(structuredClone(route)) },
    validateAssignments(current, delta) { calls.validateAssignments.push(delta) },
    async publish(_, id, delta) { calls.publish.push(delta) },
    scheduler: { select(...args) { calls.schedulerSelect.push(args); throw new Error('scheduler.select should not be reached') } },
    lifetime: new AbortController(),
    ctx,
  }
  registerSwarmTools(ctx, rt, {})
  const execute = (name, args) => tools.get(name).execute(args, { agent: root, signal: new AbortController().signal })
  return {
    root, rt, calls, execute,
    getPolicy: () => policy, setPolicy: next => { policy = { ...policy, ...next } },
    getBoard: () => activeBoard, setBoard: next => { activeBoard = next },
    baseBoard,
  }
}

const worker = (extra = {}) => ({ name: 'cli-a', brief: 'Do the CLI work in the shared workspace.', owns: ['src/cli-demo.js'], ...extra })

test('swarm_assign accepts a CLI worker route, skips DSH validateRoute/resolveCallConfig and publishes {executor}', async () => {
  const f = harness()
  const result = await f.execute('swarm_assign', { workers: [worker({ route: { executor: 'codex' } })] })
  assert.match(result, /^Assigned @/)
  assert.match(result, /@cli-a/)
  assert.equal(f.calls.publish.length, 1)
  const delta = f.calls.publish[0]
  const cli = delta.add.find(member => member.name === 'cli-a')
  assert.ok(cli, 'the CLI worker was planned')
  assert.deepEqual(cli.route, { executor: 'codex' })
  assert.equal(cli.routeOrigin, 'explicit')
  assert.equal('provider' in cli.route, false)
  assert.equal('model' in cli.route, false)
  assert.equal('reasoningEffort' in cli.route, false)
  assert.equal(cli.isolated, undefined)
  assert.deepEqual(f.calls.validateRoute, [], 'CLI routes skip DSH validateRoute/allowedRoutes/call-config')
  assert.deepEqual(f.calls.assertRouteAuthorized, [], 'CLI routes skip DSH route authorization')
  // The auto-assigned verifier has no explicit route, so it still resolves the DSH default.
  assert.equal(f.calls.resolveDefaultRoute, 1)
  const verifier = delta.add.find(member => member.name === 'verifier')
  assert.ok(verifier)
  assert.deepEqual(verifier.route, { provider: 'test', model: 'base' })
  assert.equal(delta.add.filter(member => member.route?.executor).length, 1)
})

test('swarm_assign accepts a CLI verifier_route and configured CLI verifier/auditor routes without DSH preflight', async () => {
  const explicit = harness()
  await explicit.execute('swarm_assign', {
    workers: [worker({ route: { provider: 'test', model: 'fast' } })],
    verifier_route: { executor: 'agy' },
  })
  const explicitDelta = explicit.calls.publish[0]
  const explicitVerifier = explicitDelta.add.find(member => member.name === 'verifier')
  assert.deepEqual(explicitVerifier.route, { executor: 'agy' })
  assert.equal(explicitVerifier.routeOrigin, 'explicit')
  assert.deepEqual(explicit.calls.validateRoute, [{ provider: 'test', model: 'fast' }],
    'only the DSH worker route goes through validateRoute')
  assert.deepEqual(explicit.calls.assertRouteAuthorized, [{ provider: 'test', model: 'fast' }])
  assert.equal(explicit.calls.resolveDefaultRoute, 0, 'an explicit CLI verifier route needs no DSH default')

  const configured = harness({ policy: { verifierRoute: { executor: 'agy' }, auditorRoute: { executor: 'codex' } } })
  await configured.execute('swarm_assign', {
    workers: [
      worker({ name: 'dsh-w', route: { provider: 'test', model: 'fast' } }),
      { name: 'cli-aud', role: 'auditor', brief: 'Audit the workspace.' },
    ],
  })
  const delta = configured.calls.publish[0]
  const verifier = delta.add.find(member => member.name === 'verifier')
  assert.deepEqual(verifier.route, { executor: 'agy' }, 'configured verifierRoute CLI is applied and survives plan()')
  assert.equal(verifier.routeOrigin, 'explicit')
  const auditor = delta.add.find(member => member.name === 'cli-aud')
  assert.deepEqual(auditor.route, { executor: 'codex' }, 'configured auditorRoute CLI is applied')
  assert.equal(auditor.routeOrigin, 'explicit')
  assert.deepEqual(configured.calls.validateRoute, [{ provider: 'test', model: 'fast' }])
  assert.equal(configured.calls.resolveDefaultRoute, 0)
})

test('mixed, unknown and missing route fields are rejected before any publish', async () => {
  const mixed = harness()
  await assert.rejects(mixed.execute('swarm_assign', { workers: [worker({ route: { executor: 'codex', provider: 'test', model: 'base' } })] }),
    /executor=codex cannot be combined with provider\/model\/reasoningEffort/)
  await assert.rejects(mixed.execute('swarm_assign', { workers: [worker({ route: { executor: 'agy', reasoningEffort: 'high' } })] }),
    /executor=agy cannot be combined with provider\/model\/reasoningEffort/)
  await assert.rejects(mixed.execute('swarm_assign', { workers: [worker({ route: { executor: 'gpt' } })] }),
    /must be one of (\['dsh', 'codex', 'agy', 'grok', 'opencode'\]|-?)|Unknown CLI executor/)
  await assert.rejects(mixed.execute('swarm_assign', { workers: [worker({ route: { executor: 'Codex' } })] }),
    /must be one of|Unknown CLI executor/)
  await assert.rejects(mixed.execute('swarm_assign', { workers: [worker({ route: { reasoningEffort: 'high' } })] }),
    /reasoningEffort requires an explicit provider and model/)
  await assert.rejects(mixed.execute('swarm_assign', { workers: [worker({ route: {} })] }), /Supply provider and model for a DSH route/)
  await assert.rejects(mixed.execute('swarm_assign', {
    workers: [worker()], verifier_route: { executor: 'codex', provider: 'test', model: 'base' },
  }), /executor=codex cannot be combined with provider\/model\/reasoningEffort/)
  assert.equal(mixed.calls.publish.length, 0)
  assert.equal(mixed.calls.validateAssignments.length, 0)
  assert.deepEqual(mixed.calls.validateRoute, [])
})

test('an explicit executor:dsh marker is normalized to a legacy DSH route and goes through DSH validation', async () => {
  const f = harness()
  await f.execute('swarm_assign', { workers: [worker({ route: { executor: 'dsh', provider: 'test', model: 'fast' } })] })
  const planned = f.calls.publish[0].add.find(member => member.name === 'cli-a')
  assert.deepEqual(planned.route, { provider: 'test', model: 'fast' }, 'executor="dsh" is never persisted on the member')
  assert.deepEqual(f.calls.validateRoute, [{ provider: 'test', model: 'fast' }])
  assert.deepEqual(f.calls.assertRouteAuthorized, [{ provider: 'test', model: 'fast' }])
})

test('isolated:true combined with a CLI route is rejected explicitly before the worktree tool check', async () => {
  // No worktree tool is registered: the CLI/isolated rejection must come first.
  const withoutTool = harness()
  await assert.rejects(withoutTool.execute('swarm_assign', {
    workers: [worker({ isolated: true, route: { executor: 'codex' } })],
  }), /CLI members do not support isolated worktrees\. Use a shared workspace with owns, or use the dsh executor\./)
  assert.equal(withoutTool.calls.publish.length, 0)
  assert.equal(withoutTool.calls.validateAssignments.length, 0)

  const withoutTool2 = harness()
  await assert.rejects(withoutTool2.execute('swarm_assign', {
    workers: [worker({ isolated: true, route: { executor: 'agy' } })],
  }), /CLI members do not support isolated worktrees/)
  assert.equal(withoutTool2.calls.publish.length, 0)
  assert.deepEqual(withoutTool2.calls.validateRoute, [])
})

test('swarm_manage model rejects CLI members and switching a member to a CLI executor', async () => {
  const f = harness()
  const board = f.baseBoard()
  board.members.push(
    { id: 'cli-w', name: 'cli-w', role: 'worker', state: 'waiting', started: true, cursor: 2, report: 0, verdict: 'pending', brief: 'CLI brief', briefNo: 2, route: { executor: 'codex' }, routeOrigin: 'explicit' },
    { id: 'dsh-w', name: 'dsh-w', role: 'worker', state: 'waiting', started: true, cursor: 3, report: 0, verdict: 'pending', brief: 'DSH brief', briefNo: 3, route: { provider: 'test', model: 'base' }, routeOrigin: 'explicit' },
  )
  f.setBoard(board)

  await assert.rejects(f.execute('swarm_manage', { action: 'model', member: 'cli-w', route: { provider: 'test', model: 'fast' } }),
    /CLI members cannot switch models\. Their model is chosen by the local CLI configuration\./)
  assert.equal(f.calls.schedulerSelect.length, 0, 'no native selectModel path is entered for a CLI member')

  const signal = new AbortController().signal
  await assert.rejects(switchModel(f.rt, f.root, board, 'cli-w', { provider: 'test', model: 'fast' }, signal, false),
    /CLI members cannot switch models/)
  await assert.rejects(switchModel(f.rt, f.root, board, 'dsh-w', { executor: 'codex' }, signal, false),
    /Switching a member to a CLI executor is not supported\. Assign a new worker with the CLI route instead\./)
  await assert.rejects(switchModel(f.rt, f.root, board, 'dsh-w', { executor: 'agy', provider: 'test', model: 'fast' }, signal, false),
    /Switching a member to a CLI executor is not supported/)
  assert.equal(f.calls.schedulerSelect.length, 0)
})

test('legacy DSH swarm_assign behavior is unchanged: explicit routes validate, route-less workers inherit the default', async () => {
  const explicit = harness()
  await explicit.execute('swarm_assign', { workers: [worker({ route: { provider: 'test', model: 'fast', reasoningEffort: 'high' } })] })
  const explicitDelta = explicit.calls.publish[0]
  assert.deepEqual(explicitDelta.add.find(member => member.name === 'cli-a').route,
    { provider: 'test', model: 'fast', reasoningEffort: 'high' })
  assert.deepEqual(explicit.calls.validateRoute, [{ provider: 'test', model: 'fast', reasoningEffort: 'high' }])
  assert.deepEqual(explicit.calls.assertRouteAuthorized, [{ provider: 'test', model: 'fast', reasoningEffort: 'high' }])
  assert.equal(explicit.calls.resolveDefaultRoute, 1, 'the auto verifier still resolves the DSH default')

  const inherited = harness()
  await inherited.execute('swarm_assign', { workers: [worker()] })
  const inheritedDelta = inherited.calls.publish[0]
  const planned = inheritedDelta.add.find(member => member.name === 'cli-a')
  assert.deepEqual(planned.route, { provider: 'test', model: 'base' }, 'route-less workers inherit the resolved default')
  assert.equal(planned.routeOrigin, 'inherited')
  assert.deepEqual(inherited.calls.validateRoute, [])
  assert.equal(inherited.calls.resolveDefaultRoute, 1)
})

test('a CLI proposal applies only to matching names and roles, and explicit routes replace it', async () => {
  const f = harness()
  const route = { executor: 'codex', cliModel: 'sol', cliReasoningEffort: 'high' }
  f.getBoard().posts.push({ from: 'coordinator', kind: 'post', cliCandidates: [
    { name: 'alice', role: 'worker', route }, { name: 'bob', role: 'worker', route }, { name: 'eve', role: 'auditor', route },
  ] })
  const explicit = { executor: 'grok', cliReasoningEffort: 'medium' }
  await f.execute('swarm_assign', { workers: [
    { name: 'alice', brief: 'First' }, { name: 'bob', brief: 'Second', route: explicit }, { name: 'eve', brief: 'Third' },
  ] })
  const assigned = name => f.calls.publish[0].add.find(member => member.name === name).route
  assert.deepEqual(assigned('alice'), route)
  assert.deepEqual(assigned('bob'), explicit)
  assert.deepEqual(assigned('eve'), { provider: 'test', model: 'base' })
})
