import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

import { EVENT, finish, openBoard, plan, projection, report, review } from '../src/board.js'
import { DEMO_BOARD, extractReportSections, renderAcceptance } from '../tools/acceptance.mjs'

const TOOL = fileURLToPath(new URL('../tools/acceptance.mjs', import.meta.url))
const run = args => spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8' })

function productionSnapshot() {
  const root = {
    id: 'root-acceptance-test',
    session: { header: { id: 'root-acceptance-test' } },
    model: { current: () => ({ provider: 'gateway', model: 'moma/kimi-k3.1-pro', reasoningEffort: 'max' }) },
  }
  let board = openBoard(root, '验证生产 board 快照导出，并保留返工与最终通过。')
  let state = projection.init(root.session.header, 0)
  let sequence = 0
  const apply = delta => {
    state = projection.apply(state, {
      seq: sequence++, type: EVENT, ignorable: true,
      data: { version: 1, rootId: root.id, boardId: board.id, ...delta },
    })
    board = state.board
  }
  apply({ open: board })
  apply(plan(board, { workers: [{
    name: 'developer', brief: '实现验收单并运行独立检查。',
    route: { provider: 'gateway', model: 'moma/kimi-k3.1-pro', reasoningEffort: 'max' },
  }] }, root.model.current()))
  const worker = () => board.members.find(member => member.name === 'developer')
  const verifier = () => board.members.find(member => member.name === 'verifier')
  apply(report(board, worker(), '变更文件：\n- tools/acceptance.mjs：初版\n命令与结果：\n- node tools/acceptance.mjs --demo：失败，未保留返工\n风险：\n- 需要补充返工覆盖'))
  apply(review(board, verifier(), { worker: 'developer', report: worker().report, verdict: 'changes', evidence: '独立复跑确认返工历史缺失。' }))
  apply(report(board, worker(), '变更文件：\n- tools/acceptance.mjs：保留完整评审时间线\n命令与结果：\n- node --check tools/acceptance.mjs：通过\n- node tools/acceptance.mjs --demo：通过\n风险：\n- 无'))
  apply(review(board, verifier(), { worker: 'developer', report: worker().report, verdict: 'pass', evidence: '独立重跑语法与 demo 检查，结果一致。' }))
  apply(finish(board, '生产投影构造的轮次已完成，报告和评审均可重放。'))
  return { board: projection.wire.viewSchema.parse(board) }
}

