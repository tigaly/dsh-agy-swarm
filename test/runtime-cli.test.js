import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from 'node:path'
import { command } from '../index.js'
import { byName, finish, message, note, plan, projection, report, retire, review } from '../src/board.js'
import { createCliMock, mockReportFor } from '../src/cli-mock.js'
import { pendingForMember, recoveryTicket } from '../src/delivery.js'
import { SwarmRuntime } from '../src/runtime.js'
import { registerSwarmTools, switchModel } from '../src/tools.js'

function fixture(t, { cliMock = createCliMock(), config = {}, headless = false } = {}) {
  const session = { header: { id: 'root' } }
  const coordinatorInbox = [], sent = [], starts = [], interrupts = [], prompts = [], resolvedRoutes = []
  const root = { id: 'root', session, status: 'idle', model: { current: () => ({ provider: 'test', model: 'base' }) },
    steer: message => coordinatorInbox.push(message), followup: message => coordinatorInbox.push(message) }
  let seq = 0
  let state = projection.init(session.header, 0)
  state = projection.apply(state, { seq: seq++, type: 'subagent/model-selection-policy', data: {
    allowedModels: [{ provider: 'test', model: 'base' }, { provider: 'test', model: 'fast' }],
  } })
  const ctx = {
    agents: { list: () => [root], get: id => id === 'root' ? root : undefined },
    sessions: { flush: async () => true }, logger: { warn: () => {} },
    llm: { listModels: async provider => provider === 'test' ? [{ id: 'base' }, { id: 'fast' }] : [],
      async resolveCallConfig(route) { resolvedRoutes.push(route); return route } },
    subagents: { rootOf: () => root, getProvider: () => ({}), resolveMaxDepth: () => 1,
      async startActivation(spec) {
        starts.push(spec)
        return { childId: spec.childId, result: Promise.resolve({ stopReason: 'completed' }), dispose: async () => {} }
      },
      async sendMessage(_, id, content) { sent.push({ id, text: content[0].text }); return 'accepted' },
      async prompt(request) { prompts.push(request); return 'accepted' },
      interrupt(id) { interrupts.push(id) },
    },
  }
  const write = (_, type, data) => {
    state = projection.apply(state, { seq: seq++, type, ignorable: true, data: structuredClone(data) })
  }
  let currentConfig = { quietMs: 60_000, autoAssign: true, narrator: false, blockedModels: [], maxWorkersPerRound: 8, rules: [], ...config }
  const rt = new SwarmRuntime(ctx, { stateOf: () => state }, 60_000, write, () => currentConfig, { cliMock, headless })
  rt.start(root, 'Mock CLI integration round', [])
  t.after(() => rt.dispose())
  const read = () => rt.board(root)
  const publish = delta => rt.publish(root, read().id, delta)
  return { rt, root, ctx, read, publish, starts, sent, interrupts, prompts, coordinatorInbox, resolvedRoutes,
    getConfig: () => currentConfig, getState: () => state, write, cliMock }
}

const defaultRoute = { provider: 'test', model: 'base' }

function recordingMock(options = {}) {
  const gate = options.gate ?? Promise.withResolvers()
  const requests = []
  const inner = createCliMock({ ...options, gate: gate.promise })
  const cliMock = { id: 'mock', kind: 'cli-mock',
    async invoke(request, signal) { requests.push(request); return inner.invoke(request, signal) } }
  return { cliMock, gate, requests }
}

async function waitFor(check, label = 'condition', timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = check()
    if (value) return value
    if (Date.now() > deadline) throw new Error('Timed out waiting for ' + label)
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}

test('headless waits through a worker and the verifier it launches before the coordinator goes idle', async t => {
  const worker = recordingMock(), verifier = recordingMock()
  const f = fixture(t, { headless: true, cliMock: {
    invoke: (request, signal) => (request.role === 'worker' ? worker : verifier).cliMock.invoke(request, signal),
  } })
  f.rt.agentStatus(f.root, 'running')
  await f.publish(plan(f.read(), {
    workers: [{ name: 'writer', brief: 'Read seed.txt.', route: { executor: 'codex' } }],
    verifier_route: { executor: 'codex' },
  }, defaultRoute))
  let stopped = false
  const join = f.rt.waitForCliRuns(f.root, new AbortController().signal).then(() => { stopped = true })
  worker.gate.resolve()
  await waitFor(() => verifier.requests.length === 1, 'CLI review')
  assert.equal(stopped, false)
  verifier.gate.resolve()
  await join
  assert.equal(f.rt.cliRuns.size, 0)
  assert.equal(byName(f.read(), 'writer').verdict, 'pass')
  assert.match(f.coordinatorInbox.at(-1).content.map(block => block.text).join('\n'), /\[pass\]/)
})

