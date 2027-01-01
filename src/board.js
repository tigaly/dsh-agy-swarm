import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { namePattern, validAlias } from './alias.js'
import { briefOf, briefVersion, currentPass, currentReport, deliveryFacts, indexHistory, recordedVerdict, reviewOf, revisionPrefix } from './facts.js'
import { cliRouteLabel, cliSelection } from './cli-models.js'
import { isCliExecutor } from './config.js'
import { assertReportEvidence, isMockCliExecutor } from './cli-mock.js'
import { canResume, pendingForMember } from './delivery.js'

export const EVENT = 'plugin:dsh-agy-swarm/change'
export const WORKTREE = 'plugin:worktree/created'
export const KEY = 'agySwarm'
export const LEAD = 'coordinator'
export const MONITOR = 'monitor'
const nameSchema = z.string().regex(namePattern)
// 路由既可以是旧 DSH 形状 { provider, model, reasoningEffort? }，也可以是 CLI 形状
// { executor: 'codex' | 'agy' | 'grok' | 'opencode' }。旧板没有 executor 字段照常回放；混用字段/未知 executor
// 在这里同样被拒绝，避免投影把非法路由悄悄当成 DSH。
const routeSchema = z.object({
  provider: z.string().optional(),
  model: z.string().optional(),
  reasoningEffort: z.string().optional(),
  cliModel: z.string().optional(),
  cliReasoningEffort: z.string().optional(),
  executor: z.enum(['dsh', 'codex', 'agy', 'grok', 'opencode']).optional(),
}).superRefine((route, ctx) => {
  try { cliSelection(route.executor, route) }
  catch (error) { ctx.addIssue({ code: 'custom', message: error.message }) }
  if (isCliExecutor(route.executor)) {
    if (route.provider !== undefined || route.model !== undefined || route.reasoningEffort !== undefined) {
      ctx.addIssue({ code: 'custom', message: 'CLI executor routes cannot include provider, model or reasoningEffort.' })
    }
    return
  }
  if (typeof route.provider !== 'string' || typeof route.model !== 'string') {
    ctx.addIssue({ code: 'custom', message: 'A DSH route requires provider and model.' })
  }
}).transform(route => {
  if (isCliExecutor(route.executor)) return { executor: route.executor, ...cliSelection(route.executor, route) }
  if (route.executor !== 'dsh') return route
  const { executor: _dsh, ...rest } = route
  return rest
})
const checkoutSchema = z.object({ path: z.string(), branch: z.string(), baseCommit: z.string(), repositoryRoot: z.string() })
const postNo = z.number().int().positive()
const decision = z.enum(['changes', 'pass'])
const factSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('brief'), memberId: z.string(), brief: z.string(), reviewer: nameSchema.optional() }),
  z.object({ type: z.literal('report'), memberId: z.string(), briefNo: postNo, reviewer: nameSchema,
    // 0.9.70 结构化自测证据：改动摘要、显式命令与实际结果、未执行项。全部可选——
    // 旧板（以及没有可跑命令的回合）没有这些字段照样回放；UI 对缺失一律显示「未记录」。
    changes: z.string().optional(),
    checks: z.array(z.object({ command: z.string(), result: z.enum(['pass', 'fail', 'not_run']),
      output: z.string().optional(), evidenceRef: z.string().optional() })).optional(),
    notRun: z.string().optional(), mock: z.boolean().optional() }),
    z.object({ type: z.literal('review'), memberId: z.string(), workerName: nameSchema, reviewerId: z.string(),
      briefNo: postNo, reportNo: postNo, verdict: decision, evidence: z.string(),
      // 旧板的 review 没有这一栏（可选），但新签收必须有；门禁在 finish() 里拦。
      residualRisk: z.string().optional(),
      // 模拟执行（agy Mock 或运行结果标记 mock:true）的验收打 mock=true，与真实独立验收区分；
      // 真实 codex/grok/opencode 与 DSH 验收不写该键。
      mock: z.boolean().optional(),
      // 0.9.70 逐条独立核验记录：主张、核验方式（重跑/检查）、命令、观察结果与结论。
      // 旧板没有（可选），新 review() 必须传非空数组。
      verification: z.array(z.object({ claim: z.string(), method: z.enum(['rerun', 'inspect']),
        command: z.string().optional(), observed: z.string(),
        outcome: z.enum(['confirmed', 'refuted', 'unverified']) })).optional() }),
  z.object({ type: z.literal('retire'), memberId: z.string(), workers: z.array(z.string()), nextReviewer: nameSchema.optional(),
    // 被显式作废的悬空报告编号：退员时若还有未签收的报告，要么先签，要么显式作废并记在这里。
    voidedReport: postNo.optional() }),
  // 收队记录：合并线冒烟的凭据（或显式的「不适用」理由）。
  z.object({ type: z.literal('finish'), commit: z.string().optional(), command: z.string().optional(),
    output: z.string().optional(), selfVerified: z.boolean().optional(), skipReason: z.string().optional(),
    // 凭据里那个 commit 有没有被本地 git 证实：true/false 都记，没验也要记成 false，不许沉默。
    repo: z.string().optional(), commitVerified: z.boolean().optional(), commitOnHead: z.boolean().optional(),
    // 会话工作目录不是 git 仓库时的显式交代：为什么这轮不需要版本控制。
    noRepoReason: z.string().optional(),
    // 这一轮确实改写过历史（reset/amend）时的说明，来自 reflog 检查。
    rewriteReason: z.string().optional(), mock: z.boolean().optional() }),
])
const memberSchema = z.object({
  id: z.string(), name: nameSchema,
  // narrator（解读助理）是 0.9.70 的一等只读角色：只看板、只在自己对话里向用户转述，
  // 不参与派工/报告/验收/统计。运行时按配置自动加入，不经 plan()/swarm_assign。
  role: z.enum(['coordinator', 'worker', 'verifier', 'auditor', 'monitor', 'narrator']),
  brief: z.string(), group: z.string().optional(), reviewer: z.string().optional(),
  briefNo: postNo.optional(),
  // 显示名（可中文）只是 UI 标签，不参与 @提及/唤醒/验收匹配。它必须出现在 schema 里：
  // zod 会剥掉未声明的键，0.7.0 就是因为漏了这一行，plan() 写进去的 displayName
  // 在 apply 与 wire 两处被静默丢弃，界面上永远只显示 @别名。
  displayName: z.string().optional(),
  cwd: z.string().optional(), route: routeSchema.optional(),
  // 文件归属：并行施工时谁负责哪些路径。重叠会被 plan() 直接拒绝，
  // 这样「各自在自己的 worktree 里改自己的文件」是协议保证的，而不是口头约定。
  owns: z.array(z.string()).optional(),
  // 可执行的验收项：命令 → 期望输出。自由文本的 brief 没法被验收者「直接跑」，
  // 于是只能自由发挥；这一项就是把验收从「判断」变成「比对」的载体。
  acceptance: z.array(z.object({ command: z.string(), expect: z.string() })).optional(),
  routeOrigin: z.enum(['explicit', 'default', 'inherited']).optional(), pendingRoute: z.boolean().optional(),
  isolated: z.boolean().optional(), checkout: checkoutSchema.optional(),
  started: z.boolean(), state: z.enum(['waiting', 'working', 'paused', 'killed']),
  cursor: z.number().int().nonnegative(), report: z.number().int().nonnegative(),
  deliveryHold: z.enum(['capacity', 'closing']).nullable().optional(),
  verdict: z.enum(['pending', 'changes', 'pass']), fault: z.string().optional(),
})
const postSchema = z.object({
  no: z.number().int().positive(), at: z.string(), from: z.string(), to: z.array(z.string()),
  kind: z.enum(['goal', 'brief', 'post', 'report', 'review', 'monitor', 'notice', 'finish']),
  text: z.string(), fact: factSchema.optional(),
  // Store the selected CLI candidates with the proposal. Never infer a route
  // from prose, later rule edits or an unrelated member with the same job.
  cliCandidates: z.array(z.object({ name: nameSchema, role: z.enum(['worker', 'auditor']), route: routeSchema })).optional(),
})
const boardSchema = z.object({
  id: z.string(), title: z.string(), objective: z.string(),
  phase: z.enum(['active', 'complete', 'stopped']),
  members: z.array(memberSchema), posts: z.array(postSchema),
})
const stateSchema = z.object({ rootId: z.string(), inherited: z.number().int().nonnegative(),
  checkout: checkoutSchema.nullable(), allowedRoutes: z.array(routeSchema).nullable(), board: boardSchema.nullable() })
