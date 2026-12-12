import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import TYPERT, { ENDPOINTS, SERVICE, argsCodec, buildInvocation, resultCodec } from '../lib/typert.host.js'
import { Config, name as pluginName } from '../index.js'
import { syncWire } from '../tools/sync-wire.mjs'
import { createSwarmService } from '../src/service.js'
import { SwarmRemote } from '../src/remote.js'
import { MODE_EVENT, MODE_KEY, modeProjection } from '../src/mode.js'

// Mirrors @deepseek-ai/dsh-typert-protocol: namespaces, service keys and Remote
// accessors all have to survive this grammar (no '@', no '/').
const RPC_SEGMENT = /^[A-Za-z0-9_$.-]+$/

test('typert descriptors expose exactly the fixed Remote endpoint contract', () => {
  assert.equal(Array.isArray(TYPERT.invocations), true)
  assert.deepEqual(ENDPOINTS, ['config', 'saveConfig', 'options', 'models', 'modelInfo', 'start', 'post', 'tell', 'revise', 'removeMember', 'stop', 'setMode', 'recoverMember'])
  assert.deepEqual(TYPERT.invocations.map(item => item.method), ENDPOINTS)
  assert.equal(TYPERT.package, '@tigaly/dsh-whale-pod')
  assert.equal(TYPERT.face, 'host')
  for (const item of TYPERT.invocations) {
    const endpoint = item.method
    assert.equal(item.id, `@tigaly/dsh-whale-pod#dsh-whale-pod/${endpoint}`)
    assert.equal(item.service, 'dsh-whale-pod')
    assert.equal(item.namespace, 'dsh-whale-pod')
    assert.equal(item.method, endpoint)
    assert.deepEqual(item.invocation, { kind: 'direct' })
    assert.equal(item.parameters[0].name, 'args')
    assert.equal(item.parameters[0].source, 'json')
    assert.equal(item.parameters[0].codec.mode, 'strict')
    assert.match(item.parameters[0].codec.typeSymbol, /EndpointArgs$/)
    assert.equal(item.result.mode, 'strict')
    assert.match(item.result.typeSymbol, /JsonResult$/)
    assert.equal(typeof item.result.encode, 'function')
  }
  assert.throws(() => buildInvocation('@tigaly/dsh-whale-pod', 'unknown'), /Unknown @tigaly\/dsh-whale-pod endpoint/)
})

test('typert codecs require plain args and preserve acyclic JSON results', () => {
  const args = argsCodec().create()
  assert.deepEqual(args.parse({ sessionId: 'root' }), { sessionId: 'root' })
  assert.throws(() => args.parse([]), /plain object/)
  assert.throws(() => args.parse(null), /plain object/)
  const result = resultCodec().create()
  const shared = { value: 1 }
  const input = { board: { posts: [shared, shared] }, omitted: undefined }
  assert.equal(resultCodec().encode(input), input)
  assert.equal(result.parse(input), input)
  const cycle = {}; cycle.self = cycle
  assert.throws(() => resultCodec().encode(cycle), /cyclic RPC result/)
})

test('package exposes typert and installs the Remote client API without changing files ownership', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(manifest.exports['./typert'], './lib/typert.host.js')
  assert.ok(manifest.files.includes('lib/typert.host.js'))
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-conversation'))
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-api-remotes'))
  const patch = await readFile(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  assert.match(patch, /quietMs: 30000/)
  assert.match(patch, /autoAssign: true/)
  assert.match(patch, /rules: \[\]/)
})

test('exported Cordis Config schema supplies defaults and enforces normalized rules', () => {
  assert.deepEqual(new Config({}), { quietMs: 30_000, autoAssign: true, blockedModels: [], maxWorkersPerRound: 8, rules: [] })
  const config = new Config({ rules: [{ name: 'API', taskTypes: ['backend'], keywords: ['api'], workers: [
    { name: 'api-worker', role: 'backend', brief: 'Fix API', provider: 'test', model: 'base' },
  ] }] })
  assert.deepEqual(config.rules[0].taskTypes, ['backend'])
  assert.equal(config.rules[0].workers[0].role, 'backend')
  assert.equal(config.rules[0].enabled, true)
  assert.equal(config.rules[0].match, 'any')
  assert.match(config.rules[0].id, /^[0-9a-f-]{36}$/)
  assert.throws(() => new Config({ autoAssign: 'yes' }))
  assert.throws(() => new Config({ rules: [{ name: 'Bad', keywords: ['x'], workers: [
    { name: 'coordinator', brief: 'bad', provider: 'test', model: 'base' },
  ] }] }), /reserved swarm name/)
})

