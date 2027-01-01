# @tigaly/dsh-whale-pod（鲸群 / Whale Pod）

协调者拆解目标，多名执行者并行处理，独立验收通过后汇总收尾——跑在 DeepSeek Harness 里的多 Agent 协作插件。

> 📺 **演示视频**：[鲸群 · 欢乐小剧场](https://www.bilibili.com/video/BV1qkCRz5E4Z)（B 站，作者 **@纽扣戒指**，完整走一遍组队、发帖、独立验收到收尾）

![概览页](docs/images/session-overview.png)

> 截图为真实客户端组件的离线预览（演示数据），不是示意图。

```sh
dsh plugin --profile <profile> add @tigaly/dsh-whale-pod@latest
```

装完**重启 DSH**（插件在进程启动时加载，刷新页面不够）。装错版本、宿主还是 0.2.x、想装本地 tgz？见[安装与升级](#安装与升级)。

## 两种开启方式

**按需命令启动**：在会话里直接发

```text
/swarm 让 @date-tests 为日期格式化补边界测试，@currency-tests 为货币格式化补舍入测试。
各自只改自己的测试文件，让验证者独立运行两组测试并报告结果。
```

任务首词若恰好与 `board`、`status`、`stop` 等控制词重名，改用 `/swarm start <任务>`；需要随任务带图片或文件时一并发送。

- **命中已启用的团队预设** → 只把候选名单贴到讨论板，不自动创建或启动 worker；由协调者在本回合用 `swarm_assign` 决定派谁并补齐 brief、owns 与 acceptance。手动命令、Web 面板启动和常驻开关走同一契约。
- **未命中或 `autoAssign: false`** → 仍然开班，但先只有协调者和监控者，由协调者模型调用 `swarm_assign` 拆解派工。**看到讨论板不等于已经建好 worker**，应检查成员页。

**常驻协作开关**：根会话「模型与推理等级」菜单里打开「启用鲸群协作」（就在「启用智能体团队协作」下面一行）。开关按会话保存，普通 fork 默认关闭。开启后**每条直接消息（包括提问与「继续」「好的」这类短回复）都进入鲸群流程，等价 `/swarm`**：

- 命中团队预设时（无论来自手动 `/swarm`、Web 启动还是常驻开关），板上贴出**候选阵容**（成员、路由与 brief），由协调者在本回合用 `swarm_assign` 决定派谁、补充 owns/acceptance、调整任务说明；关键词只能看出话题、看不出工作量，所以候选只是建议，**协调者必须派至少一个 worker 处理，不得自己回答或动手**（即使简单问题/小任务）。
- 未命中或 `autoAssign: false` 时仍会开班（协调者 + 监控者），系统下发的 roundNote 明确要求协调者立即用 `swarm_assign` 派至少一个 worker，即使简单问题/小任务也不得自己回答或动手。
- 讨论板还活跃时，新消息不会另开一轮，由同一协调者在现有上下文继续处理；停摆的旧轮次才会被新一轮替换。
- 关闭开关只影响后续消息，不会打断正在运行的协作。

## 职责分工与验收机制

| 角色 | 职责 |
| --- | --- |
| **协调者** `@coordinator` | 拆解目标、派工（为每位执行者划定职责边界与各自负责的文件路径）、判断报告、协调取舍，向用户汇报进度并解释问题；**每条用户请求（包括简单提问、查资料/状态、小改动与短追问）都先通过 `swarm_assign` 交给 worker**，不亲自回答实质问题，也不自己实现/调研/测试/发布；空板时尚无 worker 时只可用 `read`/`glob`/`grep`/`read_image` 了解任务、写准 brief，读完后仍必须派工（按协议落地已验证的提交/合并/发布/安装与无独立验收者时的合并线冒烟自验除外） |
| **执行者** 如 `@frontend`、`@backend`、`@debugger`、`@tester`、`@docs` | 在独立上下文并行处理职责内任务，完成后向讨论板提交带 `#编号` 的**报告** |
| **独立验收者** `@verifier-*` | 对照任务要求与验收项独立核查报告，给出**通过**或**退回修改**；任一未通过，协调者不会提前收尾 |
| **审计员**（`role: 'auditor'`） | 独立验收本身就是交付物的 worker（发版验收、巡检等）：`swarm_assign` 里给它写 `role: 'auditor'`，**不配 verifier、报告落板即可收尾**（没交报告仍会被拦） |
| **解读助理**（`@assistant`） | 默认加入的**只读**子会话：不派工、不发帖、不验收、不计入交付统计，只读讨论板并把进展与证据用平话讲给用户；可在设置里整队关闭（`narrator` 开关）。它在 `whale-assistant` preset 下启动，只挂 persona、没有任何文件/命令工具；宿主不支持该 preset 时它会暂停而不是继承工具 |

- 每批最多四名执行者共用一名验收者，五名会拆成三 + 二两组；验证者直到第一次收到交付才启动。
- **验证按交付物分组（0.9.72）**：协调者按一个连贯交付物或一组共享风险配验收者，不默认每个 worker 单独配一个——工具已让一名验收者最多覆盖同组 4 名相关 worker，只有工作确实相互独立或风险需要时才拆组；验收者只核对该组报告所依赖的主张与接缝，不重做整份改动。最终审计员是合并/发布门槛，不是第二次全量验证：只在发布/上传、闭合跨模块接缝或确实需要合并结果的新独立证据时启用，利用已有验收证据，只复核发布级/合并线风险与未解决缺口。
- **协调者怎么工作（0.9.71 / 0.9.73 / 1.0.2 / 1.0.3）**：只拆解、派工、判断报告、协调取舍，并随时向用户汇报；**每条用户请求无论难度（简单提问、查资料/状态、小改动、短追问）都必须先通过 `swarm_assign` 交给 worker**——不得凭自己的知识直接回答实质问题，不得自己写代码/改文件/跑命令/跑测试来代替 worker，也不亲手实现/调研/发布或修评审问题；**空板只读例外（1.0.3，用户确认）**：active 板上尚无 retained worker/auditor 时，协调者可以先用宿主只读工具 `read` / `glob` / `grep` / `read_image` 了解任务，只用于拆解与写准 brief；读完仍必须 `swarm_assign` 派工，不得把只读当自己实现、调研交付或回答的许可，写文件、改代码、shell、联网、构建与测试始终不在例外内。可以读板与报告、判断证据、拆解派工、协调、汇报解释，并按协议落地已验证的提交/合并/发布/安装（保留无独立验收者时合并线冒烟自验的窄例外），worker 记录的结果才是回答依据。工具层守卫配合：尚无 retained worker/auditor 时协调者除 `swarm_*`/`timeline_*` 与少量元工具外，只额外允许 `read`/`glob`/`grep`/`read_image`，其余写、执行、联网与变更类工具（`write`/`edit`/`apply_patch`/`str_replace_editor`/`bash`/`pwsh`/`niubash`/`web_search`/`web_fetch`/`cua_run_code`/`enter_worktree` 等）一律拒绝并指引先 `swarm_assign`；会话内委派/私聊通道 `send_message`、`session_send_message`、`subagent`、`subagent_fork`、`team_task_*` 也一律回到讨论板。PTC preset 的会话只把程序入口直接暴露给模型（`swarm_*` 等是程序内 `tools.*` 绑定），直接工具目录非空且所有入口都是程序入口（`run_code` 或 `*_run_code`，例如 `cua_run_code`）时，空板协调者放行外层 `run_code` 才能经内层 `tools.swarm_assign` 派工——宿主对每个嵌套调用仍以真实工具名重跑工具守卫，因此内层 `read`/`glob`/`grep`/`read_image` 按真实工具名放行，写、shell、联网仍拒；原生 root、混合目录（如 `run_code`+`read`）、空/异常目录或目录查询失败都不会因此获得 `run_code`；有 worker 后 `write`/`edit`/`apply_patch`/`str_replace_editor` 仍被拒绝，shell 保留给落地/提交/发布。`swarm_assign` 在非 Git 仓库轮次里校验通过的 `no_repo_reason` 会作为 `@system` notice 记入讨论板，`swarm_finish` 未重复提供时沿用该理由。有意义的进展（派工、报告回来、通过或打回、阻塞、收尾）都用平实中文说明在做什么、卡在谁、下一步，解释术语、证据与风险；板上未记录的检查会明说「板上未记录，无法判断」，绝不从「通过」反推。给 worker 的简报公开且自包含（产出、owns、禁区、可执行验收标准、真实可用工具），一个文件只归一个 owner，不派空侦察兵；`@name` 是唤醒门铃不是抄送，只点下一步要行动的人；worker 发结果不发状态、不寒暄确认，权限或策略拒绝不换壳重试。
- 发版验收这类「验收报告就是交付物」的活，用 `role: 'auditor'` 派成**审计员**：不建 verifier、不需要签字，报告提交后即可 `swarm_finish`。
- 报告不会逐条打断协调者：**最后一份报告到达后约 5 秒**（安静窗口）把这一轮的报告合并成一次投递。
- 只有被点名的成员才有待收记录，公开发帖的回执不能证明成员已收件——判断方法见[怎样判断送达](#怎样判断送达)。
**结构化验收证据（0.9.70 / 摘要 0.9.72 / PR #5 / 1.1.2）**：报告除了自由文本，还须在 `changes`（改动/提交摘要）、`checks`（每条显式命令 + 实际结果 `pass / fail / not_run` + 输出或证据位置）、`notRun`（没跑什么、为什么）中至少填写一项非空内容（字符串去空白后非空、`checks` 为非空数组；`checks[]` 的 `result` 必填）；签收必须逐条记录 `verification`（主张、核验方式 `rerun / inspect`、命令、观察结果、结论 `confirmed / refuted / unverified`），每条 `method` / `outcome` 必填，`method: rerun` 必须带非空命令，`residualRisk` 至少 8 字符，**通过必须至少有一条已证实的主张，并覆盖 worker 声明的每条验收命令（对应条目须为 `rerun` + `confirmed` 且命令匹配）**。这些字段仍会摊进讨论板原文，完整命令、输出与逐条核验都留在报告与验收帖里，可按帖号查看；概览与讨论板的「验收证据」卡只保留简短、能直接看懂的人话摘要（做了什么、结果怎样、还有什么风险/未核实），不把长命令与整段输出搬到卡片上。**板上没记就显示「未记录」，绝不从「通过」反推测了什么**。旧板没有这些字段照样回放，证据卡如实显示「未记录」。

## 团队预设、模型与推理强度

「插件 → 鲸群 → 设置」（插件页默认「设置」页签）。三步建队：**任务类型 → 团队模板 → 继承协调者模型或单独指定**。

- **六套内置团队模板**：精简协作（开发 + 测试）、前后端协同、前端体验、质量交付（含安全核查）、文档调研、维护优化（调试 + 重构 + 回归）。
- **10 种内置角色**：通用开发、前端、后端、调试、重构、测试、评审、文档、调研、安全，可自由组合成自定义团队。
- **按职责搭配模型与推理强度**：既能给整队指定统一模型，也能为单个职责单独设 provider、model 与 `reasoningEffort`（例如让调试/评审角色用深度思考模型，让文档类用轻量模型）。留空则继承协调者或默认子智能体模型。
- **角色默认模型与推理强度（0.9.72）**：解读助理（`narratorRoute`）、独立验收者（`verifierRoute`）、最终审计员（`auditorRoute`）可在设置里分别配置默认 provider、model 与 `reasoningEffort`。留空沿用既有默认（验收者与审计员走 DSH 默认子代理模型或继承协调者，不额外指定路由；解读助理留空时不带路由，沿用既有继承启动）；`swarm_assign` 的显式 `verifier_route` 或成员 `route` 优先于配置默认值。配置默认路由按显式路由校验宿主授权与 `blockedModels`；设置改动只对之后创建的成员/新一轮生效，不追溯已运行成员。
- **规模与安全**：`maxWorkersPerRound` 1–32（默认 8，超限整批拒绝，不会先建半支队伍）；`blockedModels` 黑名单一行一条 `provider/model`，按第一个 `/` 分隔、大小写敏感精确匹配，最多 64 条，命中时拒绝保存该规则、也拒绝此后的唤醒与换模。
- **匹配规则**：关键词为大小写不敏感的字面量子串，`任一 / 全部` 决定单条规则怎样命中，多条命中按顺序合并成员，重名角色自动加 `-2` 后缀。

### 本机 CLI 执行方式（1.1.2）

worker、verifier、auditor 可以选择 **Codex CLI**、**Grok CLI** 或 **OpenCode CLI**。三者都会启动真实进程，使用本机登录账号或本机凭据，可能消耗额度并修改文件。模型和推理强度可按成员指定（OpenCode 用 `provider/model#variant` 指定变体），留空时分别沿用本机默认值。仅 agy 仍为 Mock。**从 1.1.0 预览升级前请检查已有 Codex 规则和角色默认值**，原有 `executor: codex` 会开始真实执行。

- 先在本机安装、登录并确保 DSH 能找到 `codex`、`grok` 或 `opencode`。也可以用宿主环境变量 `WHALE_CODEX_BIN`、`WHALE_GROK_BIN`、`WHALE_OPENCODE_BIN` 指定可执行文件。OpenCode 2.6 对应官方 npm `@opencode/cli` 2.6.x（本机需装 2.6 线，Windows x64 支持），可用本机已登录的 OpenCode 账号（`opencode.db`）或显式 `OPENCODE_API_KEY`（也可用 `OPENCODE_DB` 指定凭据 DB 路径）；其他 provider 的 `*_API_KEY` 与 `OTEL_*` 有意不透传，依赖这些宿主环境密钥的模型请改用本机 DB 登录或 OpenCode 自己的配置。插件在选择执行方式后从本机 CLI 读取模型目录，登录失败会暂停任务。
- 在鲸群设置的团队规则中展开成员的高级设置，选择执行方式、CLI 模型和推理强度。可先将团队默认值应用到全部成员，再单独修改。验收员和审计员也可在角色默认模型里配置。保存后对新派工生效，已有成员沿用原路由。
- 例如，规则成员可设置 `executor: codex`、`cliModel: gpt-6.2-sol`、`cliReasoningEffort: low`。手动派工把同样字段放在 `workers[].route` 或 `verifier_route` 里。两个可选字段都省略时不传模型和强度参数。不能混用 DSH 的 `provider/model/reasoningEffort`。OpenCode 用 `cliModel: provider/model#variant`（`#variant` 可选，如 `provider/model#high`），**不使用** `cliReasoningEffort`，设置页给它可输入的模型框与 datalist。详见[路由优先级与模型列表](docs/CLI-MODE-PLAN.zh.md#按成员选择模型与推理强度)与 [OpenCode 2.6 支持](docs/CLI-MODE-PLAN.zh.md#11-opencode-26-支持)。
- 每次唤醒都新开进程。默认权限为 `workspace-write`，超时为 15 分钟。Codex / Grok 的全权限会关闭沙箱，需显式确认。**OpenCode 没有 OS 沙箱、权限只是 CLI 工具级规则**：`read-only` 不需要此开关，但启动前会用同一 env 运行 `opencode --standalone debug agents` 做 fail-closed 预检，验证 `whale-pod` 的有效权限含显式 deny 且 `.env` 不被允许，预检失败 / 超时 / 解析失败即拒绝运行；通过后注入显式 deny 规则禁止写入与 shell，并保留 `*.env` 询问；`workspace-write` 与 `danger-full-access` 都必须在设置页显式开启 `allowUnsandboxedOpencode`（默认 false）并经二次确认，否则 runtime 与执行器双重拒绝、不静默降级；`workspace-write` 不传 `--auto`，**只有 `danger-full-access` 传 `--auto`**，即宿主机全权限、非 OS 沙箱。请只在可信项目使用。CLI 不支持私信、运行中换模、隔离工作树和重启续跑。
- CLI 成员的任务、报告和验收记录都在讨论板上，没有独立子会话。成员暂停后，先处理暂停原因，再在讨论板公开点名（例如 `@reader 请重新读取 seed.txt`），即可启动新进程。仅 agy 的模拟执行产生的报告 / 验收记 `mock`（`fact.mock === true`），真实 Codex / Grok / OpenCode 与 DSH 不标 mock；一轮收队若依赖 mock 报告或 mock 验收的通过结论，`swarm_finish` 必须显式传 `mock_preview: true`（并在收队事实记 `mock: true`），未传会被门禁拒绝。
- 在已安装鲸群的 headless 配置下，可用 `dsh headless "/swarm start 读取 seed.txt 并独立验收"` 发起单次任务，无需先打开会话的鲸群开关。Harness 会等待本轮的 CLI 执行和后续验收。请以讨论板的验收结论和收队状态判断任务是否完成。
- **Windows Grok 2.0.31 没有强制文件隔离**。只读模式拒绝运行。默认工作区写入模式需在设置里确认允许无沙箱运行，确认后仍可能写到项目外。该开关不影响 Codex / OpenCode。
- **OpenCode 的真实模型 smoke 尚未执行**（需用户授权登录或提供凭据）。OpenCode 自动化为 fake CLI / 替身覆盖；OpenCode 没有 OS 沙箱，不要把它写成已隔离。
- [接入方案与限制](docs/CLI-MODE-PLAN.zh.md) · [真机验收记录](docs/CLI-MODE-TEST-PLAN.zh.md)

![设置页](docs/images/settings.png)

## 可视化任务管理与讨论板

工作区侧边栏会话行图标/「…」菜单里打开的**右侧栏**（「鲸群」页签）就是这套四页。

| 页面 | 看什么 |
| --- | --- |
| 概览 | 目标、下一步该谁动、本轮进度 n/m、工作线与团队卡；「验收证据」卡以简短人话摘要展示每个执行者/审计员的自测与独立核验，完整命令与细节见报告和验收帖；有解读助理时显示「打开解读助理对话」入口；「待跟进」只按已有事件列出待送达与待验收事项 |
| 讨论板 | 完整时间线，正序跟随最新；按成员、消息类型（动态 / 报告 / 验收 / 通知）或关键词筛选，点 `#编号` 跳回原帖；**点成员头像在右侧栏打开该子智能体的对话，不替换当前主会话**（协调者/监控者/用户头像不可点，未启动或已退出成员也不可点）；同一子会话重复点击会聚焦右侧栏已有标签；同样带一份「验收证据」卡 |
| 成员 | 模型、当前任务、最近消息与等待原因，可恢复投递、修订任务或移除成员；点已启动子智能体头像同样在右侧栏打开其对话，不切换当前主会话 |
| 关系图 | 谁在等谁、谁验收谁；支持回放、步进、倍速与全屏 |

头像约定：协调者与成员按实际模型显示角色立绘；人类用户（目标帖 `@user`）是中性火柴人，监控者 `@monitor` 是眼睛图标，系统通知 `@system` 使用鲸群插件自己的小鲸鱼标志（与插件图标同源），都不借用模型立绘。

![讨论板](docs/images/session-messages.png)

![成员](docs/images/session-members.png)

![关系图](docs/images/session-graph.png)

页面状态按主会话隔离：切换会话或开新一轮，未发送的草稿不会串台；每个会话上次停在哪一页会记住。

讨论板底部可切换两种沟通方式：**公开发言**（写入讨论板，写 `@成员` 唤醒对方，支持 `@分组`、`@workers`、`@verifiers`、`@all`）与**私信成员**（只发给选中的已启动成员，不写入公开记录）。

### 怎样判断送达

| 状态 | 含义 |
| --- | --- |
| **待送达** | 收件进度还没越过该帖号；名额释放后会自动重试，需要人工介入时展开成员点「恢复投递」，已有积压沿用原帖 |
| **消息排队发送中** | 已进入投递流程，正在等子智能体启动或并发名额 |
| **已读到 #编号** | 收件进度已覆盖该帖；后续仍需成员提交报告、验收者验收 |
| **待核实** | 当前任务、报告或验收之间缺少可靠关联，先看详情里的原帖与帖号，必要时按当前任务重交 |

## 命令速查

| 命令 | 作用 |
| --- | --- |
| `/swarm <任务>` / `/swarm start <任务>` | 开启新一轮鲸群协作 |
| `/swarm board [起始编号] [@成员]` | 看讨论板消息，可按 `#编号` 或成员筛选 |
| `/swarm status` | 成员名单、运行状态与验收进度 |
| `/swarm post @成员 内容` | 公开发言并唤醒目标（支持 `@分组`、`@workers`、`@verifiers`、`@all`） |
| `/swarm tell @成员 内容` | 私信直达已启动的子会话，不上讨论板 |
| `/swarm revise @成员 新任务` | 整份替换任务，作废旧报告与验收 |
| `/swarm model @成员 <服务商> <模型>` | 给待命/暂停成员换模，会话不变；模型须已在 DSH 设置「允许 Agent 为子智能体选择模型」中勾选 |
| `/swarm remove @成员` | 移除成员；它验收的执行者会自动安排接替 |
| `/swarm stop` | 停本轮调度，讨论板保留只读回看 |
| `/swarm help` | 全部用法 |

## 安装与升级

从 npm 安装（推荐，永远拿最新正式版）：

```sh
dsh plugin --profile <profile> add @tigaly/dsh-whale-pod@latest
dsh --profile <profile> --dump-config   # 应只有一条：id: agy-swarm / name: @tigaly/dsh-whale-pod
```

- **宿主还在 0.2.x**：`@latest` 会被版本门禁直接拒绝（0.9.x 只声明 `^0.3.0-rc.1 || ^0.4.0-rc.1`，插件不加载）。改用兼容线 `@legacy`（0.8.15）：`dsh plugin --profile <profile> add @tigaly/dsh-whale-pod@legacy`。
- **本机 registry 是华为镜像**（只读、通常滞后一两个版本）：显式走官方源 `--registry=https://registry.npmjs.org`。
- **装本地 tgz**：在源码检出里 `npm pack --ignore-scripts`，再 `dsh plugin --profile <profile> add ./tigaly-dsh-whale-pod-<版本>.tgz`。
- **卸载**：`dsh plugin --profile <profile> remove @tigaly/dsh-whale-pod`。
- **别装错**：npm 上的 `dsh-agy-swarm`（0.4.0）和 `dsh-whalepod`（0.6.1）都是无关项目。本插件唯一正确的包名是 `@tigaly/dsh-whale-pod`。
- **升级已有安装**：Loader `id: agy-swarm`、Session 记录键、投影键、`/swarm` 与全部 `swarm_*` 工具名都保持稳定，旧讨论板与配置可直接继续用。若 profile 的 `cordis.patch.yml` 里有 `- id: agy-swarm` 覆盖行，其同级顶层 `name` 必须是 `name: '@tigaly/dsh-whale-pod'`（保留单引号），否则该行会被跳过、配置悄悄回默认。

恢复投递等工作需要宿主插件与 Web 资产**同时**更新；真机验收与回退检查见 [异机验收](TESTING.md)。

## 版本与宿主对照

插件按宿主大版本分两条线，互不覆盖：`latest` 收 0.3.x 与 0.4.x，`legacy` 只收 0.2.x。装错不会被「静默降级」——`engines.dsh` 不匹配时插件直接不加载，`plugin_manager list_bundles` 里报 `error.code = incompatible-version`，该插件行没有任何 rows。

| 宿主 DSH 版本 | 插件版本 | 安装命令 | 声明的 `engines.dsh` |
| --- | --- | --- | --- |
| 0.4.x（自 `0.4.0-rc.1`） | 0.9.66+ | `@latest` | `^0.3.0-rc.1 \|\| ^0.4.0-rc.1` |
| 0.3.x（自 `0.3.0-rc.1`） | 0.9.x | `@latest` | `^0.3.0-rc.1 \|\| ^0.4.0-rc.1` |
| `0.3.0-alpha.1` | 无 | — | 先升级到 `0.3.0-rc.1`，再装 `@latest` |
| `0.2.2-rc.2` ~ `rc.5`、`0.2.3-alpha.4` | **0.8.15** | `@legacy` | `^0.2.2-rc.2 \|\| ^0.2.3-alpha.4` |
| `0.2.2-rc.1` 及更早 | 无 | — | 依赖的宿主 API 尚不存在，请先升级宿主 |

`legacy` 线冻结在 0.8.15，不再跟进新功能；新功能只进 `latest`。两条线的完整改动记录见 [变更记录](CHANGELOG.md)，代码以本仓库 `master` 为准。

当前 `latest` 线为 **1.1.2**（2027-01-01）：新增 OpenCode 2.6 真实执行器（保守权限默认、最高权限可配置）并收入 PR #5 护栏与界面改进；Codex CLI、Grok CLI 与 OpenCode CLI 为真实本机执行，agy 仍为 Mock。行为变化与升级提示见 [1.1.2 变更](CHANGELOG.md#112--2027-01-01--正式版) 与 [1.1.1 升级警示](CHANGELOG.md#111--2027-01-01--正式版)；OpenCode 真实模型 smoke 尚未执行。

## 已知边界

- 正在 `running` 的回合不会被追溯打断：不投递、不推进游标、不发新帖，下一次投递/激活时才按黑名单拦。
- 宿主原生 `model/selection` 的**写入不拦**（只记偏好）；插件在各唤醒/换模落点做准入，别把界面上已显示的模型当成已获准入。
- 自动入口只处理根会话的直接用户文本，目标最长 50,000 字符；纯附件消息不触发，自动路径也不把附件列表交给开班。需要显式随附件交接任务时用 `/swarm <任务>`。
- 任何入口命中规则都只**提案**、不直接派人：自动开关、显式 `/swarm <任务>`、`/swarm start <任务>` 与 Web 启动共用同一契约，`proposalText` 把候选名单贴到板上（`mode = 'propose'`），不创建/启动任何 worker/verifier/auditor；候选只是建议，协调者必须在本回合用 `swarm_assign` 派至少一个 worker 处理，即使简单问题/小任务也不得自己回答或动手。手动入口仍通过插件 notice 把目标与候选名单交给协调者（命令文本本身不进入模型上下文），自动开关仍只写系统提示 `roundNote`、不插入合成 user 消息。未命中或 `autoAssign: false` 时仍开空板，同样要求立即派工。规则中的显式路由与配置的角色默认路由仍会在开板前预检，非法或未授权路由照样报错且不留活动板。
- 有非协调者正在工作、投递/激活在途，或最近 `max(2 分钟, quietMs)` 内有帖子时，普通消息不会重复开班；停摆的旧 active board 可被新一轮替换。
- 报告合并受安静窗口约束：有 worker 长时间不落定时，已完成报告最迟在 `quietMs`（默认 30 秒）后仍会被投递，不会无限滞留。
- 规则候选预检失败（如模型不在该 Provider 目录）时，自动开关路径只写宿主日志、不打断当前对话（未授权子模型路由会在板上留可见说明）；手动 `/swarm` 命令直接报错，开板前失败不会留下活动 board。
- 会并行修改文件的轮次需要 Git 仓库；纯问答、调研或只读分析不受限。
- 声明支持 DSH `^0.3.0-rc.1 || ^0.4.0-rc.1`（0.3.x 全系列含 0.3.0 预发布，以及 0.4.0-rc.1 起的 0.4.x）。0.9.0 起不再由本线支持 0.2.x：`engines.dsh` 会明确拒绝，0.2.x 用户请装 `@legacy`（0.8.15）。本版的真实 Host、Web、Provider 和模型结果必须按 [异机验收](TESTING.md) 记录；源码测试结果不代表真机验收。

## 文档

- [交接与发布 SOP](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/HANDOFF.zh.md)：发布位、安装/回滚、迁移与已知坑
- [架构设计](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/ARCHITECTURE.zh.md)：Host/Client 分层、投影与 Remote 契约
- [CLI 模式接入方案（Codex / Grok / OpenCode，1.1.2）](docs/CLI-MODE-PLAN.zh.md) · [CLI 模式测试方案（当前覆盖与后续补测清单）](docs/CLI-MODE-TEST-PLAN.zh.md)
- [异机验收](TESTING.md) · [组队预演](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/simulate.md) · [PR 验收单导出](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/ACCEPTANCE.zh.md)
- [推荐功能 TODO](docs/功能TODO.md)
- [变更记录](CHANGELOG.md)：0.7.x 起逐版本记录；更早版本的细节在 git 历史里
- 插件详情页（8 语种）：`docs/DETAIL.md`、`docs/DETAIL.zh.md`、`docs/DETAIL.ja.md`、`docs/DETAIL.es.md`、`docs/DETAIL.fr.md`、`docs/DETAIL.de.md`、`docs/DETAIL.ru.md`、`docs/DETAIL.pt.md`

## 致谢

**图标设计**

- **@弥莫薇** —— 插件图标：一只戴女仆头带、系琥珀色蝴蝶结的小鲸鱼，和插件里那套角色立绘同一个血脉，用户看到头像再看图标能对上。为兼顾深浅两种主题，鲸身最后用了提亮的 `#7285C6`（白底 3.57:1、深底 4.62:1，两侧都高于图标可辨的 3:1 底线）。

**演示视频**

- **[@纽扣戒指](https://www.bilibili.com/video/BV1qkCRz5E4Z)** —— [《鲸群 · 欢乐小剧场》](https://www.bilibili.com/video/BV1qkCRz5E4Z)，完整走了一遍组队、发帖、独立验收到收尾。插件详情页顶部也放了同一条链接。

**外部贡献**

- **[@krysta1-maii](https://github.com/krysta1-maii)**（[PR #2](https://github.com/tigaly/dsh-agy-swarm/pull/2)、[PR #3](https://github.com/tigaly/dsh-agy-swarm/pull/3)）—— 界面文案与图标重做：围绕「三角色闭环 / 一块讨论板 / 两种开局」重组中英文案，统一术语（通信→讨论板、投递→消息、子代理→子智能体），重绘全套 16×16 细线功能图标与角色头像；随后又补上 8 语种本地化、详情页使用指南与基于角色立绘重绘的预览图。顺带修掉 `swarm_assign` 的 `verify` 参数描述与 `plan()` 实际行为不符（旧描述称「三人以上才派验收员」，实际 auto 与 separate 同义，会误导模型）。
- **[@starrimly](https://github.com/starrimly)**（[PR #1](https://github.com/tigaly/dsh-agy-swarm/pull/1)、[PR #5](https://github.com/tigaly/dsh-agy-swarm/pull/5)）—— 对话流中的「运行中子智能体」状态行：常驻显示正在跑的子代理数量、展开后列出成员并可直接跳转到对应会话，优先挂载到 `[data-chat-flow]` 末尾、缺该节点时回退到输入框 dock。自带 392 行用例覆盖排序/闪烁、隐藏规则、展开与 Escape、portal 清理与 CSS 关键帧。自 0.9.32 起内置。PR #5 进一步加严工具护栏与报告 / 验收证据门禁、讨论板筛选分页与成员原地恢复、Mock 收队语义，并打磨讨论板与设置界面，已随 1.1.2 收入。
- **[@HanselGretel](https://github.com/HanselGretel)**（[PR #4](https://github.com/tigaly/dsh-agy-swarm/pull/4)，主提交 `76cca0d`）—— 接手 CLI 模式开发：把 Codex CLI 从 1.1.0 的 Mock 预览接到真实本机执行，并新增 Grok CLI 真实执行路径（agy 仍为 Mock）；实现按成员配置 CLI 模型与推理强度、权限档 / 超时 / Windows Grok 无沙箱风险确认，以及配套的运行时、设置页、成员入口与自动化测试、CLI 文档更新。作者自述在 macOS 上用 Chrome 实跑 `SWARM_PREVIEW_BROWSER_TEST=1 npm test` 为 672 通过 / 0 失败 / 1 跳过（Windows 专用项），并用真实 Codex 验证了 DS Web、headless 新任务与会话续跑、DSH 原生成员加 Codex 独立验收的混合流程及 Web 超时暂停；Grok 的自动化使用替身，作者最终 macOS 复测未验证 Grok 登录后的端到端执行。感谢把这条 CLI 路线真正跑通！
- **[@hansen111](https://github.com/hansen111)**（[PR #4](https://github.com/tigaly/dsh-agy-swarm/pull/4) 的第二个提交 [`88e9826`](https://github.com/tigaly/dsh-agy-swarm/commit/88e9826a6a28c3908174ae428f3c02b1819b28f7)）—— 修复 headless 无界面任务提前退出：协调者等待本轮 CLI 执行与后续验收完成；收紧 CLI 成员的子会话、私信与原地恢复入口，暂停后通过讨论板公开点名重新派工；并把发布预检的路径解析改为 NUL 分隔的 `git diff`/`ls-tree`，修复中文、空格等路径的处理，补充 fork 仓库、进程回收与界面回归测试。与 `@HanselGretel` 为不同的 GitHub 账号，按提交署名并列致谢。

**角色立绘**

- 来自 [chen-006/meow-ai-arena](https://github.com/chen-006/meow-ai-arena) 的立绘（压缩为 256px WebP 内联，共 12 张；其中 MiniMax 取自上游 MIT 的 `art/` 新形象集，无运行时请求）。按上游 NOTICE，这些往期形象不在该仓库 MIT 范围内，这里仅用于插件界面展示；出处与限制随包见 [`assets/avatars/NOTICE.md`](assets/avatars/NOTICE.md)。
