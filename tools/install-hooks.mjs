#!/usr/bin/env node
// 安装发版闸门钩子。`.git/hooks` 不进版本库，所以换机器 / 新 clone 后要跑一次：
//   npm run install:hooks
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'

const HOOK = `#!/bin/sh
# 发版前独立验收闸门 —— 见 $DSH_HOME/AGENTS.md 第六节 与 docs/RELEASE-VERIFY.md
# 只认 .git/accept/<sha>.json（由主 Agent 在复核验收报告后写入）。
# 失败关闭：脚本缺失时拒绝推送，不静默放行。
repo=$(git rev-parse --show-toplevel 2>/dev/null) || {
  echo "✗ 验收闸门：找不到仓库根目录，拒绝推送" >&2
  exit 1
}
script="$repo/tools/require-acceptance.mjs"
if [ ! -f "$script" ]; then
  echo "✗ 验收闸门：$script 不存在，拒绝推送（fail-closed）。" >&2
  echo "  见 docs/RELEASE-VERIFY.md；应急放行用 git push --no-verify 并在答复里说明。" >&2
  exit 1
fi
exec node "$script" --pre-push
`

const gitDir = resolve(execFileSync('git', ['rev-parse', '--git-dir'], { encoding: 'utf8' }).trim())
const hooksDir = join(gitDir, 'hooks')
const target = join(hooksDir, 'pre-push')
mkdirSync(hooksDir, { recursive: true })

if (existsSync(target)) {
  const current = readFileSync(target, 'utf8')
  if (current !== HOOK) {
    writeFileSync(`${target}.bak`, current)
    process.stdout.write(`  旧钩子已备份为 ${target}.bak\n`)
  }
}
writeFileSync(target, HOOK)
try {
  chmodSync(target, 0o755)
} catch {
  // Windows 上 chmod 基本无效；git for Windows 仍会执行 644 的钩子（实测）。
}
process.stdout.write(`✓ 已安装 ${target}\n`)
process.stdout.write('  记录验收：node tools/require-acceptance.mjs --record <sha> --by <验收者> --note "<结论>"\n')