test('aborting a headless turn releases the wait without cancelling a shared run', async t => {
  const { cliMock, gate } = recordingMock()
  const f = fixture(t, { headless: true, cliMock })
  await f.publish(plan(f.read(), { workers: [
    { name: 'reader', brief: 'Read seed.txt.', route: { executor: 'codex' } },
  ] }, defaultRoute))
  const controller = new AbortController()
  const join = f.rt.waitForCliRuns(f.root, controller.signal)
  controller.abort()
  await assert.rejects(join, { name: 'AbortError' })
  assert.equal(f.rt.cliRuns.size, 1)
  gate.resolve()
  await f.rt.waitForCliRuns(f.root, new AbortController().signal)
  assert.ok(byName(f.read(), 'reader').report > 0)
})

test('a CLI worker runs only the mock, writes a real report, returns to waiting and wakes its DSH verifier', { timeout: 10000 }, async t => {
  const { cliMock, gate, requests } = recordingMock()
  const f = fixture(t, { cliMock })
  await f.publish(plan(f.read(), { workers: [
    { name: 'cli-worker', brief: 'Produce the mock report for the round.', owns: ['src/demo.js'], route: { executor: 'codex' } },
  ] }, defaultRoute, 'inherited'))

  const worker = byName(f.read(), 'cli-worker')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].executor, 'codex')
  assert.equal(requests[0].role, 'worker')
  assert.equal(requests[0].permission, 'workspace-write')
  assert.match(requests[0].prompt, /Produce the mock report for the round\./)
  assert.match(requests[0].prompt, /@cli-worker/)
  assert.match(requests[0].prompt, /```json/)
  assert.equal(byName(f.read(), 'cli-worker').state, 'working')
  assert.equal(byName(f.read(), 'cli-worker').started, true)
  assert.equal(f.starts.length, 0, 'no DSH child activation while only the CLI worker is dispatched')
  assert.equal(f.sent.length, 0, 'CLI members never receive subagents.sendMessage')
  assert.equal(f.rt.cliRuns instanceof Map, true)
  const run = f.rt.cliRuns.get(worker.id)
  assert.ok(run, 'the mock run is tracked as a CLI run, not a DSH child')

  gate.resolve()
  await run.promise
  await waitFor(() => byName(f.read(), 'cli-worker').report > 0, 'mock report on the board')
  const board = f.read()
  const post = board.posts.find(item => item.kind === 'report' && item.from === 'cli-worker')
  assert.ok(post, 'a real report post was written through board.report()')
  assert.deepEqual(post.to, ['verifier'])
  assert.equal(post.fact.type, 'report')
  assert.equal(post.fact.briefNo, worker.briefNo)
  assert.equal(post.fact.mock, true, 'a run whose result is mock:true is marked as mock even under the codex route')
  assert.match(post.text, /\[mock-cli\]\[codex\]/, 'the report body carries the explicit mock marker')
  assert.match(post.fact.changes, /no files changed/i)
  assert.equal(post.fact.checks.length, 1)
  assert.equal(post.fact.checks[0].result, 'not_run')
  assert.match(post.fact.notRun, /mock/i)
  const reported = byName(f.read(), 'cli-worker')
  assert.equal(reported.state, 'waiting')
  assert.equal(reported.report, post.no)
  assert.equal(reported.verdict, 'pending')

  // The report wakes the DSH verifier through the existing deliver path (spawn provider),
  // and never activates the CLI member as a DSH child.
  assert.equal(f.starts.length, 1)
  assert.equal(f.starts[0].provider, 'spawn')
  assert.equal(f.starts[0].childId, byName(f.read(), 'verifier').id)
  assert.equal(f.starts.some(spec => spec.childId === worker.id), false)

  // Independent verification then closes the round (finish/FC flow).
  const verifier = byName(f.read(), 'verifier')
  await f.publish(review(f.read(), verifier, {
    worker: 'cli-worker', report: post.no, verdict: 'pass',
    evidence: 'Checked the mock report and its board record.',
    residualRisk: 'Mock evidence only: no real code or command was verified.',
    verification: [{ claim: 'The pending report is on the board', method: 'inspect',
      observed: 'report post #' + post.no + ' is pending for @cli-worker', outcome: 'confirmed' }],
  }))
  assert.equal(byName(f.read(), 'cli-worker').verdict, 'pass')
  f.rt.close(f.root, f.read(), finish(f.read(), 'Mock CLI worker delivered and verified.'))
  assert.equal(f.read().phase, 'complete')
})

test('a CLI verifier is woken by a DSH worker report, records a mock pass review and wakes the coordinator', { timeout: 10000 }, async t => {
  const { cliMock, gate, requests } = recordingMock()
  const f = fixture(t, { cliMock })
  await f.publish(plan(f.read(), {
    workers: [{ name: 'dsh-worker', brief: 'Implement the change.', route: { provider: 'test', model: 'base' } }],
    verifier_route: { executor: 'agy' },
  }, defaultRoute, 'inherited'))

  const worker = byName(f.read(), 'dsh-worker')
  assert.equal(f.starts.length, 1, 'the DSH worker still activates through the spawn provider')
  assert.equal(f.starts[0].childId, worker.id)
  assert.deepEqual(f.starts[0].agentOptions, { provider: 'test', model: 'base' })
  assert.equal(requests.length, 0, 'no CLI run before the verifier has a report to review')

  await f.publish(report(f.read(), worker, 'Implemented and self-tested the change.', worker.briefNo, {
    changes: 'Modified src/demo.js only.', checks: [{ command: 'npm test', result: 'pass', output: 'exit 0' }],
  }))
  const reportPost = f.read().posts.find(item => item.kind === 'report' && item.from === 'dsh-worker')
  assert.ok(reportPost)
  const verifier = byName(f.read(), 'verifier')
  await waitFor(() => requests.length === 1, 'CLI verifier mock request')
  assert.equal(requests[0].executor, 'agy')
  assert.equal(requests[0].role, 'verifier')
  assert.match(requests[0].prompt, /verifier/)
  assert.match(requests[0].prompt, /"type":"review"/)
  assert.equal(byName(f.read(), 'verifier').state, 'working')
  assert.equal(f.starts.length, 1, 'the CLI verifier must not start a DSH child')
  const run = f.rt.cliRuns.get(verifier.id)
  assert.ok(run)
  const inboxBefore = f.coordinatorInbox.length

  gate.resolve()
  await run.promise
  await waitFor(() => f.coordinatorInbox.length > inboxBefore, 'coordinator wakeup')
  const board = f.read()
  const post = board.posts.find(item => item.kind === 'review' && item.from === 'verifier')
  assert.ok(post, 'a real review post was written through board.review()')
  assert.deepEqual(post.to, ['coordinator'])
  assert.equal(post.fact.type, 'review')
  assert.equal(post.fact.verdict, 'pass')
  assert.equal(post.fact.workerName, 'dsh-worker')
  assert.equal(post.fact.reportNo, reportPost.no)
  assert.equal(post.fact.verification.length, 1)
  assert.equal(post.fact.verification[0].outcome, 'confirmed')
  assert.ok(post.fact.residualRisk.length >= 8)
  assert.equal(post.fact.mock, true, 'the agy mock verifier review is marked as mock')
  assert.match(post.text, /\[mock-cli\]\[agy\]/)
  assert.equal(byName(f.read(), 'dsh-worker').verdict, 'pass')
  assert.equal(byName(f.read(), 'verifier').state, 'waiting')

  const wake = f.coordinatorInbox.at(-1)
  const wakeText = wake.content.map(block => block.text).join('\n')
  assert.match(wakeText, /\[mock-cli\]\[agy\]/)
  assert.match(wakeText, /\[pass\]/)

  f.rt.close(f.root, f.read(), finish(f.read(), 'Verified mock review recorded.'))
  assert.equal(f.read().phase, 'complete')
})

test('real codex, grok and opencode CLI results (mock:false) write no mock marker on report or review', { timeout: 15000 }, async t => {
  for (const [workerExecutor, verifierExecutor] of [['codex', 'grok'], ['grok', 'codex'], ['codex', 'codex'], ['grok', 'grok'], ['opencode', 'codex'], ['codex', 'opencode'], ['opencode', 'opencode']]) {
    const inner = createCliMock({ result: 'success' })
    const cliMock = { id: 'mock', async invoke(request, signal) {
      return { ...(await inner.invoke(request, signal)), mock: false }
    } }
    const f = fixture(t, { cliMock })
    await f.publish(plan(f.read(), {
      workers: [{ name: 'cli-worker', brief: 'Do the CLI work.', route: { executor: workerExecutor } }],
      verifier_route: { executor: verifierExecutor },
    }, defaultRoute, 'inherited'))
    const reportPost = await waitFor(() => f.read().posts.find(item => item.kind === 'report' && item.fact?.type === 'report'), 'real report')
    assert.equal('mock' in reportPost.fact, false, `${workerExecutor} real worker report must not be marked mock`)
    const reviewPost = await waitFor(() => f.read().posts.find(item => item.kind === 'review' && item.fact?.type === 'review'), 'real review')
    assert.equal('mock' in reviewPost.fact, false, `${verifierExecutor} real verifier review must not be marked mock`)
    assert.equal(byName(f.read(), 'cli-worker').verdict, 'pass')
  }
})

test('CLI worker report without changes/checks/notRun is rejected before writing and pauses the member', { timeout: 5000 }, async t => {
  const cliMock = { id: 'mock', async invoke(request) {
    return { ok: true, mock: false, finalText: '```json\n' + JSON.stringify({
      type: 'report', brief: request.member.briefNo, evidence: 'only evidence',
    }) + '\n```' }
  } }
  const f = fixture(t, { cliMock })
  await f.publish(plan(f.read(), { workers: [
    { name: 'cli-worker', brief: 'Report with evidence fields.', route: { executor: 'codex' } },
  ] }, defaultRoute, 'inherited'))
  const worker = byName(f.read(), 'cli-worker')
  const run = f.rt.cliRuns.get(worker.id)
  assert.ok(run, 'CLI run tracked')
  await run.promise
  await waitFor(() => byName(f.read(), 'cli-worker').state === 'paused', 'paused after report evidence rejection')
  assert.equal(f.read().posts.some(post => post.kind === 'report'), false, 'no report post is written')
  assert.match(byName(f.read(), 'cli-worker').fault, /requires at least one non-empty field among changes, checks, or notRun/)
})

