import assert from 'node:assert/strict'
import test from 'node:test'

import { byName, note, plan, projection } from '../src/board.js'
import { normalizeConfig } from '../src/config.js'
import { pendingForMember, recoveryTicket } from '../src/delivery.js'
import { SwarmRuntime } from '../src/runtime.js'

const twoWorkers = {
  workers: [{ name: 'left', brief: 'Read left.md' }, { name: 'right', brief: 'Read right.md' }],
}

function fixture(t, config = {}) {
  const session = { header: { id: 'root' } }
  const steers = []
  const sent = []
  const starts = []
  const interrupts = []
  const root = {
    id: 'root',
    session,
    status: 'idle',
    model: { current: () => ({ provider: 'test', model: 'base' }) },
    steer: msg => steers.push(msg),
    followup: msg => steers.push(msg),
  }
  let seq = 0
  let state = projection.init(session.header, 0)
  state = projection.apply(state, {
    seq: seq++, type: 'subagent/model-selection-policy',
    data: { allowedModels: [{ provider: 'test', model: 'base' }, { provider: 'test', model: 'fast' }] },
  })
  const ctx = {
    agents: { list: () => [root], get: id => id === 'root' ? root : undefined },
    sessions: { flush: async () => true },
    logger: { warn: () => {} },
    llm: {
      listModels: async provider => provider === 'test' ? [{ id: 'base' }, { id: 'fast' }] : [],
      resolveCallConfig: async route => route,
    },
    subagents: {
      rootOf: () => root,
      getProvider: () => ({}),
      resolveMaxDepth: () => 1,
      async startActivation(spec) {
        starts.push(spec)
        return { childId: spec.childId, result: Promise.resolve({ stopReason: 'completed' }), dispose: async () => {} }
      },
      async sendMessage(_, id, content) { sent.push({ id, text: content[0].text }); return 'accepted' },
      interrupt(id) { interrupts.push(id) },
    },
  }
  const write = (_, type, data) => {
    state = projection.apply(state, { seq: seq++, type, ignorable: true, data: structuredClone(data) })
  }
  const currentConfig = normalizeConfig(config)
  const rt = new SwarmRuntime(ctx, { stateOf: () => state }, 60_000, write, () => currentConfig)
  rt.start(root, 'Guard regression round', [])
  t.after(() => rt.dispose())
  const read = () => rt.board(root)
  const member = name => byName(read(), name)
  const pausedNotices = name => read().posts.filter(post => post.kind === 'notice'
    && post.text.startsWith(`@${name} paused:`))
  const countStartsFor = id => starts.filter(spec => spec.childId === id).length
  const countSentFor = id => sent.filter(item => item.id === id).length
  const publish = delta => rt.publish(root, read().id, delta)
  return { rt, root, ctx, read, member, pausedNotices, countStartsFor, countSentFor, publish,
    steers, sent, starts, interrupts }
}

const flushTurns = async (turns = 4) => {
  for (let index = 0; index < turns; index += 1) await new Promise(resolve => setImmediate(resolve))
}

async function staffAndStart(f, workers = twoWorkers) {
  const board = f.read()
  await f.publish(plan(board, workers))
  await f.rt.deliver(f.root, f.read().id, true)
}

// ---------------------------------------------------------------------------
// BUG-3: paused members stay paused across late lifecycle edges
// ---------------------------------------------------------------------------

test('BUG-3 onStart after external pause leaves a waiting member paused and preserves its fault and epochs', async t => {
  const f = fixture(t)
  await staffAndStart(f)
  const left = f.member('left')
  // Reset to an unstarted waiting state with no epoch, then pause before any start edge lands.
  f.rt.change(f.root, f.read().id, { update: [{ id: left.id, state: 'waiting', started: false, fault: '' }] })
  f.rt.pause(f.root, f.read().id, f.member('left'), 'paused by coordinator (scope conflict)')
  assert.equal(f.member('left').state, 'paused')
  assert.equal(f.rt.epochs.has(left.id), false)

  f.rt.onStart({ parentSessionId: f.root.id, id: left.id, runId: 'late-run-1' })

  assert.equal(f.member('left').state, 'paused')
  assert.equal(f.member('left').fault, 'paused by coordinator (scope conflict)')
  assert.equal(f.rt.epochs.has(left.id), false, 'a parked member must not record a running epoch')
})

