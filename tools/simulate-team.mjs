import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { assertRouteAllowed, resolveAutoAssignment } from '../src/config.js'
import { openBoard, plan } from '../src/board.js'
import { sameFile } from './file-identity.mjs'

const DEFAULT_DSH_HOME = 'D:\\DSH_HOME'
const DEFAULT_WORKER_LIMIT = 8
const SWARM_IDS = new Set(['agy-swarm', 'dsh-agy-swarm', '@tigaly/dsh-whale-pod'])
const DEFAULT_MODEL_IDS = new Set(['agent-default-model', '@deepseek-ai/dsh-agent-default-model'])

export const USAGE = `Usage:
  node tools/simulate-team.mjs --text "task" [--config file.yml|json] [--json] [--out file]
                             [--dsh-home directory] [--coordinator provider/model] [--effort effort]

Without --config, read agy-swarm from $DSH_HOME/profiles/desktop/cordis.patch.yml
(DSH_HOME defaults to D:\\DSH_HOME). The standalone --coordinator value is split at
its first slash; the remainder, including any slash, is the model id.`

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const scalarText = value => typeof value === 'string' ? value.trim() : ''

/** Strip a YAML comment without treating # inside quotes or URLs as a comment. */
function uncomment(body) {
  let quote = ''
  for (let i = 0; i < body.length; i++) {
    const char = body[i]
    if (quote === '"') {
      if (char === '\\') i++
      else if (char === '"') quote = ''
    } else if (quote === "'") {
      if (char === "'" && body[i + 1] === "'") i++
      else if (char === "'") quote = ''
    } else if (char === '"' || char === "'") quote = char
    else if (char === '#' && (i === 0 || /\s/.test(body[i - 1]))) return body.slice(0, i).trimEnd()
  }
  return body.trimEnd()
}

