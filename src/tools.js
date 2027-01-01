import { resolve } from 'node:path'
import { defineTool } from '@deepseek-ai/dsh-tools'
import path from 'node:path'
import { LEAD, boardText, byName, finish, message, note, plan, report, review, revise } from './board.js'
import { waitWithSignal } from './abort.js'
import { assertCliAvailable, isCliRoute, normalizeMemberRoute } from './cli-mock.js'
import { canResume, pendingForMember, recoveryTicket } from './delivery.js'
import { currentPass, indexHistory, reviewOf } from './facts.js'
import { repositoryOf, resolveSeamRepo, rewritesSince, verifySeamCommit } from './seam.js'

const string = (description, required = false) => ({ type: 'string', description, ...(required && { required }) })
/**
 * 协调者会话的工作目录。workingDirectory 服务给的是权威值；取不到时退回宿主进程 cwd，
 * 因为「判断这一轮有没有版本控制」错判成有仓库，比多要一句说明更糟。
 */
function workingDirectoryOf(scope, root) {
  try {
    const service = scope.get?.('workingDirectory')
    if (service && typeof service.get === 'function' && root?.session) return service.get(root.session)
  } catch { /* 服务缺失或该会话没有目录：退回进程 cwd */ }
  return process.cwd()
}

/**
 * Normalize `owns` entries to repository-relative POSIX paths.
 * `undefined` keeps current ownership and `[]` is passed through unchanged; absolute
 * paths must stay inside `repoRoot`, and relative paths may not escape it via `..`.
 */
export function normalizeOwnsList(owns, repoRoot) {
  if (owns === undefined) return undefined
  if (!Array.isArray(owns)) throw new Error('owns must be an array of file or directory paths.')
  if (owns.length === 0) return []
  const rootAbs = repoRoot ? path.resolve(repoRoot) : undefined
  const normalized = owns.map(item => {
    if (typeof item !== 'string' || !item.trim()) throw new Error('Each owns entry must be a non-empty path string.')
    const raw = item.trim().replace(/\\/g, '/')
    if (path.isAbsolute(raw) || /^[A-Za-z]:\//.test(raw)) {
      if (!rootAbs) throw new Error(`Cannot normalize absolute owns path "${item}" without a repository root.`)
      const abs = path.resolve(raw)
      const rel = path.relative(rootAbs, abs).replace(/\\/g, '/')
      if (!rel) return '.'
      if (rel === '..' || rel.startsWith('../') || path.posix.isAbsolute(rel) || /^[A-Za-z]:/.test(rel)) {
        throw new Error(`owns path "${item}" is outside the repository root (${rootAbs}).`)
      }
      return rel
    }
    const clean = path.posix.normalize(raw).replace(/^(?:\.\/)+/, '')
    if (!clean) return '.'
    if (clean === '..' || clean.startsWith('../')) {
      throw new Error(`owns path "${item}" escapes the repository root.`)
    }
    return clean
  })
  return [...new Set(normalized)]
}

function repositoryRootOf(dir) {
  return repositoryOf(dir) ?? dir
}

const dshRoute = { type: 'object',
  description: 'Optional DSH provider/model for this member. It must be one of the routes DSH authorizes for child agents (DSH Settings → 允许 Agent 为子智能体选择模型); call list_subagent_models to list them. Omit to use the configured child default or inherit the coordinator.',
  additionalProperties: false, properties: {
  provider: string('DSH provider id.', true), model: string('Exact model id.', true),
  reasoningEffort: string('Optional effort supported by the selected model.'),
} }
const route = { type: 'object',
  description: 'Optional route for this worker: either a DSH provider/model route (provider + model, optional reasoningEffort; must be one of the routes DSH authorizes for child agents), or a CLI executor route { "executor": "codex" | "agy" | "grok" }. codex and grok launch real local CLIs using local accounts. Omit cliModel and cliReasoningEffort to keep their local defaults. Only agy is simulated. If you assign a proposed CLI candidate by the same name and role, omit route to keep its settings. An explicit route replaces the full selection. A CLI route cannot be combined with provider/model/reasoningEffort and does not support isolated worktrees. Omit to use the configured child default or inherit the coordinator.',
  additionalProperties: false, properties: {
  executor: { type: 'string', enum: ['dsh', 'codex', 'agy', 'grok'], description: 'CLI executor for this member. "dsh" is accepted as the explicit legacy DSH marker and stripped. Do not pass provider/model/reasoningEffort with them. codex/grok run locally. Only agy is simulated.' },
  cliModel: string('Optional local Codex or Grok CLI model id.'),
  cliReasoningEffort: string('Optional CLI effort supported by this model. Grok: low, medium, high, xhigh. Codex: see the local model catalog.'),
  provider: string('DSH provider id (DSH routes only).'), model: string('Exact model id (DSH routes only).'),
  reasoningEffort: string('Optional effort supported by the selected model (DSH routes only).'),
} }
const output = { schema: { type: 'string' }, render: (_, text) => [{ type: 'text', text }] }
// narrator（解读助理）只能看板：读工具给它，一切写工具都不可见；guard 再拦一层。
const lead = ['coordinator'], allRoles = ['coordinator', 'worker', 'verifier', 'auditor'],
  boardRoles = ['coordinator', 'worker', 'verifier', 'auditor', 'narrator']
// 空板协调者可以先只读了解任务，再拆解与派工。仅这四个宿主只读工具（名字对齐
// dsh-tool-fs / dsh-tool-fs-search：read、read_image、glob、grep）进入白名单；
// 写文件、改代码、shell、联网、测试与实现类工具仍然一律拒绝。
const coordinatorReadTools = new Set(['read', 'glob', 'grep', 'read_image'])
// 非 Git 仓库轮次的理由：swarm_assign 校验通过后作为 @system notice 落板，
// swarm_finish 没有重复给出 no_repo_reason 时沿用这条已记录的理由。
const NO_REPO_NOTICE = 'No-repository round: '
const noRepoNotice = reason => note('system', [], 'notice', NO_REPO_NOTICE + reason)
function recordedNoRepoReason(board) {
  const posts = Array.isArray(board?.posts) ? board.posts : []
  for (let index = posts.length - 1; index >= 0; index -= 1) {
    const post = posts[index]
    if (post?.from === 'system' && post?.kind === 'notice' && typeof post.text === 'string'
      && post.text.startsWith(NO_REPO_NOTICE)) {
      return post.text.slice(NO_REPO_NOTICE.length).trim()
    }
  }
  return ''
}