const deltaSchema = z.object({
  rootId: z.string(), boardId: z.string(), version: z.literal(1),
  open: boardSchema.optional(), title: z.string().optional(),
  add: z.array(memberSchema).optional(),
  update: z.array(memberSchema.partial().required({ id: true })).optional(),
  posts: z.array(postSchema.omit({ no: true })).optional(),
  phase: z.enum(['complete', 'stopped']).optional(),
})

export const projection = {
  key: KEY, stateVersion: 1, stateSchema,
  init: (header, inherited = 0) => ({ rootId: header.id, inherited, checkout: null, allowedRoutes: null, board: null }),
  apply(state, event) {
    // Legacy DSH releases recorded the allowlist in the Session. Current releases
    // keep it in the Host settings service; runtime.js uses this projection only
    // when that service is unavailable, so a stale event cannot override it.
    if (event.type === 'subagent/model-selection-policy' && state.allowedRoutes === null) {
      const routes = z.array(routeSchema).safeParse(event.data?.allowedModels)
      return { ...state, allowedRoutes: routes.success ? routes.data : [] }
    }
    if (event.ignorable !== true || event.seq < state.inherited) return state
    if (event.type === WORKTREE) {
      const checkout = checkoutSchema.safeParse(event.data)
      return checkout.success ? { ...state, checkout: checkout.data } : state
    }
    if (event.type !== EVENT || event.data?.rootId !== state.rootId) return state
    const parsed = deltaSchema.safeParse(event.data)
    if (!parsed.success) {
      const board = state.board
      if (board?.phase !== 'active' || board.id !== event.data.boardId) return state
      // Broken plugin data can stop its own run; the host Session must remain readable.
      const at = new Date(event.time)
      const p = { no: board.posts.length + 1, at: Number.isNaN(at.getTime()) ? board.posts.at(-1)?.at ?? '' : at.toISOString(), from: 'system',
        to: [], kind: 'notice', text: 'Whale Pod stopped at an unreadable board record #' + event.seq + '.' }
      return { ...state, board: { ...board, phase: 'stopped', posts: board.posts.concat(p) } }
    }
    const delta = parsed.data
    if (delta.open) return { ...state, board: delta.open }
    const board = state.board
    if (!board || board.phase !== 'active' || board.id !== delta.boardId) return state
    // An older writer records a revision as a member update plus a free-text
    // post in the same delta. Recover the numbered assignment on journal replay
    // (including after a rollback) without interpreting a user's ordinary post.
    for (const [index, post] of (delta.posts ?? []).entries()) {
      if (!post.fact && post.kind === 'notice' && post.from === LEAD) {
        const removed = delta.update?.find(change => change.state === 'killed')
        const member = removed && board.members.find(m => m.id === removed.id)
        if (member && post.text === 'Retired @' + member.name) {
          const transfers = delta.update.filter(change => typeof change.reviewer === 'string')
          post.fact = { type: 'retire', memberId: member.id, workers: transfers.map(change => change.id),
            ...(transfers.length && { nextReviewer: transfers[0].reviewer }) }
        }
      }
      if (post.fact || post.kind !== 'post' || !post.text.startsWith(revisionPrefix)) continue
      const worker = board.members.find(m => m.role === 'worker' && post.to.length === 1 && post.to[0] === m.name)
      const update = worker && delta.update?.find(change => change.id === worker.id && change.report === 0
        && change.verdict === 'pending' && change.brief === post.text.slice(revisionPrefix.length))
      if (!update) continue
      update.briefNo = board.posts.length + index + 1
      post.fact = { type: 'brief', memberId: worker.id, brief: update.brief, reviewer: worker.reviewer }
    }
    let members = board.members
    if (delta.add?.length) members = members.concat(delta.add)
    if (delta.update?.length) {
      members = members.map(member => {
        const changes = delta.update.filter(item => item.id === member.id)
        return changes.length ? Object.assign({}, member, ...changes) : member
      })
    }
    const posts = delta.posts?.length ? board.posts.concat(delta.posts.map((post, index) =>
      ({ ...post, no: board.posts.length + index + 1 }))) : board.posts
    return { ...state, board: {
      ...board, title: delta.title ?? board.title, phase: delta.phase ?? board.phase, members, posts,
    } }
  },
  wire: { summary: false, viewSchema: boardSchema.nullable(), view: state => state.board },
}

export function note(from, to, kind, text) {
  return { at: new Date().toISOString(), from, to: [...new Set(to)], kind, text }
}

function member(name, role, brief, fields = {}) {
  return { id: randomUUID(), name, role, brief, started: false, state: 'waiting',
    cursor: 0, report: 0, verdict: 'pending', ...fields }
}

export function openBoard(root, objective) {
  const selection = root.model.current()
  return {
    id: randomUUID(), title: objective.split(/\r?\n/)[0].slice(0, 90), objective, phase: 'active',
    members: [
      member(LEAD, 'coordinator', '分工、处理分歧并根据验证结果汇总。', {
        id: root.id, started: true, ...(selection && { route: { provider: selection.provider, model: selection.model,
          ...(selection.reasoningEffort && { reasoningEffort: selection.reasoningEffort }) } }),
      }),
      member(MONITOR, 'monitor', '全员空闲且目标未完成时提醒协调者。'),
    ],
    posts: [{ ...note('user', [LEAD], 'goal', objective), no: 1 }],
  }
}