test('BUG-3 onStart after pause on a working member keeps existing epoch and fault intact', async t => {
  const f = fixture(t)
  await staffAndStart(f)
  const left = f.member('left')
  f.rt.onStart({ parentSessionId: f.root.id, id: left.id, runId: 'run-active' })
  assert.equal(f.member('left').state, 'working')
  assert.equal(f.rt.epochs.get(left.id)?.runId, 'run-active')

  f.rt.pause(f.root, f.read().id, left, 'quota checkpoint')
  assert.equal(f.member('left').state, 'paused')
  f.rt.onStart({ parentSessionId: f.root.id, id: left.id, runId: 'run-foreign-late' })

  assert.equal(f.member('left').state, 'paused')
  assert.equal(f.member('left').fault, 'quota checkpoint')
  assert.equal(f.rt.epochs.get(left.id)?.runId, 'run-active', 'late onStart must not overwrite the epoch map')
})

test('BUG-3 onEnd: late completed/error/max-tokens settlements keep paused state, fault, and emit no retry or resume posts', async t => {
  for (const stopReason of ['completed', 'error', 'max-tokens']) {
    const f = fixture(t)
    await staffAndStart(f)
    const left = f.member('left')
    f.rt.pause(f.root, f.read().id, left, `scope guard for ${stopReason}`)
    const postCountBefore = f.read().posts.length

    f.rt.onEnd({ parentSessionId: f.root.id, id: left.id, runId: `late-${stopReason}-1`, stopReason })
    await flushTurns()

    assert.equal(f.member('left').state, 'paused', `${stopReason} must not unpause`)
    assert.equal(f.member('left').fault, `scope guard for ${stopReason}`, `${stopReason} must not clear fault`)
    assert.equal(f.read().posts.length, postCountBefore, `${stopReason} must not append wake/retry posts`)
    assert.equal(f.countSentFor(left.id), 0)
    assert.equal(f.rt.interrupts.get(left.id) ?? 0, 0)
  }
})

test('BUG-3 onEnd: late aborted/interrupted settlements do not re-arm a paused member or spend host retry budget', async t => {
  for (const stopReason of ['aborted', 'interrupted']) {
    const f = fixture(t)
    await staffAndStart(f)
    const left = f.member('left')
    // Put a backlog item addressed to left AFTER pause cursor to catch erroneous re-arming.
    f.rt.pause(f.root, f.read().id, left, 'manual park')
    const beforePosts = f.read().posts

    f.rt.onEnd({ parentSessionId: f.root.id, id: left.id, runId: `host-int-${stopReason}-1`, stopReason })
    f.rt.onEnd({ parentSessionId: f.root.id, id: left.id, runId: `host-int-${stopReason}-2`, stopReason })
    await flushTurns()

    assert.equal(f.member('left').state, 'paused', `${stopReason} must not move paused -> waiting`)
    assert.equal(f.member('left').fault, 'manual park')
    assert.equal(f.rt.interrupts.has(left.id), false, 'host retry counter must not advance')
    const newPosts = f.read().posts.slice(beforePosts.length)
    assert.deepEqual(newPosts, [], 'no retry notice or Host-cancelled resume post may be appended')
    assert.equal(f.countSentFor(left.id), 0)
    assert.equal(f.countStartsFor(left.id), 1, 'only the initial brief activation ran; both end edges added none')
  }
})

