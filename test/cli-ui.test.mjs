import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import vm from 'node:vm'
import { avatarSvg, monitorAvatarSvg, systemAvatarSvg, userAvatarSvg } from '../lib/avatar.js'
import { configurationOptions } from '../src/options.js'

// Load the shipped single-file client the same way test/client.test.mjs does:
// extract the pure block, execute it in a VM, and compile createComponents with a
// tiny hook-based React shim so the real settings components can be exercised.
const clientUrl = new URL('../lib/client.js', import.meta.url)
const clientPath = fileURLToPath(clientUrl)
const source = readFileSync(clientUrl, 'utf8')
const startMarker = '// __AGY_PURE_START__'
const endMarker = '// __AGY_PURE_END__'
const start = source.indexOf(startMarker)
const end = source.indexOf(endMarker)
assert.ok(start >= 0 && end > start, 'pure-function extraction markers must exist')
const pureContext = vm.createContext({ PACKAGE: '@tigaly/dsh-whale-pod', SERVICE: 'dsh-whale-pod', URL, crypto: globalThis.crypto })
vm.runInContext(`${source.slice(start + startMarker.length, end)}\nglobalThis.pureApi = {
  unwrapRemoteResult, descriptorsFor, argsCodec, isRoundWrite, createComposerDraftBook, briefVersion, createWorker, createRule, isPlainObject, stableJson, text,
  LIMITS, missingRouteField, normalizeConfig, cleanConfig, validateConfig, parseKeywords, utf8Length, moveItem,
  prepareOptions, buildRule, addTeamRule, findMatchingTeam, teamSelectionKey, commonWorkerRoute, updateRuleTaskTypes, withWorkerRole, uniqueAlias, withConfigurationMetadata,
  cliRouteFields, cliCatalogKey, normalizeExecutor, isCliRoute, canOpenChildSession, canTellMember, fallbackExecutors, normalizeExecutors, formatRouteLabel, formatRoutePrimaryLabel, mergeWorkerRoute, firstWorkerRoute,
  commandBoardId, boardStats, filterPosts, buildGraph, recordedVerdict, reviewOf, nextRoundAction,
  browserStorage, normalizeWhaleTab, whaleTabStorageKey, readWhaleTab, writeWhaleTab,
  WHALE_SIDE_TAB,
  scrollTimelineToLatest, timelineFollowsLatest, timelineOuterScroller, timelineScroller, timelineScrollTarget,
  hexRadii, buildHoneycomb, buildMentionEdges, hexAvatarLayout,
  memberLabel, memberIdentity, memberTitle, collectDisplayNames, fillDisplayNames, withWorkerRole, objectiveTailOf,
  worklineFor, worklineTitleLines, boardStats, timelineTreeFacts, runningDockState, readSessionProjection,
  pendingForMember, memberBlockInfo, currentRecovery, recoveryTicket, indexHistory, currentPass, deliveryFacts, deliveryChain, deliverySummary, handoffItems, evidenceOf,
  evidenceClip, evidenceCheckCounts,
}`, pureContext, { filename: 'client-pure.js' })
const pure = pureContext.pureApi

// Real dictionaries, to assert the user-visible labels ("Mock") and bilingual parity.
let clientModule
const instrumented = source.replace('exports.apply = apply', 'exports.__testDictionaries = { zh, en }\nexports.apply = apply')
vm.runInNewContext(instrumented, {
  window: { __ModuleLoader__: { load({ factory }) { clientModule = factory(() => ({})) } } },
}, { filename: clientPath })
const { zh, en } = clientModule.__testDictionaries

function makeT(language) {
  const dictionary = language === 'en' ? en : zh
  return (key, vars = {}) => {
    if (key === 'settings.locale') return language
    let value = dictionary[key] ?? key
    for (const [name, replacement] of Object.entries(vars ?? {})) value = value.split(`{${name}}`).join(String(replacement))
    return value
  }
}

const componentStart = source.indexOf('function createComponents(')
const componentEnd = source.indexOf('\nfunction apply(', componentStart)
assert.ok(componentStart >= 0 && componentEnd > componentStart)
const RETURN_LINE = 'return { SettingsPage, SessionPage, LivePanel, RunningSubagentsDock, CommandView, ModeRow, SidebarAction, SidebarMenuAction, TimelineOverview, EvidenceCards, AssistantCard }'
assert.ok(source.slice(componentStart, componentEnd).includes(RETURN_LINE), 'createComponents return line must exist')
const snippet = source.slice(componentStart, componentEnd).replace(
  RETURN_LINE,
  'return { SettingsPage, SessionPage, LivePanel, RunningSubagentsDock, CommandView, ModeRow, SidebarAction, SidebarMenuAction, TimelineOverview, EvidenceCards, AssistantCard, RouteFields, WorkerCard, RuleEditor, MemberCard }',
)

