import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { boardText, openBoard, plan } from '../src/board.js'
import { listCliModels, parseCliCatalog, assertCatalogSelection } from '../src/cli-catalog.js'
import { isCliExecutor, isMockCliExecutor, assertCliAvailable, normalizeMemberRoute } from '../src/cli-mock.js'
import { cliSelection, isCliModelId, isOpencodeModelId } from '../src/cli-models.js'
import {
  OPENCODE_AGENT_ID, assertOpencodePermissionAllowed, assertOpencodeReadOnlyPolicy, buildOpencodeInvocation,
  createOpencodeExecutor, evaluateOpencodePermission, opencodeBaseEnv, opencodeConfig, opencodePermissionRules,
  opencodeRunEnv, parseOpencodeStream, probeOpencode,
} from '../src/cli-opencode.js'
import { normalizeConfig } from '../src/config.js'

function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'whale opencode 中文-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function fakeChild({ stdout = '', stderr = '', code = 0 } = {}) {
  const child = new EventEmitter()
  child.pid = 4242
  child.stdout = new EventEmitter()
  child.stderr = new EventEmitter()
  child.stdin = { end() {} }
  child.kill = () => {}
  queueMicrotask(() => {
    setTimeout(() => {
      if (stdout) child.stdout.emit('data', Buffer.from(stdout))
      if (stderr) child.stderr.emit('data', Buffer.from(stderr))
      child.emit('close', code, null)
    }, 0)
  })
  return child
}

function hangingChild() {
  const child = new EventEmitter()
  child.pid = 4343
  child.stdout = new EventEmitter()
  child.stderr = new EventEmitter()
  child.stdin = { end() {} }
  child.kill = () => {}
  return child
}

const line = value => JSON.stringify(value) + '\n'

test('probeOpencode honors WHALE_OPENCODE_BIN and finds PATH binaries including Windows shims', t => {
  const dir = temporary(t)
  const name = process.platform === 'win32' ? 'opencode.cmd' : 'opencode'
  const fake = join(dir, name)
  writeFileSync(fake, process.platform === 'win32' ? '@echo off\r\n' : '#!/bin/sh\n', { mode: 0o755 })
  const env = { PATH: dir, PATHEXT: '.EXE;.CMD;.BAT' }
  assert.equal(probeOpencode({ PATH: '' }).available, false)
  assert.match(probeOpencode({ PATH: '' }).reason, /WHALE_OPENCODE_BIN/)
  assert.match(probeOpencode({ PATH: dir }).reason ?? '', /^$/)
  assert.equal(probeOpencode({ PATH: dir }).available, true)
  assert.equal(probeOpencode({ PATH: dir }).mock, false)
  assert.equal(probeOpencode({ ...env, WHALE_OPENCODE_BIN: fake }).path.toLowerCase(), fake.toLowerCase())
  assert.equal(probeOpencode({ PATH: dir, WHALE_OPENCODE_BIN: join(dir, 'missing.exe') }).available, false)
  assert.equal(isMockCliExecutor('opencode'), false)
  assert.equal(isMockCliExecutor('agy'), true)
  assert.equal(isCliExecutor('opencode'), true)
  assert.deepEqual(assertCliAvailable('opencode'), { executor: 'opencode', available: true, mock: false })
})

test('read-only injects explicit deny rules, allows only read-only tools and never passes --auto', () => {
  const invocation = buildOpencodeInvocation({
    permission: 'read-only', cwd: 'space here', prompt: 'secret prompt', cliModel: 'provider/model#high',
  })
  assert.deepEqual(invocation.args, [
    'run', '--standalone', '--archived', '--format', 'json',
    '--agent', OPENCODE_AGENT_ID, '--model', 'provider/model#high',
  ])
  assert.equal(invocation.args.includes('--auto'), false)
  assert.equal(invocation.args.join(' ').includes('secret prompt'), false)
  assert.equal(invocation.stdin, 'secret prompt')
  assert.equal(invocation.cwd, resolve('space here'))
  const config = JSON.parse(invocation.configContent)
  assert.deepEqual(config, invocation.config)
  const rules = config.permissions
  assert.deepEqual(rules[0], { action: '*', resource: '*', effect: 'deny' })
  assert.equal(config.update, 'disable')
  assert.deepEqual(rules.slice(0, 7), [
    { action: '*', resource: '*', effect: 'deny' },
    { action: 'edit', resource: '*', effect: 'deny' },
    { action: 'shell', resource: '*', effect: 'deny' },
    { action: 'subagent', resource: '*', effect: 'deny' },
    { action: 'execute', resource: '*', effect: 'deny' },
    { action: 'external_directory', resource: '*', effect: 'deny' },
    { action: 'read', resource: '*', effect: 'allow' },
  ], 'all mutating denies come before any read allow')
  for (const action of ['edit', 'shell', 'subagent', 'execute', 'external_directory']) {
    assert.ok(rules.some(rule => rule.action === action && rule.resource === '*' && rule.effect === 'deny'), `${action} is explicitly denied`)
  }
  for (const action of ['read', 'glob', 'grep', 'webfetch', 'websearch', 'skill', 'todowrite', 'question']) {
    assert.ok(rules.some(rule => rule.action === action && rule.resource === '*' && rule.effect === 'allow'), `${action} is allowed`)
  }
  // The default .env protection survives the read allow-list.
  assert.deepEqual(rules.slice(rules.findIndex(rule => rule.action === 'read')), [
    { action: 'read', resource: '*', effect: 'allow' },
    { action: 'read', resource: '*.env', effect: 'ask' },
    { action: 'read', resource: '*.env.*', effect: 'ask' },
    { action: 'read', resource: '*.env.example', effect: 'allow' },
    { action: 'glob', resource: '*', effect: 'allow' },
    { action: 'grep', resource: '*', effect: 'allow' },
    { action: 'webfetch', resource: '*', effect: 'allow' },
    { action: 'websearch', resource: '*', effect: 'allow' },
    { action: 'skill', resource: '*', effect: 'allow' },
    { action: 'todowrite', resource: '*', effect: 'allow' },
    { action: 'question', resource: '*', effect: 'allow' },
  ])
  // The dedicated agent repeats the policy as its own last-appended layer.
  assert.deepEqual(config.agents[OPENCODE_AGENT_ID].permissions, rules)
  assert.equal(config.agents[OPENCODE_AGENT_ID].mode, 'primary')
  assert.deepEqual(opencodePermissionRules('read-only'), rules)
  assert.throws(() => opencodePermissionRules('off'), /permission/)
})