test('CLI verifier cannot satisfy acceptance coverage with an inspect-only entry', { timeout: 5000 }, async t => {
  let calls = 0
  const cliMock = { id: 'mock', async invoke(request) {
    calls += 1
    const worker = request.board.members.find(member => member.name === 'author')
    const payload = {
      type: 'review', worker: 'author', report: worker.report, verdict: 'pass',
      evidence: 'Inspected the declared command.',
      verification: [{ claim: 'Acceptance command inspected', method: 'inspect', command: 'npm test',
        observed: 'Saw the command in the brief.', outcome: 'confirmed' }],
      residualRisk: 'No real command was re-run.',
    }
    return { ok: true, mock: false, finalText: '```json\n' + JSON.stringify(payload) + '\n```' }
  } }
  const f = fixture(t, { cliMock })
  await f.publish(plan(f.read(), {
    workers: [{ name: 'author', brief: 'Build the parser.', acceptance: [{ command: 'npm test', expect: 'exit 0' }] }],
    verifier_route: { executor: 'codex' },
  }, defaultRoute, 'inherited'))
  const author = byName(f.read(), 'author')
  f.rt.change(f.root, f.read().id, report(f.read(), author, 'Build done.', author.briefNo, { changes: 'Built parser.' }))
  await f.rt.deliver(f.root, f.read().id)
  assert.equal(calls, 1)
  const run = f.rt.cliRuns.get(byName(f.read(), 'verifier').id)
  assert.ok(run, 'CLI verifier run tracked')
  await run.promise
  await waitFor(() => byName(f.read(), 'verifier').state === 'paused', 'verifier paused after coverage failure')
  assert.equal(f.read().posts.some(post => post.kind === 'review'), false, 'no review post is written')
  assert.match(byName(f.read(), 'verifier').fault, /must cover every declared acceptance command/)
})