function createHarness(remoteCall = async () => { throw new Error('unused') }, language = 'zh', confirm) {
  let hooks = [], cursor = 0, pendingEffects = [], tree
  const depsChanged = (a, b) => !a || !b || a.length !== b.length || a.some((value, index) => !Object.is(value, b[index]))
  const React = {
    useState(initial) {
      const index = cursor++
      if (!hooks[index]) hooks[index] = { value: typeof initial === 'function' ? initial() : initial }
      const cell = hooks[index]
      return [cell.value, next => { cell.value = typeof next === 'function' ? next(cell.value) : next }]
    },
    useRef(initial) { const index = cursor++; if (!hooks[index]) hooks[index] = { value: { current: initial } }; return hooks[index].value },
    useEffect(create, deps) {
      const index = cursor++, previous = hooks[index]
      if (!previous || depsChanged(previous.deps, deps)) pendingEffects.push({ index, create, deps })
    },
    useMemo(create, deps) {
      const index = cursor++, previous = hooks[index]
      if (!previous || depsChanged(previous.deps, deps)) hooks[index] = { deps, value: create() }
      return hooks[index].value
    },
    useCallback(callback, deps) { return React.useMemo(() => callback, deps) },
    useId() { const index = cursor++; return `test-${index}` },
    createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.flat(Infinity) } }),
    cloneElement(element, props, ...children) {
      return { ...element, props: { ...element.props, ...props, ...(children.length ? { children: children.flat(Infinity) } : {}) } }
    },
  }
  const t = makeT(language)
  const factory = vm.runInNewContext(`(function(){${snippet}\nreturn createComponents})()`, {
    console, confirm, ...pure, avatarSvg, monitorAvatarSvg, systemAvatarSvg, userAvatarSvg, crypto: globalThis.crypto, CustomEvent, setTimeout, clearTimeout,
  })
  const components = factory(React, t, remoteCall, () => {}, () => {})
  const findAll = (node, predicate, found = []) => {
    if (node === null || node === undefined || typeof node !== 'object') return found
    if (Array.isArray(node)) { for (const child of node) findAll(child, predicate, found); return found }
    if (predicate(node)) found.push(node)
    findAll(node.props?.children, predicate, found)
    return found
  }
  const text = node => {
    if (node === null || node === undefined || typeof node === 'boolean') return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(text).join(' ')
    return text(node.props?.children)
  }
  const renderWith = (component, props, reset = false) => {
    if (reset) { for (const hook of hooks) hook?.cleanup?.(); hooks = [] }
    cursor = 0; pendingEffects = []
    tree = component(props)
    for (const effect of pendingEffects) {
      hooks[effect.index]?.cleanup?.()
      hooks[effect.index] = { deps: effect.deps, cleanup: effect.create() }
    }
    return tree
  }
  const flush = async (component, props) => {
    for (let index = 0; index < 8; index += 1) await Promise.resolve()
    return renderWith(component, props)
  }
  const unmount = () => {
    for (const hook of hooks) hook?.cleanup?.()
    hooks = []; cursor = 0; pendingEffects = []; tree = undefined
  }
  return {
    components, renderWith, flush, findAll, text, unmount,
    get tree() { return tree },
    renderSettings() {
      return renderWith(components.SettingsPage, {}, true)
    },
    routeFields(field) {
      return findAll(tree, node => node.type?.name === 'RouteFields' && node.props?.pathPrefix === `${field}.`)[0]
    },
    component(name) { return findAll(tree, node => node.type?.name === name)[0] },
    button(label) { return findAll(tree, node => typeof node.props?.onClick === 'function' && text(node) === label)[0] },
  }
}

function legacyConfig() {
  return {
    autoAssign: true, narrator: false, quietMs: 30000, blockedModels: [], maxWorkersPerRound: 8,
    narratorRoute: { provider: 'gateway', model: 'fast', reasoningEffort: '' },
    verifierRoute: { provider: 'gateway', model: 'fast', reasoningEffort: 'max' },
    auditorRoute: { provider: '', model: '', reasoningEffort: '' },
    rules: [{
      id: 'rule-1', name: 'Frontend team', enabled: true, match: 'any', taskTypes: ['frontend'], keywords: ['ui'],
      workers: [{ name: 'frontend', brief: 'Build the UI', role: 'frontend', provider: 'gateway', model: 'fast', reasoningEffort: 'max', displayName: '前端工程师' }],
    }],
  }
}

function cliConfig() {
  return {
    autoAssign: true, quietMs: 30000, blockedModels: ['gateway/fast'],
    narratorRoute: { provider: '', model: '', reasoningEffort: '' },
    verifierRoute: { executor: 'codex' },
    auditorRoute: { executor: 'agy' },
    rules: [{
      id: 'rule-cli', name: 'CLI team', enabled: true, match: 'any', taskTypes: ['frontend'], keywords: ['ui'],
      workers: [
        { name: 'frontend', brief: 'Build the UI', executor: 'agy' },
        { name: 'backend', brief: 'Build the API', provider: 'test', model: 'fast' },
      ],
    }],
  }
}

test('CLI executor labels and validation messages exist in both dictionaries with parity', () => {
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
  for (const key of ['worker.executor', 'worker.executor.mockHint', 'executor.dsh',
    'validation.executorNotAllowed', 'validation.unknownExecutor', 'validation.executorMixed']) {
    assert.equal(typeof zh[key], 'string', `missing zh translation: ${key}`)
    assert.ok(zh[key].length > 0, `empty zh translation: ${key}`)
    assert.equal(typeof en[key], 'string', `missing en translation: ${key}`)
    assert.ok(en[key].length > 0, `empty en translation: ${key}`)
  }
  assert.equal(zh['executor.dsh'], '普通模型（DSH）')
  assert.match(en['worker.executor.mockHint'], /mock/i)
})

