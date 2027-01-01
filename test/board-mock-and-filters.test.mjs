import assert from 'node:assert/strict'
import test from 'node:test'
import { EVENT, boardText, byName, finish, openBoard, plan, projection, report, review } from '../src/board.js'

const root = { id: 'root-a', model: { current: () => ({ provider: 'test', model: 'base' }) } }
const dshRoute = { provider: 'test', model: 'base' }

const verify = (extra = {}) => [{
  claim: 'The delivered change matches the brief.',
  method: 'inspect',
  observed: 'Inspected the diff and verified the stated behavior.',
  outcome: 'confirmed',
  ...extra,
}]

function journal() {
  let seq = 0
  let state = projection.init({ id: root.id }, 0)
  const board = openBoard(root, 'Mock provenance and board filters')
  function append(delta) {
    const event = { seq: seq++, type: EVENT, ignorable: true, data: {
      version: 1, rootId: root.id, boardId: board.id, ...delta,
    } }
    state = projection.apply(state, event)
    return state.board
  }
  append({ open: board })
  return { get board() { return state.board }, append }
}

function setupPending() {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Pending parser work' }] }))
  const w = byName(j.board, 'ada')
  j.append({ update: [{ id: w.id, cursor: w.briefNo, started: true }] })
  j.append(report(j.board, byName(j.board, 'ada'), 'Pending report evidence', byName(j.board, 'ada').briefNo))
  assert.equal(byName(j.board, 'ada').verdict, 'pending')
  return j
}

function setupReviewedWorker({ workerRoute, verifierRoute, verdict = 'pass', verification } = {}) {
  const j = journal()
  j.append(plan(j.board, {
    ...(verifierRoute ? { verifier_route: verifierRoute } : {}),
    workers: [{ name: 'ada', brief: 'Build the parser module', ...(workerRoute ? { route: workerRoute } : {}) }],
  }))
  const w = byName(j.board, 'ada')
  j.append({ update: [{ id: w.id, cursor: w.briefNo, started: true }] })
  j.append(report(j.board, byName(j.board, 'ada'), 'Parser module implemented.', byName(j.board, 'ada').briefNo,
    workerRoute?.executor ? { changes: 'Parser module implemented.' } : {}))
  const reportNo = byName(j.board, 'ada').report
  j.append(review(j.board, byName(j.board, 'verifier'), {
    worker: 'ada',
    report: reportNo,
    verdict,
    evidence: 'Checked parser output against sample inputs.',
    residualRisk: 'Unicode edge cases outside fixtures.',
    verification: verification ?? verify({ outcome: verdict === 'pass' ? 'confirmed' : 'refuted' }),
  }))
  assert.equal(j.board.phase, 'active')
  return { j, reportNo }
}

test('boardSchema (projection.wire.viewSchema) preserves mock:true on report, review and finish facts', () => {
  const { j } = setupReviewedWorker({ workerRoute: { executor: 'agy' }, verifierRoute: { executor: 'agy' } })
  j.append(finish(j.board, 'Completed cleanly.'))
  const withMockFinish = {
    ...j.board,
    posts: j.board.posts.map(p => p.kind === 'finish' ? { ...p, fact: { ...p.fact, mock: true } } : p),
  }
  const parsed = projection.wire.viewSchema.parse(withMockFinish)
  const facts = parsed.posts.map(p => p.fact).filter(f => f && ['report', 'review', 'finish'].includes(f.type))
  assert.deepEqual(facts.map(f => f.type), ['report', 'review', 'finish'])
  for (const fact of facts) assert.equal(fact.mock, true)
  const stateParsed = projection.stateSchema.parse({ ...projection.init({ id: root.id }, 0), board: withMockFinish })
  assert.equal(stateParsed.board.posts.find(p => p.kind === 'finish').fact.mock, true)
})

test('legacy facts without mock parse cleanly and do not gain a mock key', () => {
  const { j } = setupReviewedWorker({})
  const parsed = projection.wire.viewSchema.parse(j.board)
  const factPosts = parsed.posts.filter(p => p.fact && (p.fact.type === 'report' || p.fact.type === 'review'))
  assert.equal(factPosts.length, 2)
  for (const post of factPosts) assert.equal('mock' in post.fact, false)
})

