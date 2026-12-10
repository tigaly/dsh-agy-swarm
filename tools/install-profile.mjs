#!/usr/bin/env node
// Rewrite one DSH profile so it points at the freshly extracted plugin.
//
//   node tools/install-profile.mjs <targetDir> <manifestPath> <patchPath> <spec> <pkgId> <legacyIds>
//
// - the extracted tree must declare pkgId in its own package.json (guards against a stale tgz)
// - dependencies[legacy...] are removed, dependencies[pkgId] = spec
// - dsh.profile.bundles is rewritten in place, never grown into a second entry
// - an existing `- id: agy-swarm` / `name: ...` override in the profile patch follows the new name
// Every change is validated before the first write; callers keep a backup for rollback.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const [targetDir, manifestPath, patchPath, spec, pkgId, legacyCsv] = process.argv.slice(2)
if (!targetDir || !manifestPath || !patchPath || !spec || !pkgId) {
  console.error('usage: install-profile.mjs <targetDir> <manifestPath> <patchPath> <spec> <pkgId> <legacyIds>')
  process.exit(2)
}
const legacy = (legacyCsv || '').split(',').map(item => item.trim()).filter(Boolean)

const required = ['lib/client.js', 'lib/avatar.js', 'lib/typert.host.js', 'index.js', 'src/service.js', 'src/runtime.js']
for (const rel of required) {
  if (!existsSync(targetDir + '/' + rel)) throw new Error('缺文件: ' + rel)
}

const pkg = JSON.parse(readFileSync(targetDir + '/package.json', 'utf8'))
if (pkg.name !== pkgId) throw new Error('解包出来的包名是 ' + pkg.name + '，不是 ' + pkgId)

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
manifest.dependencies = manifest.dependencies || {}
const removed = []
for (const oldId of legacy) {
  if (oldId === pkgId) continue
  if (Object.prototype.hasOwnProperty.call(manifest.dependencies, oldId)) {
    delete manifest.dependencies[oldId]
    removed.push(oldId)
  }
}
manifest.dependencies[pkgId] = spec

const bundles = manifest.dsh?.profile?.bundles
let bundleState = 'not-listed'
if (Array.isArray(bundles)) {
  const next = []
  let replaced = 0
  let deduped = 0
  let hasNew = false
  for (const name of bundles) {
    const mapped = name !== pkgId && legacy.includes(name) ? pkgId : name
    if (mapped === pkgId) {
      if (name !== pkgId) replaced += 1
      // The profile may already list both names (or the legacy name twice) after a
      // half-done migration; keep one entry at the first position instead of growing.
      if (hasNew) { deduped += 1; continue }
      hasNew = true
    }
    next.push(mapped)
  }
  if (!hasNew) {
    next.push(pkgId)
    bundleState = 'added'
  } else if (replaced > 0) {
    bundleState = 'replaced:' + replaced
  } else {
    bundleState = 'unchanged'
  }
  if (deduped > 0) bundleState += ',deduped:' + deduped
  manifest.dsh.profile.bundles = next
}

// Profile overrides carry `id` plus the module specifier; a stale name makes the whole
// override skip silently, so the row would come up with default config.
// Only row-level keys (two-space indent) count: a `config:` block may appear before
// `name:` and contains nested `name:` fields (rules, members) that must stay untouched.
const yamlScalar = value => (/^[A-Za-z0-9._-]+$/.test(value) ? value : "'" + value.replace(/'/g, "''") + "'")
let overridden = 0
let patchText = ''
if (existsSync(patchPath)) {
  const lines = readFileSync(patchPath, 'utf8').split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    if (!/^-\s*id:\s*agy-swarm\s*$/.test(lines[index])) continue
    for (let next = index + 1; next < lines.length; next += 1) {
      if (/^-\s/.test(lines[next])) break
      const match = lines[next].match(/^( {2})name:\s*(.*)$/)
      if (!match) continue
      const replacement = match[1] + 'name: ' + yamlScalar(pkgId)
      if (lines[next] !== replacement) {
        lines[next] = replacement
        overridden += 1
      }
      break
    }
  }
  patchText = lines.join('\n')
}

writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
if (patchText) writeFileSync(patchPath, patchText)

console.log('   已安装 ' + pkg.name + '@' + pkg.version + ' -> ' + spec)
if (removed.length) console.log('   已移除旧依赖键: ' + removed.join(', '))
console.log('   bundle 列表: ' + bundleState + '；override name 更新 ' + overridden + ' 处')
