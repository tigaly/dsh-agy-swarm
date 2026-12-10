#!/usr/bin/env node
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const CHANNELS = Object.freeze({
  rc: { version: '0.2.2-rc.5', variable: 'DSH_RC_RUNTIME' },
  alpha: { version: '0.2.3-alpha.4', variable: 'DSH_ALPHA_RUNTIME' },
})
const PACKAGES = ['@deepseek-ai/dsh-llm', '@deepseek-ai/dsh-session', '@deepseek-ai/dsh-tools']
const help = `Whale Pod reproducible release checks

Usage:
  node tools/release-check.mjs
  node tools/release-check.mjs --channel rc --runtime /path/to/dsh/index.js
  node tools/release-check.mjs --channel alpha --runtime /path/to/dsh/index.js --browser
  DSH_RC_RUNTIME=/rc/dsh/index.js DSH_ALPHA_RUNTIME=/alpha/dsh/index.js node tools/release-check.mjs

Options:
  --channel rc|alpha   Check one host channel (default: both, when their env vars exist)
  --runtime FILE       Extracted dsh/index.js for the single selected channel
  --browser            Also run real Edge cases (equivalent to SWARM_PREVIEW_BROWSER_TEST=1)
  -h, --help           Show this help

Without a runtime, the channel is explicitly SKIP, never PASS. The default command still
validates package.json against package-lock.json and performs no installation or network access.
`

export function parseArgs(argv) {
  const options = { channel: null, runtime: null, browser: false, help: false }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '-h' || arg === '--help') options.help = true
    else if (arg === '--browser') options.browser = true
    else if (arg === '--channel' || arg === '--runtime') {
      const value = argv[++index]
      if (!value || value.startsWith('--')) throw new Error(`${arg} requires a value.`)
      if (arg === '--channel') {
        if (!Object.hasOwn(CHANNELS, value)) throw new Error('--channel must be rc or alpha.')
        options.channel = value
      } else options.runtime = value
    } else throw new Error(`Unknown option: ${arg}`)
  }
  if (options.runtime && !options.channel) throw new Error('--runtime requires --channel rc or --channel alpha.')
  return options
}

export function checkLockfile(root = process.cwd()) {
  const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
  const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'))
  assert.equal(lock.lockfileVersion, 3, 'npm lockfileVersion must be 3.')
  assert.equal(lock.name, manifest.name)
  assert.equal(lock.version, manifest.version)
  const lockedRoot = lock.packages?.['']
  assert.ok(lockedRoot, 'package-lock.json is missing its root package.')
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'engines']) {
    assert.deepEqual(lockedRoot[field], manifest[field], `package-lock.json root ${field} is stale.`)
  }
  console.log(`PASS lockfile: ${manifest.name}@${manifest.version}, lockfileVersion 3, manifest fields synchronized.`)
}

export function packageVersions(runtimeEntry) {
  const absolute = resolve(runtimeEntry)
  if (!existsSync(absolute)) throw new Error(`DSH runtime entry does not exist: ${absolute}`)
  const require = createRequire(absolute)
  const versions = {}
  for (const name of PACKAGES) {
    const manifestPath = require.resolve(`${name}/package.json`)
    versions[name] = JSON.parse(readFileSync(manifestPath, 'utf8')).version
  }
  return versions
}

function runChannel(channel, runtimeEntry, browser) {
  const expected = CHANNELS[channel].version
  const versions = packageVersions(runtimeEntry)
  for (const [name, actual] of Object.entries(versions)) {
    assert.equal(actual, expected, `${channel} runtime has ${name}@${actual}; expected ${expected}. Refusing a mixed-channel result.`)
  }
  const absolute = resolve(runtimeEntry)
  console.log(`PASS ${channel} runtime identity: ${PACKAGES.map(name => `${name}@${versions[name]}`).join(', ')}`)
  const npmCli = process.env.npm_execpath
  const command = npmCli ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const args = npmCli ? [npmCli, 'test'] : ['test']
  const env = {
    ...process.env,
    DSH_RUNTIME_ENTRY: absolute,
    ...(browser && { SWARM_PREVIEW_BROWSER_TEST: '1' }),
  }
  delete env.DSH_ASAR
  const result = spawnSync(command, args, { stdio: 'inherit', env, shell: !npmCli && process.platform === 'win32' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${channel} npm test failed with exit code ${result.status}.`)
  console.log(`PASS ${channel} npm test${browser ? ' (including real Edge)' : ''}.`)
}

async function main(argv) {
  const options = parseArgs(argv)
  if (options.help) { console.log(help); return }
  checkLockfile()
  const selected = options.channel ? [options.channel] : Object.keys(CHANNELS)
  let passed = 0
  let skipped = 0
  for (const channel of selected) {
    const runtime = options.runtime || process.env[CHANNELS[channel].variable]
      || (options.channel && process.env.DSH_RUNTIME_ENTRY)
    if (!runtime) {
      skipped++
      console.log(`SKIP ${channel}: provide ${CHANNELS[channel].variable}=/path/to/${channel}/dsh/index.js; this channel was not tested.`)
      continue
    }
    runChannel(channel, runtime, options.browser)
    passed++
  }
  const scope = options.channel
    ? `${options.channel} single-channel check complete; the full RC/Alpha matrix was not requested.`
    : skipped ? 'RC/Alpha matrix is INCOMPLETE.' : 'RC/Alpha matrix is complete.'
  console.log(`RESULT: ${passed} channel(s) passed, ${skipped} skipped. ${scope}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(`FAIL release check: ${error.message}`)
    process.exitCode = 1
  })
}