test('boardSchema rejects non-boolean mock values on report facts', () => {
  const { j } = setupReviewedWorker({})
  const withBadMock = {
    ...j.board,
    posts: j.board.posts.map(p => p.fact?.type === 'report' ? { ...p, fact: { ...p.fact, mock: 'yes' } } : p),
  }
  const result = projection.wire.viewSchema.safeParse(withBadMock)
  assert.equal(result.success, false)
})

test('agy mock worker report() stamps mock:true and keeps it through projection journal replay', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'CLI task', route: { executor: 'agy' } }] }))
  const w = byName(j.board, 'ada')
  assert.equal(w.route.executor, 'agy')
  j.append({ update: [{ id: w.id, cursor: w.briefNo, started: true }] })
  const delta = report(j.board, byName(j.board, 'ada'), 'CLI preview output', byName(j.board, 'ada').briefNo,
    { changes: 'CLI preview output' })
  assert.equal(delta.posts[0].fact.mock, true)
  j.append(delta)
  assert.equal(j.board.phase, 'active')
  const stored = j.board.posts.find(p => p.kind === 'report')
  assert.equal(stored.fact.mock, true)
  assert.equal(projection.wire.viewSchema.parse(j.board).posts.find(p => p.kind === 'report').fact.mock, true)
})

test('DSH worker report() does not write a mock key', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'DSH task', route: dshRoute }] }))
  const w = byName(j.board, 'ada')
  j.append({ update: [{ id: w.id, cursor: w.briefNo, started: true }] })
  const delta = report(j.board, byName(j.board, 'ada'), 'DSH output', byName(j.board, 'ada').briefNo)
  assert.equal('mock' in delta.posts[0].fact, false)
  j.append(delta)
  const stored = j.board.posts.find(p => p.kind === 'report')
  assert.equal('mock' in stored.fact, false)
})

test('CLI worker report() rejects missing changes/checks/notRun before any board write', () => {
  for (const executor of ['codex', 'grok', 'opencode', 'agy']) {
    const j = journal()
    j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'CLI task', route: { executor } }] }))
    const w = byName(j.board, 'ada')
    j.append({ update: [{ id: w.id, cursor: w.briefNo, started: true }] })
    assert.throws(() => report(j.board, byName(j.board, 'ada'), 'evidence only', byName(j.board, 'ada').briefNo),
      /requires at least one non-empty field among changes, checks, or notRun/)
    assert.throws(() => report(j.board, byName(j.board, 'ada'), 'evidence only', byName(j.board, 'ada').briefNo,
      { changes: '   ' }), /changes requires text/)
    assert.equal(byName(j.board, 'ada').report, 0)
  }
})

test('real codex, grok and opencode worker reports omit the mock key unless the run result is mock', () => {
  for (const executor of ['codex', 'grok', 'opencode']) {
    for (const details of [{ changes: 'delivered' }, { changes: 'delivered', mock: false }]) {
      const j = journal()
      j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'CLI task', route: { executor } }] }))
      const w = byName(j.board, 'ada')
      j.append({ update: [{ id: w.id, cursor: w.briefNo, started: true }] })
      const delta = report(j.board, byName(j.board, 'ada'), `${executor} output`, byName(j.board, 'ada').briefNo, details)
      assert.equal('mock' in delta.posts[0].fact, false, `${executor} report with ${JSON.stringify(details)} must not be marked mock`)
      j.append(delta)
      assert.equal('mock' in j.board.posts.find(p => p.kind === 'report').fact, false)
    }
  }
})

test('run-result mock flags are honored: mock:true marks a codex report and mock:false unmarks an agy report', () => {
  for (const [executor, mock, expected] of [['codex', true, true], ['grok', true, true], ['opencode', true, true], ['agy', false, false]]) {
    const j = journal()
    j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'CLI task', route: { executor } }] }))
    const w = byName(j.board, 'ada')
    j.append({ update: [{ id: w.id, cursor: w.briefNo, started: true }] })
    const delta = report(j.board, byName(j.board, 'ada'), `${executor} output`, byName(j.board, 'ada').briefNo,
      { changes: `${executor} output`, mock })
    if (expected) assert.equal(delta.posts[0].fact.mock, true)
    else assert.equal('mock' in delta.posts[0].fact, false)
  }
})