test('failed, timed-out, crashed and invalid CLI mock runs pause the member with a system notice and never forge a report', { timeout: 15000 }, async t => {
  for (const mode of ['fail', 'timeout', 'throw', 'invalid-json', 'schema-error', 'empty']) {
    const f = fixture(t, { cliMock: createCliMock({ result: mode }) })
    await f.publish(plan(f.read(), { workers: [
      { name: 'cli-worker', brief: 'Run the mock failure path.', route: { executor: 'codex' } },
    ] }, defaultRoute, 'inherited'))
    const worker = byName(f.read(), 'cli-worker')
    const run = f.rt.cliRuns.get(worker.id)
    assert.ok(run, mode + ': run tracked')
    await run.promise
    await waitFor(() => byName(f.read(), 'cli-worker').state === 'paused', mode + ' paused state')
    const board = f.read()
    const member = byName(board, 'cli-worker')
    assert.match(member.fault, /^CLI codex \(mock\) /, mode + ': fault names the mock executor')
    assert.equal(board.posts.some(post => post.kind === 'report'), false, mode + ': no report forged')
    const notice = board.posts.find(post => post.kind === 'notice' && post.from === 'system' && post.text.includes('@cli-worker paused:'))
    assert.ok(notice, mode + ': system notice present')
    assert.match(notice.text, /no report or review was created/, mode + ': notice says nothing was written')
    assert.equal(f.starts.length, 0, mode + ': no DSH child activation')
    if (mode === 'fail') {
      assert.match(member.fault, /exit code 2/)
      assert.match(notice.text, /\[mock-cli\] deterministic simulated failure/)
    }
    if (mode === 'throw') assert.match(member.fault, /crashed before producing a result/)
    if (mode === 'schema-error') assert.match(member.fault, /evidence requires a non-empty string/)
    if (mode === 'timeout') assert.match(member.fault, /timed out/)
  }
})

