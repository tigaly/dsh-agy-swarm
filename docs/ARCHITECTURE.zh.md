# Whale Pod 架构设计

> 适用版本：`@tigaly/dsh-whale-pod` 当前正式版（见 CHANGELOG；0.8.7-rc.1 起的恢复投递、成员调度与事实链都已并入）
>
> 代码基线：0.8.6 → 0.8.7-rc.1（2026-12-12）→ 0.8.13（头像与结构角色）→ 0.9.0（适配 DSH 0.3.0）
>
> 本文描述当前实现，不把 0.4.x / 0.5.x 的历史行为当作现状。用户入口见 [README](../README.md)，发布与运维见 [交接文档](HANDOFF.zh.md)。

## 本版的状态归属

| 问题 | 唯一写入或判定位置 | 读取和失效时机 |
| --- | --- | --- |
| 哪份交付可以完成任务 | `src/board.js` 写简报、报告、改派与评审事件；`src/facts.js` 读取同一事件链 | 宿主收尾、Web 和导出按板内帖号及当时授权验收员判断。修订后旧报告仍可查看，不再满足新任务。 |
| 待启动任务是否仍有效 | `SwarmAutoStart` 管待启动请求与取消，`SwarmRuntime` 在首笔写入前重查所有权和最新策略 | 模式关掉、会话替换、实例销毁使准备阶段失效；排队交付从未接纳的板记录恢复。 |
| 这一条文字能发到哪里 | 编辑器保存草稿版本及板/目标/投递范围；`SwarmRemote` 验证这些标识并返回本次操作回执 | 目标或板变更须重新选择。服务实例内短期去重不等于跨进程恰好一次；公开回执只确认登板。 |
| 两端怎样找到同一 RPC | `src/rpc-contract.js` 定义包名、服务名、方法、作用范围及描述符公共字段 | `src/typert.js` 提供宿主 codec；自包含 Web 与 Host 元数据由 `node tools/sync-wire.mjs --write` 同步，`npm run check` 校验漂移。 |

保持原有 Loader id、Session 记录名与投影键。新增验收字段挂在 v1 事件外壳内。旧活动会话和证据不足时的读取策略见 [验收单说明](ACCEPTANCE.zh.md)。历史命令结果按当时输出显示，当前实时板需要明确的轮次身份。

## 1. 目标与边界

Whale Pod 是 DSH 的 Host + Web Client 插件：当前主会话担任协调者，worker 与 verifier 运行在独立的 DSH 子会话中；消息板写入主会话的 Session 记录，浏览器通过投影读取同一份状态。

核心目标是：

- 具名成员并行工作，公开简报、公开通信和按提及唤醒；
- 每批最多四名 worker 配一名独立 verifier；
- `role: 'auditor'` 的成员是审计员（独立验收类 worker）：不配 verifier，报告落板即可收尾；
- 每份交付按准确帖号验收，返工或改简报会使旧验收失效；
- 主会话重开后恢复消息板、成员状态、路由和投递游标；
- 支持关键词规则匹配（无论显式 `/swarm`、`/swarm start`、Web 启动还是常驻开关的自动路径，命中规则都只贴候选名单、不自动建队，由协调者用 `swarm_assign` 派工），也支持协调者用工具手动建队。

本插件**不是**独立服务：没有额外数据库、消息队列或常驻 HTTP 服务。关键词匹配是大小写不敏感的字面量子串匹配，不是语义路由；实际模型调用、权限、并发上限、会话持久化与工作树均由 DSH Host 提供。

## 2. 进程与模块分层

```mermaid
flowchart LR
  U[用户 / 协调者模型] --> CMD[/swarm 命令]
  U --> MODE[模型菜单：启用鲸群协作]
  WEB[Web 设置页 / 会话页] --> RPC[Remote Client]
  CMD --> RT[SwarmRuntime]
  MODE --> AUTO[SwarmAutoStart]
  AUTO --> RT
  RPC --> SVC[dsh-whale-pod Cordis Service]
  SVC --> REMOTE[SwarmRemote]
  REMOTE --> RT
  RT --> BOARD[board.js：状态与协议不变量]
  RT --> REC[appendPluginRecord]
  REC --> PROJ[sessionProjections：agySwarm / agySwarmMode]
  PROJ --> WEB
  RT --> SPAWN[DSH subagents spawn]
  SPAWN --> W[worker 子会话]
  SPAWN --> V[verifier 子会话]
  W --> TOOLS[swarm_* 工具]
  V --> TOOLS
  TOOLS --> RT
```

### 2.1 Host 模块

| 文件 | 责任 |
| --- | --- |
| `index.js` | 组合根；声明 Host 依赖、Config schema、`/swarm` 命令，注册投影、工具、Remote Service 和 Session/Agent 事件观察器。 |
| `src/board.js` | 纯状态协议：board/member/post schema、投影折叠、建队、提及、交付、验收、改简报、移除和收尾。 |
| `src/runtime.js` | 有副作用的运行时：开班、路由校验、公开记录、投递、子会话激活、恢复、暂停、换模、工作树和空闲监控。 |
| `src/config.js` | 配置规范化与限制；把目标文本解析为自动分派结果。 |
| `src/options.js` | 设置页使用的八类任务、角色目录和六种团队模板。 |
| `src/tools.js` | 七个 `swarm_*` 工具、角色权限、系统提示和工具 guard。 |
| `src/auto.js` | 观察已提交的 `user/message`，在开启每消息自动协作的根会话中触发一次开班。 |
| `src/mode.js` | 每会话自动协作开关及其 `agySwarmMode` 投影。 |
| `src/remote.js` | 校验 Remote 参数白名单和根会话身份，再转交业务层。 |
| `src/delivery.js` | 消费游标、寻址、未启动验收员的简报等待和恢复前置条件。通过 sync-wire 同步到浏览器。 |
| `src/scheduler.js` | 按根 Agent 实例、轮次和成员合并投递，协调换模与投递。成员退出、会话分离及实例销毁时取消对应任务。 |
| `src/abort.js` | 解除被取消的调用者与共享任务之间的等待关系。 |
| `src/config-policy.js` · `src/alias.js` | 两端共用的字段上限、默认值、路线组合、禁用模型键和别名规则。 |
| `src/service.js` | `dsh-whale-pod` 行本地 Cordis Service 薄封装；npm 包名是 `@tigaly/dsh-whale-pod`，合法 RPC `serviceKey` / `namespace` 则是独立的 `dsh-whale-pod`，构造时冻结 `typertRemote`。 |
| `src/typert.js` / `lib/typert.host.js` | 宿主编解码器和自动生成的描述符。修改源模块后运行 `node tools/sync-wire.mjs --write`。 |
| `src/cli-runner.js` · `src/cli-codex.js` · `src/cli-grok.js` · `src/cli-opencode.js` | 本机 CLI 真实一次性执行器：可执行文件探测（`WHALE_CODEX_BIN` / `WHALE_GROK_BIN` / `WHALE_OPENCODE_BIN` 或 PATH，支持 Windows `.cmd` / `.bat`）、环境清洗、stdin / 临时文件与 JSON / NDJSON 解析、超时 / 取消杀进程树。`opencode` 为 1.1.2 新增（OpenCode 2.6）：`opencode run --standalone --archived --format json --agent whale-pod`，NDJSON 最终回答取最后一条含非空文本的 assistant message 内全部 `text` part 顺序拼接；权限规则经 `OPENCODE_CONFIG_CONTENT` 注入（`update:'disable'`），`read-only` 不需 `allowUnsandboxedOpencode` 但启动前用同一 env 运行 `opencode --standalone debug agents` 做 fail-closed 预检，规则不符 / 解析失败 / 超时即拒绝运行；`workspace-write` / `danger-full-access` 需显式 `allowUnsandboxedOpencode`，仅 `danger-full-access` 传 `--auto`。 |
| `src/cli-models.js` · `src/cli-catalog.js` · `src/cli-mock.js` | 按成员 CLI 模型 / 强度校验与目录读取（`codex debug models`、`grok models`、`opencode --standalone models`）；OpenCode 模型为 `provider/model[#variant]` 且拒绝 `cliReasoningEffort`。`cli-mock.js` 现在只服务 `agy` 的进程内 Mock 与测试替身；真实 `codex` / `grok` / `opencode` 结果 `mock:false`。 |