test('agy mock verifier review() stamps mock:true on both changes and pass verdicts after journal replay', () => {
  for (const verdict of ['changes', 'pass']) {
    const { j } = setupReviewedWorker({ verifierRoute: { executor: 'agy' }, verdict })
    const reviewPost = j.board.posts.find(p => p.kind === 'review')
    assert.equal(reviewPost.fact.mock, true)
    assert.equal(reviewPost.fact.verdict, verdict)
    const parsed = projection.wire.viewSchema.parse(j.board)
    assert.equal(parsed.posts.find(p => p.kind === 'review').fact.mock, true)
  }
})

test('DSH verifier review() omits mock even when reviewing an agy mock worker report', () => {
  const { j } = setupReviewedWorker({ workerRoute: { executor: 'agy' }, verifierRoute: dshRoute })
  const reportPost = j.board.posts.find(p => p.kind === 'report')
  const reviewPost = j.board.posts.find(p => p.kind === 'review')
  assert.equal(reportPost.fact.mock, true)
  assert.equal('mock' in reviewPost.fact, false)
  const line = boardText(j.board).split('\n').find(l => l.startsWith('@ada  '))
  assert.match(line, / · mock pass(?: ·|$)/, 'mock report + DSH pass is still flagged as mock pass')
})

test('board.review pass requires rerun + confirmed coverage for every declared acceptance command', () => {
  const j = journal()
  j.append(plan(j.board, {
    workers: [{ name: 'ada', brief: 'Build the parser', acceptance: [{ command: 'npm test', expect: 'exit 0' }] }],
    verifier_route: { executor: 'codex' },
  }))
  const w = byName(j.board, 'ada')
  j.append({ update: [{ id: w.id, cursor: w.briefNo, started: true }] })
  j.append(report(j.board, byName(j.board, 'ada'), 'Parser built.', byName(j.board, 'ada').briefNo, { changes: 'Parser built.' }))
  const verifier = byName(j.board, 'verifier')
  const base = { worker: 'ada', report: byName(j.board, 'ada').report, verdict: 'pass',
    evidence: 'Checked parser.', residualRisk: 'Unicode edge cases untested.' }
  for (const verification of [
    [{ claim: 'Inspected test command', method: 'inspect', command: 'npm test', observed: 'Saw command', outcome: 'confirmed' },
      { claim: 'Other check', method: 'rerun', command: 'npm --version', observed: 'exit 0', outcome: 'confirmed' }],
    [{ claim: 'Rerun failed', method: 'rerun', command: 'npm test', observed: 'failed', outcome: 'refuted' },
      { claim: 'Other check', method: 'rerun', command: 'npm --version', observed: 'exit 0', outcome: 'confirmed' }],
  ]) {
    assert.throws(() => review(j.board, verifier, { ...base, verification }), /must cover every declared acceptance command/)
  }
  const delta = review(j.board, verifier, { ...base,
    verification: [{ claim: 'Reran tests', method: 'rerun', command: '  npm test ', observed: 'exit 0', outcome: 'confirmed' }] })
  assert.equal(delta.posts[0].fact.verdict, 'pass')
})

test('real codex, grok and opencode verifier reviews omit the mock key unless the run result is mock', () => {
  for (const executor of ['codex', 'grok', 'opencode']) {
    for (const mock of [undefined, false]) {
      const j = journal()
      j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Build the parser module' }], verifier_route: { executor } }))
      const w = byName(j.board, 'ada')
      j.append({ update: [{ id: w.id, cursor: w.briefNo, started: true }] })
      j.append(report(j.board, byName(j.board, 'ada'), 'Parser module implemented.', byName(j.board, 'ada').briefNo))
      const delta = review(j.board, byName(j.board, 'verifier'), {
        worker: 'ada', report: byName(j.board, 'ada').report, verdict: 'pass',
        evidence: 'Checked parser output against sample inputs.',
        residualRisk: 'Unicode edge cases outside fixtures.',
        verification: verify(),
        ...(mock === undefined ? {} : { mock }),
      })
      assert.equal('mock' in delta.posts[0].fact, false, `${executor} review with mock=${mock} must not be marked mock`)
    }
  }
})

