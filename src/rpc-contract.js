// Shared wire identity. The scoped package loads the module; Typert service names are plain segments.
const PACKAGE = `@tigaly/dsh-whale-pod`
const SERVICE = `dsh-whale-pod`
const RPC_ARGS_SYMBOL = PACKAGE + '/typert#EndpointArgs'

// 'round' writes must carry the board the user saw. 'member' writes must also identify that member.
const RPC_SCOPE = Object.freeze({
  config: 'profile', saveConfig: 'profile', options: 'profile', models: 'profile', modelInfo: 'profile',
  start: 'session', post: 'round', tell: 'member', revise: 'member', removeMember: 'member',
  stop: 'round', setMode: 'session', recoverMember: 'member',
})
const ENDPOINTS = Object.freeze(Object.keys(RPC_SCOPE))
function isRoundWrite(endpoint) {
  return RPC_SCOPE[endpoint] === 'round' || RPC_SCOPE[endpoint] === 'member'
}

function invocationFor(packageName, method, argumentsCodec, result) {
  if (packageName !== PACKAGE || !Object.hasOwn(RPC_SCOPE, method)) throw new Error('Unknown ' + PACKAGE + ' endpoint: ' + method)
  return {
    id: PACKAGE + '#' + SERVICE + '/' + method, service: SERVICE, namespace: SERVICE, method,
    invocation: { kind: 'direct' },
    parameters: [{ name: 'args', wire: 'args', source: 'json', codec: argumentsCodec }], result,
  }
}

export { PACKAGE, SERVICE, RPC_ARGS_SYMBOL, RPC_SCOPE, ENDPOINTS, isRoundWrite, invocationFor }