### 2.2 Client 与资源

| 文件 | 责任 |
| --- | --- |
| `lib/client.js` | 单文件浏览器 ModuleLoader bundle；包含 Remote descriptor、设置页、会话四页签、图表、i18n 和样式。不是独立 Web 应用。 |
| `lib/avatar.js` | 12 个内联 WebP 头像、FNV-1a 稳定分配和矢量兜底；结构角色另有 `userAvatarSvg`（火柴人）、`monitorAvatarSvg`（眼睛）、`systemAvatarSvg`（与 `icon.svg` 同源的鲸鱼标志，系统通知不借用模型立绘）；同一实现同步到 Client 标记区。 |
| `assets/avatars/` | 与内联 base64 逐字节一致的 12 张头像素材。 |
| `cordis.patch.yml` | 默认配置：`quietMs: 30000`、`autoAssign: true`、`rules: []`。 |
| `tools/preview/` | 使用真实 `lib/client.js` 的离线 Edge 预览；只替换 ModuleLoader、Remote 和投影测试桩。 |

Client 在 `apply()` 中注册以下 slot：

- `plugins.bundle.config`：插件页默认「设置」页签里的设置区块，key 为包名 `@tigaly/dsh-whale-pod`；不再注册 `settings.section` / `settings.section.icon`，全局设置侧栏没有「鲸群」入口；
- 不再注册 `conversation.view`：会话顶部不再有「鲸群」页签，入口只留右侧栏标签与会话行/菜单入口；
- RC 的 `conversation.session.header.actions.subagent.footer` 与 Alpha 的 `conversation.session.panel.section`：紧凑 LivePanel；
- `conversation.chat.commandview`：`/swarm` 命令结果视图；
- `conversation.input.model.options`：每会话「启用鲸群协作」开关。
- 子智能体对话入口：讨论板与成员页头像、概览解读助理走同一个 `openChildSession` → `openSubagentTab`，通过宿主的 `dsh-resource://subagentchat/session/<child>?parent=<parent>&mode=continuable` 资源调用 `sidebarRight.openResource(address, { kind: 'subagentchat' })` 在右侧栏打开，不切换当前主会话；宿主按 kind + contentId 去重并聚焦已有标签。worker / verifier / auditor / narrator 共用这条地址；运行中子智能体列表同样默认走右侧栏，并保留单独的「在主视图打开」按钮。宿主没有 `subagentchat` 标签类型或 `openResource` 时回退 `uiWorkspace.openSession` 到主视图。

Client 只通过 `ctx.remote.$mount()` 调 Host，不直接 import Harness Client 组件包。

## 3. 持久化与投影

### 3.1 消息板记录

| 项 | 当前契约 |
| --- | --- |
| Session record | `plugin:dsh-agy-swarm/change`（legacy 协议键，不是 npm 包名） |
| projection key | `agySwarm` |
| state / wire version | `stateVersion: 1`；delta `version: 1` |
| 归属 | delta 同时带 `rootId` 与 `boardId`；只折叠到匹配的主会话和当前 board |
| Client view | `state.board`，即 board 或 `null` |
| fork | `inherited` 之前的记录被跳过，普通 fork 不接管原队伍 |

一条 delta 可携带 `open`、`title`、`add`、`update`、`posts`、`phase`。帖号不依赖调用方传入：投影按当前 `posts.length` 顺序编号。`change()` 在同一 JavaScript turn 内完成读取、校验和 append，await 只发生在提交之后。

board 阶段为 `active / complete / stopped`；成员角色为 `coordinator / worker / verifier / auditor / monitor / narrator`，运行状态为 `waiting / working / paused / killed`。worker 的 `report` 是当前交付帖号，`verdict` 为 `pending / changes / pass`。

无法解析的本插件记录只会停止对应的活动 board 并追加 notice，不应让整个 Host Session 无法读取，也不能伪造 `pass`。

### 3.2 每消息自动协作开关

| 项 | 当前契约 |
| --- | --- |
| Session record | `plugin:dsh-agy-swarm/mode`（legacy 协议键，不是 npm 包名） |
| projection key | `agySwarmMode` |
| view | `{ enabled: boolean }` |
| 默认值 | 新会话和普通 fork 均为 `false` |
| 保存 | 值变化才 append；Remote `setMode` 随后 `sessions.flush()` |

0.9.73 起，开关开启表示「每条直接消息都等价 `/swarm`」：只要没有活跃中的轮次，任何根会话直接用户文本（含提问、以问号或「吗/呢」结尾的问句、「继续」「好的」这类短回复）都会触发开班并参与规则匹配；活跃轮次内的新消息沿用现有 board，不重复开班；关闭只阻止后续消息自动开班，不打断已开始的协作。自动路径不再把问句降级，也不再跳过短确认。

0.8.0 改分发名时必须保留上述两个 legacy Session record 键；否则已有主会话无法重放旧 board 或自动协作开关。它们与 npm 包名无关，不能做机械全局替换。

### 3.3 工作树记录

Host 另观察 `plugin:worktree/created`。只有标记为 `isolated` 的当前成员会把实际 checkout（路径、分支、基准提交和仓库根）写回 board。worker 在 checkout 被记录前不能提交 report。

### 3.4 显示名（displayName）数据链

成员身份有两个字段，职责严格分开：

- `name`：ASCII 别名，`[a-z][a-z0-9-]{0,31}`，承担 `@提及`、唤醒、验收匹配与 `recipients()` 精确匹配，是稳定的协议身份；界面中的 `@别名` 也来自它。
- `displayName`：可选、可中文、24 字上限（`sanitizeDisplayName()` 去掉控制字符并折叠空白），只影响界面文字，**永不用于展示以外的逻辑**。

数据链（0.7.1 修复后）：

```text
设置页/角色模板 ──> config.rules[].workers[].displayName
                        │  resolveAutoAssignment() 原样带出
                        ▼
              plan() 写入 member.displayName
                        │  projection.memberSchema 必须声明该字段
                        ▼
          apply() 存进 board.members ──> wire.viewSchema 下发到 Client
                        │
                        ▼
   Client：memberLabel(member, liveNames) = 快照 → 实时 config → 空
           memberIdentity() = "@alias · 显示名"，memberTitle() = 显示名 或 @alias
```

