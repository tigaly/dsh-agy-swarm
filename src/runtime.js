import { resolve } from 'node:path'
import { listCliModels, assertCatalogSelection } from './cli-catalog.js'
import { cliRouteLabel, cliSelection } from './cli-models.js'
import { createCodexExecutor, probeCodex } from './cli-codex.js'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { createUserMessage } from '@deepseek-ai/dsh-llm'

import { EVENT, LEAD, MONITOR, byName, line, note, narratorMember, openBoard, plan, report, retire, review } from './board.js'
import { waitWithSignal } from './abort.js'
import { boardIsLive } from './auto.js'
import { MemberScheduler } from './scheduler.js'
import { repositoryOf } from './seam.js'
import { canResume, narratorTrigger, pendingForMember, recoveryTicket } from './delivery.js'
import { DEFAULT_MAX_WORKERS_PER_ROUND, assertRouteAllowed, resolveAutoAssignment } from './config.js'
import {
  DEFAULT_CLI_PERMISSION, assertCliAvailable, assertCliRouteShape, cliRunIsMock, createCliMock, isCliRoute, normalizeMemberRoute, parseCliResult, pendingVerificationTarget,
} from './cli-mock.js'
import { createGrokExecutor, probeGrok } from './cli-grok.js'
import { assertOpencodePermissionAllowed, createOpencodeExecutor, probeOpencode } from './cli-opencode.js'

// DSH parses user messages for slash commands. Tag injected guidance as a
// plugin notice and strip the command so it cannot re-enter this plugin.
export const GUIDANCE_SOURCE = Object.freeze({ kind: 'agy-swarm', form: 'notice', summary: 'Swarm guidance' })
/** Non-git workspace advisory appended to coordinator guidance; returns text only and never posts. */
export function noRepoAdvisory(scope, root) {
  try {
    const cwd = scope?.get?.('workingDirectory')?.get(root?.session)
    if (!cwd || repositoryOf(cwd)) return ''
    return ' You are working in ' + cwd + ', which is not a git repository. If this round will create or '
      + 'modify files, run git init and make the first commit now, before the workers write anything — '
      + 'otherwise nothing they produce can be reviewed, rolled back, or committed, and the round cannot finish '
      + 'without explaining why it needed no version control.'
  } catch { return '' }
}

/**
 * Optional preset contract for candidates that still lack BOTH acceptance checks and file ownership.
 * Rules may now preset owns/acceptance (see config.js normalizeWorker); only the bare candidates are
 * named here so the coordinator knows which briefs still need a swarm_manage revise. Returned as text
 * for the guidance/roster (not a board post, so post numbers stay stable).
 */
export function bareNotice(workers) {
  const bare = workers.filter(worker =>
    !(Array.isArray(worker.acceptance) && worker.acceptance.length)
    && !(Array.isArray(worker.owns) && worker.owns.length))
  if (!bare.length) return ''
  return ` These briefs came from role templates and carry no acceptance checks and no file ownership (${bare.map(worker => '@' + worker.name).join(', ')}), so nothing in them is machine-checkable. Starting is fine; when the round needs a real contract, revise them with swarm_manage before the work counts.`
}

const RATE_LIMIT_FAULT = /\bRATE_LIMIT\b|\b429\b|rate.?limit|too many requests|exceeded_current_quota/i

function sameFault(left, right) {
  const normalize = value => String(value ?? '')
    .replace(/\s*\(auto-retry in [^)]*\)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  const a = normalize(left)
  const b = normalize(right)
  if (!a || !b) return false
  if (a === b) return true
  return RATE_LIMIT_FAULT.test(a) && RATE_LIMIT_FAULT.test(b)
}

/**
 * 规则命中后的候选名单文本（任何入口都只提案，不自动建队）。
 *
 * 规则只会做关键词匹配，看不出「这件事一个人更快」或该如何拆解；所以无论是常驻开关
 * 触发的消息，还是显式 `/swarm <任务>` / `/swarm start <任务>` / Web 面板启动，规则命中
 * 都只把候选名单贴到板上，由协调者在同一回合里决定怎么派。但鲸群模式下每条消息都必须
 * 由 worker 处理：候选只是建议，协调者必须用 swarm_assign 派至少一个 worker，即使是
 * 简单问题/小任务也不得自己回答或动手。
 */
export function proposalText(assignment, defaultRoute) {
  const rules = assignment.rules.map(rule => rule.name).join(', ')
  const inherited = defaultRoute?.provider && defaultRoute?.model
    ? `${defaultRoute.provider}/${defaultRoute.model}`
    : 'the coordinator model'
  const roster = assignment.workers.map((worker, index) => {
    const route = isCliRoute(worker.route)
      ? `${cliRouteLabel(worker.route)}${worker.route.executor === 'agy' ? ' (mock)' : ''}`
      : worker.route ? `${worker.route.provider}/${worker.route.model}` : `${inherited} (inherited)`
    const label = worker.displayName ? ` (${worker.displayName})` : ''
    const selection = isCliRoute(worker.route) ? ' · route ' + JSON.stringify(worker.route) : ''
    const lines = [`${index + 1}. @${worker.name}${label} · ${route}${selection}`, `   ${worker.brief}`]
    if (Array.isArray(worker.owns) && worker.owns.length) {
      lines.push(`   - owns: ${worker.owns.join(', ')}`)
    }
    if (Array.isArray(worker.acceptance) && worker.acceptance.length) {
      for (const item of worker.acceptance) {
        lines.push(`   - acceptance: ${item.command} -> ${item.expect}`)
      }
    }
    return lines.join('\n')
  })
  const hasPreset = assignment.workers.some(worker =>
    (Array.isArray(worker.owns) && worker.owns.length) || (Array.isArray(worker.acceptance) && worker.acceptance.length))
  const header = hasPreset
    ? `Candidate roster (${assignment.workers.length}); briefs and preset owns/acceptance come from the matched rule (pass them to swarm_assign, adjusted to the repo as needed):\n`
    : `Candidate roster (${assignment.workers.length}); briefs come from the matched rule without owns/acceptance presets:\n`
  const bare = bareNotice(assignment.workers)
  return `Staffing rule "${rules}" matched. This round was NOT staffed automatically — decide in this turn.\n`
    + header
    + roster.join('\n')
    + (bare ? '\n' + bare.trim() : '')
    + '\nThis candidate roster is only a suggestion. Whale Pod mode is on, so this message must be handled by a worker: '
    + 'use swarm_assign in this turn to staff at least one worker for it — even when it is a simple question, a status '
    + 'update, or a small task, do not answer it yourself and do not do the work yourself. Adjust the candidates, '
    + 'briefs, owns and acceptance as needed; staffing the round is required.'
}

/** 未命中规则（或 autoAssign=false）时下发给协调者的强制派工说明。 */
export const NO_MATCH_NOTE = 'No staffing rule matched the original request. Whale Pod mode is on, so this message must '
  + 'still be handled by a worker: use swarm_assign now to staff at least one worker for it — even when it is a simple '
  + 'question, a status update, or a small task, do not answer it yourself and do not do the work yourself.'

export function guidance(objective, instruction) {
  const goal = String(objective ?? '').replace(/^\s*\/(?:swarm|鲸群)(?=\s|$)[ \t]*/i, '').trim()
  return `Swarm objective: ${goal}\n${instruction} The board is the shared record; do not re-run /swarm as a command.\n`
}

const blocks = text => [{ type: 'text', text }]

/**
 * 合并汇报的防抖窗口：最后一份报告之后安静这么久就冲刷。
 *
 * 只靠「整波空闲」这个状态判断在真机上会失手——最后一个 worker 落定时投递读到的
 * 投影里它可能还是 working，于是继续等，最后只能靠 quietMs 保底（实测延迟 30 秒）。
 * 防抖不依赖那个瞬间，5 秒内没有新报告就投。
 */
export const DELIVERY_BATCH_DEBOUNCE_MS = 5_000
const isChild = member => member.role === 'worker' || member.role === 'verifier' || member.role === 'auditor'
// 拥有真实 DSH 子会话的成员：worker/verifier/auditor 之外还有 narrator（解读助理）。
// isChild 仍然只算交付角色（投递、统计、空轮、收队都不含 narrator）；
// hasChildSession 才是「这个成员底下真的挂着一个子会话，收队/重启要一起处理」。
const hasChildSession = member => isChild(member) || member.role === 'narrator'

/** True for a route that declares a CLI executor (known or unknown); such a member has no DSH child session. */
const declaresCliExecutor = route => route !== null && typeof route === 'object'
  && route.executor !== undefined && route.executor !== null && route.executor !== '' && route.executor !== 'dsh'

