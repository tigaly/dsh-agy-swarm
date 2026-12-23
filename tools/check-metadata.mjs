#!/usr/bin/env node
// Plugin metadata guard: icon, locale metadata and the detail document are what Plugin Manager
// renders before the plugin is activated. None of them is exercised by the runtime tests, so a
// missing file or a forbidden SVG element would only show up as a diagnostic in the UI.
//
// Contract: dsh-doc references/host-plugin.md and references/plugin-details.md.
//
// DELIBERATE DEVIATION (2026-12-23, maintainer decision on PR #3): the DSH guide asks for a detail
// document that is exactly one image line and puts usage in meta.description. We keep a short
// usage guide beneath the image instead, because the details page renders Markdown (it falls back
// to the whole README when no meta.detail is declared) and the guide is where users actually read
// it. The rule enforced here is therefore "the first line is the feature image and the rest may be
// documentation" — not "exactly one line". test/metadata.test.mjs pins this contract so no future
// edit can loosen or tighten it silently.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, dirname, resolve, isAbsolute, relative as relativePath } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_ROOT = dirname(fileURLToPath(import.meta.url)) + '/..'
const ICON_MAX = 256 * 1024
const DETAIL_MAX = 1024 * 1024
const IMAGE_MAX = 5 * 1024 * 1024
// Icons are inline geometry only; the feature image may embed its own raster art as a data URL.
const FORBIDDEN = /<(script|style|animate|animateTransform|animateMotion|set|image|foreignObject|text|tspan)\b/i
const DETAIL_FORBIDDEN = /<(script|style|animate|animateTransform|animateMotion|set|foreignObject|text|tspan)\b/i
const DATA_IMAGE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/
const EVENT_ATTR = /\son[a-z]+\s*=/i

