// Real OpenCode 2.6 CLI adapter. Spawns the local `opencode` binary in one-shot
// non-interactive mode. Permissions are tool-level rules, never an OS sandbox:
// read-only injects an explicit deny/allow policy; workspace-write and
// danger-full-access require the explicit allowUnsandboxedOpencode opt-in.

import { resolve } from 'node:path'
import { cliSelection } from './cli-models.js'
import { CLI_PERMISSIONS, DEFAULT_CLI_PERMISSION } from './cli-mock.js'
import { resolveCliBinary, runCli, sanitizeCliEnv } from './cli-runner.js'

export const OPENCODE_AGENT_ID = 'whale-pod'
export const OPENCODE_PREFLIGHT_TIMEOUT_MS = 30_000

// Read-only policy: deny everything first, explicitly deny every mutating or
// command-executing action, then allow only read-only tools. Explicit denies
// keep the intent visible even though the leading wildcard already covers them.
export const OPENCODE_READONLY_RULES = Object.freeze([
  Object.freeze({ action: '*', resource: '*', effect: 'deny' }),
  Object.freeze({ action: 'edit', resource: '*', effect: 'deny' }),
  Object.freeze({ action: 'shell', resource: '*', effect: 'deny' }),
  Object.freeze({ action: 'subagent', resource: '*', effect: 'deny' }),
  Object.freeze({ action: 'execute', resource: '*', effect: 'deny' }),
  Object.freeze({ action: 'external_directory', resource: '*', effect: 'deny' }),
  Object.freeze({ action: 'read', resource: '*', effect: 'allow' }),
  Object.freeze({ action: 'read', resource: '*.env', effect: 'ask' }),
  Object.freeze({ action: 'read', resource: '*.env.*', effect: 'ask' }),
  Object.freeze({ action: 'read', resource: '*.env.example', effect: 'allow' }),
  Object.freeze({ action: 'glob', resource: '*', effect: 'allow' }),
  Object.freeze({ action: 'grep', resource: '*', effect: 'allow' }),
  Object.freeze({ action: 'webfetch', resource: '*', effect: 'allow' }),
  Object.freeze({ action: 'websearch', resource: '*', effect: 'allow' }),
  Object.freeze({ action: 'skill', resource: '*', effect: 'allow' }),
  Object.freeze({ action: 'todowrite', resource: '*', effect: 'allow' }),
  Object.freeze({ action: 'question', resource: '*', effect: 'allow' }),
])

const copyRules = rules => rules.map(rule => ({ ...rule }))

export function opencodePermissionRules(permission = DEFAULT_CLI_PERMISSION) {
  if (!CLI_PERMISSIONS.includes(permission)) throw new Error('Invalid OpenCode CLI permission.')
  return permission === 'read-only' ? copyRules(OPENCODE_READONLY_RULES) : []
}

/**
 * The JSON config injected through OPENCODE_CONFIG_CONTENT.
 *
 * Top-level `permissions` are appended to every agent by OpenCode; the dedicated
 * `whale-pod` agent repeats the same rules as its own (last-appended) layer so a
 * user-wide agent override cannot re-open edit/shell in read-only mode. The run
 * passes `--agent whale-pod` so this policy is the one that applies.
 */
export function opencodeConfig(permission = DEFAULT_CLI_PERMISSION) {
  const rules = opencodePermissionRules(permission)
  return {
    update: 'disable',
    ...(rules.length ? { permissions: copyRules(rules) } : {}),
    agents: {
      [OPENCODE_AGENT_ID]: {
        description: 'Whale Pod one-shot CLI executor',
        mode: 'primary',
        permissions: copyRules(rules),
      },
    },
  }
}

/** workspace-write and danger-full-access have no OS sandbox and need an explicit opt-in. */
export function assertOpencodePermissionAllowed(permission = DEFAULT_CLI_PERMISSION, allowUnsandboxed = false) {
  if (!CLI_PERMISSIONS.includes(permission)) throw new Error('Invalid OpenCode CLI permission.')
  if (permission === 'read-only') return
  if (allowUnsandboxed === true) return
  if (permission === 'danger-full-access') {
    throw new Error('OpenCode CLI full access runs with the host user\'s full permissions and no OS sandbox (not a sandboxed mode). Explicitly enable allowUnsandboxedOpencode in Whale Pod settings before use.')
  }
  throw new Error('OpenCode CLI has no OS sandbox and cannot confine workspace-write to the workspace. Explicitly enable allowUnsandboxedOpencode in Whale Pod settings before use, or choose read-only.')
}