test('BUG-3 onEnd: late settlement of a paused run still advances global deliver for other ready members', async t => {
  const f = fixture(t)
  await staffAndStart(f)
  const left = f.member('left')
  const right = f.member('right')
  f.rt.onStart({ parentSessionId: f.root.id, id: left.id, runId: 'run-left-1' })
  f.rt.pause(f.root, f.read().id, left, 'parked while busy')

  // Give right fresh queued work right before left's run settles late.
  f.rt.change(f.root, f.read().id, { posts: [note('user', [right.name], 'post', 'right: process queued item now')] })
  const leftBefore = { sent: f.countSentFor(left.id), starts: f.countStartsFor(left.id) }

  f.rt.onEnd({ parentSessionId: f.root.id, id: left.id, runId: 'run-left-1', stopReason: 'aborted' })
  await flushTurns(6)

  assert.equal(f.member('left').state, 'paused')
  assert.equal(f.member('left').fault, 'parked while busy')
  assert.equal(f.countSentFor(left.id), leftBefore.sent, 'left must receive no delivery from its own end edge')
  assert.equal(f.countStartsFor(left.id), leftBefore.starts, 'left must not be re-activated')
  assert.equal(f.countSentFor(right.id), 1, 'global deliver after onEnd must still deliver to ready right')
  assert.match(f.sent.find(item => item.id === right.id).text, /right: process queued item now/)
  assert.ok(f.read().members.find(item => item.id === right.id).cursor >= f.read().posts.at(-1).no - 1)
})

test('BUG-3 onEnd: duplicate late end edges for an already settled paused run never revive or re-notice', async t => {
  const f = fixture(t)
  await staffAndStart(f)
  const left = f.member('left')
  f.rt.pause(f.root, f.read().id, left, 'quota guard')

  f.rt.onEnd({ parentSessionId: f.root.id, id: left.id, runId: 'dup-run', stopReason: 'error' })
  const afterFirst = f.read().posts.length
  f.rt.onEnd({ parentSessionId: f.root.id, id: left.id, runId: 'dup-run', stopReason: 'error' })
  f.rt.onEnd({ parentSessionId: f.root.id, id: left.id, runId: 'dup-run', stopReason: 'aborted' })
  await flushTurns()

  assert.equal(f.member('left').state, 'paused')
  assert.equal(f.member('left').fault, 'quota guard')
  assert.equal(f.read().posts.length, afterFirst)
  assert.equal(f.pausedNotices('left').length, 1)
})

test('BUG-3 pause guard does not block legal recovery: a fresh directed post wakes member and later onStart runs it', async t => {
  const f = fixture(t)
  await staffAndStart(f)
  const left = f.member('left')
  f.rt.pause(f.root, f.read().id, left, 'scope guard')
  f.rt.onEnd({ parentSessionId: f.root.id, id: left.id, runId: 'ignored-late-run', stopReason: 'aborted' })
  assert.equal(f.member('left').state, 'paused')

  f.rt.change(f.root, f.read().id, { posts: [note('user', [left.name], 'post', '@left resume after guard')] })
  assert.equal(f.member('left').state, 'waiting')
  assert.equal(f.member('left').fault, '')
  assert.equal(f.rt.pauseRepeats.get(left.id), undefined, 'waking clears repeat-pause bookkeeping')

  await f.rt.deliver(f.root, f.read().id, true)
  assert.equal(f.countSentFor(left.id), 1)
  assert.match(f.sent.find(item => item.id === left.id).text, /@left resume after guard/)

  f.rt.onStart({ parentSessionId: f.root.id, id: left.id, runId: 'resumed-run-1' })
  assert.equal(f.member('left').state, 'working')
  assert.equal(f.member('left').fault, '')
  assert.equal(f.rt.epochs.get(left.id)?.runId, 'resumed-run-1')
})

