import { cliSelection } from './cli-models.js'

// Deterministic, in-process mock for the CLI executors (codex / agy / grok / opencode).
//
// Nothing in this module spawns a process, touches the network, reads the
// workspace or requires a login: it is the replaceable "invoke" layer behind
// the runtime's CLI-member branch. Grok, Codex and OpenCode use the same contract:
//
//   executor.invoke(request, signal) -> Promise<{ ok, finalText, exitCode, ... }>
//
// where `finalText` is the CLI's final answer text. The runtime parses and
// validates that text with parseCliResult() and writes the board only through
// the existing board.js gates.

export const CLI_EXECUTORS = Object.freeze(['codex', 'agy', 'grok', 'opencode'])
export const CLI_MOCK_MARKER = '[mock-cli]'
export const CLI_PERMISSIONS = Object.freeze(['read-only', 'workspace-write', 'danger-full-access'])
export const DEFAULT_CLI_PERMISSION = 'workspace-write'

const RESULT_MODES = Object.freeze(['success', 'fail', 'timeout', 'throw', 'invalid-json', 'schema-error', 'empty'])
const REPORT_KEYS = new Set(['type', 'brief', 'evidence', 'changes', 'checks', 'notRun'])
const REVIEW_KEYS = new Set(['type', 'worker', 'report', 'verdict', 'evidence', 'verification', 'residualRisk'])
const CHECK_KEYS = new Set(['command', 'result', 'output', 'evidenceRef'])
const VERIFICATION_KEYS = new Set(['claim', 'method', 'command', 'observed', 'outcome'])

export function isCliExecutor(value) {
  return value === 'codex' || value === 'agy' || value === 'grok' || value === 'opencode'
}

/** True only for the frozen CLI route shape { executor: 'codex' | 'agy' | 'grok' | 'opencode', ... }. */
export function isCliRoute(route) {
  return route !== null && typeof route === 'object' && !Array.isArray(route) && isCliExecutor(route.executor)
}

/** The CLI executor id of a member/route, or null for DSH (missing executor, or executor 'dsh'). */
export function cliExecutorOf(route) {
  return isCliRoute(route) ? route.executor : null
}

/** Reject unknown executors and any mixing of CLI executor with DSH route fields. */
export function assertCliRouteShape(route) {
  if (route === null || typeof route !== 'object' || Array.isArray(route)) {
    throw new Error('A CLI route must be an object like {"executor":"codex"}.')
  }
  const executor = route.executor
  if (!isCliExecutor(executor)) {
    throw new Error(`Unknown CLI executor "${String(executor)}". Supported executors: codex, agy, grok, opencode.`)
  }
  const mixed = ['provider', 'model', 'reasoningEffort'].filter(key =>
    typeof route[key] === 'string' ? route[key].trim() !== '' : route[key] !== undefined && route[key] !== null)
  if (mixed.length) {
    throw new Error(`executor=${executor} cannot be combined with provider/model/reasoningEffort. Use either a CLI executor or a DSH route.`)
  }
  cliSelection(executor, route)
  return executor
}

/**
 * Validate one member route supplied by tools/config: CLI routes normalize to
 * { executor, cliModel?, cliReasoningEffort? }, explicit-DSH markers are stripped, and DSH routes keep
 * their legacy { provider, model, reasoningEffort? } shape.
 */
export function normalizeMemberRoute(route) {
  if (route === undefined || route === null) return undefined
  if (typeof route !== 'object' || Array.isArray(route)) throw new Error('A route must be an object.')
  const executor = route.executor
  if (executor !== undefined && executor !== null && executor !== '' && executor !== 'dsh') {
    assertCliRouteShape(route)
    return { executor, ...cliSelection(executor, route) }
  }
  cliSelection(executor, route)
  const out = {}
  if (route.provider !== undefined) out.provider = route.provider
  if (route.model !== undefined) out.model = route.model
  if (typeof route.reasoningEffort === 'string' && route.reasoningEffort.trim() !== '') out.reasoningEffort = route.reasoningEffort
  if (!out.provider || !out.model) {
    if (out.reasoningEffort) throw new Error('reasoningEffort requires an explicit provider and model.')
    throw new Error('Supply provider and model for a DSH route, or executor "codex"/"agy"/"grok"/"opencode" for a CLI route.')
  }
  return out
}

/**
 * Validate the executor id. Runtime preflight checks installed binaries.
 */
