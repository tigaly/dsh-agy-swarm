#!/usr/bin/env node
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { migrateOverride } from './profile-yaml.mjs'

const [source, manifestPath, patchPath, spec, pkgId, legacyCsv = ''] = process.argv.slice(2)
if (!source || !manifestPath || !patchPath || !spec?.startsWith('file:') || !spec.slice(5).trim() || !pkgId) {
  throw new Error('Usage: install-profile.mjs <package tree> <manifest> <patch> <file:tarball> <package name> <legacy names>')
}
const legacy = legacyCsv.split(',').filter(Boolean)
const required = ['lib/client.js', 'lib/avatar.js', 'lib/typert.host.js', 'index.js', 'src/service.js', 'src/runtime.js']
for (const path of required) {
  if (!existsSync(source + '/' + path)) throw new Error('Package is missing ' + path)
}
const pkg = JSON.parse(readFileSync(source + '/package.json', 'utf8'))
if (pkg.name !== pkgId) throw new Error('Unexpected package identity: ' + pkg.name)

const original = readFileSync(manifestPath, 'utf8')
function requireObject(value, field) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Invalid ${field}: expected an object.`)
  }
  return value
}

// Arrays accept named properties in JS but JSON.stringify silently drops them.
// Validate all containers before modifying either profile file.
const manifest = requireObject(JSON.parse(original), 'profile manifest')
const dependencies = requireObject(manifest.dependencies ??= {}, 'dependencies')
const dsh = requireObject(manifest.dsh ??= {}, 'dsh')
const profile = requireObject(dsh.profile ??= {}, 'dsh.profile')
for (const name of legacy) delete dependencies[name]
dependencies[pkgId] = spec
const bundles = profile.bundles ?? []
if (!Array.isArray(bundles)) throw new Error('Invalid dsh.profile.bundles: expected a list.')
const nextBundles = []
for (const name of bundles) {
  const mapped = legacy.includes(name) ? pkgId : name
  if (mapped !== pkgId || !nextBundles.includes(pkgId)) nextBundles.push(mapped)
}
if (!nextBundles.includes(pkgId)) nextBundles.push(pkgId)
profile.bundles = nextBundles

const patch = existsSync(patchPath) ? readFileSync(patchPath, 'utf8') : ''
const nextPatch = migrateOverride(patch, pkgId, legacy)
const nextManifest = JSON.stringify(manifest, null, 2) + '\n'

function replaceFile(path, value) {
  const temporary = path + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(temporary, value, { flag: 'wx', mode: statSync(path).mode })
    renameSync(temporary, path)
  } finally {
    rmSync(temporary, { force: true })
  }
}

// Validate the complete migration first. If the second write fails, undo the first.
if (patch !== nextPatch) replaceFile(patchPath, nextPatch)
try {
  if (original !== nextManifest) replaceFile(manifestPath, nextManifest)
} catch (error) {
  if (patch !== nextPatch) replaceFile(patchPath, patch)
  throw error
}
console.log('Prepared ' + pkg.name + '@' + pkg.version + '; override ' + (patch === nextPatch ? 'unchanged' : 'migrated'))
