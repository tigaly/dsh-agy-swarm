import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import TYPERT, { ENDPOINTS, argsCodec, buildInvocation, resultCodec } from '../lib/typert.host.js'
import { Config } from '../index.js'

test('typert descriptors expose exactly the fixed Remote endpoint contract', () => {
  assert.equal(Array.isArray(TYPERT.invocations), true)
  assert.deepEqual(ENDPOINTS, ['config', 'saveConfig', 'options', 'models', 'modelInfo', 'start', 'post', 'tell', 'revise', 'removeMember', 'stop'])
  assert.deepEqual(TYPERT.invocations.map(item => item.method), ENDPOINTS)
  assert.equal(TYPERT.package, 'dsh-agy-swarm')
  assert.equal(TYPERT.face, 'host')
  for (const item of TYPERT.invocations) {
    const endpoint = item.method
    assert.equal(item.id, `dsh-agy-swarm#dsh-agy-swarm/${endpoint}`)
    assert.equal(item.service, 'dsh-agy-swarm')
    assert.equal(item.namespace, 'dsh-agy-swarm')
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
  assert.throws(() => buildInvocation('dsh-agy-swarm', 'unknown'), /Unknown dsh-agy-swarm endpoint/)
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
  assert.deepEqual(new Config({}), { quietMs: 30_000, autoAssign: true, rules: [] })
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
