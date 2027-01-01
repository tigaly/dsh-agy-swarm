import assert from 'node:assert/strict'
import test from 'node:test'
import { EVENT, boardText, byName, message, note, openBoard, plan, projection, revise } from '../src/board.js'
import { pendingForMember } from '../src/delivery.js'

const root = { id: 'root-a', model: { current: () => ({ provider: 'test', model: 'base' }) } }
const dshRoute = { provider: 'test', model: 'base' }

function journal() {
  let seq = 0
  let state = projection.init({ id: root.id }, 0)
  const board = openBoard(root, 'Roster delivery hints and ownership clearing')
  function append(delta) {
    const event = { seq: seq++, type: EVENT, ignorable: true, data: {
      version: 1, rootId: root.id, boardId: board.id, ...delta,
    } }
    state = projection.apply(state, event)
    assert.equal(state.board.phase, 'active', 'projection delta must stay readable')
    return state.board
  }
  append({ open: board })
  return { get board() { return state.board }, append }
}

const rosterLine = (board, name) => boardText(board).split('\n').find(l => l.startsWith(`@${name}  `))

test('unstarted verifier with only brief posts shows delayed-start hint and no queued backlog', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Task A' }] }))
  const verifier = byName(j.board, 'verifier')
  assert.equal(verifier.started, false)
  assert.deepEqual(pendingForMember(j.board, verifier), [])
  const line = rosterLine(j.board, 'verifier')
  assert.match(line, /starts on first report or @mention \(not stuck\)/)
  assert.doesNotMatch(line, /queued:|can resume/)
})

test('unstarted verifier explicitly @mentioned shows queued backlog and drops delayed-start hint', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Task A' }] }))
  j.append(message(j.board, 'user', '@verifier please check this seam now'))
  const verifier = byName(j.board, 'verifier')
  assert.equal(pendingForMember(j.board, verifier).length, 2)
  const line = rosterLine(j.board, 'verifier')
  assert.match(line, /queued:2/)
  assert.doesNotMatch(line, /starts on first report/)
})

test('worker with two unread addressed posts shows exact queued count without can resume while working', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Task A', route: dshRoute }] }))
  const w = byName(j.board, 'ada')
  j.append({ update: [{ id: w.id, cursor: j.board.posts.length, started: true, state: 'working' }] })
  j.append(message(j.board, 'user', '@ada first follow-up'))
  j.append(message(j.board, 'coordinator', '@ada second follow-up'))
  assert.equal(pendingForMember(j.board, byName(j.board, 'ada')).length, 2)
  const line = rosterLine(j.board, 'ada')
  assert.match(line, /queued:2/)
  assert.doesNotMatch(line, /can resume/)
})

test('deliveryHold values surface concise hold labels on roster lines', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Task A', route: dshRoute }] }))
  const w = byName(j.board, 'ada')
  j.append({ update: [{ id: w.id, cursor: j.board.posts.length, started: true, state: 'working', deliveryHold: 'capacity' }] })
  const capLine = rosterLine(j.board, 'ada')
  assert.match(capLine, /hold:capacity/)
  assert.doesNotMatch(capLine, /queued:/)

  j.append({ update: [{ id: w.id, deliveryHold: 'closing' }] })
  assert.match(rosterLine(j.board, 'ada'), /hold:closing/)
  assert.doesNotMatch(rosterLine(j.board, 'ada'), /hold:capacity/)
})

test('paused DSH member with empty outbox shows can resume and no queued label', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Task A', route: dshRoute }] }))
  const w = byName(j.board, 'ada')
  j.append({ update: [{ id: w.id, cursor: j.board.posts.length, started: true, state: 'paused' }] })
  assert.deepEqual(pendingForMember(j.board, byName(j.board, 'ada')), [])
  const line = rosterLine(j.board, 'ada')
  assert.match(line, / · paused(?: ·|$)/)
  assert.match(line, /can resume/)
  assert.doesNotMatch(line, /queued:/)
})

test('paused CLI executor member does not advertise in-place can resume', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'CLI Task', route: { executor: 'codex' } }] }))
  const w = byName(j.board, 'ada')
  j.append({ update: [{ id: w.id, cursor: j.board.posts.length, started: true, state: 'paused' }] })
  const line = rosterLine(j.board, 'ada')
  assert.match(line, /CLI: codex/)
  assert.doesNotMatch(line, /can resume/)
})

test('killed member suppresses all delivery diagnostic hints', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Task A' }] }))
  const w = byName(j.board, 'ada')
  j.append(message(j.board, 'user', '@ada unread note'))
  j.append({ update: [{ id: w.id, state: 'killed', deliveryHold: 'capacity' }] })
  const line = rosterLine(j.board, 'ada')
  assert.match(line, /killed/)
  assert.doesNotMatch(line, /queued:|can resume|hold:|starts on first report/)
})