三个必须同时成立的环节，缺一会让显示名「静默消失」：

1. `src/config.js` 的 `resolveAutoAssignment()` 必须把 `displayName` 带进规则候选名单（`proposalText`；协调者随后 `swarm_assign` 时由 `plan()` 继续保留）；
2. `src/board.js` 的 `memberSchema` 必须声明 `displayName`——zod 会剥掉未声明的键，`apply()` 与 `wire` 两处都会丢字段（0.7.0 的真实缺陷就在这里）；
3. Client 端统一走 `memberLabel()`，不要在各视图里自己读 `member.displayName`。

老舰队兜底：会话页挂载时用 Remote `config` 端点读一次实时配置，摊平成 `alias → displayName`；所以给「建队时还没有显示名」的成员补名字不需要重开舰队。设置页的「补齐显示名」按角色标签只补空值。

## 4. 开班与规则提案

### 4.1 统一入口

手动 `/swarm <任务>`、Web `start` 和每消息自动协作最终都进入：

```text
SwarmRuntime.startConfigured
  → resolveAutoAssignment(config, objective)   // 0.9.73：问句不再降级，与 /swarm 同一匹配路径
  → 校验所有不同的显式 provider/model/reasoningEffort
  → openBoard（ coordinator + monitor，配置 narrator 时加 narrator ）
  → 有命中（1.0.0 起任何入口）：只贴 proposalText 候选名单，不创建/启动 worker/verifier/auditor（mode='propose'）
  → 无命中或 autoAssign=false：只开 coordinator + monitor 空板
  → publish() / deliver()
  → followup（显式 /swarm / Web 启动）：给协调者注入带目标与候选名单的插件 notice；prompt（自动路径）：说明写入 roundNotes 随系统提示下发（绝不插入 user 消息）
```

无规则命中或 `autoAssign:false` 时走 coordinator-only：先建立 coordinator + monitor（配置 narrator 时加入 narrator），再由协调者调用 `swarm_assign`。自动路径（`delivery='prompt'`）的 roundNote 明确要求：没有规则命中，但鲸群模式下本条消息必须由 worker 处理，协调者必须立即用 `swarm_assign` 派至少一个 worker，即使简单问题/小任务也不得自己回答或动手；显式 `/swarm` / Web 启动未命中时的 guidance 同样要求 `swarm_assign`。1.0.0 起规则命中在任何入口都只贴候选名单、不建成员：`proposalText` 明确要求协调者本回合用 `swarm_assign` 派至少一个 worker（可调整候选、brief、owns、acceptance），不得以「简单问题/一个人更快」为由跳过派工；路由预检（规则里的显式 worker 路由、配置的 `verifierRoute`/`auditorRoute` 与 `narratorRoute`）仍在开板前执行，非法/未授权路由不会留下活动 board 或候选帖。因此「已启动」不等于「已创建 worker」，必须查看成员目录确认；`swarm_assign` 是唯一创建/派发 worker 的入口。

匹配规则按显示顺序筛选 `enabled` 项；`any` 要求任一词、`all` 要求全部词被目标文本包含。多条命中规则的 worker 取并集；`taskTypes` 和 `role` 只用于设置页选择恢复，不参与 Host 匹配。配置中的 worker 别名全局唯一，避免并集冲突。

显式路由在创建 board 前校验授权、catalog 和 call config；校验或取消失败不得留下活动 board。未写 provider/model 的 worker 继承协调者当前路由，verifier 默认也继承协调者路由，而不是继承某个 worker。

**角色默认路由（0.9.72）**：配置顶层三个可选字段 `narratorRoute` / `verifierRoute` / `auditorRoute`，每项为 `{ provider, model, reasoningEffort? }`；缺省、空对象、空串或 provider/model 都空视为未设置，并从规范化配置省略（旧配置字节不变）。校验要求 provider/model 成对、`reasoningEffort` 依赖显式 provider/model、长度受 `LIMITS.provider/model/reasoningEffort` 约束、命中 `blockedModels` 即拒绝且错误带字段路径。优先级：显式成员 `route` / `swarm_assign` 的 `verifier_route` > 配置默认 > 既有 `defaultRoute`（DSH 默认子代理模型）/继承协调者。`plan()` 的第五个参数 `roleRoutes` 承载 `verifierRoute` / `auditorRoute`：自动创建的 verifier 仅在未显式传 `verifier_route` 时使用 `verifierRoute`；`role: 'auditor'` 成员仅在未显式给 `route` 时使用 `auditorRoute`，普通 worker 规则不变。配置默认路由在成员上记为 `routeOrigin: 'explicit'`，与显式选择一样受宿主允许列表校验。`narratorRoute` 由 `runtime.open()` 写入 narrator 成员的 `route`（同样 `explicit`），启动/恢复/唤醒都经 `assertMemberRouteAllowed`：显式路由门覆盖 narrator，但 `isChild` 与交付统计/进度/收队门禁仍不含它；`drain()` 在首次激活时把路由作为 `agentOptions` 传给 `startActivation`，并在已启动会话的唤醒/恢复时校正到成员保存的路由。路由未授权、被黑名单或不可用时按既有失败模式明确报错或暂停，绝不静默换用其他模型。配置改动只影响之后创建的成员或新一轮。

### 4.2 每消息自动触发链

`index.js` 观察 `session/event` 中的 `user/message`，交给 `SwarmAutoStart.maybeStart()`。必须同时满足：

1. 事件来自直接人类输入：`data.source.kind === 'user'`；
2. 当前 Agent 是真实根会话，不是子会话；
3. `agySwarmMode.enabled` 为真；
4. 上一轮**还没在跑**：`boardIsLive(board)` 为假。判据有三类——存在非协调者的 `working` 成员、存在投递/激活在途请求，或最近 `max(LIVE_WINDOW_MS=2 分钟, quietMs)` 内有帖子。0.7.2 及之前只判 `phase === 'active'`，于是「协调者忘了 swarm_finish / 会话被压缩 / 用户直接关掉」的一轮会把后续每条消息都挡掉，表现为「鲸群模式开着却再也不建队」；
5. 文本非空、不以 `/swarm` 开头且不超过 50,000 字符；纯附件消息没有文本目标，不触发。自动路径向 `startConfigured` 传空附件列表，需要附件随目标显式交接时使用 `/swarm <任务>`；
6. 同一根会话没有另一个在途 start。

0.9.73 起不再有「短确认不触发」（`looksLikeConfirmation` 已移除）：「继续」「好的」与问句在无活跃轮次时同样开班并参与规则匹配。自动路径也不再调用问句降级，`resolveAutoAssignment` 只按规则匹配结果返回 `auto` 或 `followup`。

停摆的一轮不会先被「关闭」再建队，而是直接被新一轮的 `open` 记录取代（投影里仍是单 board）；`SwarmRuntime.open()` 使用同一条判据，所以手动 `/swarm` 也不会被停摆的一轮卡死。

**注入方式（delivery）**：`startConfigured()` / `start()` 都带 `delivery` 参数，它只决定交接方式，不改变「规则命中只提案」：

