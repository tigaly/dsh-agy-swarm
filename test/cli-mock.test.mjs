import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CLI_MOCK_MARKER, CliResultError, assertCliAvailable, assertCliRouteShape, cliExecutorOf, createCliMock,
  isCliExecutor, isCliRoute, mockReportFor, mockReviewFor, normalizeMemberRoute, parseCliResult,
} from '../src/cli-mock.js'

const verifierBoard = () => ({
  objective: 'Verify the parser',
  members: [
    { id: 'v', name: 'verifier', role: 'verifier', state: 'waiting', reviewer: 'coordinator', briefNo: 2, report: 0, verdict: 'pending' },
    { id: 'w', name: 'docs', role: 'worker', state: 'waiting', reviewer: 'verifier', briefNo: 3, report: 5, verdict: 'pending' },
  ],
  posts: [],
})

test('route helpers accept only the frozen CLI route shape and keep DSH routes untouched', () => {
  assert.equal(isCliExecutor('codex'), true)
  assert.equal(isCliExecutor('agy'), true)
  assert.equal(isCliExecutor('grok'), true)
  assert.equal(isCliExecutor('opencode'), true)
  assert.equal(isCliExecutor('Codex'), false, 'executor ids are case-sensitive')
  assert.equal(isCliExecutor('dsh'), false)
  assert.equal(isCliRoute({ executor: 'codex' }), true)
  assert.equal(isCliRoute({ provider: 'test', model: 'base' }), false, 'absent executor is the legacy DSH path')
  assert.equal(isCliRoute({ executor: 'dsh', provider: 'test', model: 'base' }), false, 'explicit dsh is DSH')
  assert.equal(cliExecutorOf({ executor: 'agy' }), 'agy')
  assert.equal(cliExecutorOf({ provider: 'test', model: 'base' }), null)

  assert.deepEqual(normalizeMemberRoute({ executor: 'codex' }), { executor: 'codex' })
  assert.deepEqual(normalizeMemberRoute({ executor: 'agy', provider: '', model: '' }), { executor: 'agy' }, 'empty DSH fields are dropped from a CLI route')
  assert.deepEqual(normalizeMemberRoute({ provider: 'test', model: 'fast', reasoningEffort: 'high' }),
    { provider: 'test', model: 'fast', reasoningEffort: 'high' })
  assert.deepEqual(normalizeMemberRoute({ executor: 'dsh', provider: 'test', model: 'fast' }),
    { provider: 'test', model: 'fast' }, 'explicit DSH marker is stripped before persisting')
  assert.deepEqual(normalizeMemberRoute({ provider: 'test', model: 'fast', reasoningEffort: '' }),
    { provider: 'test', model: 'fast' }, 'empty effort is omitted like the legacy schema')

  assert.throws(() => normalizeMemberRoute({ executor: 'codex', provider: 'test', model: 'base' }),
    /executor=codex cannot be combined with provider\/model\/reasoningEffort/)
  assert.throws(() => normalizeMemberRoute({ executor: 'codex', reasoningEffort: 'high' }),
    /executor=codex cannot be combined with provider\/model\/reasoningEffort/)
  assert.throws(() => normalizeMemberRoute({ executor: 'gpt' }), /Unknown CLI executor "gpt"/)
  assert.throws(() => normalizeMemberRoute({ executor: 'Codex' }), /Unknown CLI executor "Codex"/)
  assert.throws(() => normalizeMemberRoute({ reasoningEffort: 'high' }), /reasoningEffort requires an explicit provider and model/)
  assert.throws(() => normalizeMemberRoute({}), /Supply provider and model for a DSH route/)

  assert.equal(assertCliRouteShape({ executor: 'codex' }), 'codex')
  assert.throws(() => assertCliRouteShape({ executor: 'agy', provider: 'x' }), /cannot be combined/)
  assert.throws(() => assertCliRouteShape(null), /must be an object/)
  assert.deepEqual(assertCliAvailable('codex'), { executor: 'codex', available: true, mock: false })
  assert.deepEqual(assertCliAvailable('grok'), { executor: 'grok', available: true, mock: false })
  assert.deepEqual(assertCliAvailable('opencode'), { executor: 'opencode', available: true, mock: false })
  assert.throws(() => assertCliAvailable('nope'), /Unknown CLI executor/)
  assert.deepEqual(normalizeMemberRoute({ executor: 'opencode', cliModel: 'provider/model#high' }),
    { executor: 'opencode', cliModel: 'provider/model#high' })
})