test('old configs without executor stay DSH; CLI routes normalize, validate and clean to executor only', () => {
  // Legacy DSH routes keep their exact three-field shape (no executor key invented).
  const legacy = legacyConfig()
  const normalizedLegacy = pure.normalizeConfig(legacy)
  assert.equal('executor' in normalizedLegacy.verifierRoute, false)
  assert.deepEqual({ ...normalizedLegacy.auditorRoute }, { provider: '', model: '', reasoningEffort: '' })
  assert.equal('executor' in normalizedLegacy.rules[0].workers[0], false)
  const cleanedLegacy = pure.cleanConfig(legacy)
  assert.deepEqual({ ...cleanedLegacy.verifierRoute }, { provider: 'gateway', model: 'fast', reasoningEffort: 'max' })
  assert.equal('executor' in cleanedLegacy.rules[0].workers[0], false)
  assert.equal(pure.validateConfig(legacy).length, 0)

  // CLI routes: accepted for verifier/auditor/rule workers, cleaned to { executor } only.
  const cli = cliConfig()
  const normalized = pure.normalizeConfig(cli)
  assert.equal(normalized.verifierRoute.executor, 'codex')
  assert.equal(normalized.auditorRoute.executor, 'agy')
  assert.equal(normalized.rules[0].workers[0].executor, 'agy')
  assert.equal(pure.validateConfig(cli).length, 0, 'blockedModels only matches DSH provider/model and never blocks CLI routes')
  const cleaned = pure.cleanConfig(cli)
  assert.deepEqual({ ...cleaned.verifierRoute }, { executor: 'codex' })
  assert.deepEqual(Object.keys(cleaned.verifierRoute), ['executor'])
  assert.deepEqual({ ...cleaned.auditorRoute }, { executor: 'agy' })
  assert.deepEqual({ ...cleaned.rules[0].workers[0] }, { name: 'frontend', brief: 'Build the UI', executor: 'agy' })
  for (const key of ['provider', 'model', 'reasoningEffort']) {
    assert.equal(key in cleaned.rules[0].workers[0], false, `CLI worker must not carry ${key}`)
    assert.equal(key in cleaned.verifierRoute, false, `CLI role route must not carry ${key}`)
  }
  // The DSH worker in the same config is still validated normally.
  assert.deepEqual({ ...cleaned.rules[0].workers[1] }, { name: 'backend', brief: 'Build the API', provider: 'test', model: 'fast' })

  // executor: 'dsh' is an alias for the legacy DSH route and is never serialized.
  const alias = { ...legacy, verifierRoute: { executor: 'dsh', provider: 'gateway', model: 'fast', reasoningEffort: 'max' } }
  const normalizedAlias = pure.normalizeConfig(alias)
  assert.equal('executor' in normalizedAlias.verifierRoute, false)
  assert.deepEqual({ ...pure.cleanConfig(alias).verifierRoute }, { provider: 'gateway', model: 'fast', reasoningEffort: 'max' })

  // Host options.executors drives the accepted ids; unknown ids are rejected by default.
  const unknown = { ...cli, auditorRoute: { executor: 'claude' } }
  assert.ok(pure.validateConfig(unknown).some(issue => issue.path === 'auditorRoute.executor' && issue.code === 'unknownExecutor' && issue.value === 'claude'))
  assert.equal(pure.validateConfig(unknown, ['codex', 'agy', 'claude']).filter(issue => issue.path === 'auditorRoute.executor').length, 0)
  const unknownWorker = { ...cli, rules: [{ ...cli.rules[0], workers: [{ name: 'frontend', brief: 'Build', executor: 'nope' }] }] }
  assert.ok(pure.validateConfig(unknownWorker).some(issue => issue.path === 'rules.0.workers.0.executor' && issue.code === 'unknownExecutor'))
})

test('mixed CLI/DSH fields and narrator CLI routes are rejected by client validation', () => {
  const cli = cliConfig()
  const mixedRole = { ...cli, verifierRoute: { executor: 'codex', provider: 'gateway', model: 'fast', reasoningEffort: '' } }
  assert.ok(pure.validateConfig(mixedRole).some(issue => issue.path === 'verifierRoute.executor' && issue.code === 'executorMixed'))
  for (const [key, value] of [['provider', 'gateway'], ['model', 'fast'], ['reasoningEffort', 'max']]) {
    const mixed = { ...cli, auditorRoute: { executor: 'agy', [key]: value } }
    assert.ok(pure.validateConfig(mixed).some(issue => issue.path === 'auditorRoute.executor' && issue.code === 'executorMixed'), key)
  }
  const mixedWorker = { ...cli, rules: [{ ...cli.rules[0], workers: [{ name: 'frontend', brief: 'Build', executor: 'codex', model: 'fast' }] }] }
  assert.ok(pure.validateConfig(mixedWorker).some(issue => issue.path === 'rules.0.workers.0.executor' && issue.code === 'executorMixed'))

  const narrator = { ...cli, narratorRoute: { executor: 'codex' } }
  const issues = pure.validateConfig(narrator)
  assert.ok(issues.some(issue => issue.path === 'narratorRoute.executor' && issue.code === 'executorNotAllowed'))
  assert.equal(issues.some(issue => issue.path === 'narratorRoute.executor' && issue.code === 'unknownExecutor'), false)
  // Narrator DSH routes remain valid.
  assert.equal(pure.validateConfig({ ...cli, narratorRoute: { provider: 'test', model: 'fast', reasoningEffort: '' } }).length, 0)
})

test('options prefer Host executors, localize Mock labels, and fall back for old hosts', () => {
  const base = configurationOptions()
  const fallbackZh = pure.prepareOptions({ ...base }, 'zh')
  assert.deepEqual(Array.from(fallbackZh.executors, item => item.id), ['codex', 'agy', 'grok', 'opencode'])
  assert.deepEqual(Array.from(fallbackZh.executors, item => item.label), ['Codex CLI', 'agy CLI（Mock）', 'Grok CLI', 'OpenCode CLI'])
  assert.ok(fallbackZh.executors.filter(item => item.id === 'agy').every(item => item.available === true && item.mock === true))
  assert.equal(fallbackZh.executors.find(item => item.id === 'grok').mock, false)
  assert.equal(fallbackZh.executors.find(item => item.id === 'opencode').mock, false)
  const fallbackEn = pure.prepareOptions({ ...base }, 'en')
  assert.deepEqual(Array.from(fallbackEn.executors, item => item.label), ['Codex CLI', 'agy CLI (mock)', 'Grok CLI', 'OpenCode CLI'])

  const custom = pure.prepareOptions({ ...base, executors: [
    { id: 'codex', available: false, mock: true, label: 'Codex CLI（Mock）' },
    { id: 'custom', available: true, mock: true, label: 'Custom CLI' },
  ] }, 'en')
  assert.deepEqual(Array.from(custom.executors, item => item.id), ['codex', 'custom'])
  assert.equal(custom.executors[0].available, false)
  assert.equal(custom.executors[0].label, 'Codex CLI (mock)', 'known ids are localized by the UI, not taken from a Host label')
  assert.equal(custom.executors[1].label, 'Custom CLI (mock)')

  const real = pure.prepareOptions({ ...base, executors: [{ id: 'codex', available: true, mock: false, label: 'Codex CLI' }] }, 'zh')
  assert.deepEqual(Array.from(real.executors, item => item.id), ['codex'])
  assert.equal(real.executors[0].label, 'Codex CLI')
  assert.equal(real.executors[0].mock, false, 'a future non-mock executor is not labeled Mock')
})