- `prompt`（自动轮次，`auto.js` 传）：**绝不** `root.followup()` user 消息。用户消息本身就是目标；需要补的上下文（命中规则的候选名单与「必须本回合用 swarm_assign 派至少一个 worker」要求，或「无规则命中、只有协调者和监控者，必须立即用 swarm_assign 派工，简单问题也不得自己回答/动手」）写进 `SwarmRuntime.roundNotes`，由 `systemPrompt.section('agy-swarm:role')` 的协调者分支随提示装配，不进会话记录。
- `followup`（`/swarm <任务>` 命令路径与 Web `start`）：命令文本不会进入模型上下文，必须显式交接一条 `Swarm objective: …` 的 notice 消息；规则命中时同一条消息还带候选名单、路由与「本回合用 swarm_assign 派至少一个 worker」的要求，避免只贴帖而协调者收不到任务。

历史：0.7.2 及之前自动路径也走 followup，于是「插件自己发了一段话排在用户消息后面」被真机复现三次；0.7.3 只堵了命中规则的分支，0.7.5 才把回退分支一起堵住。改动这里必须同时跑 `test/mode.test.js` 与 `test/runtime.test.js` 的三条契约用例。

自动开班失败只写 Host warning，不打断原会话。关闭开关只阻止后续自动开班，不停止已开始的 board。

**角色提示词契约（0.9.71）**：`registerSwarmTools()` 注入的 `agy-swarm:role` 系统提示段按成员角色下发契约。协调者（`coordinatorPolicy`）只拆解目标、派工、判断报告、协调取舍并向用户汇报解释，不亲自实现/调研/跑测试/发布/修评审问题；brief 公开且自包含（产出、owns、禁区、可执行验收标准、真实可用工具），一文件一 owner，不派空/重复/无决策作用的侦察兵，改派引用帖号 #N；`@name` 是唤醒门铃不是抄送，只点下一步要行动的人，`@all`/`@workers` 只用于全员需知的规则/接口/计划变更而非进度，仅最终交付/阻塞/需决策时 @coordinator；全员等待而工作未完成时协调者主动给下一步，monitor 提醒读帖即办且不在板上回复，不给只读解读助理 `@assistant` 派活/改派/验收；既有验收/收队门禁（含无独立验收员时合并线冒烟自验与共享目录提交协议）保持不变。worker 补充发结果不发状态、不寒暄确认、权限或策略拒绝不换壳重试并报告阻塞继续能做的；verifier 只报告不修复（永不编辑产品文件），缺陷给作者/协调者带 file:line 与观察行为 vs 期望行为，相关缺陷可合并成批并引用帖号，修复后重跑结论所依赖的检查并记录实际结果。本版只改提示词与文档，未新增频道/分叉/等待工具/定时 monitor，未改 tool schema、runtime 或 UI；`test/verifier-brief.test.mjs` 的 6 条回归锁住这些契约。

**验证分工（0.9.72）**：协调者按一个连贯交付物或一组共享风险配 verifier，不默认每个 worker 单独配一个（工具已让一名 verifier 最多覆盖同组 4 名相关 worker），只有工作确实相互独立或风险需要时才拆组；verifier 只核对该组报告依赖的主张与接缝，不重做整份改动。最终 auditor 是合并/发布门槛，不是第二次全量验证：只在发布/上传、闭合跨模块接缝或需要合并结果的新独立证据时启用，利用已有 verifier 证据，只复核发布级/合并线风险与未解决缺口。既有的独立验证、发布前审计、无独立验收者时的自验窄例外与收队门禁不变。

**协调者只分配、不亲自动手（0.9.73 / 1.0.3）**：`coordinatorPolicy` 与 mode 系统提示明确：在鲸群轮次中，每一条用户请求无论难度（简单提问、查资料/状态、小改动、短追问）都必须先通过 `swarm_assign` 交给 worker；协调者不得凭自己的知识直接回答实质问题，也不得自己写代码、改文件、跑命令或跑测试来代替 worker；可以读 board/报告、判断证据、拆解派工、协调、向用户汇报与解释，以及按协议落地已验证的提交、合并、发布、安装（landing），worker 记录的结果是回答依据。**空板只读例外（1.0.3，用户已确认）**：active board 尚无 retained worker/auditor 时，协调者可以先用宿主只读工具 `read` / `glob` / `grep` / `read_image` 了解任务，只用于拆解与写准 brief；读完仍必须 `swarm_assign` 派工，不得把只读当成自己实现、调研交付或回答问题的许可；同一空板期间仍拒绝写文件、改代码、shell、联网、构建与测试。既有「无独立 verifier 时合并线冒烟自验」窄例外与其他验收/收队/提交门禁保留。工具层守卫（`ctx.tools.guard`，位于 narrator 硬门与既有 worker/verifier/auditor 的 isolated/bypass 逻辑之后）：active board 的协调者在尚无任何 retained worker/auditor（role 为 worker/auditor 且 state !== 'killed'）时只允许 `swarm_*`、`timeline_*`、`ask_user_question`/`present`/`list_subagent_models`/`list_agents`/goal 工具，以及上述 `read`/`glob`/`grep`/`read_image` 四个只读工具；其余（web_search/web_fetch/bash/pwsh/niubash/write/edit/apply_patch/str_replace_editor/subagent/cua_run_code/enter_worktree 等）一律拒绝并指引立即 `swarm_assign` 派 worker。会话内委派与私聊通道 `send_message`/`session_send_message`/`subagent`/`subagent_fork`/`wait_agent`/`interrupt_agent` 及 `team_task_*` 前缀工具统一按 bypass 拒绝并回到鲸群板。即使已有 worker，协调者在 active board 期间调用 `write`/`edit`/`apply_patch`/`str_replace_editor` 仍被拒绝，shell 保留用于落地/发布/提交（提示词仍禁止用于实现/测试）。worker/verifier/auditor/narrator 的守卫不变。

**PTC 协调者空板守卫（1.0.2 / 1.0.3）**：PTC preset 的程序入口是模型唯一可直接调用的工具（`dsh-tool-registry-ptc` 的 `mountRoot()` 以 `setRoot()` 选择程序根注册表，`getAll(agent)` 只返回直接程序入口），`swarm_assign` 等插件工具只作为程序的 `tools.*` 绑定。宿主 `ptc.ts` 的嵌套绑定调用会以真实工具名构造 `input.name` 并走自己的 `ToolExecutionPipeline.prepare()`，`tools/pre-execute`、审批与 `ctx.tools.guard` 都按该内层工具名执行（README.zh.md：「嵌套调用保留正常审批、guard、派发日志…」）。因此 `src/tools.js` 的守卫使用 `programEntryOnly(agent)`：当 `ctx.tools.getAll(agent)` 返回的直接工具目录非空，且**所有入口都是程序入口**（`run_code` 或 `*_run_code`，例如 `cua_run_code`）时，才在空板（无 retained worker/auditor）放行外层 `run_code`；混合目录（`run_code`+`read`）、空目录、重复或异常条目、其他程序工具、目录查询异常均 fail closed，不把 `run_code` 的任意 JS 执行能力误开给普通协调者。内层 `swarm_*`/`timeline_*`/meta 由协调者白名单放行，只读 `read`/`glob`/`grep`/`read_image` 按真实工具名放行，内层 `write`/`bash`/`pwsh`/`web_search`/`cua_run_code` 等仍按空板白名单拒绝。有 worker 后旧守卫契约与 worker/verifier/auditor/narrator 行为不变。残余风险：PTC 的 `run_code` 本身仍能执行 JavaScript（Node 运行时默认 `disableNodeApi: false`，文件与进程边界由宿主 sandbox 兜底），因此只对「直接目录全是程序入口」的协调者放行，不向普通协调者开放；内部具体工具调用仍逐个受 guard 约束。