test('configured workers may inherit without writing two empty route strings', () => {
  const config = { rules: [{ name: 'Read', keywords: ['read'], workers: [{ name: 'reader', brief: 'Read files' }] }] }
  const worker = new Config(config).rules[0].workers[0]
  assert.equal(worker.provider, '')
  assert.equal(worker.model, '')
  const incomplete = structuredClone(config)
  incomplete.rules[0].workers[0].model = 'orphan'
  assert.throws(() => new Config(incomplete), /both be set/)
})

test('Cordis Config preserves model policies and rejects zero worker capacity', () => {
  const config = new Config({ blockedModels: [' gateway/moma/kimi-k3.1-pro '], maxWorkersPerRound: 12 })
  assert.deepEqual(config.blockedModels, ['gateway/moma/kimi-k3.1-pro'])
  assert.equal(config.maxWorkersPerRound, 12)
  assert.throws(() => new Config({ maxWorkersPerRound: 0 }))
  assert.throws(() => new Config({ blockedModels: Array.from({ length: 65 }, (_, index) => `test/m${index}`) }))
})

test('the shipped client mirrors the Host endpoint list and reads the mode projection key', async () => {
  const client = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
  const embedded = client.split('// __AGY_RPC_START__')[1].split('// __AGY_RPC_END__')[0]
  const methods = vm.runInNewContext(embedded + '\nENDPOINTS')
  assert.deepEqual(Array.from(methods), ENDPOINTS)
  assert.equal(MODE_KEY, 'agySwarmMode')
  assert.equal(modeProjection.key, MODE_KEY)
  assert.match(MODE_EVENT, /^plugin:[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)+$/)
  assert.ok(client.includes('useProjection(`' + MODE_KEY + '`)'), 'the menu row reads the mode projection')
  assert.ok(client.includes('conversation.input.model.options'), 'the switch shares the model menu')
  assert.ok(client.includes('`setMode`'), 'the client saves the selection through the Remote endpoint')
  assert.equal(pluginName, 'agy-swarm')
})

test('one distribution name across manifest, lockfile, client bundle, Typert and service key', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const lock = JSON.parse(await readFile(new URL('../package-lock.json', import.meta.url), 'utf8'))
  const client = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
  const contract = await import('../src/rpc-contract.js')
  const patch = await readFile(new URL('../cordis.patch.yml', import.meta.url), 'utf8')

  assert.equal(manifest.name, '@tigaly/dsh-whale-pod')
  assert.equal(lock.name, manifest.name)
  assert.equal(lock.packages[''].name, manifest.name)
  assert.equal(lock.version, manifest.version)
  assert.equal(lock.packages[''].version, manifest.version)

  const moduleId = client.match(/__ModuleLoader__\.load\(\{id:`([^`]+)`/)
  assert.ok(moduleId, 'client must declare a ModuleLoader id')
  assert.equal(moduleId[1], manifest.name)
  assert.ok(client.includes('const PACKAGE = `' + manifest.name + '`'))
  assert.equal(TYPERT.package, manifest.name)
  assert.equal(contract.PACKAGE, manifest.name)
  assert.equal(SERVICE, 'dsh-whale-pod')
  assert.match(SERVICE, RPC_SEGMENT, 'Typert only accepts [A-Za-z0-9_$.-] in a namespace')
  assert.equal(manifest.name.includes('#'), false, 'a Remote package name must not contain #')
  syncWire()
  const dispatch = Object.fromEntries(ENDPOINTS.map(method => [method, value => [method, value]]))
  const Service = createSwarmService(class { constructor(_, key) { this.key = key } }, dispatch)
  const service = new Service({})
  assert.equal(service.key, contract.SERVICE)
  assert.equal(service.typertRemote.namespace, contract.SERVICE)
  for (const method of ENDPOINTS) {
    assert.equal(typeof SwarmRemote.prototype[method], 'function')
    assert.deepEqual(service[method]('args'), [method, 'args'])
  }
  assert.ok(patch.replace(/\r\n/g, '\n').includes("id: agy-swarm\n      name: '" + manifest.name + "'"))

  // 右栏类型 id 与 Session 事件是历史契约：包名再改，它们也不能跟着变。
  assert.ok(client.includes('id: `dsh-agy-swarm`, kind: `agy-swarm`'))
  assert.match(MODE_EVENT, /^plugin:dsh-agy-swarm\//)
})
