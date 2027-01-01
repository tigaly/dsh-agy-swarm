import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EVENT, LEAD, byName, note, openBoard, plan, projection } from '../src/board.js'
import { canResume, pendingForMember, recoveryTicket } from '../src/delivery.js'
import { registerSwarmTools } from '../src/tools.js'

function makeHarness(t, options = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-tools-'))
  t.after(() => { fs.rmSync(tmpDir, { recursive: true, force: true }) })

  const root = {
    id: 'root-agent',
    session: { header: {} },
    model: { current: () => ({ provider: 'test-provider', model: 'test-model' }) },
  }
  const initial = openBoard(root, 'Recovery test board')
  let state = projection.init({ id: root.id }, 0)
  let seq = 0
  const append = delta => {
    state = projection.apply(state, {
      seq: seq++,
      type: EVENT,
      ignorable: true,
      time: Date.now(),
      data: { version: 1, rootId: root.id, boardId: initial.id, ...delta },
    })
    assert.equal(state.board.phase, 'active')
    return state.board
  }
  append({ open: initial })
  append(plan(state.board, {
    workers: options.workers ?? [{ name: 'w1', brief: 'Do the assigned work and report.' }],
    verify: options.verify ?? 'auto',
  }))

  const tools = new Map()
  const agentsById = new Map([[root.id, root]])
  const recoverCalls = []
  const removeCalls = []
  let recoverResult = { status: 'queued' }

  const live = () => state.board
  const ctx = {
    agents: { get: id => agentsById.get(id) },
    get() { return undefined },
    tools: {
      guard() {},
      get() { return undefined },
      register(tool) { tools.set(tool.name, tool) },
    },
    systemPrompt: { section() {}, getSectionOrder: () => 10 },
  }

  const rt = {
    closed: false,
    board: () => live(),
    locate(agent) {
      const found = live()
      const member = found.members.find(m => m.id === agent?.id)
      return member ? { root, board: found, member } : undefined
    },
    require(agent, roles) {
      const found = this.locate(agent)
      if (!found || found.board.phase !== 'active' || found.member.state === 'killed'
        || (roles && !roles.includes(found.member.role))) {
        throw new Error('This action is unavailable to this swarm member.')
      }
      return found
    },
    async recoverMember(rootArg, boardArg, memberArg, ticketArg) {
      recoverCalls.push({ rootArg, boardArg, memberArg, ticketArg })
      return typeof recoverResult === 'function' ? recoverResult(memberArg) : recoverResult
    },
    async remove(_root, _board, name, opts) {
      removeCalls.push({ name, opts })
    },
    async publish() {},
  }

  registerSwarmTools(ctx, rt, { mode: { enabled: () => true }, auto: null })

  const call = (args, caller = root) => tools.get('swarm_manage').execute(args, {
    agent: caller,
    signal: new AbortController().signal,
  })

  const setState = (name, patch) => {
    const member = byName(live(), name)
    append({ update: [{ id: member.id, ...patch }] })
    return byName(live(), name)
  }

  return {
    root, live, append, call, recoverCalls, removeCalls, setState,
    setRecoverResult(value) { recoverResult = value },
  }
}

test('swarm_manage recover resumes a paused worker in place with exact recovery ticket and stripped @ handle', async t => {
  const h = makeHarness(t)
  const paused = h.setState('w1', { state: 'paused' })
  const expectedBoard = h.live()
  const expectedTicket = recoveryTicket(paused, pendingForMember(expectedBoard, paused))

  const result = await h.call({ action: 'recover', member: '@w1' })
  assert.equal(result, 'Recovered @w1 (queued).')
  assert.equal(h.recoverCalls.length, 1)
  const call = h.recoverCalls[0]
  assert.equal(call.rootArg, h.root)
  assert.equal(call.boardArg, expectedBoard)
  assert.equal(call.memberArg.id, paused.id)
  assert.equal(call.memberArg.name, 'w1')
  assert.deepEqual(call.ticketArg, expectedTicket)
  assert.deepEqual(call.ticketArg, {
    cursor: expectedTicket.cursor,
    briefNo: paused.briefNo,
    reportNo: paused.report,
    verdict: paused.verdict,
    through: expectedTicket.through,
  })
})

test('swarm_manage recover surfaces accepted and paused statuses returned by rt.recoverMember', async t => {
  const h = makeHarness(t)
  h.setState('w1', { state: 'paused' })
  h.setRecoverResult({ status: 'accepted' })
  assert.equal(await h.call({ action: 'recover', member: 'w1' }), 'Recovered @w1 (accepted).')
  h.setRecoverResult({ status: 'paused' })
  assert.equal(await h.call({ action: 'recover', member: 'w1' }), 'Recovered @w1 (paused).')
  assert.equal(h.recoverCalls.length, 2)
})

