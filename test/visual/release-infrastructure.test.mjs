import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findRuntimeEntry, runtimeCandidates } from '../../tools/test-loader.mjs'
import { checkLockfile, packageVersions, parseArgs, verifyChannel } from '../../tools/release-check.mjs'

const TOOL = fileURLToPath(new URL('../../tools/release-check.mjs', import.meta.url))

test('strict Alpha verifies its host, provider peers, session-store and the Node engine', () => {
  const root = mkdtempSync(join(tmpdir(), 'whale-channel-'))
  try {
    const hostVersion = '0.2.3-alpha.4'
    const entry = join(root, 'index.js')
    const manifest = { name: '@deepseek-ai/dsh', version: hostVersion, engines: { node: '>=22' } }
    writeFileSync(entry, '')
    writeFileSync(join(root, 'package.json'), JSON.stringify(manifest))
    for (const [name, version] of Object.entries({
      'dsh-llm': hostVersion, 'dsh-session': hostVersion, 'dsh-tools': hostVersion, 'dsh-session-store': hostVersion,
      cordis: '4.2.0-alpha.3', schemastery: '3.20.0-alpha.3',
    })) {
      const directory = join(root, 'node_modules', '@deepseek-ai', name)
      mkdirSync(directory, { recursive: true })
      writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: '@deepseek-ai/' + name, version }))
    }
    assert.equal(verifyChannel('alpha', entry, true)['@deepseek-ai/dsh-session-store'], hostVersion)
    writeFileSync(join(root, 'package.json'), JSON.stringify({ ...manifest, name: 'unrelated' }))
    assert.throws(() => verifyChannel('alpha', entry, true), /inside the DSH Host package/)
    writeFileSync(join(root, 'package.json'), JSON.stringify({ ...manifest, engines: { node: '0.1.0' } }))
    assert.throws(() => verifyChannel('alpha', entry, true), /Host requires Node/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('R7 npm lockfile matches the manifest without modifying dependency declarations', () => {
  assert.doesNotThrow(() => checkLockfile())
})

test('R7 runtime discovery is portable and explicit missing paths fail readably', () => {
  const candidates = runtimeCandidates({ LOCALAPPDATA: 'C:\\Users\\Example\\AppData\\Local' }, 'win32')
  assert.ok(candidates.some(path => path.includes('Example') && path.includes('app.asar.unpacked')))
  const installCandidates = candidates.filter(path => path !== resolve('.runtime', 'dsh', 'index.js'))
  assert.ok(installCandidates.every(path => !path.includes('pi-tmp') && !path.includes('dsh-asar')))
  assert.throws(() => findRuntimeEntry({ DSH_RUNTIME_ENTRY: resolve('missing-runtime', 'dsh', 'index.js') }),
    /selected DSH runtime does not exist[\s\S]*DSH_RUNTIME_ENTRY/)
  assert.throws(() => findRuntimeEntry({ DSH_ASAR: resolve('missing-runtime', 'app.asar') }),
    /app\.asar\.unpacked[\s\S]*archive alone cannot satisfy/)
})

test('R7 release-check validates channel arguments and refuses a plugin source entry as Host identity', () => {
  assert.deepEqual(parseArgs(['--channel', 'rc', '--runtime', 'runtime/index.js', '--browser']),
    { channel: 'rc', runtime: 'runtime/index.js', browser: true, strict: false, help: false })
  assert.deepEqual(parseArgs(['--strict']),
    { channel: null, runtime: null, browser: false, strict: true, help: false })
  assert.throws(() => parseArgs(['--runtime', 'runtime/index.js']), /requires --channel/)
  assert.throws(() => parseArgs(['--channel', 'beta']), /rc or alpha/)
  // 本仓 devDependencies 就带着这三个包；用插件自己的入口过去会打印“身份通过”，必须拒绝。
  assert.throws(() => packageVersions(resolve('index.js')), /plugin source/)
})

test('R7 dependency identity is read from an extracted Host entry, not from this plugin', () => {
  const directory = mkdtempSync(join(tmpdir(), 'agy-swarm-host-'))
  try {
    const host = join(directory, 'app.asar.unpacked', 'dsh')
    const expected = {
      '@deepseek-ai/dsh-llm': '0.2.2-rc.5',
      '@deepseek-ai/dsh-session': '0.2.2-rc.5',
      '@deepseek-ai/dsh-tools': '0.2.2-rc.5',
    }
    writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh' }))
    mkdirSync(host, { recursive: true })
    writeFileSync(join(host, 'index.js'), '')
    for (const [name, version] of Object.entries(expected)) {
      const packageDirectory = join(host, 'node_modules', ...name.split('/'))
      mkdirSync(packageDirectory, { recursive: true })
      writeFileSync(join(packageDirectory, 'package.json'), JSON.stringify({ name, version }))
      writeFileSync(join(packageDirectory, 'index.js'), '')
    }
    assert.deepEqual(packageVersions(join(host, 'index.js')), expected)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('R7 strict release mode fails when a supported channel has no runtime', () => {
  const env = { ...process.env }
  for (const name of ['DSH_RC_RUNTIME', 'DSH_ALPHA_RUNTIME', 'DSH_RUNTIME_ENTRY', 'DSH_ASAR']) delete env[name]
  const strict = spawnSync(process.execPath, [TOOL, '--strict'], { encoding: 'utf8', env })
  assert.equal(strict.status, 1)
  assert.match(strict.stdout, /PASS lockfile/)
  assert.match(strict.stdout, /SKIP rc/)
  assert.match(strict.stderr, /strict release mode/)
  // 诊断模式保持原语义：缺通道是 SKIP，退出码 0。
  const diagnostic = spawnSync(process.execPath, [TOOL], { encoding: 'utf8', env })
  assert.equal(diagnostic.status, 0)
  assert.match(diagnostic.stdout, /2 skipped/)
})