function cliDiagnostic(value) {
  return String(value ?? '').replace(/(bearer|(?:api[-_]?key|token|password|secret)["']?[:= ]+)\s*["']?[^\s"',]+/gi, '$1 [redacted]')
    .replace(/\b(?:sk|xai)-[\w-]+/gi, '[redacted]').replace(/\s+/g, ' ').trim().slice(0, 380)
}

/** A CLI run lives only in this process; a Host restart cannot resume it. */
const CLI_RESTART_FAULT = 'This CLI run was lost when Whale Pod restarted and cannot be resumed. Reassign the work or use the dsh executor.'

const routeKey = route => JSON.stringify(isCliRoute(route)
  ? ['cli', route.executor, route.cliModel, route.cliReasoningEffort]
  : [route.provider, route.model, route.reasoningEffort])
// 显式路由准入也覆盖 narrator：它有真实子会话，配置的 narratorRoute 必须过宿主允许列表，
// 不能因为 isChild 不含它而冒充继承绕过校验。它仍不计入交付人数/进度/收队门禁。
const explicitRouteGate = member => isChild(member) || member.role === 'narrator'
// A child that still counts as present: a retired (killed) worker does not keep a round alive.
const liveChild = board => board.members.some(m => isChild(m) && m.state !== 'killed')
const sameRoute = (a, b) => a && b && a.provider === b.provider && a.model === b.model
const sameEffort = (a, b) => (a?.reasoningEffort ?? undefined) === (b?.reasoningEffort ?? undefined)

/** Describe the route an omitted explicit selection uses in the current DSH settings. */
function omittedRouteText(root, selection) {
  const configured = selection?.defaultRoute?.()
  if (configured) {
    const route = `${configured.provider}/${configured.model}`
    return { english: `use the DSH default child model (${route})`, chinese: `使用 DSH 默认子代理模型 ${route}` }
  }
  const current = root.model.current()
  const inherited = current?.provider && current?.model ? `${current.provider}/${current.model}` : ''
  return {
    english: `inherit the coordinator model${inherited ? ` (${inherited})` : ''}`,
    chinese: `继承协调者模型${inherited ? ` ${inherited}` : ''}`,
  }
}

/**
 * Board text for an automatic staffing failure.
 *
 * The notice has to be actionable on its own: it names the refused route, the default child route
 * available without explicit selection, and the DSH Host setting that authorizes other models.
 */
function autoFailureText(root, error, selection) {
  const fallback = omittedRouteText(root, selection)
  const reason = String(error?.message ?? error).replace(/\s+/g, ' ').trim().slice(0, 300)
  return `自动开班失败，本轮没有开班。原因：${reason}\n解法一（无需显式路由）：不传 route 重新派活，成员会${fallback.chinese}。\n解法二（要用更多模型）：先调 list_subagent_models 查 DSH 已授权的子代理模型；要在更多模型上开班，去 DSH 设置「允许 Agent 为子智能体选择模型」勾选，然后再发一次。`
}

/**
 * The one failure worth turning into a board notice: the session has no authorized child model
 * route. Blocked models and adapter rejections stay log-only — they are configuration, and the
 * existing behaviour of leaving no board behind is what tests and users already expect.
 */
function isStaffingDiagnosable(error) {
  const message = String(error?.message ?? error)
  return /no authorized DSH child model route/i.test(message)
}
const faultText = error => String(error?.message ?? error).slice(0, 400)

/**
 * A run the Host cancelled is not the member's own failure.
 *
 * DSH reports the same `aborted` whether the member failed, a parent turn was cancelled, or the
 * provider stream went idle past its 300 s budget. Parking the member there loses work that the
 * member never got a chance to do, so an interrupted run is re-queued instead: the member stays
 * deliverable and the end-of-turn retry re-drives it. Only repeated interruptions park it.
 */
export const HOST_INTERRUPTED = new Set(['aborted', 'cancelled', 'canceled', 'interrupted', 'timeout'])

/** Consecutive Host interruptions tolerated before the member is parked for a human to resume. */
const HOST_INTERRUPT_RETRIES = 10
// 空轮的自动收尾时限：一轮没有任何还在场的 worker/verifier 时，协调者空闲这么久就自动收尾。
// 测试可以改 `rt.emptyRoundTtlMs` 把它调小；它不是配置项（normalizeConfig 不认识这个键）。
const EMPTY_ROUND_TTL_MS = 10 * 60 * 1000

/**
 * How long a user-stopped turn keeps overriding the interruption retry.
 *
 * The Host cancels a stopped turn's children with cause `parent`, so the child's own end event never
 * says "the user did this". Only the coordinator's `turn/end` carries `reason.kind === 'user'`. The
 * child edges arrive around the same moment, so a short window records that cause for them.
 */
const USER_CANCEL_WINDOW_MS = 15_000

export class SwarmRuntime {
  constructor(ctx, projection, quietMs, appendRecord, getConfig = () => ({}), options = {}) {
    this.ctx = ctx
    this.projection = projection
    this.quietMs = quietMs
    this.appendRecord = appendRecord
    this.getConfig = getConfig
    this.headless = options.headless === true
    // Only tests inject a mock for every executor.
    this.cliMockInjected = options.cliMock !== undefined
    this.cliExecutors = {
      codex: options.cliMock ?? createCodexExecutor(),
      grok: options.cliMock ?? createGrokExecutor(),
      opencode: options.cliMock ?? createOpencodeExecutor(),
      agy: options.cliMock ?? createCliMock(),
    }
    // In-flight one-shot runs have no DSH child session.
    this.cliRuns = new Map()
    this.cliCatalogs = new Map()
    this.scheduler = new MemberScheduler(job => this.drain(job))
    this.timers = new Map()
    // 合并汇报的保底冲刷定时器（按 boardId）。见 deliver / deferCoordinatorDelivery。
    this.batchTimers = new Map()
    // 空轮自动收尾定时器（按 boardId）。见 armEmptyRound。
    this.emptyTimers = new Map()
    // 测试可以把它调小；默认 10 分钟。
    this.emptyRoundTtlMs = EMPTY_ROUND_TTL_MS
    // 测试可以把它调小；默认 5 秒防抖。
    this.batchDebounceMs = DELIVERY_BATCH_DEBOUNCE_MS
    this.epochs = new Map()
    // Consecutive Host interruptions per member id; cleared by a completed run or a real failure.
    this.interrupts = new Map()
    // Repeat-pause bookkeeping per member id (dedupes identical pause notices across auto-retry churn).
    this.pauseRepeats = new Map()
    // The last settled run per member id, so a duplicated end event is not counted twice.
    this.settledRuns = new Map()
    // Root session id → when the user cancelled its turn (see USER_CANCEL_WINDOW_MS).
    this.userCancels = new Map()
    this.lifetime = new AbortController()
    // 规则命中提案那一轮（delivery='prompt'）的说明：不插队发 user 消息，而是作为系统提示的一部分交给协调者。
    this.roundNotes = new Map()
    this.closed = false
  }

  board(root) { return this.projection.stateOf(root.session).board }

  // rootOf verifies exact live Agent identity. A separately opened child has no tree authority.
  locate(agent) {
    if (!agent || this.closed) return
    const root = agent.session.header.origin === 'subagent'
      ? this.ctx.agents.get(agent.session.header.parentSession) : agent
    if (!root || this.ctx.agents.get(root.id) !== root) return
    const board = this.board(root)
    const member = board?.members.find(m => m.id === agent.id)
    if (!member) return
    try { if (this.ctx.subagents.rootOf(agent) !== root) return }
    catch (error) { if (error.code === 'UNAUTHORIZED') return; throw error }
    return { root, board, member }
  }

  require(agent, roles) {
    const found = this.locate(agent)
    if (!found || found.board.phase !== 'active' || found.member.state === 'killed'
      || (roles && !roles.includes(found.member.role))) throw new Error('This action is unavailable to this swarm member.')
    return found
  }

  current(root, id) {
    if (this.closed || this.ctx.agents.get(root.id) !== root) return
    const board = this.board(root)
    if (board?.id === id && board.phase === 'active') return board
  }

  policy() {
    return this.getConfig() ?? {}
  }

  /** Validate the whole batch before its first board write or child activation. */
  validateAssignments(board, delta, config = this.policy()) {
    if (!delta.add?.length) return
    const max = config.maxWorkersPerRound ?? DEFAULT_MAX_WORKERS_PER_ROUND
    const retained = board.members.filter(member => ['worker', 'auditor'].includes(member.role) && member.state !== 'killed').length
    const added = delta.add.filter(member => ['worker', 'auditor'].includes(member.role)).length
    const total = retained + added
    if (total > max) {
      throw new Error(`Too many workers: ${total} (maxWorkersPerRound ${max}). Finish or retire workers first.`)
    }
    for (const member of delta.add) {
      if (declaresCliExecutor(member.route)) {
        const executor = assertCliRouteShape(member.route)
        assertCliAvailable(executor)
        this.assertCliReady(executor)
        if (!['worker', 'verifier', 'auditor'].includes(member.role)) {
          throw new Error('Only worker, verifier and auditor can use a CLI executor.')
        }
        if (member.isolated) {
          throw new Error('CLI members do not support isolated worktrees. Use a shared workspace with owns, or use the dsh executor.')
        }
      }
      assertRouteAllowed(member.route, config.blockedModels ?? [])
    }
  }

  // The read, validation and append happen in one JS turn. Await only after commit.
  change(root, id, delta) {
    const board = this.current(root, id)
    if (!board) throw new Error('The swarm changed or closed. Read the board again.')
    const update = [...(delta.update ?? [])]
    for (const m of board.members) {
      // 暂停的成员靠新的定向 post/report/review 回到 waiting。narrator 是例外：
      // 它的触发帖（简报、发给别人的报告/验收、退休通知）大多不写它的名字，按名字判定
      // 会让一次暂停（preset 启动失败、宿主中断耗尽）把它永久哑掉——所以按触发帖判定。
      const wakes = m.state === 'paused' && (m.role === 'narrator'
        ? (delta.posts ?? []).some(post => post.from !== m.name && narratorTrigger(post, m.name))
        : delta.posts?.some(p => p.from !== m.name && ['post', 'report', 'review'].includes(p.kind) && p.to.includes(m.name)))
      if (wakes) {
        this.pauseRepeats.delete(m.id)
        update.unshift({ id: m.id, state: 'waiting', fault: '' })
      }
    }
    this.appendRecord(root.session, EVENT, { version: 1, rootId: root.id, boardId: id, ...delta, update })
    const next = this.board(root)
    if (next?.id === id) {
      if (liveChild(next)) this.clearEmptyRound(id)
      else this.armEmptyRound(root, next)
    }
    return next
  }

  open(root, objective, prepare) {
    if (this.closed || this.ctx.agents.get(root.id) !== root) throw new Error('The coordinator session was closed. Reopen it and retry.')
    if (this.ctx.subagents.rootOf(root) !== root) throw new Error('Start a swarm in its coordinator conversation.')
    const active = this.board(root)
    if (active?.phase === 'active') {
      // 只有真正还在跑的一轮才拦；停摆的一轮（无子会话在跑、超过静默窗口）让位给新一轮。
      if (boardIsLive(active, Date.now(), this.quietMs, this.busy(root))) {
        throw new Error('A swarm is active. Use /swarm post or continue in this conversation.')
      }
      // 让位的同时把它关掉：只替换不关闭，旧板会永远以 active 留在看板上。
      this.ctx.logger.warn('agy-swarm: replaced idle active board ' + active.id)
      this.close(root, active, { phase: 'stopped', posts: [note('system', [], 'notice',
        '被新一轮替换，本轮已自动收尾。')] })
    }
    if (!this.ctx.subagents.getProvider('spawn')) throw new Error('The profile needs the DSH in-process spawn provider.')
    const board = openBoard(root, objective)
    prepare?.(board)
    // 解读助理在 openBoard 之后、写入之前加入：不经 plan()/swarm_assign，不占
    // maxWorkersPerRound，不需要 brief/report/verifier。只有配置明确 narrator === true 时
    // 才创建（normalizeConfig 缺省为关闭，直接构造 runtime 的旧测试不受影响）。
    const policy = this.policy()
    if (policy.narrator === true && !board.members.some(m => m.name === 'assistant')) {
      // 配置了 narratorRoute 时把路由与显式来源落在成员上：启动/恢复/唤醒都据此校验并传参。
      board.members.push(narratorMember(policy.narratorRoute))
    }
    this.appendRecord(root.session, EVENT, { version: 1, rootId: root.id, boardId: board.id, open: board })
    if (active) this.roundNotes.delete(active.id)
    this.armEmptyRound(root, board)
    return board
  }

  /**
   * Surface an automatic staffing failure on the board instead of only in the host log.
   *
   * A failure that only reaches `logger.warn` renders as "swarm is on, but the board has no team",
   * which reads like a broken plugin; the agent then retries `swarm_assign` with an explicit route
   * and hits the authorization error. A terminal board carrying one notice post reuses the normal
   * rendering path, is visible to `swarm_board`, and never blocks the next round: `boardIsLive`
   * only treats an active, recent board as live.
   */
  noteAutoFailure(root, objective, error) {
    try {
      if (this.closed || this.ctx.agents.get(root.id) !== root) return
      // Only model/authorization problems deserve a board notice. A cancelled, disposed or
      // round-changed preflight is a race, not something the user must act on — writing there
      // would leave a stray board behind every interrupted start.
      if (!isStaffingDiagnosable(error)) return
      const current = this.board(root)
      if (current?.phase === 'active') return
      const text = autoFailureText(root, error, this.ctx.get?.('subagentModelSelection'))
      if (current?.phase === 'stopped' && current.posts.some(post => post.kind === 'notice' && post.text === text)) return
      const base = openBoard(root, objective)
      const board = { ...base, phase: 'stopped',
        posts: [...base.posts, { no: base.posts.length + 1, at: new Date().toISOString(),
          from: 'system', to: [], kind: 'notice', text }] }
      this.appendRecord(root.session, EVENT, { version: 1, rootId: root.id, boardId: board.id, open: board })
    } catch (failure) {
      // Never let the diagnosis replace the original failure.
      this.ctx.logger.warn('agy-swarm: could not record the auto start failure: ' + faultText(failure))
    }
  }

  /**
   * @param delivery - `followup` queues a coordinator user message (a command needs it: its text
   *   never reaches the model); `prompt` keeps the whole hand-off out of the transcript and puts the
   *   instruction in the system prompt instead (an automatic round must not inject a fake user turn).
   */
  start(root, objective, attachments, delivery = 'followup') {
    assertRouteAllowed(root.model.current(), this.policy().blockedModels ?? [])
    const board = this.open(root, objective)
    try {
      if (delivery === 'prompt') {
        this.roundNotes.set(board.id, NO_MATCH_NOTE)
      } else {
        root.followup(createUserMessage({ source: GUIDANCE_SOURCE,
          content: [...attachments, ...blocks(guidance(objective, 'Coordinate this objective using swarm_assign.'))] }))
      }
    } catch (error) {
      this.change(root, board.id, { phase: 'stopped', posts: [note('system', [], 'notice', 'Coordinator input was rejected.')] })
      throw error
    }
    this.monitor(root, board.id)
    return { board: this.board(root), mode: 'followup' }
  }

  /** Start from live Remote configuration, falling back to the legacy coordinator flow. */
  async startConfigured(root, objective, attachments, config, signal = new AbortController().signal, delivery = 'followup',
    canStart = () => true) {
    signal = AbortSignal.any([signal, this.lifetime.signal])
    signal.throwIfAborted()
    if (!canStart()) throw new Error('Automatic staffing has been turned off.')
    const previous = this.board(root)
    const initialPolicy = this.policy()
    // 0.9.73：自动路径与显式 /swarm 走同一条匹配路径，问句不再降级为 followup。
    // 1.0.0：规则命中时任何入口都只提案，delivery 只决定交接方式（系统提示 / followup）。
    const assignment = resolveAutoAssignment(config, objective)
    // Both automatic and coordinator-only followup paths inherit the root route.
    assertRouteAllowed(root.model.current(), assignment.config.blockedModels ?? [])
    // The narrator is added by open() from the live policy. A configured narratorRoute is an
    // explicit selection and must pass the same authorization + live adapter preflight as any
    // other configured route before a board is created. A bad route fails loudly here; it is
    // never silently replaced by the coordinator/inherited model.
    const narratorPolicy = this.policy()
    const narratorRoute = narratorPolicy.narrator === true ? narratorPolicy.narratorRoute : undefined
    if (narratorRoute) await this.validateRoute(root, narratorRoute, signal)
    // Every route preflight above is asynchronous. Once it settles the turn may have been
    // cancelled, automatic mode switched off, the round replaced, or the policy changed. Both
    // the followup branch and the proposal branch must pass the same postconditions before
    // starting: a cancelled followup must not open a board, and a replaced round must win.
    const assertStillCurrent = () => {
      signal.throwIfAborted()
      if (!canStart()) throw new Error('Automatic staffing has been turned off.')
      const active = this.board(root)
      if (active?.id !== previous?.id || active?.phase !== previous?.phase)
        throw new Error('The round changed while preparing the team. Read the board again.')
      const policy = this.policy()
      if (initialPolicy.rules !== policy.rules || initialPolicy.autoAssign !== policy.autoAssign) {
        const latest = resolveAutoAssignment(policy, objective)
        if (assignment.mode !== latest.mode || !isDeepStrictEqual(assignment.rules, latest.rules))
          throw new Error('The matching team configuration changed while preparing this round. Retry with the current settings.')
      }
      assertRouteAllowed(root.model.current(), policy.blockedModels ?? [])
      // Re-sample the narrator route against the policy read above: it may have been revoked
      // while the adapter preflight was in flight.
      if (narratorRoute) this.assertRouteAuthorized(root, narratorRoute)
      return policy
    }
    if (assignment.mode === 'followup') {
      assertStillCurrent()
      return this.start(root, objective, attachments, delivery)
    }
    const roleRoutes = { verifierRoute: assignment.config.verifierRoute, auditorRoute: assignment.config.auditorRoute }
    const routes = new Map(assignment.workers.filter(worker => worker.route)
      .map(worker => [routeKey(worker.route), worker.route]))
    // 规则命中只提案、不创建成员；路由预检不因此跳过：规则里的显式 worker 路由与配置的
    // verifier/auditor 默认路由都在开板前校验（协调者随后用 swarm_assign 派工时还会再校验）。
    for (const route of [
      ...(roleRoutes.verifierRoute ? [roleRoutes.verifierRoute] : []),
      ...(roleRoutes.auditorRoute && assignment.workers.some(worker => worker.role === 'auditor') ? [roleRoutes.auditorRoute] : []),
    ]) {
      if (route) routes.set(routeKey(route), route)
    }
    // Reject unauthorized or unavailable configured routes before creating a board.
    await Promise.all([...routes.values()].map(route => this.validateMemberRoute(root, route, signal)))
    const defaultSelection = await this.resolveDefaultRoute(root, signal)
    const policy = assertStillCurrent()
    for (const route of routes.values()) {
      if (declaresCliExecutor(route)) {
        assertCliRouteShape(route)
        assertCliAvailable(route.executor)
        this.assertCliReady(route.executor)
      } else this.assertRouteAuthorized(root, route)
    }
    // open checks round ownership once and invokes prepare synchronously before its first append.
    // 1.0.0：规则命中不再有「自动建队」例外——自动开关、显式 /swarm 命令与 Web 启动都只
    // 提案、不建成员：规则只会匹配关键词，看不出「一个人更快」。预检流程（路由校验、取消、
    // 换轮）保持不变，最后「落成员」这一步换成「落一份候选名单」，由协调者本回合用
    // swarm_assign 派工。delivery 仍决定交接方式：prompt 走系统提示 roundNote（自动轮次绝不
    // 注入合成 user 消息），followup 走插件 notice（命令文本本身不进入模型上下文）。
    let delta
    const board = this.open(root, objective, () => {
      const proposal = note(LEAD, [], 'post', proposalText(assignment, defaultSelection.route))
      const candidates = assignment.workers.filter(worker => isCliRoute(worker.route))
      if (candidates.length) proposal.cliCandidates = candidates.map(({ name, role, route }) => ({
        name, role: role ?? 'worker', route,
      }))
      delta = { posts: [proposal] }
    })
    try {
      // The explicit followup below is the coordinator's copy of the goal (and attachments).
      delta.update = [...(delta.update ?? []), { id: root.id, cursor: board.posts.at(-1)?.no ?? 0 }]
      await this.publish(root, board.id, delta)
      // Turning off automatic mode only cancels unpublished candidates. The committed team owns its round.
      if (delivery !== 'prompt') signal.throwIfAborted()
      // 投递等待期间用户可能已经停止/换轮：这时不能再往协调者补旧任务提示（v0.7.8 评审 P1）。
      if (!this.current(root, board.id)) throw new Error('The round changed or closed before staffing completed.')
      // 规则命中的这一轮只把候选名单交给协调者：prompt 走系统提示（自动轮次不插 user 消息），
      // followup 走带任务目标的 notice（/swarm 命令文本本身不会进入模型上下文）。
      const note = proposalText(assignment, defaultSelection.route) + noRepoAdvisory(this.ctx, root)
      if (delivery === 'prompt') this.roundNotes.set(board.id, note)
      else {
        // 最后一个 await 之后策略可能已经变了：给协调者排「下一次模型工作」之前必须再走同一条准入闸门。
        // 只看 current(board) 不够——轮次没换，不代表协调者的模型仍然允许（v0.7.11 评审 B）。
        const member = this.board(root)?.members.find(item => item.id === root.id)
        let refused
        try { if (member) this.assertMemberRouteAllowed(root, member) } catch (error) { refused = error }
        if (refused) {
          // 保留可见状态：协调者暂停并留一条 notice，而不是悄悄塞进一条注定被模型侧拒绝的 followup。
          if (member) this.pause(root, board.id, member, faultText(refused))
        } else root.followup(createUserMessage({ source: GUIDANCE_SOURCE, content: [...attachments, ...blocks(guidance(objective, note))] }))
      }
    } catch (error) {
      const current = this.current(root, board.id)
      if (current) this.close(root, current, { phase: 'stopped',
        posts: [note('system', [], 'notice', 'Automatic swarm startup failed: ' + faultText(error))] })
      throw error
    }
    this.monitor(root, board.id)
    return { board: this.board(root), mode: 'propose' }
  }

  assertRouteAuthorized(root, route) {
    if (declaresCliExecutor(route)) {
      throw new Error('CLI routes are not DSH routes: only worker, verifier and auditor members may use a CLI executor, and they bypass DSH route authorization.')
    }
    assertRouteAllowed(route, this.policy().blockedModels ?? [])
    // Current DSH keeps this policy in the Host setting and samples it for every
    // delegation. Its legacy Session event is log-only and may be absent or stale.
    // Keep the projection only as a compatibility fallback for older DSH releases.
    const selection = this.ctx.get?.('subagentModelSelection')
    const allowed = selection
      ? selection.allowedRoutes()
      : this.projection.stateOf(root.session).allowedRoutes
    // The Host setting is the only authority. A route-less worker inherits the coordinator;
    // anything else must appear in the list, for human commands too.
    if (allowed == null ? !sameRoute(root.model.current(), route) : !allowed.some(r => sameRoute(r, route))) {
      const fallback = omittedRouteText(root, selection)
      throw new Error(`This session has no authorized DSH child model route for ${route.provider}/${route.model}. Call list_subagent_models to see the routes DSH authorizes for child agents; to open workers on more models, check them in the DSH setting "允许 Agent 为子智能体选择模型", then reassign. Omitting route makes members ${fallback.english}.`)
    }
  }

  /** Resolve and preflight the Host default used by route-less workers and verifiers. */
  async resolveDefaultRoute(root, signal) {
    const configured = this.ctx.get?.('subagentModelSelection')?.defaultRoute?.()
    if (!configured) {
      const current = root.model.current()
      return { origin: 'inherited', route: current && { provider: current.provider, model: current.model,
        ...(current.reasoningEffort && { reasoningEffort: current.reasoningEffort }) } }
    }
    // A Host default replaces inheritance independently of the explicit-selection allowlist.
    // It is still a concrete child route, so plugin policy and adapter availability apply.
    assertRouteAllowed(configured, this.policy().blockedModels ?? [])
    await this.preflightRoute(root, configured, signal)
    signal.throwIfAborted()
    assertRouteAllowed(configured, this.policy().blockedModels ?? [])
    const latest = this.ctx.get?.('subagentModelSelection')?.defaultRoute?.()
    if (!sameRoute(latest, configured)) {
      throw new Error('The DSH default child model changed while preparing the team. Retry with the current settings.')
    }
    return { origin: 'default', route: configured }
  }

  async preflightRoute(root, route, signal) {
    const current = root.model.current()
    if (sameRoute(current, route) && sameEffort(current, route)) return
    // DSH's model catalog is advisory only: a provider adapter may accept an unlisted id. The
    // live adapter's call-config resolution is the authority on whether a route is usable.
    await waitWithSignal(signal, () => this.ctx.llm.resolveCallConfig(route, signal))
    signal.throwIfAborted()
  }

  async validateRoute(root, route, signal) {
    if (!route) return
    if (isCliRoute(route)) throw new Error('Only worker, verifier and auditor can use a CLI executor.')
    if (declaresCliExecutor(route)) {
      throw new Error(`Unknown CLI executor "${String(route.executor)}". Supported executors: codex, agy, grok, opencode.`)
    }
    const target = route.executor === 'dsh' ? normalizeMemberRoute(route) : route
    this.assertRouteAuthorized(root, target)
    await this.preflightRoute(root, target, signal)
    // Policy may have changed while the provider catalog or call config was in flight.
    this.assertRouteAuthorized(root, target)
  }

  /**
   * Preflight for a worker / verifier / auditor route. CLI routes check only that the
   * executor is known and available (the mock is always available); DSH routes keep the
   * existing authorization + call-config preflight unchanged.
   */
  assertCliReady(executor) {
    if (this.cliMockInjected || executor === 'agy') return
    const probe = executor === 'codex' ? probeCodex() : executor === 'grok' ? probeGrok() : probeOpencode()
    if (!probe.available) throw new Error(probe.reason)
    if (executor === 'grok' && process.platform === 'win32') {
      const { cliPermission = DEFAULT_CLI_PERMISSION, allowUnsandboxedGrok } = this.policy()
      if (cliPermission === 'read-only') throw new Error('Windows Grok CLI cannot enforce read-only access.')
      if (cliPermission === 'workspace-write' && !allowUnsandboxedGrok) {
        throw new Error('Grok may write outside the workspace on Windows. Confirm this risk in Whale Pod settings before use (allowUnsandboxedGrok).')
      }
    }
    if (executor === 'opencode') {
      const { cliPermission = DEFAULT_CLI_PERMISSION, allowUnsandboxedOpencode } = this.policy()
      assertOpencodePermissionAllowed(cliPermission, allowUnsandboxedOpencode === true)
    }
  }

  // Concurrent members share one read per executor. A failed probe is retryable.
  cliCatalog(executor) {
    const cached = this.cliCatalogs.get(executor)
    if (cached && cached.until > Date.now()) return cached.promise
    const promise = listCliModels(executor, this.lifetime.signal).catch(error => {
      if (this.cliCatalogs.get(executor)?.promise === promise) this.cliCatalogs.delete(executor)
      throw error
    })
    this.cliCatalogs.set(executor, { until: Date.now() + 60000, promise })
    return promise
  }

  async validateMemberRoute(root, route, signal) {
    if (!route) return
    if (declaresCliExecutor(route)) {
      const executor = assertCliRouteShape(route)
      assertCliAvailable(executor)
      this.assertCliReady(executor)
      signal?.throwIfAborted?.()
      return
    }
    const target = route.executor === 'dsh' ? normalizeMemberRoute(route) : route
    await this.validateRoute(root, target, signal)
  }

  /** A member is blocked when either its projected or its distinct live route is blocked. */
  assertMemberRouteAllowed(root, member) {
    if (isCliRoute(member.route)) {
      assertCliRouteShape(member.route)
      assertCliAvailable(member.route.executor)
      this.assertCliReady(member.route.executor)
      return
    }
    if (declaresCliExecutor(member.route)) {
      // Unknown executor value (or a mixed CLI route) is rejected, never treated as DSH.
      assertCliRouteShape(member.route)
    }
    const liveRoute = member.started ? this.ctx.agents.get(member.id)?.model?.current?.() : undefined
    const effectiveRoute = member.route ?? liveRoute ?? root.model.current()
    assertRouteAllowed(effectiveRoute, this.policy().blockedModels ?? [])
    // Explicit selections remain subject to the live Host list on every activation and
    // follow-up. Default and inherited routes are not explicit selections. Legacy boards
    // have no origin marker: a route different from the coordinator fails closed as explicit.
    const origin = member.routeOrigin ?? (member.route && !sameRoute(member.route, root.model.current())
      ? 'explicit' : 'inherited')
    const explicitGate = explicitRouteGate(member)
    if (explicitGate && origin === 'explicit' && member.route) {
      this.assertRouteAuthorized(root, member.route)
    }
    if (liveRoute && !sameRoute(liveRoute, effectiveRoute)) {
      assertRouteAllowed(liveRoute, this.policy().blockedModels ?? [])
      if (explicitGate) this.assertRouteAuthorized(root, liveRoute)
    }
  }

  /** The sole Host prompt sink for both Web and slash-command direct messages. */
  async promptMember(root, member, text, signal) {
    this.assertNotSwitching(root, this.board(root), member)
    if (declaresCliExecutor(member.route)) {
      throw new Error('CLI members do not support private messages. Post on the board or reassign with a new brief.')
    }
    this.assertMemberRouteAllowed(root, member)
    return this.ctx.subagents.prompt({ requestId: randomUUID(), childSessionId: member.id,
      delivery: 'steer', content: [{ type: 'text', text }] }, signal)
  }

  assertNotSwitching(root, board, member) {
    if (this.scheduler.selecting(root, board.id, member.id))
      throw new Error('Wait for the current model change to finish.')
  }

  pending(board, member) {
    if (!member || member.state === 'paused') return []
    const pending = pendingForMember(board, member).filter(post => post.from !== member.name)
    if (member.role !== 'verifier' || !isCliRoute(member.route)) return pending
    // One CLI answer reviews one report. Leave later reports queued and ignore
    // stand-alone mentions until there is a current report to review.
    if (!pending.length) return []
    const target = pendingVerificationTarget(board, member.name)
    if (!target) return []
    const end = pending.findIndex(post => post.no === target.report)
    if (end >= 0) return pending.slice(0, end + 1)
    // A replacement gets a handoff post, and a retry gets a new mention. Replay
    // the original evidence without consuming a later worker's report.
    const original = board.posts.find(post => post.no === target.report && post.kind === 'report')
    if (!original) return []
    const trigger = pending.findIndex(post => post.kind !== 'brief')
    return [original, ...pending.slice(0, trigger < 0 || pending[trigger].kind === 'report' ? 0 : trigger + 1)]
  }

  async publish(root, id, delta) {
    const board = this.current(root, id)
    if (board) this.validateAssignments(board, delta)
    this.change(root, id, delta)
    await this.deliver(root, id)
  }

  /**
   * 合并汇报：一波 worker 全部空闲时，把这一波的报告一次性交给协调者。
   *
   * 协调者每被唤醒一次就是一次带完整上下文的重推理，9 个 worker 报 9 次就是 9 次。
   * 这里只推迟「协调者读报告」这一件事，成员之间的派活/评审照常立刻投递。
   */
  deferCoordinatorDelivery(board) {
    const coordinator = board.members.find(member => member.role === 'coordinator')
    if (!coordinator) return false
    const queued = this.pending(board, coordinator)
    if (!queued.length) return false
    // 只合并「子成员发来的」内容。人类消息、暂停/阻塞通知一律立即投递。
    const fromChild = name => board.members.some(member => member.name === name && isChild(member))
    if (!queued.every(post => fromChild(post.from))) return false
    // 这一波还没跑完：等最后一个 worker 落定（或保底定时器到点）再一起投。
    return board.members.some(member => isChild(member) && member.state === 'working')
  }

  clearBatchFlush(id) {
    const entry = this.batchTimers.get(id)
    if (!entry) return
    clearTimeout(entry.debounce)
    clearTimeout(entry.cap)
    this.batchTimers.delete(id)
  }

  /**
   * 冲刷调度：防抖 + 保底，两者取先到。
   *
   * - 防抖 batchDebounceMs（默认 5 秒）：每来一份报告就重置。安静下来就投，
   *   不依赖「整波空闲」那个会失手的状态判断。
   * - 保底 quietMs（默认 30 秒，从第一份报告起算、**不**重置）：报告持续到来时
   *   不能无限推迟；没有它，一个卡住的 worker 会让其余报告永远滞留，而 monitor
   *   也因为有 worker 在跑而不报警，整轮就停住。
   */
  scheduleBatchFlush(root, id) {
    const flush = () => {
      this.clearBatchFlush(id)
      if (!this.current(root, id)) return
      this.background(this.deliver(root, id, true))
    }
    const existing = this.batchTimers.get(id)
    if (existing) {
      clearTimeout(existing.debounce)
      existing.debounce = setTimeout(flush, this.batchDebounceMs)
      existing.debounce.unref?.()
      return
    }
    const debounce = setTimeout(flush, this.batchDebounceMs)
    const cap = setTimeout(flush, this.quietMs)
    debounce.unref?.()
    cap.unref?.()
    this.batchTimers.set(id, { debounce, cap })
  }

  async deliver(root, id, force = false) {
    const board = this.current(root, id)
    if (!board) return
    const deferred = !force && this.deferCoordinatorDelivery(board)
    const jobs = board.members
      .filter(member => this.pending(board, member).length > 0)
      // 被推迟的只有协调者那一份：成员的派活与评审必须立刻到。
      .filter(member => !(deferred && member.role === 'coordinator'))
      .map(member => this.scheduler.deliver(root, id, member.id))
    await Promise.all(jobs)
    if (deferred) this.scheduleBatchFlush(root, id)
    else this.clearBatchFlush(id)
    this.monitor(root, id)
  }

  async recoverMember(root, board, member, expected) {
    this.assertNotSwitching(root, board, member)
    if (declaresCliExecutor(member.route)) {
      throw new Error(`CLI member @${member.name} cannot be resumed in place: a CLI run is one-shot and is not recoverable. `
        + 'Reassign the work with a new brief, or post a new instruction to start a fresh run; otherwise use the dsh executor.')
    }
    const pending = pendingForMember(board, member)
    if (!isDeepStrictEqual(expected, recoveryTicket(member, pending))) {
      throw new Error('Delivery changed. Check the current assignment and retry if needed.')
    }
    if (!canResume(board, member, pending) || this.ctx.agents.get(member.id)?.status === 'running') {
      throw new Error('Only a paused member or a waiting member with queued work can resume.')
    }
    this.assertMemberRouteAllowed(root, member)
    let through = pending.at(-1)?.no
    if (!through) {
      // A failed model turn may already have accepted every original message.
      // Only this case needs a new wake-up. Its single target is explicit.
      through = board.posts.length + 1
      const resume = note('system', [member.name], 'post',
        `@${member.name} Resume your existing assignment. Read the current brief and any outstanding review on the board before continuing.`)
      this.change(root, board.id, { posts: [resume] })
    } else if (member.state === 'paused') {
      this.change(root, board.id, { update: [{ id: member.id, state: 'waiting', fault: '' }] })
    }

    await this.scheduler.deliver(root, board.id, member.id, true)
    const current = this.current(root, board.id)?.members.find(item => item.id === member.id)
    if (!current || current.state === 'killed') throw new Error('The member or round changed during recovery.')
    this.monitor(root, board.id)
    let status = 'queued'
    if (current.cursor >= through) status = 'accepted'
    else if (current.state === 'paused') status = 'paused'
    return { boardId: board.id, memberId: member.id, status, through, cursor: current.cursor,
      ...(status === 'paused' && { fault: current.fault }) }
  }

  async drain({ root, boardId, memberId, controller }) {
    const signal = controller.signal
    for (;;) {
      let board = this.current(root, boardId)
      if (!board || signal.aborted) return
      let m = board.members.find(m => m.id === memberId)
      let pending = this.pending(board, m)
      if (!pending.length) return
      try {
        // Flush the public outbox before handing an assignment to another Session.
        await waitWithSignal(signal, () => this.ctx.sessions.flush(root.session))
        board = this.current(root, boardId)
        const current = board?.members.find(item => item.id === m.id)
        // A running turn owns its current model and outbox. Do not interrupt it or advance its cursor;
        // onEnd will make it waiting and schedule the next delivery through the policy gate below.
        if (signal.aborted || !current || ['killed', 'paused'].includes(current.state)) return
        // In headless mode a steer queued before turn-stopping returns keeps
        // the coordinator alive. An idle notification would arrive too late.
        if (current.state === 'working' && !(this.headless && current.role === 'coordinator')) return
        // Use one post-flush snapshot for pending work, branching, policy checks and activation options.
        // If another path already consumed the outbox, refreshing pending prevents a duplicate delivery.
        m = current
        pending = this.pending(board, m)
        if (!pending.length) return
        const text = pending.map(line).join('\n\n')
        if (m.role === 'coordinator') {
          // The coordinator wakes the same way a child does: one policy gate before "start the next
          // model work". Without it a blocked coordinator still receives a steer (v0.7.11 评审 B).
          this.assertMemberRouteAllowed(root, m)
          root.steer(createUserMessage({ source: { kind: 'agy-swarm', form: 'notice', summary: 'Swarm board' }, content: blocks(text) }))
        } else {
          // Native selection and the board projection can be briefly out of sync; either one may block.
          this.assertMemberRouteAllowed(root, m)
          if (isCliRoute(m.route)) {
            // CLI members have no DSH child session: run the external executor instead of the
            // spawn provider. The run is one-shot, starts in the background and settles through the board.
            const executor = m.route.executor
            const target = m.role === 'verifier' ? pendingVerificationTarget(board, m.name) : null
            const prompt = this.cliPrompt(board, m, text, executor, target)
            this.change(root, boardId, { update: [{ id: m.id, state: 'working', fault: '',
              started: true, cursor: Math.max(m.cursor, pending.at(-1).no), deliveryHold: null }] })
            if (signal.aborted || !this.current(root, boardId)) return
            const snapshot = this.current(root, boardId)
            const live = snapshot.members.find(item => item.id === m.id)
            if (!live || live.state === 'killed') return
            this.launchCliRun(root, boardId, live, snapshot, executor, prompt, signal, target)
            return
          }
          if (m.role === 'narrator' && m.route) {
            // 已启动的解读助理经 sendMessage 唤醒，不会重新携带 agentOptions：唤醒前把活会话
            // 拉回成员上保存的配置路由，保证每一轮确实使用配置的模型与推理强度。
            const live = this.ctx.agents.get(m.id)
            const currentRoute = live?.model?.current?.()
            if (live && (!sameRoute(currentRoute, m.route) || !sameEffort(currentRoute, m.route))) {
              if (typeof this.ctx.subagents.selectModel === 'function') {
                await this.ctx.subagents.selectModel(m.id, m.route, { kind: 'ancestor', agent: root }, signal)
                signal.throwIfAborted()
              } else if (typeof live.model?.select === 'function') live.model.select(m.route)
            }
          }
          if (m.started) {
            await this.ctx.subagents.sendMessage(root, m.id, blocks(text), { signal })
          } else {
            const version = (m.role === 'worker' || m.role === 'auditor') && m.briefNo
              ? '\nUse swarm_report with brief: ' + m.briefNo + ' for this assignment. If revised, complete and cite the new brief instead.' : ''
            // 首条消息里简报本来就会出现两次：上面这段 `Your public brief` 一次，下面 `Shared board`
            // 里那条公开简报帖又一次。512 字符的简报就是白付一遍上下文，而子代理每次开工都要付。
            // 只有当简报正文确实已经在将送达的文本里时才省略，其余情况保持原样（byte-identical）。
            const briefBlock = String(text).includes(m.brief) ? '' : ` Your public brief:\n${m.brief}`
            const prompt = `Swarm objective:\n${board.objective}\n\nYou are @${m.name} (${m.role}).${briefBlock}${version}\n\nShared board:\n${text}`
            const activation = await this.ctx.subagents.startActivation({
              provider: 'spawn', parent: root, childId: m.id, name: this.hostName(m), label: '@' + m.name,
              prompt: blocks(prompt), delivery: 'caller', signal,
              maxDepth: this.ctx.subagents.resolveMaxDepth(),
              // 解读助理必须挂在只挂 persona 的 whale-assistant preset 上（cordis.patch.yml），
              // 从工具面杜绝读写。若该 preset 不可用或启动失败，narrator 暂停即可——
              // 绝不回退成继承父会话的全部工具。DSH 0.3 之前的宿主没有 agentPreset 能力，
              // 那时该角色不保证硬只读（spawn provider 的 capabilities.agentPreset 会拒绝）。
              ...(m.role === 'narrator' && { agentPreset: 'whale-assistant' }),
              ...(m.route && { agentOptions: m.route }), ...(m.cwd && { cwd: m.cwd }),
            })
            // Lifecycle events cover cold resumes too. Always observe the receipt's rejection.
            activation.result.catch(e => this.ctx.logger.warn('Swarm child settlement: ' + faultText(e)))
            if (signal.aborted || !this.current(root, boardId)) { await activation.dispose(); return }
          }
        }
        if (!signal.aborted && this.current(root, boardId)) {
          this.change(root, boardId, { update: [{ id: m.id, started: true, cursor: pending.at(-1).no, deliveryHold: null }] })
        }
      } catch (error) {
        if (signal.aborted || !this.current(root, boardId)) return
        // A new end edge frees capacity. Keep the public assignment in the outbox until then.
        if (['ACTIVATION_LIMIT_REACHED', 'ACTIVATION_CLOSING'].includes(error.code)) {
          const deliveryHold = error.code === 'ACTIVATION_LIMIT_REACHED' ? 'capacity' : 'closing'
          const latest = this.current(root, boardId).members.find(item => item.id === memberId)
          if (latest?.state === 'waiting' && latest.deliveryHold !== deliveryHold) {
            this.change(root, boardId, { update: [{ id: memberId, deliveryHold }] })
          }
          return
        }
        if (!m.started && ['DUPLICATE_CHILD', 'DUPLICATE_AGENT_NAME'].includes(error.code)) {
          // A crash may separate native catalog admission from our cursor commit.
          try {
            const catalogId = await this.ctx.subagents.resolveName(root, this.hostName(m), signal)
            if (signal.aborted || !this.current(root, boardId)) return
            if (catalogId === m.id) {
              this.change(root, boardId, { update: [{ id: m.id, started: true }] })
              continue
            }
          } catch (lookupError) {
            if (!signal.aborted) this.pause(root, boardId, m, faultText(lookupError))
            return
          }
        }
        this.pause(root, boardId, m, faultText(error))
        return
      }
    }
  }

  hostName(member) {
    // DSH's sibling catalog outlives a board. Keep aliases reusable on subsequent runs.
    return member.name.slice(0, 23) + '-' + member.id.slice(0, 8)
  }

  // DSH waits for native children but cannot see our one-shot processes.
  // A native worker can start a CLI verifier after the coordinator went idle,
  // so join from either turn. A report can itself launch another CLI run.
  async waitForCliRuns(agent, signal) {
    if (!this.headless || !this.cliRuns.size) return
    const owner = this.locate(agent)
    if (!owner || owner.board.phase !== 'active') return
    const { root, board: { id } } = owner
    const pending = () => [...this.cliRuns.values()].filter(run => run.root === root && run.boardId === id)
    let runs = pending()
    if (!runs.length) return
    const stop = AbortSignal.any([signal, this.lifetime.signal])
    while (runs.length && this.current(root, id)) {
      await waitWithSignal(stop, () => Promise.all(runs.map(run => run.promise)))
      runs = pending()
    }
    // A pause notice or a batched review can still be in the public outbox.
    const board = this.current(root, id)
    if (board && this.pending(board, byName(board, LEAD)).length) {
      await waitWithSignal(stop, () => this.scheduler.deliver(root, id, root.id))
    }
  }

  /** Prompt handed to a CLI executor: identity, brief, board context and the output contract. */
  cliPrompt(board, member, text, executor, target) {
    const contract = member.role === 'verifier'
      ? 'A verifier returns {"type":"review","worker":"<worker>","report":<pending report post number>,'
        + '"verdict":"pass|changes","evidence":"...","verification":[{"claim":"...","method":"rerun|inspect",'
        + '"observed":"...","outcome":"confirmed|refuted|unverified"}],"residualRisk":"..."} against the current '
        + 'pending report. For rerun include command. A pass needs at least one confirmed verification entry. '
        + 'Use at least 8 characters for residualRisk. Never edit files as verifier.'
      : `A ${member.role} returns {"type":"report","brief":${member.briefNo ?? '<current brief post number>'},`
        + '"evidence":"...","changes":"...","checks":[{"command":"...","result":"pass|fail|not_run",'
        + '"output":"...","evidenceRef":"..."}],"notRun":"..."}. Never report a check you did not run as pass '
        + 'and never fabricate evidence. Omit unused optional fields such as output, evidenceRef or notRun. Never use empty strings.'
    return [
      `Swarm objective:\n${board.objective}`,
      `You are @${member.name} (${member.role}) for this Whale Pod round. A CLI executor "${executor}"`
        + (executor !== 'agy' && !this.cliMockInjected ? '' : ' (mock mode in this build)')
        + ' runs this one-shot delivery. The board is written only from your final JSON result by the runtime; you cannot call swarm_* tools.',
      `Your public brief:\n${member.brief}`,
      member.briefNo ? `briefNo: ${member.briefNo}` : '',
      member.owns?.length ? 'Owned paths: ' + JSON.stringify(member.owns) : '',
      member.acceptance?.length ? 'Acceptance checks: ' + JSON.stringify(member.acceptance) : '',
      `Shared board:\n${text}`,
      target ? `Review only worker "${target.name}" (no @), report ${target.report}. Worker brief:\n${target.brief}` : '',
      'Output contract: the final answer must contain exactly one JSON object inside a ```json fence (or a single balanced JSON object). '
        + 'This schema takes precedence over any output format in the brief or board. Put the requested result in evidence. '
        + 'Do not add top-level fields. ' + contract,
    ].filter(Boolean).join('\n\n')
  }

  /**
   * Start one CLI run for a member that is already marked working. The run is
   * asynchronous: drain() returns immediately so the assignment publishes do not wait
   * for the executor. Settling writes the board through report()/review() and wakes
   * the next actors through the existing deliver() path.
   */
  launchCliRun(root, boardId, member, board, executor, prompt, jobSignal, target) {
    const controller = new AbortController()
    const signal = AbortSignal.any([jobSignal, this.lifetime.signal, controller.signal])
    const run = { controller, root, boardId, memberId: member.id, executor, promise: null }
    const policy = this.policy()
    const sessionDir = this.ctx.get?.('workingDirectory')?.get(root.session) || process.cwd()
    const request = {
      executor, ...cliSelection(executor, member.route), role: member.role, permission: policy.cliPermission ?? DEFAULT_CLI_PERMISSION,
      allowUnsandboxedOpencode: policy.allowUnsandboxedOpencode === true,
      timeoutMs: policy.cliTimeoutMs, cwd: resolve(sessionDir, member.cwd || target?.cwd || '.'), prompt, member, board,
    }
    this.cliRuns.set(member.id, run)
    const settle = async result => {
      if (signal.aborted || this.closed || !this.current(root, boardId)) return
      try {
        await this.finishCliRun(root, boardId, member, executor, result, target?.report)
      } catch (error) {
        // A board race or a closed round after the write attempt is not a CLI result failure.
        if (!signal.aborted && !this.closed) this.ctx.logger.warn('Swarm CLI settlement: ' + faultText(error))
      }
    }
    const runner = this.cliExecutors[executor]
    run.promise = Promise.resolve()
      .then(async () => {
        if (!this.cliMockInjected && (request.cliModel || request.cliReasoningEffort)) {
          const catalog = await waitWithSignal(signal, () => this.cliCatalog(executor))
          assertCatalogSelection(request, catalog)
          signal.throwIfAborted()
          this.assertCliReady(executor)
          if ((this.policy().cliPermission ?? DEFAULT_CLI_PERMISSION) !== request.permission) {
            throw new Error('CLI permissions changed during model discovery. Retry with the current settings.')
          }
        }
        return runner.invoke(request, signal)
      })
      .then(result => settle(result), error => {
        if (signal.aborted || this.closed || !this.current(root, boardId)) return
        this.failCliRun(root, boardId, member, executor, error, 'run')
      })
      .catch(error => {
        if (!this.closed) this.ctx.logger.warn('Swarm CLI settlement: ' + faultText(error))
      })
      .finally(() => { if (this.cliRuns.get(member.id) === run) this.cliRuns.delete(member.id) })
  }

  async finishCliRun(root, boardId, member, executor, result, expectedReport) {
    const board = this.current(root, boardId)
    if (!board) return
    const live = board.members.find(item => item.id === member.id)
    if (!live || live.state === 'killed' || live.state === 'paused') return
    if (result === null || result === undefined || result.ok === false) {
      this.failCliRun(root, boardId, member, executor, result ?? new Error('the executor returned no result'), 'run')
      return
    }
    const text = typeof result === 'string' ? result : (result.finalText ?? result.text ?? '')
    const mock = cliRunIsMock(result, executor)
    let delta
    try {
      const contract = parseCliResult(text, { role: live.role, board, member: live })
      if (contract.type === 'review' && contract.report !== expectedReport) {
        throw new Error('CLI review does not match the delivered report.')
      }
      if (contract.type === 'report') {
        delta = report(board, live, contract.evidence, contract.brief, {
          ...(contract.changes !== undefined && { changes: contract.changes }),
          ...(contract.checks !== undefined && { checks: contract.checks }),
          ...(contract.notRun !== undefined && { notRun: contract.notRun }),
          mock,
        })
      } else {
        delta = review(board, live, {
          worker: contract.worker, report: contract.report, verdict: contract.verdict,
          evidence: contract.evidence, verification: contract.verification, residualRisk: contract.residualRisk,
          mock,
        })
      }
    } catch (error) {
      // Parse/schema failures and board consistency gates never write a report or review.
      this.failCliRun(root, boardId, member, executor, error, 'result')
      return
    }
    delta.update = [...(delta.update ?? []), { id: live.id, state: 'waiting', fault: '', started: true }]
    await this.publish(root, boardId, delta)
  }

  /** Park a CLI member after a failed/invalid run: system notice + paused, never a forged report. */
  failCliRun(root, boardId, member, executor, error, phase) {
    const board = this.current(root, boardId)
    const live = board?.members.find(item => item.id === member.id)
    if (!live || live.state === 'killed' || live.state === 'paused') return
    const label = executor !== 'agy' && !this.cliMockInjected ? `CLI ${executor}` : `CLI ${executor} (mock)`
    let detail
    if (phase === 'result') {
      detail = `produced no valid result JSON (${faultText(error)}). The member is paused; no report or review was created.`
    } else if (error && typeof error === 'object' && error.ok === false) {
      const parts = []
      if (error.timedOut) parts.push('timed out')
      if (error.exitCode !== undefined && error.exitCode !== null) parts.push('exit code ' + error.exitCode)
      const stderr = cliDiagnostic(error.stderr)
      detail = `failed${parts.length ? ' (' + parts.join(', ') + ')' : ''}${stderr ? ': ' + stderr : ''}. The member is paused; no report or review was created.`
    } else {
      detail = `failed: ${faultText(error)}. The member is paused; no report or review was created.`
    }
    this.pause(root, boardId, live, `${label} ${cliDiagnostic(detail)}`.slice(0, 400))
  }

  pause(root, id, member, reason) {
    const board = this.current(root, id)
    const latest = board?.members.find(m => m.id === member.id)
    if (!latest || latest.state === 'killed') return
    // Parked means a human decides next; a stale interruption count must not shorten the next budget.
    this.interrupts.delete(member.id)
    const fault = String(reason ?? '').trim() || String(latest.fault ?? '')
    if (latest.state === 'paused') {
      // Same pause cause repeating while parked (e.g. rate-limit auto-retry loops): refresh internal
      // bookkeeping only — do not rewrite member state or spam the coordinator with another notice.
      const previous = this.pauseRepeats.get(member.id)
      this.pauseRepeats.set(member.id, {
        fault: latest.fault || fault,
        count: (previous?.count ?? 1) + 1,
      })
      if (sameFault(latest.fault, fault)) return
      // A genuinely different fault replaces the visible reason without a second pause announcement.
      this.change(root, id, { update: [{ id: member.id, fault }] })
      return
    }
    const announced = board.posts.some(post => post.kind === 'notice' && post.text.startsWith(`@${latest.name} paused:`))
    const repeatAfterRetry = Boolean(latest.fault) && sameFault(latest.fault, fault) && announced
    this.pauseRepeats.set(member.id, { fault, count: 1 })
    this.change(root, id, {
      update: [{ id: member.id, state: 'paused', fault }],
      ...(repeatAfterRetry ? {} : {
        posts: [note('system', member.role === 'coordinator' ? [] : [LEAD], 'notice', `@${member.name} paused: ${fault}`)],
      }),
    })
    if (member.role !== 'coordinator' && !repeatAfterRetry) this.later(() => this.deliver(root, id))
  }

  /**
   * Record that the user cancelled a Session's turn. The Host marks `reason.kind === 'user'` on the
   * stopped Session's own `turn/end`, while the settlement that follows (`subagent/end`) only carries
   * a bare `aborted`; this timestamp is what lets the plugin tell the two apart afterwards.
   */
  noteUserCancel(sessionId, at = Date.now()) {
    if (this.closed) return
    // Drop stamps past the recognition window so a long-lived runtime cannot accumulate
    // entries across rounds (index.js only records sessions of the active board).
    for (const [id, stamp] of this.userCancels) {
      if (at - stamp > USER_CANCEL_WINDOW_MS) this.userCancels.delete(id)
    }
    this.userCancels.set(sessionId, at)
  }

  /** Drop every user-cancel stamp that belongs to a round that just ended or was detached. */
  forgetUserCancels(root, board) {
    const ids = [root?.id, root?.session?.id, root?.session?.header?.id]
    for (const member of board?.members ?? []) ids.push(member.id)
    for (const id of ids) if (id !== undefined) this.userCancels.delete(id)
  }

  /**
   * Whether this member's run was cancelled by the user within {@link USER_CANCEL_WINDOW_MS}.
   *
   * A member stopped on its own Session reports the cause on that Session's `turn/end`, while a
   * coordinated stop would report it on the root's. Accept both ids: the member id is the path the
   * Host actually takes today, and the root id keeps a coordinated stop working if the Host ever
   * starts cancelling children with it.
   *
   * The window is closed on the left: an edge stamped before the cancellation (`at < cancelledAt`)
   * does not count. `at` is the event's own time wherever one exists — a Session `turn/end` carries
   * `event.time`; `subagent/end` (`SubagentRunEndInfo`) has no timestamp, so `onEnd` falls back to
   * the processing time. Expired entries are dropped here. Pure test; consumption happens in onEnd.
   */
  cancelledByUser(root, memberId, at = Date.now()) {
    for (const id of [memberId, root?.session?.header?.id]) {
      const cancelledAt = this.userCancels.get(id)
      if (cancelledAt === undefined) continue
      if (at < cancelledAt) continue
      if (at - cancelledAt > USER_CANCEL_WINDOW_MS) { this.userCancels.delete(id); continue }
      return true
    }
    return false
  }

  /**
   * Form used by `onEnd`. Only a member's own stamp is one-shot: the settlement that follows the
   * user's stop consumes it, so a later interruption of that member inside the window is no longer
   * read as "the user cancelled this". A stamp on the root Session is shared by every member that
   * stop took down, so it is never consumed — the first settlement must not take it away from the
   * rest. The generic `turn/end` pause only reads the record — the `subagent/end` that arrives right
   * after still needs it to choose "park" over "retry".
   */
  consumeUserCancel(root, memberId, at = Date.now()) {
    const own = this.userCancels.get(memberId)
    if (own !== undefined) {
      if (at >= own && at - own <= USER_CANCEL_WINDOW_MS) {
        this.userCancels.delete(memberId)
        return true
      }
      if (at - own > USER_CANCEL_WINDOW_MS) this.userCancels.delete(memberId)
    }
    const rootId = root?.session?.header?.id
    if (rootId !== undefined && rootId !== memberId) {
      const rootAt = this.userCancels.get(rootId)
      if (rootAt !== undefined) {
        if (at >= rootAt && at - rootAt <= USER_CANCEL_WINDOW_MS) return true
        if (at - rootAt > USER_CANCEL_WINDOW_MS) this.userCancels.delete(rootId)
      }
    }
    return false
  }

  background(promise) {
    promise.catch(e => { if (!this.closed) this.ctx.logger.warn('Swarm: ' + faultText(e)) })
  }

  // Native Session observers may run inside an append. DSH forbids reentrant writes.
  later(action) {
    this.background(Promise.resolve().then(() => this.closed ? undefined : action()))
  }

  onStart(info) {
    const root = this.ctx.agents.get(info.parentSessionId)
    const board = root && this.board(root)
    const member = board?.members.find(m => m.id === info.id)
    if (board?.phase !== 'active' || !member || member.state === 'killed' || member.state === 'paused') return
    // CLI members have no DSH child session: a foreign native start edge must not drive them.
    if (declaresCliExecutor(member.route)) return
    this.epochs.set(info.id, { runId: info.runId, root })
    this.change(root, board.id, { update: [{ id: member.id, state: 'working', fault: '' }] })
  }

  onEnd(info) {
    const parent = this.ctx.agents.get(info.parentSessionId)
    if (!parent) return
    // DSH capacity is pooled per tree root. A nested native child can release a slot for our queue.
    let root
    try { root = this.ctx.subagents.rootOf(parent) }
    catch { return }
    const board = root && this.board(root)
    if (board?.phase !== 'active') return
    const m = board.members.find(m => m.id === info.id)
    const epoch = this.epochs.get(info.id)
    // CLI members settle through their own run handle, never through subagent/end.
    if (m && declaresCliExecutor(m.route)) return
    // A duplicated end edge for a run already settled must not spend another retry.
    if (m && info.runId !== undefined && this.settledRuns.get(info.id) === info.runId) return
    // A run that was still in flight when the member was paused settles late: consume its end edge
    // without reviving the member. Only a distinct, later Host interruption after a user-cancel
    // settlement is treated as a fresh retry trigger (see the host-interruption budget below).
    const latePauseSettlement = m?.state === 'paused' && (m.fault !== 'user-cancelled'
      || !HOST_INTERRUPTED.has(info.stopReason)
      || info.runId === undefined
      || info.runId === this.settledRuns.get(info.id))
    if (latePauseSettlement) {
      this.epochs.delete(info.id)
      if (info.runId !== undefined) this.settledRuns.set(info.id, info.runId)
    } else if (m && m.state !== 'killed' && (!epoch?.runId || epoch.runId === info.runId)) {
      this.epochs.delete(info.id)
      if (info.stopReason === 'completed') {
        this.interrupts.delete(m.id)
        this.settledRuns.set(info.id, info.runId)
        this.change(root, board.id, { update: [{ id: m.id, state: 'waiting' }] })
      } else if (HOST_INTERRUPTED.has(info.stopReason)) {
        // The Host cancelled the run: keep the member deliverable and let the retry tail below
        // re-drive it. Announce the first attempt and the final give-up, stay quiet in between.
        this.settledRuns.set(info.id, info.runId)
        if (this.consumeUserCancel(root, m.id)) {
          // The user stopped this turn on purpose. Resuming would fight them: park the member and
          // let a fresh instruction wake it.
          this.interrupts.delete(m.id)
          this.pause(root, board.id, m, 'user-cancelled')
          return
        }
        const attempts = (this.interrupts.get(m.id) ?? 0) + 1
        this.interrupts.set(m.id, attempts)
        if (attempts > HOST_INTERRUPT_RETRIES) {
          this.interrupts.delete(m.id)
          this.pause(root, board.id, m, `host-cancelled ×${attempts}`)
        } else {
          const posts = []
          if (attempts === 1) {
            posts.push(note('system', m.role === 'coordinator' ? [] : [LEAD], 'notice',
              `@${m.name} interrupted by the Host (${info.stopReason}); retrying up to ${HOST_INTERRUPT_RETRIES}×`))
          }
          // A cancelled run leaves nothing in the outbox — the member already consumed its brief.
          // Waiting alone would wait forever, so re-arm it the same way a manual resume does.
          if (m.role !== 'coordinator' && this.pending(board, m).length === 0) {
            posts.push(note('system', [m.name], 'post',
              `@${m.name} The Host cancelled your run (${info.stopReason}). Resume your existing assignment; do not redo work you already finished.`))
          }
          this.change(root, board.id, {
            update: [{ id: m.id, state: 'waiting', fault: '' }],
            ...(posts.length > 0 && { posts }),
          })
        }
      } else {
        this.interrupts.delete(m.id)
        this.settledRuns.set(info.id, info.runId)
        this.pause(root, board.id, m, info.stopReason)
      }
    }
    // Retry parked requests only after DSH has finished releasing this residency.
    setImmediate(() => this.background(this.deliver(root, board.id)))
  }

  restore(agent) {
    if (this.closed || this.ctx.agents.get(agent.id) !== agent) return
    const parent = this.ctx.agents.get(agent.session.header.parentSession)
    const parentBoard = parent && this.board(parent)
    const m = parentBoard?.members.find(m => m.id === agent.id)
    if (parentBoard?.phase === 'active' && m && m.state !== 'killed') {
      if (m.pendingRoute) {
        const route = m.route ?? agent.model.current()
        // A pending route is an explicit selection, so the live Host list must still allow it —
        // a cold restore must not hand back a model revoked while this member was parked. The
        // plugin blocklist applies too, and either failure keeps the retry and pauses the member.
        try { this.assertMemberRouteAllowed(parent, m) }
        catch (error) {
          // Keep pendingRoute intact so a later policy change can safely retry; never select the refused model.
          this.pause(parent, parentBoard.id, m, faultText(error))
          return
        }
        const current = agent.model.current()
        if (!sameRoute(current, route) || !sameEffort(current, route)) agent.model.select(route)
        this.change(parent, parentBoard.id, { update: [{ id: m.id, pendingRoute: false }] })
      }
      if (m.role === 'narrator' && m.route) {
        // narrator 的配置路由保存在成员上：冷恢复/重启后若活会话停在别的模型，放行前把它
        // 拉回配置路由；授权或黑名单拒绝时暂停，绝不静默改用另一个模型。
        try { this.assertMemberRouteAllowed(parent, m) }
        catch (error) {
          this.pause(parent, parentBoard.id, m, faultText(error))
          return
        }
        const current = agent.model?.current?.()
        if (!sameRoute(current, m.route) || !sameEffort(current, m.route)) {
          if (typeof agent.model?.select === 'function') agent.model.select(m.route)
        }
      }
      if (!this.epochs.has(m.id)) this.epochs.set(m.id, { root: parent })
      if (m.isolated) this.recordCheckout(agent, parent, parentBoard, m)
    }
    const board = this.board(agent)
    if (board?.phase !== 'active') return
    if (agent.session.header.origin !== 'subagent') this.recoverCliAfterRestart(agent, board)
    this.resumeAfterRestart(agent, board)
    // 重启前就空转的一轮在重启后也要能自己收尾。
    this.armEmptyRound(agent, this.board(agent))
    this.background(this.deliver(agent, board.id))
  }

  /**
   * After a Host restart the runs that were in flight are gone. The shutdown leaves their members
   * either still `working` (no end edge arrived) or `paused` with the plain `aborted` the generic
   * turn/end branch records for a disposed turn. Re-arm those the same way a Host interruption is
   * retried: a wake post when the outbox has nothing to deliver, under the same retry budget.
   * `user-cancelled` and real failures stay parked — those are deliberate stops.
   */
  resumeAfterRestart(root, board) {
    if (board?.phase !== 'active') return
    for (const m of board.members) {
      if (declaresCliExecutor(m.route)) continue
      if (!hasChildSession(m) || m.state === 'killed' || m.role === 'monitor') continue
      if (this.ctx.agents.get(m.id)?.status === 'running') continue
      const restartAborted = m.state === 'paused' && m.fault === 'aborted'
      if (m.state !== 'working' && !restartAborted) continue
      // The budget lives on the board, not in this process: `interrupts` is in-memory and a restart
      // wipes it, so a crash loop would otherwise retry for ever. Count the notices the board
      // already carries for this member — the same family `onEnd` announces on interruptions.
      const attempts = board.posts.filter(p => p.kind === 'notice' && typeof p.text === 'string'
        && p.text.startsWith(`@${m.name} interrupted by the Host`)).length + 1
      this.interrupts.set(m.id, attempts)
      if (attempts > HOST_INTERRUPT_RETRIES) {
        this.interrupts.delete(m.id)
        this.pause(root, board.id, m, `host-cancelled ×${attempts}`)
        continue
      }
      const posts = [note('system', [LEAD], 'notice',
        `@${m.name} interrupted by the Host (restart); retrying up to ${HOST_INTERRUPT_RETRIES}× (${attempts}/${HOST_INTERRUPT_RETRIES})`)]
      if (this.pending(board, m).length === 0) {
        posts.push(note('system', [m.name], 'post',
          `@${m.name} The Host restarted and dropped your run. Resume your existing assignment; do not redo work you already finished.`))
      }
      this.change(root, board.id, {
        update: [{ id: m.id, state: 'waiting', fault: '' }],
        ...(posts.length > 0 && { posts }),
      })
    }
  }

  /**
   * A CLI run lives only in memory; a Host restart loses it. A member that was working
   * (or waiting with an unconsumed outbox that would otherwise auto-start) is parked with
   * a clear fault instead of being retried or interrupted as a native child. A fresh
   * post/brief wakes it for a new one-shot run.
   */
  recoverCliAfterRestart(root, board) {
    if (board?.phase !== 'active') return
    const update = []
    const posts = []
    for (const member of board.members) {
      if (!declaresCliExecutor(member.route)) continue
      if (member.state === 'killed' || member.state === 'paused') continue
      if (this.cliRuns.has(member.id)) continue
      const abandoned = member.state === 'working'
        || (member.state === 'waiting' && this.pending(board, member).length > 0)
      if (!abandoned) continue
      update.push({ id: member.id, state: 'paused', fault: CLI_RESTART_FAULT })
      posts.push(note('system', [LEAD], 'notice', `@${member.name} paused: ${CLI_RESTART_FAULT}`))
    }
    if (update.length) this.change(root, board.id, { update, posts })
  }

  recordCheckout(agent, root, board, member) {
    const checkout = this.projection.stateOf(agent.session).checkout
    if (!checkout || member.state === 'killed' || member.checkout?.path === checkout.path) return
    this.change(root, board.id, { update: [{ id: member.id, checkout }],
      posts: [note(member.name, [], 'notice', 'Worktree ' + checkout.path + '\nBranch ' + checkout.branch)] })
  }

  monitor(root, id) {
    if (!this.current(root, id)) return
    const existing = this.timers.get(id)
    if (existing) clearTimeout(existing)
    this.timers.delete(id)
    if (root.status === 'running') return
    const timer = setTimeout(() => {
      this.timers.delete(id)
      const board = this.current(root, id)
      if (!board || root.status === 'running' || byName(board, LEAD).state === 'paused') return
      // 监控者只看交付成员：narrator 在转述不算「全员都在忙」，不该压住催办提醒。
      if (board.members.some(m => m.state === 'working' && m.role !== 'narrator') || this.busy(root)) return
      // 没有 worker 的 board（命令回退或等待协调者派工）没有「缺报告/缺评审」可言：
      // 提醒只会变成会话里的一条噪声消息（真机上就是这样冒出来的）。
      if (!board.members.some(m => (m.role === 'worker' || m.role === 'auditor') && m.state !== 'killed')) return
      // One alert per substantive change. Status transitions and monitor delivery cannot rearm it.
      const lastAlert = board.posts.findLastIndex(p => p.kind === 'monitor')
      if (!board.posts.slice(lastAlert + 1).some(p => p.from === 'user' || p.to.length || p.kind === 'notice')) return
      const text = 'All members are quiet while the swarm is open. Inspect the board, follow up on missing reports or reviews, or finish the verified work.'
      this.background(this.publish(root, id, { posts: [note(MONITOR, [LEAD], 'monitor', text)] }))
    }, this.quietMs)
    timer.unref?.()
    this.timers.set(id, timer)
  }

  agentStatus(agent, status) {
    if (this.ctx.agents.get(agent.id) !== agent) return
    if (agent.session.header.origin === 'subagent') {
      // Human steering can wake a still-resident child without a new start edge.
      if (status !== 'running') return
      const found = this.locate(agent)
      if (found?.board.phase === 'active' && !['working', 'killed'].includes(found.member.state))
        this.change(found.root, found.board.id, { update: [{ id: agent.id, state: 'working', fault: '' }] })
      return
    }
    const board = this.board(agent)
    if (board?.phase !== 'active') return
    const lead = byName(board, LEAD)
    const state = status === 'running' ? 'working' : 'waiting'
    if (!(lead.state === 'paused' && state === 'waiting') && lead.state !== state)
      this.change(agent, board.id, { update: [{ id: agent.id, state, fault: '' }] })
    this.monitor(agent, board.id)
    // 空轮的兜底：协调者空闲时起表（有人被派工时 change() 会清掉），再次开跑就撤表。
    if (status === 'running') this.clearEmptyRound(board.id)
    else this.armEmptyRound(agent, this.board(agent))
    // 协调者从 working 回到 idle 时，公开帖可能还停在 outbox 里（投递在 working 期间直接返回，
    // 而根会话没有 subagent/end 事件来重试）。这里按板合并补一次投递：没有待投递时 deliver 直接返回，
    // 有的话只递送一次并把游标推进到收件箱接纳之后（v0.7.11 评审 B）。
    if (status !== 'running') this.later(() => this.deliver(agent, board.id))
  }

  cancelMember(root, id, member) {
    this.scheduler.cancel(root, id, member.id)
    this.epochs.delete(member.id)
    this.interrupts.delete(member.id)
    this.settledRuns.delete(member.id)
    this.userCancels.delete(member.id)
    // A CLI run has an in-process handle, not a DSH child session: abort it here
    // and never send a native interrupt for a CLI member.
    const cliRun = this.cliRuns.get(member.id)
    if (cliRun) {
      this.cliRuns.delete(member.id)
      cliRun.controller.abort()
    }
    if (declaresCliExecutor(member.route)) return
    // narrator 也有真实子会话：收队/换轮时随轮一起取消。
    if (hasChildSession(member)) this.ctx.subagents.interrupt(member.id, { kind: 'ancestor', agent: root })
  }

  async remove(root, board, name, options = {}) {
    const m = byName(board, name)
    const delta = retire(board, m, options)
    // retire() 让替补验收员继承原验收员的路由。若那条路由刚被黑名单禁用，替补一启动就会暂停，
    // 待审报告仍无签收人，连续退员只会继续复制同一个禁用路由（v0.7.11 评审 P1）。
    // 这时不能“先写新指派再解释”：保留原指派，让用户显式换到允许的模型后再退。
    for (const replacement of delta.add ?? []) {
      const route = replacement.route ?? root.model.current()
      if (declaresCliExecutor(route)) {
        // A retiring CLI verifier hands its {executor} route to the replacement: CLI routes
        // are not DSH-authorized selections, so preflight them as CLI executors instead.
        try { assertCliRouteShape(route); assertCliAvailable(route.executor); this.assertCliReady(route.executor) }
        catch (cause) {
          throw new Error(`Refusing to retire @${m.name}: the replacement verifier would inherit an unusable CLI route (${faultText(cause)}).`, { cause })
        }
        continue
      }
      try {
        assertRouteAllowed(route, this.policy().blockedModels ?? [])
      } catch (cause) {
        throw new Error(`Refusing to retire @${m.name}: the replacement verifier would inherit blocked model ${route.provider}/${route.model}. `
          + `Switch @${m.name} to an allowed model first (swarm_manage model), then retire.`, { cause })
      }
      // A replacement that inherits an explicit selection must pass the same Host allowlist as
      // the retiring member did. Without this a revoked route would be copied onto a fresh
      // verifier and the hand-off would silently fail on its first activation.
      const explicit = replacement.route && (replacement.routeOrigin === 'explicit'
        || (replacement.routeOrigin === undefined && !sameRoute(replacement.route, root.model.current())))
      if (explicit) {
        try {
          this.assertRouteAuthorized(root, replacement.route)
        } catch (cause) {
          throw new Error(`Refusing to retire @${m.name}: the replacement verifier would inherit model ${route.provider}/${route.model}, which the current DSH child model selection does not authorize. `
            + `Switch @${m.name} to an allowed model first (swarm_manage model), then retire.`, { cause })
        }
      }
    }
    this.change(root, board.id, delta)
    this.cancelMember(root, board.id, m)
    await this.deliver(root, board.id)
  }

  /**
   * 这一轮还有投递/激活在途（可能正在等宿主的并发名额）。规则命中开板与 open()
   * 判断「是否停摆」时必须算上它，否则等待名额的简报会被新一轮顶掉（v0.7.8 评审 P2）。
   */
  busy(root) {
    const board = this.board(root)
    if (board?.phase !== 'active') return false
    if (this.scheduler.busy(root, board.id)) return true
    // Capacity refusals leave the persisted outbox untouched after the in-flight promise settles.
    return board.members.some(member => isChild(member) && this.pending(board, member).length > 0)
  }

  /** Coordinator-visible note for the current round ('' when none). */
  roundNote(root) {
    const board = root && this.board(root)
    if (board?.phase !== 'active') return ''
    const count = board.members.filter(member => ['worker', 'auditor'].includes(member.role) && member.state !== 'killed').length
    const roster = count ? `The current roster has ${count} retained ${count === 1 ? 'worker' : 'workers'}. Use swarm_board to check their assignments.`
      : 'There are no retained workers. Staff the board with swarm_assign: give each independent worker a self-contained brief.'
    return [this.roundNotes.get(board.id), roster].filter(Boolean).join(' ')
  }

  close(root, board, delta) {
    this.clearEmptyRound(board.id)
    this.roundNotes.delete(board.id)
    const update = board.members.filter(m => m.state !== 'killed').map(m => ({ id: m.id,
      state: delta.phase === 'stopped' && hasChildSession(m) ? 'killed' : 'waiting' }))
    this.change(root, board.id, { ...delta, update })
    clearTimeout(this.timers.get(board.id))
    this.timers.delete(board.id)
    for (const m of board.members) this.cancelMember(root, board.id, m)
    this.forgetUserCancels(root, board)
  }

  /**
   * 一轮若没有任何还在场的成员（从没派过工，或者成员都被退掉了），是条死路：协调者回答完那条
   * 消息，就再没有东西会关它。`open()` 以前只是把它就地替换，`close()` 又是唯一写终态的地方，
   * 于是这种轮会以 `active` 挂在看板上好几天（真机见过 4 天）。给它装一个兜底定时器：协调者空闲
   * 且没有活的 worker/verifier，就自动收尾并留一条说明。一旦有人在场，`change()` 会清掉定时器。
   */
  armEmptyRound(root, board) {
    if (this.closed || !board) return
    this.clearEmptyRound(board.id)
    if (board.phase !== 'active') return
    if (liveChild(board)) return
    if (root.status === 'running') return
    const delay = this.emptyRoundTtlMs
    const timer = setTimeout(() => {
      this.emptyTimers.delete(board.id)
      if (this.closed) return
      const current = this.current(root, board.id)
      if (!current || root.status === 'running' || this.busy(root)) return
      if (liveChild(current)) return
      try {
        this.close(root, current, { phase: 'stopped', posts: [note('system', [], 'notice',
          '本轮没有在跑的成员，已自动收尾；需要时再发起一轮。')] })
      } catch { /* the round changed under us; nothing to close */ }
    }, delay)
    timer.unref?.()
    this.emptyTimers.set(board.id, timer)
  }

  clearEmptyRound(id) {
    const timer = this.emptyTimers.get(id)
    if (timer) clearTimeout(timer)
    this.emptyTimers.delete(id)
  }

  detach(root) {
    if (this.closed) return
    this.userCancels.delete(root?.id)
    this.userCancels.delete(root?.session?.id)
    this.userCancels.delete(root?.session?.header?.id)
    this.scheduler.detach(root)
    for (const [id, run] of this.cliRuns) {
      if (run.root === root) {
        this.cliRuns.delete(id)
        run.controller.abort()
      }
    }
    for (const [id, epoch] of this.epochs) if (epoch.root === root) this.epochs.delete(id)
    const board = this.board(root)
    if (board) this.forgetUserCancels(root, board)
    if (board && (!this.ctx.agents.get(root.id) || this.ctx.agents.get(root.id) === root)) {
      this.clearEmptyRound(board.id)
      this.roundNotes.delete(board.id)
      clearTimeout(this.timers.get(board.id)); this.timers.delete(board.id)
    }
  }

  async dispose() {
    this.closed = true
    this.lifetime.abort()
    for (const run of this.cliRuns.values()) run.controller.abort()
    this.cliRuns.clear()
    this.roundNotes.clear()
    this.userCancels.clear()
    this.pauseRepeats.clear()
    for (const timer of this.timers.values()) clearTimeout(timer)
    this.timers.clear()
    for (const timer of this.emptyTimers.values()) clearTimeout(timer)
    this.emptyTimers.clear()
    for (const id of [...this.batchTimers.keys()]) this.clearBatchFlush(id)
    const settled = this.scheduler.dispose()
    for (const [id, { root }] of this.epochs) {
      if (this.ctx.agents.get(root.id) === root && this.ctx.agents.get(id))
        this.ctx.subagents.interrupt(id, { kind: 'ancestor', agent: root })
    }
    await settled
    this.epochs.clear()
  }
}