test('worker route helpers carry CLI executor without leaking DSH fields', () => {
  const dshWorker = { name: 'frontend', brief: 'Build', provider: 'gateway', model: 'fast', reasoningEffort: 'max' }
  const cliWorker = { name: 'frontend', brief: 'Build', executor: 'codex' }
  const sharedCli = pure.commonWorkerRoute([cliWorker, { ...cliWorker }])
  assert.equal(sharedCli.mixed, false)
  assert.deepEqual({ ...sharedCli.route }, { executor: 'codex' })
  const mixed = pure.commonWorkerRoute([dshWorker, cliWorker])
  assert.equal(mixed.mixed, true)
  assert.deepEqual({ ...mixed.route }, { provider: '', model: '', reasoningEffort: '' })
  const mixedExecutors = pure.commonWorkerRoute([cliWorker, { ...cliWorker, executor: 'agy' }])
  assert.equal(mixedExecutors.mixed, true)
  assert.deepEqual({ ...mixedExecutors.route }, { provider: '', model: '', reasoningEffort: '' })
  const sharedDsh = pure.commonWorkerRoute([dshWorker, { ...dshWorker }])
  assert.equal(sharedDsh.mixed, false)
  assert.deepEqual({ ...sharedDsh.route }, { provider: 'gateway', model: 'fast', reasoningEffort: 'max' })

  const created = pure.createWorker({ id: 'frontend', alias: 'frontend', label: '前端工程师', brief: 'Build' }, { executor: 'agy' }, [])
  assert.equal(created.executor, 'agy')
  assert.equal(created.provider, '')
  assert.equal(created.model, '')
  assert.equal(created.reasoningEffort, '')
  const clean = pure.cleanConfig({ autoAssign: true, quietMs: 30000, rules: [{ id: 'r', name: 'Team', enabled: true, match: 'any', keywords: ['ui'], workers: [created] }] })
  assert.deepEqual({ ...clean.rules[0].workers[0] }, { name: 'frontend', brief: 'Build', role: 'frontend', executor: 'agy', displayName: '前端工程师' })

  const toCli = pure.mergeWorkerRoute(dshWorker, { executor: 'codex' })
  assert.equal(toCli.executor, 'codex')
  assert.equal(toCli.provider, '')
  assert.equal(toCli.model, '')
  assert.equal(toCli.reasoningEffort, '')
  const toDsh = pure.mergeWorkerRoute(toCli, { provider: 'gateway', model: 'fast', reasoningEffort: 'max' })
  assert.equal('executor' in toDsh, false)
  assert.deepEqual({ provider: toDsh.provider, model: toDsh.model, reasoningEffort: toDsh.reasoningEffort }, { provider: 'gateway', model: 'fast', reasoningEffort: 'max' })

  assert.equal(pure.formatRouteLabel({ executor: 'codex' }), 'CLI: codex')
  assert.equal(pure.formatRouteLabel({ executor: 'agy', provider: '', model: '', reasoningEffort: '' }), 'CLI: agy')
  assert.equal(pure.formatRouteLabel({ provider: 'gateway', model: 'fast', reasoningEffort: 'max' }), 'gateway / fast · max')
  assert.equal(pure.formatRoutePrimaryLabel({ executor: 'codex' }), 'CLI: codex')
  assert.equal(pure.formatRoutePrimaryLabel({ provider: 'gateway', model: 'fast' }), 'fast')
  assert.equal(pure.formatRoutePrimaryLabel({ provider: '', model: '', reasoningEffort: '' }), '')
})