test('swarm_manage recover supports paused verifier and paused auditor members', async t => {
  const h = makeHarness(t, {
    workers: [
      { name: 'w1', brief: 'Write implementation.' },
      { name: 'aud1', role: 'auditor', brief: 'Audit the release artifacts.' },
    ],
    verify: 'auto',
  })
  h.setState('verifier', { state: 'paused' })
  h.setState('aud1', { state: 'paused' })

  assert.equal(await h.call({ action: 'recover', member: '@verifier' }), 'Recovered @verifier (queued).')
  assert.equal(await h.call({ action: 'recover', member: '@aud1' }), 'Recovered @aud1 (queued).')
  assert.deepEqual(h.recoverCalls.map(c => c.memberArg.name), ['verifier', 'aud1'])
  assert.deepEqual(h.recoverCalls.map(c => c.memberArg.role), ['verifier', 'auditor'])
})

test('swarm_manage recover rejects non-paused waiting member with empty pending queue without calling recoverMember', async t => {
  const h = makeHarness(t)
  const member = byName(h.live(), 'w1')
  const lastNo = h.live().posts.at(-1).no
  h.setState('w1', { state: 'waiting', cursor: Math.max(member.cursor, lastNo) })
  const updated = byName(h.live(), 'w1')
  assert.deepEqual(pendingForMember(h.live(), updated), [])
  assert.equal(canResume(h.live(), updated, []), false)

  await assert.rejects(
    h.call({ action: 'recover', member: '@w1' }),
    /Cannot recover @w1 in place \(state: waiting\): only a paused member/,
  )
  assert.equal(h.recoverCalls.length, 0)
})

test('swarm_manage recover allows a waiting member that still has undelivered queued work', async t => {
  const h = makeHarness(t)
  h.setState('w1', { state: 'waiting', cursor: 0 })
  const waiting = byName(h.live(), 'w1')
  const pending = pendingForMember(h.live(), waiting)
  assert.equal(pending.length > 0, true)
  assert.equal(canResume(h.live(), waiting, pending), true)

  const result = await h.call({ action: 'recover', member: 'w1' })
  assert.equal(result, 'Recovered @w1 (queued).')
  assert.equal(h.recoverCalls.length, 1)
  assert.equal(h.recoverCalls[0].ticketArg.cursor, 0)
  assert.equal(h.recoverCalls[0].ticketArg.through, pending.at(-1).no)
})

test('swarm_manage recover ignores self-addressed posts as pending work', async t => {
  const h = makeHarness(t)
  const member = byName(h.live(), 'w1')
  const lastNo = h.live().posts.at(-1).no
  h.setState('w1', { state: 'waiting', cursor: Math.max(member.cursor, lastNo) })
  h.append({ posts: [note('w1', ['w1'], 'post', 'self note')] })
  assert.equal(pendingForMember(h.live(), byName(h.live(), 'w1')).length, 1)
  await assert.rejects(
    h.call({ action: 'recover', member: '@w1' }),
    /Cannot recover @w1 in place \(state: waiting\): only a paused member/,
  )
  assert.equal(h.recoverCalls.length, 0)
})

test('swarm_manage recover rejects killed members and coordinator members with clear English errors', async t => {
  const h = makeHarness(t)
  h.setState('w1', { state: 'killed' })
  await assert.rejects(
    h.call({ action: 'recover', member: '@w1' }),
    /Cannot recover @w1 in place \(state: killed\)/,
  )
  h.setState(LEAD, { state: 'paused' })
  await assert.rejects(
    h.call({ action: 'recover', member: 'coordinator' }),
    /Cannot recover @coordinator in place \(state: paused\)/,
  )
  assert.equal(h.recoverCalls.length, 0)
})

test('swarm_manage recover rejects unknown member names before calling recoverMember', async t => {
  const h = makeHarness(t)
  await assert.rejects(
    h.call({ action: 'recover', member: '@ghost' }),
    /Unknown swarm member @ghost\./,
  )
  assert.equal(h.recoverCalls.length, 0)
})

test('swarm_manage recover still reports runtime recoverMember rejection for non-resumable targets', async t => {
  const h = makeHarness(t)
  h.setState('w1', { state: 'paused' })
  h.setRecoverResult(() => {
    throw new Error('CLI executor members cannot be recovered in place.')
  })
  await assert.rejects(
    h.call({ action: 'recover', member: 'w1' }),
    /CLI executor members cannot be recovered in place\./,
  )
  assert.equal(h.recoverCalls.length, 1)
})

test('swarm_manage remove and revise accept bare or @-prefixed member handles consistently', async t => {
  const h = makeHarness(t)
  await h.call({ action: 'remove', member: 'w1' })
  assert.equal(h.removeCalls.length, 1)
  assert.equal(h.removeCalls[0].name, 'w1')
  assert.equal(h.removeCalls[0].opts.voidReports, false)
})

test('swarm_manage recover passes current live board snapshot rather than a stale pre-call snapshot', async t => {
  const h = makeHarness(t)
  h.setState('w1', { state: 'working' })
  const earlierSnapshot = h.live()
  h.setState('w1', { state: 'paused' })
  const result = await h.call({ action: 'recover', member: 'w1' })
  assert.equal(result, 'Recovered @w1 (queued).')
  assert.equal(h.recoverCalls[0].boardArg === earlierSnapshot, false)
  assert.equal(h.recoverCalls[0].boardArg.members.find(m => m.name === 'w1').state, 'paused')
})
