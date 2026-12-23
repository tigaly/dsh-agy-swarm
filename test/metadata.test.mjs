import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { checkMetadata } from '../tools/check-metadata.mjs'

// These tests exist because the metadata guard is a guard: on PR #3 it was relaxed to let a 36-line
// detail document pass, and every other gate stayed green because nothing tests the guard itself.
// The contract below is the one the maintainer chose, and changing it now requires changing a test.

const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" width="36" height="36"><circle cx="18" cy="18" r="8" fill="#2f6fed"/></svg>'
const PREVIEW = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="300" viewBox="0 0 640 300"><rect x="10" y="10" width="620" height="280" fill="#2f6fed"/></svg>'
const IMAGE_LINE = '![Feature](preview.svg)'

function makePackage(t, overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), 'whale-metadata-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'locale'), { recursive: true })
  mkdirSync(join(root, 'docs'), { recursive: true })
  const locales = overrides.locales ?? {
    'en.json': { meta: { title: 'Whale Pod', description: 'Splits a goal across named workers.', detail: 'docs/DETAIL.md' } },
  }
  const files = overrides.files ?? ['icon.svg', 'locale/*.json', 'docs/DETAIL.md', 'docs/preview.svg']
  writeFileSync(join(root, 'package.json'), JSON.stringify({
    name: '@local/fixture', version: '1.0.0',
    exports: { './icon': './icon.svg', './locale/*.json': './locale/*.json' },
    files,
  }, null, 2))
  writeFileSync(join(root, 'icon.svg'), overrides.icon ?? ICON)
  writeFileSync(join(root, 'docs', 'preview.svg'), overrides.preview ?? PREVIEW)
  writeFileSync(join(root, 'docs', 'DETAIL.md'), overrides.detail ?? IMAGE_LINE)
  for (const [name, body] of Object.entries(locales)) writeFileSync(join(root, 'locale', name), JSON.stringify(body, null, 2))
  return root
}

test('metadata guard accepts the image-only detail document', t => {
  assert.deepEqual(checkMetadata(makePackage(t)), [])
})

// Deliberate deviation from the DSH guide: the details page shows a usage guide beneath the image.
test('metadata guard accepts a usage guide beneath the feature image', t => {
  const detail = [IMAGE_LINE, '', '### 两种开启方式', '', '- `/swarm <任务>` 直接建队', '', '| 命令 | 说明 |', '| --- | --- |', '| `/swarm stop` | 停止本轮 |'].join('\n')
  assert.deepEqual(checkMetadata(makePackage(t, { detail })), [])
})

test('metadata guard rejects a detail document that does not start with the image', t => {
  const problems = checkMetadata(makePackage(t, { detail: '先读使用说明。\n\n' + IMAGE_LINE }))
  assert.ok(problems.some(problem => /first line must be/.test(problem)), problems.join('\n'))
})

test('metadata guard rejects a detail document that is not packaged', t => {
  const root = makePackage(t, { files: ['icon.svg', 'locale/*.json', 'docs/preview.svg'] })
  const problems = checkMetadata(root)
  assert.ok(problems.some(problem => problem.includes('files is missing "docs/DETAIL.md"')), problems.join('\n'))
})

// A fixed list of locale paths let a ninth language escape every check; discovery is from disk now.
test('metadata guard discovers every locale on disk', t => {
  const root = makePackage(t, {
    locales: {
      'en.json': { meta: { title: 'Whale Pod', description: 'Splits a goal.', detail: 'docs/DETAIL.md' } },
      'ja.json': { meta: { title: '   ', description: 'ゴールを分割します。', detail: 'docs/DETAIL.md' } },
    },
  })
  const problems = checkMetadata(root)
  assert.ok(problems.some(problem => problem.startsWith('locale/ja.json') && /meta\.title/.test(problem)), problems.join('\n'))
})

test('metadata guard rejects a raster reference that is not an embedded data URL', t => {
  const preview = PREVIEW.replace('</svg>', '<image href="https://example.com/avatar.png" x="10" y="10" width="40" height="40"/></svg>')
  const problems = checkMetadata(makePackage(t, { preview }))
  assert.ok(problems.some(problem => /must embed a base64/.test(problem)), problems.join('\n'))
})

test('metadata guard rejects an icon that draws its own text or tile', t => {
  const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" width="36" height="36"><text x="8" y="24">W</text></svg>'
  const problems = checkMetadata(makePackage(t, { icon }))
  assert.ok(problems.some(problem => /icon\.svg: contains a forbidden element \(text\)/.test(problem)), problems.join('\n'))
})