/** Find a mapping colon, ignoring quoted text, flow collections and URL schemes. */
function mappingPair(body) {
  let quote = '', depth = 0
  for (let i = 0; i < body.length; i++) {
    const char = body[i]
    if (quote === '"') {
      if (char === '\\') i++
      else if (char === '"') quote = ''
      continue
    }
    if (quote === "'") {
      if (char === "'" && body[i + 1] === "'") i++
      else if (char === "'") quote = ''
      continue
    }
    if (char === '"' || char === "'") { quote = char; continue }
    if (char === '[' || char === '{') depth++
    else if (char === ']' || char === '}') depth--
    else if (char === ':' && depth === 0 && (i + 1 === body.length || /\s/.test(body[i + 1]))) {
      const key = body.slice(0, i).trim()
      if (!key) throw new Error('YAML mapping key is empty.')
      return [key.replace(/^(?:"([^"]*)"|'([^']*)')$/, (_, double, single) => double ?? single), body.slice(i + 1).trim()]
    }
  }
  return null
}

function yamlScalar(raw, line) {
  const value = raw.trim()
  if (!value) return ''
  if (value.startsWith('"')) {
    try { return JSON.parse(value) } catch { throw new Error(`Unsupported YAML double-quoted scalar at line ${line}.`) }
  }
  if (value.startsWith("'")) {
    if (!value.endsWith("'") || value.length < 2) throw new Error(`Unclosed YAML single-quoted scalar at line ${line}.`)
    return value.slice(1, -1).replace(/''/g, "'")
  }
  if (value.startsWith('[') || value.startsWith('{')) {
    try { return JSON.parse(value) } catch {
      throw new Error(`YAML flow collection at line ${line} must use JSON syntax; use a block list instead.`)
    }
  }
  if (/^(?:null|~)$/i.test(value)) return null
  if (/^(?:true|false)$/i.test(value)) return value.toLowerCase() === 'true'
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return Number(value)
  if (/^(?:\||>|!!|&|\*)/.test(value)) {
    throw new Error(`Unsupported YAML feature at line ${line}; use plain scalars and block mappings/lists.`)
  }
  return value
}

/**
 * A deliberately small YAML 1.2 reader for agy-swarm configuration. It supports
 * indented block mappings/lists, quoted/plain scalars and JSON-style flow values.
 * Profile loading extracts only the two relevant entries before invoking this.
 */
export function parseYaml(source) {
  const tokens = []
  const lines = String(source).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index]
    const indentText = raw.match(/^[\t ]*/)[0]
    if (indentText.includes('\t')) throw new Error(`YAML indentation must use spaces (line ${index + 1}).`)
    const body = uncomment(raw.slice(indentText.length))
    if (!body.trim() || /^(?:---|\.\.\.)\s*$/.test(body.trim())) continue
    tokens.push({ indent: indentText.length, body: body.trim(), line: index + 1 })
  }
  let cursor = 0

  function parsePair(target, body, token, mapIndent) {
    const pair = mappingPair(body)
    if (!pair) throw new Error(`Expected a YAML key/value mapping at line ${token.line}.`)
    const [key, rest] = pair
    if (Object.hasOwn(target, key)) throw new Error(`Duplicate YAML key "${key}" at line ${token.line}.`)
    if (rest) {
      target[key] = yamlScalar(rest, token.line)
      return
    }
    const next = tokens[cursor]
    target[key] = next && next.indent > mapIndent ? parseBlock(next.indent) : null
  }

  function parseMap(indent, target = {}) {
    while (cursor < tokens.length) {
      const token = tokens[cursor]
      if (token.indent < indent) break
      if (token.indent > indent) throw new Error(`Unexpected YAML indentation at line ${token.line}.`)
      if (token.body === '-' || token.body.startsWith('- ')) break
      cursor++
      parsePair(target, token.body, token, indent)
    }
    return target
  }

  function parseSequence(indent) {
    const result = []
    while (cursor < tokens.length) {
      const token = tokens[cursor]
      if (token.indent < indent) break
      if (token.indent > indent) throw new Error(`Unexpected YAML indentation at line ${token.line}.`)
      if (token.body !== '-' && !token.body.startsWith('- ')) break
      const rest = token.body === '-' ? '' : token.body.slice(2).trim()
      cursor++
      if (!rest) {
        const next = tokens[cursor]
        result.push(next && next.indent > indent ? parseBlock(next.indent) : null)
        continue
      }
      if (mappingPair(rest)) {
        const mapIndent = indent + 2
        const item = {}
        parsePair(item, rest, token, mapIndent)
        result.push(parseMap(mapIndent, item))
      } else {
        result.push(yamlScalar(rest, token.line))
        if (tokens[cursor]?.indent > indent) throw new Error(`Scalar list item cannot have nested YAML at line ${tokens[cursor].line}.`)
      }
    }
    return result
  }

  function parseBlock(indent) {
    const token = tokens[cursor]
    if (!token || token.indent !== indent) throw new Error('Invalid YAML block indentation.')
    return token.body === '-' || token.body.startsWith('- ') ? parseSequence(indent) : parseMap(indent)
  }

  if (!tokens.length) return {}
  const result = parseBlock(tokens[0].indent)
  if (cursor !== tokens.length) throw new Error(`Could not parse YAML at line ${tokens[cursor].line}.`)
  return result
}

/** Parse only agy-swarm and agent-default-model entries from a loader patch. */
function parseYamlDocument(source) {
  const text = String(source).replace(/^\uFEFF/, '')
  const starts = [...text.matchAll(/^-\s+/gm)].map(match => match.index)
  if (!starts.length) return parseYaml(text)
  const selected = []
  for (let index = 0; index < starts.length; index++) {
    const segment = text.slice(starts[index], starts[index + 1] ?? text.length)
    // 条目自身的键有两种合法写法：`- id: x`（紧跟短横线）或缩进两格的 `  id: x`。
    // 只认后者会把官方 cordis.patch.yml 常见的第一种写法整条漏掉（v0.7.11 评审 P1）。
    const identities = [...segment.matchAll(/^(?:- +| {2})(?:id|name):\s*([^\r\n]+)$/gm)]
      .map(match => scalarText(yamlScalar(uncomment(match[1]).trim(), 0)))
    if (identities.some(identity => SWARM_IDS.has(identity) || DEFAULT_MODEL_IDS.has(identity))) selected.push(parseYaml(segment)[0])
  }
  if (!selected.length) throw new Error('No agy-swarm entry was found in the YAML loader patch.')
  return selected
}

function entryKind(entry) {
  if (!isObject(entry)) return ''
  if (SWARM_IDS.has(entry.id) || SWARM_IDS.has(entry.name)) return 'swarm'
  if (DEFAULT_MODEL_IDS.has(entry.id) || DEFAULT_MODEL_IDS.has(entry.name)) return 'default-model'
  return ''
}

