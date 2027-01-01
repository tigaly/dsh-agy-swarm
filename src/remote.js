import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { byName, message, nonblank, note, revise } from './board.js'
import { LIMITS, copyConfig, normalizeConfig } from './config.js'
import { configurationOptions } from './options.js'
import { probeCodex } from './cli-codex.js'
import { probeGrok } from './cli-grok.js'
import { probeOpencode } from './cli-opencode.js'
import { waitWithSignal } from './abort.js'

const isPlainObject = value => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === null || proto === Object.prototype
}
const snapshot = board => ({ board: structuredClone(board) })

// 只探测本机二进制，不查登录。
// 新数组每次返回，调用方修改 options.executors 不会污染后续请求。
function cliExecutors() {
  const codex = probeCodex()
  const grok = probeGrok()
  const opencode = probeOpencode()
  return [
    { id: 'codex', label: 'Codex CLI', available: codex.available, mock: false, reason: codex.reason || undefined },
    { id: 'agy', label: 'agy CLI（Mock）', available: true, mock: true },
    { id: 'grok', label: 'Grok CLI', windows: process.platform === 'win32', available: grok.available, mock: false, reason: grok.reason || undefined },
    { id: 'opencode', label: 'OpenCode CLI', available: opencode.available, mock: false, reason: opencode.reason || undefined },
  ]
}

function argsOf(value, allowed) {
  if (!isPlainObject(value)) throw new TypeError('@tigaly/dsh-whale-pod: endpoint args must be a plain object')
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new Error(`Unexpected endpoint argument: ${key}`)
  }
  return value
}

/**
 * 面板上的写操作必须钉住它当时显示的那一轮：请求只带 sessionId 时，宿主会命中「当前活动轮次」，
 * 于是旧页面点「停止本轮」就会把刚开始的新一轮停掉（v0.7.8 评审 P1）。带上 boardId 后，
 * 轮次已经换过就直接拒绝，让用户刷新面板。
 */
function assertRound(board, value) {
  const boardId = text(value, 'boardId', 64)
  if (boardId !== board.id) throw new Error('This panel is out of date: that round already ended. Reopen the Whale Pod panel.')
}

function targetedMember(board, args) {
  const member = byName(board, text(args.name, 'name', 32))
  if (text(args.memberId, 'memberId', 256) !== member.id) throw new Error('This member changed. Select the current recipient again.')
  return member
}