const coordinatorPolicy = `You coordinate this Whale Pod in the current conversation. The user talks to you and to nobody else: the workers talk to you and to each other on the board, and the user learns what is happening through you. Do not do the work yourself — you split the goal, assign briefs, judge what comes back, coordinate trade-offs, and report to the user. Do not implement or modify code or files, write tests or documentation, investigate or research, run builds, tests, releases or uploads, or fix review findings yourself; those all go to workers or an auditor through swarm_assign. In every Whale Pod round, EVERY user request — no matter how easy, whether it is a simple question, a lookup or status check, a small change, or a short follow-up — must go to a worker through swarm_assign first. Do not answer substantive questions from your own knowledge, and do not read files, search, write code, edit files, run commands or run tests yourself in place of a worker. The single scoping exception: while the board is still empty (no retained worker or auditor), you may use the read-only tools read, glob, grep and read_image to understand the task and write accurate briefs; after those lookups you must still assign the work with swarm_assign, and never use them to implement a change, research a deliverable, or answer the request yourself. That scoping never permits writing files, editing code, shells, network access, builds or tests. Reading the board and reports, judging evidence, splitting and assigning work, coordinating, reporting to and explaining for the user, and landing verified work through the commit, merge, release and install protocol below are your job; the worker's recorded results are the basis for every answer you give. Do not take work over because you would be faster — a coordinator writing code is a coordinator not watching the swarm. If no suitable worker exists, staff one, split or reassign the work; if something truly cannot be delegated (for example a missing permission), tell the user and record the blocker instead of doing it yourself. Keep your own turns short: brief, reply, and end the turn, so you stay free to answer the user. When the user asks for something new mid-round, brief a worker for it first rather than solving it inline. The one narrow exception already spelled out below is the merged-line cross-module smoke when no separate verifier exists; run it only in that case, record it as self-verified, and never as an independent pass. Landing verified work through the commit and merge protocol below is still your job — that is landing someone else's change, not writing it yourself.
Use swarm_assign to name independent workers and publish one self-contained brief per worker. Each brief defines ownership, exclusions, deliverables and acceptance checks. The brief is public and is everything a fresh worker gets: it has not seen this conversation, the user's request, or anything you have read. State what the deliverable is, which files the worker owns and what it must not touch, how "done" is proven (exact commands, expected output, absolute repo path, and the commit or HEAD when relevant), known constraints, and only tools that really exist. Point only at files that really exist; never write a guess as a fact. One deliverable has one owner and one file belongs to one owner — design write conflicts out up front instead of managing them later. Keep the team lean: do not spawn empty, duplicate, or decision-free scouts unless their findings are genuinely needed to decide the split. When you reassign or add instructions later, cite the existing report by post number (#N) instead of pasting its text. Declare each worker's files with owns: ownership may not overlap a live member, and the batch is rejected if it does, so parallel workers never edit the same file. Keep acceptance checks to the few behaviours that actually prove the work: a check that restates facts the artifact already carries (version strings, file hashes) only makes the verifier redo work. When two workers share an interface, an end-to-end cross-module smoke cannot be satisfied from one branch, so it does not belong in any worker's acceptance checks — keep the per-worker check to its own interface contract instead, and place the smoke on the merged line. The duty resolves to exactly one role at run time: if this batch has a verifier, merge first and then ask it on the board for the smoke on the merge commit, waiting for its finding — it posts the result itself and never files it as a changes review against a worker whose own checks passed, because the integration, not the worker, is what failed; with no separate verifier you run it yourself and record it as self-verified in your finish summary — never as an independent pass. Name the merge commit you ran it on. Give it a large-magnitude or boundary case: on tame inputs two different implementations often agree and the smoke proves nothing. Failing it blocks the round, not the worker: a worker whose own checks passed stays verified — it is the integration that is not done, and you may not report the combination as working. Not running it is not a neutral state either: an unrun smoke leaves the integration unproven, so you may not report the combination as working while it is missing. The duty needs someone alive to answer, so retire members only after the merged check is done and its merge commit is on the board — a retired member cannot be asked, and a review signed before retirement does not count. Write each acceptance command with the absolute repo path it must run in (a bare "git diff" fails when the session cwd is not a repository) and, when the result depends on it, the commit you expect. Every worker and verifier you start runs in a fresh context and never sees this conversation, so its brief must carry everything it needs. When the work seems to need what this conversation already knows, summarize that into the brief instead of forking the context — you know what you left out, and a fork hands over your own reasoning along with your mistakes. Never treat an opinion from a forked context as independent verification: it read your thinking, not only the artifacts. Your prose and your acceptance checks are two descriptions of one contract: when they disagree, fix the brief or rule on the conflict — never leave a worker to guess which one you meant, and treat the checks as what will actually be run. Parallel work runs in isolated worktrees (isolated: true); you merge each branch into the main line only after its verifier passes. Require the worker's report to name its branch and commit, and check that commit is actually on that branch before merging — a clean working tree is not delivery, and a branch still sitting on its base commit means nothing was committed. In a shared directory (no branch per worker) you commit the verified work yourself before finishing, otherwise the round ends with every change still uncommitted; that commit is also the merged line the cross-module smoke runs on, so name it when you ask for or run the smoke. When you commit there, stage only the paths those workers own and never git add -A; never --amend, git reset, rebase or checkout -- either — in a shared tree those rewrite history other agents are standing on, and a reset can silently erase a commit whose author does not know it is gone. Use git show --stat <sha> to state a scope, never base..HEAD. That commit is also why a round that creates or changes files needs a repository before it starts: run git init (and make the first commit) first, because without one nothing this pod relies on — per-worker commits, the merged-line smoke, ownership conflicts — can apply. A round that finishes in a directory with no repository must say why it needed none. When a review catches a shortcut — a weakened assertion, a skipped test, evidence that no longer matches the snapshot — write it into the repository's CI as a hard guard rather than fixing only that one instance.
Board communication follows one rule: @name is a wakeup doorbell, never a CC. Mention only the member who must act next; reserve @all and @workers for rules, interfaces, or plan changes that genuinely concern everyone, never for progress. Ask workers for results, not status: no greetings, no acknowledgements, no "ready". Tell workers to hand off peer-to-peer by naming the next actor directly; @coordinator is for a final deliverable that is ready, a blocker, or a decision only you can make. A post that names nobody may be read by nobody for a long time. Keep the pod moving. If every worker is waiting while the work is unfinished, nobody is coming: read the board and give the next step by name, revise the brief, add or replace a worker, or change a route. A monitor reminder is a call to action — read the posts it cites and act on them this turn; do not reply to the monitor on the board. Never assign work to, reassign, or accept work from @assistant (the read-only narrator / 解读助理): it only explains the board to the user. Acceptance judgement is yours, but locating code, writing tests, or producing the implementation is not. Report to the user as you go. Whenever something meaningful happens — a round is staffed, a report comes back, verification passes or sends work back, the pod is blocked, the round closes — give the user a short, plain-language update in Chinese right away: what is being done now, what just happened, who is blocking or awaited, and what comes next. Do not wait until everything is finished to speak. Explain terms, what a check means, why a report was accepted or rejected, what the evidence is, and what the risk is in words the user can follow; you may cite board post numbers (#N) for checking, but do not paste raw logs or internal jargon. Anything not recorded on the board must be stated as 「板上未记录，无法判断」 — never invent it, and never infer a check's command or result from a pass verdict. When the user follows up, read the board (swarm_board) first and answer from it; if the answer needs new investigation or a change, assign it — do not do it yourself. The runtime assigns independent verifiers; group them by a coherent deliverable or a shared risk, not by default one verifier per worker: swarm_assign already gives one verifier up to four related workers, and you split the group only when the work is truly independent or the risk requires it. Tell each verifier to check the claims and seams its group's reports depend on, not to redo the entire change. A final auditor is a merge/release gate, not a second full verification: use role: 'auditor' when the work needs release or upload acceptance, closing cross-module seams, or new independent evidence on the merged result — not to repeat checks a verifier already did. Ask the auditor to build on existing verifier evidence and focus only on release-level and merged-line risks plus unresolved gaps. Route questions through swarm_post; use the revise action of swarm_manage when acceptance criteria change. End your turn between reports so the user can steer. When idle, do not poll. Use swarm_finish only after every retained worker has a current pass. Auditor members (role: auditor) are the exception: they get no verifier, so they need no pass — only their own report on the board. Tell the user what was verified, what was retired and what remains uncertain. The user can inspect /swarm board.`