test('a mock report for a stale brief is rejected before writing and pauses the member', { timeout: 5000 }, async t => {
  let calls = 0
  const cliMock = { id: 'mock', async invoke(request) {
    calls += 1
    const payload = mockReportFor(request.member, request.executor)
    payload.brief = payload.brief + 1
    return { ok: true, mock: true, finalText: '```json\n' + JSON.stringify(payload) + '\n```' }
  } }
  const f = fixture(t, { cliMock })
  await f.publish(plan(f.read(), { workers: [
    { name: 'cli-worker', brief: 'Report against the current brief.', route: { executor: 'codex' } },
  ] }, defaultRoute, 'inherited'))
  const worker = byName(f.read(), 'cli-worker')
  await f.rt.cliRuns.get(worker.id).promise
  await waitFor(() => byName(f.read(), 'cli-worker').state === 'paused', 'stale brief rejection')
  assert.equal(calls, 1)
  assert.equal(f.read().posts.some(post => post.kind === 'report'), false, 'no report may be written from a stale result')
  const member = byName(f.read(), 'cli-worker')
  assert.match(member.fault, /produced no valid result JSON/)
  assert.match(member.fault, /not the current brief/)
  assert.ok(f.read().posts.some(post => post.kind === 'notice' && post.from === 'system' && post.text.includes('@cli-worker paused:')))
})

test('removing a CLI member aborts its in-flight mock, ignores late output and never calls native interrupt', { timeout: 5000 }, async t => {
  const { cliMock, gate } = recordingMock()
  const f = fixture(t, { cliMock })
  await f.publish(plan(f.read(), { workers: [
    { name: 'cli-worker', brief: 'Cancel this mock run.', route: { executor: 'agy' } },
  ] }, defaultRoute, 'inherited'))
  const worker = byName(f.read(), 'cli-worker')
  const run = f.rt.cliRuns.get(worker.id)
  assert.ok(run)

  await f.rt.remove(f.root, f.read(), 'cli-worker')
  assert.equal(byName(f.read(), 'cli-worker').state, 'killed')
  gate.resolve()
  await run.promise
  assert.equal(f.read().posts.some(post => post.kind === 'report'), false, 'late mock output must not write after removal')
  assert.deepEqual(f.interrupts, [], 'no ctx.subagents.interrupt for a CLI member')
  assert.equal(f.starts.length, 0)
  assert.equal(f.rt.cliRuns.has(worker.id), false)
})

test('closing/stopping the round and disposing the runtime abort in-flight CLI mocks without native interrupts', { timeout: 5000 }, async t => {
  const first = recordingMock()
  const f = fixture(t, { cliMock: first.cliMock })
  await f.publish(plan(f.read(), { workers: [
    { name: 'cli-worker', brief: 'Stop while the mock runs.', route: { executor: 'codex' } },
  ] }, defaultRoute, 'inherited'))
  const worker = byName(f.read(), 'cli-worker')
  const run = f.rt.cliRuns.get(worker.id)
  f.rt.close(f.root, f.read(), { phase: 'stopped', posts: [note('user', [], 'finish', 'stopped by test')] })
  first.gate.resolve()
  await run.promise
  assert.equal(byName(f.read(), 'cli-worker').state, 'killed')
  assert.equal(f.read().posts.some(post => post.kind === 'report'), false)
  assert.equal(f.interrupts.includes(worker.id), false, 'close must not call native interrupt for the CLI member')

  const second = recordingMock()
  const g = fixture(t, { cliMock: second.cliMock })
  await g.publish(plan(g.read(), { workers: [
    { name: 'cli-worker', brief: 'Dispose while the mock runs.', route: { executor: 'agy' } },
  ] }, defaultRoute, 'inherited'))
  const pending = g.rt.cliRuns.get(byName(g.read(), 'cli-worker').id)
  await g.rt.dispose()
  second.gate.resolve()
  await pending.promise
  assert.equal(g.read().posts.some(post => post.kind === 'report'), false, 'disposed runtime writes nothing when the mock settles late')
  assert.deepEqual(g.interrupts, [])
})

