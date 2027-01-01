import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { EVENT, LEAD, byName, note, openBoard, plan, projection, report, review } from '../src/board.js'
import { registerSwarmTools } from '../src/tools.js'

function makeHarness(t, options = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-tools-'))
  t.after(() => { fs.rmSync(tmpDir, { recursive: true, force: true }) })

  const root = {
    id: 'root-agent',
    session: { header: {} },
    model: { current: () => ({ provider: 'test-provider', model: 'test-model' }) },
  }
  const initial = openBoard(root, 'Guardrail test board')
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
    assert.equal(state.board.phase, 'active', 'board projection must stay active (delta passed deltaSchema)')
    return state.board
  }
  append({ open: initial })

  const workerSpecs = options.workers ?? [{ name: 'w1', brief: 'Implement the fixture module and report back.' }]
  const verifyMode = options.verify ?? 'self'
  if (options.plan !== false) {
    append(plan(state.board, { workers: workerSpecs, verify: verifyMode }))
  }

  const tools = new Map()
  const registerOptions = new Map()
  const closed = []
  const published = []
  const removed = []
  const agentsById = new Map([[root.id, root]])

  const ctx = {
    agents: { get: id => agentsById.get(id) },
    get(name) {
      if (name === 'workingDirectory') return { get: () => tmpDir }
      return undefined
    },
    tools: {
      guard() {},
      get() { return undefined },
      register(tool, opts) {
        tools.set(tool.name, tool)
        registerOptions.set(tool.name, opts)
      },
    },
    systemPrompt: { section() {}, getSectionOrder: () => 10 },
  }

  const live = () => state.board
  const rt = {
    closed: false,
    board: () => live(),
    current: (_root, boardId) => (boardId === live().id ? live() : undefined),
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
    roundNote: () => '',
    async publish(_root, _id, delta) {
      published.push(delta)
      append(delta)
    },
    async remove(_root, _board, name, opts) {
      removed.push({ name, opts })
    },
    close(_root, _board, delta) {
      closed.push(delta)
    },
    async validateRoute() {},
    assertRouteAuthorized() {},
    async resolveDefaultRoute() { return { origin: 'inherited' } },
    validateAssignments() {},
  }

  registerSwarmTools(ctx, rt, { mode: { enabled: () => true }, auto: null })

  const agentFor = name => {
    if (name === LEAD || name === 'root') return root
    const member = byName(live(), name)
    if (!agentsById.has(member.id)) {
      agentsById.set(member.id, { id: member.id, session: { header: { origin: 'subagent' } } })
    }
    return agentsById.get(member.id)
  }

  const call = (name, args, caller = root) => tools.get(name).execute(args, {
    agent: caller,
    signal: new AbortController().signal,
  })

  return {
    root, ctx, rt, tools, registerOptions, tmpDir, append, live, closed, published, removed,
    call, agentFor,
    markReported(name, text = 'Implemented and verified locally.') {
      const member = () => byName(live(), name)
      append({ update: [{ id: member().id, cursor: member().briefNo }] })
      const reviewer = member().reviewer
      append(report(live(), member(), text, member().briefNo))
      return { reportNo: member().report, reviewer }
    },
    signPassDirect(name, verdict = 'pass') {
      const member = () => byName(live(), name)
      append({ update: [{ id: member().id, cursor: member().briefNo }] })
      append(report(live(), member(), 'Done.', member().briefNo))
      const reporterNo = member().report
      const reviewer = member().reviewer
      const reviewerMember = reviewer === LEAD ? live().members.find(m => m.role === 'coordinator') : byName(live(), reviewer)
      const delta = review(live(), reviewerMember, {
        worker: name, report: reporterNo, verdict,
        evidence: 'Checked the delivered evidence line by line.',
        residualRisk: 'Only the local fixture path was verified.',
        verification: [{ claim: 'Delivered work matches brief.', method: 'inspect', observed: 'Matches brief.', outcome: verdict === 'pass' ? 'confirmed' : 'refuted' }],
      })
      append(delta)
      return { reviewPost: live().posts.at(-1), reportNo: reporterNo, delta }
    },
  }
}