/** Check one package root and return every problem found (empty array means the package is fine). */
export function checkMetadata(root = DEFAULT_ROOT) {
  const problems = []
  const fail = message => problems.push(message)
  const at = path => join(root, path)

  function size(path) {
    return statSync(at(path)).size
  }

  function readJson(path) {
    try {
      return JSON.parse(readFileSync(at(path), 'utf8'))
    } catch (error) {
      fail(`${path}: ${error.message}`)
      return null
    }
  }

  const manifest = readJson('package.json')
  const packaged = new Set(manifest?.files ?? [])
  if (manifest) {
    const exported = manifest.exports ?? {}
    if (exported['./icon'] !== './icon.svg') fail('package.json: exports["./icon"] must point at ./icon.svg')
    if (!Object.hasOwn(exported, './locale/*.json')) fail('package.json: exports is missing "./locale/*.json"')

    for (const required of ['icon.svg', 'locale/*.json', 'docs/DETAIL.md', 'docs/preview.svg']) {
      if (!packaged.has(required)) fail(`package.json: files is missing "${required}"`)
    }
  }

  // Icon: one self-contained image, no scripts or text, small enough for the Plugin Manager row.
  if (!existsSync(at('icon.svg'))) fail('icon.svg: missing')
  else {
    const bytes = size('icon.svg')
    if (bytes > ICON_MAX) fail(`icon.svg: ${bytes} bytes exceeds ${ICON_MAX}`)
    const svg = readFileSync(at('icon.svg'), 'utf8')
    if (!/viewBox="0 0 36 36"/.test(svg)) fail('icon.svg: expected viewBox="0 0 36 36"')
    if (FORBIDDEN.test(svg)) fail(`icon.svg: contains a forbidden element (${FORBIDDEN.exec(svg)?.[1]})`)
    if (EVENT_ATTR.test(svg)) fail('icon.svg: contains an event handler attribute')
    if (/<rect[^>]*width="36"[^>]*height="36"/.test(svg) && /rx=/.test(svg)) fail('icon.svg: draws its own background tile; Plugin Manager draws it')
  }

  // Locale metadata: what the plugin row and the details page read before activation.
  // Discovered from disk, so adding a locale cannot silently escape the checks.
  const locales = readLocaleFiles(root).sort()
  if (!locales.length) fail('locale: no locale/*.json files found')
  for (const path of locales) {
    const data = readJson(path)
    const meta = data?.meta
    if (!meta) { fail(`${path}: missing "meta"`); continue }
    for (const key of ['title', 'description']) {
      if (typeof meta[key] !== 'string' || meta[key].trim() === '') fail(`${path}: meta.${key} must be a non-empty string`)
    }
    if (typeof meta.description === 'string' && meta.description.length > 1200)
      fail(`${path}: meta.description is ${meta.description.length} chars; keep the row text short`)
    if (meta.detail === undefined) continue
    if (typeof meta.detail !== 'string' || !/\.(md|markdown)$/.test(meta.detail))
      fail(`${path}: meta.detail must be a .md/.markdown path`)
    if (isAbsolute(meta.detail) || meta.detail.includes('..')) fail(`${path}: meta.detail must stay inside the package`)
    if (!existsSync(at(meta.detail))) { fail(`${path}: meta.detail ${meta.detail} does not exist`); continue }
    if (!packaged.has(meta.detail)) fail(`package.json: files is missing "${meta.detail}"`)
    const bytes = size(meta.detail)
    if (bytes > DETAIL_MAX) fail(`${meta.detail}: ${bytes} bytes exceeds ${DETAIL_MAX}`)
    // First non-empty line must be the feature image; anything after it is usage documentation.
    const lines = readFileSync(at(meta.detail), 'utf8').split('\n').filter(line => line.trim() !== '')
    if (!lines.length) { fail(`${meta.detail}: is empty; it must start with the feature image`); continue }
    const image = /^!\[[^\]]+\]\(([^)]+)\)$/.exec(lines[0].trim())
    if (!image) { fail(`${meta.detail}: the first line must be ![alt](image.svg)`); continue }
    const target = resolve(dirname(at(meta.detail)), image[1])
    const relative = relativePath(root, target).replaceAll('\\', '/')
    if (!existsSync(target)) { fail(`${meta.detail}: image ${image[1]} does not exist`); continue }
    const imageBytes = statSync(target).size
    if (imageBytes > IMAGE_MAX) fail(`${relative}: ${imageBytes} bytes exceeds ${IMAGE_MAX}`)
    if (!packaged.has(relative)) fail(`package.json: files is missing "${relative}"`)
    const svg = readFileSync(target, 'utf8')
    if (!/width="640"/.test(svg) || !/height="300"/.test(svg)) fail(`${relative}: expected width="640" height="300"`)
    if (DETAIL_FORBIDDEN.test(svg)) fail(`${relative}: contains a forbidden element (${DETAIL_FORBIDDEN.exec(svg)?.[1]})`)
    if (EVENT_ATTR.test(svg)) fail(`${relative}: contains an event handler attribute`)
    if (/xlink:href\s*=/i.test(svg)) fail(`${relative}: uses deprecated xlink:href instead of href`)
    if (/url\((?!#)/.test(svg)) fail(`${relative}: references a non-local resource`)
    for (const tag of svg.match(/<image\b[^>]*>/gi) ?? []) {
      const href = /\shref="([^"]*)"/i.exec(tag)?.[1] ?? ''
      if (!DATA_IMAGE.test(href)) fail(`${relative}: <image> must embed a base64 PNG/JPEG/WebP data URL`)
    }
  }

  return problems
}

function readLocaleFiles(root) {
  const dir = join(root, 'locale')
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter(name => name.endsWith('.json')).map(name => 'locale/' + name)
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (invokedDirectly) {
  const problems = checkMetadata(DEFAULT_ROOT)
  if (problems.length) {
    process.stderr.write('Plugin metadata check FAILED\n')
    for (const problem of problems) process.stderr.write('  - ' + problem + '\n')
    process.exit(1)
  }
  process.stdout.write('Plugin metadata OK: icon.svg, locale metadata and the detail document satisfy the bundle contract.\n')
}