test('demo output is deterministic, ordered and retains the full acceptance chain', () => {
  const first = renderAcceptance(DEMO_BOARD)
  const second = renderAcceptance(DEMO_BOARD)
  assert.equal(first, second)
  const headings = ['## 轮次', '## 目标原文', '## 成员', '## 按成员归集的交付', '## 独立验证者结论', '## 收尾摘要', '## 未完成与风险', '## 数据缺口']
  const positions = headings.map(heading => first.indexOf(heading))
  assert.ok(positions.every(position => position >= 0))
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b))
  assert.match(first, /返工项：#5/)
  assert.match(first, /最终通过：#7（报告 #6）/)
  assert.match(first, /tools\/acceptance\.mjs：保留全部报告和评审/)
  assert.match(first, /node --check tools\/acceptance\.mjs：通过/)
  assert.match(first, /## 数据缺口\n\n- 无\n$/)
  assert.ok(!first.includes('\u001b'))
})

test('production board transitions and Remote wrapper export reports, changes and final pass', () => {
  const snapshot = productionSnapshot()
  assert.equal(snapshot.board.phase, 'complete')
  assert.equal(snapshot.board.posts.filter(post => post.kind === 'report').length, 2)
  const markdown = renderAcceptance(snapshot)
  assert.match(markdown, new RegExp(snapshot.board.id))
  assert.match(markdown, /独立复跑确认返工历史缺失/)
  assert.match(markdown, /独立重跑语法与 demo 检查/)
  assert.match(markdown, /报告 #4 原文/)
  assert.match(markdown, /报告 #6 原文/)
  assert.match(markdown, /## 数据缺口\n\n- 无\n$/)
})

test('missing fields and null wrappers degrade to em dash and explicit data gaps', () => {
  const empty = renderAcceptance({})
  assert.equal(renderAcceptance({ board: null }), empty)
  assert.match(empty, /board 缺少字段：id/)
  assert.match(empty, /board\.members 不是数组/)
  assert.match(empty, /board\.posts 不是数组/)
  assert.match(empty, /轮次状态为 —/)
  assert.match(empty, /—/)
  assert.throws(() => renderAcceptance(null), /Board snapshot must be a JSON object/)
})

test('malformed members, reports and reviews remain readable and identify evidence gaps', () => {
  const markdown = renderAcceptance({
    id: 'malformed', title: 'Malformed', objective: 'Keep readable', phase: 'active',
    members: [{ name: 'worker', role: 'worker' }, 'bad-member'],
    posts: [
      { kind: 'report', from: 'worker', text: 'unlabelled evidence' },
      { no: 2, kind: 'review', from: 'nobody', text: '[pass] unclear' },
    ],
  })
  assert.match(markdown, /未标注「变更文件/)
  assert.match(markdown, /不符合「@成员 #报告号/)
  assert.match(markdown, /不是成员表中的 verifier/)
  assert.match(markdown, /尚未提交交付报告/)
})

test('only the assigned verifier and current report count as the final pass', () => {
  const mismatched = structuredClone(DEMO_BOARD)
  mismatched.members.push({ id: 'verifier-2', name: 'verifier-2', role: 'verifier', brief: 'Other', started: true, state: 'waiting', cursor: 7, report: 0, verdict: 'pending' })
  mismatched.posts[6].from = 'verifier-2'
  const mismatch = renderAcceptance(mismatched)
  assert.match(mismatch, /不是 @developer 指定的 @verifier/)
  assert.match(mismatch, /pass 缺少可核对的独立验证者结论/)
  assert.match(mismatch, /最终通过：—/)

  const revised = structuredClone(DEMO_BOARD)
  const worker = revised.members.find(member => member.name === 'developer')
  worker.report = 4
  worker.verdict = 'changes'
  const oldPass = renderAcceptance(revised)
  assert.match(oldPass, /最终通过：—/)
  assert.match(oldPass, /#7 \| 2026-12-10T09:25:00\.000Z .* \| pass \|/)
})

test('label extraction supports Chinese and English headings without guessing prose', () => {
  const sections = extractReportSections('**Changed files**： `a.js`\nTests:\n- `npm test` — 2 pass\nRisks:\n- none')
  assert.deepEqual(sections, { changes: '`a.js`', checks: '- `npm test` — 2 pass', risks: '- none' })
  assert.deepEqual(extractReportSections('changed a.js and ran npm test'), { changes: '', checks: '', risks: '' })
})

test('embedded Markdown fences and table pipes cannot truncate or reshape evidence', () => {
  const board = structuredClone(DEMO_BOARD)
  board.posts[5].text += '\n```text\nnested fence\n```'
  board.posts[6].text += ' with | pipe'
  const markdown = renderAcceptance(board)
  assert.match(markdown, /````text\n变更文件：/)
  assert.match(markdown, /nested fence/)
  assert.match(markdown, /with \\| pipe/)
})

test('--print-schema is derived from and checked against the live projection schema', () => {
  const result = run(['--print-schema'])
  assert.equal(result.status, 0, result.stderr)
  const printed = JSON.parse(result.stdout)
  const board = projection.wire.viewSchema.unwrap()
  const member = board.shape.members.element
  const post = board.shape.posts.element
  assert.deepEqual(printed.board.required, Object.keys(board.shape))
  assert.deepEqual(printed.post.required, Object.keys(post.shape))
  const requiredMemberFields = Object.entries(member.shape)
    .filter(([, schema]) => !schema.safeParse(undefined).success)
    .map(([field]) => field)
  assert.deepEqual(printed.member.required, requiredMemberFields)
  assert.equal(printed.board.properties.phase, board.shape.phase.options.join(' | '))
  assert.equal(printed.member.properties.role, member.shape.role.options.join(' | '))
  assert.equal(printed.member.properties.state, member.shape.state.options.join(' | '))
  assert.equal(printed.member.properties.verdict, member.shape.verdict.options.join(' | '))
  assert.equal(printed.post.properties.kind, post.shape.kind.options.join(' | '))
})

test('CLI demo is byte-stable and argument failures are explicit', () => {
  const demo = run(['--demo'])
  assert.equal(demo.status, 0, demo.stderr)
  assert.equal(demo.stdout, renderAcceptance(DEMO_BOARD))
  assert.equal(run(['--demo']).stdout, demo.stdout)
  assert.equal(run(['--help']).status, 0)
  for (const [args, pattern] of [
    [[], /Supply --board/],
    [['--unknown'], /Unknown argument/],
    [['--board'], /--board requires a file path/],
    [['--demo', '--demo'], /Choose exactly one/],
    [['--print-schema', '--out', 'not-written.md'], /--out is only valid/],
  ]) {
    const result = run(args)
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, pattern)
  }
})