export function probeOpencode(env = process.env) {
  const path = resolveCliBinary('opencode', { env, override: env.WHALE_OPENCODE_BIN })
  return {
    id: 'opencode', available: Boolean(path), mock: false, path,
    reason: path ? '' : 'OpenCode CLI (opencode) was not found on PATH. Install @opencode/cli or set WHALE_OPENCODE_BIN.',
  }
}

// Credentials live in the user data directory (Global.data / database under
// XDG_DATA_HOME or ~/.local/share on every platform), so keep HOME/USERPROFILE
// (already in sanitizeCliEnv) plus XDG roots and the optional credential DB path
// (OPENCODE_DB, a path rather than a secret). OPENCODE_API_KEY is the only
// provider secret explicitly forwarded; all other *_API_KEY and OTEL_* values
// stay stripped.
const OPENCODE_AUTH_ENV = Object.freeze([
  'XDG_DATA_HOME', 'XDG_CONFIG_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME', 'OPENCODE_API_KEY', 'OPENCODE_DB',
])

export function opencodeBaseEnv(source = process.env) {
  const env = sanitizeCliEnv(source)
  for (const key of OPENCODE_AUTH_ENV) {
    const value = source[key]
    if (typeof value === 'string' && value !== '') env[key] = value
  }
  env.OPENCODE_DISABLE_AUTOUPDATE = '1'
  // Both names are understood by different 2.6 builds: project opencode.json(c)
  // must never be able to relax the injected policy.
  env.OPENCODE_CONFIG_PROJECT_DISABLE = '1'
  env.OPENCODE_DISABLE_PROJECT_CONFIG = '1'
  return env
}

export function opencodeRunEnv(source = process.env, configContent) {
  const env = opencodeBaseEnv(source)
  if (typeof configContent === 'string' && configContent !== '') env.OPENCODE_CONFIG_CONTENT = configContent
  return env
}

function wildcardRegex(pattern) {
  const source = String(pattern ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\\*/g, '.*').replace(/\\\?/g, '.')
  return new RegExp('^' + source + '$', 'i')
}

/** Last-match-wins evaluation of OpenCode permission rules, matching its documented semantics. */
export function evaluateOpencodePermission(permissions, action, resource) {
  let effect = 'ask'
  for (const rule of Array.isArray(permissions) ? permissions : []) {
    if (!rule || typeof rule !== 'object') continue
    if (wildcardRegex(rule.action).test(action) && wildcardRegex(rule.resource).test(resource)) effect = rule.effect
  }
  return effect
}

function unverified(message, code = 'OPENCODE_POLICY_UNVERIFIED') {
  return Object.assign(new Error(message), { code })
}

/**
 * Fail-closed check of `opencode debug agents --standalone` output. A config
 * parse error silently drops the injected document and falls back to the
 * default allow-all agent, so read-only mode must prove its denies are in the
 * effective `whale-pod` policy before the real run starts.
 */
export function assertOpencodeReadOnlyPolicy(stdout) {
  const raw = String(stdout ?? '').replace(/^\uFEFF/, '')
  let agents
  try { agents = JSON.parse(raw) } catch {
    const start = raw.indexOf('['), end = raw.lastIndexOf(']')
    try { agents = start >= 0 && end > start ? JSON.parse(raw.slice(start, end + 1)) : null } catch { agents = null }
  }
  if (!Array.isArray(agents)) {
    throw unverified('OpenCode read-only policy preflight could not read the agent list; refusing to run.')
  }
  const agent = agents.find(item => item && item.id === OPENCODE_AGENT_ID)
  if (!agent) {
    throw unverified(`OpenCode read-only policy preflight: agent "${OPENCODE_AGENT_ID}" was not loaded; refusing to run without enforced permissions.`)
  }
  const permissions = Array.isArray(agent.permissions) ? agent.permissions : []
  const required = [
    ['edit', 'src/file.js', 'deny'],
    ['edit', 'C:\\outside\\file.txt', 'deny'],
    ['shell', 'echo hello', 'deny'],
    ['subagent', 'general', 'deny'],
    ['execute', '*', 'deny'],
    ['external_directory', '*', 'deny'],
    ['some_mcp_server_tool', '*', 'deny'],
    ['read', 'src/app.js', 'allow'],
    ['read', 'README.md', 'allow'],
    ['read', '.env.example', 'allow'],
    ['glob', '*.js', 'allow'],
    ['grep', 'TODO', 'allow'],
  ]
  for (const [action, resource, expected] of required) {
    const actual = evaluateOpencodePermission(permissions, action, resource)
    if (actual !== expected) {
      throw unverified(`OpenCode read-only policy preflight: ${action} ${resource} resolves to "${actual}" instead of "${expected}"; refusing to run.`)
    }
  }
  for (const resource of ['.env', '.env.local']) {
    if (evaluateOpencodePermission(permissions, 'read', resource) === 'allow') {
      throw unverified(`OpenCode read-only policy preflight: read ${resource} is allowed; refusing to run.`)
    }
  }
  return { agent, permissions }
}