test('host restart parks lost CLI runs with guidance, never retries or interrupts them, and recoverMember refuses in-place recovery', { timeout: 8000 }, async t => {
  const { cliMock, gate, requests } = recordingMock()
  const f = fixture(t, { cliMock })
  await f.publish(plan(f.read(), { workers: [
    { name: 'cli-worker', brief: 'Survive a host restart?', route: { executor: 'codex' } },
  ] }, defaultRoute, 'inherited'))
  const worker = byName(f.read(), 'cli-worker')
  assert.equal(worker.state, 'working')
  const run = f.rt.cliRuns.get(worker.id)
  assert.ok(run)

  // Simulate a Host restart: a fresh runtime over the same persisted projection has no in-memory CLI runs.
  const restarted = new SwarmRuntime(f.ctx, { stateOf: () => f.getState() }, 60_000, f.write, () => f.getConfig(), { cliMock })
  t.after(() => restarted.dispose())
  restarted.restore(f.root)
  await waitFor(() => byName(f.read(), 'cli-worker').state === 'paused', 'restart parks the CLI member')
  const parked = byName(f.read(), 'cli-worker')
  assert.match(parked.fault, /lost when Whale Pod restarted and cannot be resumed/)
  const notice = f.read().posts.find(post => post.kind === 'notice' && post.from === 'system' && post.text.includes('@cli-worker paused:'))
  assert.ok(notice)
  assert.match(notice.text, /lost when Whale Pod restarted/)
  assert.equal(requests.length, 1, 'restart must not auto-retry the CLI run')
  assert.deepEqual(f.interrupts, [], 'restart recovery must not interrupt a native child for a CLI member')
  assert.equal(f.starts.length, 0)

  const ticket = recoveryTicket(parked, pendingForMember(f.read(), parked))
  await assert.rejects(restarted.recoverMember(f.root, f.read(), parked, ticket),
    /cannot be resumed in place[\s\S]*dsh executor/)

  // A second restore keeps the CLI member parked: paused CLI work is never auto-resumed.
  restarted.restore(f.root)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(byName(f.read(), 'cli-worker').state, 'paused')
  assert.equal(requests.length, 1)

  // The original in-flight mock is no longer allowed to write to the parked member.
  gate.resolve()
  await run.promise
  assert.equal(f.read().posts.some(post => post.kind === 'report'), false)
})

test('a fresh directed post wakes a paused CLI member for a new one-shot mock run', { timeout: 8000 }, async t => {
  const good = createCliMock({ result: 'success' })
  let calls = 0
  const cliMock = { id: 'mock', async invoke(request, signal) {
    calls += 1
    if (calls === 1) return { ok: false, mock: true, exitCode: 1, timedOut: false, stderr: '[mock-cli] first attempt fails' }
    return good.invoke(request, signal)
  } }
  const f = fixture(t, { cliMock })
  await f.publish(plan(f.read(), { workers: [
    { name: 'cli-worker', brief: 'Retry me after a failure.', route: { executor: 'codex' } },
  ] }, defaultRoute, 'inherited'))
  const worker = byName(f.read(), 'cli-worker')
  await f.rt.cliRuns.get(worker.id).promise
  await waitFor(() => byName(f.read(), 'cli-worker').state === 'paused', 'first attempt paused')
  assert.equal(calls, 1)

  await f.publish(message(f.read(), 'user', '@cli-worker Retry the existing assignment now.'))
  await waitFor(() => byName(f.read(), 'cli-worker').report > 0, 'second mock report')
  const board = f.read()
  assert.equal(calls, 2)
  assert.equal(byName(board, 'cli-worker').state, 'waiting')
  assert.equal(board.posts.filter(post => post.kind === 'report' && post.from === 'cli-worker').length, 1)
  assert.equal(f.starts.filter(spec => spec.childId === worker.id).length, 0)
})

test('unsupported CLI paths are rejected explicitly: private messages, model switching, isolated worktrees and narrator CLI', { timeout: 8000 }, async t => {
  const { cliMock, gate } = recordingMock()
  const f = fixture(t, { cliMock })
  await f.publish(plan(f.read(), { workers: [
    { name: 'cli-worker', brief: 'Reject unsupported operations.', route: { executor: 'codex' } },
  ] }, defaultRoute, 'inherited'))
  const worker = byName(f.read(), 'cli-worker')
  const signal = new AbortController().signal

  await assert.rejects(f.rt.promptMember(f.root, worker, 'ping', signal), /CLI members do not support private messages/)
  await assert.rejects(switchModel(f.rt, f.root, f.read(), 'cli-worker', { provider: 'test', model: 'fast' }, signal, false),
    /CLI members cannot switch models/)
  const dshMember = byName(f.read(), 'verifier')
  await assert.rejects(switchModel(f.rt, f.root, f.read(), dshMember.name, { executor: 'codex' }, signal, false),
    /Switching a member to a CLI executor is not supported/)

  const tell = await command(f.rt, () => f.getConfig(), { agent: f.root, rawInput: 'tell @cli-worker ping', signal })
  assert.equal(tell.kind, 'error')
  assert.match(tell.text, /CLI members do not support private messages/)
  const model = await command(f.rt, () => f.getConfig(), { agent: f.root, rawInput: 'model @cli-worker test fast', signal })
  assert.equal(model.kind, 'error')
  assert.match(model.text, /CLI members cannot switch models/)
  assert.equal(f.prompts.length, 0, 'no subagents.prompt for CLI tell')
  assert.equal(f.sent.length, 0)

  const board = f.read()
  const isolatedDelta = plan(board, { workers: [
    { name: 'iso-cli', brief: 'Isolated CLI attempt.', isolated: true, route: { executor: 'codex' } },
  ] }, defaultRoute, 'inherited')
  assert.throws(() => f.rt.validateAssignments(board, isolatedDelta), /CLI members do not support isolated worktrees/)
  await assert.rejects(f.rt.validateRoute(f.root, { executor: 'codex' }, signal), /Only worker, verifier and auditor can use a CLI executor/)
  await assert.rejects(f.rt.validateMemberRoute(f.root, { executor: 'codex', provider: 'test', model: 'base' }, signal),
    /executor=codex cannot be combined with provider\/model\/reasoningEffort/)
  await assert.rejects(f.rt.validateMemberRoute(f.root, { executor: 'gpt' }, signal), /Unknown CLI executor "gpt"/)
  const narrator = f.read().members.find(member => member.role === 'verifier')
  assert.equal(narrator.name, 'verifier')
  gate.resolve()
  await f.rt.cliRuns.get(worker.id).promise
})