**工具/接缝修复（1.0.3）**：① `swarm_assign` 检测 `isolated: true` 是否有 `enter_worktree` 时优先 `ctx.tools.getRegistration?.('enter_worktree', root) ?? ctx.tools.get('enter_worktree', root)`：PTC root 下 `get()` 只看直接根（只有程序入口），`getRegistration()` 绕过 root 选择，能确认真实注册（安装版 `dsh-tools/src/index.ts` 的 `getRegistration`/`get`/`getAll` 语义）。② `src/seam.js` 的 `resolveSeamRepo(members, explicit, fallbackRepo)` 优先级为显式 `seam_repo` → 成员 `checkout.repositoryRoot` → 成员 `cwd`（必须真是仓库）→ 调用方已算出的会话仓库；`swarm_finish` 传入 `repositoryOf(cwd)` 的结果，共享工作目录的多 worker 轮次不再因成员没有 checkout/cwd 被误判「推断不出仓库」。③ `rewritesSince` 的 reflog 格式改为 `%H%x1f%gs%x1f%cd` 并按 `\x1f` 拆分（空字段跳过），commit message 里的 `|` 不再把时间戳切错位漏检 reset/amend；仍保持同步 `spawnSync`，未做异步化。④ 非 Git 仓库轮次在 `swarm_assign` 校验通过后（未给足理由仍拒绝派活），把校验通过的 `no_repo_reason` 作为 `@system` notice 追加在 `plan()` posts 末尾（不改变 brief 编号/结构）；`swarm_finish` 在没有仓库且未传 `no_repo_reason` 时从板上最后一条该通知复用理由，收队事实照旧记录 `noRepoReason`。

## 5. 投递、恢复与验收

### 5.1 公开消息到子会话

成员待收消息满足 `post.no > member.cursor` 且 `post.to` 包含成员名；`goal` 不直接投递。未启动 verifier 只有 brief 时不启动，第一次 report 或显式提及时才启动。

解读助理（`narrator`，固定名 `@assistant`）例外：它按「触发帖」合批消费——cursor 之后直到**最后一个触发帖**的全部帖子（含中间普通帖）一次送达；触发帖为 `brief / report / review`、退休通知或显式 `@assistant` 提及。cursor 之后没有触发帖时，即使有普通 post/monitor 也不唤醒（不为闲聊付一次推理）。首轮 cursor=0，所以 goal 会随第一批简报一起进入。

暂停的成员由 `change()` 在新帖点名自己（post/report/review 且 `to` 含成员名）时回到 `waiting`；narrator 的触发帖大多不写它的名字，因此对它改用与 `pendingForMember` 相同的 `narratorTrigger` 判定——一次暂停（preset 启动失败、宿主中断重试耗尽）不会让它永久哑掉，非触发帖照常不打扰。客户端 `MemberBlock` 同样放行 narrator，暂停原因与「恢复发送」入口在成员页可见。

每个 `boardId/memberId` 只有一个 in-flight drain：

1. 先 `sessions.flush(root.session)`，保证公开 outbox 落盘；
2. 协调者走 `root.steer()`；已启动子会话走 `subagents.sendMessage()`；
3. 新子会话走 `subagents.startActivation({ provider: 'spawn', childId: member.id, ... })`；
4. 请求被接受后才提交 `started` 和 `cursor`。

Host 返回容量或关闭中的错误时，公开任务保留在 outbox，等下一次子会话结束释放容量后重试。进程在“对端接受”和“cursor 提交”之间退出时允许同帖号重投；消费者必须按帖号与交付版本去重，不能把恢复语义当作严格 exactly-once。

模型或生命周期错误把成员置为 `paused`。新的定向 post/report/review 会让暂停收件人回到 `waiting`；换模只接受 waiting/paused 且当前无 in-flight 请求的 worker/verifier。PR #5（1.1.2）起：重复的相同暂停（含限流类自动重试）不重复发通知；成员自己发的帖子不计入待收与暂停唤醒；已暂停成员忽略 start 事件；暂停前在途运行晚到的 end 事件只消费、不复活成员；无积压时恢复提示以 `@system` 帖发出。

### 5.2 交付状态机

```text
worker swarm_report({ brief: <已收简报帖号>, evidence })
  → Host 校验简报版本、成员身份和收件游标
  → report=<新帖号>, verdict=pending
  → 只有该 worker 的 assigned verifier 可 swarm_review

verifier verdict=changes
  → 唤醒原 worker，修改后生成新 report 帖号

verifier verdict=pass
  → 通知 coordinator

coordinator revise / 用户 /swarm revise
  → report=0, verdict=pending，旧通过立即失效

coordinator swarm_finish
  → 仅当所有未移除 worker 都有当前 pass，phase=complete
  → mock 报告或 mock 验收的 pass 还需显式 mock_preview: true
```

旧帖号、非当前 pending report、非指定 verifier 都不能签收。移除 verifier 时创建新身份并转移其 worker；待审 report 会重新发给接替者。

0.9.70 起报告可携带结构化自测证据：`changes`（改动/提交摘要）、`checks`（每条 `{ command, result: pass|fail|not_run, output?, evidenceRef? }`）与 `notRun`（未执行项及原因），字段摊进报告原帖正文（完整命令、输出与逐条核验留在报告/验收帖，可按帖号查看）；0.9.72 起 UI 证据卡只显示简短、能看懂的人话摘要，不在卡片上展开长命令与整段输出。PR #5（1.1.2）起，`swarm_report` 与 CLI 报告路径要求 `changes` / `checks` / `notRun` 至少一项非空，`checks[].result` 必填；直接调用 DSH `board.report()` 的旧 evidence-only 路径保持兼容。签收必须携带非空 `verification` 数组（`{ claim, method: rerun|inspect, command?, observed, outcome: confirmed|refuted|unverified }`），每条 `method` / `outcome` 必填，`method: rerun` 必须带非空 `command`，`residualRisk` 至少 8 字符；`pass` 至少需要一条 `confirmed`，且 worker 声明了 `acceptance` 时，每条 `acceptance[].command` 都必须被一条 `method: rerun`、`outcome: confirmed`、命令去首尾空白后匹配的核验覆盖（在 `board.review` 共享门禁执行，DSH 工具与 CLI verifier 同样适用；`changes` 不受此限）。报告 / 验收的 `mock` 以实际执行结果为准，缺省仅 agy 视为模拟：模拟 report / review 记可选 `fact.mock: true`，真实 `codex` / `grok` / `opencode` 与 DSH 不写该键；`swarm_finish` 遇到 mock 报告或 mock 验收的当前 pass 时必须显式传 `mock_preview: true`，并在 finish 事实记 `mock: true`。结构化字段与 `mock` 都挂在 v1 事件外壳内，`mock` 为可选，旧板回放照常，证据卡对缺失显示「未记录」而不反推。