test('BUG-3 pause guard: an explicit user-cancelled pause ignores the same-run or run-less tail edge too', async t => {
  const f = fixture(t)
  await staffAndStart(f)
  const left = f.member('left')
  // Explicitly park with fault user-cancelled and a prior settled run id recorded for that member.
  f.rt.change(f.root, f.read().id, { update: [{ id: left.id, state: 'paused', fault: 'user-cancelled' }] })
  f.rt.settledRuns.set(left.id, 'settled-cancel-run')
  f.rt.epochs.set(left.id, { runId: 'settled-cancel-run', root: f.root })

  f.rt.onEnd({ parentSessionId: f.root.id, id: left.id, runId: 'settled-cancel-run', stopReason: 'aborted' })
  f.rt.onEnd({ parentSessionId: f.root.id, id: left.id, stopReason: 'aborted' })
  await flushTurns()

  assert.equal(f.member('left').state, 'paused')
  assert.equal(f.member('left').fault, 'user-cancelled')
  assert.equal(f.rt.epochs.has(left.id), false, 'the consumed tail edge cleans up its epoch')
})

// ---------------------------------------------------------------------------
// BUG-4: self-addressed posts must not self-wake (consumer side only)
// ---------------------------------------------------------------------------

test('BUG-4 identity: coordinator member name is "coordinator" and pendingForMember vs rt.pending boundary is explicit', t => {
  const f = fixture(t)
  const board = f.read()
  const lead = board.members.find(item => item.role === 'coordinator')
  assert.equal(lead.name, 'coordinator')
  assert.equal(lead.state, 'waiting')

  f.rt.change(f.root, board.id, { posts: [note('coordinator', ['coordinator'], 'post', 'self memo')] })
  const after = f.read()
  const leadAfter = after.members.find(item => item.role === 'coordinator')
  const rawPending = pendingForMember(after, leadAfter)
  assert.equal(rawPending.length, 1, 'delivery.js producer/reader helper is untouched')
  assert.equal(rawPending[0].from, 'coordinator')
  assert.deepEqual(f.rt.pending(after, leadAfter), [], 'runtime consumer filter excludes self-authored posts')
})

test('BUG-4 coordinator delivery: self-addressed coordinator post never steers coordinator even when forced', async t => {
  const f = fixture(t)
  const board = f.read()
  const lead = board.members.find(item => item.role === 'coordinator')
  const cursorBefore = lead.cursor
  const steersBefore = f.steers.length

  f.rt.change(f.root, board.id, { posts: [
    note('coordinator', ['coordinator'], 'post', 'first self memo'),
    note('coordinator', ['coordinator'], 'note', 'second self note'),
  ] })
  await f.rt.deliver(f.root, f.read().id, true)
  await flushTurns(2)

  assert.equal(f.steers.length, steersBefore, 'self-addressed posts must not trigger coordinator steer')
  assert.equal(f.member('coordinator').cursor, cursorBefore, 'ignored self-posts must not advance cursor either')
  assert.equal(f.rt.pending(f.read(), f.member('coordinator')).length, 0)
})

test('BUG-4 coordinator delivery: a foreign post to coordinator still steers once and later self-posts stay silent', async t => {
  const f = fixture(t)
  const board = f.read()
  const steersBefore = f.steers.length

  f.rt.change(f.root, board.id, { posts: [
    note('coordinator', ['coordinator'], 'post', 'self before foreign'),
    note('user', ['coordinator'], 'post', 'user asks coordinator to summarize'),
  ] })
  await f.rt.deliver(f.root, f.read().id)
  await flushTurns(2)

  assert.equal(f.steers.length, steersBefore + 1, 'a real user post to coordinator must still steer')
  const text = JSON.stringify(f.steers.at(-1))
  assert.match(text, /user asks coordinator to summarize/)
  assert.doesNotMatch(text, /self before foreign/, 'filtered self-post is not part of the steer payload')
  assert.equal(f.member('coordinator').cursor, f.read().posts.at(-1).no)

  f.rt.change(f.root, f.read().id, { posts: [note('coordinator', ['coordinator'], 'post', 'self after foreign')] })
  await f.rt.deliver(f.root, f.read().id)
  await flushTurns(2)
  assert.equal(f.steers.length, steersBefore + 1, 'a trailing self-post must not cause another steer')
})