test('boardText roster labels a mock-reviewed pass as mock pass, and never labels a real DSH pass as mock', () => {
  const { j: mockJ } = setupReviewedWorker({ verifierRoute: { executor: 'agy' }, verdict: 'pass' })
  const mockLine = boardText(mockJ.board).split('\n').find(l => l.startsWith('@ada  '))
  assert.match(mockLine, /#\d+ pass/)
  assert.match(mockLine, / · mock pass(?: ·|$)/)
  const { j: changesJ } = setupReviewedWorker({ verifierRoute: { executor: 'agy' }, verdict: 'changes' })
  const changesLine = boardText(changesJ.board).split('\n').find(l => l.startsWith('@ada  '))
  assert.match(changesLine, /#\d+ changes/)
  assert.doesNotMatch(changesLine, /mock pass/)
  const { j: realJ } = setupReviewedWorker({ verifierRoute: dshRoute, verdict: 'pass' })
  const realLine = boardText(realJ.board).split('\n').find(l => l.startsWith('@ada  '))
  assert.match(realLine, /#\d+ pass/)
  assert.doesNotMatch(realLine, /mock pass/)
  for (const executor of ['codex', 'grok', 'opencode']) {
    const { j } = setupReviewedWorker({ workerRoute: { executor }, verifierRoute: { executor }, verdict: 'pass' })
    const line = boardText(j.board).split('\n').find(l => l.startsWith('@ada  '))
    assert.match(line, /#\d+ pass/, `${executor} real pass is recorded`)
    assert.doesNotMatch(line, /mock pass/, `${executor} real pass must not be labelled mock`)
  }
})

test("review() requires non-empty command for method 'rerun' when command is undefined or null", () => {
  const j = setupPending()
  const base = {
    worker: 'ada', report: byName(j.board, 'ada').report, verdict: 'pass',
    evidence: 'Verified independently.', residualRisk: 'Flaky network untested.',
  }
  assert.throws(() => review(j.board, byName(j.board, 'verifier'), {
    ...base, verification: verify({ method: 'rerun', command: undefined, observed: 'Exit code 0' }),
  }), /verification\[0\]\.command is required when method is rerun\./)
  assert.throws(() => review(j.board, byName(j.board, 'verifier'), {
    ...base, verification: verify({ method: 'rerun', command: null, observed: 'Exit code 0' }),
  }), /verification\[0\]\.command requires text\./)
})

test("review() rerun with empty or whitespace command still fails command validation", () => {
  const j = setupPending()
  const base = {
    worker: 'ada', report: byName(j.board, 'ada').report, verdict: 'pass',
    evidence: 'Verified independently.', residualRisk: 'Flaky network untested.',
  }
  for (const command of ['', '   ']) {
    assert.throws(() => review(j.board, byName(j.board, 'verifier'), {
      ...base, verification: verify({ method: 'rerun', command }),
    }), /command/)
  }
})

test("review() rerun with a real command passes and records the command in fact and post text", () => {
  const j = setupPending()
  const delta = review(j.board, byName(j.board, 'verifier'), {
    worker: 'ada', report: byName(j.board, 'ada').report, verdict: 'pass',
    evidence: 'Reran the unit suite.', residualRisk: 'Other platforms not run.',
    verification: [{ claim: 'Unit tests pass', method: 'rerun', command: 'node --test test/parser.test.js', observed: 'pass 12, fail 0', outcome: 'confirmed' }],
  })
  assert.equal(delta.posts[0].fact.verification[0].command, 'node --test test/parser.test.js')
  assert.match(delta.posts[0].text, /\(command: node --test test\/parser\.test\.js\)/)
  j.append(delta)
  assert.equal(byName(j.board, 'ada').verdict, 'pass')
})

test("review() rerun check runs after observed and outcome checks so legacy error messages are unchanged", () => {
  const j = setupPending()
  const base = {
    worker: 'ada', report: byName(j.board, 'ada').report, verdict: 'pass',
    evidence: 'Checking.', residualRisk: 'None beyond fixtures.',
  }
  assert.throws(() => review(j.board, byName(j.board, 'verifier'), {
    ...base, verification: [{ claim: 'c', method: 'rerun', observed: ' ', outcome: 'confirmed' }],
  }), /verification\[0\]\.observed requires text\./)
  assert.throws(() => review(j.board, byName(j.board, 'verifier'), {
    ...base, verification: [{ claim: 'c', method: 'rerun', observed: 'o', outcome: 'maybe' }],
  }), /verification\[0\]\.outcome must be confirmed, refuted or unverified\./)
  assert.throws(() => review(j.board, byName(j.board, 'verifier'), {
    ...base, verification: [{ claim: '', method: 'rerun', observed: 'o', outcome: 'confirmed' }],
  }), /verification\[0\]\.claim requires text\./)
})

test("review() with method 'inspect' and no command remains valid", () => {
  const j = setupPending()
  const delta = review(j.board, byName(j.board, 'verifier'), {
    worker: 'ada', report: byName(j.board, 'ada').report, verdict: 'pass',
    evidence: 'Read the diff.', residualRisk: 'Did not execute binary.',
    verification: [{ claim: 'Logic matches spec', method: 'inspect', observed: 'Code matches spec line by line', outcome: 'confirmed' }],
  })
  assert.equal(delta.posts[0].fact.verification[0].method, 'inspect')
  assert.equal('command' in delta.posts[0].fact.verification[0], false)
})

function cleanFilterBoard() {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Alpha parser task' }, { name: 'bob', brief: 'Beta parser task' }] }))
  const push = (from, to, kind, text, fact) => {
    j.append({ posts: [{ at: '2027-01-01T00:00:00.000Z', from, to, kind, text, ...(fact ? { fact } : {}) }] })
  }
  push('user', ['ada'], 'post', 'Pareto tuning for ada parser')
  push('bob', ['coordinator'], 'post', 'unrelated bob note')
  push('ada', ['coordinator'], 'post', 'Alpha parser standalone note')
  push('user', ['bob'], 'post', 'Pareto note for bob only')
  push('verifier', ['coordinator'], 'review', '@ada #7 [pass] Reviewed parser output', {
    type: 'review', memberId: byName(j.board, 'ada').id, workerName: 'ada', reviewerId: byName(j.board, 'verifier').id,
    briefNo: byName(j.board, 'ada').briefNo, reportNo: 7, verdict: 'pass', evidence: 'Reviewed parser output',
  })
  assert.equal(j.board.phase, 'active')
  return j.board
}

const postNumbersIn = text => text.split('\n').filter(l => /^#\d+ /.test(l)).map(l => Number(/^#(\d+)/.exec(l)[1]))

test('boardText kind filter returns only posts of that kind', () => {
  const board = cleanFilterBoard()
  const text = boardText(board, { kind: 'post' })
  const nos = postNumbersIn(text)
  assert.ok(nos.length >= 4)
  for (const no of nos) assert.equal(board.posts.find(p => p.no === no).kind, 'post')
  assert.doesNotMatch(text, /\[goal\]|\[brief\]/)
})

test('boardText query filter is case-insensitive and ignores empty query', () => {
  const board = cleanFilterBoard()
  const upper = boardText(board, { query: 'PARETO' })
  const expected = [board.posts.find(p => p.text.includes('Pareto tuning')).no, board.posts.find(p => p.text.includes('Pareto note for bob')).no]
  assert.deepEqual(postNumbersIn(upper), expected)
  const mixed = boardText(board, { query: 'pArSeR' })
  assert.ok(postNumbersIn(mixed).length >= 3)
  assert.equal(boardText(board, { query: '' }), boardText(board))
})

test('boardText member filter strips leading @ and matches sender, recipient and review workerName', () => {
  const board = cleanFilterBoard()
  const plain = boardText(board, { member: 'ada' })
  const atPrefixed = boardText(board, { member: '@ada' })
  assert.equal(atPrefixed, plain)
  const reviewNo = board.posts.find(p => p.kind === 'review').no
  const nos = postNumbersIn(atPrefixed)
  assert.ok(nos.includes(reviewNo), 'review by verifier for ada is included even though to=[coordinator]')
  for (const no of nos) {
    const p = board.posts.find(item => item.no === no)
    assert.ok(p.from === 'ada' || p.to.includes('ada') || p.fact?.workerName === 'ada' || p.kind === 'brief')
  }
  const withAtFooter = boardText(board, { member: '@ada', limit: 1 })
  assert.match(withAtFooter, /\n\/swarm board \d+ @ada$/)
})

test('boardText combines kind, query, member and after filters on matching posts only', () => {
  const board = cleanFilterBoard()
  const firstNo = board.posts.find(p => p.text === 'Pareto tuning for ada parser').no
  const all = boardText(board, { kind: 'post', query: 'pareto', member: '@ada' })
  assert.deepEqual(postNumbersIn(all), [firstNo])
  const afterIt = boardText(board, { kind: 'post', query: 'pareto', member: 'ada', after: firstNo })
  assert.deepEqual(postNumbersIn(afterIt), [])
  assert.doesNotMatch(afterIt, /\/swarm board/)
})

test('boardText pagination more footer supports tool mode with cursor and active filters, and command mode by default', () => {
  const board = cleanFilterBoard()
  const cmdMore = boardText(board, { kind: 'post', limit: 1 })
  const firstPostNo = postNumbersIn(cmdMore)[0]
  assert.ok(cmdMore.endsWith(`\n/swarm board ${firstPostNo}`))
  const cmdExplicit = boardText(board, { kind: 'post', limit: 1, footer: 'command' })
  assert.equal(cmdExplicit, cmdMore)

  const toolMore = boardText(board, { kind: 'post', query: 'Pareto', limit: 1, footer: 'tool' })
  const lastNo = postNumbersIn(toolMore)[0]
  assert.equal(toolMore.includes('/swarm board'), false)
  assert.match(toolMore, new RegExp(`swarm_board with after: ${lastNo}`))
  assert.match(toolMore, /kind: "post"/)
  assert.match(toolMore, /query: "Pareto"/)

  const nextPage = boardText(board, { after: lastNo, kind: 'post', query: 'Pareto', limit: 10, footer: 'tool' })
  assert.ok(postNumbersIn(nextPage).length >= 1)
  for (const no of postNumbersIn(nextPage)) assert.ok(no > lastNo)
  assert.equal(nextPage.includes('More posts available'), false)
  const toolLatest = boardText(board, { kind: 'post', limit: 1, latest: true, footer: 'tool' })
  assert.equal(toolLatest.includes('More posts available'), false)
})

test('boardText roster verdict uses full history even when filters hide report/review posts', () => {
  const { j } = setupReviewedWorker({})
  assert.equal(byName(j.board, 'ada').verdict, 'pass')
  const text = boardText(j.board, { kind: 'brief' })
  assert.doesNotMatch(text, /\[review\]/)
  assert.doesNotMatch(text, /\[report\]/)
  const rosterLine = text.split('\n').find(l => l.startsWith('@ada  '))
  assert.match(rosterLine, /#\d+ pass/)
  assert.doesNotMatch(rosterLine, /unverified/)

  const queryHidden = boardText(j.board, { query: 'zzz-no-post-matches-this-query-zzz' })
  assert.deepEqual(postNumbersIn(queryHidden), [])
  assert.match(queryHidden.split('\n').find(l => l.startsWith('@ada  ')), /#\d+ pass/)
})

test('boardText keeps non-negative integer validation for after', () => {
  const board = cleanFilterBoard()
  assert.throws(() => boardText(board, { after: -1 }), /after must be a non-negative post number\./)
  assert.throws(() => boardText(board, { after: 1.5 }), /after must be a non-negative post number\./)
  assert.doesNotThrow(() => boardText(board, { after: 0 }))
})
