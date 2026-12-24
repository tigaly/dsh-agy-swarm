#!/usr/bin/env node
// 发版前独立验收闸门。
//
// 规则见 $DSH_HOME/AGENTS.md 第六节：发版前要有一次不由改动者自己做的验收。
// 这个脚本只认 `.git/accept/<sha>.json` 里的记录——口头说"验过了"不算，
// 记录由主 Agent 在复核完验收报告后写入：
//
//   node tools/require-acceptance.mjs --record <sha> --by accept-0957 --note "结论"
//
// 三种校验入口：
//   （默认 / --release）  当前 HEAD 必须有记录        ← prepublishOnly 用
//   --pre-push           stdin 里的每个被推 ref 都要有记录  ← pre-push 钩子用
//   --list               列出已有记录（排查用）
//
// 应急放行：DSH_SKIP_ACCEPT=1 或 git push --no-verify。两条路都会留下显式痕迹，
// 且按第六节要求必须在答复里说明。
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const SKIP = process.env.DSH_SKIP_ACCEPT === '1'
const ZERO = /^0+$/

function git(args, input) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    input,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  }).trim()
}

function acceptDir() {
  return join(resolve(git(['rev-parse', '--git-dir'])), 'accept')
}

function recordPath(sha) {
  return join(acceptDir(), `${sha}.json`)
}

function shortSha(sha) {
  return String(sha).slice(0, 7)
}

function exists(sha) {
  return canonical(sha) !== undefined
}

/**
 * 把任意提交引用（短 sha、分支、tag、annotated tag 对象）解析成它指向的完整 commit sha。
 * pre-push 为 annotated tag 传的是 tag 对象 sha，记录却按 commit 存；不解析就永远对不上。
 */
function canonical(sha) {
  try {
    return git(['rev-parse', '--verify', `${sha}^{commit}`])
  } catch {
    return undefined
  }
}

function readRecord(sha) {
  const path = recordPath(sha)
  if (!existsSync(path)) return undefined
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return { broken: true }
  }
}

function blocked(sha, reason) {
  const lines = [
    `✗ ${reason}`,
    `  提交：${sha}`,
    '',
    '  发版前的独立验收没有通过或没有记录。按 $DSH_HOME/AGENTS.md 第六节：',
    '    1. 用 swarm_assign 派 1 名只读验收者（brief 里给 commit + 机械验收命令 + 变异检验）',
    '    2. 拿到报告后由主 Agent 复核证据',
    '    3. 通过后写入记录：',
    `       node tools/require-acceptance.mjs --record ${sha} --by <验收者> --note "<结论摘要>"`,
    '',
    '  应急放行（须在答复中说明理由）：DSH_SKIP_ACCEPT=1，或 git push --no-verify。',
    '  清单与历史坑位见 docs/RELEASE-VERIFY.md。',
  ]
  process.stderr.write(`${lines.join('\n')}\n`)
  process.exitCode = 1
}

function assertAccepted(list) {
  for (const input of [...new Set(list)]) {
    const sha = canonical(input)
    if (sha === undefined) {
      blocked(input, `被推送的提交在本地不存在，无法核对验收记录`)
      return false
    }
    const record = readRecord(sha)
    if (!record) {
      blocked(sha, `没有找到 ${shortSha(sha)} 的独立验收记录`)
      return false
    }
    if (record.broken || record.commit !== sha) {
      blocked(sha, `验收记录损坏或与提交不匹配`)
      return false
    }
  }
  return true
}

function skipNotice(what) {
  process.stderr.write(
    `⚠️  DSH_SKIP_ACCEPT=1：已跳过${what}的独立验收闸门。\n`
    + '   按 AGENTS.md 第六节，必须在答复里说明为什么跳过，并在事后补验。\n',
  )
}

function record(sha, by, note) {
  const commit = sha ? canonical(sha) : undefined
  if (!commit) {
    process.stderr.write(`✗ 提交不存在：${sha}\n`)
    process.exitCode = 1
    return
  }
  if (!by) {
    // 没有验收者名字的记录等于没有记录：谁写的都不知道，事后无法追溯。
    process.stderr.write('✗ --record 必须带 --by <验收者>（例如 --by accept-0957）\n')
    process.exitCode = 1
    return
  }
  if (!note) {
    process.stderr.write('⚠️  --note 为空：记录里只剩 commit 与时间，复核时看不出结论。\n')
  }
  const dir = acceptDir()
  mkdirSync(dir, { recursive: true })
  const payload = {
    commit,
    verifiedAt: new Date().toISOString(),
    by,
    note: note ?? '',
  }
  // 记录永远按完整 commit sha 存：短 sha / tag 名都先解析，避免写出一条永远对不上的记录。
  writeFileSync(recordPath(commit), `${JSON.stringify(payload, null, 2)}\n`)
  process.stdout.write(`✓ 已记录 ${shortSha(commit)} 的验收（${payload.by}）\n`)
  if (commit !== sha) process.stdout.write(`  （${sha} 已解析为 ${commit}）\n`)
}

function list() {
  const dir = acceptDir()
  if (!existsSync(dir)) {
    process.stdout.write('（还没有任何验收记录）\n')
    return
  }
  const files = readdirSync(dir).filter(name => name.endsWith('.json')).sort()
  if (files.length === 0) {
    process.stdout.write('（还没有任何验收记录）\n')
    return
  }
  for (const name of files) {
    try {
      const record = JSON.parse(readFileSync(join(dir, name), 'utf8'))
      process.stdout.write(`${record.commit}  ${record.verifiedAt}  ${record.by}  ${record.note}\n`)
    } catch {
      process.stdout.write(`${name}  （损坏）\n`)
    }
  }
}

function pushedShas() {
  // pre-push 的 stdin：<local ref> <local sha> <remote ref> <remote sha>，每行一个 ref。
  const stdin = readFileSync(0, 'utf8')
  const shas = []
  for (const line of stdin.split('\n')) {
    const [localRef, localSha] = line.trim().split(/\s+/)
    if (!localRef || !localSha) continue
    if (ZERO.test(localSha)) continue // 删除远端 ref：没有要验收的内容
    shas.push(localSha)
  }
  return shas
}

const argv = process.argv.slice(2)
const valueOf = flag => {
  const index = argv.indexOf(flag)
  return index === -1 ? undefined : argv[index + 1]
}

if (argv.includes('--list')) {
  list()
} else if (argv.includes('--record')) {
  record(valueOf('--record'), valueOf('--by'), valueOf('--note'))
} else if (argv.includes('--pre-push')) {
  const shas = pushedShas()
  if (shas.length === 0) process.exitCode = 0
  else if (SKIP) skipNotice('本次推送')
  else assertAccepted(shas)
} else {
  const head = git(['rev-parse', 'HEAD'])
  if (SKIP) skipNotice('本次发布')
  else {
    // npm 打包的是工作树，不是提交：脏工作树等于发布一份没人验过的代码。
    const dirty = git(['status', '--porcelain'])
    if (dirty) {
      blocked(head, '工作树有未提交改动。npm 打包工作树，只凭 HEAD 的验收记录不能发布')
    } else assertAccepted([head])
  }
}
