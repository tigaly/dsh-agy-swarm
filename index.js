import { Service } from '@deepseek-ai/cordis'
import * as sessionApi from '@deepseek-ai/dsh-session'
import z from '@deepseek-ai/schemastery'
import { WORKTREE, boardText, byName, message, nonblank, note, projection, revise } from './src/board.js'
import { SwarmAutoStart } from './src/auto.js'
import { DEFAULT_MAX_WORKERS_PER_ROUND, DEFAULT_QUIET_MS, LIMITS, WORKER_PRESET_LIMITS, normalizeConfig } from './src/config.js'
import { MODE_EVENT, SwarmMode, modeProjection } from './src/mode.js'
import { SwarmRemote } from './src/remote.js'
import { HOST_INTERRUPTED, SwarmRuntime } from './src/runtime.js'
import { createSwarmService } from './src/service.js'
import { registerSwarmTools, switchModel } from './src/tools.js'

export const name = 'agy-swarm'
export const inject = ['agents', 'commands', 'llm', 'sessions', 'sessionProjections', 'subagents', 'systemPrompt', 'tools']

const workerConfig = z.object({
  name: z.string().max(32),
  displayName: z.string().max(LIMITS.displayName),
  brief: z.string().max(LIMITS.brief),
  // CLI executor for a rule worker (flat, matching provider/model); absent/'dsh' is the DSH path.
  executor: z.string().max(16),
  cliModel: z.string().max(LIMITS.model),
  cliReasoningEffort: z.string().max(LIMITS.reasoningEffort),
  provider: z.string().max(LIMITS.provider).default(''),
  model: z.string().max(LIMITS.model).default(''),
  role: z.string().max(LIMITS.role),
  reasoningEffort: z.string().max(LIMITS.reasoningEffort),
  group: z.string().max(32),
  cwd: z.string().max(LIMITS.cwd),
  owns: z.array(z.string().max(WORKER_PRESET_LIMITS.ownsPath)).max(WORKER_PRESET_LIMITS.owns),
  acceptance: z.array(z.object({
    command: z.string().max(WORKER_PRESET_LIMITS.command),
    expect: z.string().max(WORKER_PRESET_LIMITS.expect),
  })).max(WORKER_PRESET_LIMITS.acceptance),
})
const ruleConfig = z.object({
  id: z.string().max(LIMITS.ruleId),
  name: z.string().max(LIMITS.ruleName),
  enabled: z.boolean().default(true),
  match: z.union([z.const('any'), z.const('all')]).default('any'),
  taskTypes: z.array(z.string().max(LIMITS.taskType)).max(LIMITS.taskTypes).default([]),
  keywords: z.array(z.string().max(LIMITS.keyword)).max(LIMITS.keywords).default([]),
  workers: z.array(workerConfig).max(LIMITS.workersPerRule).default([]),
})
// 角色默认路由：未设置 / 空串 / 空对象由 normalizeConfig 统一视为未设置并从规范化配置省略。
// union 里的空串分支让旧的“清空”写法（narratorRoute: ''）通过 schema 再交给 normalizeConfig。
const roleRouteConfig = z.union([
  z.object({
    executor: z.string().max(16),
    cliModel: z.string().max(LIMITS.model),
    cliReasoningEffort: z.string().max(LIMITS.reasoningEffort),
    provider: z.string().max(LIMITS.provider).default(''),
    model: z.string().max(LIMITS.model).default(''),
    reasoningEffort: z.string().max(LIMITS.reasoningEffort),
  }),
  z.const(''),
])
export const Config = z.transform(z.object({
  cliPermission: z.union(['read-only', 'workspace-write', 'danger-full-access'].map(value => z.const(value))),
  cliTimeoutMs: z.natural().min(1).max(86400000),
  allowUnsandboxedGrok: z.boolean(),
  allowUnsandboxedOpencode: z.boolean(),
  quietMs: z.natural().max(LIMITS.quietMs).default(DEFAULT_QUIET_MS),
  autoAssign: z.boolean().default(true),
  // 一等只读「解读助理」角色：默认开启。normalizeConfig 对缺省保持关闭（保护直接构造
  // runtime 的旧测试），这里在 schema 层把默认补成 true，保证真实运行的每一轮都有它。
  narrator: z.boolean().default(true),
  blockedModels: z.array(z.string()).max(LIMITS.blockedModels).default([]),
  maxWorkersPerRound: z.natural().min(1).max(LIMITS.maxWorkersPerRound).default(DEFAULT_MAX_WORKERS_PER_ROUND),
  rules: z.array(ruleConfig).max(LIMITS.rules).default([]),
  narratorRoute: roleRouteConfig,
  verifierRoute: roleRouteConfig,
  auditorRoute: roleRouteConfig,
}), normalizeConfig)