function unwrapDocument(document) {
  const entries = Array.isArray(document) ? document : [document]
  const swarmEntries = entries.filter(entry => entryKind(entry) === 'swarm')
  if (swarmEntries.length > 1) throw new Error('The loader patch contains more than one agy-swarm entry.')
  const defaultEntries = entries.filter(entry => entryKind(entry) === 'default-model')
  if (defaultEntries.length > 1) throw new Error('The loader patch contains more than one agent-default-model entry.')
  if (swarmEntries.length) {
    const swarm = swarmEntries[0]
    const defaults = defaultEntries[0]
    return {
      config: swarm.config ?? {},
      // A disabled agent-default-model entry is not applied by the loader, so the coordinator
      // route is unknown rather than the configured value.
      coordinatorRoute: defaults && defaults.disabled !== true ? defaults.config ?? null : null,
      // `disabled: true` means the loader would not start this plugin at all; previewing it as a
      // runnable team would be a lie (v0.7.11 评审 D).
      disabled: swarm.disabled === true,
    }
  }
  if (Array.isArray(document)) throw new Error('No agy-swarm entry was found in the loader patch.')
  if (!isObject(document)) throw new Error('The configuration file must contain an object or loader patch array.')
  if (isObject(document.config) && document.rules === undefined) {
    return { config: document.config, coordinatorRoute: document.coordinatorRoute ?? null,
      disabled: document.disabled === true }
  }
  return { config: document, coordinatorRoute: document.coordinatorRoute ?? null, disabled: false }
}

function normalizeCoordinatorRoute(route) {
  if (!route) return null
  const provider = scalarText(route.provider), model = scalarText(route.model)
  if (!provider && !model) return null
  if (!provider || !model) throw new Error('Coordinator route requires both provider and model.')
  const reasoningEffort = scalarText(route.reasoningEffort)
  return { provider, model, ...(reasoningEffort && { reasoningEffort }) }
}

export function parseConfiguration(source) {
  const trimmed = String(source).replace(/^\uFEFF/, '').trimStart()
  let document
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    // Parse the BOM-stripped text: JSON.parse rejects a leading U+FEFF even though the detector
    // above already treated the file as JSON (v0.7.11 评审 P1).
    try { document = JSON.parse(trimmed) } catch (error) { throw new Error(`Invalid JSON configuration: ${error.message}`) }
  } else document = parseYamlDocument(source)
  const unwrapped = unwrapDocument(document)
  return { config: unwrapped.config, coordinatorRoute: normalizeCoordinatorRoute(unwrapped.coordinatorRoute),
    disabled: unwrapped.disabled }
}