解读助理是 0.9.70 的一等只读角色：配置 `narrator`（schema 默认 true，`normalizeConfig` 缺省关闭以保护直接构造 runtime 的旧测试）开启时由 `runtime.open()` 在 openBoard 后自动加入，不经 `plan()/swarm_assign`、不占 `maxWorkersPerRound`、不需要简报/报告/验收，也不进入 `finish()` 的交付统计与空轮判定。0.9.72 起可配置 `narratorRoute`；配置后成员带显式路由，启动/恢复/唤醒都校验并套用该路由，未授权或命中 `blockedModels` 时明确报错/暂停，不回退其他模型。它在首次 `startActivation` 时传 `agentPreset: 'whale-assistant'`（cordis.patch.yml 声明的 preset，只挂 persona、不带任何工具插件）；preset 不可用或启动失败时该成员暂停，不回退继承父会话工具。工具层双门：`swarm_board` 之外的全部鲸群工具对它不可见，`ctx.tools.guard` 再拒绝除 `swarm_board` 外的一切工具调用。

## 6. 命令、工具与 Remote 契约

### 6.1 七个 Agent 工具

| 工具 | 可用角色 | 参数与作用 |
| --- | --- | --- |
| `swarm_assign` | coordinator | `workers` 必填，`title` / `verifier_route` / `verifier_display_name` / `verify` / `no_repo_reason` 可选；每个 worker 至少需要 `name` 与 `brief`，可另带 `role/displayName/group/cwd/isolated/route/owns/acceptance`。`owns` 规范化为仓库相对 POSIX 路径（接受仓库内绝对路径并去重；越界绝对路径或经 `..` 逃逸仓库根的路径在写板前拒绝），`owns: []` 表示不声明独占归属。一次性发布一批分工，每最多四名 worker 自动配一名 verifier。 |
| `swarm_board` | coordinator / worker / verifier / auditor / narrator | 全部可选：`after`（非负整数帖号，从该帖之后读取）、`member`（可带前导 `@`）、`kind`（按帖类型，如 `brief` / `post` / `report` / `review` / `notice` / `goal` / `finish`）、`query`（正文大小写不敏感子串）、`limit`（正整数，默认 20）、`latest`（布尔；未给 `after` 时默认 true，给了 `after` 时默认 false）。默认返回最新 20 条匹配帖，`after` 配合默认向后翻页；过滤只作用于帖子与分页，roster 仍按完整历史计算验收结论。返回 roster、验收状态与匹配帖子；roster 带 `queued` / `hold` / `can resume` / 未启动验收员提示 / `mock pass`（mock 报告或 mock 验收）。工具路径翻页尾注提示 `Call swarm_board with after: N` 并保留当前过滤条件。 |
| `swarm_post` | coordinator / worker / verifier / auditor | `text` 必填；可选 `to` 显式指定唤醒对象，空数组只发布不唤醒。 |
| `swarm_report` | worker / auditor | `evidence` 必填；新简报及每次修订后必须传 `brief=<已收到的简报帖号>`。`changes/checks/notRun` 至少一项非空（字符串去空白后非空、`checks` 为非空数组才算）；`checks[]` 的 `command`、`result`（`pass|fail|not_run`）必填，可带 `output` / `evidenceRef`。CLI 结果契约与 CLI 写板路径同样校验，直接调用 DSH `board.report()` 的旧 evidence-only 路径保持兼容。只有旧版留下、已收件且从未修订的唯一首次简报允许省略 brief，以兼容升级中的旧调用。 |
| `swarm_review` | verifier / coordinator（无独立验收员时自验收） | `worker`（可带 `@`）、`report`、`verdict`、`evidence`、`verification`（逐条核验数组）、`residualRisk`（至少 8 字符）均必填；`verification[]` 每项 `claim`、`method`（`rerun|inspect`）、`observed`、`outcome`（`confirmed|refuted|unverified`）必填，`method: rerun` 时 `command` 必填非空；`pass` 至少一条 `confirmed`，且 worker 有 `acceptance` 时每条 `acceptance[].command` 都要被一条 `rerun` + `confirmed` 且命令匹配的条目覆盖（`changes` 不受限）。只能由指定 verifier（或无独立验收员时的协调者）对当前 pending 报告记录 `changes` 或 `pass`；覆盖校验在 `board.review` 共享门禁执行，DSH 工具与 CLI verifier 共用。 |
| `swarm_manage` | coordinator | `action`（`revise` / `remove` / `model` / `recover`）与 `member`（可带 `@`）必填；`revise` 需要完整 `brief`，可选 `owns`（同样规范化；`[]` 清除独占归属）、`acceptance`；`remove` 可带 `void_reports`；`model` 需要 `route`，仅接受等待/暂停且当前无在途请求的 worker/verifier；`recover` 原地恢复暂停的成员，或等待中仍有未送达积压的成员（支持 worker / verifier / auditor），CLI 成员仍不可原地恢复，需公开点名重新派工或改用 DSH。 |
| `swarm_finish` | coordinator | `summary` 必填，`seam_*` / `no_repo_reason` / `rewrite_reason` 等既有门禁保持；全部未移除 worker 都有与当前简报、报告和指定 verifier 相符的有效 pass 后才收尾。任一未移除 worker 的当前 pass 来自 mock 报告（`report.fact.mock === true`）或 mock 验收（`review.fact.mock === true`）时，必须显式传 `mock_preview: true`，并在 finish 事实记 `mock: true`；真实 codex/grok/opencode 与 DSH 路径无需该参数。 |

`/swarm` 另提供用户命令：`board [编号] [@成员]`（省略编号时返回最新一页）、`status`、`post`、`tell`、`revise`、`model`、`remove`、`stop`、`help`。`tell` 走 DSH 子会话用户消息，不把正文复制到公开板。命令控制词开头有歧义时，用 `/swarm start <完整任务>` 强制按任务处理。

### 6.2 十三个 Remote 端点

下表列出全部许可字段，额外字段一律拒绝。除标为“可选”的参数外，其余字段都是当前 Host 的必填项；尤其不能用旧版只带 `sessionId` 的写请求操作现有 board。

| 端点 | 参数 | 用途 |
| --- | --- | --- |
| `config` | 无 | 读取规范化配置副本。 |
| `saveConfig` | `config`；可选 `baseline` | 在 configEditor 锁内按显式修改字段合并；带 baseline 时，同字段并发冲突会拒绝。 |
| `options` | 无 | 任务/角色/模板与真实 Provider 目录；Provider 失败可降级。 |
| `models` | `provider` | 读取指定 Provider 的真实模型目录。 |
| `modelInfo` | `provider`, `model` | 读取推理强度及默认值。 |
| `start` | `sessionId`, `objective` | 从 Web 开启一轮，目标最长 50,000 字符。 |
| `post` | `sessionId`, `boardId`, `text`；可选 `clientRequestId` | 用户公开发帖，正文最长 50,000 字符；请求 ID 必须是 UUID，用于同服务实例、同轮次内重试去重。 |
| `tell` | `sessionId`, `boardId`, `memberId`, `name`, `text`；可选 `clientRequestId`, `visibility` | 给已启动且未移除的 worker/verifier 发私信。worker/verifier 的 visibility 默认为 `private`；协调者必须显式传 `board`，正文成为公开定向帖。 |
| `revise` | `sessionId`, `boardId`, `memberId`, `name`, `brief`；可选 `expectedBriefNo` | 替换 worker 简报（最长 10,000 字符）并作废旧验收；带预期简报帖号时可拒绝并发覆盖。 |
| `removeMember` | `sessionId`, `boardId`, `memberId`, `name` | 移除成员；不能命名为 `remove`，以免撞 Cordis 生命周期方法。 |
| `stop` | `sessionId`, `boardId` | 停止确认时看到的那一轮并中断相关执行；旧 boardId 会被拒绝。 |
| `setMode` | `sessionId`, `enabled` | 保存并 flush 每消息自动协作开关。 |
| `recoverMember` | `sessionId`, `boardId`, `memberId`, `name`, `expected` | 对等待且有积压或已暂停的 worker/verifier 恢复投递。返回 `boardId`、`memberId`、`through`、`cursor`、`status` 和可选 `fault`。 |