test('a CLI auditor report is accepted without a verifier and the round can be finished', { timeout: 8000 }, async t => {
  const { cliMock, gate, requests } = recordingMock()
  const f = fixture(t, { cliMock })
  await f.publish(plan(f.read(), { workers: [
    { name: 'cli-aud', role: 'auditor', brief: 'Audit the release independently.', route: { executor: 'agy' } },
  ] }, defaultRoute, 'inherited'))
  const auditor = byName(f.read(), 'cli-aud')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].role, 'auditor')
  assert.equal(requests[0].executor, 'agy')
  assert.equal(byName(f.read(), 'cli-aud').state, 'working')
  const run = f.rt.cliRuns.get(auditor.id)
  gate.resolve()
  await run.promise
  const board = f.read()
  const post = board.posts.find(item => item.kind === 'report' && item.from === 'cli-aud')
  assert.ok(post, 'the auditor submitted a real report')
  assert.deepEqual(post.to, ['coordinator'])
  assert.equal(post.fact.type, 'report')
  assert.equal(post.fact.briefNo, auditor.briefNo)
  assert.match(post.text, /\[mock-cli\]\[agy\]/)
  assert.equal(board.members.some(member => member.role === 'verifier'), false, 'an auditor needs no verifier')
  assert.equal(byName(board, 'cli-aud').state, 'waiting')
  f.rt.close(f.root, f.read(), finish(f.read(), 'Auditor report recorded; no verifier needed.'))
  assert.equal(f.read().phase, 'complete')
})

test('members without an executor keep the DSH spawn path and never invoke the CLI mock', async t => {
  const requests = []
  const cliMock = { id: 'mock', async invoke(request) { requests.push(request); return { ok: true, finalText: '' } } }
  const f = fixture(t, { cliMock })
  await f.publish(plan(f.read(), { workers: [
    { name: 'dsh-worker', brief: 'Plain DSH work.' },
  ] }, defaultRoute, 'inherited'))
  assert.equal(f.starts.length, 1)
  assert.equal(f.starts[0].provider, 'spawn')
  assert.equal(f.starts[0].childId, byName(f.read(), 'dsh-worker').id)
  assert.equal(f.starts[0].delivery, 'caller')
  assert.equal(requests.length, 0, 'the CLI mock is never invoked for DSH members')
  assert.equal(f.rt.cliRuns.size, 0)
  assert.equal(byName(f.read(), 'dsh-worker').state, 'waiting')
})

test('a one-shot verifier consumes simultaneous pending reports in order, using each worker directory', async t => {
  const { cliMock, gate, requests } = recordingMock()
  const f = fixture(t, { cliMock, config: { cliPermission: 'read-only', cliTimeoutMs: 4500 } })
  f.ctx.get = key => key === 'workingDirectory' ? { get: () => process.cwd() } : undefined
  await f.publish(plan(f.read(), {
    workers: ['one', 'two'].map(name => ({ name, brief: 'Check ' + name, cwd: name })),
    verifier_route: { executor: 'codex' },
  }, defaultRoute))
  for (const name of ['one', 'two']) {
    const w = byName(f.read(), name)
    f.rt.change(f.root, f.read().id, report(f.read(), w, 'Checked ' + name, w.briefNo))
  }
  await f.rt.deliver(f.root, f.read().id)
  assert.equal(requests.length, 1)
  assert.match(requests[0].prompt, /Review only worker "one"/)
  assert.doesNotMatch(requests[0].prompt, /Checked two/)
  assert.equal(requests[0].permission, 'read-only')
  assert.equal(requests[0].timeoutMs, 4500)
  gate.resolve()
  await waitFor(() => f.read().posts.filter(post => post.kind === 'review').length === 2)
  assert.equal(requests.length, 2)
  assert.match(requests[1].prompt, /Review only worker "two"/)
  assert.deepEqual(requests.map(r => r.cwd), [resolve('one'), resolve('two')])
  assert.deepEqual(f.read().members.filter(m => m.role === 'worker').map(m => m.verdict), ['pass','pass'])
})