test('RouteFields shows Mock CLI options, emits executor-only routes, hides DSH inputs and restores them', () => {
  const harness = createHarness(async () => { throw new Error('unused') }, 'zh')
  const { RouteFields } = harness.components
  const options = pure.prepareOptions(configurationOptions(), 'zh')
  let value = { provider: 'gateway', model: 'fast', reasoningEffort: 'max' }
  const emitted = []
  const props = () => ({
    value, onChange: next => { emitted.push(next); value = next },
    providers: [{ id: 'gateway', name: 'Gateway' }], catalog: { models: {}, info: {} },
    loadModels() {}, loadModelInfo() {}, pathPrefix: 'verifierRoute.', executors: options.executors,
  })
  // RouteFields returns RouteSelect elements (the host React would expand them); inspect
  // their props directly, exactly like the existing settings tests do for RouteFields.
  const select = path => harness.findAll(harness.tree, node => node.type?.name === 'RouteSelect' && node.props.path === path)[0]
  const optionLabels = node => {
    const children = Array.from(Array.isArray(node.props.children) ? node.props.children : [node.props.children]).flat(Infinity)
    return children.filter(child => child?.type === 'option').map(child => Array.isArray(child.props.children) ? child.props.children.join('') : child.props.children)
  }

  let tree = harness.renderWith(RouteFields, props(), true)
  assert.ok(select('verifierRoute.provider'))
  assert.ok(select('verifierRoute.model'))
  assert.ok(select('verifierRoute.reasoningEffort'))
  const executorSelect = select('verifierRoute.executor')
  assert.ok(executorSelect, 'execution-mode selector is rendered')
  assert.equal(executorSelect.props.value, '')
  assert.deepEqual(optionLabels(executorSelect), ['普通模型（DSH）', 'Codex CLI', 'agy CLI（Mock）', 'Grok CLI', 'OpenCode CLI'])

  // Choose Codex CLI: emitted value is { executor } only, and DSH inputs disappear.
  executorSelect.props.onChange('codex')
  assert.deepEqual({ ...emitted.at(-1) }, { executor: 'codex' })
  assert.deepEqual(Object.keys(emitted.at(-1)), ['executor'])
  tree = harness.renderWith(RouteFields, props())
  assert.equal(select('verifierRoute.provider'), undefined, 'provider input is hidden for CLI')
  assert.equal(select('verifierRoute.model'), undefined, 'model input is hidden for CLI')
  assert.equal(select('verifierRoute.reasoningEffort'), undefined, 'effort input is hidden for CLI')
  const cliSelect = select('verifierRoute.executor')
  assert.equal(cliSelect.props.value, 'codex')
  assert.match(cliSelect.props.hint, /启动本机 Codex CLI/)

  // Choose agy as well; still executor-only.
  cliSelect.props.onChange('agy')
  assert.deepEqual({ ...emitted.at(-1) }, { executor: 'agy' })
  tree = harness.renderWith(RouteFields, props())
  assert.equal(select('verifierRoute.executor').props.value, 'agy')

  // Switch back to DSH: the last DSH three-level draft is restored and editable again.
  select('verifierRoute.executor').props.onChange('')
  assert.deepEqual({ ...emitted.at(-1) }, { provider: 'gateway', model: 'fast', reasoningEffort: 'max' })
  assert.equal('executor' in emitted.at(-1), false)
  tree = harness.renderWith(RouteFields, props())
  assert.equal(select('verifierRoute.provider').props.value, 'gateway')
  assert.equal(select('verifierRoute.model').props.value, 'fast')
  assert.equal(select('verifierRoute.reasoningEffort').props.value, 'max')
  assert.equal(select('verifierRoute.executor').props.value, '')
  harness.unmount()

  // narrator (allowCli=false): no CLI options rendered, so only DSH can be chosen.
  const narrator = createHarness(async () => { throw new Error('unused') }, 'zh')
  let narratorValue = { provider: '', model: '', reasoningEffort: '' }
  const narratorProps = () => ({
    value: narratorValue, onChange: next => { narratorValue = next },
    providers: [{ id: 'gateway', name: 'Gateway' }], catalog: { models: {}, info: {} },
    loadModels() {}, loadModelInfo() {}, pathPrefix: 'narratorRoute.', allowCli: false, executors: options.executors,
  })
  let narratorTree = narrator.renderWith(narrator.components.RouteFields, narratorProps(), true)
  const narratorExecutor = narrator.findAll(narratorTree, node => node.type?.name === 'RouteSelect' && node.props.path === 'narratorRoute.executor')[0]
  assert.equal(narratorExecutor, undefined, 'narrator shows no CLI executor selector')
  assert.equal(narrator.findAll(narratorTree, node => node.type?.name === 'RouteSelect' && Array.isArray(node.props.children) &&
    node.props.children.some(child => child?.type === 'option' && ['codex', 'agy', 'grok', 'opencode'].includes(child.props.value))).length, 0)
  // A stale/illegal CLI narrator route stays visible as unavailable and can be switched back to DSH.
  narratorValue = { executor: 'codex' }
  narratorTree = narrator.renderWith(narrator.components.RouteFields, narratorProps())
  const staleExecutor = narrator.findAll(narratorTree, node => node.type?.name === 'RouteSelect' && node.props.path === 'narratorRoute.executor')[0]
  assert.ok(staleExecutor, 'an illegal stored CLI executor remains visible so it can be corrected')
  assert.equal(staleExecutor.props.value, 'codex')
  staleExecutor.props.onChange('')
  assert.deepEqual({ ...narratorValue }, { provider: '', model: '', reasoningEffort: '' })
  narrator.unmount()

  // Old Host options without executors: RouteFields falls back to built-in executor options.
  const fallback = createHarness(async () => { throw new Error('unused') }, 'en')
  const fallbackTree = fallback.renderWith(fallback.components.RouteFields, {
    value: { provider: '', model: '', reasoningEffort: '' }, onChange() {}, providers: [], catalog: { models: {}, info: {} },
    loadModels() {}, loadModelInfo() {}, executors: undefined,
  }, true)
  const fallbackSelect = fallback.findAll(fallbackTree, node => node.type?.name === 'RouteSelect' && node.props.path === 'executor')[0]
  assert.deepEqual(optionLabels(fallbackSelect), ['Standard model (DSH)', 'Codex CLI', 'agy CLI (mock)', 'Grok CLI', 'OpenCode CLI'])
  fallback.unmount()
})

test('settings page saves CLI role routes as {executor}, keeps DSH narrator, and blocks narrator CLI', async () => {
  const stored = legacyConfig()
  const payloads = []
  const remote = async (key, args) => {
    if (key === 'config') return { config: structuredClone(stored) }
    if (key === 'options') return configurationOptions() // old host: no executors list -> built-in fallback
    if (key === 'saveConfig') { payloads.push(structuredClone(args.config)); return { config: structuredClone(args.config) } }
    throw new Error(`unused ${key}`)
  }
  const ui = createHarness(remote, 'zh')
  ui.renderSettings(); await ui.flush(ui.components.SettingsPage, {})

  const narrator = ui.routeFields('narratorRoute'), verifier = ui.routeFields('verifierRoute'), auditor = ui.routeFields('auditorRoute')
  assert.ok(narrator && verifier && auditor)
  assert.equal(narrator.props.allowCli, false)
  assert.equal(verifier.props.allowCli, true)
  assert.equal(auditor.props.allowCli, true)
  assert.deepEqual(Array.from(verifier.props.executors, item => item.id), ['codex', 'agy', 'grok', 'opencode'], 'old options fall back to known CLI executors')
  assert.deepEqual(Array.from(verifier.props.executors, item => item.label), ['Codex CLI', 'agy CLI（Mock）', 'Grok CLI', 'OpenCode CLI'])

  verifier.props.onChange({ executor: 'codex' }); ui.renderWith(ui.components.SettingsPage, {})
  auditor.props.onChange({ executor: 'agy' }); ui.renderWith(ui.components.SettingsPage, {})
  const save = ui.button('保存配置')
  assert.ok(save, 'changing role routes to CLI makes the form dirty')
  await save.props.onClick(); await ui.flush(ui.components.SettingsPage, {})
  assert.equal(payloads.length, 1)
  assert.deepEqual({ ...payloads[0].verifierRoute }, { executor: 'codex' })
  assert.deepEqual(Object.keys(payloads[0].verifierRoute), ['executor'])
  assert.deepEqual({ ...payloads[0].auditorRoute }, { executor: 'agy' })
  assert.deepEqual(Object.keys(payloads[0].auditorRoute), ['executor'])
  assert.deepEqual({ ...payloads[0].narratorRoute }, { provider: 'gateway', model: 'fast', reasoningEffort: '' })
  assert.equal('executor' in payloads[0].narratorRoute, false)
  // Saved CLI route comes back as the draft value and the form is clean.
  assert.equal(ui.routeFields('verifierRoute').props.value.executor, 'codex')
  assert.equal(ui.button('保存配置'), undefined, 'successful save clears the dirty bar')

  // Even if an illegal CLI narrator route reaches the draft, client validation blocks saving it.
  ui.routeFields('narratorRoute').props.onChange({ executor: 'codex' })
  ui.renderWith(ui.components.SettingsPage, {})
  const invalidSave = ui.button('保存配置')
  assert.ok(invalidSave)
  await invalidSave.props.onClick(); await ui.flush(ui.components.SettingsPage, {})
  assert.equal(payloads.length, 1, 'narrator CLI must not be sent to the Host')
  const summary = ui.findAll(ui.tree, node => node.props?.className === 'agy-error-summary')[0]
  assert.ok(summary, 'validation errors are shown in the summary')
  const summaryText = ui.text(summary)
  assert.ok(summaryText.includes('解读助理'), 'error summary names the narrator route')
  assert.ok(summaryText.includes('不支持 CLI'), 'error summary explains narrator cannot use CLI')
  ui.unmount()
})

