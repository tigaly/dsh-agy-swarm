/**
 * Automatic swarm start for Sessions that enabled "swarm on every message".
 *
 * The trigger is DSH's `user/message` record: it is appended when the turn
 * claims queued input, so the text is exactly what the user submitted. Starting
 * reuses `SwarmRuntime.startConfigured`, which keeps `/swarm <task>`, rule
 * matching, route validation and the coordinator guidance on one path.
 */

import { LIMITS } from './config.js'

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
    if (this.rt.board(agent)?.phase === 'active') return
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
      await this.rt.startConfigured(agent, objective, [], this.config(), new AbortController().signal)
    } catch (error) {
      if (!this.rt.closed) {
        this.rt.ctx.logger.warn('agy-swarm auto start: ' + String(error?.message ?? error).slice(0, 400))
      }
    }
  }
}