function postNumbers(text) {
  return text.split('\n').filter(line => /^#\d+ /.test(line)).map(line => Number(line.slice(1).split(' ')[0]))
}

function walkSchema(node, visit, isRoot = true) {
  if (!node || typeof node !== 'object') return
  visit(node, isRoot)
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(item => walkSchema(item, visit, false))
    else walkSchema(value, visit, false)
  }
}

test('real @deepseek-ai/dsh-tools defineTool compiles modified schemas with required flags', async t => {
  const f = makeHarness(t)
  assert.equal(typeof defineTool, 'function')
  const reportTool = f.tools.get('swarm_report')
  const reviewTool = f.tools.get('swarm_review')
  assert.deepEqual(reportTool.parameters.properties.checks.items.required, ['command', 'result'])
  assert.deepEqual(reviewTool.parameters.properties.verification.items.required,
    ['claim', 'method', 'observed', 'outcome'])

  const direct = defineTool({
    name: 'guardrail_direct_probe',
    description: 'Direct defineTool schema compilation probe.',
    parameters: {
      entry: {
        type: 'object', additionalProperties: false,
        properties: {
          result: { type: 'string', enum: ['pass', 'fail', 'not_run'], required: true },
          method: { type: 'string', enum: ['rerun', 'inspect'], required: true },
        },
      },
    },
    output: { schema: { type: 'string' }, render: () => [] },
    async execute() { return 'ok' },
  })
  assert.deepEqual(direct.parameters.properties.entry.required, ['result', 'method'])
  await assert.rejects(direct.execute({ entry: { method: 'inspect' } }, {}), /result/)
})

test('modified tool schemas follow DSH dialect (additionalProperties false, no unsupported bounds)', t => {
  const f = makeHarness(t)
  const names = ['swarm_report', 'swarm_review', 'swarm_board', 'swarm_manage', 'swarm_finish', 'swarm_assign']
  for (const name of names) {
    const parameters = f.tools.get(name).parameters
    walkSchema(parameters, (node, isRoot) => {
      if (!isRoot && node.type === 'object' && node.properties) {
        assert.equal(node.additionalProperties, false, `${name} nested object must set additionalProperties: false`)
      }
      for (const banned of ['minLength', 'maxLength', 'minimum', 'maximum', 'pattern']) {
        assert.equal(banned in node, false, `${name} must not use unsupported keyword ${banned}`)
      }
    })
  }
})

test('swarm_report rejects when changes, checks and notRun are all omitted', async t => {
  const f = makeHarness(t)
  const agent = f.agentFor('w1')
  f.markReported('w1')
  const before = f.published.length
  await assert.rejects(
    f.call('swarm_report', { brief: byName(f.live(), 'w1').briefNo, evidence: 'Did the work.' }, agent),
    /swarm_report requires at least one non-empty field among changes, checks, or notRun/,
  )
  assert.equal(f.published.length, before)
})

test('swarm_report rejects whitespace-only changes/notRun and empty checks', async t => {
  const f = makeHarness(t)
  const agent = f.agentFor('w1')
  f.markReported('w1')
  await assert.rejects(
    f.call('swarm_report', {
      brief: byName(f.live(), 'w1').briefNo, evidence: 'Evidence text',
      changes: '   ', notRun: '\t\n', checks: [],
    }, agent),
    /swarm_report requires at least one non-empty field among changes, checks, or notRun/,
  )
})

