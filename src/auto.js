/**
 * Automatic swarm start for Sessions that enabled "swarm on every message".
 *
 * The trigger is DSH's `user/message` record: it is appended when the turn
 * claims queued input, so the text is exactly what the user submitted. Starting
 * reuses `SwarmRuntime.startConfigured`, which keeps `/swarm <task>`, rule
 * matching, route validation and the coordinator guidance on one path.
 */

import { LIMITS } from './config.js'

/**
 * A round is "live" while a child Session is actually running or the board saw
 * activity within this window. The coordinator's own state cannot be used: it
 * flips to `working` for every turn of the host conversation.
 */
export const LIVE_WINDOW_MS = 120_000

/**
 * Decide whether an existing board still owns the conversation.
 *
 * 0.7.2 及之前只判断 `phase === 'active'`：一轮没有收尾（协调者忘了 swarm_finish、
 * 会话被压缩、用户直接关掉）就会把后面每一条消息都挡掉——「鲸群模式开着却再也没建队」。
 * 现在只有真正还在跑的一轮才拦：有非协调者成员处于 working，或最近 LIVE_WINDOW_MS 内
 * 还有动态。停摆的一轮直接让位给新一轮。
 */
export function boardIsLive(board, now = Date.now(), quietMs = 0, pending = false) {
  if (!board || board.phase !== 'active') return false
  // 还有投递/激活在途（例如正在等并发名额）→ 这一轮没停摆。
  if (pending) return true
  const members = Array.isArray(board.members) ? board.members : []
  if (members.some(member => member.role !== 'coordinator' && member.state === 'working')) return true
  const posts = Array.isArray(board.posts) ? board.posts : []
  const at = Date.parse(posts.at(-1)?.at ?? '')
  const window = Math.max(LIVE_WINDOW_MS, Number(quietMs) || 0)
  return Number.isFinite(at) && now - at < window
}

/** The manual command prefix; an auto start must never consume its own guidance. */
const MANUAL_PREFIX = '/swarm'

/**
 * Model-visible text of one recorded user message.
 * @param data - `user/message` event payload.
 * @returns the trimmed text, or '' when the message is not a direct human prompt.
 */
export function objectiveOf(data) {
  if (data?.source?.kind !== 'user') return ''
  const content = Array.isArray(data.content) ? data.content : []
  const parts = []
  for (const block of content) {
    if (block?.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n').trim()
}

/**
 * Decide whether a recorded message should open a swarm, and open it once.
 *
 * A Session whose selection is on and has no active board starts a board from
 * the message text. Concurrent messages for the same coordinator share one
 * in-flight start; the board itself is the durable "already started" guard, so
 * a restart or a second message never opens a duplicate.
 */
export class SwarmAutoStart {
  constructor({ rt, mode, config }) {
    this.rt = rt
    this.mode = mode
    this.config = config
    this.starts = new Map()
  }

  /**
   * Observe one committed `user/message` event.
   * @param agent - live Agent owning the Session that grew.
   * @param data - the event payload.
   * @returns fulfillment after the attempted start; never rejects.
   */
  maybeStart(agent, data) {
    if (!agent || this.rt.closed) return
    if (this.rt.ctx.agents.get(agent.id) !== agent) return
    if (agent.session?.header?.origin === 'subagent') return
    if (!this.mode.enabled(agent.session)) return
    // 停摆的上一轮不再拦截：否则模式开着也永远不会建队。
    if (boardIsLive(this.rt.board(agent), Date.now(), this.rt.quietMs, this.rt.busy(agent))) return
    const objective = objectiveOf(data)
    if (!objective || objective.startsWith(MANUAL_PREFIX)) return
    if (objective.length > LIMITS.objective) {
      this.rt.ctx.logger.warn('agy-swarm auto start: the message exceeds the ' + LIMITS.objective + '-character objective limit')
      return
    }
    try {
      if (this.rt.ctx.subagents.rootOf(agent) !== agent) return
    } catch {
      return
    }
    const key = agent.id
    if (this.starts.has(key)) return this.starts.get(key)
    const promise = this.run(agent, objective).finally(() => this.starts.delete(key))
    this.starts.set(key, promise)
    return promise
  }

  async run(agent, objective) {
    try {
      // 'prompt'：自动轮次绝不往会话里插 user 消息（回归过两次的真机缺陷）。
      await this.rt.startConfigured(agent, objective, [], this.config(), new AbortController().signal, 'prompt')
    } catch (error) {
      if (!this.rt.closed) {
        this.rt.ctx.logger.warn('agy-swarm auto start: ' + String(error?.message ?? error).slice(0, 400))
      }
    }
  }
}
