// Pure configuration rules shared by Host, Web settings and offline simulation.
const DEFAULT_QUIET_MS = 30_000
const DEFAULT_MAX_WORKERS_PER_ROUND = 8
const LIMITS = Object.freeze({
  quietMs: 3_600_000,
  blockedModels: 64,
  maxWorkersPerRound: 32,
  rules: 50,
  ruleId: 64,
  ruleName: 80,
  taskTypes: 16,
  taskType: 64,
  role: 64,
  keywords: 32,
  keyword: 120,
  workersPerRule: 32,
  workersTotal: 128,
  brief: 10_000,
  displayName: 24,
  provider: 128,
  model: 256,
  reasoningEffort: 64,
  cwd: 1024,
  configBytes: 262_144,
  objective: 50_000,
  message: 50_000,
})

/** 去掉控制字符与多余空白；显示名不参与协议，因此不套用 alias 的 ASCII 限制。 */
function sanitizeDisplayName(value) {
  if (value === undefined || value === null) return value
  return String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
}

// A route is either fully explicit or inherits the coordinator, including effort.
function missingRouteField({ provider, model, reasoningEffort }) {
  if (provider && !model) return 'model'
  if (model && !provider) return 'provider'
  if (!provider && reasoningEffort) return 'reasoningEffort'
  return null
}

function blockedModelKey(value) {
  if (typeof value !== 'string') return null
  const separator = value.indexOf('/')
  if (separator < 1) return null
  const provider = value.slice(0, separator).trim()
  const model = value.slice(separator + 1).trim()
  return provider && model ? provider + '/' + model : null
}

export { DEFAULT_MAX_WORKERS_PER_ROUND, DEFAULT_QUIET_MS, LIMITS, blockedModelKey, missingRouteField, sanitizeDisplayName }