`root(sessionId)` 要求 ID 对应内存中的真实根 Agent，且 `session.header.id` 与 `subagents.rootOf()` 都匹配。`start` 和 `setMode` 只要求真实根会话；操作现有队伍的端点还要求活动 board 中的 coordinator 身份。`post/tell` 的短期请求缓存不保存私信正文，但只覆盖当前服务实例内的有限重试，不构成跨进程恰好一次保证；公开回执只确认登板，私信回执只确认 Host 已接纳。

### 6.3 恢复投递的边界

`expected` 由收件游标 `cursor`、简报号 `briefNo`、报告号 `reportNo`、验收结论 `verdict` 和最后待收帖号 `through` 组成。旧板可缺少简报号，未记录的编号按 0 比较。宿主按当前投影重建并比较这些字段。成员变更、板过期、工作中、被禁用或正在切换模型时拒绝该操作。

有积压时复用原始公开帖。暂停且没有积压时，宿主追加一条仅点名该成员的公开提醒。两条路径都只调度这个成员。v1 成员新增可选 `deliveryHold` 表示名额不足（`capacity`）或等待先前会话释放（`closing`），成功后清空。收件游标覆盖 `through` 才返回 `accepted`，否则返回 `queued` 或 `paused`。页面以后续投影修正较早回执。此机制不承诺跨进程恰好投递一次。

同一份不可变板使用 `indexHistory` 建立帖号和参与人索引。签收依据签署时的授权及身份，替补验收员只接手待办。切换历史帧时先截取前缀，再还原当时的简报、退员和验收状态。网页仍接收整份投影，定位旧帖时只渲染目标附近的一段历史。

## 7. Client 状态与图形不变量

### 7.1 设置草稿

设置页用模块级 `settingsDraftStore` 在离开插件详情或切换到别的插件后再回到「插件 → 鲸群 → 设置」时恢复脏草稿（同一插件详情内「设置 / 概述」切换不会卸载组件，草稿本来就在组件状态中）。保存以请求时快照为准；响应只更新 baseline，不覆盖保存期间的新编辑。切换 zh/en 只本地化目录，不重载草稿。该存储不是跨浏览器进程重启的草稿持久化，真正配置只有 `saveConfig` 成功后才写入 profile。

### 7.2 会话隔离与滚动

board 投影按主会话隔离。讨论板草稿以 `board.id` 为 scope，启动目标草稿以 `sessionId` 为 scope，切换会话或新一轮不会串稿。会话面板依赖 Host `.scrollBody` 或 document 滚动，页签吸顶、讨论板发帖区吸底；不要再给 `.agy-session-scroll` 自建 `overflow:auto + overscroll-behavior:contain`。

### 7.3 会话页版式不变量（0.7.1）

| 不变量 | 规则 | 核对方式 |
| --- | --- | --- |
| 发帖框与消息卡同宽 | 发帖框（`.agy-composer-wrap`）必须渲染在讨论板 `.agy-discussion-panel` 内部，宽度由同一套内边距决定；不要再挂到 `.agy-session-stage` 上按整块面板算宽度。讨论板尾部不留空白，否则吸底元素滚到底时会「落地」并露出空隙。 | `node tools/preview/render.mjs --page session --tab messages --metrics …`，比对 `spot.composer` 与 `spot.post` 的 `x/width`（420/600/768/1000/1200 均应为 0 误差）。 |
| 关系图不留空带 | 面板布局的行位置由 `ROW_TOP=24`、`ROW_GAP=292` 直接推出；协调者取首末行中点；监控者挂在协调者下方；画布高度由最底部节点 `+24` 反推。不要再把任务整体下移一条「监控带」。 | 纯函数测试断言 `min(y-ry) ∈ [16,40]`、`height - max(y+ry+labelHeight) ∈ [8,40]`。 |
| 进度共用事实读取器 | Host `finish/currentPass`、Web 的 `worklineFor` 与 `boardAt` 回放、PR 导出都读取 `src/facts.js` 的 `deliveryFacts/currentPass`；Client 内同一实现由 `sync-wire` 同步。新记录以 `post.fact` 关联简报、成员、报告与当时 verifier；旧记录只从固定简报/评审格式兼容读取。**「验收通过」的 review 帖 `to` 是协调者**（返工才发给执行者），所以不能只看收件人；证据正文里的其他成员名或判词文本不改变归属。缺失、乱序或冲突证据必须显示未核实。 | `test/board.test.js` 的结构化签收/逐帧 roster、`test/client.test.mjs` 的概览/图一致性，以及 `test/acceptance.test.mjs` 的同链导出。 |
| 名称紧贴头像 | 关系图节点的「脸块」高度 = `节点高/2 + 头像高/2`，头像贴底（圆心不变），名称再跟 8px；不要用整节点高度做脸块，否则头像下方会空出半个节点。讨论板头像列宽 36px，标签盒允许向外扩 7px 放 12px 的角色名。 | 浏览器断言 `titleTop - avatar.block.bottom ∈ [4, 24]`。 |
| 身份一律「@别名 · 显示名」 | 工作线首行、成员卡、团队卡使用 `memberIdentity()`；消息头保留 `@别名`（点击即筛选），显示名放头像下方（没有显示名时回退角色名：协调者/监控者/验收者/执行者）；关系图主标签用 `memberTitle()`。 | 结构断言 + 截图人工核对。 |

### 7.4 一圈一人、圆内 3px

当前协作图的协调者、monitor 和每个 worker 都是独立圆形节点，`members` 只含本人；verifier 仅显示为「验收 @名字」文字。monitor 的 title 固定为空，不渲染空任务标题行。

`hex*` / `honeycomb` 只是历史命名，当前几何必须是圆：`rx === ry`，节点使用 `<circle>`。头像位置满足：

```text
hypot(avatarCenter) + avatarRadius <= nodeRadius - 3px
```

布局逐步缩小头像，宁可少画也不越界。协作图连线按工作线组织，提及图只聚合当前回放游标内真实 `from → to`；切回实时才跟随新增帖子。

### 7.4 概览头部

`board.title` 是 `objective` 首行前 90 字（开板时写入，`swarm_assign` 可覆盖）。概览顶部的「目标」正文必须用 `objectiveTailOf(title, objective)` 渲染：相等时返回空（不重复印），标题是截断时只返回 `…尾巴`，标题被自定义时返回完整目标。

### 7.5 人的异步指挥通道

讨论板是**人**与鲸群之间的异步接口，不是只读回放：

