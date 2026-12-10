# Whale Pod 0.7.8 代码审查与迭代计划

**交接决定：建议先发布一轮正确性修复，再扩展团队模板和图形界面。** 当前实现最需要解决的是三种用户能遇到的错误：开启协作后首个模型步骤没有派工能力，旧页面上的操作影响了新一轮，已经失效的交付仍在面板上显示“通过”。其中最后一项是展示错误，宿主的 `finish()` 在当前报告未通过时仍会拒绝结束。

**审核对象**为 2026-12-10 收到的 `dsh-agy-swarm-master`，清单版本 `0.7.8`。下文的相对路径和行号以该目录为根。快照含 65 个文件，没有 Git 元数据，不能把旧交接文档里的提交号当成本次基线。按相对路径排序，对每项的「路径、NUL、文件 SHA-256 十六进制、换行」串联后求 SHA-256，结果为 `434c6516bbcff4be27d04f12badf3ce0b296e97938c56c5e8afa20f684af9b2a`。

**证据范围**：已检查 Host、Web Client、会话投影、自动组队、RPC、安装脚本及对应测试，并对照清单指定的 DSH `0.2.2-rc.5` 和 `0.2.3-alpha.4`。本机用 Node 24.13.1 对 40 个 JS/MJS 文件执行了 `node --check`，全部可解析。五个导出目标存在，bundle 的 YAML 插入项与包名匹配，两份 Host Typert 文件逐字节一致，头像同步脚本只读检查通过。未安装或启动 DSH，未重跑模型、Edge 或项目测试套件。CHANGELOG 的“143 项全绿”是原作者记录；以下用例交由迭代代理在测试机执行。

值得保留的设计有三处：按真实会话树和成员角色再次检查工具执行权限；将公开消息和成员游标写入主会话；让独立验证者引用具体报告帖号。后面的修复尽量沿用这些约束。

## 一、发布前优先修复

### 1. 自动协作首步拿不到本轮策略，未命中规则时可能根本不派工〔P1〕

**位置**：`index.js:162–165`、`src/auto.js:77–108`、`src/runtime.js:115–130,134–168,371–378`、`src/tools.js:21–24,103–110`。

**触发与后果**：新主会话打开自动协作，收到一条普通用户消息。插件看到 `user/message` 后再异步开板；但两版宿主都先捕获本步骤的工具、组装系统提示，然后才写该消息记录。RC 首步无需看到 `swarm_assign`；两版首步均可能缺本轮协调策略。无规则匹配时，只有协调者和监控，监控又明确跳过空队；若模型直接答完，就没有下一步来补派工。有规则命中时，也可能出现协调者按普通任务动手、子会话同时开工。另一个确定问题是手动派工成功后，原来“只有协调者和监控，请派工”的 `roundNotes` 仍会进入后续系统提示。[RC 步骤顺序](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/core/agent-loop/src/agent.ts) · [Alpha 步骤顺序](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/core/agent-loop/src/agent.ts)

**修法**：把“本会话启用了协作”与“本轮已经有板”分开。前者在模型步骤准备前就可由 mode 投影读到，用它为主会话预置最小的协调策略和派工入口；普通会话和子会话仍按角色分流。把本条已认领输入的准备操作做成可等待的 `ensureRound`，以宿主已有的用户消息身份去重。原子选定目标、规则及轮次，开板和登记简报先于派工工具执行，所有入口共用同一份准备结果。可在已确认接纳消息的步骤边界准备轮次，但须牢记两版的 `agent/pre-step` 本身也晚于此次工具／提示捕获，单纯改监听事件仍不能修好。若某版本只能在后一步交接，要显式保证一次插件来源的续步并向用户说明其请求成本。用板上的有效 worker 和建队来源生成协调说明，取消长期保存的“空队”文本。