function mergeConfig(cached, stored, requested, baseline) {
  const latest = { ...stored }
  // Legacy rows without persisted rule ids should retain the id shown in this service.
  if (Array.isArray(stored.rules)) {
    latest.rules = stored.rules.map(rule => {
      if (!isPlainObject(rule) || rule.id) return rule
      const known = cached.rules.find(item => item.name === rule.name)
      return known ? { ...rule, id: known.id } : rule
    })
  }
  if (baseline === undefined) return normalizeConfig({ ...latest, ...requested })
  const base = normalizeConfig(baseline)
  const proposed = normalizeConfig({ ...base, ...requested })
  const merged = normalizeConfig(latest)
  // Optional keys (narratorRoute / verifierRoute / auditorRoute) disappear from the
  // normalized config when cleared, so a key present in baseline but absent from the
  // proposal is a deletion, not a no-op. Include both sides of the diff.
  for (const key of new Set([...Object.keys(proposed), ...Object.keys(base)])) {
    if (isDeepStrictEqual(proposed[key], base[key])) continue
    if (!isDeepStrictEqual(merged[key], base[key]) && !isDeepStrictEqual(merged[key], proposed[key])) {
      throw new Error('The saved setting "' + key + '" changed in another editor. Reload the settings and retry.')
    }
    if (proposed[key] === undefined) delete merged[key]
    else merged[key] = proposed[key]
  }
  return normalizeConfig(merged)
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
    this.messageRequests = new WeakMap()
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
    argsOf(args, ['config', 'baseline'])
    if (!Object.hasOwn(args, 'config')) throw new Error('config is required.')
    if (!isPlainObject(args.config)) throw new Error('config must be an object.')
    if (args.baseline !== undefined && !isPlainObject(args.baseline)) throw new Error('baseline must be an object.')
    const entry = this.ctx.fiber?.entry
    const editor = this.ctx.get?.('configEditor')
    if (entry === undefined || entry === null || typeof editor?.edit !== 'function') {
      throw new Error('Configuration cannot be saved in this profile.')
    }
    // 0.7.10 及更早的设置页不知道 blockedModels / maxWorkersPerRound：它只发自己认识的字段。
    // 直接 normalizeConfig(request) 会把缺失字段归一成默认值（空黑名单、8 人），再覆盖到
    // 当前配置上，等于用一次无关的保存清掉新策略（v0.7.11 评审 P1）。所以：以请求为准，
    // 请求没提供的字段沿用最新的实时配置；请求显式给出的空数组仍然表示“清空”。
    let next
    await editor.edit(entry, current => {
      const stored = isPlainObject(current) ? current : {}
      next = mergeConfig(this.getConfig(), stored, args.config, args.baseline)
      const persisted = { ...stored, ...next }
      // 设置页清空角色路由后 normalizeConfig 会省略该键；不能把 stored 里的旧路由再合并回来。
      for (const field of ['narratorRoute', 'verifierRoute', 'auditorRoute']) {
        if (!Object.hasOwn(next, field)) delete persisted[field]
      }
      return persisted
    })
    if (!next) throw new Error('Configuration was not saved.')
    this.setConfig(next)
    return { config: copyConfig(next) }
  }

  async options(args) {
    argsOf(args, [])
    const options = { ...configurationOptions(this.getConfig()), executors: cliExecutors() }
    if (typeof this.ctx.llm?.listProviders !== 'function') return { ...options, providers: [], providerError: 'The Host LLM catalog is unavailable.' }
    try {
      const providers = await waitWithSignal(this.rt.lifetime.signal, () => this.ctx.llm.listProviders())
      if (!Array.isArray(providers)) throw new Error('The Host returned an invalid Provider catalog.')
      return { ...options, providers: structuredClone(providers), providerError: '' }
    } catch (error) {
      this.rt.lifetime.signal.throwIfAborted()
      return { ...options, providers: [], providerError: error?.message || String(error) }
    }
  }

  async models(args) {
    argsOf(args, ['provider', 'executor'])
    if ('executor' in args) {
      if ('provider' in args) throw new Error('Choose either provider or executor.')
      if (args.executor !== 'codex' && args.executor !== 'grok' && args.executor !== 'opencode') {
        throw new Error('Expected a codex, grok or opencode executor.')
      }
      return structuredClone(await this.rt.cliCatalog(args.executor))
    }
    const provider = text(args.provider, 'provider', 128)
    if (typeof this.ctx.llm?.listModels !== 'function') throw new Error('The Host LLM catalog is unavailable.')
    const models = await waitWithSignal(this.rt.lifetime.signal, () => this.ctx.llm.listModels(provider))
    if (!Array.isArray(models)) throw new Error('The Host returned an invalid model catalog.')
    return { provider, models: structuredClone(models) }
  }

  async modelInfo(args) {
    argsOf(args, ['provider', 'model'])
    const provider = text(args.provider, 'provider', 128)
    const model = text(args.model, 'model', 256)
    if (typeof this.ctx.llm?.resolveModelInfo !== 'function') throw new Error('The Host LLM catalog is unavailable.')
    const signal = this.rt.lifetime.signal
    const info = await waitWithSignal(signal, () => this.ctx.llm.resolveModelInfo(provider, model, signal))
    return { provider, model, efforts: Array.isArray(info?.reasoning?.efforts) ? structuredClone(info.reasoning.efforts) : [],
      defaultEffort: typeof info?.reasoning?.defaultEffort === 'string' ? info.reasoning.defaultEffort : '' }
  }

  async start(args) {
    argsOf(args, ['sessionId', 'objective'])
    const root = this.root(args.sessionId)
    const objective = text(args.objective, 'objective', LIMITS.objective)
    const result = await this.rt.startConfigured(root, objective, [], this.getConfig())
    return { board: structuredClone(result.board), mode: result.mode }
  }

  // Retries within a live round share the same operation, without caching private draft text.
  messageOnce(root, board, id, target, body, send) {
    if (id === undefined) return send()
    if (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
      throw new Error('clientRequestId must be a UUID.')
    let cache = this.messageRequests.get(root)
    if (!cache || cache.boardId !== board.id) {
      cache = { boardId: board.id, entries: new Map() }
      this.messageRequests.set(root, cache)
    }
    const digest = createHash('sha256').update(body).digest('hex')
    const prior = cache.entries.get(id)
    if (prior) {
      if (prior.target !== target || prior.digest !== digest) throw new Error('This message request was already used for another draft.')
      return prior.promise
    }
    if (cache.entries.size >= 128) {
      const oldest = [...cache.entries].find(([, entry]) => entry.done)
      if (!oldest) throw new Error('Too many messages are already being sent. Retry after one finishes.')
      cache.entries.delete(oldest[0])
    }
    const entry = { digest, target, done: false }
    entry.promise = send().then(result => { entry.done = true; return result }, error => {
      cache.entries.delete(id)
      throw error
    })
    cache.entries.set(id, entry)
    return entry.promise
  }

  async publishMessage(root, board, delta) {
    const post = board.posts.length + 1
    // A public receipt acknowledges the board append. The persisted outbox handles delivery.
    this.rt.change(root, board.id, delta)
    this.rt.later(() => this.rt.deliver(root, board.id))
    return { ok: true, boardId: board.id, post, addressed: delta.posts[0].to }
  }

  async post(args) {
    argsOf(args, ['sessionId', 'text', 'boardId', 'clientRequestId'])
    const { root, board } = this.active(args.sessionId)
    assertRound(board, args.boardId)
    const body = text(args.text, 'text', LIMITS.message)
    return this.messageOnce(root, board, args.clientRequestId, null, body,
      () => this.publishMessage(root, board, message(board, 'user', body)))
  }

  async tell(args) {
    argsOf(args, ['sessionId', 'name', 'text', 'boardId', 'memberId', 'clientRequestId', 'visibility'])
    const { root, board } = this.active(args.sessionId)
    assertRound(board, args.boardId)
    const body = text(args.text, 'text', LIMITS.message)
    const member = targetedMember(board, args)
    const visibility = args.visibility === undefined ? 'private' : args.visibility
    if (visibility !== (member.role === 'coordinator' ? 'board' : 'private')) {
      throw new Error('Message visibility changed. Select a private recipient or explicitly address the coordinator on the public board.')
    }
    return this.messageOnce(root, board, args.clientRequestId, member.id, body, async () => {
      if (member.role === 'coordinator')
        return this.publishMessage(root, board, { posts: [note('user', [member.name], 'post', body)] })
      if (!['worker', 'verifier', 'auditor'].includes(member.role) || !member.started || member.state === 'killed') {
        throw new Error('Select a started member that has not been removed.')
      }
      const receipt = await this.rt.promptMember(root, member, body, this.rt.lifetime.signal)
      return { ok: true, private: true, boardId: board.id, memberId: member.id,
        ...(receipt?.messageId ? { messageId: receipt.messageId } : {}) }
    })
  }

  async revise(args) {
    argsOf(args, ['sessionId', 'name', 'brief', 'boardId', 'memberId', 'expectedBriefNo'])
    const { root, board } = this.active(args.sessionId)
    assertRound(board, args.boardId)
    const member = targetedMember(board, args)
    const brief = text(args.brief, 'brief', LIMITS.brief)
    const delivery = this.rt.publish(root, board.id, revise(board, 'user', member, brief, args.expectedBriefNo))
    const committed = snapshot(this.rt.board(root))
    await delivery
    return committed
  }

  async removeMember(args) {
    argsOf(args, ['sessionId', 'name', 'boardId', 'memberId'])
    const { root, board } = this.active(args.sessionId)
    assertRound(board, args.boardId)
    const member = targetedMember(board, args)
    const delivery = this.rt.remove(root, board, member.name)
    const committed = snapshot(this.rt.board(root))
    await delivery
    return committed
  }

  async recoverMember(args) {
    argsOf(args, ['sessionId', 'boardId', 'memberId', 'name', 'expected'])
    const { root, board } = this.active(args.sessionId)
    assertRound(board, args.boardId)
    return this.rt.recoverMember(root, board, targetedMember(board, args), args.expected)
  }

  async stop(args) {
    argsOf(args, ['sessionId', 'boardId'])
    const { root, board } = this.active(args.sessionId)
    assertRound(board, args.boardId)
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

export { ENDPOINTS as REMOTE_ENDPOINTS } from './rpc-contract.js'
