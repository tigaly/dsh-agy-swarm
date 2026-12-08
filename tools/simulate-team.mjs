import assert from 'node:assert/strict'
import { register } from 'node:module'
import { pathToFileURL } from 'node:url'
import { normalizeConfig, resolveAutoAssignment } from '../src/config.js'
import { byName, openBoard, plan } from '../src/board.js'

// Snapshot of the agy-swarm entry in $DSH_HOME/profiles/desktop/cordis.patch.yml.
// Keep this equivalent to the user's saved rules; no profile files are read or written.
const KIMI = 'moma/kimi-k3.1-pro'
const DEEPSEEK = 'moma/deepseek-latest-flash'
const GLM = 'moma/glm-5.3'
const COORDINATOR_ROUTE = { provider: 'gateway', model: KIMI, reasoningEffort: 'max' }
const worker = (name, role, brief, model = KIMI) => ({
  name, role, brief, provider: 'gateway', model, reasoningEffort: 'max',
})

export const USER_CONFIG = {
  autoAssign: true,
  rules: [
    {
      id: 'rule-mxe30xhg-2', name: '前端', enabled: true, match: 'any',
      taskTypes: ['frontend'], keywords: ['前端', 'frontend', 'UI', '页面', 'UE', 'UX', '高保真页面设计', '前端开发编码'],
      workers: [worker('frontend', 'frontend', '负责前端界面与交互实现，覆盖响应式、键盘操作和可访问性。只修改职责内的前端文件，交付变更说明、涉及路径以及实际运行的构建或测试结果。')],
    },
    {
      id: 'rule-mxedf4f5-2', name: '后端', enabled: true, match: 'any',
      taskTypes: ['backend'], keywords: ['后端', 'backend', 'API', '接口'],
      workers: [
        worker('backend', 'backend', '负责后端接口、业务逻辑与数据处理。明确边界条件和错误处理，只修改职责内的文件；交付接口或行为变化、涉及路径及实际验证结果。', DEEPSEEK),
        worker('backend-2', 'backend', '负责后端接口、业务逻辑与数据处理。明确边界条件和错误处理，只修改职责内的文件；交付接口或行为变化、涉及路径及实际验证结果。', DEEPSEEK),
      ],
    },
    {
      id: 'rule-mxediku1-3', name: '调试修复', enabled: true, match: 'any',
      taskTypes: ['debug', 'refactor', 'testing', 'docs', 'research'],
      keywords: ['调试', '修复', 'bug', 'debug', '重构', '优化', 'refactor', '性能', '测试', '验收', 'test', '回归', '文档', 'docs', 'README', '说明', '调研', '研究', 'research', '选型'],
      workers: [
        worker('debugger', 'debugger', '负责复现和定位问题，先给出可验证的根因证据，再做最小修复并补充回归检查。交付复现步骤、根因、修复路径和测试结果。'),
        worker('refactorer', 'refactorer', '负责在保持既有行为和兼容性的前提下改善结构或性能。先识别约束与回归风险，交付重构说明、涉及路径以及对比或回归验证结果。'),
        worker('tester', 'tester', '负责测试设计与执行，覆盖正常、边界和失败路径。独立运行相关测试，不修改生产实现来迎合用例；交付用例范围、命令、结果和未覆盖风险。'),
        worker('reviewer', 'reviewer', '负责独立代码评审，检查需求覆盖、兼容性、安全与测试证据。按严重程度列出可定位的问题；没有问题时明确说明已检查的范围和残余风险。'),
        worker('docs', 'docs', '负责与实现一致的用户或开发文档，核对入口、参数、示例和限制。只修改分配的文档，交付变更路径、内容摘要和事实核对结果。'),
        worker('researcher', 'researcher', '负责调研和方案对比，优先使用权威来源并记录日期与链接。区分事实、推断和建议，交付结论、关键证据、权衡及未解决问题。'),
        worker('developer', 'developer', '负责分配给你的实现任务。先确认范围和约束，只修改职责内的文件；完成后运行相关检查，交付变更摘要、文件路径和实际验证结果。'),
      ],
    },
    {
      id: 'rule-mxedmc5w-4', name: '安全', enabled: true, match: 'any',
      taskTypes: ['security'], keywords: ['安全', 'security', '漏洞', '审计'],
      workers: [worker('security', 'security', '负责安全审查，检查输入边界、鉴权、数据暴露和滥用路径。提供可复现证据与分级建议，不执行破坏性验证；交付发现、影响、修复建议和残余风险。', GLM)],
    },
  ],
}