export async function loadConfiguration(options = {}) {
  const dshHome = options.dshHome || process.env.DSH_HOME || DEFAULT_DSH_HOME
  const filename = path.resolve(options.config || path.join(dshHome, 'profiles', 'desktop', 'cordis.patch.yml'))
  const source = await readFile(filename, 'utf8')
  let parsed
  try { parsed = parseConfiguration(source) } catch (error) {
    throw new Error(`Could not load ${filename}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return {
    filename,
    config: parsed.config,
    coordinatorRoute: options.coordinatorRoute ? normalizeCoordinatorRoute(options.coordinatorRoute) : parsed.coordinatorRoute,
    disabled: parsed.disabled,
  }
}

function publicRoute(route) {
  if (!route) return null
  return { provider: route.provider, model: route.model, reasoningEffort: route.reasoningEffort ?? null }
}

function matchingKeywords(rule, objective) {
  const haystack = objective.toLowerCase()
  return rule.keywords.filter(keyword => haystack.includes(keyword.toLowerCase()))
}

/**
 * Compute a deterministic preview with the exact production matching and plan
 * functions. No Host runtime, model catalog, network or activation is touched.
 */
export function simulateTeam(input, objective, coordinatorRoute = null) {
  if (typeof objective !== 'string' || !objective.trim()) throw new Error('objective requires text.')
  const text = objective.trim()
  // Accept a loaded document ({ config, coordinatorRoute, disabled }) as well as a bare config, so
  // the CLI and direct callers share one entry and cannot preview a disabled plugin as runnable.
  const document = isObject(input) && isObject(input.config) && input.rules === undefined
    ? input : { config: input, coordinatorRoute: isObject(input) ? input.coordinatorRoute : null, disabled: false }
  if (document.disabled === true) {
    throw new Error('The agy-swarm entry is disabled (disabled: true); this profile would not start a Whale Pod. '
      + 'Enable it before previewing, or pass a standalone configuration with --config.')
  }
  const assignment = resolveAutoAssignment(document.config, text)
  const route = normalizeCoordinatorRoute(coordinatorRoute ?? document.coordinatorRoute)
  // Match startConfigured's pre-open policy gate, including followup and inherited routes.
  assertRouteAllowed(route, assignment.config.blockedModels ?? [])
  const root = { id: 'simulated-coordinator', model: { current: () => route } }
  const board = openBoard(root, text)
  const delta = assignment.mode === 'auto'
    ? plan(board, { workers: assignment.workers }, route)
    : { add: [] }
  const members = board.members.concat(delta.add)
  const configuredRoles = new Map(assignment.config.rules.flatMap(rule =>
    rule.workers.map(worker => [worker.name, worker.role ?? null])))
  const maxWorkersPerRound = assignment.config.maxWorkersPerRound ?? input?.maxWorkersPerRound ?? DEFAULT_WORKER_LIMIT
  const plannedWorkers = members.filter(member => member.role === 'worker')
  const overflow = new Set(plannedWorkers.slice(maxWorkersPerRound).map(member => member.name))
  const overflowWorkers = plannedWorkers.filter(member => overflow.has(member.name)).map(member => member.name)
  const exceeded = overflowWorkers.length > 0
  const limitMessage = exceeded
    ? `Too many workers: ${plannedWorkers.length} (maxWorkersPerRound ${maxWorkersPerRound}). Finish or retire workers first.`
    : null
  const notices = []
  if (!route) {
    notices.push('Coordinator route is unknown (no --coordinator value and no enabled agent-default-model entry); '
      + 'inherited worker and verifier routes cannot be previewed.')
  }
  if (assignment.mode !== 'auto') {
    notices.push(assignment.config.autoAssign
      ? 'No rules matched the objective; only coordinator and monitor are planned.'
      : 'autoAssign is false; no rule matching or automatic worker staffing is planned.')
  }
  if (limitMessage) notices.push(limitMessage)
  const workers = plannedWorkers.length
  const verifiers = members.filter(member => member.role === 'verifier').length
  return {
    version: 1,
    ok: !exceeded,
    objective: text,
    mode: assignment.mode,
    coordinatorRoute: publicRoute(route),
    matchedRules: assignment.rules.map(rule => ({ name: rule.name, keywords: matchingKeywords(rule, text) })),
    members: members.map(member => ({
      name: member.name,
      role: member.role,
      configuredRole: configuredRoles.get(member.name) ?? null,
      route: publicRoute(member.route),
      reviewer: member.reviewer ?? null,
      overLimit: overflow.has(member.name),
    })),
    counts: {
      workers,
      verifiers,
      maxWorkersPerRound,
      overflowWorkers: overflowWorkers.length,
      totalMembers: members.length,
    },
    limit: { exceeded, overflowWorkers, message: limitMessage },
    notices,
  }
}

function cell(value) {
  return String(value ?? '—').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

function routeCells(route) {
  return [cell(route?.provider), cell(route?.model), cell(route?.reasoningEffort ?? 'model default')]
}

export function formatSimulation(result, filename = '') {
  const lines = [
    'Whale Pod team simulation',
    ...(filename ? [`Config: ${filename}`] : []),
    `Objective: ${result.objective}`,
    `Status: ${result.ok ? 'OK' : 'BLOCKED'}`,
    `Mode: ${result.mode}`,
    `Coordinator route: ${result.coordinatorRoute
      ? `${result.coordinatorRoute.provider} / ${result.coordinatorRoute.model} / ${result.coordinatorRoute.reasoningEffort ?? 'model default'}`
      : 'not specified'}`,
    '',
    'Matched rules:',
  ]
  if (result.matchedRules.length) {
    for (const rule of result.matchedRules) lines.push(`- ${rule.name} [${rule.keywords.join(', ')}]`)
  } else lines.push('- none')
  lines.push('', '| Member | Role | Configured role | Provider | Model | Reasoning effort | Reviewer | Over limit |',
    '|---|---|---|---|---|---|---|---|')
  for (const member of result.members) {
    lines.push(`| @${cell(member.name)} | ${cell(member.role)} | ${cell(member.configuredRole)} | ${routeCells(member.route).join(' | ')} | ${member.reviewer ? '@' + cell(member.reviewer) : '—'} | ${member.overLimit ? 'yes' : 'no'} |`)
  }
  lines.push('', `Estimated plan: ${result.counts.totalMembers} members = ${result.counts.workers} workers + ${result.counts.verifiers} verifiers + coordinator + monitor.`,
    `Worker limit: ${result.counts.maxWorkersPerRound}; over-limit workers: ${result.counts.overflowWorkers}${result.limit.overflowWorkers.length ? ` (${result.limit.overflowWorkers.map(name => '@' + name).join(', ')})` : ''}.`)
  for (const notice of result.notices) lines.push(`Notice: ${notice}`)
  return lines.join('\n')
}

export function parseArgs(argv) {
  const options = { json: false, help: false }
  const values = new Map([['--config', 'config'], ['--text', 'text'], ['--out', 'out'], ['--dsh-home', 'dshHome'],
    ['--coordinator', 'coordinator'], ['--effort', 'effort']])
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index]
    if (argument === '--help' || argument === '-h') { options.help = true; continue }
    if (argument === '--json') { options.json = true; continue }
    const equal = argument.indexOf('=')
    const flag = equal >= 0 ? argument.slice(0, equal) : argument
    const key = values.get(flag)
    if (!key) throw new Error(`Unknown argument: ${argument}\n${USAGE}`)
    const value = equal >= 0 ? argument.slice(equal + 1) : argv[++index]
    if (!value || value.startsWith('--')) throw new Error(`${flag} requires a value.\n${USAGE}`)
    if (Object.hasOwn(options, key)) throw new Error(`${flag} may only be supplied once.`)
    options[key] = value
  }
  if (options.coordinator) {
    const slash = options.coordinator.indexOf('/')
    if (slash <= 0 || slash === options.coordinator.length - 1) throw new Error('--coordinator must be "provider/model".')
    options.coordinatorRoute = { provider: options.coordinator.slice(0, slash), model: options.coordinator.slice(slash + 1),
      ...(options.effort && { reasoningEffort: options.effort }) }
  } else if (options.effort) throw new Error('--effort requires --coordinator.')
  if (!options.help && !options.text?.trim()) throw new Error(`--text requires a non-empty objective.\n${USAGE}`)
  return options
}

function errorPayload(error) {
  return { version: 1, ok: false, error: { message: error instanceof Error ? error.message : String(error) } }
}

/** The preview is read-only with respect to its input: never write over the configuration. */
async function writeOutput(filename, body, inputFile) {
  const destination = path.resolve(filename)
  if (inputFile && await sameFile(destination, inputFile)) {
    throw new Error(`--out must not overwrite the input configuration (${inputFile}). Choose another file.`)
  }
  await writeFile(destination, body, 'utf8')
}

export async function main(argv = process.argv.slice(2)) {
  let options
  try { options = parseArgs(argv) } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 2
    return
  }
  if (options.help) { console.log(USAGE); return }
  let output, blocked = false, loaded
  try {
    loaded = await loadConfiguration(options)
    // Pass the whole loaded document: it carries `disabled` and the parsed coordinator route.
    const result = simulateTeam(loaded, options.text, loaded.coordinatorRoute)
    output = options.json ? JSON.stringify(result, null, 2) : formatSimulation(result, loaded.filename)
    blocked = !result.ok
  } catch (error) {
    // Diagnostics go to stderr and are never written to --out: an error report must not be able to
    // land on top of the configuration it was reading (v0.7.11 评审 P1).
    console.error(options.json ? JSON.stringify(errorPayload(error), null, 2)
      : `Simulation failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
    return
  }
  if (options.out) {
    try { await writeOutput(options.out, output + '\n', loaded.filename) } catch (error) {
      console.error(error instanceof Error ? error.message : String(error))
      process.exitCode = 1
      return
    }
  }
  console.log(output)
  if (blocked) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