test('BUG-4 coordinator wake: paused coordinator ignores self-authored post and wakes on foreign directed post', t => {
  const f = fixture(t)
  const board = f.read()
  f.rt.change(f.root, board.id, { update: [{ id: board.members.find(m => m.role === 'coordinator').id, state: 'paused', fault: 'lead paused' }] })

  f.rt.change(f.root, f.read().id, { posts: [note('coordinator', ['coordinator'], 'post', 'nudge myself')] })
  assert.equal(f.member('coordinator').state, 'paused', 'coordinator self-post must not unpause coordinator')
  assert.equal(f.member('coordinator').fault, 'lead paused')

  f.rt.change(f.root, f.read().id, { posts: [note('user', ['coordinator'], 'post', 'user nudge to coordinator')] })
  assert.equal(f.member('coordinator').state, 'waiting')
  assert.equal(f.member('coordinator').fault, '')
})

test('BUG-4 worker delivery: self-authored backlog is not delivered, only foreign backlog is delivered to the worker', async t => {
  const f = fixture(t)
  await staffAndStart(f)
  const left = f.member('left')
  assert.equal(left.started, true, 'brief delivery marked left as started so follow-ups use sendMessage')

  f.rt.change(f.root, f.read().id, { posts: [note('left', ['left'], 'post', 'left self chatter that must not run')] })
  await f.rt.deliver(f.root, f.read().id, true)
  assert.equal(f.countSentFor(left.id), 0, 'pure self-authored backlog does not trigger sendMessage')

  f.rt.change(f.root, f.read().id, { posts: [
    note('left', ['left'], 'post', 'another self note mixed into backlog'),
    note('right', ['left'], 'post', 'peer instruction to left from right'),
  ] })
  const expectedDeliveredNo = f.read().posts.at(-1).no
  assert.deepEqual(f.rt.pending(f.read(), f.member('left')).map(post => post.text),
    ['peer instruction to left from right'])
  await f.rt.deliver(f.root, f.read().id, true)

  assert.equal(f.countSentFor(left.id), 1)
  const payload = f.sent.find(item => item.id === left.id).text
  assert.match(payload, /peer instruction to left from right/)
  assert.doesNotMatch(payload, /self chatter/)
  assert.doesNotMatch(payload, /another self note/)
  assert.ok(f.member('left').cursor >= expectedDeliveredNo, 'delivery advances cursor past the delivered foreign post')

  await f.rt.deliver(f.root, f.read().id, true)
  assert.equal(f.countSentFor(left.id), 1, 're-delivering does not loop over the trailing self-post')
})

test('BUG-4 worker wake: paused worker ignores self-authored post/report/review and wakes on peer post', t => {
  const f = fixture(t)
  f.rt.change(f.root, f.read().id, plan(f.read(), twoWorkers))
  const left = f.member('left')
  f.rt.change(f.root, f.read().id, { update: [{ id: left.id, state: 'paused', fault: 'paused' }] })

  for (const kind of ['post', 'report', 'review']) {
    f.rt.change(f.root, f.read().id, { posts: [note('left', ['left'], kind, `self ${kind} to left`)] })
    assert.equal(f.member('left').state, 'paused', `self ${kind} must not wake paused left`)
    assert.equal(f.member('left').fault, 'paused')
  }

  f.rt.change(f.root, f.read().id, { posts: [note('right', ['left'], 'post', 'right nudges left')] })
  assert.equal(f.member('left').state, 'waiting')
  assert.equal(f.member('left').fault, '')
})

