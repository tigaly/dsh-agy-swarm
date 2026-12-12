import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const HELPER = fileURLToPath(new URL('../tools/install-profile.mjs', import.meta.url))

const LEGACY = 'dsh-agy-swarm'
const CURRENT = '@tigaly/dsh-whale-pod'

function sandbox(fn) {
  const root = mkdtempSync(join(process.env.SWARM_TMP || tmpdir(), 'install-profile-'))
  try {
    return fn(root)
  } finally {
    if (process.env.SWARM_KEEP_TMP !== '1') rmSync(root, { recursive: true, force: true })
  }
}

function prepare(root, { name = CURRENT, bundles = [LEGACY], dependencies = { [LEGACY]: 'file:old.tgz' }, patchName = LEGACY, patchText } = {}) {
  const target = join(root, 'node_modules', name)
  for (const rel of ['lib/client.js', 'lib/avatar.js', 'lib/typert.host.js', 'index.js', 'src/service.js', 'src/runtime.js']) {
    mkdirSync(join(target, rel, '..'), { recursive: true })
    writeFileSync(join(target, rel), '\n')
  }
  writeFileSync(join(target, 'package.json'), JSON.stringify({ name, version: '0.8.0' }))
  const manifest = join(root, 'package.json')
  writeFileSync(manifest, JSON.stringify({ name: 'profile', dependencies, dsh: { profile: { bundles } } }))
  const patch = join(root, 'cordis.patch.yml')
  writeFileSync(patch, patchText ?? `- id: agy-swarm\n  name: ${patchName}\n  config:\n    quietMs: 15000\n`)
  return { target, manifest, patch }
}

function run(args, { expectFailure = false } = {}) {
  const install = () => execFileSync(process.execPath, [HELPER, ...args], { encoding: 'utf8', stdio: 'pipe' })
  if (expectFailure) assert.throws(install, error => Number.isInteger(error.status) && error.status !== 0)
  else install()
}

const read = file => JSON.parse(readFileSync(file, 'utf8'))
const args = (ctx, spec = 'file:new.tgz', pkgId = CURRENT) => [ctx.target, ctx.manifest, ctx.patch, spec, pkgId, LEGACY]

test('migration preserves YAML comments and quoted or reordered keys, and initializes the bundle list', () => sandbox(root => {
  const patchText = "- name: dsh-agy-swarm # keep this\r\n  id: 'agy-swarm'\r\n  config: {quietMs: 15000}\r\n"
  const ctx = prepare(root, { patchText })
  const manifest = read(ctx.manifest)
  delete manifest.dsh
  writeFileSync(ctx.manifest, JSON.stringify(manifest))
  run(args(ctx))
  assert.deepEqual(read(ctx.manifest).dsh.profile.bundles, [CURRENT])
  assert.equal(readFileSync(ctx.patch, 'utf8'), patchText.replace(LEGACY, "'" + CURRENT + "'"))
}))

test('an ambiguous or mismatched override leaves both profile files untouched', () => sandbox(root => {
  for (const patchText of ['- id: agy-swarm\n- id: agy-swarm\n', '- id: agy-swarm\n  name: unrelated\n']) {
    const ctx = prepare(root, { patchText })
    const before = readFileSync(ctx.manifest, 'utf8')
    run(args(ctx), { expectFailure: true })
    assert.equal(readFileSync(ctx.manifest, 'utf8'), before)
    assert.equal(readFileSync(ctx.patch, 'utf8'), patchText)
  }
}))

test('block-style override migration retains the comment, following field and line endings', () => sandbox(root => {
  for (const style of ['|-', '>-']) for (const eol of ['\n', '\r\n']) {
    const patchText = ['- id: agy-swarm', '  name: ' + style + ' # keep', '    ' + LEGACY, '  config: {quietMs: 42}', ''].join(eol)
    const ctx = prepare(root, { patchText })
    run(args(ctx))
    assert.equal(readFileSync(ctx.patch, 'utf8'), patchText.replace(LEGACY, CURRENT))
  }
}))

test('migration rewrites the dependency key, bundle list and override name in one pass', () => sandbox(root => {
  const ctx = prepare(root)
  run(args(ctx))
  const manifest = read(ctx.manifest)
  assert.deepEqual(manifest.dependencies, { [CURRENT]: 'file:new.tgz' })
  assert.deepEqual(manifest.dsh.profile.bundles, [CURRENT])
  assert.match(readFileSync(ctx.patch, 'utf8'), /- id: agy-swarm\n {2}name: '@tigaly\/dsh-whale-pod'\n/)
  assert.equal(read(join(ctx.target, 'package.json')).name, CURRENT)
}))

test('migration collapses a half-done profile that already lists both names', () => sandbox(root => {
  const ctx = prepare(root, { bundles: ['dsh-pet', LEGACY, CURRENT] })
  run(args(ctx))
  const bundles = read(ctx.manifest).dsh.profile.bundles
  assert.deepEqual(bundles, ['dsh-pet', CURRENT])
  assert.equal(bundles.filter(item => item === CURRENT).length, 1)
}))

test('migration collapses a duplicated legacy entry without reordering other bundles', () => sandbox(root => {
  const ctx = prepare(root, { bundles: ['dsh-pet', LEGACY, 'dsh-free-search', LEGACY] })
  run(args(ctx))
  assert.deepEqual(read(ctx.manifest).dsh.profile.bundles, ['dsh-pet', CURRENT, 'dsh-free-search'])
}))

test('a mismatched extracted package name is rejected before any file is written', () => sandbox(root => {
  const ctx = prepare(root, { name: LEGACY })
  const before = readFileSync(ctx.manifest, 'utf8')
  run(args(ctx), { expectFailure: true })
  assert.equal(readFileSync(ctx.manifest, 'utf8'), before)
  assert.equal(readFileSync(ctx.patch, 'utf8'), `- id: agy-swarm\n  name: ${LEGACY}\n  config:\n    quietMs: 15000\n`)
}))

test('override name is updated when config precedes it and nested rule names stay untouched', () => sandbox(root => {
  const patchText = [
    '- id: agy-swarm',
    '  config:',
    '    rules:',
    '      - name: API',
    '        keywords: [x]',
    '  name: dsh-agy-swarm',
    '',
  ].join('\n')
  const ctx = prepare(root, { patchText })
  run(args(ctx))
  const text = readFileSync(ctx.patch, 'utf8')
  assert.match(text, / {2}name: '@tigaly\/dsh-whale-pod'/)
  assert.match(text, /- name: API/)
  assert.doesNotMatch(text, /dsh-agy-swarm/)
}))

test('invalid manifest containers fail before either the bundle or the override is rewritten', () => sandbox(root => {
  const ctx = prepare(root)
  const originalPatch = readFileSync(ctx.patch, 'utf8')
  for (const invalid of [[], { dependencies: [] }, { dsh: [] }, { dsh: { profile: [] } }]) {
    const before = JSON.stringify(invalid)
    writeFileSync(ctx.manifest, before)
    run(args(ctx), { expectFailure: true })
    assert.equal(readFileSync(ctx.manifest, 'utf8'), before)
    assert.equal(readFileSync(ctx.patch, 'utf8'), originalPatch)
  }
}))