export function assertCliAvailable(executor) {
  if (!isCliExecutor(executor)) {
    throw new Error(`Unknown CLI executor "${String(executor)}". Supported executors: codex, agy, grok, opencode.`)
  }
  return { executor, available: true, mock: isMockCliExecutor(executor) }
}

/** True only for the built-in simulated executor. Codex, Grok and OpenCode run real local CLIs. */
export function isMockCliExecutor(executor) {
  return executor === 'agy'
}

/**
 * Whether one settled CLI run was simulated. The executor's own result flag wins
 * (real Codex/Grok/OpenCode return mock:false; the Mock factory returns mock:true), with agy
 * treated as mock even if a test stub omits the flag.
 */
export function cliRunIsMock(result, executor) {
  return typeof result?.mock === 'boolean' ? result.mock : isMockCliExecutor(executor)
}

/**
 * A worker/auditor report must state at least one of changes, checks or notRun.
 * Shared by the swarm_report tool, the CLI result contract and the CLI board
 * report path so no CLI execution can bypass it.
 */
export function assertReportEvidence(value, label = 'report') {
  const hasChanges = typeof value?.changes === 'string' && value.changes.trim().length > 0
  const hasChecks = Array.isArray(value?.checks) && value.checks.length > 0
  const hasNotRun = typeof value?.notRun === 'string' && value.notRun.trim().length > 0
  if (!hasChanges && !hasChecks && !hasNotRun) {
    throw new Error(`${label} requires at least one non-empty field among changes, checks, or notRun: state what changed, which checks you ran, or why nothing was run.`)
  }
}

function abortError(signal) {
  const reason = signal?.reason
  if (reason instanceof Error) return reason
  const error = new Error('The mock CLI run was aborted.')
  error.name = 'AbortError'
  error.code = 'ABORT_ERR'
  return error
}

function waitForDelay(ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError(signal))
  if (!(ms > 0)) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort) }
    const onAbort = () => { cleanup(); reject(abortError(signal)) }
    const timer = setTimeout(() => { cleanup(); resolve() }, ms)
    timer.unref?.()
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function waitForGate(gate, signal) {
  if (signal?.aborted) return Promise.reject(abortError(signal))
  if (!gate) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(abortError(signal))
    signal?.addEventListener('abort', onAbort, { once: true })
    Promise.resolve(gate).then(value => {
      signal?.removeEventListener('abort', onAbort)
      resolve(value)
    }, error => {
      signal?.removeEventListener('abort', onAbort)
      reject(error)
    })
  })
}

/** Deterministic worker/auditor report payload, identified as mock output. */
export function mockReportFor(member, executor) {
  const marker = `${CLI_MOCK_MARKER}[${executor}]`
  return {
    type: 'report',
    brief: member.briefNo,
    evidence: `${marker} Simulated ${member.role} @${member.name} completed brief #${member.briefNo} in mock mode. No real CLI process ran, no workspace files were changed and no commit was created.`,
    changes: `Mock execution (${executor}): no files changed; no commit created. This report exists only to exercise the Whale Pod CLI plumbing.`,
    checks: [{
      command: 'mock CLI execution (simulated, not a real command)',
      result: 'not_run',
      output: `${marker} deterministic mock result; no real command was executed.`,
    }],
    notRun: 'All real checks and workspace work: the CLI executor is a mock and ran nothing; do not treat this report as evidence of real implementation.',
  }
}

/** The pending worker report this verifier is responsible for (oldest pending first). */
export function pendingVerificationTarget(board, verifierName) {
  const workers = (board?.members ?? []).filter(member => member.role === 'worker' && member.reviewer === verifierName
    && member.state !== 'killed' && member.report > 0 && member.verdict === 'pending')
  return workers.sort((a, b) => a.report - b.report)[0] ?? null
}

/** Deterministic verifier review payload against the current pending report. */
export function mockReviewFor(member, board, executor) {
  const worker = pendingVerificationTarget(board, member.name)
  if (!worker) {
    const error = new Error('Mock CLI verifier found no pending worker report to review.')
    error.code = 'WHALE_CLI_MOCK_NO_TARGET'
    throw error
  }
  const marker = `${CLI_MOCK_MARKER}[${executor}]`
  return {
    type: 'review',
    worker: worker.name,
    report: worker.report,
    verdict: 'pass',
    evidence: `${marker} Simulated verifier @${member.name} inspected the board record for @${worker.name} report #${worker.report} and recorded a deterministic mock pass. No real CLI session ran and no real verification command was executed.`,
    verification: [{
      claim: `Report #${worker.report} from @${worker.name} is the pending report assigned to @${member.name}`,
      method: 'inspect',
      observed: `${marker} board record lists @${worker.name} report #${worker.report} with verdict pending and reviewer @${member.name}; this is simulated evidence, not a workspace check.`,
      outcome: 'confirmed',
    }],
    residualRisk: 'Mock verification only: no real command, diff inspection or workspace check was performed by a CLI process. Real artifacts still need independent verification.',
  }
}