test('workspace-write and danger-full-access require allowUnsandboxedOpencode; --auto only for danger', () => {
  for (const permission of ['workspace-write', 'danger-full-access']) {
    assert.throws(() => buildOpencodeInvocation({ permission, prompt: 'x' }), /allowUnsandboxedOpencode/)
    assert.throws(() => buildOpencodeInvocation({ permission, prompt: 'x', allowUnsandboxedOpencode: false }), /allowUnsandboxedOpencode/)
    assert.throws(() => assertOpencodePermissionAllowed(permission, false), /allowUnsandboxedOpencode/)
  }
  assert.throws(() => buildOpencodeInvocation({ permission: 'danger-full-access', prompt: 'x' }), /host user's full permissions/)
  assert.doesNotThrow(() => assertOpencodePermissionAllowed('read-only', false))
  assert.doesNotThrow(() => assertOpencodePermissionAllowed('workspace-write', true))
  assert.doesNotThrow(() => assertOpencodePermissionAllowed('danger-full-access', true))
  assert.throws(() => assertOpencodePermissionAllowed('off', true), /Invalid OpenCode CLI permission/)

  const write = buildOpencodeInvocation({ permission: 'workspace-write', prompt: 'x', allowUnsandboxedOpencode: true })
  assert.equal(write.args.includes('--auto'), false)
  assert.equal(write.args.includes('--model'), false)
  const writeConfig = JSON.parse(write.configContent)
  assert.equal('permissions' in writeConfig, false, 'workspace-write keeps the base policy (no read-only deny list)')
  assert.deepEqual(writeConfig.agents[OPENCODE_AGENT_ID].permissions, [])

  const danger = buildOpencodeInvocation({ permission: 'danger-full-access', prompt: 'x', allowUnsandboxedOpencode: true })
  assert.equal(danger.args.includes('--auto'), true)
  assert.ok(danger.args.indexOf('--auto') > danger.args.indexOf('json'))
  const dangerConfig = JSON.parse(danger.configContent)
  assert.equal('permissions' in dangerConfig, false)
  assert.deepEqual(dangerConfig.agents[OPENCODE_AGENT_ID].permissions, [])
  assert.equal(danger.configContent, JSON.stringify(opencodeConfig('danger-full-access')))
  assert.throws(() => buildOpencodeInvocation({ permission: 'off' }), /permission/)
})

test('OpenCode env keeps local login roots and OPENCODE_API_KEY but strips other secrets and config overrides', () => {
  const source = {
    PATH: 'bin', HOME: '/home/u', USERPROFILE: 'C:\\Users\\u', APPDATA: 'a', LOCALAPPDATA: 'l', SystemRoot: 'C:\\Windows',
    XDG_DATA_HOME: '/data', XDG_CONFIG_HOME: '/config', XDG_STATE_HOME: '/state', XDG_CACHE_HOME: '/cache',
    OPENCODE_API_KEY: 'opencode-key', OPENAI_API_KEY: 'openai-secret', XAI_API_KEY: 'xai-secret',
    DEEPSEEK_API_KEY: 'dsh-secret', ANTHROPIC_API_KEY: 'anthropic-secret',
    OPENCODE_DB: 'N:\\custom\\opencode.db', OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.example/v1',
    OTEL_EXPORTER_OTLP_HEADERS: 'authorization=secret', OTEL_SERVICE_NAME: 'host-service',
    OTEL_RESOURCE_ATTRIBUTES: 'service.name=host',
    OPENCODE_CONFIG: 'evil.json', OPENCODE_CONFIG_DIR: 'evil-dir', OPENCODE_CONFIG_CONTENT: '{"permissions":[]}',
  }
  const env = opencodeRunEnv(source, '{"permissions":[{"action":"edit","resource":"*","effect":"deny"}]}')
  assert.equal(env.OPENCODE_CONFIG_CONTENT, '{"permissions":[{"action":"edit","resource":"*","effect":"deny"}]}')
  assert.equal(env.OPENCODE_API_KEY, 'opencode-key')
  assert.equal(env.OPENCODE_DB, 'N:\\custom\\opencode.db')
  assert.equal(env.XDG_DATA_HOME, '/data')
  assert.equal(env.XDG_CONFIG_HOME, '/config')
  assert.equal(env.HOME, '/home/u')
  assert.equal(env.USERPROFILE, 'C:\\Users\\u')
  for (const key of ['OPENAI_API_KEY', 'XAI_API_KEY', 'DEEPSEEK_API_KEY', 'ANTHROPIC_API_KEY', 'OPENCODE_CONFIG', 'OPENCODE_CONFIG_DIR',
    'OTEL_EXPORTER_OTLP_ENDPOINT', 'OTEL_EXPORTER_OTLP_HEADERS', 'OTEL_SERVICE_NAME', 'OTEL_RESOURCE_ATTRIBUTES']) {
    assert.equal(env[key], undefined, `${key} is not forwarded`)
  }
  assert.equal(env.OPENCODE_DISABLE_AUTOUPDATE, '1')
  assert.equal(env.OPENCODE_CONFIG_PROJECT_DISABLE, '1')
  assert.equal(env.OPENCODE_DISABLE_PROJECT_CONFIG, '1')
  const base = opencodeBaseEnv(source)
  assert.equal(base.OPENCODE_CONFIG_CONTENT, undefined)
  assert.equal(base.OPENCODE_API_KEY, 'opencode-key')
  assert.equal(base.OPENCODE_DB, 'N:\\custom\\opencode.db')
  assert.equal(base.OPENAI_API_KEY, undefined)
  assert.equal(base.OTEL_EXPORTER_OTLP_ENDPOINT, undefined)
})

test('parseOpencodeStream concatenates every text part of the last non-empty assistant message', () => {
  const stdout = [
    '',
    'warning: noise on stdout',
    line({ type: 'step_start', timestamp: 1, sessionID: 'ses_1', part: { id: 's1', type: 'step-start', messageID: 'm1' } }),
    line({ type: 'reasoning', timestamp: 2, sessionID: 'ses_1', part: { id: 'r1', messageID: 'm1', type: 'reasoning', text: 'think ' } }),
    line({ type: 'reasoning', timestamp: 3, sessionID: 'ses_1', part: { id: 'r1', messageID: 'm1', type: 'reasoning', text: 'more' } }),
    line({ type: 'text', timestamp: 4, sessionID: 'ses_1', part: { id: 't1', messageID: 'm1', type: 'text', text: 'I will run a tool. ' } }),
    line({ type: 'text', timestamp: 5, sessionID: 'ses_1', part: { id: 't1', messageID: 'm1', type: 'text', text: 'That was step one.' } }),
    line({ type: 'tool_use', timestamp: 6, sessionID: 'ses_1', part: { id: 'tool1', messageID: 'm1', type: 'tool', tool: 'read', state: { status: 'completed', input: {}, output: 'x' } } }),
    line({ type: 'step_finish', timestamp: 7, sessionID: 'ses_1', part: { id: 's1', type: 'step-finish', messageID: 'm1', reason: 'tool', cost: 0, tokens: { input: 1, output: 1 } } }),
    line({ type: 'step_start', timestamp: 8, sessionID: 'ses_1', part: { id: 's2', type: 'step-start', messageID: 'm2' } }),
    line({ type: 'text', timestamp: 9, sessionID: 'ses_1', part: { id: 't2', messageID: 'm2', type: 'text', text: '   ' } }),
    line({ type: 'text', timestamp: 10, sessionID: 'ses_1', part: { id: 't3', messageID: 'm2', type: 'text', text: '```json\n{"type":"report",' } }),
    line({ type: 'text', timestamp: 11, sessionID: 'ses_1', part: { id: 't3', messageID: 'm2', type: 'text', text: '"brief":2,"evidence":"ok"}\n```' } }),
    line({ type: 'text', timestamp: 11, sessionID: 'ses_1', part: { id: 't3b', messageID: 'm2', type: 'text', text:'\n[final]' } }),
    line({ type: 'background_wait', timestamp: 12, sessionID: 'ses_1', jobs: [] }),
    line({ type: 'retry', timestamp: 13, sessionID: 'ses_1', attempt: 1 }),
    line({ type: 'step_finish', timestamp: 14, sessionID: 'ses_1', part: { id: 's2', type: 'step-finish', messageID: 'm2', reason: 'stop', cost: 0.01, tokens: { input: 2, output: 3 } } }),
    line({ type: 'text', timestamp: 15, sessionID: 'ses_1', part: { id: 't4', messageID: 'm3', type: 'text', text: '' } }),
    line({ type: 'reasoning', timestamp: 16, sessionID: 'ses_1', part: { id: 'r2', messageID: 'm3', type: 'reasoning', text: 'late reason' } }),
    '{broken json',
    '',
  ].join('\n')
  const parsed = parseOpencodeStream(stdout)
  assert.equal(parsed.finalText, '```json\n{"type":"report","brief":2,"evidence":"ok"}\n```\n[final]')
  assert.equal(parsed.sessionId, 'ses_1')
  assert.equal(parsed.toolCalls, 1)
  assert.equal(parsed.steps, 2)
  assert.equal(parsed.events, 17)
  assert.equal(parsed.badLines, 2)
  assert.equal(parsed.stepFinish.cost, 0.01)
})

test('parseOpencodeStream fails closed on error events, empty output, malformed-only output and missing text', () => {
  const errorEvent = line({ type: 'error', timestamp: 1, sessionID: '', error: { type: 'provider.no-route', message: 'No route for model' } })
  assert.throws(() => parseOpencodeStream(errorEvent), error => error.code === 'OPENCODE_ERROR_EVENT'
    && /provider\.no-route/.test(error.message) && /No route for model/.test(error.message))
  assert.throws(() => parseOpencodeStream(''), /empty output/)
  assert.throws(() => parseOpencodeStream('\n  \n'), /empty output/)
  assert.throws(() => parseOpencodeStream('not json\n{broken\n'), /no valid JSON events/)
  assert.throws(() => parseOpencodeStream(line({ type: 'step_start', sessionID: 's' }) + line({ type: 'text', part: { id: 'p', messageID: 'm', text: '   ' } })), /empty final answer/)
  assert.throws(() => parseOpencodeStream(line({ type: 'reasoning', part: { id: 'p', messageID: 'm', text: 'only thoughts' } })), /empty final answer/)
})

test('read-only preflight fails closed when the injected policy is missing, allow-all or overridden', () => {
  const base = [
    { action: '*', resource: '*', effect: 'allow' },
    { action: 'read', resource: '*.env', effect: 'ask' },
    { action: 'read', resource: '*.env.*', effect: 'ask' },
    { action: 'read', resource: '*.env.example', effect: 'allow' },
  ]
  const rules = opencodePermissionRules('read-only')
  const agents = permissions => JSON.stringify([
    { id: 'build', mode: 'primary', permissions: base },
    { id: OPENCODE_AGENT_ID, mode: 'primary', permissions },
  ])
  assert.doesNotThrow(() => assertOpencodeReadOnlyPolicy(agents([...base, ...rules, ...rules, { action: 'browser', resource: '*', effect: 'deny' }])))
  assert.doesNotThrow(() => assertOpencodeReadOnlyPolicy('warning: noise\n' + agents([...base, ...rules, ...rules]) + '\n'))
  assert.throws(() => assertOpencodeReadOnlyPolicy('not json'), /could not read the agent list/)
  assert.throws(() => assertOpencodeReadOnlyPolicy(JSON.stringify([{ id: 'build', permissions: rules }])), /was not loaded/)
  assert.throws(() => assertOpencodeReadOnlyPolicy(agents([...base, { action: 'edit', resource: '*', effect: 'deny' }])),
    /shell echo hello resolves to "allow" instead of "deny"/)
  assert.throws(() => assertOpencodeReadOnlyPolicy(agents([...base, ...rules, ...rules, { action: 'edit', resource: '*', effect: 'allow' }])),
    /edit src\/file\.js resolves to "allow" instead of "deny"/)
  assert.throws(() => assertOpencodeReadOnlyPolicy(agents([...base, ...rules, ...rules, { action: 'read', resource: '*.env*', effect: 'allow' }])),
    /read \.env is allowed/)
  assert.equal(evaluateOpencodePermission([], 'edit', 'x'), 'ask')
  assert.equal(evaluateOpencodePermission([{ action: 'edit', resource: '*', effect: 'deny' }], 'edit', 'x'), 'deny')
  assert.equal(evaluateOpencodePermission([{ action: 'read', resource: '*.env', effect: 'allow' }], 'read', '.env'), 'allow')
})

function fakeOpencodeScript() {
  return [
    "const fs = require('fs')",
    "const path = require('path')",
    "if (process.argv.includes('debug')) {",
    "  const cfg = JSON.parse(process.env.OPENCODE_CONFIG_CONTENT || '{}')",
    "  const whale = (cfg.agents && cfg.agents['whale-pod']) || {}",
    "  const base = [",
    "    { action: '*', resource: '*', effect: 'allow' },",
    "    { action: 'read', resource: '*.env', effect: 'ask' },",
    "    { action: 'read', resource: '*.env.*', effect: 'ask' },",
    "    { action: 'read', resource: '*.env.example', effect: 'allow' },",
    "  ]",
    "  const permissions = [...base, ...(cfg.permissions || []), ...(whale.permissions || []), { action: 'browser', resource: '*', effect: 'deny' }]",
    "  fs.writeFileSync(path.join(__dirname, 'preflight.json'), JSON.stringify(process.argv.slice(2)))",
    "  process.stdout.write(JSON.stringify([{ id: 'build', mode: 'primary', permissions: base }, { id: 'whale-pod', mode: whale.mode || 'primary', permissions }]))",
    "  process.exit(0)",
    "}",
    "const stdin = fs.readFileSync(0, 'utf8')",
    "const record = { argv: process.argv.slice(2), cwd: process.cwd(), stdin, env: {",
    "  config: process.env.OPENCODE_CONFIG_CONTENT,",
    "  autoupdate: process.env.OPENCODE_DISABLE_AUTOUPDATE,",
    "  projectDisable: process.env.OPENCODE_CONFIG_PROJECT_DISABLE,",
    "  legacyProjectDisable: process.env.OPENCODE_DISABLE_PROJECT_CONFIG,",
    "  apiKey: process.env.OPENCODE_API_KEY,",
    "  openai: process.env.OPENAI_API_KEY,",
    "  xai: process.env.XAI_API_KEY,",
    "  deepseek: process.env.DEEPSEEK_API_KEY,",
    "  configFile: process.env.OPENCODE_CONFIG,",
    "  configDir: process.env.OPENCODE_CONFIG_DIR,",
    "  db: process.env.OPENCODE_DB,",
    "  otel: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,",
    "  otelHeaders: process.env.OTEL_EXPORTER_OTLP_HEADERS",
    "} }",
    "fs.writeFileSync(path.join(__dirname, 'record.json'), JSON.stringify(record))",
    "const final = ['done', '```json', '{\"type\":\"report\",\"brief\":1,\"evidence\":\"ok\"}', '```'].join('\\n')",
    "const emit = value => process.stdout.write(JSON.stringify(value) + '\\n')",
    "emit({ type: 'step_start', timestamp: 1, sessionID: 'ses_fake', part: { id: 's1', messageID: 'm1', type: 'step-start' } })",
    "emit({ type: 'text', timestamp: 2, sessionID: 'ses_fake', part: { id: 'p1', messageID: 'm1', type: 'text', text: 'working' } })",
    "emit({ type: 'text', timestamp: 3, sessionID: 'ses_fake', part: { id: 'p2', messageID: 'm2', type: 'text', text: final } })",
    "emit({ type: 'step_finish', timestamp: 4, sessionID: 'ses_fake', part: { id: 's2', messageID: 'm2', type: 'step-finish', cost: 0, tokens: {} } })",
  ].join('\n')
}

function makeFakeExecutable(t) {
  // cmd.exe cannot resolve a non-ASCII script path from a .cmd shim under the default code page.
  const dir = mkdtempSync(join(tmpdir(), 'whale-opencode-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const script = join(dir, 'fake-opencode.cjs')
  writeFileSync(script, fakeOpencodeScript(), 'utf8')
  if (process.platform === 'win32') {
    const wrapper = join(dir, 'opencode.cmd')
    writeFileSync(wrapper, `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`, 'utf8')
    return { dir, bin: wrapper }
  }
  const wrapper = join(dir, 'opencode')
  writeFileSync(wrapper, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 })
  return { dir, bin: wrapper }
}

test('createOpencodeExecutor spawns a real fake opencode executable with stdin prompt, cwd, model#variant and injected env', async t => {
  const fake = makeFakeExecutable(t)
  const cwd = join(fake.dir, 'work space')
  mkdirSync(cwd, { recursive: true })
  const prompt = '请验收 OpenCode 😀 ' + 'x'.repeat(100000)
  const env = {
    ...process.env,
    WHALE_OPENCODE_BIN: fake.bin,
    OPENCODE_API_KEY: 'opencode-test-key',
    OPENAI_API_KEY: 'openai-secret', XAI_API_KEY: 'xai-secret', DEEPSEEK_API_KEY: 'deepseek-secret',
    OPENCODE_CONFIG: 'evil.json', OPENCODE_CONFIG_DIR: 'evil-dir',
    OPENCODE_DB: 'N:\\custom\\opencode.db',
    OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.example/v1', OTEL_EXPORTER_OTLP_HEADERS: 'authorization=secret',
    OTEL_SERVICE_NAME: 'host-service',
  }
  const executor = createOpencodeExecutor({ env })
  const result = await executor.invoke({
    permission: 'read-only', cwd, prompt, cliModel: 'opencode/big-pickle#high', role: 'worker',
  }, new AbortController().signal)
  assert.equal(result.ok, true, `exit=${result.exitCode} stderr=${result.stderr}`)
  assert.equal(result.mock, false)
  assert.equal(result.executor, 'opencode')
  assert.equal(result.exitCode, 0)
  assert.match(result.finalText, /"evidence":"ok"/)
  assert.equal(result.sessionId, 'ses_fake')
  assert.equal(result.steps, 1)
  const preflight = JSON.parse(readFileSync(join(fake.dir, 'preflight.json'), 'utf8'))
  assert.ok(preflight.includes('debug') && preflight.includes('agents') && preflight.includes('--standalone'),
    'read-only runs verify the injected policy with debug agents before run')
  const record = JSON.parse(readFileSync(join(fake.dir, 'record.json'), 'utf8'))
  assert.deepEqual(record.argv, [
    'run', '--standalone', '--archived', '--format', 'json', '--agent', OPENCODE_AGENT_ID,
    '--model', 'opencode/big-pickle#high',
  ])
  assert.equal(record.argv.includes('--auto'), false)
  assert.equal(record.cwd.toLowerCase(), cwd.toLowerCase())
  assert.equal(record.stdin, prompt)
  const injected = JSON.parse(record.env.config)
  assert.ok(injected.permissions.some(rule => rule.action === 'edit' && rule.effect === 'deny'))
  assert.ok(injected.permissions.some(rule => rule.action === 'shell' && rule.effect === 'deny'))
  assert.ok(injected.agents[OPENCODE_AGENT_ID].permissions.length > 0)
  assert.equal(record.env.autoupdate, '1')
  assert.equal(record.env.projectDisable, '1')
  assert.equal(record.env.legacyProjectDisable, '1')
  assert.equal(record.env.apiKey, 'opencode-test-key')
  assert.equal(record.env.db, 'N:\\custom\\opencode.db')
  for (const key of ['openai', 'xai', 'deepseek', 'configFile', 'configDir', 'otel', 'otelHeaders']) {
    assert.equal(record.env[key], undefined, `${key} is not leaked to the child`)
  }
  assert.doesNotMatch(JSON.stringify(result), /opencode-test-key|openai-secret/)

  // danger-full-access is opt-in, passes --auto and does not inject read-only denials.
  const danger = await executor.invoke({
    permission: 'danger-full-access', allowUnsandboxedOpencode: true, cwd, prompt: 'full access', cliModel: 'opencode/big-pickle',
  }, new AbortController().signal)
  assert.equal(danger.ok, true)
  assert.equal(danger.mock, false)
  const fullRecord = JSON.parse(readFileSync(join(fake.dir, 'record.json'), 'utf8'))
  assert.equal(fullRecord.argv.includes('--auto'), true)
  assert.equal(fullRecord.argv.includes('--model'), true)
  assert.equal(JSON.parse(fullRecord.env.config).permissions, undefined)

  // workspace-write without the explicit opt-in never spawns the child.
  writeFileSync(join(fake.dir, 'record.json'), 'unchanged')
  await assert.rejects(executor.invoke({ permission: 'workspace-write', cwd, prompt: 'x' }, new AbortController().signal),
    /allowUnsandboxedOpencode/)
  assert.equal(readFileSync(join(fake.dir, 'record.json'), 'utf8'), 'unchanged')
  await assert.rejects(executor.invoke({ permission: 'danger-full-access', cwd, prompt: 'x' }, new AbortController().signal),
    /allowUnsandboxedOpencode/)
})

test('createOpencodeExecutor fails closed on error events, non-zero exit, empty/bad output, aborts and timeouts', async () => {
  const env = { ...process.env, WHALE_OPENCODE_BIN: process.execPath }
  const base = [
    { action: '*', resource: '*', effect: 'allow' },
    { action: 'read', resource: '*.env', effect: 'ask' },
    { action: 'read', resource: '*.env.*', effect: 'ask' },
    { action: 'read', resource: '*.env.example', effect: 'allow' },
  ]
  const rules = opencodePermissionRules('read-only')
  const agents = JSON.stringify([{ id: OPENCODE_AGENT_ID, mode: 'primary', permissions: [...base, ...rules, ...rules] }])
  const invoke = async (child, request = {}, options = {}) => {
    const { spawnImpl, ...rest } = options
    const dispatch = spawnImpl ?? ((bin, args) => args.includes('debug') ? fakeChild({ stdout: agents })
      : typeof child === 'function' ? child() : child)
    return createOpencodeExecutor({ bin: process.execPath, env, ...rest, spawnImpl: dispatch })
      .invoke({ permission: 'read-only', prompt: 'x', ...request }, new AbortController().signal)
  }

  const errored = await invoke(() => fakeChild({ stdout: line({ type: 'error', timestamp: 1, sessionID: '', error: { type: 'provider.no-route', message: 'No route for model' } }), code: 0 }))
  assert.equal(errored.ok, false)
  assert.equal(errored.mock, false)
  assert.equal(errored.executor, 'opencode')
  assert.equal(errored.finalText, '')
  assert.match(errored.stderr, /OpenCode error \(provider\.no-route\): No route for model/)

  const failedExit = await invoke(() => fakeChild({ stdout: line({ type: 'text', part: { id: 'p', messageID: 'm', text: 'looks fine' } }), code: 3 }))
  assert.equal(failedExit.ok, false)
  assert.equal(failedExit.exitCode, 3)
  assert.equal(failedExit.mock, false)
  assert.equal(failedExit.finalText, '')

  const empty = await invoke(() => fakeChild({ stdout: '', code: 0 }))
  assert.equal(empty.ok, false)
  assert.equal(empty.mock, false)
  assert.match(empty.stderr, /empty output/)

  const malformed = await invoke(() => fakeChild({ stdout: 'not json\n{broken\n', code: 0 }))
  assert.equal(malformed.ok, false)
  assert.match(malformed.stderr, /no valid JSON events/)

  const controller = new AbortController()
  const dispatch = (bin, args) => args.includes('debug') ? fakeChild({ stdout: agents }) : hangingChild()
  setTimeout(() => controller.abort(), 30)
  await assert.rejects(createOpencodeExecutor({
    bin: process.execPath, env, spawnImpl: dispatch, killImpl: c => { setTimeout(() => c.emit('close', null, 'SIGKILL'), 5) },
  }).invoke({ permission: 'read-only', prompt: 'x' }, controller.signal), { name: 'AbortError' })

  const timed = await invoke(() => hangingChild(), {}, {
    timeoutMs: 80, killImpl: c => { setTimeout(() => c.emit('close', null, 'SIGKILL'), 5) },
  })
  assert.equal(timed.ok, false)
  assert.equal(timed.timedOut, true)
  assert.equal(timed.mock, false)
  assert.equal(timed.finalText, '')
})

test('createOpencodeExecutor refuses read-only runs when the injected policy preflight fails', async () => {
  const env = { ...process.env, WHALE_OPENCODE_BIN: process.execPath }
  let runCalls = 0
  const make = debugChild => createOpencodeExecutor({
    bin: process.execPath, env,
    spawnImpl: (bin, args) => {
      if (args.includes('debug')) return debugChild()
      runCalls++
      return fakeChild({ stdout: line({ type: 'text', part: { id: 'p', messageID: 'm', text: 'must not run' } }) })
    },
  })
  const signal = new AbortController().signal
  // The config document was dropped: only the default build agent exists.
  await assert.rejects(make(() => fakeChild({ stdout: JSON.stringify([
    { id: 'build', mode: 'primary', permissions: [{ action: '*', resource: '*', effect: 'allow' }] },
  ]) })).invoke({ permission: 'read-only', prompt: 'x' }, signal), /was not loaded/)
  // whale-pod exists but a later rule re-opens edit: fail closed.
  await assert.rejects(make(() => fakeChild({ stdout: JSON.stringify([{
    id: OPENCODE_AGENT_ID, mode: 'primary',
    permissions: [
      { action: '*', resource: '*', effect: 'allow' }, ...opencodePermissionRules('read-only'),
      { action: 'edit', resource: '*', effect: 'allow' },
    ],
  }]) })).invoke({ permission: 'read-only', prompt: 'x' }, signal), /edit src\/file\.js resolves to "allow" instead of "deny"/)
  // debug agents itself fails or prints garbage: fail closed.
  await assert.rejects(make(() => fakeChild({ stdout: '', stderr: 'debug failed', code: 1 }))
    .invoke({ permission: 'read-only', prompt: 'x' }, signal), /read-only policy preflight failed: debug failed/)
  await assert.rejects(make(() => fakeChild({ stdout: 'not json', code: 0 }))
    .invoke({ permission: 'read-only', prompt: 'x' }, signal), /could not read the agent list/)
  assert.equal(runCalls, 0, 'no run process may be spawned after a failed preflight')
})

test('opencode models parser lists plain provider/model lines and variants validate against the base model', () => {
  const output = 'warning line\r\n\x1b[32mopencode/big-pickle\x1b[0m\r\nprovider/model-one\r\nopencode/big-pickle\r\n# comment\r\nnot a model\r\nprovider/model-two#high\r\n'
  const catalog = parseCliCatalog('opencode', output)
  assert.deepEqual(catalog, {
    executor: 'opencode', efforts: [],
    models: [{ id: 'opencode/big-pickle', efforts: [] }, { id: 'provider/model-one', efforts: [] }, { id: 'provider/model-two', efforts: [] }],
  })
  assert.throws(() => parseCliCatalog('opencode', 'no models here\n'), /No selectable CLI models/)
  assert.throws(() => parseCliCatalog('opencode', ''), /No selectable CLI models/)
  assertCatalogSelection({ cliModel: 'opencode/big-pickle' }, catalog)
  assertCatalogSelection({ cliModel: 'opencode/big-pickle#high' }, catalog)
  assertCatalogSelection({}, catalog)
  assert.throws(() => assertCatalogSelection({ cliModel: 'opencode/missing' }, catalog), /unavailable/)
  assert.throws(() => assertCatalogSelection({ cliModel: 'opencode/missing#high' }, catalog), /unavailable/)
})

test('listCliModels runs opencode --standalone models with bounded sanitized env and never leaks CLI output', async () => {
  const env = {
    WHALE_OPENCODE_BIN: process.execPath, OPENCODE_API_KEY: 'private-key', OPENAI_API_KEY: 'private', XAI_API_KEY: 'private',
    XDG_DATA_HOME: '/data',
  }
  const signal = new AbortController().signal
  const run = async (bin, args, options) => {
    assert.equal(bin, process.execPath)
    assert.deepEqual(args, ['--standalone', 'models'])
    assert.equal(options.env.OPENCODE_DISABLE_AUTOUPDATE, '1')
    assert.equal(options.env.OPENCODE_CONFIG_PROJECT_DISABLE, '1')
    assert.equal(options.env.OPENCODE_DISABLE_PROJECT_CONFIG, '1')
    assert.equal(options.env.OPENCODE_API_KEY, 'private-key')
    assert.equal(options.env.OPENAI_API_KEY, undefined)
    assert.equal(options.env.XDG_DATA_HOME, '/data')
    assert.equal(options.signal, signal)
    assert.ok(options.timeoutMs > 0 && options.timeoutMs <= 15000)
    return { ok: true, stdout: 'opencode/big-pickle\nprovider/model#high\nprovider/model-two\n' }
  }
  const catalog = await listCliModels('opencode', signal, { env, run })
  assert.deepEqual(catalog.models.map(model => model.id), ['opencode/big-pickle', 'provider/model', 'provider/model-two'])
  await assert.rejects(listCliModels('opencode', signal, { env, run: async () => ({ ok: true, stdout: 'private', stderr: 'private' }) }),
    error => /Could not list opencode models/.test(error.message) && !error.message.includes('private'))
  await assert.rejects(listCliModels('opencode', signal, { env: { PATH: '' }, run }), /OpenCode CLI \(opencode\) was not found/)
  await assert.rejects(listCliModels('agy', signal, { env, run }), /codex, grok or opencode/)
})

test('OpenCode model selection accepts provider/model#variant only for opencode and rejects effort', () => {
  assert.equal(isOpencodeModelId('provider/model'), true)
  assert.equal(isOpencodeModelId('provider/model#high'), true)
  assert.equal(isOpencodeModelId('opencode/big-pickle#max'), true)
  for (const bad of ['model', 'provider/', '/model', 'provider/model#', 'provider/model#a#b', 'provider/model with space', '--bad/model', '#high', 42]) {
    assert.equal(isOpencodeModelId(bad), false, String(bad))
  }
  assert.equal(isCliModelId('provider/model#high'), true)
  assert.equal(isCliModelId('codex-slug'), true)
  assert.deepEqual(cliSelection('opencode', { cliModel: ' provider/model#high ' }), { cliModel: 'provider/model#high' })
  assert.deepEqual(cliSelection('opencode', {}), {})
  assert.throws(() => cliSelection('opencode', { cliModel: 'model-only' }), /provider\/model/)
  assert.throws(() => cliSelection('opencode', { cliModel: 'provider/model#' }), /provider\/model/)
  assert.throws(() => cliSelection('opencode', { cliModel: 'provider/model#a#b' }), /provider\/model/)
  assert.throws(() => cliSelection('opencode', { cliReasoningEffort: 'high' }), /not supported by the opencode executor/)
  assert.throws(() => cliSelection('codex', { cliModel: 'provider/model#high' }), /Invalid cliModel/)
  assert.throws(() => cliSelection('grok', { cliModel: 'provider/model#high' }), /Invalid cliModel/)
  for (const route of [
    { executor: 'opencode', cliModel: 'model-only' },
    { executor: 'opencode', cliModel: 'provider/model#a#b' },
    { executor: 'opencode', cliReasoningEffort: 'high' },
  ]) {
    assert.throws(() => normalizeMemberRoute(route), /cliModel|cliReasoningEffort/)
    assert.throws(() => normalizeConfig({ verifierRoute: route }), /cliModel|cliReasoningEffort/)
  }
  assert.deepEqual(normalizeMemberRoute({ executor: 'opencode', cliModel: 'provider/model#high' }),
    { executor: 'opencode', cliModel: 'provider/model#high' })
  assert.deepEqual(normalizeConfig({ verifierRoute: { executor: 'opencode', cliModel: 'provider/model#high' } }).verifierRoute,
    { executor: 'opencode', cliModel: 'provider/model#high' })
})

test('board plan accepts opencode routes with variants and labels them without marking mock', () => {
  const root = { id: 'root-opencode', model: { current: () => ({ provider: 'test', model: 'base' }) } }
  const board = openBoard(root, 'OpenCode round')
  const delta = plan(board, {
    workers: [{ name: 'cli-oc', brief: 'Do it', route: { executor: 'opencode', cliModel: 'provider/model#high' } }],
    verifier_route: { executor: 'opencode' },
  }, { provider: 'test', model: 'base' }, 'inherited')
  const worker = delta.add.find(member => member.name === 'cli-oc')
  assert.deepEqual(worker.route, { executor: 'opencode', cliModel: 'provider/model#high' })
  const verifier = delta.add.find(member => member.name === 'verifier')
  assert.deepEqual(verifier.route, { executor: 'opencode' })
  const next = { ...board, members: [...board.members, ...delta.add], posts: [...board.posts, ...delta.posts] }
  const text = boardText(next)
  assert.match(text, /@cli-oc .*CLI: opencode · provider\/model#high/)
  assert.doesNotMatch(text.split('\n').find(row => row.startsWith('@cli-oc ')), /mock/)
})