const OBJECTIVES = [
  '修复登录按钮样式错位',
  '给报告加导出 PDF 接口',
  '分析这批需求文档并出评审意见',
  '配置页面很丑，很多按钮位置不对',
  '调整配色和间距，改善可访问性',
]

const routeText = route => route
  ? `${route.provider} / ${route.model} / ${route.reasoningEffort ?? '模型默认'}`
  : '继承协调者'
const configuredRoles = new Map(USER_CONFIG.rules.flatMap(rule =>
  rule.workers.map(item => [item.name, item.role])))
const hitKeywords = (rule, objective) => {
  const haystack = objective.toLowerCase()
  return rule.keywords.filter(keyword => haystack.includes(keyword.toLowerCase()))
}

function simulate(objective) {
  const assignment = resolveAutoAssignment(USER_CONFIG, objective)
  const root = { id: 'simulated-coordinator', model: { current: () => COORDINATOR_ROUTE } }
  const board = openBoard(root, objective)
  const delta = assignment.mode === 'auto'
    ? plan(board, { workers: assignment.workers }, COORDINATOR_ROUTE)
    : { add: [] }
  return { assignment, members: delta.add }
}

function printSimulation(objective) {
  const { assignment, members } = simulate(objective)
  const workers = members.filter(member => member.role === 'worker')
  const verifiers = members.filter(member => member.role === 'verifier')
  console.log(`\n### ${objective}`)
  console.log(`- 模式：${assignment.mode}；自动 worker：${workers.length}；自动 verifier：${verifiers.length}`)
  console.log('- 命中：' + (assignment.rules.length
    ? assignment.rules.map(rule => `${rule.name} [${hitKeywords(rule, objective).join(', ')}]`).join('；')
    : '无'))
  console.log('| worker | 配置角色 | provider / model / reasoningEffort | reviewer |')
  console.log('|---|---|---|---|')
  if (!workers.length) console.log('| （无自动 worker） | — | — | — |')
  for (const member of workers) {
    console.log(`| @${member.name} | ${configuredRoles.get(member.name)} | ${routeText(member.route)} | @${member.reviewer} |`)
  }
  if (verifiers.length) {
    console.log('- verifier：' + verifiers.map(member => `@${member.name} → ${routeText(member.route)}（协调者默认）`).join('；'))
  } else {
    console.log('- 回退：只建立 coordinator + monitor，并给协调者发送使用 swarm_assign 的 followup；不会按规则立即创建子 agent。')
  }
}

function runtimeFixture(projection) {
  const session = { header: { id: 'root' } }
  const inbox = [], starts = [], resolvedRoutes = []
  const current = { provider: 'test', model: 'base', reasoningEffort: 'high' }
  const root = { id: 'root', session, status: 'idle', model: { current: () => current },
    followup: message => inbox.push(message), steer: () => {} }
  let sequence = 0
  let state = projection.init(session.header, 0)
  state = projection.apply(state, { seq: sequence++, type: 'subagent/model-selection-policy',
    data: { allowedModels: [{ provider: 'test', model: 'base' }] } })
  const ctx = {
    agents: { get: id => id === 'root' ? root : undefined },
    sessions: { flush: async () => true },
    logger: { warn: () => {} },
    llm: {
      listModels: async () => [{ id: 'base' }],
      resolveCallConfig: async route => { resolvedRoutes.push(structuredClone(route)); return route },
    },
    subagents: {
      rootOf: () => root,
      getProvider: () => ({}),
      resolveMaxDepth: () => 1,
      startActivation: async spec => {
        starts.push(spec)
        return { childId: spec.childId, result: Promise.resolve({ stopReason: 'completed' }), dispose: async () => {} }
      },
      sendMessage: async () => 'accepted',
      interrupt: () => {},
    },
  }
  const append = (_, type, data) => {
    state = projection.apply(state, { seq: sequence++, type, ignorable: true, data: structuredClone(data) })
  }
  return { root, inbox, starts, resolvedRoutes, current, ctx, append, handle: { stateOf: () => state } }
}

function verifyEmptyKeywordRules() {
  for (const match of ['any', 'all']) {
    const input = { rules: [{ id: `empty-${match}`, name: `Empty ${match}`, match, keywords: [], workers: [
      { name: 'worker', brief: 'Must not run', provider: 'test', model: 'base' },
    ] }] }
    assert.throws(() => normalizeConfig(input), /at least one keyword/)
    assert.throws(() => resolveAutoAssignment(input, 'Any objective'), /at least one keyword/)
  }
  console.log('PASS 空关键词：any/all 均在 normalizeConfig 边界拒绝，不会进入 every/some 匹配。')
}