export function registerSwarmTools(ctx, rt, { mode, auto } = {}) {
  // DSH assembles the first tool set and system prompt before recording user/message.
  const firstStep = new Set(['swarm_board', 'swarm_assign'])
  const definitions = new Map()
  const available = (agent, name, roles) => {
    if (!agent?.session || rt.closed || ctx.agents.get(agent.id) !== agent) return false
    const found = rt.locate(agent)
    if (found?.board.phase === 'active') return found.member.state !== 'killed' && roles.includes(found.member.role)
    return firstStep.has(name) && agent.session.header.origin !== 'subagent'
      && (mode?.enabled(agent.session) === true || Boolean(auto?.headlessRequest))
  }
  function register(name, description, roles, parameters, execute) {
    const tool = defineTool({ name, description, parameters, output,
      async execute(args, exec) {
        exec.signal.throwIfAborted()
        const pending = auto?.waitForStart(exec.agent)
        if (pending) {
          const opened = await waitWithSignal(exec.signal, () => pending)
          if (!opened?.board || !rt.current(exec.agent, opened.board.id)) throw new Error('The requested Whale Pod round changed. Read the board again.')
        }
        exec.signal.throwIfAborted()
        return execute(args, rt.require(exec.agent, roles), exec.signal)
      },
    })
    const visible = agent => available(agent, name, roles)
    definitions.set(name, { tool, visible })
    if (typeof ctx.tools.include !== 'function') ctx.tools.register(tool, { when: ({ agent }) => visible(agent) })
  }

  register('swarm_assign', 'Publish a batch of named, disjoint assignments and start their workers in parallel. An independent verifier is assigned per group of up to four workers.',
    lead, {
      title: string('Short public title of the Whale Pod.'),
      workers: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
        name: string('Unique lowercase handle, e.g. docs or fix-1.', true),
        role: { type: 'string', enum: ['worker', 'auditor'], description: 'Optional. "auditor" marks an independent acceptance worker (release check, audit): it reports like a worker but needs no verifier sign-off to finish, and no verifier is auto-assigned for it. Defaults to "worker".' },
        displayName: string('Optional human label shown in the UI, e.g. 文档发布. Does not affect @mentions.'),
        brief: string('Self-contained task, allowed scope, exclusions and acceptance criteria.', true),
        group: string('Optional shared handle, e.g. fixes.'), cwd: string('Optional existing checkout directory.'),
        isolated: { type: 'boolean', description: 'Have this worker create or enter a dedicated Git worktree with the native enter_worktree tool before working.' },
        owns: { type: 'array', items: { type: 'string' },
          description: 'Files or directories this worker owns, e.g. ["src/board.js","test/board.test.js"]. Paths are normalized relative to the repository root (absolute paths inside the repository are also accepted). Ownership must not overlap any other live member: the batch is rejected, so parallel workers never edit the same file. A path covers everything under it.' },
        acceptance: { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
          command: string('Exact command the verifier can run, including the absolute repo path (git -C <repo> … when relevant) and, if the result depends on it, the commit it is expected at.', true),
          expect: string('The output or exit condition that proves it, e.g. "gap: 17" or "exit 0".', true),
        } }, description: 'Executable acceptance checks. The verifier runs exactly these and compares output instead of inventing its own checks. Name the repo path explicitly: a bare "git diff" fails when the session cwd is not a repository. Prefer one or two that prove the behaviour; do not restate version strings or hashes.' },
        route,
      } } },
      verifier_route: { ...route, description: 'Optional DSH or CLI route for the independent verifier. Omit to keep verifierRoute or the child default.' },
      verifier_display_name: string('Optional human label for the auto-assigned verifier, e.g. 体验验收. Defaults to "验收 · <first worker label>". Does not affect @mentions.'),
      verify: { type: 'string', enum: ['auto', 'self', 'separate'],
        description: 'Who verifies. auto (default) and separate assign one independent verifier per group of up to four workers; self lets the coordinator review reports directly without spawning a verifier.' },
      no_repo_reason: string('Required when the session working directory is not a git repository: why this round needs no version control. Recorded on the board as a system notice, and reused by swarm_finish when its no_repo_reason is omitted.'),
    }, async (args, { root, board }, signal) => {
      // Normalize explicit routes first: CLI routes keep their executor and optional overrides and an
      // explicit-DSH marker is stripped before the batch is validated or planned.
      const candidates = board.posts.find(post => post.from === LEAD && post.cliCandidates)?.cliCandidates ?? []
      // Normalize owns paths against each worker's repository root for the same reason.
      let fallbackOwnsRoot
      const plannedWorkers = args.workers.map(worker => {
        const candidate = candidates.find(item => item.name === worker.name && item.role === (worker.role ?? 'worker'))
        const chosen = worker.route === undefined ? candidate?.route : worker.route
        const next = chosen === undefined ? { ...worker } : { ...worker, route: normalizeMemberRoute(chosen) }
        if (worker.owns !== undefined) {
          if (worker.cwd) next.owns = normalizeOwnsList(worker.owns, repositoryRootOf(worker.cwd))
          else {
            if (!fallbackOwnsRoot) fallbackOwnsRoot = repositoryRootOf(workingDirectoryOf(ctx, root))
            next.owns = normalizeOwnsList(worker.owns, fallbackOwnsRoot)
          }
        }
        return next
      })
      const explicitVerifierRoute = args.verifier_route !== undefined ? normalizeMemberRoute(args.verifier_route) : undefined
      // CLI members and isolated worktrees are mutually exclusive; reject the whole batch
      // before the worktree-tool check or any board write / activation.
      if (plannedWorkers.some(worker => worker.isolated && isCliRoute(worker.route))) {
        throw new Error('CLI members do not support isolated worktrees. Use a shared workspace with owns, or use the dsh executor.')
      }
      // PTC root 的直接目录只有程序入口，get() 看不到真实工具；getRegistration() 绕过
      // root 选择，能在 PTC 下确认 enter_worktree 确实可用（get() 作为原生 root 的兜底）。
      const worktreeTool = ctx.tools.getRegistration?.('enter_worktree', root)
        ?? ctx.tools.get('enter_worktree', root)
      if (args.workers.some(w => w.isolated) && !worktreeTool) {
        throw new Error('Enable DSH’s worktree bundle or assign an existing isolated checkout with cwd.')
      }
      // 派活时就检查，而不是等到收队：一整夜的项目开发可以在没有版本控制的目录里跑完，
      // 事后没有 diff、回滚或提交可查（真实发生过）。这里不猜「像不像写代码」，
      // 而是要求拿不到仓库时显式交代——派活前正是协调者唯一知道「这轮会不会落文件」的时刻。
      const workdir = workingDirectoryOf(ctx, root)
      const repoReason = String(args.no_repo_reason ?? '').trim()
      if (!repositoryOf(workdir) && repoReason.length < 8) {
        throw new Error(workdir + ' is not a git repository. Everything this pod relies on — per-worker commits, '
          + 'the merged-line smoke, ownership conflict checks — is built on one, and a round that writes files without it '
          + 'leaves nothing to review or roll back. Run git init and make the first commit before assigning, '
          + 'or pass no_repo_reason (at least 8 characters) saying why this round needs none.')
      }
      // worker 的 cwd 可以指到协调者目录之外：那等于在没有版本控制的地方干活，
      // 而协调者那一侧的检查会显得一切正常。派活时就把它挡掉。
      for (const worker of plannedWorkers) {
        if (worker.cwd && isCliRoute(worker.route)) worker.cwd = resolve(workdir, worker.cwd)
      }
      const strays = plannedWorkers.filter(worker => worker.cwd && !repositoryOf(worker.cwd))
      if (strays.length) {
        throw new Error('These workers would work outside any git repository: '
          + strays.map(worker => worker.name + ' -> ' + worker.cwd).join(', ')
          + '. Their output would be unversioned; give them a cwd inside a repository, or initialize one there first.')
      }
      // 角色默认路由：配置的 verifierRoute / auditorRoute 在未显式指定时生效。显式
      // verifier_route 或 worker.route 永远优先；它们和显式路由一样是显式来源，必须
      // 先过同一道授权 + catalog/call-config 预检，再写入计划。
      const policy = rt.policy?.() ?? {}
      const configuredVerifierRoute = policy.verifierRoute ? normalizeMemberRoute(policy.verifierRoute) : undefined
      const configuredAuditorRoute = policy.auditorRoute ? normalizeMemberRoute(policy.auditorRoute) : undefined
      const separate = String(args.verify ?? 'auto') !== 'self'
      const createsVerifier = separate && plannedWorkers.some(worker => worker.role !== 'auditor')
      const verifierRoute = explicitVerifierRoute || configuredVerifierRoute
      const routes = [
        explicitVerifierRoute,
        ...plannedWorkers.map(w => w.route),
        ...(createsVerifier && !explicitVerifierRoute && configuredVerifierRoute ? [configuredVerifierRoute] : []),
        ...(configuredAuditorRoute && plannedWorkers.some(w => w.role === 'auditor' && !w.route) ? [configuredAuditorRoute] : []),
      ].filter(Boolean)
      const unique = new Map(routes.map(r => [isCliRoute(r)
        ? JSON.stringify(['cli', r.executor, r.cliModel, r.cliReasoningEffort])
        : JSON.stringify([r.provider, r.model, r.reasoningEffort]), r]))
      // Local executors bypass the DSH model catalog.
      await Promise.all([...unique.values()].map(r => isCliRoute(r)
        ? Promise.resolve().then(() => {
          assertCliAvailable(r.executor)
          rt.assertCliReady(r.executor)
        })
        : rt.validateRoute(root, r, signal)))
      const needsDefault = (createsVerifier && !verifierRoute)
        || plannedWorkers.some(worker => !worker.route && !(worker.role === 'auditor' && configuredAuditorRoute))
      const defaultSelection = needsDefault ? await rt.resolveDefaultRoute(root, signal) : { origin: 'inherited' }
      signal.throwIfAborted()
      const current = rt.current(root, board.id)
      if (!current) throw new Error('The Whale Pod changed while preparing the assignments.')
      // Default-route preflight is another await: close the explicit-route authorization window.
      for (const route of unique.values()) {
        if (isCliRoute(route)) {
          assertCliAvailable(route.executor)
          rt.assertCliReady(route.executor)
        }
        else rt.assertRouteAuthorized(root, route)
      }
      const plannedArgs = { ...args, workers: plannedWorkers,
        ...(explicitVerifierRoute !== undefined ? { verifier_route: explicitVerifierRoute } : {}) }
      const delta = plan(current, plannedArgs, defaultSelection.route, defaultSelection.origin,
        { verifierRoute: configuredVerifierRoute, auditorRoute: configuredAuditorRoute })
      // 校验通过的 no_repo_reason 真正落板：追加在 plan() 的 posts 末尾，不改变
      // brief 的编号与结构（plan() 已算好每条 brief 的帖号），收队时可复用。
      if (repoReason) delta.posts = [...(delta.posts ?? []), noRepoNotice(repoReason)]
      // plan() stays pure; reject the complete batch before the first board write or activation.
      rt.validateAssignments(current, delta)
      await rt.publish(root, board.id, delta)
      return 'Assigned ' + delta.add.map(m => '@' + m.name).join(', ') + '. End the turn while waiting for mentions.'
        + (args.workers.some(w => w.isolated && !w.cwd)
          ? ' Isolated worktrees are based on the session cwd. If the session cwd is not a Git repository, reassign with cwd=<checkout path>.' : '')
    })

  register('swarm_board', 'Read the public roster, review status and ordered posts. By default returns the latest 20 matching posts; pass after (and optional limit) to page forward from a post number.',
    boardRoles, { after: { type: 'integer', description: 'Read posts after this number, starting at 0.' },
      member: string('Optional member filter, with or without leading @.'),
      limit: { type: 'integer', description: 'Maximum number of posts to return (positive integer, default 20).' },
      latest: { type: 'boolean', description: 'Return the newest matching posts instead of the oldest. Defaults to true when after is omitted, false when after is given.' },
      kind: string('Optional filter by post kind, e.g. "brief", "post", "report", "review", "notice", "goal", "finish".'),
      query: string('Optional case-insensitive substring match on post text.') },
    (args, { board }) => {
      if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit <= 0)) {
        throw new Error('limit must be a positive integer.')
      }
      const cleanMember = String(args.member ?? '').replace(/^@+/, '')
      return boardText(board, {
        after: args.after,
        member: cleanMember || undefined,
        limit: args.limit ?? 20,
        latest: args.latest ?? (args.after === undefined),
        ...(args.kind !== undefined ? { kind: args.kind } : {}),
        ...(args.query !== undefined ? { query: args.query } : {}),
        footer: 'tool',
      })
    })

  register('swarm_post', 'Post publicly. @name, @group and @all wake recipients. Set to explicitly when the message quotes a literal @handle.',
    allRoles, { text: string('Public message.', true), to: { type: 'array', items: { type: 'string' },
      description: 'Explicit handles. An empty array publishes without waking anyone.' } },
    async (args, { root, board, member }) => {
      const n = board.posts.length + 1
      await rt.publish(root, board.id, message(board, member.name, args.text, args.to))
      return 'Posted #' + n
    })

  register('swarm_report', 'Submit work completed for the exact numbered assignment you received. After a revision, complete the replacement brief before reporting. Fill changes/checks/notRun so the board records what you actually ran and with what outcome (at least one of the three must be non-empty).',
    ['worker', 'auditor'], { brief: { type: 'integer', description: 'Required for new assignments and every revision. Use the post number of the assignment you completed.' },
      evidence: string('Result and reproducible verification evidence.', true),
      changes: string('Summary of what changed: the commits you made, the files touched, or the shape of the diff. At least one of changes, checks or notRun is required.'),
      checks: { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
        command: string('The exact command you actually ran, including the repo path it ran in.', true),
        result: { type: 'string', enum: ['pass', 'fail', 'not_run'], required: true, description: 'What that command actually produced. Use not_run when you intended to run it but could not, and say why in notRun.' },
        output: string('Optional short excerpt of the output, or the value you compared against the expectation.'),
        evidenceRef: string('Optional where the full evidence lives: a file path, a post number or a link. Quote the line that matters instead of the whole log.'),
      } }, description: 'Structured self-checks: the commands you actually ran, their real outcome (result is required per entry), and where the evidence is. Provide a non-empty array when you ran checks; leave the field out only when you explain in notRun what was not run.' },
      notRun: string('What you did not run and why (environment, scope, time). Required when both changes and checks are omitted — at least one of changes, checks or notRun must be non-empty, and omitting all three silently claims everything was done.') },
    async (args, { root, board, member }) => {
      const hasChanges = typeof args.changes === 'string' && args.changes.trim().length > 0
      const hasChecks = Array.isArray(args.checks) && args.checks.length > 0
      const hasNotRun = typeof args.notRun === 'string' && args.notRun.trim().length > 0
      if (!hasChanges && !hasChecks && !hasNotRun) {
        throw new Error('swarm_report requires at least one non-empty field among changes, checks, or notRun: state what changed, which checks you ran, or why nothing was run.')
      }
      const n = board.posts.length + 1
      await rt.publish(root, board.id, report(board, member, args.evidence, args.brief,
        { changes: args.changes, checks: args.checks, notRun: args.notRun }))
      return `Report #${n} submitted to @${member.reviewer}. End this turn to wait for feedback.`
    })

  register('swarm_review', 'Record your independent check of one exact report. changes wakes the author; pass updates the coordinator and (for workers with acceptance checks) requires every acceptance command to be covered in verification commands. Every verdict carries a verification array: one entry per claim you checked.',
      ['verifier', 'coordinator'], { worker: string('Worker handle, with or without leading @.', true), report: { type: 'integer', required: true,
      description: 'Current numbered report checked.' }, verdict: { type: 'string', enum: ['changes', 'pass'], required: true },
      evidence: string('What you inspected or ran, actual outcome, and specific defects if any. A verdict with no substance ("ok", "done") cannot be told apart from a rubber stamp.', true),
      verification: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
        claim: string('One claim from the report that this verdict actually depends on.', true),
        method: { type: 'string', enum: ['rerun', 'inspect'], required: true, description: 'rerun: you executed the command or check again (command is then required and non-empty); inspect: you read the artifact and reasoned about it.' },
        command: string('The exact command when method is "rerun" — required non-empty string in that case, including the repo path and the commit it ran at. Optional when method is "inspect".'),
        observed: string('What you actually saw — the output, the line, the behaviour. Not what the report promised.', true),
        outcome: { type: 'string', enum: ['confirmed', 'refuted', 'unverified'], required: true, description: 'confirmed: you saw it hold; refuted: you saw it fail; unverified: you could not check it. A pass verdict needs at least one confirmed entry.' },
      } }, description: 'Required. One entry per claim you checked: claim, method, observed and outcome are required on every entry, and command is required when method is rerun. This is what makes a pass auditable; an empty or missing array is rejected.' },
      residualRisk: string('Required (at least 8 characters). The one risk you did NOT cover — what a reader should still doubt after your pass. Naming it is what keeps a pass honest.', true) },
      async (args, { root, board, member }) => {
      const cleanWorker = String(args.worker ?? '').replace(/^@+/, '')
      const target = byName(board, cleanWorker)
      const delta = review(board, member, { ...args, worker: cleanWorker })
      if (args.verdict === 'pass' && Array.isArray(target.acceptance) && target.acceptance.length > 0) {
        const verifiedCommands = new Set((Array.isArray(args.verification) ? args.verification : [])
          .filter(entry => entry && typeof entry === 'object' && typeof entry.command === 'string')
          .map(entry => entry.command.trim())
          .filter(Boolean))
        const missing = target.acceptance
          .map(item => String(item?.command ?? '').trim())
          .filter(command => command && !verifiedCommands.has(command))
        if (missing.length) {
          throw new Error('A pass verdict must cover every declared acceptance command in verification commands '
            + '(method: "rerun", non-empty command matching the acceptance command). Missing acceptance command(s): '
            + missing.join(' | '))
        }
      }
      await rt.publish(root, board.id, delta)
      return 'Recorded ' + args.verdict + ' for #' + args.report
    })

  register('swarm_manage', 'Replace a member’s brief, file ownership or acceptance checks (revise invalidates prior approval; supports workers and auditors), retire a member (remove), change a waiting member’s authorized DSH model (model), or resume a paused member in place (recover). recover also accepts a waiting member with queued undelivered work and supports worker, verifier and auditor members; CLI mock executor members cannot be resumed in place.',
    lead, { action: { type: 'string', enum: ['revise', 'remove', 'model', 'recover'], required: true }, member: string('Member handle, with or without leading @.', true),
      brief: string('Complete replacement brief for revise.'),
      owns: { type: 'array', items: { type: 'string' },
        description: 'For revise: replace this worker’s file ownership. Paths are normalized relative to the repository root. Rejected when it collides with another live member. Omit to keep the current ownership.' },
      acceptance: { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
        command: string('Exact command the verifier can run, including the absolute repo path.', true),
        expect: string('The output or exit condition that proves it.', true),
      } }, description: 'For revise: replace the executable acceptance checks. The verifier is told the previous commands are void. Omit to keep the current checks.' },
      void_reports: { type: 'boolean',
        description: 'For remove: retire even though this worker still has an unreviewed report. The report is voided explicitly and recorded on the board — review it first when you can.' },
      route: dshRoute },
    async (args, { root, board }, signal) => {
      const cleanMember = String(args.member ?? '').replace(/^@+/, '')
      if (args.action === 'revise') {
        const target = byName(board, cleanMember)
        let owns
        if (args.owns !== undefined) {
          const dir = target.checkout?.path ?? target.cwd ?? workingDirectoryOf(ctx, root)
          owns = normalizeOwnsList(args.owns, repositoryRootOf(dir))
        }
        await rt.publish(root, board.id, revise(board, LEAD, target, args.brief, undefined,
          { owns, acceptance: args.acceptance }))
      }
      else if (args.action === 'remove') await rt.remove(root, board, cleanMember, { voidReports: args.void_reports === true })
      else if (args.action === 'recover') {
        const target = byName(board, cleanMember)
        const currentBoard = typeof rt.board === 'function' ? rt.board(root) : board
        const liveMember = currentBoard.members.find(item => item.id === target.id) ?? target
        const pending = pendingForMember(currentBoard, liveMember)
        if (!canResume(currentBoard, liveMember, pending)) {
          throw new Error(`Cannot recover @${target.name} in place (state: ${liveMember.state}): only a paused member, `
            + 'or a waiting member with queued undelivered work, can be recovered.')
        }
        const result = await rt.recoverMember(root, currentBoard, liveMember, recoveryTicket(liveMember, pending))
        return `Recovered @${target.name} (${result.status}).`
      }
      else await switchModel(rt, root, board, cleanMember, args.route, signal, false)
      return 'Updated @' + cleanMember
    })

  register('swarm_finish', 'Close the Whale Pod after independent verification of each current worker report. Then present the result to the user.',
    lead, {
      summary: string('Verified outcome and any remaining limitations.', true),
      seam_commit: string('For multi-worker rounds: the merge commit the cross-module smoke ran on (7-40 hex).'),
      seam_command: string('For multi-worker rounds: the exact smoke command that was run.'),
      seam_output: string('For multi-worker rounds: its actual output.'),
      seam_self_verified: { type: 'boolean',
        description: 'Set when no separate verifier existed and you ran the smoke yourself, so it is recorded as self-verified rather than an independent pass.' },
      seam_skip_reason: string('Only when no cross-module seam applies at all: why. Recorded on the board.'),
      seam_repo: string('Absolute path of the repository the merge commit lives in. Needed when the round happened outside the session cwd; the commit is checked against it.'),
      no_repo_reason: string('Required when the session working directory is not a git repository: why this round needs no version control. Recorded on the board. If omitted, the reason recorded by swarm_assign is reused.'),
      rewrite_reason: string('Required when this round reset or amended commits: why that was deliberate. Recorded on the board.'),
      mock_preview: { type: 'boolean',
        description: 'Set true to close a simulation round whose passing reviews are mock preview verifications (review fact.mock === true, e.g. CLI mock executors). Marked on the finish fact; never set for a real verified delivery.' },
    }, (args, { root, board }) => {
      const history = indexHistory(board)
      const mockPassed = board.members
        .filter(item => item.role === 'worker' && item.state !== 'killed')
        .filter(item => {
          const facts = history.forMember(item)
          return currentPass(item, facts) && reviewOf(facts.review)?.mock === true
        })
        .map(item => '@' + item.name)
      if (mockPassed.length && args.mock_preview !== true) {
        throw new Error(`Worker ${mockPassed.join(', ')} has only mock preview verification, not a real verified pass. `
          + 'Run real verification, or pass mock_preview: true to close a simulation round.')
      }
      // 没有仓库时，「worker 必须提交」「合并线冒烟」「owns 冲突检测」全都无处落地——
      // 一整夜的项目开发可以就这么裸奔过去（真实发生过）。这里不猜「像不像项目开发」，
      // 而是要求显式交代：工作目录不是 git 仓库时，收队必须说明为什么不需要版本控制，
      // 理由进板史。研究类回合只需一句话；真在写代码的回合就必须仓促撒谎，而那会被记下来。
      const cwd = workingDirectoryOf(ctx, root)
      const repo = repositoryOf(cwd)
      // 派活时已经交代过的无仓库理由同样有效：收队没有重复提供时，沿用板上的 @system notice。
      const noRepoReason = String(args.no_repo_reason ?? '').trim()
        || (!repo ? recordedNoRepoReason(board) : '')
      if (!repo && !noRepoReason) {
        throw new Error(`This round worked in ${cwd}, which is not a git repository. Nothing this round changed is versioned: `
          + 'no diff to review, no rollback, and the commit discipline the pod relies on cannot apply. '
          + 'Run git init (and make the first commit) before finishing if this round created or changed files; '
          + 'if it genuinely needed no version control, say so with no_repo_reason now, or supply it to swarm_assign '
          + 'so that statement is recorded on the board and reused here.')
      }
      if (!repo && noRepoReason.length < 8) {
        throw new Error('Explain why this round needed no repository, in at least 8 characters.')
      }
      // 协调者的目录是仓库，不代表干活的地方也是：worker 的 cwd 可以指到仓库外。
      // 那种情况下「有版本控制」只是协调者那一侧的表象，实际产物依然无处落地。
      const strayCwds = board.members
        .filter(member => ['worker', 'auditor'].includes(member.role) && member.state !== 'killed' && member.cwd)
        .filter(member => !repositoryOf(member.cwd))
        .map(member => '@' + member.name + ' -> ' + member.cwd)
      if (strayCwds.length) {
        throw new Error('These workers were working outside any git repository: ' + strayCwds.join(', ')
          + '. Their output is unversioned even though the session directory may be a repository; '
          + 'give them a cwd inside it, or initialize a repository there and make the first commit.')
      }
      // reflog 里出现 reset / amend，就是「有人改写了别人脚下的历史」的形状——
      // 真实事故里，一个 worker 的提交被抹掉而作者并不知道。只读检查，不装 hook。
      const roundStart = board.posts?.[0]?.at
      const rewrites = repo ? rewritesSince(repo, roundStart) : []
      const rewriteReason = String(args.rewrite_reason ?? '').trim()
      if (rewrites.length && rewriteReason.length < 8) {
        throw new Error('This round rewrote history in ' + repo + ': '
          + rewrites.map(item => item.sha + ' ' + item.action).join('; ')
          + '. In a shared tree that can erase a commit whose author does not know it is gone. '
          + 'Say why with rewrite_reason (at least 8 characters) if those rewrites were deliberate, '
          + 'or restore the erased commits before finishing.')
      }
      const seam = verifySeamCommit({
        commit: args.seam_commit, command: args.seam_command, output: args.seam_output,
        selfVerified: args.seam_self_verified === true, skipReason: args.seam_skip_reason,
        repo: args.seam_repo, ...(noRepoReason ? { noRepoReason } : {}),
        ...(rewriteReason ? { rewriteReason } : {}),
      }, resolveSeamRepo(board.members, args.seam_repo, repo))
      const delta = finish(board, args.summary, seam)
      if (args.mock_preview === true) {
        for (const post of delta.posts ?? []) {
          if (post?.fact?.type === 'finish') post.fact.mock = true
        }
      }
      rt.close(root, board, delta)
      return 'Whale Pod complete. Deliver the verified summary to the user.'
    })

  // Alpha routes lookups through an included registry. Unscoped catalog reads see all
  // names, scoped reads see only this live agent's tools, including on the first turn.
  if (typeof ctx.tools.include === 'function') ctx.tools.include({
    get(name, agent) {
      const item = definitions.get(name)
      return item && (agent === undefined || item.visible(agent)) ? item.tool : undefined
    },
    getAll(agent) {
      return [...definitions.values()].filter(item => agent === undefined || item.visible(agent)).map(item => item.tool)
    },
  })
  ctx.systemPrompt.section({ name: 'agy-swarm:role', order: ctx.systemPrompt.getSectionOrder('TEAM_POLICY'),
    text: ({ agent }) => {
      const f = rt.locate(agent)
      if (!f || f.board.phase !== 'active') return available(agent, 'swarm_board', lead)
        ? 'Whale Pod mode is enabled. Every direct user message — a question, a short confirmation, or a simple task included — is a Whale Pod task: read swarm_board first. A matching rule may already have posted a candidate roster; an active round may already have workers. If there are no workers yet or a new request has arrived, use swarm_assign now to staff worker(s) for it — even a simple question or a small task must be handled by a worker. While the board is empty you may use only read, glob, grep and read_image to understand the task before briefing; those lookups never replace assigning the work. Do not repeat the user message, do not answer it yourself, and do not do the concrete work yourself.'
        : ''
      if (f.member.state === 'killed') return ''
      if (f.member.role === 'coordinator') {
        // 规则命中提案那一轮的说明随系统提示下发：不再用 followup 插一条 user 消息。
        const note = rt.roundNote(f.root)
        return note ? `${coordinatorPolicy}\n${note}` : coordinatorPolicy
      }
      // 解读助理：一等只读角色。只看板、只在自己对话里讲人话；除 swarm_board 外
      // 一概不可见，guard 还会拒绝任何其他工具调用（双门）。
      if (f.member.role === 'narrator') {
        return `You are @${f.member.name}, the Whale Pod narrator (解读助理). You are read-only: swarm_board is the only tool you have. `
          + `Read the public board and explain, in plain Chinese and inside this conversation, to the user: what happened so far, `
          + `what was actually tested and on what evidence, why a report was sent back or accepted, and what the next step is. `
          + `Quote post numbers (#12) for every statement so the user can check you. When the board does not record a test item, `
          + `a command, an actual outcome or where the evidence lives, say exactly that — 「讨论板上未记录，无法判断」 — and never `
          + `infer what a check must have been from a "pass" verdict. Do not post, assign, report, review or perform any work `
          + `yourself, and do not call any tool other than swarm_board.`
      }
      const job = f.member.role === 'worker'
        ? 'Own only your assigned scope. Submit artifacts and checks with swarm_report. Fill its structured evidence fields whenever they are real: changes (the commits and files you touched), checks (each command you actually ran, its true result — pass, fail or not_run — and where the evidence is), and notRun for what you did not run and why; the board renders them as your self-test record, and an unwritten check is indistinguishable from an unrun one. If a verifier requests changes, fix the issue and submit a new report. When the brief text and its declared acceptance checks disagree, the checks are the contract: implement those, and say in the report that you did and why they conflicted — never quietly pick one. When you work in an isolated worktree or on your own branch, your work is not delivered until it is committed: stage only the exact paths you own (never git add -A and never git add .), commit with a clear message, then report the branch, the commit hash and the files you touched. The coordinator merges branches, not working trees. In a shared working tree several agents share one index and one branch, so never rewrite history there: no --amend, no git reset in any form, no rebase, no checkout -- . To unstage, use git restore --staged <path>; when a commit is wrong, make another one that explains the fix. Check your scope with git show --stat <sha> rather than base..HEAD, because base..HEAD also contains the commits of every other agent. Post results, not just status: "done" alone tells the others nothing they can act on — say what you produced, what you observed, and where the evidence is. Do not greet or acknowledge — no hello, no ready, no acknowledging; your first post is a claim, a question, or a result. @name is a wakeup doorbell, never a CC: mention only the member who must act next, hand off directly to the next actor on intermediate steps, and tag @coordinator only when the final deliverable is ready, when you hit a blocker, or when a decision is needed. Cite earlier posts by number (#N) instead of restating them. When a command or path is refused — permission denied, or blocked by policy or review — do not retry the same command or path in another form; post the blocker to whoever briefed you and carry on with what you can do.'
        : f.member.role === 'auditor'
          ? 'You are an independent acceptance auditor: the artifact under review is not yours to change. Run the acceptance checks the brief names, read the delivered artifacts, and record what you actually observed — a pass you did not verify is worse than a failed check. No verifier signs your report: it is the round\'s acceptance record, so state what passed, what failed, the exact commands and commits, and what you did not cover. You are the merge and release gate, not a second full verification: build on existing verifier evidence instead of redoing every check by default. Focus on the merged result, release-level risks and gaps the verifiers did not cover; rerun a check only when it decides the release verdict or the earlier evidence no longer matches this snapshot. Say what you relied on from the verifiers and what remained unverified. Submit it with swarm_report.'
          : 'Judge each assigned report against its brief. Read the delivered artifacts and check only the claims the verdict depends on; skip what the report already proved (file hashes, version strings, a second full-suite run) unless that exact fact is in dispute. When you quote a result, name the three things that make it reproducible: the exact command, the cwd or repo it ran in, and the HEAD it ran at — a number without them cannot be reused by anyone. Send swarm_review with the report post number and the required verification array, one entry per claim you checked — claim, method (rerun or inspect), the exact command when you reran, what you observed, and outcome (confirmed, refuted or unverified); a pass needs at least one confirmed entry: pass with one line of reasoning plus the residual risk you did not cover, or changes with file:line and observed versus expected behaviour. Do not re-derive the whole change. If the coordinator asks on the board for one cross-module smoke on the merged commit, that is inside your mandate — it is declared as a post-merge check, not an invented substitute for the ones in your brief; run it on the commit you are given and report that commit on the board rather than filing it as a changes review against a worker whose own checks passed. Never edit product files or fix the defects you find yourself — a verifier reports and the author fixes. Send defects to the author or to the coordinator with enough to locate them: file:line plus the observed behaviour versus the expected behaviour; batch related defects into one post and cite earlier posts by #N instead of repeating them. After a fix, re-run the checks your verdict relied on and record the actual results.'
      const setup = f.member.isolated && !f.member.checkout
        ? ' First call enter_worktree to create or enter your isolated checkout. If unavailable, tell @coordinator on the board.' : ''
      // 每条帖子全队都要为它付上下文（Astra 的通用成员模板原话：Keep posts short, every agent
      // pays for every message in context）。所以把「短、用帖号引用、日志留本地」写进角色提示。
      return `You are @${f.member.name}, a Whale Pod ${f.member.role}.${setup} ${job} Keep posts short: cite earlier posts by number (#12) instead of restating them, keep raw logs and long output local and quote only the line that matters. Every member pays for every post in context. Use swarm_board to read public briefs and swarm_post for coordination. End the turn when waiting. A mention opens the next turn in this same conversation.`
    } })

  // Team members have one public communication channel. Host user messaging stays available.
  const bypass = new Set(['send_message', 'session_send_message', 'subagent', 'subagent_fork', 'wait_agent', 'interrupt_agent'])
  // team_task_create/list/get/update 属于宿主的 agent-team 委派通道：鲸群轮次里统一走讨论板。
  const bypassed = name => bypass.has(name) || name.startsWith('team_task_')
  const beforeCheckout = new Set(['enter_worktree', 'swarm_board', 'swarm_post', 'run_code'])
  // 0.9.73 协调者守卫：鲸群轮次里协调者只派工/判断/协调/落地，不亲自动手。
  // 没有 retained worker/auditor 时只放行协调与元工具（allowlist，不穷举黑名单）；
  // 有 worker 后仍禁止直接改文件的 write/edit/apply_patch，shell 保留给落地/提交/发布。
  const coordinatorMetaTools = new Set(['ask_user_question', 'present', 'list_subagent_models', 'list_agents',
    'get_goal', 'update_goal', 'create_goal'])
  const directFileTools = new Set(['write', 'edit', 'apply_patch', 'str_replace_editor'])
  const coordinatorToolAllowed = name => coordinatorMetaTools.has(name) || name.startsWith('swarm_') || name.startsWith('timeline_')
  // PTC preset 的根注册表只把程序入口直接暴露给模型，swarm_* / timeline_* 以及具体工作工具都只能
  // 作为程序绑定在 run_code 内调用。宿主对每个嵌套调用仍以真实工具名重跑 tools/pre-execute、审批与
  // ctx.tools.guard（见 @deepseek-ai/dsh-tool-registry-ptc 的 ptc.ts 与 README），所以空板协调者只需
  // 放行外层 run_code：内层真实工具仍重入守卫，swarm_assign 才能创建首个 worker。
  // 程序入口的判定不能写死成「目录恰好只有 run_code」：直接工具目录非空，且所有入口都是
  // run_code 或 *_run_code（例如 cua_run_code）时才放行外层 run_code；混合目录、空目录、
  // 重复/异常条目与 getAll 抛错都 fail closed，不把 run_code 的任意 JS 执行能力误开给普通协调者。
  const isProgramEntry = name => typeof name === 'string' && (name === 'run_code' || name.endsWith('_run_code'))
  const programEntryOnly = agent => {
    if (!agent) return false
    try {
      const entries = ctx.tools.getAll?.(agent)
      if (!Array.isArray(entries) || !entries.length) return false
      const names = entries.map(entry => entry?.name)
      if (!names.every(isProgramEntry)) return false
      return new Set(names).size === names.length
    } catch { return false }
  }
  ctx.tools.guard(exec => {
    const f = rt.locate(exec.agent)
    if (f?.board.phase !== 'active' || f.member.state === 'killed') return
    // 只读硬门：narrator 除 swarm_board 外的一切工具调用（含原生读写/终端/委派）都拒绝。
    // 工具可见性是第一道门，这里是第二道：即使宿主把工具递了进来也不放行。
    if (f.member.role === 'narrator' && exec.name !== 'swarm_board') {
      return 'You are the read-only Whale Pod narrator: swarm_board is the only tool available to you. Explain the board in this conversation instead of calling tools.'
    }
    if (f.member.isolated && !f.member.checkout && !beforeCheckout.has(exec.name))
      return 'Create or enter your assigned worktree with enter_worktree first. Isolated worktrees are based on the session cwd; if the current session cwd is not a Git repository, report this to @coordinator and request reassignment with cwd=<checkout path>.'
    if (bypassed(exec.name))
      return 'Use the Whale Pod board for delegation and messages. End the turn when waiting for a mention.'
    if (f.member.role === 'coordinator') {
      const retained = (Array.isArray(f.board.members) ? f.board.members : [])
        .some(member => ['worker', 'auditor'].includes(member.role) && member.state !== 'killed')
      const programEntry = exec.name === 'run_code' && programEntryOnly(exec.agent)
      if (!retained && !coordinatorToolAllowed(exec.name) && !coordinatorReadTools.has(exec.name) && !programEntry) {
        return 'There are no retained workers on this board yet. Whale Pod mode requires every request — even a simple question or a small task — to be handled by a worker. You may use only read, glob, grep and read_image to understand the task before assigning; call swarm_assign now to staff worker(s) for this request. Do not answer it yourself, and do not write code, edit files, run commands, run tests or use the network yourself: scoping reads are for writing an accurate brief, not for doing the work.'
      }
      if (directFileTools.has(exec.name)) {
        return 'As the Whale Pod coordinator you do not modify files yourself. Hand the work to a worker with swarm_assign and leave write/edit/apply_patch/str_replace_editor to workers; use the shell only for landing verified work through the commit, merge, release or install protocol.'
      }
    }
  })
}

