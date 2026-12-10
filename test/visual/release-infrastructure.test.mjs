import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { resolve } from 'node:path'
import { findRuntimeEntry, runtimeCandidates } from '../../tools/test-loader.mjs'
import { checkLockfile, packageVersions, parseArgs } from '../../tools/release-check.mjs'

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

test('R7 release-check validates channel arguments and reads the locked RC package identities', () => {
  assert.deepEqual(parseArgs(['--channel', 'rc', '--runtime', 'runtime/index.js', '--browser']),
    { channel: 'rc', runtime: 'runtime/index.js', browser: true, help: false })
  assert.throws(() => parseArgs(['--runtime', 'runtime/index.js']), /requires --channel/)
  assert.throws(() => parseArgs(['--channel', 'beta']), /rc or alpha/)
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
  const versions = packageVersions(resolve('index.js'))
  for (const [name, version] of Object.entries(versions)) assert.equal(version, manifest.devDependencies[name])
})
