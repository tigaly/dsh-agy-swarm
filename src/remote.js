import { randomUUID } from 'node:crypto'
import { byName, message, nonblank, note, revise } from './board.js'
import { LIMITS, copyConfig, normalizeConfig } from './config.js'
import { configurationOptions } from './options.js'

const endpoints = Object.freeze(['config', 'saveConfig', 'options', 'models', 'modelInfo', 'start', 'post', 'tell', 'revise', 'removeMember', 'stop', 'setMode'])
const isPlainObject = value => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === null || proto === Object.prototype
}
const snapshot = board => ({ board: structuredClone(board) })

function argsOf(value, allowed) {
  if (!isPlainObject(value)) throw new TypeError('dsh-agy-swarm: endpoint args must be a plain object')
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new Error(`Unexpected endpoint argument: ${key}`)
  }
  return value
}

function text(value, field, max) {
  const result = nonblank(value, field)
  if (result.length > max) throw new Error(`${field} exceeds ${max} characters.`)
  return result
}

/** Cordis-independent endpoint implementation; the thin Service wrapper lives in service.js. */
export class SwarmRemote {
  constructor(ctx, rt, getConfig, setConfig, mode) {
    this.ctx = ctx
    this.rt = rt
    this.getConfig = getConfig
    this.setConfig = setConfig
    this.mode = mode
  }

  root(sessionId) {
    const id = text(sessionId, 'sessionId', 256)
    const root = this.ctx.agents.get(id)
    if (!root || root.id !== id || root.session?.header?.id !== id) {
      throw new Error('Select the live root coordinator session for this swarm.')
    }
    let owner
    try { owner = this.ctx.subagents.rootOf(root) } catch { owner = undefined }
    if (owner !== root) throw new Error('Only the real root coordinator can operate this swarm.')
    return root
  }

  active(sessionId) {
    const root = this.root(sessionId)
    return this.rt.require(root, ['coordinator'])
  }

  config(args) {
    argsOf(args, [])
    return { config: copyConfig(this.getConfig()) }
  }

  async saveConfig(args) {
    argsOf(args, ['config'])
    if (!Object.hasOwn(args, 'config')) throw new Error('config is required.')
    const next = normalizeConfig(args.config)
    const entry = this.ctx.fiber?.entry
    const editor = this.ctx.get?.('configEditor')
    if (entry === undefined || entry === null || typeof editor?.edit !== 'function') {
      throw new Error('Configuration cannot be saved in this profile.')
    }
    await editor.edit(entry, current => ({ ...current, ...next }))
    this.setConfig(next)
    return { config: copyConfig(next) }
  }

  async options(args) {
    argsOf(args, [])
    const options = configurationOptions()
    if (typeof this.ctx.llm?.listProviders !== 'function') return { ...options, providers: [], providerError: 'The Host LLM catalog is unavailable.' }
    try {
      const providers = await this.ctx.llm.listProviders()
      if (!Array.isArray(providers)) throw new Error('The Host returned an invalid Provider catalog.')
      return { ...options, providers: structuredClone(providers), providerError: '' }
    } catch (error) {
      return { ...options, providers: [], providerError: error?.message || String(error) }
    }
  }

  async models(args) {
    argsOf(args, ['provider'])
    const provider = text(args.provider, 'provider', 128)
    if (typeof this.ctx.llm?.listModels !== 'function') throw new Error('The Host LLM catalog is unavailable.')
    const models = await this.ctx.llm.listModels(provider)
    if (!Array.isArray(models)) throw new Error('The Host returned an invalid model catalog.')
    return { provider, models: structuredClone(models) }
  }

  async modelInfo(args) {
    argsOf(args, ['provider', 'model'])
    const provider = text(args.provider, 'provider', 128)
    const model = text(args.model, 'model', 256)
    if (typeof this.ctx.llm?.resolveModelInfo !== 'function') throw new Error('The Host LLM catalog is unavailable.')
    const info = await this.ctx.llm.resolveModelInfo(provider, model, args.signal)
    return { provider, model, efforts: Array.isArray(info?.reasoning?.efforts) ? structuredClone(info.reasoning.efforts) : [],
      defaultEffort: typeof info?.reasoning?.defaultEffort === 'string' ? info.reasoning.defaultEffort : '' }
  }

  async start(args) {
    argsOf(args, ['sessionId', 'objective'])
    const root = this.root(args.sessionId)
    const objective = text(args.objective, 'objective', LIMITS.objective)
    const result = await this.rt.startConfigured(root, objective, [], this.getConfig(), new AbortController().signal)
    return { board: structuredClone(result.board), mode: result.mode }
  }

  async post(args) {
    argsOf(args, ['sessionId', 'text'])
    const { root, board } = this.active(args.sessionId)
    const body = text(args.text, 'text', LIMITS.message)
    await this.rt.publish(root, board.id, message(board, 'user', body))
    return snapshot(this.rt.board(root))
  }

  async tell(args) {
    argsOf(args, ['sessionId', 'name', 'text'])
    const { root, board } = this.active(args.sessionId)
    const name = text(args.name, 'name', 32)
    const body = text(args.text, 'text', LIMITS.message)
    const member = byName(board, name)
    if (member.role === 'coordinator') {
      // 协调者没有「私有通道」——它读的就是这块板。给它的定向留言落成板上的定向帖，
      // 由正常投递链异步交给它，其他人也能在时间线上看到（人是发起者：user）。
      await this.rt.publish(root, board.id, { posts: [note('user', [member.name], 'post', body)] })
      return snapshot(this.rt.board(root))
    }
    if (!['worker', 'verifier'].includes(member.role) || !member.started || member.state === 'killed') {
      throw new Error('Select a started member that has not been removed.')
    }
    await this.ctx.subagents.prompt({ requestId: randomUUID(), childSessionId: member.id, delivery: 'steer',
      content: [{ type: 'text', text: body }] })
    return { ok: true }
  }

  async revise(args) {
    argsOf(args, ['sessionId', 'name', 'brief'])
    const { root, board } = this.active(args.sessionId)
    const name = text(args.name, 'name', 32)
    const brief = text(args.brief, 'brief', LIMITS.brief)
    await this.rt.publish(root, board.id, revise(board, 'user', byName(board, name), brief))
    return snapshot(this.rt.board(root))
  }

  async removeMember(args) {
    argsOf(args, ['sessionId', 'name'])
    const { root, board } = this.active(args.sessionId)
    const name = text(args.name, 'name', 32)
    await this.rt.remove(root, board, name)
    return snapshot(this.rt.board(root))
  }

  async stop(args) {
    argsOf(args, ['sessionId'])
    const { root, board } = this.active(args.sessionId)
    this.rt.close(root, board, { phase: 'stopped', posts: [note('user', [], 'finish', '用户停止了本轮 Whale Pod。')] })
    if (root.status === 'running') root.cancel({ kind: 'user' })
    return snapshot(this.rt.board(root))
  }

  /**
   * Save the Session's "swarm on every user message" selection.
   * Stopping the automation never touches an open board, and a rejected save
   * keeps the previous selection because nothing was appended.
   */
  async setMode(args) {
    argsOf(args, ['sessionId', 'enabled'])
    const root = this.root(args.sessionId)
    if (!this.mode) throw new Error('Whale Pod automation is unavailable in this profile.')
    if (typeof args.enabled !== 'boolean') throw new TypeError('enabled must be a boolean.')
    this.mode.save(root.session, args.enabled)
    await this.ctx.sessions.flush(root.session)
    return { enabled: this.mode.enabled(root.session) }
  }
}

export const REMOTE_ENDPOINTS = endpoints