const help = [
  '开局与收尾',
  '  /swarm <任务>                  开启鲸群协作（首词撞命令名时用 /swarm start <任务>）',
  '  /swarm stop                    停止本轮协作（讨论板保留只读）',
  '查看进展',
  '  /swarm board [编号] [@成员]    查看讨论板消息（可按起始 #编号 或 @成员 筛选）',
  '  /swarm status                  查看成员状态与验收进度',
  '讨论沟通',
  '  /swarm post @成员 内容         公开发言并唤醒对方（支持 @分组、@workers、@verifiers、@all）',
  '  /swarm tell @成员 内容         给已启动成员发私信（不上公开讨论板）',
  '调整成员',
  '  /swarm revise @成员 新任务     更新任务说明并重新验收',
  '  /swarm model @成员 服务商 模型 为待命或已暂停的成员切换模型',
  '  /swarm remove @成员            移除成员',
].join('\n')
const success = text => ({ kind: 'success', text })
const controls = new Set(['board', 'status', 'post', 'tell', 'revise', 'model', 'remove', 'stop', 'help'])

// The one-shot driver submits its argument as ordinary user text, bypassing
// the command dispatcher. Only an explicit task opts this invocation in.
function headlessRequest(task) {
  const text = task?.trim()
  const match = /^\/swarm\s+(\S+)(?:\s+([\s\S]*))?$/.exec(text ?? '')
  if (!match || controls.has(match[1])) return
  const objective = match[1] === 'start' ? match[2] : text.slice('/swarm'.length).trim()
  if (objective) return { text, objective }
}

function selectPage(board, tail) {
  const match = /^(?:(\d+)\s*)?(?:@([a-z][a-z0-9-]*))?$/.exec(tail)
  if (!match) throw new Error('用法 /swarm board [编号] [@成员]')
  if (match[2]) byName(board, match[2])
  return boardText(board, { after: Number(match[1] ?? 0), latest: match[1] === undefined, member: match[2] })
}

export async function command(rt, getConfig, { agent, rawInput, attachments, signal }) {
  const input = rawInput.trim()
  const [, verb = '', tail = ''] = /^(\S+)(?:\s+([\s\S]*))?$/.exec(input) ?? []
  try {
    signal.throwIfAborted()
    if (input && !controls.has(verb)) {
      const objective = nonblank(verb === 'start' ? tail : input, 'task')
      const result = await rt.startConfigured(agent, objective, attachments ?? [], getConfig(), signal)
      return { ...success(result.mode === 'propose'
        ? '已匹配常用团队，候选名单已贴到讨论板；协调者会在本回合用 swarm_assign 派工，稍后可用 /swarm board 查看分工与进度。'
        : '鲸群已启动，协调者正在拆解目标并分配任务；稍后可用 /swarm board 查看进度。'), mode: result.mode }
    }
    if (attachments?.length) throw new Error('附件请随 /swarm <任务> 一起发送。')
    if (verb === 'help') return success(help)
    const found = rt.locate(agent)
    if (!found) {
      if (!input || verb === 'board' || verb === 'status') return success('当前会话还没有启动鲸群。\n' + help)
      throw new Error('请先发送 /swarm <任务> 开启鲸群协作。')
    }
    const { root, board } = found
    if (verb === 'board' || !input || (verb === 'status' && !tail)) {
      const snapshot = verb === 'board' ? selectPage(board, tail) : boardText(board, { after: board.posts.length })
      return success(`Whale Pod [${board.id}]\n${snapshot}`)
    }
    if (verb === 'status') throw new Error('用法 /swarm status')
    if (root !== agent) throw new Error('请在协调者主会话中操作。')
    if (board.phase !== 'active') throw new Error('本轮协作已结束，可用 /swarm <任务> 开启新一轮。')
    if (verb === 'post') {
      const post = message(board, 'user', nonblank(tail, 'message'))
      await rt.publish(root, board.id, post)
      return success('已发布到讨论板 #' + (board.posts.length + 1))
    }
    if (verb === 'stop') {
      if (tail) throw new Error('用法 /swarm stop')
      rt.close(root, board, { phase: 'stopped', posts: [note('user', [], 'finish', '用户停止了本轮 Whale Pod。')] })
      if (root.status === 'running') root.cancel({ kind: 'user' })
      return success('本轮鲸群协作已停止。')
    }
    const target = /^@([a-z][a-z0-9-]*)(?:\s+([\s\S]+))?$/.exec(tail)
    if (!target) throw new Error(help)
    const [, alias, rest = ''] = target
    if (verb === 'revise') {
      await rt.publish(root, board.id, revise(board, 'user', byName(board, alias), rest))
      return success('已更新 @' + alias + ' 的任务说明，后续报告将重新验收。')
    }
    if (verb === 'tell') {
      const m = byName(board, alias)
      if (!['worker', 'verifier', 'auditor'].includes(m.role) || !m.started || m.state === 'killed')
        throw new Error('请选择已启动且未退出的成员。')
      const text = nonblank(rest, 'message')
      await rt.promptMember(root, m, text, signal)
      return success('已私信发送给 @' + alias + '。')
    }
    if (verb === 'model') {
      const pair = /^(\S+)\s+(\S+)$/.exec(rest)
      if (!pair) throw new Error('用法 /swarm model @成员 服务商 模型')
      await switchModel(rt, root, board, alias, { provider: pair[1], model: pair[2] }, signal, true)
      return success('已更新 @' + alias + ' 的模型。')
    }
    if (verb === 'remove' && !rest) {
      await rt.remove(root, board, alias)
      return success('已移除 @' + alias)
    }
    throw new Error(help)
  } catch (error) {
    return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
  }
}