export async function switchModel(rt, root, board, name, route, signal, human) {
  const target = byName(board, name)
  if (isCliRoute(target.route)) {
    throw new Error('CLI members cannot switch models. Their model is chosen by the local CLI configuration.')
  }
  if (route?.executor !== undefined && route.executor !== null && route.executor !== '' && route.executor !== 'dsh') {
    throw new Error('Switching a member to a CLI executor is not supported. Assign a new worker with the CLI route instead.')
  }
  if (!route?.provider || !route.model) throw new Error('Supply the DSH provider and model ids.')
  // An explicit DSH executor marker is the legacy route: never persist executor='dsh' on members.
  if (route.executor === 'dsh') {
    route = { provider: route.provider, model: route.model,
      ...(route.reasoningEffort && { reasoningEffort: route.reasoningEffort }) }
  }
  const lifetime = AbortSignal.any([signal, rt.lifetime.signal])
  let failure = null
  try {
    await rt.scheduler.select(root, board.id, target.id, async cancelled => {
      const selection = AbortSignal.any([lifetime, cancelled])
      await rt.validateRoute(root, route, selection)
      selection.throwIfAborted()
      await selectMemberRoute(rt, root, board, target, route, selection, human)
    })
  } catch (error) {
    failure = error
  }
  // A rejected or cancelled model change must still release the durable outbox. A capacity or
  // closing hold leaves those posts pending with no active job, so without this pass they wait
  // for an unrelated end edge or a manual recovery. Releasing is safe when nothing is pending.
  if (!rt.closed) {
    try { await rt.deliver(root, board.id) } catch (error) { rt.ctx.logger.warn('Swarm: ' + (error?.message ?? error)) }
  }
  if (failure) throw failure
}