**验收**：捕获真实请求的系统片段及可调用工具。分别测试规则命中、无匹配、开关关闭、一个模型步骤即结束。开启时第一条可执行协调请求必须拥有相应策略／入口；命中时只生成一组人，无匹配时能实际派工。派工后再组装系统提示及冷恢复，均不得继续要求重复建队。每例恰好一条真实用户输入。现有 `test/mode.test.js:89–101` 直接等待 `maybeStart`，未模拟宿主先组装请求的顺序。

### 2. Alpha 忽略工具注册的角色条件〔P1，兼容性〕

**位置**：`src/tools.js:14–25`、`index.js:146–151`、`package.json` 的 `engines.dsh`。RC 支持 `register(definition, { when })`，Alpha 的实现是 `register(tool)`。JavaScript 允许多传参数，因此 Alpha 会把七个工具注册到当前公共作用域，普通会话、worker 和 verifier 的模型请求可能看到不适用的工具。执行时的 `rt.require` 仍能拒绝越权调用；实际问题是声明泄漏、无效调用和额外提示成本，不能据此断定已经绕过权限。[RC 注册器](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/core/tools/src/index.ts) · [Alpha 原生 Agent Teams 的做法](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/team/tool-agent-team/src/index.ts)

**修法**：封装一层工具可见性适配。RC 保留 `when`；Alpha 参照原生 Teams 将定义放入 `AgentToolRegistry`，按 Agent 调用 `set(agent, names)` 后 `ctx.tools.include(registry)`。在插件加载、会话创建／恢复、mode 或 board 变化、成员移除及结束时同步；角色判定函数两版共享。按宿主能力或已验证版本选择实现，避免用 JS 函数参数个数猜 API。执行端二次校验继续保留。

**验收**：同一套用例在两个宿主**读取模型实际获得的工具集合**。普通主会话没有 swarm 工具；显式开启但尚未建队时仅有第 1 项约定的入口；worker 不获得 `swarm_review` 或 `swarm_finish`，verifier 不获得 `swarm_report`；退役／关板后撤回。只数七次 `register` 或只测执行拒绝，都不能证明声明正确。

### 3. 静默超时会覆盖待处理工作，迟到的启动还能污染下一轮〔P1〕

**位置**：`src/auto.js:27–34,77–105`、`src/runtime.js:93–106,134–168,417–448`、`src/remote.js:172–179`。

**两个独立触发条件**：

- 活动板上的执行者因配额暂停、等待人工答复、等待容量或待复核。超过 `max(120 秒, quietMs)` 后，若没有成员标为 working，用户发送“继续上一项”。`open()` 直接追加新 `open`，没有先为旧板记终止、清理在途投递或保留继续原板的操作。旧日志还在，当前板却变了。`test/auto.test.js:5–35` 的 fixture 本身就含未完成 worker，却把旧板判死写成预期。
- 启动 A 等待路由目录或 `publish/flush` 时，用户关闭自动模式、停止 A 或开始 B。预检和发布后的检查主要看启动者的 signal。旧调用仍可能开板、把 A 的 `followup` 注入主会话、覆盖按 root ID 存的 B 轮说明，或返回 B 的快照当作 A 的启动结果。

**修法**：引入由根会话实例拥有的启动代次和 AbortController；模式关闭取消尚未提交的自动启动，已提交的活动板仍由 stop 管理。停止、切轮、detach 和卸载使旧代次失效；每个产生副作用的 await 之后重验活根、代次、board ID 与 phase，返回本次板的结果。让静默只触发提示。待投递、待验收、暂停或有在途操作的板须能继续；若要换轮，提供显式“结束旧轮并新建”，先记录旧轮终止原因、取消或隔离旧副作用，再开新板。

**验收**：使用可手动释放的 Promise，分别挂住目录查询、flush、子会话接纳；插入 mode off、stop、stop→B 后再释放。旧调用不得新增板、消息或 B 轮状态变更。用可控时钟将暂停／待审板推进 121 秒，发普通补充后仍是原板；显式换轮只生成一次旧轮终止记录。无需真的等待两分钟。

### 4. Web 写操作只有 sessionId，旧窗口可能停止或修改新轮〔P1〕