test('BUG-4 narrator wake and pending: self-authored report neither wakes paused narrator nor counts as trigger', t => {
  const f = fixture(t, { narrator: true })
  f.rt.change(f.root, f.read().id, plan(f.read(), twoWorkers))
  const narrator = f.member('assistant')
  assert.equal(narrator.role, 'narrator')
  assert.equal(narrator.name, 'assistant')
  f.rt.change(f.root, f.read().id, { update: [{ id: narrator.id, state: 'paused', fault: 'narrator parked' }] })

  f.rt.change(f.root, f.read().id, { posts: [note('assistant', [], 'report', 'narrator self milestone report')] })
  assert.equal(f.member('assistant').state, 'paused', 'narrator own report must not trigger narrator wake')
  assert.deepEqual(f.rt.pending(f.read(), f.member('assistant')), [])

  // Also a self-addressed mention from assistant itself.
  f.rt.change(f.root, f.read().id, { posts: [note('assistant', ['assistant'], 'post', '@assistant self mention')] })
  assert.equal(f.member('assistant').state, 'paused')
  assert.deepEqual(f.rt.pending(f.read(), f.member('assistant')), [])

  f.rt.change(f.root, f.read().id, { posts: [note('left', [], 'report', 'left worker real report')] })
  assert.equal(f.member('assistant').state, 'waiting', 'another author report still triggers paused narrator')
  assert.ok(f.rt.pending(f.read(), f.member('assistant')).length > 0)
})

test('BUG-4 global deliver skips self-posted ready worker without starving peers or spinning', async t => {
  const f = fixture(t)
  await staffAndStart(f)
  const left = f.member('left')
  const right = f.member('right')
  f.rt.change(f.root, f.read().id, { posts: [
    note('left', ['left'], 'post', 'left talks to itself only'),
    note('user', ['right'], 'post', 'user assigns right real work'),
  ] })

  await f.rt.deliver(f.root, f.read().id, true)
  await f.rt.deliver(f.root, f.read().id, true)

  assert.equal(f.countSentFor(left.id), 0)
  assert.equal(f.countSentFor(right.id), 1)
  assert.match(f.sent.find(item => item.id === right.id).text, /user assigns right real work/)
  assert.deepEqual(f.rt.pending(f.read(), f.member('left')).length, 0)
})

// ---------------------------------------------------------------------------
// BUG-8: empty-backlog recovery post uses from 'system' and genuinely resumes
// ---------------------------------------------------------------------------

test('BUG-8 recoverMember: empty-outbox paused recovery posts from "system" to target and resumes it to accepted', async t => {
  const f = fixture(t)
  await staffAndStart(f)
  const left = f.member('left')
  f.rt.pause(f.root, f.read().id, left, 'model turn failed')
  const before = f.read()
  const pausedMember = f.member('left')
  assert.equal(pausedMember.state, 'paused')
  assert.deepEqual(pendingForMember(before, pausedMember), [], 'backlog is empty so recovery synthesizes a wake')
  const args = recoveryTicket(pausedMember, pendingForMember(before, pausedMember))
  assert.equal(args.through, 0)

  const result = await f.rt.recoverMember(f.root, before, pausedMember, args)
  const current = f.read()
  const resumePosts = current.posts.filter(post => post.text.startsWith(`@${left.name} Resume your existing assignment.`))
  assert.equal(resumePosts.length, 1, 'exactly one resume post is added')
  assert.equal(resumePosts[0].from, 'system', 'synthesized resume post is authored by system, not forged user')
  assert.notEqual(resumePosts[0].from, 'user')
  assert.deepEqual(resumePosts[0].to, ['left'])
  assert.equal(resumePosts[0].kind, 'post')
  assert.equal(current.posts.filter(post => post.from === 'user' && post.text.startsWith('@left Resume')).length, 0)
  assert.equal(result.status, 'accepted')
  assert.equal(result.memberId, left.id)
  assert.equal(current.members.find(item => item.id === left.id).state, 'waiting')
  assert.equal(current.members.find(item => item.id === left.id).fault, '')
  assert.equal(f.countSentFor(left.id), 1, 'the synthesized system resume post is actually delivered to left')
  assert.match(f.sent.at(-1).text, /Resume your existing assignment/)
})

test('BUG-8 recoverMember: forged self-addressed user-looking author name is never used for the synthesized wake', async t => {
  const f = fixture(t)
  await staffAndStart(f)
  const right = f.member('right')
  f.rt.change(f.root, f.read().id, { update: [{ id: right.id, state: 'paused', fault: 'pause for bug-8 check' }] })
  const before = f.read()
  const target = f.member('right')
  const ticket = recoveryTicket(target, pendingForMember(before, target))

  await f.rt.recoverMember(f.root, before, target, ticket)
  const added = f.read().posts.slice(before.posts.length)
  assert.equal(added.length, 1)
  assert.equal(added[0].from, 'system')
  assert.deepEqual(added[0].to, ['right'])
  assert.equal(f.member('right').state, 'waiting')
  assert.equal(f.member('right').fault, '')
})

