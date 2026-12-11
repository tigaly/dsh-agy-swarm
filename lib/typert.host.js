// npm/ModuleLoader identity (may be scoped). RPC identity must match Typert's
// segment grammar /^[A-Za-z0-9_$.-]+$/, so the scope and slash stay out of it.
const PACKAGE = '@tigaly/dsh-whale-pod'
export const SERVICE = 'dsh-whale-pod'
const ARGS_SYMBOL = PACKAGE + '/typert#EndpointArgs'
const RESULT_SYMBOL = PACKAGE + '/typert#JsonResult'
// `remove` is Cordis Service's lifecycle method; the RPC action is deliberately named removeMember.
export const ENDPOINTS = Object.freeze(['config', 'saveConfig', 'options', 'models', 'modelInfo', 'start', 'post', 'tell', 'revise', 'removeMember', 'stop', 'setMode'])

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === null || proto === Object.prototype
}

/** Match the official src-json path: reject cycles; undefined fields are dropped by JSON. */
function assertMarshalable(value, seen) {
  const marker = seen || new Set()
  if (value === null || typeof value !== 'object') return value
  if (marker.has(value)) throw new TypeError('cyclic RPC result')
  marker.add(value)
  try {
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index++) assertMarshalable(value[index], marker)
      return value
    }
    for (const key of Reflect.ownKeys(value)) assertMarshalable(value[key], marker)
    return value
  } finally { marker.delete(value) }
}

export function argsCodec() {
  return { mode: 'strict', typeSymbol: ARGS_SYMBOL, create: () => ({
    parse(value) {
      if (!isPlainObject(value)) throw new TypeError(PACKAGE + ': endpoint args must be a plain object')
      return value
    },
  }) }
}

// `encode` must be top-level; putting it in create() bypasses gateway result handling.
export function resultCodec() {
  return { mode: 'strict', typeSymbol: RESULT_SYMBOL,
    create: () => ({ parse: value => assertMarshalable(value) }),
    encode: value => assertMarshalable(value),
  }
}

export function buildInvocation(packageName, endpoint) {
  if (packageName !== PACKAGE || !ENDPOINTS.includes(endpoint)) throw new Error(`Unknown ${PACKAGE} endpoint: ${endpoint}`)
  return {
    id: packageName + '#' + SERVICE + '/' + endpoint,
    service: SERVICE,
    namespace: SERVICE,
    method: endpoint,
    invocation: { kind: 'direct' },
    parameters: [{ name: 'args', wire: 'args', source: 'json', codec: argsCodec() }],
    result: resultCodec(),
    sourceLocation: { file: 'lib/typert.host.js', line: 1, column: 1 },
  }
}

const invocations = ENDPOINTS.map(endpoint => buildInvocation(PACKAGE, endpoint))
export const TYPERT = { package: PACKAGE, face: 'host', schemas: [], invocations,
  model: { services: [], events: [], objects: [] } }
export default TYPERT
