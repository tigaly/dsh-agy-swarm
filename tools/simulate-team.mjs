import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { isAlias, isMap, isSeq } from 'yaml'
import { assertRouteAllowed, resolveAutoAssignment } from '../src/config.js'
import { openBoard, plan } from '../src/board.js'
import { readYamlDocument } from './profile-yaml.mjs'
import { sameFile } from './file-identity.mjs'

const SWARM_IDS = new Set(['agy-swarm', 'dsh-agy-swarm', '@tigaly/dsh-whale-pod'])
const DEFAULT_MODEL_IDS = new Set(['agent-default-model', '@deepseek-ai/dsh-agent-default-model'])

export const USAGE = `Usage:
  node tools/simulate-team.mjs --text "task" [--config file.yml|json] [--json] [--out file]
                             [--dsh-home directory] [--coordinator provider/model] [--effort effort]

Without --config, read agy-swarm from $DSH_HOME/profiles/desktop/cordis.patch.yml
(DSH_HOME defaults to ~/.dsh). The standalone --coordinator value is split at
its first slash; the remainder, including any slash, is the model id.`

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const scalarText = value => typeof value === 'string' ? value.trim() : ''

export function parseYaml(source) {
  const document = readYamlDocument(source)
  const value = document.toJS({ maxAliasCount: 100 })
  // Ignore inert tags on unrelated plugins. A tag on a selected row (including
  // one reached via an alias) requires the Host's evaluation and is not predictable here.
  const seen = new Set()
  function check(node) {
    if (!node || seen.has(node)) return
    seen.add(node)
    if (isAlias(node)) return check(node.resolve(document))
    if (node.tag && !/^tag:yaml\.org,2002:(?:str|bool|int|float|null|seq|map)$/.test(node.tag)) {
      throw new Error('This configuration uses a Host-evaluated YAML tag. Export its resolved JSON for a preview.')
    }
    if (isSeq(node)) node.items.forEach(check)
    if (isMap(node)) for (const pair of node.items) { check(pair.key); check(pair.value) }
  }
  if (isSeq(document.contents)) {
    for (const [index, row] of document.contents.items.entries()) if (entryKind(value[index])) check(row)
  } else check(document.contents)
  return value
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
    if ((Array.isArray(document) || swarm.id !== undefined) && swarm.id !== 'agy-swarm') {
      throw new Error('Profile id mismatch: the installed Whale Pod bundle is overridden by id agy-swarm. Pass the config object to preview an independent rule set.')
    }
    if (defaults && defaults.id !== 'agent-default-model') {
      throw new Error('Profile id mismatch for the agent-default-model override.')
    }
    if (defaults?.name !== undefined && !DEFAULT_MODEL_IDS.has(defaults.name)) {
      throw new Error('Profile name mismatch for agent-default-model. Verify the active coordinator route.')
    }
    if (swarm.name !== undefined && swarm.name !== '@tigaly/dsh-whale-pod') {
      throw new Error(`Profile name mismatch: ${swarm.name} is not the installed @tigaly/dsh-whale-pod. Migrate the override or use a standalone config for a historical preview.`)
    }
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

export function parseConfiguration(source, format) {
  const trimmed = String(source).replace(/^\uFEFF/, '').trimStart()
  let document
  if (format === '.json') {
    try { document = JSON.parse(trimmed) } catch (error) { throw new Error(`Invalid JSON configuration: ${error.message}`) }
  } else document = parseYaml(source)
  const unwrapped = unwrapDocument(document)
  return { config: unwrapped.config, coordinatorRoute: normalizeCoordinatorRoute(unwrapped.coordinatorRoute),
    disabled: unwrapped.disabled }
}

function desktopPatchPath(dshHome) {
  const patch = home => path.join(home, 'profiles', 'desktop', 'cordis.patch.yml')
  if (dshHome) return patch(dshHome)
  const standard = patch(path.join(homedir(), '.dsh'))
  if (process.platform !== 'win32' || existsSync(standard)) return standard
  const legacy = patch('D:\\DSH_HOME')
  return existsSync(legacy) ? legacy : standard
}

export async function loadConfiguration(options = {}) {
  const filename = path.resolve(options.config || desktopPatchPath(options.dshHome || process.env.DSH_HOME))
  const source = await readFile(filename, 'utf8')
  let parsed
  try { parsed = parseConfiguration(source, path.extname(filename).toLowerCase()) } catch (error) {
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
  const { maxWorkersPerRound } = assignment.config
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