test('mock worker success is asynchronous, clearly marked and parses into a valid report contract', async () => {
  const mock = createCliMock({ delayMs: 15 })
  const member = { name: 'cli-worker', role: 'worker', brief: 'Do the mock work', briefNo: 4, state: 'working' }
  let settled = false
  const pending = mock.invoke({ executor: 'codex', role: 'worker', member, board: { members: [member] }, prompt: 'p' }, new AbortController().signal)
  pending.then(() => { settled = true })
  assert.equal(settled, false, 'invoke must not resolve synchronously')
  const result = await pending
  assert.equal(result.ok, true)
  assert.equal(result.mock, true)
  assert.equal(result.executor, 'codex')
  assert.equal(result.exitCode, 0)
  assert.equal(result.timedOut, false)
  assert.match(result.finalText, new RegExp(CLI_MOCK_MARKER.replace(/[[\]]/g, '\\$&') + '\\[codex\\]'))
  assert.match(result.finalText, /```json/)
  assert.ok(result.durationMs >= 0)

  const contract = parseCliResult(result.finalText, { role: 'worker', member })
  assert.equal(contract.type, 'report')
  assert.equal(contract.brief, 4)
  assert.match(contract.evidence, /\[mock-cli\]\[codex\]/)
  assert.match(contract.evidence, /No real CLI process ran/)
  assert.match(contract.changes, /no files changed/i)
  assert.equal(contract.checks.length, 1)
  assert.equal(contract.checks[0].result, 'not_run', 'mock checks must never claim a real pass')
  assert.match(contract.notRun, /mock/i)
})

test('mock verifier success targets the pending report of its assignee and produces a pass with evidence', async () => {
  const mock = createCliMock({ result: 'success' })
  const board = verifierBoard()
  const verifier = board.members[0]
  verifier.state = 'working'
  const result = await mock.invoke({ executor: 'agy', role: 'verifier', member: verifier, board, prompt: 'p' }, new AbortController().signal)
  const contract = parseCliResult(result.finalText, { role: 'verifier', board, member: verifier })
  assert.equal(contract.type, 'review')
  assert.equal(contract.worker, 'docs')
  assert.equal(contract.report, 5)
  assert.equal(contract.verdict, 'pass')
  assert.ok(contract.verification.length >= 1)
  assert.equal(contract.verification[0].method, 'inspect')
  assert.equal(contract.verification[0].outcome, 'confirmed')
  assert.ok(contract.residualRisk.length >= 8)
  assert.match(contract.evidence, /\[mock-cli\]\[agy\]/)
  assert.match(contract.residualRisk, /Mock verification only/)

  // Without a pending report the verifier mock refuses instead of inventing a target.
  await assert.rejects(
    mock.invoke({ executor: 'codex', role: 'verifier', member: { ...verifier, name: 'verifier-2' }, board, prompt: 'p' }, new AbortController().signal),
    error => error.code === 'WHALE_CLI_MOCK_NO_TARGET')
})

test('mock failure modes are deterministic and identified as mock', async () => {
  const request = kind => ({ executor: 'codex', role: 'worker', member: { name: 'cli-worker', role: 'worker', briefNo: 2, state: 'working' }, board: { members: [] }, prompt: 'p', [kind]: true })
  const signal = new AbortController().signal

  const failed = await createCliMock({ result: 'fail' }).invoke(request(), signal)
  assert.equal(failed.ok, false)
  assert.equal(failed.exitCode, 2)
  assert.equal(failed.timedOut, false)
  assert.match(failed.stderr, /\[mock-cli\] deterministic simulated failure/)

  const timeout = await createCliMock({ result: 'timeout' }).invoke(request(), signal)
  assert.equal(timeout.ok, false)
  assert.equal(timeout.timedOut, true)
  assert.match(timeout.stderr, /simulated timeout/)

  await assert.rejects(createCliMock({ result: 'throw' }).invoke(request(), signal), error => error.code === 'WHALE_CLI_MOCK_THREW')

  for (const mode of ['invalid-json', 'empty']) {
    const result = await createCliMock({ result: mode }).invoke(request(), signal)
    assert.equal(result.ok, true, mode + ' is a successful process exit with unusable output')
    assert.throws(() => parseCliResult(result.finalText, { role: 'worker', member: request().member }), CliResultError)
  }
  const schemaError = await createCliMock({ result: 'schema-error' }).invoke(request(), signal)
  assert.throws(() => parseCliResult(schemaError.finalText, { role: 'worker', member: request().member }), /evidence requires a non-empty string/)
})

test('mock env configuration controls result and delay without leaking between invocations', async () => {
  const previousResult = process.env.WHALE_CLI_MOCK_RESULT
  const previousDelay = process.env.WHALE_CLI_MOCK_DELAY_MS
  try {
    process.env.WHALE_CLI_MOCK_RESULT = 'fail'
    process.env.WHALE_CLI_MOCK_DELAY_MS = '20'
    const request = { executor: 'agy', role: 'worker', member: { name: 'w', role: 'worker', briefNo: 1, state: 'working' }, board: { members: [] }, prompt: 'p' }
    const started = Date.now()
    const result = await createCliMock().invoke(request, new AbortController().signal)
    assert.ok(Date.now() - started >= 15, 'WHALE_CLI_MOCK_DELAY_MS is honoured')
    assert.equal(result.ok, false, 'WHALE_CLI_MOCK_RESULT=fail is honoured')
    assert.equal(result.executor, 'agy')

    process.env.WHALE_CLI_MOCK_RESULT = 'success'
    process.env.WHALE_CLI_MOCK_DELAY_MS = '0'
    const fixed = createCliMock({ result: 'success', delayMs: 0 })
    const ok = await fixed.invoke(request, new AbortController().signal)
    assert.equal(ok.ok, true, 'explicit options win over the environment')

    process.env.WHALE_CLI_MOCK_RESULT = 'bogus'
    await assert.rejects(createCliMock().invoke(request, new AbortController().signal), error => error.code === 'WHALE_CLI_MOCK_CONFIG')
  } finally {
    if (previousResult === undefined) delete process.env.WHALE_CLI_MOCK_RESULT
    else process.env.WHALE_CLI_MOCK_RESULT = previousResult
    if (previousDelay === undefined) delete process.env.WHALE_CLI_MOCK_DELAY_MS
    else process.env.WHALE_CLI_MOCK_DELAY_MS = previousDelay
  }
})

test('a delayed or gated mock run rejects with AbortError when cancelled', async () => {
  const request = { executor: 'codex', role: 'worker', member: { name: 'w', role: 'worker', briefNo: 1, state: 'working' }, board: { members: [] }, prompt: 'p' }

  const delayed = new AbortController()
  const delayedRun = createCliMock({ delayMs: 5_000 }).invoke(request, delayed.signal)
  delayed.abort()
  await assert.rejects(delayedRun, error => error.name === 'AbortError')

  const gate = Promise.withResolvers()
  const gated = new AbortController()
  let produced = false
  const gatedRun = createCliMock({ gate: gate.promise }).invoke(request, gated.signal)
  gatedRun.then(() => { produced = true }, () => { produced = true })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(produced, false, 'the gate holds the run')
  gated.abort()
  await assert.rejects(gatedRun, error => error.name === 'AbortError')
  gate.resolve()
  await new Promise(resolve => setImmediate(resolve))
})

test('parseCliResult accepts fenced and balanced JSON surrounded by prose, and normalizes BOM/CRLF', () => {
  const member = { name: 'w', role: 'worker', briefNo: 7, state: 'working' }
  const payload = { type: 'report', brief: 7, evidence: 'done', changes: 'done' }
  const fenced = parseCliResult('Here is the result:\r\n```json\r\n' + JSON.stringify(payload) + '\r\n```\r\nthanks', { role: 'worker', member })
  assert.deepEqual(fenced, payload)
  const bom = parseCliResult('\uFEFF' + JSON.stringify(payload), { role: 'worker', member })
  assert.deepEqual(bom, payload)
  const bare = parseCliResult('prefix {"type":"report","brief":7,"evidence":"done","changes":"done"} suffix', { role: 'worker', member })
  assert.deepEqual(bare, payload)
  const balanced = parseCliResult('x {"type":"report","brief":7,"evidence":"has } and { inside","changes":"a \\"quote\\""} y', { role: 'worker', member })
  assert.equal(balanced.evidence, 'has } and { inside')
  assert.equal(balanced.changes, 'a "quote"')
  // Two identical candidates are not ambiguous; two different valid ones are.
  const duplicated = '```json\n' + JSON.stringify(payload) + '\n```\n```json\n' + JSON.stringify(payload) + '\n```'
  assert.deepEqual(parseCliResult(duplicated, { role: 'worker', member }), payload)
  const ambiguous = '```json\n' + JSON.stringify(payload) + '\n```\n```json\n' + JSON.stringify({ ...payload, evidence: 'other' }) + '\n```'
  assert.throws(() => parseCliResult(ambiguous, { role: 'worker', member }), /multiple different result JSON candidates/)
})

test('parseCliResult enforces strict schema and board consistency', () => {
  const member = { name: 'w', role: 'worker', briefNo: 7, state: 'working' }
  const report = extra => JSON.stringify({ type: 'report', brief: 7, evidence: 'done', changes: 'done', ...extra })
  assert.throws(() => parseCliResult(report({ verdict: 'pass' }), { role: 'worker', member }), /unknown field "verdict"/)
  assert.throws(() => parseCliResult(JSON.stringify({ type: 'report', brief: 7 }), { role: 'worker', member }), /evidence requires a non-empty string/)
  assert.throws(() => parseCliResult(JSON.stringify({ type: 'report', brief: 7, evidence: 'done' }), { role: 'worker', member }),
    /requires at least one non-empty field among changes, checks, or notRun/)
  assert.throws(() => parseCliResult(report({ brief: 6 }), { role: 'worker', member }), /not the current brief #7/)
  assert.throws(() => parseCliResult(report({ checks: [{ command: 'x', result: 'ok' }] }), { role: 'worker', member }), /result must be pass, fail or not_run/)
  assert.throws(() => parseCliResult(report({ checks: [] }), { role: 'worker', member }), /checks must be a non-empty array/)
  assert.throws(() => parseCliResult(report({ checks: [{ command: 'x', result: 'pass', extra: 1 }] }), { role: 'worker', member }), /unknown field "extra"/)
  assert.throws(() => parseCliResult(JSON.stringify({ type: 'review', worker: 'w', report: 1, verdict: 'pass', evidence: 'e', verification: [{ claim: 'c', method: 'inspect', observed: 'o', outcome: 'confirmed' }], residualRisk: 'long enough risk' }), { role: 'worker', member }), /must return a "report"/)
  assert.throws(() => parseCliResult('no json at all', { role: 'worker', member }), /no JSON result object was found/)
  assert.throws(() => parseCliResult('   ', { role: 'worker', member }), /the final answer was empty/)
  assert.throws(() => parseCliResult('{"type":"post","text":"hi"}', { role: 'worker', member }), /result.type must be "report" or "review"/)

  const board = verifierBoard()
  const verifier = board.members[0]
  const review = extra => JSON.stringify({
    type: 'review', worker: 'docs', report: 5, verdict: 'pass', evidence: 'checked',
    verification: [{ claim: 'claim', method: 'inspect', observed: 'seen', outcome: 'confirmed' }],
    residualRisk: 'uncovered risk here', ...extra,
  })
  assert.equal(parseCliResult(review(), { role: 'verifier', board, member: verifier }).verdict, 'pass')
  assert.throws(() => parseCliResult(review({ verdict: 'maybe' }), { role: 'verifier', board, member: verifier }), /verdict must be changes or pass/)
  assert.throws(() => parseCliResult(review({ verification: [] }), { role: 'verifier', board, member: verifier }), /verification must be a non-empty array/)
  assert.throws(() => parseCliResult(review({ verification: [{ claim: 'c', method: 'inspect', observed: 'o', outcome: 'unverified' }] }), { role: 'verifier', board, member: verifier }), /at least one verification entry with outcome confirmed/)
  assert.throws(() => parseCliResult(review({ residualRisk: 'short' }), { role: 'verifier', board, member: verifier }), /residualRisk must name the uncovered risk/)
  assert.throws(() => parseCliResult(review({ worker: 'ghost' }), { role: 'verifier', board, member: verifier }), /not an active worker/)
  assert.throws(() => parseCliResult(review({ worker: 'verifier' }), { role: 'verifier', board, member: verifier }), /not an active worker/)
  assert.throws(() => parseCliResult(review({ report: 4 }), { role: 'verifier', board, member: verifier }), /not the current pending report/)
  const otherVerifier = { ...verifier, name: 'verifier-2' }
  assert.throws(() => parseCliResult(review(), { role: 'verifier', board, member: otherVerifier }), /is not the verifier assigned to @docs/)
  assert.throws(() => parseCliResult(report(), { role: 'verifier', board, member: verifier }), /a verifier member must return a "review"/)
  // A review addressed to another verifier's worker is rejected before any board write.
  const secondBoard = { ...board, members: [...board.members, { id: 'w2', name: 'other', role: 'worker', state: 'waiting', reviewer: 'verifier', briefNo: 4, report: 0, verdict: 'pending' }] }
  assert.throws(() => parseCliResult(review({ worker: 'other', report: 3 }), { role: 'verifier', board: secondBoard, member: verifier }), /not the current pending report/)
})

test('mock payload builders are exported for replaceable executors and tests', () => {
  const report = mockReportFor({ name: 'a', role: 'auditor', briefNo: 9 }, 'agy')
  assert.equal(report.type, 'report')
  assert.equal(report.brief, 9)
  assert.match(report.evidence, /\[mock-cli\]\[agy\]/)
  const board = verifierBoard()
  const review = mockReviewFor(board.members[0], board, 'codex')
  assert.equal(review.report, 5)
  assert.equal(review.worker, 'docs')
})