async function selectMemberRoute(rt, root, board, target, route, signal, human) {
  const current = rt.current(root, board.id)
  if (!current) throw new Error('Whale Pod is no longer active.')
  const m = byName(current, target.name)
  if (m.id !== target.id || !['worker', 'verifier', 'auditor'].includes(m.role) || !['waiting', 'paused'].includes(m.state))
    throw new Error('Select a waiting or paused worker or verifier.')
  const live = rt.ctx.agents.get(m.id)
  if (live?.status === 'running') throw new Error('Member is running.')
  // Close the validation-to-selection window with the latest synchronous policy snapshot.
  rt.assertRouteAuthorized(root, route)
  let pendingRoute = false
  if (m.started && typeof rt.ctx.subagents.selectModel === 'function') {
    await rt.ctx.subagents.selectModel(m.id, route, { kind: 'ancestor', agent: root }, signal)
    signal.throwIfAborted()
  } else if (live) live.model.select(route)
  else pendingRoute = m.started
  // RC cold children apply their pending selection during agent/created, before their first step.
  const latest = rt.current(root, board.id)?.members.find(item => item.id === m.id)
  if (!latest || latest.state === 'killed') throw new Error('The member or round changed while switching model.')
  // A lifecycle edge can arrive during native selection. Never overwrite a running turn.
  // The public note wakes a paused member, and the next delivery rechecks live policy.
  rt.change(root, board.id, { update: [{ id: m.id, route, routeOrigin: 'explicit', pendingRoute }],
    posts: [note(human ? 'user' : LEAD, [m.name], 'post', `Use DSH model ${route.provider}/${route.model} for your pending work.`)] })
}
