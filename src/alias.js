const namePattern = /^[a-z][a-z0-9-]{0,31}$/

const reserved = new Set(['coordinator', 'monitor', 'lead', 'user', 'system', 'all', 'workers', 'verifiers'])

function isValidAlias(value) {
  return typeof value === 'string' && namePattern.test(value) && !reserved.has(value) && !/^verifier(?:-|$)/.test(value)
}

/** Validate a member or group handle, including names reserved by the board protocol. */
function validAlias(value) {
  if (!isValidAlias(value)) throw new Error(`Invalid or reserved swarm name: ${value}`)
  return value
}

export { isValidAlias, namePattern, validAlias }
