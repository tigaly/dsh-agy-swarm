import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EVENT, byName, openBoard, plan, projection } from '../src/board.js'
import { repositoryOf } from '../src/seam.js'
import { normalizeOwnsList, registerSwarmTools } from '../src/tools.js'

function makeHarness(t, options = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-tools-'))
  t.after(() => { fs.rmSync(tmpDir, { recursive: true, force: true }) })

  const workdir = options.workdir ?? tmpDir
  const root = {
    id: 'root-agent',
    session: { header: {} },
    model: { current: () => ({ provider: 'test-provider', model: 'test-model' }) },
  }
  const initial = openBoard(root, 'Owns normalization board')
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
  if (options.workers) {
    append(plan(state.board, { workers: options.workers, verify: options.verify ?? 'self' }))
  }

  const tools = new Map()
  const published = []
  const live = () => state.board
  const ctx = {
    agents: { get: id => (id === root.id ? root : undefined) },
    get(name) {
      if (name === 'workingDirectory') return { get: () => workdir }
      return undefined
    },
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
    current: (_root, boardId) => (boardId === live().id ? live() : undefined),
    locate(agent) {
      const member = live().members.find(m => m.id === agent?.id)
      return member ? { root, board: live(), member } : undefined
    },
    require(agent, roles) {
      const found = this.locate(agent)
      if (!found || found.board.phase !== 'active' || found.member.state === 'killed'
        || (roles && !roles.includes(found.member.role))) {
        throw new Error('This action is unavailable to this swarm member.')
      }
      return found
    },
    async publish(_root, _id, delta) {
      published.push(delta)
      append(delta)
    },
    async validateRoute() {},
    assertRouteAuthorized() {},
    async resolveDefaultRoute() { return { origin: 'inherited' } },
    validateAssignments() {},
  }

  registerSwarmTools(ctx, rt, { mode: { enabled: () => true }, auto: null })

  return {
    root, tmpDir, workdir, live, published,
    call: (name, args) => tools.get(name).execute(args, {
      agent: root,
      signal: new AbortController().signal,
    }),
  }
}

test('normalizeOwnsList returns undefined for undefined and [] for empty array', t => {
  assert.equal(normalizeOwnsList(undefined, '/repo/root'), undefined)
  assert.deepEqual(normalizeOwnsList([], '/repo/root'), [])
  assert.equal(normalizeOwnsList(undefined), undefined)
  assert.deepEqual(normalizeOwnsList([]), [])
})

test('normalizeOwnsList normalizes backslashes, ./ prefixes, inner .. and deduplicates', t => {
  const result = normalizeOwnsList([
    './src/a.js',
    'src\\a.js',
    'src/./sub/../b.js',
    '.\\src\\c\\..\\b.js',
  ], '/repo/root')
  assert.deepEqual(result, ['src/a.js', 'src/b.js'])
})

test('normalizeOwnsList converts absolute paths inside repoRoot to relative POSIX paths', t => {
  const repo = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'whale-tools-')))
  t.after(() => { fs.rmSync(repo, { recursive: true, force: true }) })
  const absNative = path.join(repo, 'src', 'deep', 'file.js')
  const absForward = absNative.replace(/\\/g, '/')
  const result = normalizeOwnsList([absNative, absForward], repo)
  assert.deepEqual(result, ['src/deep/file.js'])
})

test('normalizeOwnsList handles drive-letter absolute paths against drive-letter repoRoot', t => {
  assert.deepEqual(
    normalizeOwnsList(['Z:/synthetic-repo/src\\a.js', './src/a.js'], 'Z:/synthetic-repo'),
    ['src/a.js'],
  )
})

test('normalizeOwnsList rejects absolute paths outside repoRoot', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-tools-'))
  t.after(() => { fs.rmSync(base, { recursive: true, force: true }) })
  const repo = path.join(base, 'repo')
  const outside = path.join(base, 'outside-repo', 'a.js')
  assert.throws(() => normalizeOwnsList([outside], repo), /outside the repository root/)
  assert.throws(() => normalizeOwnsList(['Z:/other-repo/src/a.js'], 'Z:/synthetic-repo'), /outside the repository root/)
})

test('normalizeOwnsList rejects relative paths that escape via ..', t => {
  assert.throws(() => normalizeOwnsList(['../outside.js'], '/repo'), /escapes the repository root/)
  assert.throws(() => normalizeOwnsList(['src/../../outside.js'], '/repo'), /escapes the repository root/)
  assert.throws(() => normalizeOwnsList(['..\\outside.js'], '/repo'), /escapes the repository root/)
})