function envDelay() {
  const raw = process.env.WHALE_CLI_MOCK_DELAY_MS
  if (raw === undefined || raw === '') return 0
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/**
 * Create a mock executor. Options:
 *   - result:  'success' (default) | 'fail' | 'timeout' | 'throw' | 'invalid-json' | 'schema-error' | 'empty'
 *              (falls back to WHALE_CLI_MOCK_RESULT; read per invocation when omitted)
 *   - delayMs: simulated latency in ms (falls back to WHALE_CLI_MOCK_DELAY_MS)
 *   - gate:    optional Promise awaited before producing output (cancellable by signal)
 *   - runId:   optional fixed run id (diagnostic only)
 *
 * Tests can replace all local executors with this object at the runtime seam
 * (new SwarmRuntime(ctx, projection, quietMs, appendRecord, getConfig, { cliMock })).
 */
export function createCliMock(options = {}) {
  let counter = 0
  return {
    id: 'mock',
    kind: 'cli-mock',
    async invoke(request, signal) {
      if (signal?.aborted) throw abortError(signal)
      const executor = request?.executor
      assertCliAvailable(executor)
      const mode = options.result ?? process.env.WHALE_CLI_MOCK_RESULT ?? 'success'
      if (!RESULT_MODES.includes(mode)) {
        const error = new Error(`Unknown WHALE_CLI_MOCK_RESULT "${mode}". Expected one of: ${RESULT_MODES.join(', ')}.`)
        error.code = 'WHALE_CLI_MOCK_CONFIG'
        throw error
      }
      const rawDelay = options.delayMs ?? envDelay()
      const delayMs = Number.isFinite(rawDelay) && rawDelay > 0 ? rawDelay : 0
      const startedAt = Date.now()
      counter += 1
      const runId = options.runId ?? `mock-cli-${executor}-${counter}`
      // Always yield to the event loop: the mock contract is asynchronous.
      await waitForGate(options.gate, signal)
      await waitForDelay(delayMs, signal)
      if (signal?.aborted) throw abortError(signal)
      if (mode === 'throw') {
        const error = new Error(`Mock CLI (${executor}) crashed before producing a result.`)
        error.code = 'WHALE_CLI_MOCK_THREW'
        error.mock = true
        throw error
      }
      const base = { mock: true, executor, runId, durationMs: Date.now() - startedAt }
      if (mode === 'fail') {
        return { ...base, ok: false, exitCode: 2, signal: null, timedOut: false, stdout: '', finalText: '',
          stderr: `${CLI_MOCK_MARKER} deterministic simulated failure of the ${executor} executor; no real CLI ran.` }
      }
      if (mode === 'timeout') {
        return { ...base, ok: false, exitCode: null, signal: 'SIGTERM', timedOut: true, stdout: '', finalText: '',
          stderr: `${CLI_MOCK_MARKER} simulated timeout of the ${executor} executor; no real CLI ran.` }
      }
      const marker = `${CLI_MOCK_MARKER}[${executor}]`
      let finalText
      if (mode === 'invalid-json') {
        finalText = `${marker} I finished the work but forgot to attach the required JSON result.`
      } else if (mode === 'empty') {
        finalText = ''
      } else if (mode === 'schema-error') {
        finalText = `${marker} Result follows.\n\n\`\`\`json\n${JSON.stringify({
          type: 'report', brief: request.member?.briefNo ?? 1, changes: 'simulated changes without evidence',
        }, null, 2)}\n\`\`\``
      } else {
        if (!['worker', 'auditor', 'verifier'].includes(request?.role)) {
          const error = new Error(`CLI executors only serve worker, verifier and auditor members (got "${String(request?.role)}").`)
          error.code = 'WHALE_CLI_MOCK_ROLE'
          throw error
        }
        const payload = request.role === 'verifier'
          ? mockReviewFor(request.member, request.board, executor)
          : mockReportFor(request.member, executor)
        finalText = `${marker} Deterministic mock output. This is not a real CLI session.\n\n\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``
      }
      return { ...base, ok: true, exitCode: 0, signal: null, timedOut: false, stdout: finalText, stderr: '', finalText }
    },
  }
}

// ---------------------------------------------------------------------------
// Result contract parsing / strict validation (mirrors board.report/review).
// ---------------------------------------------------------------------------

export class CliResultError extends Error {
  constructor(message) {
    super(message)
    this.name = 'CliResultError'
    this.code = 'CLI_INVALID_RESULT'
  }
}

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonblank = (value, field) => {
  if (typeof value !== 'string' || !value.trim()) throw new CliResultError(`${field} requires a non-empty string`)
  return value.trim()
}
const assertKnownKeys = (object, allowed, where) => {
  for (const key of Object.keys(object)) {
    if (!allowed.has(key)) throw new CliResultError(`${where} has unknown field "${key}"`)
  }
}

function validateReport(value) {
  assertKnownKeys(value, REPORT_KEYS, 'report')
  if (!Number.isSafeInteger(value.brief) || value.brief <= 0) throw new CliResultError('report.brief must be a positive integer post number')
  const out = { type: 'report', brief: value.brief, evidence: nonblank(value.evidence, 'report.evidence') }
  if (value.changes !== undefined) out.changes = nonblank(value.changes, 'report.changes')
  if (value.notRun !== undefined) out.notRun = nonblank(value.notRun, 'report.notRun')
  if (value.checks !== undefined) {
    if (!Array.isArray(value.checks) || !value.checks.length) throw new CliResultError('report.checks must be a non-empty array')
    out.checks = value.checks.map((check, index) => {
      if (!isObject(check)) throw new CliResultError(`report.checks[${index}] must be an object`)
      assertKnownKeys(check, CHECK_KEYS, `report.checks[${index}]`)
      const entry = { command: nonblank(check.command, `report.checks[${index}].command`) }
      if (!['pass', 'fail', 'not_run'].includes(check.result)) {
        throw new CliResultError(`report.checks[${index}].result must be pass, fail or not_run`)
      }
      entry.result = check.result
      if (check.output !== undefined) entry.output = nonblank(check.output, `report.checks[${index}].output`)
      if (check.evidenceRef !== undefined) entry.evidenceRef = nonblank(check.evidenceRef, `report.checks[${index}].evidenceRef`)
      return entry
    })
  }
  // Validate the known fields first so field-specific errors keep precedence,
  // then require at least one concrete evidence field (no evidence-only JSON).
  assertReportEvidence(value, 'report')
  return out
}

function validateReview(value) {
  assertKnownKeys(value, REVIEW_KEYS, 'review')
  const out = {
    type: 'review',
    worker: nonblank(value.worker, 'review.worker'),
    report: value.report,
    verdict: value.verdict,
    evidence: nonblank(value.evidence, 'review.evidence'),
    residualRisk: nonblank(value.residualRisk, 'review.residualRisk'),
    verification: [],
  }
  if (!Number.isSafeInteger(out.report) || out.report <= 0) throw new CliResultError('review.report must be a positive integer report post number')
  if (!['changes', 'pass'].includes(out.verdict)) throw new CliResultError('review.verdict must be changes or pass')
  if (out.residualRisk.length < 8) throw new CliResultError('review.residualRisk must name the uncovered risk in at least 8 characters')
  if (!Array.isArray(value.verification) || !value.verification.length) {
    throw new CliResultError('review.verification must be a non-empty array')
  }
  out.verification = value.verification.map((entry, index) => {
    if (!isObject(entry)) throw new CliResultError(`review.verification[${index}] must be an object`)
    assertKnownKeys(entry, VERIFICATION_KEYS, `review.verification[${index}]`)
    const item = { claim: nonblank(entry.claim, `review.verification[${index}].claim`) }
    if (!['rerun', 'inspect'].includes(entry.method)) throw new CliResultError(`review.verification[${index}].method must be rerun or inspect`)
    item.method = entry.method
    if (entry.command !== undefined) item.command = nonblank(entry.command, `review.verification[${index}].command`)
    item.observed = nonblank(entry.observed, `review.verification[${index}].observed`)
    if (!['confirmed', 'refuted', 'unverified'].includes(entry.outcome)) {
      throw new CliResultError(`review.verification[${index}].outcome must be confirmed, refuted or unverified`)
    }
    item.outcome = entry.outcome
    return item
  })
  if (out.verdict === 'pass' && !out.verification.some(entry => entry.outcome === 'confirmed')) {
    throw new CliResultError('a pass verdict needs at least one verification entry with outcome confirmed')
  }
  return out
}

/** Strict top-level contract validation (unknown fields and missing required fields are rejected). */
export function validateCliContract(value) {
  if (!isObject(value)) throw new CliResultError('result must be a JSON object')
  if (value.type === 'report') return validateReport(value)
  if (value.type === 'review') return validateReview(value)
  throw new CliResultError('result.type must be "report" or "review"')
}

function scanObjects(text) {
  const out = []
  for (let start = 0; start < text.length; start++) {
    if (text[start] !== '{') continue
    let depth = 0, inString = false, escaped = false, end = -1
    for (let i = start; i < text.length; i++) {
      const ch = text[i]
      if (inString) {
        if (escaped) escaped = false
        else if (ch === '\\') escaped = true
        else if (ch === '"') inString = false
        continue
      }
      if (ch === '"') { inString = true; continue }
      if (ch === '{') depth += 1
      else if (ch === '}') {
        depth -= 1
        if (depth === 0) { end = i; break }
      }
    }
    if (end < 0) break
    try {
      const value = JSON.parse(text.slice(start, end + 1))
      if (isObject(value)) out.push(value)
    } catch { /* not JSON; keep scanning */ }
    start = end
  }
  return out
}

function extractCandidates(text) {
  const fenced = []
  const fence = /```[ \t]*(json)?[ \t]*\r?\n([\s\S]*?)```/gi
  let match
  while ((match = fence.exec(text)) !== null) {
    try {
      const value = JSON.parse(match[2])
      if (isObject(value)) fenced.push(value)
    } catch { /* invalid fence content */ }
  }
  if (fenced.length) return fenced
  return scanObjects(text)
}

/**
 * Parse and validate the final answer text of a CLI run.
 *
 * options: { role?, board?, member? }
 *  - role:    worker/auditor must return type report; verifier must return type review.
 *  - board/member: board-consistency precheck (report.brief equals the member's
 *    current briefNo; a review targets the verifier's current pending report).
 * Throws CliResultError on any violation; never mutates the board.
 */
export function parseCliResult(text, options = {}) {
  const normalized = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim()
  if (normalized.length > 256 * 1024) throw new CliResultError('CLI answer exceeds the size limit')
  if (!normalized) throw new CliResultError('the final answer was empty')
  const candidates = extractCandidates(normalized)
  const valid = []
  const failures = []
  for (const candidate of candidates) {
    try { valid.push(validateCliContract(candidate)) }
    catch (error) { failures.push(error instanceof Error ? error.message : String(error)) }
  }
  const distinct = new Map(valid.map(contract => [JSON.stringify(contract), contract]))
  if (!distinct.size) {
    throw new CliResultError(failures.length ? failures[0] : 'no JSON result object was found')
  }
  if (distinct.size > 1) {
    throw new CliResultError('multiple different result JSON candidates found; refusing to guess')
  }
  const contract = [...distinct.values()][0]

  const role = options.role
  if (role === 'worker' || role === 'auditor') {
    if (contract.type !== 'report') throw new CliResultError(`a ${role} member must return a "report" result`)
  } else if (role === 'verifier') {
    if (contract.type !== 'review') throw new CliResultError('a verifier member must return a "review" result')
  }

  const member = options.member
  const board = options.board
  if (contract.type === 'report' && member) {
    if (member.briefNo != null && contract.brief !== member.briefNo) {
      throw new CliResultError(`report.brief #${contract.brief} is not the current brief #${member.briefNo}`)
    }
    if (!['worker', 'auditor'].includes(member.role) || member.state === 'killed') {
      throw new CliResultError('only an active worker or auditor may submit a report')
    }
  }
  if (contract.type === 'review' && board && member) {
    const worker = (board.members ?? []).find(item => item.name === contract.worker)
    if (!worker || worker.role !== 'worker' || worker.state === 'killed') {
      throw new CliResultError(`report worker @${contract.worker} is not an active worker on this board`)
    }
    if (worker.reviewer !== member.name) {
      throw new CliResultError(`@${member.name} is not the verifier assigned to @${contract.worker}`)
    }
    if (!worker.report || worker.report !== contract.report || worker.verdict !== 'pending') {
      throw new CliResultError(`report #${contract.report} is not the current pending report of @${contract.worker}`)
    }
  }
  return contract
}