test('rule editor applies a CLI team route to workers and saves executor-only worker routes', async () => {
  const stored = legacyConfig()
  const payloads = []
  const remote = async (key, args) => {
    if (key === 'config') return { config: structuredClone(stored) }
    if (key === 'options') return configurationOptions()
    if (key === 'saveConfig') { payloads.push(structuredClone(args.config)); return { config: structuredClone(args.config) } }
    throw new Error(`unused ${key}`)
  }
  const ui = createHarness(remote, 'zh')
  ui.renderSettings(); await ui.flush(ui.components.SettingsPage, {})
  const ruleElement = ui.component('RuleEditor')
  assert.ok(ruleElement, 'settings page renders the configured rule')
  const ruleProps = ruleElement.props
  assert.deepEqual(Array.from(ruleProps.options.executors, item => item.id), ['codex', 'agy', 'grok', 'opencode'], 'rule editor receives fallback executors')

  const editor = createHarness(remote, 'zh')
  let tree = editor.renderWith(editor.components.RuleEditor, ruleProps, true)
  const teamFields = () => editor.findAll(editor.tree, node => node.type?.name === 'RouteFields' && !node.props?.pathPrefix)[0]
  assert.deepEqual({ ...teamFields().props.value }, { provider: 'gateway', model: 'fast', reasoningEffort: 'max' })
  assert.deepEqual(Array.from(teamFields().props.executors, item => item.id), ['codex', 'agy', 'grok', 'opencode'])

  teamFields().props.onChange({ executor: 'codex' })
  tree = editor.renderWith(editor.components.RuleEditor, ruleProps)
  assert.deepEqual({ ...teamFields().props.value }, { executor: 'codex' }, 'team route draft accepts CLI')
  const apply = editor.findAll(tree, node => node.type?.name === 'Button' && editor.text(node) === '应用到全部成员')[0]
  assert.ok(apply, 'apply-to-all button exists')
  assert.equal(apply.props.disabled, false, 'mixed DSH/CLI workers can be unified to CLI')
  apply.props.onClick()

  // The click updated the settings draft through the real RuleEditor -> SettingsPage callback.
  ui.renderWith(ui.components.SettingsPage, {})
  const updatedWorker = ui.component('RuleEditor').props.rule.workers[0]
  assert.equal(updatedWorker.executor, 'codex')
  assert.equal(updatedWorker.provider, '')
  assert.equal(updatedWorker.model, '')
  assert.equal(updatedWorker.reasoningEffort, '')
  const updatedRuleElement = ui.component('RuleEditor')
  editor.renderWith(editor.components.RuleEditor, updatedRuleElement.props, true)
  const summaryNode = editor.findAll(editor.tree, node => node.props?.className === 'agy-rule-route')[0]
  assert.equal(editor.text(summaryNode), 'CLI: codex', 'rule summary shows CLI instead of provider/model')

  await ui.button('保存配置').props.onClick(); await ui.flush(ui.components.SettingsPage, {})
  assert.equal(payloads.length, 1)
  const savedWorker = payloads[0].rules[0].workers[0]
  assert.deepEqual({ ...savedWorker }, { name: 'frontend', brief: 'Build the UI', role: 'frontend', executor: 'codex', displayName: '前端工程师' })
  for (const key of ['provider', 'model', 'reasoningEffort']) assert.equal(key in savedWorker, false, `saved CLI worker must not carry ${key}`)
  // The DSH worker helper still saves the unchanged three fields.
  const dshSaved = pure.cleanConfig(legacyConfig()).rules[0].workers[0]
  assert.deepEqual({ ...dshSaved }, { name: 'frontend', brief: 'Build the UI', provider: 'gateway', model: 'fast', role: 'frontend', reasoningEffort: 'max', displayName: '前端工程师' })
  editor.unmount(); ui.unmount()
})