export async function verifyOpencodeReadOnlyPolicy({ bin, env, cwd, signal, spawnImpl, killImpl, timeoutMs } = {}) {
  const limit = Number.isFinite(timeoutMs) && timeoutMs > 0
    ? Math.min(timeoutMs, OPENCODE_PREFLIGHT_TIMEOUT_MS)
    : OPENCODE_PREFLIGHT_TIMEOUT_MS
  const result = await runCli(bin, ['--standalone', 'debug', 'agents'], {
    cwd, env, signal, spawnImpl, killImpl, timeoutMs: limit,
  })
  if (result.aborted) {
    const error = new Error('The OpenCode policy preflight was aborted.')
    error.name = 'AbortError'
    error.code = 'ABORT_ERR'
    throw error
  }
  if (result.timedOut) throw unverified('OpenCode read-only policy preflight timed out; refusing to run.', 'OPENCODE_POLICY_TIMEOUT')
  if (!result.ok || result.stdoutTruncated) {
    const detail = String(result.stderr || ('debug agents exited with ' + result.exitCode)).trim().slice(0, 300)
    throw unverified('OpenCode read-only policy preflight failed: ' + detail)
  }
  return assertOpencodeReadOnlyPolicy(result.stdout)
}

export function buildOpencodeInvocation(request = {}) {
  const permission = request?.permission ?? DEFAULT_CLI_PERMISSION
  assertOpencodePermissionAllowed(permission, request?.allowUnsandboxedOpencode === true)
  const { cliModel } = cliSelection('opencode', request)
  const args = ['run', '--standalone', '--archived', '--format', 'json']
  // --auto settles non-required asks; configured denies always win. It is only
  // ever passed for the explicitly confirmed danger-full-access tier.
  if (permission === 'danger-full-access') args.push('--auto')
  args.push('--agent', OPENCODE_AGENT_ID)
  if (cliModel) args.push('--model', cliModel)
  const config = opencodeConfig(permission)
  return {
    cwd: resolve(request?.cwd || '.'),
    args,
    stdin: String(request?.prompt ?? ''),
    permission,
    config,
    configContent: JSON.stringify(config),
  }
}

/**
 * Parse the `run --format json` NDJSON event stream.
 *
 * `text` and `reasoning` events carry incremental `part.text`; deltas are
 * concatenated per `(messageID, part.id)`. The final answer is the last
 * non-empty assistant text part, which skips earlier tool-use narration.
 * Unknown lines/events are tolerated, but an `error` event or an empty final
 * text is a failure. Exit status is checked by the executor.
 */
