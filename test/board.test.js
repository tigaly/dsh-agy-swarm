import assert from 'node:assert/strict'
import test from 'node:test'
import { EVENT, byName, finish, message, openBoard, plan, projection, report, retire, review, revise } from '../src/board.js'

const root = { id: 'root-a', model: { current: () => ({ provider: 'test', model: 'base' }) } }
function journal() {
  let seq = 0
  let state = projection.init({ id: root.id }, 0)
  const history = []
  const board = openBoard(root, 'Implement independent packages')
  function append(delta) {
    const event = { seq: seq++, type: EVENT, ignorable: true, data: {
      version: 1, rootId: root.id, boardId: board.id, ...delta,
    } }
    history.push(event)
    state = projection.apply(state, event)
    return state.board
  }
  append({ open: board })
  return { get board() { return state.board }, append, history }
}
const workers = n => Array.from({ length: n }, (_, i) => ({ name: 'fix-' + (i + 1), brief: 'Check package ' + i, group: 'fixes' }))

test('balanced independent reviewers and public briefs precede parallel work', () => {
  const j = journal()
  const board = j.append(plan(j.board, { workers: workers(5) }))
  const assigned = board.members.filter(m => m.role === 'worker')
  assert.deepEqual(assigned.map(m => m.reviewer), ['verifier', 'verifier', 'verifier', 'verifier-2', 'verifier-2'])
  assert.equal(board.posts.filter(p => p.kind === 'brief').length, 7)
  const post = message(board, 'fix-1', '@fixes and @fix-2 please check. a@host.test is email.')
  assert.deepEqual(post.posts[0].to, assigned.slice(1).map(m => m.name))
  assert.throws(() => message(board, 'user', '@missing test'), /Unknown/)
  assert.throws(() => plan(board, { workers: workers(2) }), /already in use/)
})

test('@lead resolves to the live coordinator without changing group or role mentions', () => {
  const j = journal()
  const board = j.append(plan(j.board, { workers: workers(2) }))
  assert.deepEqual(message(board, 'user', '@lead please review').posts[0].to, ['coordinator'])
  assert.deepEqual(message(board, 'user', '@workers continue').posts[0].to, ['fix-1', 'fix-2'])
  assert.deepEqual(message(board, 'user', '@fixes continue').posts[0].to, ['fix-1', 'fix-2'])
  const all = message(board, 'user', '@lead and @all status').posts[0].to
  assert.equal(all.filter(name => name === 'coordinator').length, 1)
})

test('a changed report or replacement brief invalidates approval', () => {
  const j = journal()
  j.append(plan(j.board, { workers: workers(1) }))
  const w = () => byName(j.board, 'fix-1')
  const v = () => byName(j.board, 'verifier')
  const check = (n, verdict) => review(j.board, v(), { worker: w().name, report: n, verdict, evidence: 'Independently ran the check.' })
  j.append(report(j.board, w(), 'first version'))
  const first = w().report
  assert.throws(() => review(j.board, w(), { worker: w().name, report: first }), /assigned verifier/)
  assert.deepEqual(j.append(check(first, 'changes')).posts.at(-1).to, ['fix-1'])
  j.append(report(j.board, w(), 'updated version'))
  assert.throws(() => check(first, 'pass'), /latest/)
  j.append(check(w().report, 'pass'))
  j.append(revise(j.board, 'user', w(), 'Exercise another case.'))
  assert.throws(() => finish(j.board, 'done'), /pending/)
  j.append(report(j.board, w(), 'case included'))
  j.append(check(w().report, 'pass'))
  assert.equal(j.append(finish(j.board, 'verified')).phase, 'complete')
})

test('retiring a verifier transfers pending reports to a new identity', () => {
  const j = journal()
  j.append(plan(j.board, { workers: workers(1) }))
  j.append(report(j.board, byName(j.board, 'fix-1'), 'artifact'))
  j.append(retire(j.board, byName(j.board, 'verifier')))
  assert.equal(byName(j.board, 'verifier').state, 'killed')
  assert.equal(byName(j.board, 'fix-1').reviewer, 'verifier-2')
  assert.deepEqual(j.board.posts.at(-1).to, ['verifier-2'])
  assert.throws(() => message(j.board, 'user', '@verifier old target'), /retired/)
})

test('replay restores the board on its original root and skips inherited or unrelated records', () => {
  const j = journal()
  j.append(plan(j.board, { workers: workers(1) }))
  j.append(message(j.board, 'user', '@fix-1 use the new fixture'))
  const history = JSON.parse(JSON.stringify(j.history))
  const replay = (id, inherited) => history.reduce(projection.apply, projection.init({ id }, inherited))
  assert.deepEqual(replay(root.id, 0).board, j.board)
  assert.equal(replay('fork', history.length).board, null)
  assert.equal(replay('other-root', 0).board, null)
  assert.deepEqual(j.board.posts.map(p => p.no), j.board.posts.map((_, i) => i + 1))
})

test('an isolated worker reports its actual DSH checkout', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ ...workers(1)[0], isolated: true }] }))
  const worker = () => byName(j.board, 'fix-1')
  assert.throws(() => report(j.board, worker(), 'not yet'), /worktree/)
  const checkout = { path: '/tmp/test-tree', branch: 'fix-1', baseCommit: 'abc', repositoryRoot: '/tmp/project' }
  j.append({ update: [{ id: worker().id, checkout }] })
  j.append(report(j.board, worker(), 'verified artifact'))
  assert.match(j.board.posts.at(-1).text, /Branch: fix-1/)
})

test('an unknown record version stops only its own board and cannot fabricate a pass', () => {
  const j = journal()
  j.append(plan(j.board, { workers: workers(1) }))
  const state = j.history.reduce(projection.apply, projection.init({ id: root.id }, 0))
  const event = { type: EVENT, ignorable: true, seq: 100, time: 0,
    data: { rootId: root.id, boardId: j.board.id, version: 999 } }
  const next = projection.apply(state, event)
  assert.equal(next.board.phase, 'stopped')
  assert.equal(byName(next.board, 'fix-1').verdict, 'pending')
  assert.match(next.board.posts.at(-1).text, /unreadable/)
})