test('WorkerCard renders CLI routes as CLI: <executor> and switching routes clears the other mode', () => {
  const harness = createHarness(async () => { throw new Error('unused') }, 'zh')
  const options = pure.prepareOptions(configurationOptions(), 'zh')
  const role = options.roles.find(item => item.id === 'frontend')
  const baseProps = worker => ({
    worker, pathPrefix: 'rules.0.workers.0.', roles: options.roles, allNames: [worker.name],
    providers: [{ id: 'gateway', name: 'Gateway' }], catalog: { models: {}, info: {} }, loadModels() {}, loadModelInfo() {},
    errorFor: () => null, executors: options.executors, onChange() {}, onDelete() {},
  })
  const cliWorker = { name: 'frontend', displayName: '前端工程师', brief: 'Build', role: role.id, executor: 'agy', provider: '', model: '', reasoningEffort: '' }
  let tree = harness.renderWith(harness.components.WorkerCard, baseProps(cliWorker), true)
  const modelLine = harness.findAll(tree, node => node.props?.className === 'agy-worker-model')[0]
  assert.equal(harness.text(modelLine), 'CLI: agy')
  const workerFields = harness.findAll(tree, node => node.type?.name === 'RouteFields')[0]
  assert.equal(workerFields.props.value.executor, 'agy')
  assert.deepEqual(Array.from(workerFields.props.executors, item => item.id), ['codex', 'agy', 'grok', 'opencode'])

  // A DSH worker switched to CLI drops its old DSH fields in the emitted worker.
  let nextWorker = null
  const dshWorker = { name: 'frontend', displayName: '前端工程师', brief: 'Build', role: role.id, provider: 'gateway', model: 'fast', reasoningEffort: 'max' }
  tree = harness.renderWith(harness.components.WorkerCard, { ...baseProps(dshWorker), onChange: worker => { nextWorker = worker } }, true)
  const dshFields = harness.findAll(tree, node => node.type?.name === 'RouteFields')[0]
  dshFields.props.onChange({ executor: 'codex' })
  assert.ok(nextWorker)
  assert.equal(nextWorker.executor, 'codex')
  assert.equal(nextWorker.provider, '')
  assert.equal(nextWorker.model, '')
  assert.equal(nextWorker.reasoningEffort, '')
  harness.unmount()
})

test('MemberCard displays CLI routes as CLI: <executor> instead of provider/model', () => {
  const harness = createHarness(async () => { throw new Error('unused') }, 'zh')
  const render = (route, reset) => {
    const member = { id: 'm-verifier', name: 'verifier', role: 'verifier', state: 'waiting', brief: 'Verify the build', route, report: 0, verdict: null, started: true }
    const board = { id: 'board-1', phase: 'active', members: [member], posts: [] }
    const tree = harness.renderWith(harness.components.MemberCard, {
      member, board, names: {}, onRecover() {}, onTell() {}, onRevise() {}, onRemove() {}, onOpenPost() {}, onOpenSession() {}, onFilter() {},
      onCopySummary() {}, onExportSummary() {},
    }, reset)
    return harness.findAll(tree, node => node.props?.className === 'agy-member-model')[0]
  }
  let node = render({ executor: 'codex' }, true)
  assert.equal(node.props.title, 'CLI: codex')
  assert.ok(harness.text(node).includes('CLI: codex'), 'visible model line shows CLI: codex')
  assert.ok(!harness.text(node).includes('undefined'), 'CLI route never falls back to undefined provider/model')
  node = render({ executor: 'agy', provider: '', model: '', reasoningEffort: '' })
  assert.equal(node.props.title, 'CLI: agy')
  assert.ok(harness.text(node).includes('CLI: agy'))
  node = render({ provider: 'gateway', model: 'fast', reasoningEffort: 'max' })
  assert.equal(node.props.title, 'gateway / fast · max', 'DSH display stays unchanged')
  assert.ok(harness.text(node).includes('fast'))
  harness.unmount()
})

test('CLI settings require confirmation for full access and Windows Grok, preserve timeout, and save resets', async () => {
  let accepted = false, saved
  const config = { ...legacyConfig(), cliTimeoutMs: 123000 }
  const ui = createHarness(async (key, args) => {
    if (key === 'options') return { ...configurationOptions(), executors: [{ id: 'grok', windows: true, mock: false }] }
    if (key === 'config') return { config }
    if (key === 'saveConfig') { saved = structuredClone(args.config); return { config: saved } }
  }, 'zh', () => accepted)
  ui.renderSettings()
  const refresh = () => ui.flush(ui.components.SettingsPage, {})
  await refresh()
  const control = key => ui.findAll(ui.tree, node => node.props?.path === key)[0]
  const enable = () => {
    control('cliPermission').props.onChange('danger-full-access')
    control('allowUnsandboxedGrok').props.children[0].props.onChange({ target: { checked: true } })
  }
  enable()
  await refresh()
  assert.equal(control('cliPermission').props.value, 'workspace-write')
  assert.equal(control('allowUnsandboxedGrok').props.children[0].props.checked, false)
  accepted = true
  enable()
  await refresh()
  await ui.button('保存配置').props.onClick()
  await refresh()
  assert.equal(saved.cliPermission, 'danger-full-access')
  assert.equal(saved.allowUnsandboxedGrok, true)
  assert.equal(saved.cliTimeoutMs, 123000)
  control('cliPermission').props.onChange('workspace-write')
  control('allowUnsandboxedGrok').props.children[0].props.onChange({ target: { checked: false } })
  await refresh()
  await ui.button('保存配置').props.onClick()
  assert.equal(saved.cliPermission, 'workspace-write')
  assert.equal(saved.allowUnsandboxedGrok, false)
  assert.ok(pure.validateConfig({ ...config, cliTimeoutMs: 0 }).some(issue => issue.path === 'cliTimeoutMs'))
  ui.unmount()
})

test('team summaries distinguish CLI models and efforts and clearing does not leave hidden overrides', () => {
  const a = { executor: 'codex', cliModel: 'sol', cliReasoningEffort: 'high' }
  const b = { ...a, cliModel: 'luna' }
  const c = { ...a, cliReasoningEffort: 'low' }
  assert.equal(pure.commonWorkerRoute([a, b]).mixed, true)
  assert.equal(pure.commonWorkerRoute([a, c]).mixed, true)
  assert.deepEqual({ ...pure.commonWorkerRoute([a, a]).route }, a)
  assert.equal(pure.formatRouteLabel(a), 'CLI: codex · sol · high')
  for (const next of [{ executor: 'grok' }, { executor: 'codex' }, { provider: 'provider', model: 'model' }]) {
    const worker = pure.mergeWorkerRoute(a, next)
    assert.equal('cliModel' in worker, false)
    assert.equal('cliReasoningEffort' in worker, false)
  }
})