// ---------------------------------------------------------------------------
// P3: pause() rate-limit and repeated-fault notice dedup
// ---------------------------------------------------------------------------

test('P3 pause dedup: two consecutive identical RATE_LIMIT pause() calls add exactly one paused notice', t => {
  const f = fixture(t)
  f.rt.change(f.root, f.read().id, plan(f.read(), twoWorkers))
  const left = f.member('left')
  assert.equal(f.pausedNotices('left').length, 0)

  f.rt.pause(f.root, f.read().id, left, 'RATE_LIMIT 429: too many requests')
  assert.equal(f.member('left').state, 'paused')
  assert.equal(f.member('left').fault, 'RATE_LIMIT 429: too many requests')
  assert.equal(f.pausedNotices('left').length, 1)
  assert.deepEqual(f.pausedNotices('left')[0].to, ['coordinator'])

  const latestMember = f.member('left')
  f.rt.pause(f.root, f.read().id, latestMember, 'RATE_LIMIT 429: too many requests')
  assert.equal(f.member('left').state, 'paused')
  assert.equal(f.member('left').fault, 'RATE_LIMIT 429: too many requests')
  assert.equal(f.pausedNotices('left').length, 1, 'second identical RATE_LIMIT pause adds no notice')
  assert.equal(f.rt.pauseRepeats.get(left.id)?.count, 2)
  assert.equal(f.rt.pauseRepeats.get(left.id)?.fault, 'RATE_LIMIT 429: too many requests')
})

test('P3 pause dedup: repeated pause() with the same fault while already paused triggers zero extra change() publishes', t => {
  const f = fixture(t)
  f.rt.change(f.root, f.read().id, plan(f.read(), twoWorkers))
  const left = f.member('left')
  f.rt.pause(f.root, f.read().id, left, 'model quota exhausted')

  let changeCalls = 0
  const originalChange = f.rt.change.bind(f.rt)
  f.rt.change = (root, id, delta) => { changeCalls += 1; return originalChange(root, id, delta) }

  f.rt.pause(f.root, f.read().id, f.member('left'), 'model quota exhausted')
  f.rt.pause(f.root, f.read().id, f.member('left'), '  model   quota exhausted  ')
  f.rt.pause(f.root, f.read().id, f.member('left'), 'model quota exhausted')

  assert.equal(changeCalls, 0, 'same-fault repeat pauses must be idempotent with no state publish')
  assert.equal(f.member('left').state, 'paused')
  assert.equal(f.pausedNotices('left').length, 1)
  assert.equal(f.rt.pauseRepeats.get(left.id)?.count, 4)
})

test('P3 pause dedup: rate-limit phrasing variants and (auto-retry in ...) suffixes share one notice and keep first fault text', t => {
  const f = fixture(t)
  f.rt.change(f.root, f.read().id, plan(f.read(), twoWorkers))
  const left = f.member('left')
  const firstFault = 'RATE_LIMIT 429 (auto-retry in 30s)'

  f.rt.pause(f.root, f.read().id, left, firstFault)
  f.rt.pause(f.root, f.read().id, f.member('left'), 'Error 429: Too Many Requests (auto-retry in 60s)')
  f.rt.pause(f.root, f.read().id, f.member('left'), 'rate-limit exceeded_current_quota')

  assert.equal(f.pausedNotices('left').length, 1)
  assert.equal(f.member('left').state, 'paused')
  assert.equal(f.member('left').fault, firstFault, 'deduped pause keeps the original recorded fault text')
})