test('swarm_report accepts changes-only and records the report on the board', async t => {
  const f = makeHarness(t)
  const agent = f.agentFor('w1')
  f.markReported('w1')
  const briefNo = byName(f.live(), 'w1').briefNo
  const result = await f.call('swarm_report', {
    brief: briefNo, evidence: 'Edited src/tools.js and inspected the diff.', changes: 'Modified src/tools.js handler guard.',
  }, agent)
  assert.match(result, /^Report #\d+ submitted to @coordinator\./)
  const member = byName(f.live(), 'w1')
  const reportPost = f.live().posts.at(-1)
  assert.equal(reportPost.fact.type, 'report')
  assert.equal(reportPost.fact.changes, 'Modified src/tools.js handler guard.')
  assert.equal(member.report, reportPost.no)
})

test('swarm_report accepts notRun-only with an explanation', async t => {
  const f = makeHarness(t)
  const agent = f.agentFor('w1')
  f.markReported('w1')
  const briefNo = byName(f.live(), 'w1').briefNo
  const result = await f.call('swarm_report', {
    brief: briefNo, evidence: 'Read-only analysis completed.', notRun: 'Sandbox has no network access to run the live smoke.',
  }, agent)
  assert.match(result, /^Report #\d+ submitted to @coordinator\./)
  assert.equal(f.live().posts.at(-1).fact.notRun, 'Sandbox has no network access to run the live smoke.')
})

test('swarm_report accepts checks-only and schema rejects check entries missing result', async t => {
  const f = makeHarness(t)
  const agent = f.agentFor('w1')
  f.markReported('w1')
  const briefNo = byName(f.live(), 'w1').briefNo
  await assert.rejects(
    f.call('swarm_report', {
      brief: briefNo, evidence: 'Ran tests.', checks: [{ command: 'node --test test/a.test.mjs' }],
    }, agent),
  )
  const result = await f.call('swarm_report', {
    brief: briefNo, evidence: 'Ran unit tests.',
    checks: [{ command: 'node --test test/a.test.mjs', result: 'pass', output: 'pass 3' }],
  }, agent)
  assert.match(result, /^Report #\d+ submitted to @coordinator\./)
  assert.deepEqual(f.live().posts.at(-1).fact.checks, [{ command: 'node --test test/a.test.mjs', result: 'pass', output: 'pass 3' }])
})

test('swarm_review schema requires method and outcome on every verification item', async t => {
  const f = makeHarness(t)
  f.markReported('w1')
  const reportNo = byName(f.live(), 'w1').report
  await assert.rejects(
    f.call('swarm_review', {
      worker: 'w1', report: reportNo, verdict: 'pass', evidence: 'Looked at code',
      residualRisk: 'No runtime test executed.',
      verification: [{ claim: 'Looks fine', observed: 'Code exists' }],
    }),
  )
  assert.equal(byName(f.live(), 'w1').verdict, 'pending')
})

test('swarm_review descriptions document rerun command, residualRisk length and @ prefix', t => {
  const f = makeHarness(t)
  const reviewProps = f.tools.get('swarm_review').parameters.properties
  assert.match(reviewProps.verification.items.properties.command.description, /rerun/i)
  assert.match(reviewProps.verification.items.properties.command.description, /required/i)
  assert.match(reviewProps.residualRisk.description, /at least 8 characters/i)
  assert.match(reviewProps.worker.description, /@/)
  assert.match(reviewProps.verification.items.properties.method.description, /required/i)
  assert.match(reviewProps.verification.items.properties.outcome.description, /confirmed/)
})

test('swarm_review strips leading @ handles for coordinator self-review pass', async t => {
  const f = makeHarness(t)
  f.markReported('w1')
  const reportNo = byName(f.live(), 'w1').report
  const result = await f.call('swarm_review', {
    worker: '@w1', report: reportNo, verdict: 'pass', evidence: 'Read the diff and checked tests output.',
    residualRisk: 'Did not run on Windows ARM.',
    verification: [{ claim: 'Guard works', method: 'inspect', observed: 'Guard present in diff.', outcome: 'confirmed' }],
  })
  assert.equal(result, `Recorded pass for #${reportNo}`)
  assert.equal(byName(f.live(), 'w1').verdict, 'pass')
})

test('swarm_review strips repeated @@ prefixes on worker handle', async t => {
  const f = makeHarness(t)
  f.markReported('w1')
  const reportNo = byName(f.live(), 'w1').report
  const result = await f.call('swarm_review', {
    worker: '@@w1', report: reportNo, verdict: 'changes', evidence: 'Missing edge-case test coverage.',
    residualRisk: 'Changes verdict leaves verification incomplete.',
    verification: [{ claim: 'Edge cases tested', method: 'inspect', observed: 'No boundary test found.', outcome: 'refuted' }],
  })
  assert.equal(result, `Recorded changes for #${reportNo}`)
  assert.equal(byName(f.live(), 'w1').verdict, 'changes')
})

test('swarm_review pass enforces full acceptance command coverage before publishing', async t => {
  const f = makeHarness(t, {
    workers: [{
      name: 'w1', brief: 'Build fixture with two checks.',
      acceptance: [
        { command: 'npm run check', expect: 'exit 0' },
        { command: 'node --test test/a.test.mjs', expect: 'pass 2' },
      ],
    }],
  })
  f.markReported('w1')
  const reportNo = byName(f.live(), 'w1').report
  const before = f.published.length
  await assert.rejects(
    f.call('swarm_review', {
      worker: '@w1', report: reportNo, verdict: 'pass', evidence: 'Ran only the lint check.',
      residualRisk: 'Second acceptance command was not executed.',
      verification: [{ claim: 'Lint passes', method: 'rerun', command: '  npm run check  ', observed: 'exit 0', outcome: 'confirmed' }],
    }),
    error => {
      assert.match(error.message, /must cover every declared acceptance command/)
      assert.match(error.message, /node --test test\/a\.test\.mjs/)
      assert.equal(error.message.includes('Missing acceptance command(s): npm run check'), false)
      return true
    },
  )
  assert.equal(f.published.length, before, 'failed pass review must not publish anything')
  assert.equal(byName(f.live(), 'w1').verdict, 'pending')
})

test('swarm_review pass accepts trimmed matching commands for every acceptance entry', async t => {
  const f = makeHarness(t, {
    verify: 'auto',
    workers: [{
      name: 'w1', brief: 'Build fixture with two checks.',
      acceptance: [
        { command: 'npm run check', expect: 'exit 0' },
        { command: 'node --test test/a.test.mjs', expect: 'pass 2' },
      ],
    }],
  })
  f.markReported('w1')
  const reportNo = byName(f.live(), 'w1').report
  const verifierAgent = f.agentFor('verifier')
  const result = await f.call('swarm_review', {
    worker: '@w1', report: reportNo, verdict: 'pass', evidence: 'Reran both declared acceptance commands.',
    residualRisk: 'Did not test under high concurrency load.',
    verification: [
      { claim: 'Check command exits 0', method: 'rerun', command: '  npm run check ', observed: 'exit 0', outcome: 'confirmed' },
      { claim: 'Unit tests pass', method: 'rerun', command: 'node --test test/a.test.mjs', observed: 'pass 2', outcome: 'confirmed' },
    ],
  }, verifierAgent)
  assert.equal(result, `Recorded pass for #${reportNo}`)
  assert.equal(byName(f.live(), 'w1').verdict, 'pass')
})

test('swarm_review verdict changes is not blocked by uncovered acceptance commands', async t => {
  const f = makeHarness(t, {
    workers: [{
      name: 'w1', brief: 'Build fixture with acceptance.',
      acceptance: [{ command: 'npm test', expect: 'fail 0' }],
    }],
  })
  f.markReported('w1')
  const reportNo = byName(f.live(), 'w1').report
  const result = await f.call('swarm_review', {
    worker: 'w1', report: reportNo, verdict: 'changes', evidence: 'Acceptance command fails in my run.',
    residualRisk: 'Author needs to fix the failing test before pass.',
    verification: [{ claim: 'npm test passes', method: 'rerun', command: 'npm test', observed: '2 failing tests', outcome: 'refuted' }],
  })
  assert.equal(result, `Recorded changes for #${reportNo}`)
  assert.equal(byName(f.live(), 'w1').verdict, 'changes')
})

test('swarm_review pass allows worker with undefined or empty acceptance list', async t => {
  const f = makeHarness(t)
  const member = byName(f.live(), 'w1')
  assert.equal(member.acceptance, undefined)
  f.append({ update: [{ id: member.id, acceptance: [] }] })
  assert.deepEqual(byName(f.live(), 'w1').acceptance, [])
  f.markReported('w1')
  const reportNo = byName(f.live(), 'w1').report
  const result = await f.call('swarm_review', {
    worker: 'w1', report: reportNo, verdict: 'pass', evidence: 'Reviewed without declared acceptance commands.',
    residualRisk: 'No declared commands existed to rerun.',
    verification: [{ claim: 'Code inspected', method: 'inspect', observed: 'Logic matches brief.', outcome: 'confirmed' }],
  })
  assert.equal(result, `Recorded pass for #${reportNo}`)
})

test('swarm_review pass rejects inspect-only and refuted acceptance entries even with another confirmed entry', async t => {
  const f = makeHarness(t, {
    workers: [{
      name: 'w1', brief: 'Build fixture with acceptance.',
      acceptance: [{ command: 'npm test', expect: 'exit 0' }],
    }],
  })
  f.markReported('w1')
  const reportNo = byName(f.live(), 'w1').report
  for (const verification of [
    [{ claim: 'Inspected the test command', method: 'inspect', command: 'npm test', observed: 'Saw command.', outcome: 'confirmed' },
      { claim: 'Node version', method: 'rerun', command: 'node --version', observed: 'v24', outcome: 'confirmed' }],
    [{ claim: 'Rerun failed', method: 'rerun', command: 'npm test', observed: 'one failure', outcome: 'refuted' },
      { claim: 'Node version', method: 'rerun', command: 'node --version', observed: 'v24', outcome: 'confirmed' }],
  ]) {
    await assert.rejects(
      f.call('swarm_review', {
        worker: 'w1', report: reportNo, verdict: 'pass', evidence: 'Ran checks.',
        residualRisk: 'Only the fixture was checked.', verification,
      }),
      /must cover every declared acceptance command/,
    )
  }
  assert.equal(byName(f.live(), 'w1').verdict, 'pending')
})

test('swarm_review runs board.review validation before acceptance coverage checks', async t => {
  const f = makeHarness(t, {
    workers: [{
      name: 'w1', brief: 'Build fixture.',
      acceptance: [{ command: 'npm test', expect: 'exit 0' }],
    }],
  })
  f.markReported('w1')
  await assert.rejects(
    f.call('swarm_review', {
      worker: 'w1', report: 99999, verdict: 'pass', evidence: 'Wrong report number.',
      residualRisk: 'Report number is stale.',
      verification: [{ claim: 'x', method: 'inspect', observed: 'y', outcome: 'confirmed' }],
    }),
    /Review the latest pending report on the board\./,
  )
})

test('swarm_board schema exposes limit, latest, kind and query optional parameters', t => {
  const f = makeHarness(t)
  const schema = f.tools.get('swarm_board').parameters
  assert.equal(schema.properties.limit.type, 'integer')
  assert.equal(schema.properties.latest.type, 'boolean')
  assert.equal(schema.properties.kind.type, 'string')
  assert.equal(schema.properties.query.type, 'string')
  for (const key of ['limit', 'latest', 'kind', 'query']) {
    assert.equal((schema.required ?? []).includes(key), false, `${key} must stay optional`)
  }
  assert.match(schema.properties.kind.description, /kind/)
  assert.match(schema.properties.query.description, /case-insensitive/i)
})

test('swarm_board defaults to latest 20 matching posts and pages with after/limit', async t => {
  const f = makeHarness(t)
  for (let i = 0; i < 30; i++) {
    f.append({ posts: [note('coordinator', [], 'post', `Public chatter message ${i + 1}`)] })
  }
  const latestText = await f.call('swarm_board', {})
  assert.equal(postNumbers(latestText).length, 20)
  const allNos = f.live().posts.map(p => p.no)
  assert.deepEqual(postNumbers(latestText), allNos.slice(-20))

  const forwardText = await f.call('swarm_board', { after: 0, limit: 5 })
  const forwardNos = postNumbers(forwardText)
  assert.deepEqual(forwardNos, allNos.filter(n => n > 0).slice(0, 5))
  const lastForwardNo = forwardNos[forwardNos.length - 1]
  assert.match(forwardText, /Call swarm_board with after:\s*\d+/)
  assert.match(forwardText, new RegExp(`Call swarm_board with after: ${lastForwardNo} to continue\\.`))
  assert.doesNotMatch(forwardText, /\/swarm board \d+/)

  const nextPageText = await f.call('swarm_board', { after: lastForwardNo, limit: 5 })
  assert.deepEqual(postNumbers(nextPageText), allNos.filter(n => n > lastForwardNo).slice(0, 5))

  const explicitLatest = await f.call('swarm_board', { after: 0, limit: 4, latest: true })
  assert.deepEqual(postNumbers(explicitLatest), allNos.slice(-4))
})

test('swarm_board strips @ on member filter and rejects non-positive limit', async t => {
  const f = makeHarness(t)
  f.append({ posts: [note('w1', [LEAD], 'post', 'Message from w1 about alpha')] })
  f.append({ posts: [note('coordinator', ['other-target'], 'post', 'Message not addressed to w1')] })
  f.append({ posts: [note('coordinator', ['w1'], 'post', 'Message addressed to w1')] })
  f.append({ posts: [note('coordinator', ['w1'], 'post', 'Second message addressed to w1')] })

  const filtered = await f.call('swarm_board', { member: '@w1', after: 0, limit: 10 })
  const nos = postNumbers(filtered)
  assert.equal(nos.length >= 2, true)
  for (const p of f.live().posts.filter(p => nos.includes(p.no))) {
    const matches = p.from === 'w1' || p.to.includes('w1')
    assert.equal(matches, true, `post #${p.no} should match w1`)
  }

  await assert.rejects(f.call('swarm_board', { limit: 0 }), /limit must be a positive integer\./)
  await assert.rejects(f.call('swarm_board', { limit: -3 }), /limit must be a positive integer\./)
  await assert.rejects(f.call('swarm_board', { limit: 1.5 }))
})

test('swarm_board passes kind and query arguments without tool-layer parameter errors', async t => {
  const f = makeHarness(t)
  const text = await f.call('swarm_board', { kind: 'post', query: 'brief', limit: 5 })
  assert.equal(typeof text, 'string')
  assert.match(text, /Guardrail test board \[active\]/)
})

test('swarm_manage description and schema document recover, paused members, auditor and current CLI facts', t => {
  const f = makeHarness(t)
  const manage = f.tools.get('swarm_manage')
  assert.deepEqual(manage.parameters.properties.action.enum, ['revise', 'remove', 'model', 'recover'])
  assert.match(manage.description, /recover/)
  assert.match(manage.description, /paused/)
  assert.match(manage.description, /auditor/)
  assert.match(manage.parameters.properties.member.description, /@/)
  assert.match(manage.description, /CLI members cannot be resumed in place/)
  assert.doesNotMatch(manage.description, /CLI mock executor members/)

  const assign = f.tools.get('swarm_assign')
  const workerRoute = assign.parameters.properties.workers.items.properties.route
  assert.deepEqual(workerRoute.properties.executor.enum, ['dsh', 'codex', 'agy', 'grok', 'opencode'])
  assert.deepEqual(assign.parameters.properties.verifier_route.properties.executor.enum, ['dsh', 'codex', 'agy', 'grok', 'opencode'])
  assert.match(workerRoute.description, /codex and grok launch real local CLIs/i)
  assert.match(workerRoute.description, /opencode also launches the real local OpenCode CLI/i)
  assert.match(workerRoute.description, /allowUnsandboxedOpencode/)
  assert.match(workerRoute.description, /only agy is simulated/i)
  assert.match(assign.parameters.properties.verifier_route.description, /optional dsh or cli route/i)
  assert.doesNotMatch(workerRoute.description, /mock preview executor/i)
  assert.doesNotMatch(assign.parameters.properties.verifier_route.description, /mock preview executor/i)
})

test('swarm_manage strips leading @ on member for remove and revise', async t => {
  const f = makeHarness(t)
  await f.call('swarm_manage', { action: 'remove', member: '@w1', void_reports: true })
  assert.equal(f.removed.length, 1)
  assert.equal(f.removed[0].name, 'w1')
  assert.equal(f.removed[0].opts.voidReports, true)

  await f.call('swarm_manage', { action: 'revise', member: '@w1', brief: 'Revised brief after @ handle.' })
  assert.equal(byName(f.live(), 'w1').brief, 'Revised brief after @ handle.')
})

test('swarm_manage and swarm_review reject calls from unauthorized roles', async t => {
  const f = makeHarness(t)
  const workerAgent = f.agentFor('w1')
  await assert.rejects(
    f.call('swarm_manage', { action: 'recover', member: 'w1' }, workerAgent),
    /This action is unavailable to this swarm member\./,
  )
  await assert.rejects(
    f.call('swarm_review', {
      worker: 'w1', report: 1, verdict: 'pass', evidence: 'Self review attempt',
      residualRisk: 'Unauthorized role test', verification: [],
    }, workerAgent),
    /This action is unavailable to this swarm member\./,
  )
})

const finishBaseArgs = () => ({
  summary: 'All deliverables verified and closed in fixture.',
  seam_skip_reason: 'Fixture module has no cross-module seam to smoke.',
  no_repo_reason: 'Fixture directory is a temporary non-git folder outside version control.',
})

function harnessWithRoutes(t, { workerRoute, verifierRoute } = {}) {
  const f = makeHarness(t, { plan: false })
  f.append(plan(f.live(), {
    workers: [{ name: 'w1', brief: 'Routed CLI work.', ...(workerRoute ? { route: workerRoute } : {}) }],
    ...(verifierRoute ? { verifier_route: verifierRoute } : {}),
  }))
  return f
}

function signPassAsRoute(f) {
  const worker = byName(f.live(), 'w1')
  f.append({ update: [{ id: worker.id, cursor: worker.briefNo, started: true }] })
  f.append(report(f.live(), byName(f.live(), 'w1'), 'Delivered real CLI work.', worker.briefNo,
    { changes: 'Delivered real CLI work.' }))
  const reportPost = f.live().posts.find(p => p.kind === 'report')
  const verifier = byName(f.live(), worker.reviewer)
  f.append(review(f.live(), verifier, {
    worker: 'w1', report: byName(f.live(), 'w1').report, verdict: 'pass',
    evidence: 'Checked the delivered evidence line by line.',
    residualRisk: 'Only the local fixture path was verified.',
    verification: [{ claim: 'Delivered work matches brief.', method: 'inspect', observed: 'Matches brief.', outcome: 'confirmed' }],
  }))
  return { reportPost, reviewPost: f.live().posts.find(p => p.kind === 'review') }
}

test('swarm_finish schema exposes optional mock_preview boolean parameter', t => {
  const f = makeHarness(t)
  const schema = f.tools.get('swarm_finish').parameters
  assert.equal(schema.properties.mock_preview.type, 'boolean')
  assert.match(schema.properties.mock_preview.description, /mock preview/i)
  assert.equal((schema.required ?? []).includes('mock_preview'), false)
})

test('swarm_finish blocks closing when a current pass review is mock and mock_preview is omitted or false', async t => {
  const f = makeHarness(t)
  const { reviewPost } = f.signPassDirect('w1')
  reviewPost.fact.mock = true
  assert.equal(reviewPost.fact.mock, true)

  await assert.rejects(f.call('swarm_finish', finishBaseArgs()), error => {
    assert.match(error.message, /@w1 has only mock preview verification/)
    assert.match(error.message, /mock_preview: true/)
    return true
  })
  assert.equal(f.closed.length, 0)
  assert.equal(f.live().phase, 'active')

  await assert.rejects(f.call('swarm_finish', { ...finishBaseArgs(), mock_preview: false }), /has only mock preview verification/)
  assert.equal(f.closed.length, 0)
})

test('swarm_finish with mock_preview: true closes a mock round and stamps finish fact.mock = true', async t => {
  const f = makeHarness(t)
  const { reviewPost } = f.signPassDirect('w1')
  reviewPost.fact.mock = true
  const result = await f.call('swarm_finish', { ...finishBaseArgs(), mock_preview: true })
  assert.equal(result, 'Whale Pod complete. Deliver the verified summary to the user.')
  assert.equal(f.closed.length, 1)
  assert.equal(f.closed[0].phase, 'complete')
  const finishPosts = f.closed[0].posts.filter(p => p.fact?.type === 'finish')
  assert.equal(finishPosts.length, 1)
  assert.equal(finishPosts[0].fact.mock, true)
  assert.equal(finishPosts[0].fact.skipReason, finishBaseArgs().seam_skip_reason)
})

test('swarm_finish with only real pass reviews (mock undefined) closes without mock_preview and leaves finish unmarked', async t => {
  const f = makeHarness(t)
  const { reviewPost } = f.signPassDirect('w1')
  assert.equal(reviewPost.fact.mock, undefined)
  const result = await f.call('swarm_finish', finishBaseArgs())
  assert.equal(result, 'Whale Pod complete. Deliver the verified summary to the user.')
  assert.equal(f.closed.length, 1)
  const fact = f.closed[0].posts.find(p => p.fact?.type === 'finish').fact
  assert.equal('mock' in fact, false)
})

test('swarm_finish with mock_preview: true marks finish fact even when pass is real', async t => {
  const f = makeHarness(t)
  f.signPassDirect('w1')
  const result = await f.call('swarm_finish', { ...finishBaseArgs(), mock_preview: true })
  assert.equal(result, 'Whale Pod complete. Deliver the verified summary to the user.')
  const fact = f.closed[0].posts.find(p => p.fact?.type === 'finish').fact
  assert.equal(fact.mock, true)
})

test('swarm_finish mixed round names only the mock-verified workers in its error', async t => {
  const f = makeHarness(t, {
    workers: [
      { name: 'w1', brief: 'Simulated CLI executor worker.' },
      { name: 'w2', brief: 'Real DSH worker.' },
    ],
    verify: 'self',
  })
  const first = f.signPassDirect('w1')
  first.reviewPost.fact.mock = true
  f.signPassDirect('w2')

  await assert.rejects(f.call('swarm_finish', finishBaseArgs()), error => {
    const namesPart = error.message.split(' has only mock preview verification')[0]
    assert.equal(namesPart.includes('@w1'), true)
    assert.equal(namesPart.includes('@w2'), false)
    return true
  })
  assert.equal(f.closed.length, 0)

  const result = await f.call('swarm_finish', { ...finishBaseArgs(), mock_preview: true })
  assert.equal(result, 'Whale Pod complete. Deliver the verified summary to the user.')
  assert.equal(f.closed[0].posts.find(p => p.fact?.type === 'finish').fact.mock, true)
})

test('real codex, grok and opencode reports and reviews carry no mock marker and close without mock_preview', async t => {
  for (const [workerExecutor, verifierExecutor] of [['codex', 'grok'], ['grok', 'codex'], ['codex', 'codex'], ['grok', 'grok'], ['opencode', 'codex'], ['codex', 'opencode'], ['opencode', 'opencode']]) {
    const f = harnessWithRoutes(t, { workerRoute: { executor: workerExecutor }, verifierRoute: { executor: verifierExecutor } })
    const { reportPost, reviewPost } = signPassAsRoute(f)
    assert.equal('mock' in reportPost.fact, false, `${workerExecutor} worker report must not be marked mock`)
    assert.equal('mock' in reviewPost.fact, false, `${verifierExecutor} verifier review must not be marked mock`)
    const result = await f.call('swarm_finish', finishBaseArgs())
    assert.equal(result, 'Whale Pod complete. Deliver the verified summary to the user.')
    const fact = f.closed[0].posts.find(p => p.fact?.type === 'finish').fact
    assert.equal('mock' in fact, false, `${workerExecutor}/${verifierExecutor} finish must not be marked mock`)
  }
})

test('agy mock verifier review is marked mock:true and swarm_finish requires mock_preview:true', async t => {
  const f = harnessWithRoutes(t, { verifierRoute: { executor: 'agy' } })
  const { reportPost, reviewPost } = signPassAsRoute(f)
  assert.equal('mock' in reportPost.fact, false, 'DSH worker report is not mock')
  assert.equal(reviewPost.fact.mock, true)

  await assert.rejects(f.call('swarm_finish', finishBaseArgs()), /@w1 has only mock preview verification/)
  assert.equal(f.closed.length, 0)
  const result = await f.call('swarm_finish', { ...finishBaseArgs(), mock_preview: true })
  assert.equal(result, 'Whale Pod complete. Deliver the verified summary to the user.')
  assert.equal(f.closed[0].posts.find(p => p.fact?.type === 'finish').fact.mock, true)
})

test('agy mock report with a real DSH verifier pass still requires mock_preview:true to close', async t => {
  const f = harnessWithRoutes(t, { workerRoute: { executor: 'agy' } })
  const { reportPost, reviewPost } = signPassAsRoute(f)
  assert.equal(reportPost.fact.mock, true)
  assert.equal('mock' in reviewPost.fact, false, 'the DSH verifier review itself stays unmarked')

  await assert.rejects(f.call('swarm_finish', finishBaseArgs()), /@w1 has only mock preview verification/)
  assert.equal(f.closed.length, 0)
  const result = await f.call('swarm_finish', { ...finishBaseArgs(), mock_preview: true })
  assert.equal(result, 'Whale Pod complete. Deliver the verified summary to the user.')
  assert.equal(f.closed[0].posts.find(p => p.fact?.type === 'finish').fact.mock, true)
})