test('normalizeOwnsList rejects non-array values and blank or non-string entries', t => {
  assert.throws(() => normalizeOwnsList('src/a.js', '/repo'), /owns must be an array/)
  assert.throws(() => normalizeOwnsList([123], '/repo'), /non-empty path string/)
  assert.throws(() => normalizeOwnsList(['   '], '/repo'), /non-empty path string/)
})

test('swarm_assign normalizes relative and absolute owns into repository-relative POSIX paths', async t => {
  const repoRoot = repositoryOf(process.cwd())
  assert.equal(typeof repoRoot, 'string')
  const h = makeHarness(t, { workdir: repoRoot })
  const result = await h.call('swarm_assign', {
    verify: 'self',
    workers: [{
      name: 'w1',
      brief: 'Own package.json and src/alias.js for this assignment.',
      owns: ['./package.json', 'src\\alias.js', path.join(repoRoot, 'package.json')],
    }],
  })
  assert.match(result, /Assigned @w1\./)
  assert.deepEqual(byName(h.live(), 'w1').owns, ['package.json', 'src/alias.js'])
})

test('swarm_assign rejects absolute owns outside repository before publishing assignments', async t => {
  const repoRoot = repositoryOf(process.cwd())
  const h = makeHarness(t, { workdir: repoRoot })
  const outside = path.join(path.dirname(repoRoot), 'outside-owns-fixture.js')
  await assert.rejects(
    h.call('swarm_assign', {
      verify: 'self',
      workers: [{ name: 'w1', brief: 'Should be rejected.', owns: [outside] }],
    }),
    /outside the repository root/,
  )
  assert.equal(h.live().members.some(m => m.name === 'w1'), false)
  assert.equal(h.published.length, 0)
})

test('swarm_manage revise normalizes owns against repository root and strips @member', async t => {
  const repoRoot = repositoryOf(process.cwd())
  const h = makeHarness(t, {
    workdir: repoRoot,
    workers: [{ name: 'w1', brief: 'Initial brief.', owns: ['src/a.js'], cwd: repoRoot }],
  })
  const result = await h.call('swarm_manage', {
    action: 'revise',
    member: '@w1',
    brief: 'Revised brief with normalized ownership.',
    owns: [path.join(repoRoot, 'src', 'b.js'), '.\\src\\b.js', 'src/./c.js'],
  })
  assert.equal(result, 'Updated @w1')
  assert.deepEqual(byName(h.live(), 'w1').owns, ['src/b.js', 'src/c.js'])
  assert.equal(byName(h.live(), 'w1').brief, 'Revised brief with normalized ownership.')
})

test('swarm_manage revise keeps existing ownership when owns is omitted', async t => {
  const repoRoot = repositoryOf(process.cwd())
  const h = makeHarness(t, {
    workdir: repoRoot,
    workers: [{ name: 'w1', brief: 'Initial brief.', owns: ['src/keep.js'] }],
  })
  assert.deepEqual(byName(h.live(), 'w1').owns, ['src/keep.js'])
  await h.call('swarm_manage', {
    action: 'revise',
    member: 'w1',
    brief: 'Brief only revision without ownership change.',
  })
  assert.deepEqual(byName(h.live(), 'w1').owns, ['src/keep.js'])
})

test('swarm_manage revise passes owns: [] through tools.js to board.revise without tools-layer parameter errors', async t => {
  const repoRoot = repositoryOf(process.cwd())
  assert.deepEqual(normalizeOwnsList([], repoRoot), [])
  const h = makeHarness(t, {
    workdir: repoRoot,
    workers: [{ name: 'w1', brief: 'Initial brief.', owns: ['src/a.js'] }],
  })
  try {
    const result = await h.call('swarm_manage', {
      action: 'revise',
      member: '@w1',
      brief: 'Revision with empty ownership array.',
      owns: [],
    })
    // After board.js relaxes empty owns (branch B), revise succeeds end to end.
    assert.equal(result, 'Updated @w1')
  } catch (err) {
    // On baseline board.js, board.revise itself rejects empty owns. What matters here
    // is that tools.js did NOT reject [] in normalizeOwnsList before board.revise ran.
    assert.match(err.message, /owns must list the files this worker now owns\./)
  }
  const briefNow = byName(h.live(), 'w1').brief
  assert.equal(['Initial brief.', 'Revision with empty ownership array.'].includes(briefNow), true)
})
