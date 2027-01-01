import { stripVTControlCharacters } from 'node:util'
import { probeCodex } from './cli-codex.js'
import { probeGrok } from './cli-grok.js'
import { probeOpencode, opencodeBaseEnv } from './cli-opencode.js'
import { CLI_EFFORTS, isCliModelId, isOpencodeModelId } from './cli-models.js'
import { runCli, sanitizeCliEnv } from './cli-runner.js'

// Never forward CLI stdout, account details, model instructions or stderr to the panel.
export function parseCliCatalog(executor, stdout) {
  const models = new Map()
  if (executor === 'codex') {
    for (const row of JSON.parse(stdout).models) {
      if (row?.visibility !== 'list' || !isCliModelId(row.slug)) continue
      const supported = new Set((row.supported_reasoning_levels ?? []).map(level => level?.effort))
      const efforts = CLI_EFFORTS.codex.filter(id => supported.has(id))
      models.set(row.slug, { id: row.slug, efforts })
    }
  } else if (executor === 'grok') {
    // Grok lists ids and its current default, but no per-model effort matrix.
    const lines = stripVTControlCharacters(stdout).split(/\r?\n/)
    const start = lines.findIndex(line => /^Available models:\s*$/i.test(line.trim()))
    if (start >= 0) for (const line of lines.slice(start + 1)) {
      const id = /^\s*[-*]\s+(\S+)(?:\s+\(default\))?\s*$/.exec(line)?.[1]
      if (isCliModelId(id) && id !== 'default') models.set(id, { id })
    }
  } else if (executor === 'opencode') {
    // `opencode models` prints plain `provider/model` lines (no effort matrix,
    // no variants). Variant selection is appended by the user as `#variant`.
    for (const line of stripVTControlCharacters(stdout).split(/\r?\n/)) {
      const id = line.trim()
      const base = id.includes('#') ? id.slice(0, id.indexOf('#')) : id
      if (!isOpencodeModelId(base)) continue
      models.set(base, { id: base, efforts: [] })
    }
  }
  if (!models.size) throw new Error('No selectable CLI models.')
  const entries = [...models.values()]
  const efforts = executor === 'opencode' ? []
    : executor === 'grok' ? [...CLI_EFFORTS.grok]
      : CLI_EFFORTS.codex.filter(id => entries.some(model => model.efforts.includes(id)))
  return { executor, models: entries, efforts }
}

export function assertCatalogSelection({ cliModel, cliReasoningEffort }, catalog) {
  let model = cliModel && catalog.models.find(row => row.id === cliModel)
  // OpenCode variants are not listed by `opencode models`; validate the base
  // model and let OpenCode itself reject an unavailable variant.
  if (cliModel && !model && catalog.executor === 'opencode' && cliModel.includes('#')) {
    const base = cliModel.slice(0, cliModel.indexOf('#'))
    model = catalog.models.find(row => row.id === base)
  }
  if (cliModel && !model) throw new Error(`Model "${cliModel}" is unavailable in the local ${catalog.executor} catalog.`)
  if (cliReasoningEffort && !(model?.efforts ?? catalog.efforts).includes(cliReasoningEffort)) {
    throw new Error(`Effort "${cliReasoningEffort}" is unavailable for ${cliModel || catalog.executor}.`)
  }
}

export async function listCliModels(executor, signal, { env = process.env, run = runCli } = {}) {
  if (executor !== 'grok' && executor !== 'codex' && executor !== 'opencode') throw new Error('Expected a codex, grok or opencode executor.')
  const codex = executor === 'codex'
  const probe = codex ? probeCodex(env) : executor === 'grok' ? probeGrok(env) : probeOpencode(env)
  if (!probe.available) throw new Error(probe.reason)
  try {
    const args = codex ? ['debug', 'models'] : executor === 'grok' ? ['--no-auto-update', 'models'] : ['--standalone', 'models']
    const result = await run(probe.path, args, {
      signal, timeoutMs: 15000,
      env: executor === 'opencode' ? opencodeBaseEnv(env)
        : sanitizeCliEnv(env, codex ? { CODEX_HOME: env.CODEX_HOME } : { GROK_HOME: env.GROK_HOME }),
    })
    signal?.throwIfAborted()
    if (result.ok && !result.stdoutTruncated) return parseCliCatalog(executor, result.stdout)
  } catch {
    signal?.throwIfAborted()
  }
  throw new Error('Could not list ' + executor + ' models. Check the local CLI version and login.')
}