**位置**：`lib/client.js:2947–2966,3042–3045`、`src/remote.js:38–53,114–165`。Web 发送 `{sessionId, ...args}`，Host 的 `active(sessionId)` 总取当下最新板。A 的停止确认仍在屏幕上，另一窗口已结束 A 并在同一会话开启 B；此时到达的 A 停止请求会关闭 B。复用的成员别名对改简报、移除和定向消息也有相同问题。主会话身份校验正确，仍无法区分两轮。

**修法**：给所有针对已有板的写端点携带 `expectedBoardId`；涉及成员时携带不可复用的 `memberId`，别名仅做展示。Host 在写入或调用子会话前核对，在等待后仍要重验。陈旧请求返回约定的 `STALE_BOARD` 结果，保留未发送草稿并提示刷新；旧客户端缺代次时拒绝危险操作。启动和会话级 mode 开关分别按启动代次和会话身份建模。Client 的异步完成回调也须核对发起时的 session/board，以免迟到回执清掉新草稿或覆盖错误提示。

**验收**：两个窗口同时看 A。窗口 1 停止并开启 B，复用同名 worker；延迟窗口 2 的 stop、revise、removeMember、tell、post 后送达。B 仍 active，成员、收件箱与帖子均不变；只在旧请求上得到可辨认的过期响应。

### 5. Web 给执行者私信漏传宿主要求的取消信号〔P1〕

**位置**：`src/remote.js:122–139`、`src/service.js:15–26`、`src/typert.js:46–55`；正确的同功能对照在 `index.js:106–116`。Web 调用 `subagents.prompt(request)`；两个宿主的签名均为 `prompt(request, signal)`，底层会调用 `options.signal.throwIfAborted()`。发往协调者走公开定向帖分支，正常并不能验证给 worker 或 verifier 私信也正常。[RC 实现](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/subagent/subagent/src/manager.ts) · [Alpha 接口](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/subagent/subagent/src/index.ts) · [Gateway 取消参数约定](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/api/gateway/README.md)

**修法和验收**：通过 Typert 的取消参数元数据或调用实例的 invocation signal，将宿主信号沿 Service → Remote → `subagents.prompt` 透传，信号不放进 JSON。同步更新描述符副本、Client 合约和严格签名的桩。给活跃及休眠的已启动 worker 各发一次，两者均只收一条，公开板无私信正文；接纳前取消须能中止投递。另测给 coordinator 定向发言仍是公开帖。将同一规则用于 Remote.start 的路由预检和 modelInfo（后者读取了不允许作为业务参数传入的 `args.signal`）。

### 6. 显式路由授权与强度校验混在一起〔P1〕

**位置**：`src/runtime.js:171–184,333–342`、`src/tools.js:43–51,133–153`、`index.js:168–178`、`test/runtime-route.test.js:7–17`。

**可判定的两例**：父路由为同一 Flash 模型、强度为 max，没有记录 allowlist。规则显式选同一模型的 low 时，当前实现拒绝整组；相反，若有 allowlist 且明确排除父模型，显式传入和父配置完全相同的三元组却在读策略前直接返回。上游按 provider/model 决定**显式**选择权限，effort 再单独校验。隐式继承父路由应走继承语义。[官方路由判定](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/subagent/tool-subagent/src/model-selection.ts)

**修法和验收**：提取三个独立操作：区分继承与显式选择、按来源和宿主策略授权、校验模型参数。只有授权完成才可跳过重复的参数预检。统一规则建队和 `swarm_assign` 对 effort 的传递；冷恢复和 `model/selection` 更新对比完整选择，避免仅强度变化被漏记。测试无表同模型改强度、有表排除父路由、非法强度、完全继承、手动与自动建队同样的模型选择、冷恢复前后实际请求与板上字段一致。拒绝用例不得提前写板或启动任何成员。

## 二、验收真实性与发布工程

