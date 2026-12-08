export const namePattern = /^[a-z][a-z0-9-]{0,31}$/

const reserved = new Set(['coordinator', 'monitor', 'lead', 'user', 'system', 'all', 'workers', 'verifiers'])

/** Validate a member or group handle, including names reserved by the board protocol. */
export function validAlias(value) {
  if (!namePattern.test(value) || reserved.has(value) || /^verifier(?:-|$)/.test(value)) {
    throw new Error(`Invalid or reserved swarm name: ${value}`)
  }
  return value
}