/**
 * Copy a member/default route without dropping its executor dimension.
 *
 * Old DSH routes keep their exact shape (no executor key is added; an explicit
 * executor:'dsh' is treated as DSH and stripped). CLI routes serialize as the
 * canonical `{ executor, cliModel?, cliReasoningEffort? }` and reject any mixed DSH fields fail-closed.
 */
function copyRoute(route) {
  if (!route || typeof route !== 'object') return route
  const executor = route.executor
  if (executor === undefined || executor === null || executor === '' || executor === 'dsh') {
    cliSelection(executor, route)
    if (executor === undefined) return route
    const { executor: _dsh, ...rest } = route
    return rest
  }
  if (!isCliExecutor(executor)) {
    throw new Error(`Invalid route executor "${String(executor)}": expected dsh, codex, agy, grok or opencode.`)
  }
  const mixed = ['provider', 'model', 'reasoningEffort'].some(key => {
    const value = route[key]
    return value !== undefined && value !== null && value !== '' && String(value).trim() !== ''
  })
  if (mixed) {
    throw new Error(`Invalid route: executor "${executor}" cannot be combined with provider, model or reasoningEffort.`)
  }
  return { executor, ...cliSelection(executor, route) }
}

/**
 * The read-only interpreter member the runtime adds to a round when `narrator` is enabled.
 *
 * Fixed name `assistant` (reserved in alias.js so no worker can take it), no reviewer, no brief
 * numbering, no report/verifier duties. It exists so the user always has a subagent conversation
 * that explains the board in plain language; everything else excludes role `narrator`.
 */
export function narratorMember(route) {
  if (route && isCliExecutor(route.executor)) {
    throw new Error('Only worker, verifier and auditor can use a CLI executor; the narrator only supports DSH.')
  }
  return member('assistant', 'narrator',
    '只读解读助理：读取共享讨论板，把进展、证据与验收结论用平实中文向用户解释。不执行任务、不发帖、不验收。',
    // 配置了 narratorRoute 时，解读助理带着显式路由启动（受宿主允许列表与黑名单约束）。
    // 留空则保持原样：不带 route，沿用既有默认行为。
    { displayName: '解读助理', ...(route ? { route: copyRoute({ ...route }), routeOrigin: 'explicit' } : {}) })
}