| 编号 | 问题与证据 | 改法与验收 |
| --- | --- | --- |
| 7 · P1 宿主验收版本 | `src/board.js:195–199,221–241` 的 revise 清掉旧报告号，review 能拒绝旧帖号；但 report 只要 evidence。旧执行步骤在新简报尚未送到时提交结果，照样得到一个新的“当前”报告号，可能拿着旧成果走完新验收。 | 给分工引入 `briefRevision`（或稳定简报帖号）。派工与修订明确给出版本；report 必须提供自己实际接到的版本，Host 原子比对；review 同时核对简报版本、报告号和指定验证者。在 revise 后注入迟到的旧报告，必须拒收且 current report 为空；新版本报告通过后才允许 finish。 |
| 8 · P2 Web 的通过数、简报和回放 | `lib/client.js:812–841,1065,3050–3052` 用最新可匹配的 review 正文包含 `[pass]` 判通过，没要求该评审对应当前报告。比如 `#3 pass → revise → 新报告待审`，概览仍可显示完成；revise 写成 post，初始 brief 也会继续显示。证据正文提及另一名成员或引用 `[pass]` 也会影响解析。 | 实时视图使用 Host 的 `brief/report/verdict`；回放使用带 `workerId/briefRevision/reportNo/verdict` 的结构化历史事件。旧日志按受限前缀和帖号解析，歧义标“无法还原”。覆盖 pass→revise、通过后重报、changes 正文引用 pass、证据提及其他成员四例，逐帖对照概览、关系图和宿主 finish。 |
| 9 · P2 投递回执可能报错人或报早了 | `lib/client.js:2852–2862` 从响应快照最后一帖推断本次收件人；`src/remote.js:114–132` 在 await 后返回整板。并发另一帖或故障 notice 能抢占末尾；`src/runtime.js:259–262` 遇容量限制先返回，写板成功也不能证明宿主收件箱已接纳。 | 在同步提交边界生成小回执 `{boardId, postNo, recipients, status}`。显示“已登板／等待容量／收件箱已接纳”，最后一种需有对应成员游标或宿主 receipt，不能暗示已读。测试两条并发发帖、容量满、私信、无人被提及。可顺便移除 mutation 对完整 board 的 clone。 |
| 10 · P2 Alpha 紧凑面板不显示 | `lib/client.js:3222–3225` 给独立标签页提供了 label，给 Alpha 的 `conversation.session.panel.section` 没有。该版面板会报告并过滤无标题分区。独立鲸群页仍是可用入口。[Alpha 分区投影](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/client/ui-session-panel/src/client/sections.ts) | 在 Alpha 分区注册中增加本地化 label，保留 RC 的独立 footer 注册。验收实际宿主的分区列表含该 ID 和标题，且打开后能看到板的最新帖子；仅断言调用了 register 不足。 |
| 11 · P1 发布可复现性与回滚 | `TESTING.md:62–66` 要求 npm ci，本快照没有 npm 锁文件。`tools/test-loader.mjs:20–39` 总是改写宿主包的解析起点，缺少候选路径时还会使用不存在的硬编码位置。`index.js:2–4` 直接导入 Cordis 和 Schemastery，清单未声明这两个宿主 peer，源码链接安装取决于目录布局。`tools/install-local.sh:34–64` 直接搬动模块目录、改 manifest，没有同步 bundle 列表与锁文件；中途失败没有自动恢复，打印的回滚命令也不恢复旧 spec。 | 在真实源库补交与 manifest 匹配的锁文件。分清离线单测与真宿主契约测试；前者用项目依赖或显式桩，后者显式指定并校验 runtime URL、版本及存在性，找不到时清楚报错。按两版实际依赖范围声明宿主共享 peer。安装脚本改为调用官方 `dsh plugin --profile … add <tgz>`，记录旧 spec 与组合，回滚通过相同入口恢复。用空白 profile 和已装旧版 profile 分别做安装、升级、失败、回退和重启，检查 dump-config 中的实际行、锁文件和已加载版本。[插件安装契约](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/docs/user/develop/basic/publish.md) |

