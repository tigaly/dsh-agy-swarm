// 发版闸门的自我测试：没有验收记录就不能推、不能发。
// 临时仓库建在系统临时目录（体积只有几十 KB，随测试结束删除）。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../tools/require-acceptance.mjs', import.meta.url))
const ZERO = '0'.repeat(40)

function repo(t) {
  const dir = mkdtempSync(join(tmpdir(), 'accept-gate-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const git = args => spawnSync('git', args, { cwd: dir, encoding: 'utf8' })
  git(['init', '-q'])
  git(['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'one'])
  const head = git(['rev-parse', 'HEAD']).stdout.trim()
  const gate = (args, options = {}) => spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: dir,
    encoding: 'utf8',
    input: options.input,
    env: { ...process.env, DSH_SKIP_ACCEPT: options.skip ? '1' : '' },
  })
  const record = sha => gate(['--record', sha, '--by', 'accept-test', '--note', 'ok'])
  return { dir, head, gate, record, git }
}

test('a missing acceptance record blocks the release gate', t => {
  const r = repo(t)
  const result = r.gate([])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /没有找到/)
  assert.match(result.stderr, new RegExp(r.head.slice(0, 7)))
})

test('a record for the head lets the gate pass, and a record for another commit does not', t => {
  const r = repo(t)
  r.record(r.head)
  assert.equal(r.gate([]).status, 0)

  const second = repo(t)
  second.git(['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'two'])
  second.record(r.head)
  const blocked = second.gate([])
  assert.equal(blocked.status, 1, 'a record for a different commit must not unlock this one')
  assert.match(blocked.stderr, /没有找到/)
})

test('the pre-push gate checks every pushed ref and ignores deletions', t => {
  const r = repo(t)
  const line = `refs/heads/master ${r.head} refs/heads/master ${ZERO}`
  assert.equal(r.gate(['--pre-push'], { input: line }).status, 1)

  r.record(r.head)
  assert.equal(r.gate(['--pre-push'], { input: line }).status, 0)
  assert.equal(
    r.gate(['--pre-push'], { input: `(delete) ${ZERO} refs/heads/gone ${r.head}` }).status,
    0,
    'deleting a remote ref has nothing to release',
  )
  assert.equal(r.gate(['--pre-push'], { input: '' }).status, 0)
})

test('the escape hatch passes but says so', t => {
  const r = repo(t)
  const result = r.gate([], { skip: true })
  assert.equal(result.status, 0)
  assert.match(result.stderr, /DSH_SKIP_ACCEPT=1/)
  assert.match(result.stderr, /必须在答复里说明/)
})

test('recording an unknown commit refuses instead of writing a useless record', t => {
  const r = repo(t)
  const result = r.gate(['--record', 'f'.repeat(40), '--by', 'accept-test'])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /提交不存在/)
})

test('a record needs a verifier name, not an anonymous entry', t => {
  const r = repo(t)
  const result = r.gate(['--record', r.head, '--note', 'no by'])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /--by/)
  assert.equal(r.gate([]).status, 1, 'the refusal must not leave a record behind')
})

test('a dirty worktree blocks the release gate even with a record', t => {
  const r = repo(t)
  r.record(r.head)
  assert.equal(r.gate([]).status, 0)

  // npm packs the worktree, not the commit: uncommitted content has never been verified.
  r.git(['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'two'])
  r.record(r.git(['rev-parse', 'HEAD']).stdout.trim())
  writeFileSync(join(r.dir, 'uncommitted.txt'), 'probe\n')
  const blocked = r.gate([])
  assert.equal(blocked.status, 1)
  assert.match(blocked.stderr, /未提交改动/)
})

test('a short sha or a tag is resolved to the commit it names', t => {
  const r = repo(t)
  // 记录用短 sha 写入，校验用完整 sha 查找——两者必须对得上。
  r.record(r.head.slice(0, 7))
  assert.equal(r.gate([]).status, 0, 'a record written from a short sha must satisfy the full-sha lookup')

  // annotated tag 在 pre-push 里送的是 tag 对象 sha，不是 commit sha。
  r.git(['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'tag', '-a', 'v1', '-m', 'release'])
  const tagObject = r.git(['rev-parse', 'v1']).stdout.trim()
  assert.notEqual(tagObject, r.head, 'the tag object is a different object than the commit')
  const line = `refs/tags/v1 ${tagObject} refs/tags/v1 ${ZERO}`
  assert.equal(r.gate(['--pre-push'], { input: line }).status, 0, 'the tag object resolves to its commit')
})