test('saved CLI choices survive catalog failures and can be cleared or retried', () => {
  const ui = createHarness()
  const value = { executor: 'codex', cliModel: 'last-model', cliReasoningEffort: 'high' }
  const calls = [], changes = []
  const catalog = { models: { [pure.cliCatalogKey('codex')]: { status: 'error' } }, info: {} }
  const tree = ui.renderWith(ui.components.RouteFields, {
    value, catalog, onChange: next => changes.push(next), providers: [], loadModels: (...args) => calls.push(args), loadModelInfo() {},
  }, true)
  const select = ui.findAll(tree, item => item.props?.path === 'cliModel')[0]
  assert.equal(select.props.value, 'last-model')
  assert.equal(select.props.disabled, false)
  select.props.onChange('')
  assert.deepEqual({ ...changes[0] }, { executor: 'codex', cliReasoningEffort: 'high' })
  const retry = ui.findAll(tree, item => item.type?.name === 'Button')[0]
  retry.props.onClick()
  assert.equal(calls.at(-1)[0].executor, 'codex')
  assert.equal(calls.at(-1)[1], true)
})

test('OpenCode uses a variant-capable model input, validates provider/model#variant and hides effort', () => {
  const harness = createHarness(async () => { throw new Error('unused') }, 'zh')
  const options = pure.prepareOptions(configurationOptions(), 'zh')
  assert.ok(options.executors.some(item => item.id === 'opencode'))
  let value = { executor: 'opencode', cliModel: 'provider/model#high' }
  const emitted = []
  const catalog = {
    models: { [pure.cliCatalogKey('opencode')]: { status: 'ready', data: [{ id: 'provider/model', efforts: [] }], efforts: [] } },
    info: {},
  }
  const props = () => ({
    value, onChange: next => { emitted.push(next); value = next }, providers: [], catalog,
    loadModels() {}, loadModelInfo() {}, pathPrefix: 'verifierRoute.', executors: options.executors,
  })
  harness.renderWith(harness.components.RouteFields, props(), true)
  const input = harness.findAll(harness.tree, node => node.props?.['data-field-path'] === 'verifierRoute.cliModel')[0]
  assert.ok(input, 'opencode model input is rendered')
  assert.equal(input.props.value, 'provider/model#high')
  assert.match(input.props.list, /list$/)
  const datalist = harness.findAll(harness.tree, node => node.type === 'datalist')[0]
  assert.deepEqual(Array.from(datalist.props.children, child => child.props.value), ['provider/model'])
  assert.equal(harness.findAll(harness.tree, node => node.type?.name === 'RouteSelect'
    && node.props.path === 'verifierRoute.cliReasoningEffort').length, 0, 'opencode has no effort selector')
  const executorSelect = harness.findAll(harness.tree, node => node.type?.name === 'RouteSelect' && node.props.path === 'verifierRoute.executor')[0]
  assert.match(executorSelect.props.hint, /OpenCode CLI/)
  assert.match(executorSelect.props.hint, /没有 OS 沙箱/)
  assert.match(executorSelect.props.hint, /宿主机/)
  input.props.onChange({ target: { value: 'provider/other#max' } })
  assert.deepEqual({ ...emitted.at(-1) }, { executor: 'opencode', cliModel: 'provider/other#max' })
  assert.equal(emitted.at(-1).cliReasoningEffort, undefined)
  harness.unmount()

  const bad = { ...cliConfig(), verifierRoute: { executor: 'opencode', cliModel: 'not-a-provider-model' } }
  assert.ok(pure.validateConfig(bad).some(issue => issue.path === 'verifierRoute.cliModel' && issue.code === 'opencodeModel'))
  const good = { ...cliConfig(), verifierRoute: { executor: 'opencode', cliModel: 'provider/model#high' } }
  assert.equal(pure.validateConfig(good).some(issue => issue.code === 'opencodeModel'), false)
  const badWorker = {
    ...cliConfig(),
    rules: [{ ...cliConfig().rules[0], workers: [{ name: 'frontend', brief: 'Build', executor: 'opencode', cliModel: 'bad' }] }],
  }
  assert.ok(pure.validateConfig(badWorker).some(issue => issue.path === 'rules.0.workers.0.cliModel' && issue.code === 'opencodeModel'))
})

test('OpenCode opt-in requires explicit confirmation and round-trips allowUnsandboxedOpencode', async () => {
  let accepted = false, saved
  const config = { ...legacyConfig(), cliPermission: 'read-only' }
  const ui = createHarness(async (key, args) => {
    if (key === 'options') return { ...configurationOptions(), executors: [
      { id: 'codex', available: true, mock: false },
      { id: 'grok', windows: false, available: true, mock: false },
      { id: 'opencode', available: true, mock: false },
    ] }
    if (key === 'config') return { config }
    if (key === 'saveConfig') { saved = structuredClone(args.config); return { config: saved } }
  }, 'zh', () => accepted)
  ui.renderSettings()
  const refresh = () => ui.flush(ui.components.SettingsPage, {})
  await refresh()
  const control = key => ui.findAll(ui.tree, node => node.props?.path === key)[0]
  const checkbox = () => control('allowUnsandboxedOpencode').props.children[0]
  assert.ok(control('allowUnsandboxedOpencode'), 'opencode opt-in is rendered')
  assert.equal(checkbox().props.checked, false)
  checkbox().props.onChange({ target: { checked: true } })
  await refresh()
  assert.equal(checkbox().props.checked, false, 'refused without confirmation')
  accepted = true
  checkbox().props.onChange({ target: { checked: true } })
  await refresh()
  assert.equal(checkbox().props.checked, true)
  assert.match(control('allowUnsandboxedOpencode').props.label, /OpenCode/)
  assert.match(control('allowUnsandboxedOpencode').props.hint, /宿主机|沙箱/)
  await ui.button('保存配置').props.onClick()
  await refresh()
  assert.equal(saved.allowUnsandboxedOpencode, true)
  assert.equal(saved.cliPermission, 'read-only')
  checkbox().props.onChange({ target: { checked: false } })
  await refresh()
  await ui.button('保存配置').props.onClick()
  assert.equal(saved.allowUnsandboxedOpencode, false)
  ui.unmount()
})