- 「公开发言」以 `user` 身份写进 board；正文里的 `@lead` 解析成协调者，`@all` / `@成员` / `@组` 各自解析。投递走正常 `deliver()`：协调者收到一次 `steer`，worker/verifier 收到 `sendMessage`（异步唤醒，不需要人在 session 里打断当前回合）。
- 「定向消息」对 child 是私有的 `subagents.prompt`（不写板）；**对协调者则落成板上的定向帖**——协调者没有私有通道，它读的就是这块板。
- 发完给出投递回执（`composer.receipt.*`）：谁被唤醒、还是只写进了板子没人被 @。

### 7.6 监控者提醒

`SwarmRuntime.monitor()` 在 `quietMs` 后检查一次：有子会话在跑就跳过；**没有 worker（含全部 killed）的 board 直接跳过**——这类 board 没有「缺报告/缺评审」可言，提醒只会变成会话里的噪声（0.7.5 及之前在只有协调者的空洞 board 上反复触发，真机反馈过一次）。其余情况每个「实质变化」后最多一条：`posts` 里最后一条 monitor 提醒之后若没有新的 user 帖 / 定向帖 / notice，就不再发。提醒通过 `steer` 交给协调者，本身不会重新拉起已结束的子会话。

## 8. 配置上限与安全边界

Host 配置上限以 `src/config.js` 为准：50 条规则、每规则 32 个 worker、全部规则合计 128 个 worker；每规则最多 16 个 taskTypes 和 32 个关键词；简报 10,000 字符，序列化配置 262,144 UTF-8 字节，`quietMs` 为 0–3,600,000 毫秒整数。别名必须匹配 `[a-z][a-z0-9-]{0,31}`，保留角色、组名和 `verifier*` 不能占用。

顶层可选角色默认路由 `narratorRoute` / `verifierRoute` / `auditorRoute` 规范化后含 trim 的 provider、model 与非空 reasoningEffort，未设置时不出现在配置对象里。`saveConfig` 未带 baseline 时以 `{ ...latest, ...requested }` 合并：旧客户端不提交这些字段则保留现值，显式 null / 空对象 / 空串或空 provider+model 视为清空。带 baseline 时按规范化后的键集合比较，某字段从 baseline 有值变为无值按删除处理，同时保留同字段并发冲突拒绝。PR #5（1.1.2）起，清空这三个字段会从持久化配置中删除对应键，不再把旧路由合并回来。

这些数字是**持久化自动分派配置**的限制，不是 DSH Host 的并发承诺。实际同时运行的子会话数由 Host 容量决定，超出容量会排队。

所有 Remote 参数先经过 plain-object 与字段白名单检查；board 数据经 zod schema 折叠；工具注册和执行都检查调用者角色、活动 board、成员状态和真实子会话树。模型路由还经过 DSH 授权策略、Provider catalog 和 call config 校验。

CLI 执行器（`codex` / `grok` / `opencode`）路由必须与 DSH 的 `provider` / `model` / `reasoningEffort` 互斥，不经过 DSH Provider 校验，由 runtime 的 `cliRuns` 进程表直接管理真实一次性进程（未注册外部 provider）；失败、超时、取消、坏输出、旧简报与板面不一致一律暂停成员且不伪造报告 / 验收。`options.executors` 按可执行文件探测返回 `available` / `reason`，`agy` 是唯一 `mock:true` 的执行器。OpenCode 另有安全边界：没有 OS 沙箱，权限是 CLI 工具级规则；`workspace-write` / `danger-full-access` 同时需要显式 `allowUnsandboxedOpencode`（Config schema、`src/config.js`、设置页二次确认），runtime 与 executor 双重拒绝且不静默降级；`read-only` 通过 `OPENCODE_CONFIG_CONTENT` 同时注入顶层 `permissions` 与 `agents['whale-pod']` 双份 deny/allow 规则。详细接入说明见 [CLI 模式接入方案 §11](CLI-MODE-PLAN.zh.md#11-opencode-26-支持)。

## 9. 扩展点与改动清单

- **新增 Remote 端点**：同时修改 `src/remote.js`、`src/service.js`、`src/typert.js`、`lib/typert.host.js`、`lib/client.js` 的 ENDPOINTS，并跑 contract/client/remote 测试。`removeMember` 的命名约束不能忘。
- **新增配置字段**：同时覆盖 `index.js` 的 Cordis schema、`src/config.js` 规范化、Client normalize/clean/validate 和必要的 UI；验证 Host 与 Client 限制一致。
- **修改 board 协议**：先设计旧 Session 重放和 fork 行为，再调整 schema/stateVersion、delta 与投影；不能只改 TypeScript 式数据结构而忽略已有记录。
- **新增角色/模板**：修改 `src/options.js`，确认中英文 label/brief、唯一别名和规则候选演练结果；不要改变 verifier 的独立分配语义。
- **修改头像**：只改 `lib/avatar.js` / 素材后运行 `node tools/sync-avatar.mjs --write`，再用无 `--write` 命令做门禁；保持 CRLF/LF 和逐字节素材断言。
- **修改 Client**：保留 `window.__ModuleLoader__.load(...)` 外壳和纯函数标记区；离线预览与真实 Edge 用例依赖这些桩。

### 新同学最容易改错的三处

1. **把引导副本当用户命令重新注入。** `GUIDANCE_SOURCE` 必须保持 `{ kind: 'agy-swarm', form: 'notice' }`，不能改成 `user` 或 `command`，文本也不能以 `/swarm` / `/鲸群` 开头，否则会重入命令并显示成用户自己发送。
2. **只改协议镜像的一侧。** Remote 端点、typert descriptor、头像实现、Host/Client 配置校验都存在有意的镜像；漏改一侧会在加载或运行时才发现漂移。
3. **把历史 `hex` 名称当成改回多边形的许可。** 当前是一圈一人的圆形节点、3px 圆内留白和 Host 滚动；改几何、空标题行或滚动容器时，必须同时跑纯函数、真实 Edge 和全屏/紧凑边界用例。

## 10. 验证层级

| 层级 | 命令 | 能证明什么 | 不能替代什么 |
| --- | --- | --- | --- |
| 语法 | `npm run check` | Host/Client 入口可解析 | 不执行行为 |
| 主套件 | `npm test` | 协议、配置、运行内存模型、Client 纯函数和静态预览契约 | 默认跳过启用开关控制的真实 Edge 场景，计数以本次运行结果为准 |
| 真实 Edge | `SWARM_PREVIEW_BROWSER_TEST=1 npm test`；也可按 `TESTING.md` 单跑浏览器文件 | 真实渲染、滚动、回放、全屏、圆形节点、设置失败态与右栏布局 | fake Remote 不证明真实 Host、Provider 或持久化 |
| 异机验收 | 按 `TESTING.md` | 真实 DSH RC/Alpha、模型、profile、重开恢复和 GUI 操作 | 必须由实际目标环境执行并记录版本与结果 |

发布包以 `package.json files[]` 为准：除运行时和头像外，当前还包含 `README.md`、`TESTING.md`、`CHANGELOG.md`、`docs/images/` 与 `docs/功能TODO.md`。`test/`、`tools/` 和其余开发文档不随 tgz 提供，须从源码检出运行；用 `npm pack --dry-run --ignore-scripts --json` 复核当次实际内容。发布 SOP 和当前未完成项见 [HANDOFF.zh.md](HANDOFF.zh.md)。