export function nonblank(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${field} requires text.`)
  return value.trim()
}

export function byName(board, name) {
  const found = board.members.find(m => m.name === name)
  if (!found) throw new Error(`Unknown swarm member @${name}.`)
  return found
}

/**
 * Normalize one ownership spec with POSIX path semantics so `src/x`, `./src/x`,
 * `src\x`, `src//x`, `src/./x` and `src/a/../x` compare equal.
 *
 * `..` is clamped at the repository root: a claim can never escape above it, and
 * a path that collapses to the root itself (`.`, `./`, `..`, `/`) is returned as
 * `.` and covers every other path in `ownsCollide`.
 */
const ownsPath = value => {
  const segments = []
  for (const part of String(value).trim().replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') { segments.pop(); continue }
    segments.push(part)
  }
  return segments.length ? segments.join('/').toLowerCase() : '.'
}

/** Two ownership specs collide when either path is a prefix of the other (`src` covers `src/x`); `.` covers all. */
const ownsCollide = (a, b) => a === '.' || b === '.' || a === b || a.startsWith(b + '/') || b.startsWith(a + '/')

/** Reject overlapping file ownership so parallel workers never edit the same file. */
function assertOwnershipFree(board, batch) {
  const claims = []
  for (const item of board.members) {
    if (item.state === 'killed' || !Array.isArray(item.owns)) continue
    // 改判自己（revise）时，自己原有的声明不算冲突。
    if (batch.some(spec => spec.id && spec.id === item.id)) continue
    for (const path of item.owns) claims.push({ name: item.name, path: ownsPath(path) })
  }
  for (const spec of batch) {
    if (!Array.isArray(spec.owns) || !spec.owns.length) continue
    const mine = spec.owns.map(path => ({ name: spec.name.trim(), path: ownsPath(nonblank(path, 'owns')) }))
    for (const claim of mine) {
      const hit = claims.find(other => ownsCollide(claim.path, other.path))
      if (hit) throw new Error(`@${claim.name} claims ${claim.path}, which @${hit.name} already owns. Split the files or run the work in sequence.`)
    }
    claims.push(...mine)
  }
}

// Commit all assignments and public briefs before any child can read the board.
export function plan(board, args, defaultRoute, defaultOrigin = 'inherited', roleRoutes = {}) {
  // 配置里的角色默认路由（verifierRoute / auditorRoute）：优先于协调者继承/宿主默认，
  // 低于本次调用显式给出的 verifier_route / worker.route。它们按显式路由记录来源，
  // 因而必须像显式选择一样通过宿主允许列表与 blockedModels 校验。
  const configuredVerifierRoute = roleRoutes?.verifierRoute
  const configuredAuditorRoute = roleRoutes?.auditorRoute
  if (!Array.isArray(args.workers) || !args.workers.length) throw new Error('Supply at least one worker.')
  const existing = new Set(board.members.map(m => m.name))
  const groups = new Set(board.members.map(m => m.group).filter(Boolean))
  assertOwnershipFree(board, args.workers)
  for (const spec of args.workers) {
    if (spec.role !== undefined && !['worker', 'auditor'].includes(spec.role)) throw new Error('worker role must be worker or auditor.')
  }
  const names = args.workers.map(spec => {
    const name = validAlias(nonblank(spec.name, 'name'))
    if (existing.has(name) || groups.has(name)) throw new Error(`Name already in use: ${name}`)
    existing.add(name)
    return name
  })
  // An auditor is an independent acceptance worker: it delivers a report, and nobody signs it off —
  // so it gets no auto-assigned verifier and stays out of the verifier grouping below.
  const workerSpecs = args.workers.filter(spec => spec.role !== 'auditor')
  const auditorSpecs = args.workers.filter(spec => spec.role === 'auditor')
  const workerNames = workerSpecs.map(spec => String(spec.name).trim())
  const add = [], posts = []
  let verifierCount = board.members.filter(m => m.role === 'verifier').length
  // 验收者由谁当：`separate`（默认）与旧行为一致——按每四人一个验收者分批；`self` 让小队伍
  // 不另派验收员，由协调者自己验一轮，省掉一个 agent。auto 暂与 separate 同义：把「按人数自动
  // 分级」做成默认会影响所有既有的 1–2 人派单（实测会让 runtime 套件挂住），先只提供显式开关，
  // 默认分级留到单独一版验证后再改。
  const verifyMode = String(args.verify ?? 'auto')
  if (!['auto', 'self', 'separate'].includes(verifyMode)) throw new Error('verify must be auto, self or separate.')
  const separate = verifyMode !== 'self'
  let i = 0
  for (let groupsLeft = separate ? Math.ceil(workerNames.length / 4) : 1; groupsLeft > 0 && workerNames.length > 0; groupsLeft--) {
    let reviewer = LEAD
    if (separate) {
      verifierCount++
      reviewer = verifierCount === 1 ? 'verifier' : `verifier-${verifierCount}`
    }
    const batch = workerSpecs.slice(i, i + (separate ? Math.ceil((workerNames.length - i) / groupsLeft) : workerNames.length - i))
    const targets = workerNames.slice(i, i + batch.length).map(n => '@' + n).join(', ')
    // 验收者由运行时自动创建，客户端不会为它生成显示名；这里给一个可读的默认标签，
    // 否则关系图/成员卡上只有 @别名，与新队伍里带显示名的执行者显得格格不入。
    // 显式传入的 verifier_display_name 优先，其次取本组第一个执行者的显示名（或别名）。
    const explicitLabel = String(args.verifier_display_name ?? '').trim()
    const batchLabel = String(batch.find(spec => String(spec.displayName || '').trim())?.displayName
      ?? batch[0]?.name ?? '').trim().slice(0, 16)
    const verifierDisplayName = explicitLabel ? explicitLabel.slice(0, 24)
      : batchLabel ? `验收 · ${batchLabel}`.slice(0, 24) : ''
    const verifierRouteChosen = args.verifier_route || configuredVerifierRoute || defaultRoute
    const verifierRouteExplicit = Boolean(args.verifier_route || configuredVerifierRoute)
    const verifierFields = {
      ...(verifierDisplayName && { displayName: verifierDisplayName }),
      ...(verifierRouteChosen ? { route: copyRoute(verifierRouteChosen),
        routeOrigin: verifierRouteExplicit ? 'explicit' : defaultOrigin } : {}),
    }
    // 验收的价值在于「独立判断」，不在于「独立重做」。旧文案要求 exercise the stated acceptance
    // criteria，结果验收者把作者已经给出证据的环境事实（哈希、版本、安装路径）和整轮测试重演一遍，
    // 线性烧 token 却几乎不提高置信度。现在明确收窄：只核「结论所依赖的那些主张」。
    // 有结构化验收项时直接把它们摊进验收简报：验收者只需要「跑这条命令、比对这段输出」，
    // 不需要自己猜该验什么——猜是复算哈希、重跑全套的根源。
    const checks = []
    for (const spec of batch) {
      for (const item of spec.acceptance ?? []) {
        checks.push(`@${String(spec.name).trim()}: \`${nonblank(item?.command, 'acceptance.command')}\` → \`${nonblank(item?.expect, 'acceptance.expect')}\``)
      }
    }
    const acceptanceText = checks.length
      ? ` Run exactly these declared acceptance commands and compare their actual output: ${checks.join('; ')}. If one cannot run, say why instead of inventing a substitute check.`
      : ''
    const check = separate ? member(reviewer, 'verifier',
      `Verify ${targets} against the acceptance criteria in each brief, not by redoing the work. Read the delivered `
      + `artifacts and recompute only what the report leaves unproven or what the verdict actually turns on. Skip facts `
      + `the report already established and nobody disputes (version strings, file hashes, install paths, a second `
      + `full-suite run). Read the diff before the summary: check it stays inside each worker's declared file ownership, `
      + `that it does what the brief asked, and that no assertion was weakened or deleted just to make tests pass. Reuse `
      + `the worker's test output only when it names the same base/head; once the snapshot moves that evidence is void. `
      + `Cover what crosses pieces: when the change touches a shared module or something its callers depend on, check the `
      + `seam itself — all modules can be green individually and still fail where they meet. `
      // 0.9.70：验收必须逐条记录独立核验（claim/method/command/observed/outcome），
      // 「通过」至少要有一条已证实的主张——没有这一栏，验收就只是一句复述。
      + `Record what you actually verified: every swarm_review carries a verification array with one entry per `
      + `claim you checked — claim, method (rerun or inspect), the exact command when you reran it, what you `
      + `observed, and outcome (confirmed, refuted or unverified); a pass needs at least one confirmed entry, `
      + `and confirmed means you saw it yourself, not that the report said so. `
      + `Send one swarm_review per report: pass with a one-line reason plus the residual risk you did not cover, or `
      + `changes with file:line, observed behaviour and expected behaviour. If the coordinator later asks for one cross-module smoke on the merged commit, it is a declared post-merge check: run it on the commit you are given and report that commit on the board — never a changes review of a worker whose own checks passed. In a shared directory the merged line is the working tree after the coordinator commits it; name that commit.${acceptanceText}`,
      verifierFields) : null
    if (check) {
      add.push(check)
      posts.push({ ...note(LEAD, [reviewer], 'brief', check.brief),
        fact: { type: 'brief', memberId: check.id, brief: check.brief } })
    }
    for (const spec of batch) {
      const fields = { reviewer, briefNo: board.posts.length + posts.length + 1 }
      // 显示名只是 UI 标签；协议仍用 @name。
      if (spec.displayName) fields.displayName = String(spec.displayName).slice(0, 24)
      if (spec.route || defaultRoute) {
        fields.route = copyRoute(spec.route ?? defaultRoute)
        fields.routeOrigin = spec.route ? 'explicit' : defaultOrigin
      }
      if (spec.group) {
        fields.group = validAlias(spec.group)
        if (existing.has(fields.group)) throw new Error(`Group collides with member @${fields.group}.`)
      }
      if (spec.cwd) fields.cwd = nonblank(spec.cwd, 'cwd')
      if (spec.isolated) fields.isolated = true
      if (Array.isArray(spec.owns) && spec.owns.length) fields.owns = spec.owns.map(path => nonblank(path, 'owns'))
      if (Array.isArray(spec.acceptance) && spec.acceptance.length) {
        fields.acceptance = spec.acceptance.map(item => ({
          command: nonblank(item?.command, 'acceptance.command'),
          expect: nonblank(item?.expect, 'acceptance.expect'),
        }))
      }
      const worker = member(spec.name.trim(), 'worker', nonblank(spec.brief, 'brief'), fields)
      add.push(worker)
      posts.push({ ...note(LEAD, [worker.name], 'brief', worker.brief),
        fact: { type: 'brief', memberId: worker.id, brief: worker.brief, reviewer } })
      // 没有独立验收员时（verify: self），验收项没有「验收者简报」可以承载——它只存在
      // 成员的 acceptance 字段里，板上看不见。协调者代验时正是最需要看到它的，所以单独发一条。
      if (!separate && Array.isArray(fields.acceptance) && fields.acceptance.length) {
        posts.push({ ...note(LEAD, [LEAD], 'post',
          `Acceptance for @${worker.name} (coordinator verifies this one): `
          + `run exactly these and compare the actual output: ${acceptanceLines(worker.name, fields.acceptance).join('; ')}.`) })
      }
    }
    i += batch.length
  }
  for (const spec of auditorSpecs) {
    const fields = { reviewer: LEAD, briefNo: board.posts.length + posts.length + 1 }
    if (spec.displayName) fields.displayName = String(spec.displayName).slice(0, 24)
    const auditorRouteChosen = spec.route || configuredAuditorRoute || defaultRoute
    if (auditorRouteChosen) {
      fields.route = copyRoute(auditorRouteChosen)
      fields.routeOrigin = (spec.route || configuredAuditorRoute) ? 'explicit' : defaultOrigin
    }
    if (spec.group) {
      fields.group = validAlias(spec.group)
      if (existing.has(fields.group)) throw new Error(`Group collides with member @${fields.group}.`)
    }
    if (spec.cwd) fields.cwd = nonblank(spec.cwd, 'cwd')
    if (spec.isolated) fields.isolated = true
    if (Array.isArray(spec.owns) && spec.owns.length) fields.owns = spec.owns.map(path => nonblank(path, 'owns'))
    if (Array.isArray(spec.acceptance) && spec.acceptance.length) {
      fields.acceptance = spec.acceptance.map(item => ({
        command: nonblank(item?.command, 'acceptance.command'),
        expect: nonblank(item?.expect, 'acceptance.expect'),
      }))
    }
    const auditor = member(spec.name.trim(), 'auditor', nonblank(spec.brief, 'brief'), fields)
    add.push(auditor)
    posts.push({ ...note(LEAD, [auditor.name], 'brief', auditor.brief),
      fact: { type: 'brief', memberId: auditor.id, brief: auditor.brief, reviewer: LEAD } })
  }
  return { ...(args.title && { title: nonblank(args.title, 'title') }), add, posts }
}

export function recipients(board, addresses, from) {
  const live = board.members.filter(m => m.state !== 'killed')
  const targets = new Set()
  for (const raw of addresses) {
    const address = raw.replace(/^@/, '').toLowerCase()
    let matches
    if (address === 'all') matches = live
    else if (address === 'lead') matches = live.filter(m => m.role === 'coordinator')
    else if (address === 'workers' || address === 'verifiers') matches = live.filter(m => m.role + 's' === address)
    else matches = live.filter(m => m.name === address || m.group === address)
    if (!matches.length) throw new Error(`Unknown or retired mention @${address}.`)
    for (const m of matches) if (m.name !== from && m.role !== 'monitor') targets.add(m.name)
  }
  return [...targets]
}

export function parseMentions(text) {
  // Ignore email addresses and inline words. Chinese punctuation is a delimiter.
  return [...text.matchAll(/(?<![a-zA-Z0-9_@.+-])@([a-z][a-z0-9-]{0,31})(?![a-zA-Z0-9_-])/g)].map(hit => hit[1])
}

export function message(board, from, text, to = parseMentions(text)) {
  return { posts: [note(from, recipients(board, to, from), 'post', nonblank(text, 'message'))] }
}

/** Render one worker's executable acceptance checks the way the verifier brief states them. */
const acceptanceLines = (name, acceptance) => (acceptance ?? []).map(item =>
  `@${String(name).trim()}: \`${nonblank(item?.command, 'acceptance.command')}\` → \`${nonblank(item?.expect, 'acceptance.expect')}\``)

const normalizeAcceptance = acceptance => acceptance.map(item => ({
  command: nonblank(item?.command, 'acceptance.command'),
  expect: nonblank(item?.expect, 'acceptance.expect'),
}))

// 改判可以连「文件归属」和「可执行验收项」一起换。只换 brief 会留下旧的 acceptance——
// 验收者照样跑旧命令、按旧标准签收，而协调者以为验收标准已经变了。
export function revise(board, from, worker, brief, expectedBriefNo, patch = {}) {
  if (!['worker', 'auditor'].includes(worker.role) || worker.state === 'killed') throw new Error('Select an assigned worker.')
  if (expectedBriefNo !== undefined && expectedBriefNo !== briefVersion(board, worker)) {
    throw new Error('The brief changed while you were editing. Copy your draft and reopen the latest brief before saving.')
  }
  brief = nonblank(brief, 'replacement brief')
  const update = { id: worker.id, brief, briefNo: board.posts.length + 1, report: 0, verdict: 'pending' }
  if (patch.owns !== undefined) {
    if (!Array.isArray(patch.owns)) throw new Error('owns must list the files this worker now owns.')
    assertOwnershipFree(board, [{ name: worker.name, id: worker.id, owns: patch.owns }])
    update.owns = patch.owns.map(path => nonblank(path, 'owns'))
  }
  if (patch.acceptance !== undefined) {
    if (!Array.isArray(patch.acceptance)) throw new Error('acceptance must be an array of command/expect checks.')
    update.acceptance = normalizeAcceptance(patch.acceptance)
  }
  const posts = [{ ...note(from, [worker.name], 'post', revisionPrefix + brief),
    fact: { type: 'brief', memberId: worker.id, brief, reviewer: worker.reviewer } }]
  // 验收标准/归属换了就必须让验收者知道：它手里的旧命令和旧范围都已经过期。
  const changed = []
  if (update.acceptance !== undefined) {
    changed.push(`Acceptance for @${worker.name} changed. The previous commands are void; re-verify against these — `
      + `run exactly them and compare the actual output: ${acceptanceLines(worker.name, update.acceptance).join('; ')}.`)
  }
  if (update.owns !== undefined) {
    changed.push(update.owns.length
      ? `File ownership for @${worker.name} is now: ${update.owns.join(', ')}. Keep the diff inside it.`
      : `@${worker.name} no longer claims exclusive file ownership.`)
  }
  if (changed.length) posts.push({ ...note(from, [worker.reviewer || LEAD], 'post', changed.join(' ')) })
  return { update: [update], posts }
}

export function retire(board, m, options = {}) {
  if (!['worker', 'verifier', 'auditor'].includes(m.role) || m.state === 'killed') throw new Error('Select a current worker or verifier.')
  // 退员会把成员置 killed，而 review 只认 live 验收者与成员——「先退休后验收」会让最后那份
  // 报告永久悬空、谁也不能签。这里直接拒绝，除非调用方显式声明作废（作废会记进板史）。
  const pending = m.role === 'worker' && m.report > 0 && m.verdict === 'pending'
  if (pending && !options.voidReports) {
    throw new Error('@' + m.name + ' still has pending report #' + m.report
      + '. Review it first, or retire with voidReports to void it explicitly.')
  }
  const fact = { type: 'retire', memberId: m.id, workers: [] }
  if (pending) fact.voidedReport = m.report
  const delta = { update: [{ id: m.id, state: 'killed' }], posts: [{ ...note(LEAD, [], 'notice', 'Retired @' + m.name), fact }] }
  const workers = board.members.filter(w => w.reviewer === m.name && w.state !== 'killed')
  if (workers.length) {
    const index = board.members.filter(v => v.role === 'verifier').length + 1
    const reviewer = 'verifier-' + index
    fact.nextReviewer = reviewer
    fact.workers = workers.map(worker => worker.id)
    // 替补验收员接手的是原验收员名下同一批 worker 的验收标准。原 plan() 已经把声明过的
    // acceptance 命令与 verification/residualRisk 约束写进验收简报；退员重派时若只剩一句
    // 「接管」，替补就会拿着空标准签收。这里把接手 worker 当前的 acceptance 与约束原样补回
    // 到替补简报（连同 brief 帖子与成员字段），没有声明验收项时保持原文不变。
    const checks = workers.flatMap(w => acceptanceLines(w.name, w.acceptance))
    const acceptanceText = checks.length
      ? ' The previous verifier retired; the acceptance criteria stay the same. Verify against the declared checks,'
        + ' not by redoing the work. Record what you actually verified in the verification array (claim, method,'
        + ' observed, outcome); a pass needs at least one confirmed entry and names the residual risk you did not cover.'
        + ' Run exactly these declared acceptance commands and compare their actual output: ' + checks.join('; ')
        + '. If one cannot run, say why instead of inventing a substitute check.'
      : ''
    const brief = 'Take over independent verification for ' + workers.map(w => '@' + w.name).join(', ') + '.' + acceptanceText
    // 替补验收者沿用原验收者的显示名，避免退员后同一批人在 UI 上突然只剩 @别名。
    // routeOrigin 必须一起继承：只抄 route 会让「显式选择」在替补节点上退化成来源未知，
    // 而来源未知时按 fail-closed 推断只在「路由 ≠ 协调者模型」时成立；一旦被撤销的显式路由
    // 恰好等于协调者模型，就会误判成继承并被放行。
    delta.add = [member(reviewer, 'verifier', brief, {
      ...(m.displayName && { displayName: m.displayName }),
      ...(m.route ? { route: copyRoute(m.route) } : {}),
      ...(m.routeOrigin && { routeOrigin: m.routeOrigin }),
    })]
    delta.posts.push({ ...note(LEAD, [reviewer], 'brief', brief),
      fact: { type: 'brief', memberId: delta.add[0].id, brief } })
    for (const w of workers) {
      delta.update.push({ id: w.id, reviewer })
      if (w.report && w.verdict === 'pending')
        delta.posts.push(note(LEAD, [reviewer], 'post', 'Review @' + w.name + ' report #' + w.report + '.'))
    }
  }
  return delta
}

// 0.9.70：报告的正文里直接摊开结构化自测证据（命令 + 结果 + 输出/证据位置），
// 让「测了什么、凭啥过」在讨论板原文上就能看见——不只是塞进 fact 给 UI 画卡片。
// 渲染规则与 fact 的字段一一对应：卡片读 fact，正文读这段文本，两处不重复解释。
function reportEvidenceText(details = {}) {
  const lines = []
  if (details.changes !== undefined) lines.push('Changes: ' + details.changes)
  if (Array.isArray(details.checks) && details.checks.length) {
    lines.push('Checks:')
    for (const check of details.checks) {
      const where = [check.output, check.evidenceRef].filter(Boolean).join(' · ')
      lines.push(`- [${check.result}] ${check.command}${where ? ' -> ' + where : ''}`)
    }
  }
  if (details.notRun !== undefined) lines.push('Not run: ' + details.notRun)
  return lines.length ? '\n' + lines.join('\n') : ''
}

/** Validate and normalize the structured self-check fields of a report. */
function normalizeReportEvidence(details = {}) {
  const out = {}
  if (details.changes !== undefined) out.changes = nonblank(details.changes, 'changes')
  if (details.notRun !== undefined) out.notRun = nonblank(details.notRun, 'notRun')
  if (details.checks !== undefined) {
    if (!Array.isArray(details.checks) || !details.checks.length) {
      throw new Error('checks must list at least one { command, result } entry.')
    }
    out.checks = details.checks.map((check, index) => {
      if (check === null || typeof check !== 'object') {
        throw new Error(`checks[${index}] must be an object with command and result.`)
      }
      const entry = { command: nonblank(check.command, `checks[${index}].command`) }
      if (!['pass', 'fail', 'not_run'].includes(check.result)) {
        throw new Error(`checks[${index}].result must be pass, fail or not_run.`)
      }
      entry.result = check.result
      if (check.output !== undefined) entry.output = nonblank(check.output, `checks[${index}].output`)
      if (check.evidenceRef !== undefined) entry.evidenceRef = nonblank(check.evidenceRef, `checks[${index}].evidenceRef`)
      return entry
    })
  }
  return out
}

export function report(board, worker, evidence, briefNo, details = {}) {
  worker = board.members.find(person => person.id === worker.id)
  if (!['worker', 'auditor'].includes(worker?.role) || worker.state === 'killed') throw new Error('Only an assigned worker can submit work.')
  if (worker.isolated && !worker.checkout) throw new Error('Create the assigned worktree before reporting.')
  let currentBrief = worker.briefNo
  if (currentBrief == null) {
    const briefs = board.posts.filter(post => briefOf(post, worker) != null)
    currentBrief = briefs.at(-1)?.no
    // A pre-upgrade tool call can safely omit the reference only for an
    // unchanged, delivered first assignment written by the legacy Host.
    if (briefNo === undefined && briefs.length === 1 && !briefs[0].fact && briefs[0].kind === 'brief') briefNo = currentBrief
  }
  if (!Number.isSafeInteger(briefNo) || briefNo <= 0) {
    throw new Error('Submit against the numbered brief you received. Wait for the latest assignment, complete it, then pass its post number as brief.')
  }
  if (briefNo !== currentBrief) {
    // An outdated reference only needs a corrected resubmit once the cursor has
    // received the current brief; ending the turn is required solely while that
    // brief is still undelivered.
    const next = worker.cursor < currentBrief
      ? `End this turn to receive it, complete it, then resubmit with brief: ${currentBrief}.`
      : `Resubmit with brief: ${currentBrief}.`
    throw new Error(`Submitted numbered brief #${briefNo} is not current; current brief is #${currentBrief}. ${next}`)
  }
  if (worker.cursor < briefNo) {
    throw new Error(`Submitted numbered brief #${briefNo} is current, but cursor #${worker.cursor} has not received it. End this turn to receive the latest brief #${currentBrief}, complete it, then resubmit with brief: ${currentBrief}.`)
  }
  // 先校验结构字段再写板：一条非法的 checks 数组不能只把错误吞进 free text。
  const structured = normalizeReportEvidence(details)
  // CLI reports go through the same evidence gate as swarm_report; direct DSH
  // board.report() calls keep the legacy evidence-only contract.
  if (isCliExecutor(worker.route?.executor)) assertReportEvidence(structured, 'a CLI report')
  // The run result's mock flag is authoritative when the runtime supplies it; a
  // direct call defaults to the executor's own nature (only agy is simulated).
  const mock = typeof details.mock === 'boolean' ? details.mock : isMockCliExecutor(worker.route?.executor)
  let text = nonblank(evidence, 'evidence') + reportEvidenceText(structured)
  if (worker.checkout) text += '\nCheckout: ' + worker.checkout.path + '\nBranch: ' + worker.checkout.branch + '\nBase: ' + worker.checkout.baseCommit
  return { update: [{ id: worker.id, report: board.posts.length + 1, verdict: 'pending' }],
    posts: [{ ...note(worker.name, [worker.reviewer], 'report', text),
      fact: { type: 'report', memberId: worker.id, briefNo, reviewer: worker.reviewer, ...structured,
        ...(mock ? { mock: true } : {}) } }] }
}

export function review(board, verifier, args) {
  const worker = byName(board, args.worker)
  verifier = board.members.find(person => person.id === verifier.id)
  // 小队伍不另派验收员时，worker.reviewer 就是协调者（LEAD）：协调者以「验收者」身份签收。
  // 这条只对「本板上确实没有独立验收员」的成员生效——有 verifier 时协调者不能代签。
  const selfReviewed = worker.reviewer === LEAD && verifier?.role === 'coordinator'
  if (!(verifier?.role === 'verifier' || selfReviewed) || verifier.state === 'killed' || worker.role !== 'worker'
      || worker.reviewer !== verifier.name || worker.state === 'killed') {
    throw new Error('Only the assigned verifier (or the coordinator when no verifier was assigned) may review an active worker’s report.')
  }
  if (!worker.report || worker.report !== args.report || worker.verdict !== 'pending') {
    throw new Error('Review the latest pending report on the board.')
  }
  const current = deliveryFacts(worker, board.posts, board.members)
  if (!currentReport(worker, current) || current.review || current.reviewer !== verifier.name) {
    throw new Error('The pending report no longer matches this assignment or verifier. Read the board again.')
  }
  if (!['changes', 'pass'].includes(args.verdict)) throw new Error('Expected changes or pass.')
  const to = args.verdict === 'pass' ? [LEAD] : [worker.name]
  const evidence = nonblank(args.evidence, 'evidence')
  // 「通过」必须自带一条它没有覆盖的风险。没有这一栏时，`evidence: "ok"` 也能收队，
  // 验收就退化成盖章——Astra 的 80/20 就是要把这件事从「提示词希望」变成「结构上做不到」。
  const residualRisk = nonblank(args.residualRisk, 'residualRisk')
  if (residualRisk.length < 8) throw new Error('Name the residual risk you did not cover, in at least 8 characters.')
  // 0.9.70：签收必须逐条记录独立核验——claim/method/command/observed/outcome。
  // 「通过」还至少要有一条 outcome === 'confirmed' 的核验；否则 pass 仍然是盖章。
  if (!Array.isArray(args.verification) || !args.verification.length) {
    throw new Error('Record your verification entries: one array item per claim you checked (claim, method, observed, outcome).')
  }
  const verification = args.verification.map((entry, index) => {
    if (entry === null || typeof entry !== 'object') {
      throw new Error(`verification[${index}] must be an object with claim, method, observed and outcome.`)
    }
    const item = { claim: nonblank(entry.claim, `verification[${index}].claim`) }
    if (!['rerun', 'inspect'].includes(entry.method)) {
      throw new Error(`verification[${index}].method must be rerun or inspect.`)
    }
    item.method = entry.method
    if (entry.command !== undefined) item.command = nonblank(entry.command, `verification[${index}].command`)
    item.observed = nonblank(entry.observed, `verification[${index}].observed`)
    if (!['confirmed', 'refuted', 'unverified'].includes(entry.outcome)) {
      throw new Error(`verification[${index}].outcome must be confirmed, refuted or unverified.`)
    }
    item.outcome = entry.outcome
    if (entry.method === 'rerun' && entry.command == null) {
      throw new Error(`verification[${index}].command is required when method is rerun.`)
    }
    return item
  })
  if (args.verdict === 'pass' && !verification.some(entry => entry.outcome === 'confirmed')) {
    throw new Error('A pass verdict needs at least one verification entry with outcome confirmed.')
  }
  // Acceptance coverage is enforced here, in the board gate, so DSH tools and
  // one-shot CLI verifiers follow the exact same rule: every declared acceptance
  // command must be re-run with a confirmed outcome.
  if (args.verdict === 'pass' && Array.isArray(worker.acceptance) && worker.acceptance.length > 0) {
    const verifiedCommands = new Set(verification
      .filter(entry => entry.method === 'rerun' && entry.outcome === 'confirmed'
        && typeof entry.command === 'string')
      .map(entry => entry.command.trim())
      .filter(Boolean))
    const missing = worker.acceptance
      .map(item => String(item?.command ?? '').trim())
      .filter(command => command && !verifiedCommands.has(command))
    if (missing.length) {
      throw new Error('A pass verdict must cover every declared acceptance command in verification commands '
        + '(method: "rerun", non-empty command matching the acceptance command, outcome: "confirmed"). Missing acceptance command(s): '
        + missing.join(' | '))
    }
  }
  const verificationText = '\nVerification:\n' + verification.map(entry =>
    `- [${entry.outcome}/${entry.method}] ${entry.claim} -> ${entry.observed}${entry.command ? ` (command: ${entry.command})` : ''}`).join('\n')
  const mock = typeof args.mock === 'boolean' ? args.mock : isMockCliExecutor(verifier.route?.executor)
  return { update: [{ id: worker.id, verdict: args.verdict }],
    posts: [{ ...note(verifier.name, to, 'review',
      `@${worker.name} #${worker.report} [${args.verdict}] ${evidence}${verificationText}\nResidual risk: ${residualRisk}`),
      fact: { type: 'review', memberId: worker.id, workerName: worker.name, reviewerId: verifier.id,
        briefNo: current.briefNo, reportNo: worker.report, verdict: args.verdict, evidence, residualRisk, verification,
        ...(mock ? { mock: true } : {}) } }] }
}

export function finish(board, summary, seam = null) {
  const workers = board.members.filter(m => m.role === 'worker' && m.state !== 'killed')
  const auditors = board.members.filter(m => m.role === 'auditor' && m.state !== 'killed')
  if (!workers.length && !auditors.length) throw new Error('Assign workers before finishing.')
  const history = indexHistory(board)
  const missing = workers.filter(member => !currentPass(member, history.forMember(member)))
  if (missing.length) throw new Error(`Independent verification pending: ${missing.map(m => '@' + m.name).join(', ')}`)
  // 审计员交的是验收报告本身，没有 verifier 给它签字——报告落板即可收尾，没交才拦。
  const unreported = auditors.filter(member => !member.report || !currentReport(member, history.forMember(member)))
  if (unreported.length) {
    throw new Error(`Acceptance report pending: ${unreported.map(m => '@' + m.name).join(', ')}. `
      + 'An auditor needs no verifier sign-off, but its report has to be on the board.')
  }
  // 结构化的签收还必须带着残余风险；只有 v1 的纯文本 review（没有 fact）才豁免，
  // 否则旧板回放会永远结束不了。
  const undocumented = workers.filter(member => {
    const review = reviewOf(history.forMember(member).review)
    return review && review.residualRisk === undefined
  })
  if (undocumented.length) {
    throw new Error(`Verification has no recorded residual risk: ${undocumented.map(m => '@' + m.name).join(', ')}. `
      + 'Re-run swarm_review with residualRisk before finishing.')
  }
  // 合并线冒烟的结构门禁：两个及以上 worker 的轮次里，接缝是真实存在的风险，
  // 「没跑」和「跑了但过了」都必须留下凭据，否则收队被拒——闭锁不能只是措辞。
  const multi = workers.length >= 2
  let fact = {}
  if (seam && typeof seam === 'object') {
    const skip = String(seam.skipReason ?? '').trim()
    const commit = String(seam.commit ?? '').trim()
    if (skip) {
      if (skip.length < 8) throw new Error('Explain why no cross-module smoke applies, in at least 8 characters.')
      fact = { skipReason: skip, ...(seam.noRepoReason ? { noRepoReason: seam.noRepoReason } : {}),
        ...(seam.rewriteReason ? { rewriteReason: seam.rewriteReason } : {}) }
    } else if (commit || seam.command || seam.output) {
      if (!/^[0-9a-f]{7,40}$/i.test(commit)) throw new Error('The cross-module smoke must name the merge commit it ran on (7-40 hex chars).')
      fact = { commit, command: nonblank(seam.command, 'seam.command'), output: nonblank(seam.output, 'seam.output'),
        ...(seam.selfVerified ? { selfVerified: true } : {}),
        ...(seam.repo ? { repo: seam.repo } : {}),
        // 校验结果一律落盘：验过记 true/false，没验记 false —— 沉默不是通过。
        commitVerified: seam.commitVerified === true,
        ...(seam.noRepoReason ? { noRepoReason: seam.noRepoReason } : {}),
        ...(seam.rewriteReason ? { rewriteReason: seam.rewriteReason } : {}),
        ...(seam.commitOnHead !== undefined ? { commitOnHead: seam.commitOnHead } : {}) }
    }
  }
  if (multi && !fact.commit && !fact.skipReason) {
    throw new Error('This round had ' + workers.length + ' workers, so the merged line needs cross-module evidence: '
      + 'pass the merge commit, the command and its actual output, or a skipReason if no seam applies. '
      + 'Not running it is not a neutral state.')
  }
  return { phase: 'complete', posts: [{ ...note(LEAD, [], 'finish', nonblank(summary, 'summary')), fact: { type: 'finish', ...fact } }] }
}

export function line(p) {
  const to = p.to.length ? ' → ' + p.to.map(n => '@' + n).join(' ') : ''
  const assignment = p.fact?.type === 'brief' && p.fact.reviewer ? ` (swarm_report brief: ${p.no})` : ''
  return `#${p.no} ${p.at} @${p.from}${to} [${p.kind}]${assignment} ${p.text}`
}

function rosterDeliveryHints(board, m) {
  if (m.state === 'killed') return []
  const pending = pendingForMember(board, m).filter(post => post.from !== m.name)
  const hints = []
  if (m.role === 'verifier' && !m.started && pending.length === 0) {
    const cursor = m.cursor ?? 0
    if (board.posts.some(post => post.no > cursor && post.kind === 'brief' && post.to?.includes(m.name))) {
      hints.push('starts on first report or @mention (not stuck)')
    }
  }
  if (pending.length) hints.push(`queued:${pending.length}`)
  if (m.deliveryHold) hints.push(`hold:${m.deliveryHold}`)
  if (canResume(board, m, pending) && !isCliExecutor(m.route?.executor)) hints.push('can resume')
  return hints
}

export function boardText(board, { after = 0, member: filter, limit = 40, latest = false, kind, query, footer = 'command' } = {}) {
  if (!Number.isSafeInteger(after) || after < 0) throw new Error('after must be a non-negative post number.')
  const memberFilter = typeof filter === 'string' && filter.startsWith('@') ? filter.slice(1) : filter
  const kindFilter = typeof kind === 'string' && kind ? kind : undefined
  const queryFilter = typeof query === 'string' && query ? query.toLowerCase() : undefined
  // Filtering applies only to `matching` (posts and pagination); `history` below always indexes the full board.
  const matching = board.posts.filter(p => p.no > after
    && (!memberFilter || p.from === memberFilter || p.to.includes(memberFilter) || reviewOf(p)?.workerName === memberFilter)
    && (!kindFilter || p.kind === kindFilter)
    && (!queryFilter || p.text.toLowerCase().includes(queryFilter)))
  const page = latest ? matching.slice(-limit) : matching.slice(0, limit)
  const history = indexHistory(board)
  const roster = board.members.map(m => {
    const facts = history.forMember(m)
    const verdict = m.report ? recordedVerdict(m, facts) : m.verdict
    const routeLabel = isCliExecutor(m.route?.executor) ? cliRouteLabel(m.route) : m.route?.model
    const info = [m.role, m.state, routeLabel, m.reviewer && 'review @' + m.reviewer, m.briefNo && 'brief #' + m.briefNo,
      m.group && 'group @' + m.group, m.report && `#${m.report} ${verdict}`, m.fault, m.checkout?.path ?? m.cwd].filter(Boolean)
    const hints = rosterDeliveryHints(board, m)
    if (m.report && verdict === 'pass'
      && (reviewOf(facts.review)?.mock === true || facts.report?.fact?.mock === true)) hints.push('mock pass')
    return `@${m.name}  ${info.concat(hints).join(' · ')}`
  })
  const more = !latest && matching.length > page.length
    ? footer === 'tool'
      ? `\nMore posts available. Call swarm_board with after: ${page.at(-1).no}`
        + (memberFilter ? `, member: "${memberFilter}"` : '')
        + (kindFilter ? `, kind: "${kindFilter}"` : '')
        + (queryFilter !== undefined ? `, query: "${query}"` : '') + ' to continue.'
      : `\n/swarm board ${page.at(-1).no}${memberFilter ? ' @' + memberFilter : ''}`
    : ''
  return [`${board.title} [${board.phase}] · ${board.posts.length} posts`, ...roster, '', ...page.map(line)].join('\n') + more
}