**协议迁移**：第 4、7、8、9 项会改变写接口或持久化字段，宜使用同一份契约。先让新读端能解释 v1 记录，再启用新写端；把旧历史、普通 fork、活跃板升级和冷恢复加入回归。当前 `src/board.js:38–74` 只承认 delta version 1，不认识的当前板记录会使其停止。若升级使用 v2，要说明旧版不能继续写该活跃板，回滚前先完成或停止新轮并保留日志；若采用 v1 可选字段，仍须核对 checkpoint 的 stateVersion 和回放等价性。旧 Web 页缺必要版本字段时应提示刷新，不能把它当作“操作当前轮”。

**两条发布细节**：RC 宿主清单使用 Cordis `~4.1.0` 和 Schemastery `~3.19.0`，Alpha 使用 `~4.2.0-alpha.3` 和 `~3.20.0-alpha.3`。按两版各自的宿主实例验证源码链接安装和 tgz 安装；不要为了让一侧单测通过而在插件内捆绑第二份 Cordis。同时把公开交接说明中混用的 0.7.2 提交、0.7.8 安装状态和更早测试统计改为分版本记录。[RC 清单](https://registry.npmjs.org/@deepseek-ai/dsh/0.2.2-rc.5) · [Alpha 清单](https://registry.npmjs.org/@deepseek-ai/dsh/0.2.3-alpha.4)

## 三、下一版的执行顺序

以下可直接拆成合并请求。优先级 P1 表示影响核心协作、权限选择或安全发布；P2 表示结果呈现或可用性问题。

| 顺序 | 负责人任务 | 完成定义 |
| --- | --- | --- |
| PR 1　建立复现基线 | 先处理 11 的依赖、锁文件与 loader。在干净源码检出上记录提交、Node、实际加载的宿主版本、打包清单和每组测试的 pass/fail/skip。 | RC 用满足其要求的 Node，Alpha 使用 24.x ≥24.22.3 或 ≥26.13.1。新代理不需要前一台机器的盘符。记录真实宿主和桩的区别；不把仓库旧提交的结果搬进新发布说明。 |
| PR 2　修首轮与宿主适配 | 一起处理 1、2，先加“宿主首包捕获”失败用例，再实现共享角色判定与两版适配。5 和 10 可并行作为独立小补丁。 | RC、Alpha 各跑自动／手动路径和实际工具可见性矩阵；Web 私信在两个目标版可取消，Alpha 紧凑分区可见。 |
| PR 3　保护在途任务 | 一起处理 3、4、6。让每个异步副作用都属于明确轮次，实际模型调用走统一授权。 | 用延迟 Promise 和虚拟时钟验证 stop、卸载、换板、关模式、配额暂停与换模；旧请求不能改变新轮，拒绝路由零启动。 |
| PR 4　对齐报告、回放与回执 | 处理 7–9，交付向后兼容的记录读取、客户端与 Host 共用的验收语义和小回执。 | 先让每一条失效序列在 Host 测试可复现，再对 Web 全部相应视图做断言。用旧日志回放验证原帖号、归属和最终状态。 |
| RC 放行 | 完成 11 的安装与回滚演练。在每个目标宿主用两个真实 worker、一个 verifier 走一轮：一人通过，另一人返工；停止／重启后恢复原子会话，再通过并结束。 | 包 hash、组合配置、首包工具名、实际 route/effort、简报版本和验收帖号能互相对应。保留失败和跳过项。若某宿主版本未达标，收窄兼容声明或明确标为实验。 |

**建议交接的失效序列**：一条首发用户消息、一个延迟目录请求、一条晚到的 stop、一份迟到的旧报告、一次容量满、一份旧日志。这六种夹具比继续增加“函数名仍出现在源码里”的断言更能发现回归。`test/apply.test.js` 的 Host 桩没有重现真实工具捕获时机，`test/remote.test.js` 的 prompt 桩未要求 signal，`test/whale-ui.test.mjs:185–190` 检查的是源代码模式；保留这些快速检查，在其外增加行为断言。

## 四、正确性修复之后值得发展的方向

1. **把“这一轮花了多少、为什么还在等”直接展示给协调者。** 先以本轮 ID 统计计划／已接纳／等待容量／暂停的成员数、报告返工次数、重投帖号，以及从派工到通过的耗时。额度仅展示宿主可归属的 usage，缺失值标未知。第二步再提供可选的每轮成员预算和可解释的规则命中预览，覆盖自动和手动派工；DSH 自身的并发上限继续生效。这样单模型用户也可以选择两名有明确分工的执行者，避免多条规则叠加后到结算才看到代价。
2. **按长板规模优化，再决定是否拆存储。** `pending()` 每次扫描全量帖子，`deliver()` 又对成员逐个调用；`src/board.js:75–89` 投影保存完整历史，Web 还为多个成员重复过滤帖子。先在异机用 4／16／32 名成员、100／1,000／10,000 帖测一次发帖的扫描量、RPC 字节数、投影延迟和打开面板耗时。先做不改变协议的优化（按游标定位后缀、按成员缓存关联、仅回小回执），再根据数据决定分页或增量投影。验收同时要求还原同一块板和同一帖号，不能通过裁掉未读历史换取指标。
3. **把可独立演进的部分拆成可测试模块。** `lib/client.js` 约 510 KB，混有内联头像、设置表单、进度计算、RPC 和渲染。优先抽出报告／简报的纯选择器和版本化 RPC 契约，保留宿主需要的单文件构建出口。资产同步和预览用例已有价值，继续作为发布门禁。对外发布前统一 README 与头像说明的授权表述；在可公开核验的再分发范围不明时，准备已有矢量兜底的发行方案。开发机路径和内网发布步骤移到私有运维文档。
4. **补实机验证，而不推定故障。** 当前 RPC root 检查验证会话树归属；DSH Gateway 还会按权限策略解析资源，缺少显式注解不能单独证明越权。测试机应分别用 owner、仅获某会话权限的非 owner 验证 config/saveConfig 与各 session 写操作的允许／拒绝结果。另测 `sessions.flush()` 返回 false 或抛错：`src/remote.js:175–179` 已先保存内存投影，UI 应区分“当前已生效”和“持久化已确认”，重启后的状态须有交代。[Gateway 资源解析](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/api/gateway/README.md)

恢复验证还应覆盖一个具体窗口：`src/runtime.js:235–257` 等待 flush 后才投递，但并未检查其布尔结果。RC 的 false 意味着没有持久化监听器参与；即使返回 true，收件箱接纳与游标记账也分属两次操作。建议区分“仅内存模式”和“已确认可恢复模式”，保留稳定的帖号作为重复投递标识。在接纳后、游标提交前模拟掉电，验收时允许相同帖号重投，要求报告与验收不能重复结算。将该用例加入 PR 3 和 RC 放行，不承诺跨会话恰好一次投递。[RC flush 返回值契约](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/core/session/src/index.ts)

**给接手代理的第一步**：从 PR 1 的干净检出复现开始，同时为第 1 项记录首个模型请求、为第 4 项写一个“双窗口旧 stop 不得关闭新轮”的确定性用例。这两份证据可以最快验证后续修复是否真正保护了用户的工作。
pi/gateway/README.md)

恢复验证还应覆盖一个具体窗口：`src/runtime.js:235–257` 等待 flush 后才投递，但并未检查其布尔结果。RC 的 false 意味着没有持久化监听器参与；即使返回 true，收件箱接纳与游标记账也分属两次操作。建议区分“仅内存模式”和“已确认可恢复模式”，保留稳定的帖号作为重复投递标识。在接纳后、游标提交前模拟掉电，验收时允许相同帖号重投，要求报告与验收不能重复结算。将该用例加入 PR 3 和 RC 放行，不承诺跨会话恰好一次投递。[RC flush 返回值契约](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/core/session/src/index.ts)

**给接手代理的第一步**：从 PR 1 的干净检出复现开始，同时为第 1 项记录首个模型请求、为第 4 项写一个“双窗口旧 stop 不得关闭新轮”的确定性用例。这两份证据可以最快验证后续修复是否真正保护了