test('self-addressed posts do not count as queued work for a waiting member', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Task A', route: dshRoute }] }))
  const w = byName(j.board, 'ada')
  j.append({ update: [{ id: w.id, cursor: j.board.posts.length, started: true, state: 'waiting' }] })
  j.append({ posts: [note('ada', ['ada'], 'post', 'self note')] })
  assert.equal(pendingForMember(j.board, byName(j.board, 'ada')).length, 1)
  const line = rosterLine(j.board, 'ada')
  assert.doesNotMatch(line, /queued:/)
  assert.doesNotMatch(line, /can resume/)
})

test('members with no incremental delivery info keep byte-identical baseline roster lines', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Task A', route: dshRoute }] }))
  const w = byName(j.board, 'ada')
  j.append({ update: [{ id: w.id, cursor: j.board.posts.length, started: true, state: 'working' }] })
  const board = j.board
  const coordinatorLine = rosterLine(board, 'coordinator')
  assert.equal(coordinatorLine, '@coordinator  coordinator · waiting · base')

  const m = byName(board, 'ada')
  const baselineInfo = [m.role, m.state, m.route?.model, m.reviewer && 'review @' + m.reviewer, m.briefNo && 'brief #' + m.briefNo,
    m.group && 'group @' + m.group, m.report && `#${m.report} ${m.verdict}`, m.fault, m.checkout?.path ?? m.cwd].filter(Boolean)
  assert.equal(rosterLine(board, 'ada'), `@ada  ${baselineInfo.join(' · ')}`)
})

test('footer tool pagination mode still renders diagnostic roster lines cleanly', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Task A' }] }))
  const text = boardText(j.board, { limit: 1, footer: 'tool' })
  assert.match(rosterLine(j.board, 'verifier'), /starts on first report/)
  assert.match(text, /starts on first report/)
  if (text.includes('More posts available')) assert.doesNotMatch(text, /\/swarm board/)
})

test('revise accepts owns: [] and emits a clear release notice without empty path join', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Own a file', owns: ['src/alpha.js'] }] }))
  const w = byName(j.board, 'ada')
  const delta = revise(j.board, 'user', w, 'Replacement brief without exclusive files', undefined, { owns: [] })
  assert.deepEqual(delta.update[0].owns, [])
  const notice = delta.posts.map(p => p.text).find(t => t.includes('no longer claims') || t.startsWith('File ownership for'))
  assert.ok(notice, 'an ownership-change notice post is emitted')
  assert.match(notice, /@ada no longer claims exclusive file ownership\./)
  assert.doesNotMatch(notice, /now:\s*\./)
  j.append(delta)
  assert.deepEqual(byName(j.board, 'ada').owns, [])
  assert.doesNotThrow(() => projection.wire.viewSchema.parse(j.board))
})

test('clearing owns: [] frees the file so another worker can claim it afterwards', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Own a file', owns: ['src/alpha.js'] }] }))
  assert.throws(() => plan(j.board, { workers: [{ name: 'bob', brief: 'Try overlap', owns: ['src/alpha.js'] }] }), /claims src\/alpha\.js/)
  const w = byName(j.board, 'ada')
  j.append(revise(j.board, 'user', w, 'Release exclusive ownership', undefined, { owns: [] }))
  assert.doesNotThrow(() => plan(j.board, { workers: [{ name: 'bob', brief: 'Claim released file', owns: ['src/alpha.js'] }] }))
  j.append(plan(j.board, { workers: [{ name: 'carol', brief: 'Claim released file', owns: ['src/alpha.js'] }] }))
  assert.deepEqual(byName(j.board, 'carol').owns, ['src/alpha.js'])
})

test('revise still rejects non-array owns values with the original error message', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'ada', brief: 'Own a file', owns: ['src/alpha.js'] }] }))
  const w = byName(j.board, 'ada')
  for (const bad of ['src/beta.js', null, 42, { path: 'src/beta.js' }]) {
    assert.throws(() => revise(j.board, 'user', w, 'Replacement brief', undefined, { owns: bad }),
      /owns must list the files this worker now owns\./)
  }
})

test('revise with non-empty owns keeps ownership notice and collision guard', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [
    { name: 'ada', brief: 'Own alpha', owns: ['src/alpha.js'] },
    { name: 'bob', brief: 'Own beta', owns: ['src/beta.js'] },
  ] }))
  const w = byName(j.board, 'ada')
  const delta = revise(j.board, 'user', w, 'Own gamma instead', undefined, { owns: ['src/gamma.js'] })
  assert.deepEqual(delta.update[0].owns, ['src/gamma.js'])
  assert.ok(delta.posts.some(p => p.text.includes('File ownership for @ada is now: src/gamma.js. Keep the diff inside it.')))
  assert.throws(() => revise(j.board, 'user', w, 'Try stealing beta', undefined, { owns: ['src/beta.js'] }), /claims src\/beta\.js/)
})

test('ownsPath case-insensitive collision behavior remains intact at board layer', () => {
  const j = journal()
  j.append(plan(j.board, { workers: [{ name: 'first', brief: 'Own tools', owns: ['src/Tools.js'] }] }))
  assert.throws(() => plan(j.board, { workers: [{ name: 'second', brief: 'Uppercase variant', owns: ['.\\SRC\\tools.JS\\'] }] }),
    /@second claims src\/tools\.js, which @first already owns/)
})