async function verifyRuntimeRouting() {
  // runtime.js imports a DSH peer. Register the same read-only resolution hook as npm test,
  // so the documented `node tools/simulate-team.mjs` command works without CLI flags.
  register('./test-loader.mjs', import.meta.url)
  const [{ SwarmRuntime }, { projection }] = await Promise.all([import('../src/runtime.js'), import('../src/board.js')])

  const inherited = runtimeFixture(projection)
  const inheritedRt = new SwarmRuntime(inherited.ctx, inherited.handle, 60_000, inherited.append)
  try {
    const result = await inheritedRt.startConfigured(inherited.root, 'Fix API', [], {
      rules: [{ id: 'inherit', name: 'Inherit', keywords: ['api'], workers: [
        { name: 'inherit', brief: 'Check inherited routing', provider: '', model: '' },
      ] }],
    })
    assert.equal(result.mode, 'auto')
    assert.deepEqual(byName(result.board, 'inherit').route, inherited.current)
    assert.deepEqual(byName(result.board, 'verifier').route, inherited.current)
    assert.deepEqual(inherited.starts[0].agentOptions, inherited.current)
    assert.deepEqual(inherited.resolvedRoutes, [])
  } finally {
    await inheritedRt.dispose()
  }
  console.log('PASS 继承路由：空 provider/model 的 worker 与 verifier 继承完整协调者路由，不再读取 undefined。')

  const efforts = runtimeFixture(projection)
  const effortRt = new SwarmRuntime(efforts.ctx, efforts.handle, 60_000, efforts.append)
  try {
    const result = await effortRt.startConfigured(efforts.root, 'Fix API', [], {
      rules: [{ id: 'efforts', name: 'Efforts', keywords: ['api'], workers: [
        { name: 'low', brief: 'Use low', provider: 'test', model: 'base', reasoningEffort: 'low' },
        { name: 'max', brief: 'Use max', provider: 'test', model: 'base', reasoningEffort: 'max' },
      ] }],
    })
    assert.equal(result.mode, 'auto')
    assert.deepEqual(efforts.resolvedRoutes.map(route => route.reasoningEffort).sort(), ['low', 'max'])
    assert.equal(byName(result.board, 'low').route.reasoningEffort, 'low')
    assert.equal(byName(result.board, 'max').route.reasoningEffort, 'max')
  } finally {
    await effortRt.dispose()
  }
  console.log('PASS 推理强度：同 provider/model 的 low/max 分别验证并保留，未被去重或当前路由误判。')

  const fallback = runtimeFixture(projection)
  const fallbackRt = new SwarmRuntime(fallback.ctx, fallback.handle, 60_000, fallback.append)
  try {
    const result = await fallbackRt.startConfigured(fallback.root, 'Unrelated objective', [], {
      rules: [{ id: 'api', name: 'API', keywords: ['api'], workers: [
        { name: 'api', brief: 'Fix API', provider: 'test', model: 'base' },
      ] }],
    })
    assert.equal(result.mode, 'followup')
    assert.equal(result.board.members.length, 2)
    assert.equal(fallback.starts.length, 0)
    assert.match(fallback.inbox[0].content[0].text, /using swarm_assign/)
  } finally {
    await fallbackRt.dispose()
  }
  console.log('PASS 未命中回退：0 个自动子 agent，协调者收到 swarm_assign followup。')
}

async function main() {
  const normalized = normalizeConfig(USER_CONFIG)
  console.log('# 用户 agy-swarm 配置模拟')
  console.log(`配置规范化：PASS；${normalized.rules.length} 条规则，${normalized.rules.flatMap(rule => rule.workers).length} 个唯一 worker。`)
  console.log(`协调者默认路由（用于 verifier/继承场景）：${routeText(COORDINATOR_ROUTE)}`)
  console.log('说明：taskTypes 是配置元数据；真实运行仅按 enabled + match + keywords 对任务全文做小写子串匹配。')
  for (const objective of OBJECTIVES) printSimulation(objective)
  console.log('\n## 匹配与运行时回归自检（内存 fixture，不创建真实子 agent）')
  verifyEmptyKeywordRules()
  await verifyRuntimeRouting()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