test('diagnostics redact tokens and do not publish raw CLI output', async t => {
  const f = fixture(t, { cliMock: { async invoke() {
    return { ok: false, exitCode: 3, stdout: 'sensitive prompt', stderr: 'Authorization: Bearer abcde OPENAI_API_KEY=secret42 sk-othersecret' }
  } } })
  await f.publish(plan(f.read(), { workers: [{ name: 'bad', brief: 'Fail', route: { executor: 'codex' } }] }, defaultRoute))
  await waitFor(() => byName(f.read(), 'bad').state === 'paused')
  assert.match(byName(f.read(), 'bad').fault, /redacted/)
  assert.doesNotMatch(JSON.stringify(f.read()), /abcde|secret42|othersecret|sensitive prompt/)
})

test('CLI verifier retries and replacements receive the original pending evidence', async t => {
  for (const action of ['retry', 'replace']) {
    const requests = []
    const mock = createCliMock()
    const f = fixture(t, { cliMock: { async invoke(request, signal) {
      requests.push(request)
      if (requests.length === 1) return { ok: false, exitCode: 1, stderr: 'failed' }
      return mock.invoke(request, signal)
    } } })
    await f.publish(plan(f.read(), {
      workers: [{ name: 'author', brief: 'Do the work' }],
      verifier_route: { executor: 'grok' },
    }, defaultRoute))
    const author = byName(f.read(), 'author')
    await f.publish(report(f.read(), author, 'original evidence', author.briefNo))
    await waitFor(() => byName(f.read(), 'verifier').state === 'paused')
    const first = byName(f.read(), 'verifier')
    await f.publish(action === 'retry'
      ? { posts: [note('coordinator', [first.name], 'post', 'Retry please')] }
      : retire(f.read(), first))
    await waitFor(() => byName(f.read(), 'author').verdict === 'pass', action)
    assert.equal(requests.length, 2)
    assert.match(requests[1].prompt, /original evidence/)
    assert.equal(requests[1].member.name, action === 'retry' ? 'verifier' : 'verifier-2')
  }
})

test('configured proposals retain per-member CLI choices through real assignment and replay', async t => {
  const { cliMock, gate, requests } = recordingMock()
  const workers = [
    { name: 'alpha', executor: 'codex', cliModel: 'sol', cliReasoningEffort: 'low' },
    { name: 'beta', executor: 'codex', cliModel: 'luna', cliReasoningEffort: 'medium' },
    { name: 'gamma', executor: 'codex' },
  ]
  const { rt, ctx, read, root, getConfig } = fixture(t, { cliMock, config: {
    rules: [{ id: 'models', name: 'Models', keywords: ['models'], workers: workers.map(w => ({ ...w, brief: w.name })) }],
  } })
  rt.close(root, read(), { phase: 'stopped' })
  const tools = new Map()
  ctx.tools = { get() {}, register(tool) { tools.set(tool.name, tool) }, guard() {} }
  ctx.systemPrompt = { section() {}, getSectionOrder() { return 10 } }
  registerSwarmTools(ctx, rt)
  await rt.startConfigured(root, 'Check models', [], getConfig())
  const proposal = read().posts.find(post => post.cliCandidates)
  assert.equal(proposal.cliCandidates.length, workers.length)
  assert.match(proposal.text, /"cliModel":"sol"/)
  assert.equal(requests.length, 0, 'a proposal alone never runs a CLI')
  await tools.get('swarm_assign').execute({ verify: 'self', no_repo_reason: 'Only testing the mock runner.',
    workers: workers.map(({ name }) => ({ name, brief: 'Check ' + name, owns: [name + '.txt'] })),
  }, { agent: root, signal: new AbortController().signal })
  await waitFor(() => requests.length === workers.length)
  for (const { name, ...route } of workers) {
    const request = requests.find(item => item.member.name === name)
    assert.deepEqual(byName(read(), name).route, route)
    for (const key of ['executor', 'cliModel', 'cliReasoningEffort']) assert.equal(request[key], route[key])
  }
  gate.resolve()
  await waitFor(() => workers.every(w => byName(read(), w.name).report))
})