export function parseOpencodeStream(stdout) {
  const raw = String(stdout ?? '').replace(/^\uFEFF/, '')
  let eventCount = 0
  let badLines = 0
  let sessionId = null
  let errorInfo = null
  let toolCalls = 0
  let steps = 0
  let stepFinish = null
  const parts = new Map()
  const order = []
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    let event
    try { event = JSON.parse(trimmed) } catch { badLines++; continue }
    if (!event || typeof event !== 'object' || Array.isArray(event)) { badLines++; continue }
    eventCount++
    const type = typeof event.type === 'string' ? event.type : ''
    if (!sessionId && typeof event.sessionID === 'string' && event.sessionID) sessionId = event.sessionID
    if (type === 'error') {
      const detail = event.error && typeof event.error === 'object'
        ? event.error
        : typeof event.error === 'string' ? { message: event.error } : {}
      const kind = typeof detail.type === 'string' && detail.type ? detail.type : 'error'
      const message = typeof detail.message === 'string' && detail.message.trim()
        ? detail.message.trim()
        : typeof event.message === 'string' && event.message.trim() ? event.message.trim() : 'OpenCode reported an error.'
      errorInfo = { type: kind, message }
      continue
    }
    if (type === 'text' || type === 'reasoning') {
      const part = event.part
      if (!part || typeof part !== 'object') continue
      const id = typeof part.id === 'string' ? part.id : ''
      const messageID = typeof part.messageID === 'string' ? part.messageID : ''
      if (!id && !messageID) continue
      const kind = type === 'reasoning' ? 'reasoning' : 'text'
      const key = kind + '\u0000' + messageID + '\u0000' + id
      let record = parts.get(key)
      if (!record) {
        record = { id, messageID, kind, text: '' }
        parts.set(key, record)
        order.push(record)
      }
      if (typeof part.text === 'string') record.text += part.text
      continue
    }
    if (type === 'tool_use') { toolCalls++; continue }
    if (type === 'step_start') { steps++; continue }
    if (type === 'step_finish') { stepFinish = event.part && typeof event.part === 'object' ? event.part : null; continue }
    // retry, background_wait and future event types carry no final answer.
  }
  if (!eventCount) {
    const error = new Error(badLines ? 'OpenCode produced no valid JSON events (malformed output).' : 'OpenCode produced empty output.')
    error.code = 'OPENCODE_INVALID_OUTPUT'
    throw error
  }
  if (errorInfo) {
    const error = new Error(`OpenCode error (${errorInfo.type}): ${errorInfo.message}`)
    error.code = 'OPENCODE_ERROR_EVENT'
    error.errorType = errorInfo.type
    throw error
  }
  // OpenCode emits one `text` stream per assistant text part. The final answer
  // belongs to the last assistant message (messageID) that has non-empty text;
  // earlier messages are narration around tool calls.
  let finalText = ''
  const messages = new Map()
  for (const record of order) {
    if (record.kind !== 'text') continue
    if (!messages.has(record.messageID)) messages.set(record.messageID, [])
    messages.get(record.messageID).push(record)
  }
  for (const records of messages.values()) {
    const answer = records.map(record => record.text).join('')
    if (answer.trim()) finalText = answer.trim()
  }
  if (!finalText.trim()) {
    const error = new Error('OpenCode returned an empty final answer.')
    error.code = 'OPENCODE_EMPTY_TEXT'
    throw error
  }
  return {
    finalText,
    sessionId,
    events: eventCount,
    badLines,
    toolCalls,
    steps,
    stepFinish,
  }
}

export function createOpencodeExecutor(options = {}) {
  return {
    id: 'opencode',
    kind: 'cli-opencode',
    mock: false,
    async invoke(request = {}, signal) {
      const source = options.env ?? process.env
      const probe = probeOpencode(source)
      if (!probe.available) {
        const error = new Error(probe.reason)
        error.code = 'OPENCODE_NOT_FOUND'
        throw error
      }
      const allowUnsandboxedOpencode = request.allowUnsandboxedOpencode !== undefined
        ? request.allowUnsandboxedOpencode
        : options.allowUnsandboxedOpencode
      const invocation = buildOpencodeInvocation({ ...request, allowUnsandboxedOpencode: allowUnsandboxedOpencode === true })
      const bin = options.bin ?? probe.path
      const env = opencodeRunEnv(source, invocation.configContent)
      if (invocation.permission === 'read-only') {
        await verifyOpencodeReadOnlyPolicy({
          bin, env, cwd: invocation.cwd, signal,
          spawnImpl: options.spawnImpl, killImpl: options.killImpl,
          timeoutMs: options.timeoutMs ?? request.timeoutMs,
        })
      }
      const result = await runCli(bin, invocation.args, {
        cwd: invocation.cwd,
        stdin: invocation.stdin,
        signal,
        env,
        timeoutMs: options.timeoutMs ?? request.timeoutMs,
        spawnImpl: options.spawnImpl,
        killImpl: options.killImpl,
      })
      if (result.timedOut) {
        return { ...result, ok: false, mock: false, executor: 'opencode', finalText: '' }
      }
      if (result.aborted) {
        const error = new Error('The OpenCode CLI run was aborted.')
        error.name = 'AbortError'
        error.code = 'ABORT_ERR'
        throw error
      }
      const base = { ...result, executor: 'opencode', mock: false, finalText: '' }
      if (!result.ok || result.stdoutTruncated) {
        return { ...base, ok: false, stderr: result.stdoutTruncated ? 'OpenCode event stream was truncated.' : result.stderr }
      }
      try {
        const parsed = parseOpencodeStream(result.stdout)
        return {
          ...base, ok: true, finalText: parsed.finalText, sessionId: parsed.sessionId,
          toolCalls: parsed.toolCalls, steps: parsed.steps,
        }
      } catch (error) {
        return { ...base, ok: false, stderr: [result.stderr, error.message].filter(Boolean).join('\n') }
      }
    },
  }
}
