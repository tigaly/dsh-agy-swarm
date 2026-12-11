import { isAlias, isMap, isScalar, isSeq, parseDocument } from 'yaml'

export function readYamlDocument(source) {
  // Parse inert data only. In particular, a loader tag in an unrelated row is never executed.
  const document = parseDocument(source)
  if (document.errors.length) throw new Error('Invalid profile YAML: ' + document.errors[0].message)
  return document
}

function scalarValue(document, node) {
  const scalar = isAlias(node) ? node.resolve(document) : node
  return isScalar(scalar) ? scalar.value : undefined
}

/** Edit just the scalar token so unrelated tags, comments, anchors and line endings survive. */
export function migrateOverride(source, packageName, legacyNames) {
  const document = readYamlDocument(source)
  if (document.contents === null) return source
  if (!isSeq(document.contents)) throw new Error('Expected a sequence of DSH profile patches.')
  const rows = document.contents.items.filter(row => {
    const entry = isAlias(row) ? row.resolve(document) : row
    if (!isMap(entry)) return false
    return scalarValue(document, entry.get('id', true)) === 'agy-swarm'
  })
  if (rows.length > 1) throw new Error('Multiple agy-swarm overrides. Resolve the duplicate before migration.')
  if (!rows.length) return source
  const row = rows[0]
  if (!isMap(row)) throw new Error('The agy-swarm override is an alias. Expand this entry before migration.')
  const name = row.get('name', true)
  if (name === undefined) return source // An id-only override follows the bundle automatically.
  const current = scalarValue(document, name)
  if (current === packageName) return source
  if (!legacyNames.includes(current) || name.anchor || !name.range) {
    throw new Error('Cannot migrate the agy-swarm override name unambiguously: ' + String(current))
  }
  const [start, end] = name.range
  let replacement = "'" + packageName.replace(/'/g, "''") + "'"
  if (name.type === 'BLOCK_LITERAL' || name.type === 'BLOCK_FOLDED') {
    // The block range includes its line ending and may have a comment on the header.
    const block = source.slice(start, end)
    const body = block.indexOf('\n') + 1
    const offset = block.indexOf(current, body)
    if (!body || offset < body) throw new Error('Expand the block-style override name before migration.')
    replacement = block.slice(0, offset) + packageName + block.slice(offset + current.length)
  }
  const candidate = source.slice(0, start) + replacement + source.slice(end)
  const result = readYamlDocument(candidate).contents.items[document.contents.items.indexOf(row)]
  if (!isMap(result) || result.get('name') !== packageName) throw new Error('Failed to validate the migrated override.')
  return candidate
}