test('P3 pause dedup: a different fault while already paused updates fault quietly once without a new paused notice', t => {
  const f = fixture(t)
  f.rt.change(f.root, f.read().id, plan(f.read(), twoWorkers))
  const left = f.member('left')
  f.rt.pause(f.root, f.read().id, left, 'RATE_LIMIT 429')
  assert.equal(f.pausedNotices('left').length, 1)

  let changeCalls = 0
  const originalChange = f.rt.change.bind(f.rt)
  f.rt.change = (root, id, delta) => { changeCalls += 1; return originalChange(root, id, delta) }

  f.rt.pause(f.root, f.read().id, f.member('left'), 'ECONNRESET socket closed')
  assert.equal(changeCalls, 1, 'a genuinely new fault updates fault exactly once')
  assert.equal(f.member('left').state, 'paused', 'member stays parked, not unparked')
  assert.equal(f.member('left').fault, 'ECONNRESET socket closed')
  assert.equal(f.pausedNotices('left').length, 1, 'updating fault reason does not spam a second paused notice')

  f.rt.pause(f.root, f.read().id, f.member('left'), 'ECONNRESET socket closed')
  assert.equal(changeCalls, 1, 'repeating that new fault again is idempotent')
  assert.equal(f.pausedNotices('left').length, 1)
  assert.equal(f.rt.pauseRepeats.get(left.id)?.count, 3)
})

test('P3 pause dedup: retry attempt that flips state to working while keeping fault still dedupes the next pause notice', t => {
  const f = fixture(t)
  f.rt.change(f.root, f.read().id, plan(f.read(), twoWorkers))
  const left = f.member('left')
  f.rt.pause(f.root, f.read().id, left, 'RATE_LIMIT 429 (auto-retry in 10s)')
  assert.equal(f.pausedNotices('left').length, 1)

  // In-place auto-retry flips state without clearing fault (simulated internal retry state).
  f.rt.change(f.root, f.read().id, { update: [{ id: left.id, state: 'working' }] })
  assert.equal(f.member('left').state, 'working')
  f.rt.pause(f.root, f.read().id, f.member('left'), 'RATE_LIMIT 429 (auto-retry in 20s)')

  assert.equal(f.member('left').state, 'paused')
  assert.equal(f.pausedNotices('left').length, 1, 'retry re-pause of the same rate limit stays quiet')
})

test('P3 pause dedup: after a real wake clears fault, a new RATE_LIMIT failure episode notifies again (not permanently muted)', async t => {
  const f = fixture(t)
  await staffAndStart(f)
  const left = f.member('left')
  f.rt.pause(f.root, f.read().id, left, 'RATE_LIMIT 429')
  assert.equal(f.pausedNotices('left').length, 1)

  f.rt.change(f.root, f.read().id, { posts: [note('user', ['left'], 'post', 'quota restored, retry now')] })
  assert.equal(f.member('left').state, 'waiting')
  assert.equal(f.member('left').fault, '')
  await f.rt.deliver(f.root, f.read().id, true)
  f.rt.onStart({ parentSessionId: f.root.id, id: left.id, runId: 'after-restore-run' })
  assert.equal(f.member('left').state, 'working')

  f.rt.pause(f.root, f.read().id, f.member('left'), 'RATE_LIMIT 429')
  assert.equal(f.member('left').state, 'paused')
  assert.equal(f.pausedNotices('left').length, 2, 'a genuinely new pause incident after recovery is announced')
})

test('P3 pause guard: pause() on a killed member is a no-op and never emits a paused notice', t => {
  const f = fixture(t)
  f.rt.change(f.root, f.read().id, plan(f.read(), twoWorkers))
  const left = f.member('left')
  f.rt.change(f.root, f.read().id, { update: [{ id: left.id, state: 'killed', fault: 'retired' }] })
  f.rt.pause(f.root, f.read().id, f.member('left'), 'RATE_LIMIT 429')

  assert.equal(f.member('left').state, 'killed')
  assert.equal(f.member('left').fault, 'retired')
  assert.equal(f.pausedNotices('left').length, 0)
  assert.equal(f.rt.pauseRepeats.has(left.id), false)
})