export async function apply(ctx, config) {
  let currentConfig = normalizeConfig(config)
  // RC exports the writer from session. Alpha moved the concrete writer to session-store.
  const records = typeof sessionApi.appendPluginRecord === 'function'
    ? sessionApi : await import('@deepseek-ai/dsh-session-store')
  const handle = await ctx.sessionProjections.register(projection)
  const modeHandle = await ctx.sessionProjections.register(modeProjection)
  const headless = ctx.get?.('headlessStartup')
  const rt = new SwarmRuntime(ctx, handle, currentConfig.quietMs, records.appendPluginRecord, () => currentConfig,
    { headless: Boolean(headless) })
  const mode = new SwarmMode(modeHandle, records.appendPluginRecord)
  const auto = new SwarmAutoStart({ rt, mode, config: () => currentConfig,
    headlessRequest: headlessRequest(headless?.task) })
  const remote = new SwarmRemote(ctx, rt, () => currentConfig, next => {
    currentConfig = normalizeConfig(next)
    rt.quietMs = currentConfig.quietMs
  }, mode)
  ctx.plugin(createSwarmService(Service, remote))
  ctx.effect(() => () => { auto.dispose(); return rt.dispose() }, 'agy-swarm:runtime')
  registerSwarmTools(ctx, rt, { mode, auto })
  ctx.commands.register({ name: 'swarm', definitionId: 'dsh-agy-swarm',
    description: '开启鲸群协作，或在讨论板查看进度、发言与调整成员',
    input: { hint: '<任务> | start | board | status | post | tell | revise | model | remove | stop', attachments: true },
    handler: invocation => command(rt, () => currentConfig, invocation),
  })
  const global = { global: true }
  if (headless) ctx.on('agent/turn-stopping', async ({ agent, signal }) => {
    await rt.waitForCliRuns(agent, signal)
  }, global)
  ctx.on('subagent/start', info => rt.later(() => rt.onStart(info)), global)
  ctx.on('subagent/end', info => rt.later(() => rt.onEnd(info)), global)
  ctx.on('agent/created', async ({ agent }) => { await Promise.resolve(); rt.restore(agent) }, global)
  ctx.on('agent/disposed', ({ agent }) => { auto.cancel(agent); rt.detach(agent) }, global)
  ctx.on('agent/status', ({ agent, status }) => rt.later(() => rt.agentStatus(agent, status)), global)
  ctx.on('session/event', (session, event) => {
    if (event.type === 'user/message') {
      const agent = ctx.agents.get(session.id)
      if (agent?.session === session) auto.maybeStart(agent, event.data)
      return
    }
    // 用户按下原生停止时，宿主把该会话那一轮的 turn/end 标成 aborted + reason.kind === 'user'。
    // 这与「父级取消 / 流空闲超时」不同：后者不是用户意图，不该让成员被暂停，前者必须尊重。
    // 注意这里**不 return**：下面通用的 turn/end 分支仍按终态处理协调者或真实失败；
    // 子会话的 aborted/interrupted 由 subagent/end 统一决定重试或暂停。
    if (event.type === 'turn/end' && event.data?.reason?.kind === 'aborted'
      && event.data.reason.reason?.kind === 'user') {
      // 用事件自身的时间（而不是处理时刻）：这样下界比对的是两条事件真实的先后。
      // 只记录属于当前 active board 的会话：其它插件的子会话、已结束的轮次不该长期
      // 占用 runtime 的 userCancels 内存（P2-7a）。
      const agent = ctx.agents.get(session.id)
      const owner = agent?.session === session ? rt.locate(agent) : undefined
      if (owner?.board.phase === 'active') rt.noteUserCancel(session.id, event.time)
    }
    if (event.type === MODE_EVENT && event.data?.enabled === false) {
      const agent = ctx.agents.get(session.id)
      if (agent?.session === session) auto.cancel(agent)
      return
    }
    if (event.type === 'model/selection') {
      rt.later(() => {
        const agent = ctx.agents.get(session.id)
        const f = agent?.session === session ? rt.locate(agent) : undefined
        if (f?.board.phase !== 'active' || f.member.state === 'killed' || f.member.pendingRoute) return
        const route = agent.model.current()
        if (route && (route.provider !== f.member.route?.provider || route.model !== f.member.route?.model
          || route.reasoningEffort !== f.member.route?.reasoningEffort)) {
          rt.change(f.root, f.board.id, { update: [{ id: agent.id, route: { provider: route.provider, model: route.model,
            ...(route.reasoningEffort && { reasoningEffort: route.reasoningEffort }) }, routeOrigin: 'explicit' }] })
        }
      })
      return
    }
    if (event.type === WORKTREE && records.pluginRecordOf(event)) {
      rt.later(() => {
        const child = ctx.agents.get(session.id)
        const f = child?.session === session ? rt.locate(child) : undefined
        if (f?.board.phase === 'active' && f.member.isolated) rt.recordCheckout(child, f.root, f.board, f.member)
      })
      return
    }
    if (event.type !== 'turn/end' || !['error', 'aborted', 'blocked', 'max-tokens', 'interrupted'].includes(event.data.reason.kind)) return
    const agent = ctx.agents.get(session.id)
    if (!agent || agent.session !== session) return
    const owner = rt.locate(agent)
    if (owner?.board.phase !== 'active') return
    const reason = event.data.reason
    // A Host-interrupted child turn (aborted / interrupted) is settled again through
    // subagent/end, where runtime.onEnd decides between retry and park. Parking it here would
    // announce a pause that is immediately overturned and reset the interruption budget.
    // Only the coordinator (which has no subagent/end edge) or a real terminal failure parks here.
    if (owner.member.role !== 'coordinator' && HOST_INTERRUPTED.has(reason.kind)) return
    const detail = reason.kind === 'error' && reason.error?.message
      ? [reason.error.code, reason.error.message].filter(Boolean).join(' ').slice(0, 400) : reason.kind
    // This branch usually runs first (the Session commits turn/end before the run settles), and
    // pause() is idempotent, so the reason has to be right HERE — otherwise a user stop is
    // announced as a plain abort and the later user-cancelled pause is swallowed.
    rt.later(() => rt.pause(owner.root, owner.board.id, owner.member,
      reason.kind === 'aborted' && rt.cancelledByUser(owner.root, owner.member.id, event.time) ? 'user-cancelled' : detail))
  }, global)
  for (const agent of ctx.agents.list()) rt.restore(agent)
  // Cordis 会把 apply 的返回值当 effect 校验：返回 { runtime } 会让整个插件加载失败
  //（"Invalid effect"，2026-12-24 重启后实测）。观察面挂在 ctx 上，apply 不返回值。
  ctx.__agySwarmRuntime = rt
}
