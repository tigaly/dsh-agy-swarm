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

- **命中已启用的团队预设** → 直接按预设阵容建队并派活。
- **未命中或 `autoAssign: false`** → 仍然开班，但先只有协调者和监控者，由协调者模型调用 `swarm_assign` 拆解派工。**看到讨论板不等于已经建好 worker**，应检查成员页。

**常驻协作开关**：根会话「模型与推理等级」菜单里打开「启用鲸群协作」（就在「启用智能体团队协作」下面一行）。开关按会话保存，普通 fork 默认关闭。开启后直接发消息即自动开班：

- 命中团队预设时，**把候选阵容推荐给协调者**，由它在同一回合决定派不派、派谁、要不要改任务说明——关键词只能看出话题，看不出工作量。
- 日常提问、以及讨论板已有进展时回「继续」「好的」这类短确认，不会误开新一轮。
- 关闭开关不会打断正在运行的协作。

## 职责分工与验收机制

| 角色 | 职责 |
| --- | --- |
| **协调者** `@coordinator` | 拆解目标、派工（为每位执行者划定职责边界与各自负责的文件路径）、收尾时做跨模块核对与汇总 |
| **执行者** 如 `@frontend`、`@backend`、`@debugger`、`@tester`、`@docs` | 在独立上下文并行处理职责内任务，完成后向讨论板提交带 `#编号` 的**报告** |
| **独立验收者** `@verifier-*` | 对照任务要求与验收项独立核查报告，给出**通过**或**退回修改**；任一未通过，协调者不会提前收尾 |

- 每批最多四名执行者共用一名验收者，五名会拆成三 + 二两组；验证者直到第一次收到交付才启动。
- 报告不会逐条打断协调者：**最后一份报告到达后约 5 秒**（安静窗口）把这一轮的报告合并成一次投递。
- 只有被点名的成员才有待收记录，公开发帖的回执不能证明成员已收件——判断方法见[怎样判断送达](#怎样判断送达)。

## 团队预设、模型与推理强度

「账号菜单 → 设置 → 鲸群」。三步建队：**任务类型 → 团队模板 → 继承协调者模型或单独指定**。

- **六套内置团队模板**：精简协作（开发 + 测试）、前后端协同、前端体验、质量交付（含安全核查）、文档调研、维护优化（调试 + 重构 + 回归）。
- **10 种内置角色**：通用开发、前端、后端、调试、重构、测试、评审、文档、调研、安全，可自由组合成自定义团队。
- **按职责搭配模型与推理强度**：既能给整队指定统一模型，也能为单个职责单独设 provider、model 与 `reasoningEffort`（例如让调试/评审角色用深度思考模型，让文档类用轻量模型）。留空则继承协调者或默认子智能体模型。
- **规模与安全**：`maxWorkersPerRound` 1–32（默认 8，超限整批拒绝，不会先建半支队伍）；`blockedModels` 黑名单一行一条 `provider/model`，按第一个 `/` 分隔、大小写敏感精确匹配，最多 64 条，命中时拒绝保存该规则、也拒绝此后的唤醒与换模。
- **匹配规则**：关键词为大小写不敏感的字面量子串，`任一 / 全部` 决定单条规则怎样命中，多条命中按顺序合并成员，重名角色自动加 `-2` 后缀。

![设置页](docs/images/settings.png)

## 可视化任务管理与讨论板

会话上方的「鲸群」页签、或工作区侧边栏会话行图标/「…」菜单里打开的**右侧栏**，都是同一套四页。

| 页面 | 看什么 |
| --- | --- |
| 概览 | 目标、下一步该谁动、本轮进度 n/m、工作线与团队卡；「待跟进」只按已有事件列出待送达与待验收事项 |
| 讨论板 | 完整时间线，正序跟随最新；按成员或关键词筛选，点 `#编号` 跳回原帖；**点成员头像直接打开该子智能体的对话**（协调者/监控者除外） |
| 成员 | 模型、当前任务、最近消息与等待原因，可恢复投递、修订任务或移除成员 |
| 关系图 | 谁在等谁、谁验收谁；支持回放、步进、倍速与全屏 |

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

- **宿主还在 0.2.x**：`@latest` 会被版本门禁直接拒绝（0.9.0 起只声明 `^0.3.0-rc.1`，插件不加载）。改用兼容线 `@legacy`（0.8.15）：`dsh plugin --profile <profile> add @tigaly/dsh-whale-pod@legacy`。
- **本机 registry 是华为镜像**（只读、通常滞后一两个版本）：显式走官方源 `--registry=https://registry.npmjs.org`。
- **装本地 tgz**：在源码检出里 `npm pack --ignore-scripts`，再 `dsh plugin --profile <profile> add ./tigaly-dsh-whale-pod-<版本>.tgz`。
- **卸载**：`dsh plugin --profile <profile> remove @tigaly/dsh-whale-pod`。
- **别装错**：npm 上的 `dsh-agy-swarm`（0.4.0）和 `dsh-whalepod`（0.6.1）都是无关项目。本插件唯一正确的包名是 `@tigaly/dsh-whale-pod`。
- **从 0.7.13 及更早升级**：Loader `id: agy-swarm`、Session 记录键、投影键、`/swarm`、7 个 `swarm_*` 工具都没变，旧讨论板与配置直接可用。若 profile 的 `cordis.patch.yml` 里有 `- id: agy-swarm` 覆盖行，它同级的顶层 `name` 要一起改成 `name: '@tigaly/dsh-whale-pod'`（单引号保留），否则该行会被跳过、配置悄悄回默认。

恢复投递等工作需要宿主插件与 Web 资产**同时**更新；真机验收与回退检查见 [异机验收](TESTING.md)。

## 版本与宿主对照

插件按宿主大版本分两条线，互不覆盖：`latest` 只收 0.3.x，`legacy` 只收 0.2.x。装错不会被「静默降级」——`engines.dsh` 不匹配时插件直接不加载，`plugin_manager list_bundles` 里报 `error.code = incompatible-version`，该插件行没有任何 rows。

| 宿主 DSH 版本 | 插件版本 | 安装命令 | 声明的 `engines.dsh` |
| --- | --- | --- | --- |
| 0.3.x（自 `0.3.0-rc.1`） | 0.9.x | `@latest` | `^0.3.0-rc.1` |
| `0.3.0-alpha.1` | 无 | — | 先升级到 `0.3.0-rc.1`，再装 `@latest` |
| `0.2.2-rc.2` ~ `rc.5`、`0.2.3-alpha.4` | **0.8.15** | `@legacy` | `^0.2.2-rc.2 \|\| ^0.2.3-alpha.4` |
| `0.2.2-rc.1` 及更早 | 无 | — | 见下 |

`legacy` 线冻结在 0.8.15：只修 isolated worker 的工具名，运行时其余部分与 0.8.14 一致，不再跟进新功能。新功能只进 `latest`。源码在分支 `legacy/0.2`（自 `v0.8.14` 起），GitHub 上的 `v0.8.15` Release 不是 Latest。

### 为什么 `0.2.2-rc.1` 没有可装版本

不是门禁写保守了，是插件在它上面真的起不来。worker 启动路径要调 `ctx.subagents.rootOf()` 与 `ctx.subagents.resolveName()`，这两个方法在 `@deepseek-ai/dsh-subagent@0.2.2-rc.1` 里不存在，`0.2.2-rc.2` 才出现。逐个下发比对过同一批包：`dsh-session-projection` 的 `sessionProjections` 在 rc.1 已经有了，`dsh-tools` 的 `defineTool`、`dsh-session` 的 `appendPluginRecord` 也没有变，所以拦路的只有 subagent 这一处。因此下界定在 `0.2.2-rc.2`。

### 0.8.15 修了什么

`isolated: true` 的 worker 之前固定指向 `create_worktree`；该工具在 DSH `0.2.2-rc.4` 并入了 `enter_worktree`，于是 0.8.14 在它自己声明的 `0.2.2-rc.5` / `0.2.3-alpha.4` 上直接报「Enable DSH's worktree bundle」而不肯开工。0.8.15 改成按宿主实际存在的名字探测（`enter_worktree` 优先，退回 `create_worktree`），工具描述、成员初始提示、`beforeCheckout` 白名单与 guard 文案都跟着解析结果走。

## 已知边界

- 正在 `running` 的回合不会被追溯打断：不投递、不推进游标、不发新帖，下一次投递/激活时才按黑名单拦。
- 宿主原生 `model/selection` 的**写入不拦**（只记偏好）；插件在各唤醒/换模落点做准入，别把界面上已显示的模型当成已获准入。
- 自动入口只处理根会话的直接用户文本，目标最长 50,000 字符；纯附件消息不触发，自动路径也不把附件列表交给开班。需要显式随附件交接任务时用 `/swarm <任务>`。
- 自动路径命中规则只**提案**、不直接派人；关键词看不出问句与工作量，派工由协调者当回合判断。显式 `/swarm <任务>` 不受影响。
- 有非协调者正在工作、投递/激活在途，或最近 `max(2 分钟, quietMs)` 内有帖子时，普通消息不会重复开班；停摆的旧 active board 可被新一轮替换。
- 报告合并受安静窗口约束：有 worker 长时间不落定时，已完成报告最迟在 `quietMs`（默认 30 秒）后仍会被投递，不会无限滞留。
- 自动建队失败（如模型不在该 Provider 目录）只写宿主日志，不打断当前对话。
- 会并行修改文件的轮次需要 Git 仓库；纯问答、调研或只读分析不受限。
- 声明支持 DSH `^0.3.0-rc.1`（0.3.x 全系列，含 0.3.0 预发布）。0.9.0 起不再由本线支持 0.2.x：`engines.dsh` 会明确拒绝，0.2.x 用户请装 `@legacy`（0.8.15）。本版的真实 Host、Web、Provider 和模型结果必须按 [异机验收](TESTING.md) 记录；源码测试结果不代表真机验收。

## 文档

- [交接与发布 SOP](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/HANDOFF.zh.md)：发布位、安装/回滚、迁移与已知坑
- [架构设计](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/ARCHITECTURE.zh.md)：Host/Client 分层、投影与 Remote 契约
- [异机验收](TESTING.md) · [组队预演](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/simulate.md) · [PR 验收单导出](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/ACCEPTANCE.zh.md)
- [推荐功能 TODO](docs/功能TODO.md)
- [变更记录](CHANGELOG.md)：0.7.x 起逐版本记录；更早版本的细节在 git 历史里
- 插件详情页（8 语种）：`docs/DETAIL.md`、`docs/DETAIL.zh.md`、`docs/DETAIL.ja.md`、`docs/DETAIL.es.md`、`docs/DETAIL.fr.md`、`docs/DETAIL.de.md`、`docs/DETAIL.ru.md`、`docs/DETAIL.pt.md`

## 致谢

**演示视频**

- **[@纽扣戒指](https://www.bilibili.com/video/BV1qkCRz5E4Z)** —— [《鲸群 · 欢乐小剧场》](https://www.bilibili.com/video/BV1qkCRz5E4Z)，完整走了一遍组队、发帖、独立验收到收尾。插件详情页顶部也放了同一条链接。

**外部贡献**

- **[@krysta1-maii](https://github.com/krysta1-maii)**（[PR #2](https://github.com/tigaly/dsh-agy-swarm/pull/2)、[PR #3](https://github.com/tigaly/dsh-agy-swarm/pull/3)）—— 界面文案与图标重做：围绕「三角色闭环 / 一块讨论板 / 两种开局」重组中英文案，统一术语（通信→讨论板、投递→消息、子代理→子智能体），重绘全套 16×16 细线功能图标与角色头像；随后又补上 8 语种本地化、详情页使用指南与基于角色立绘重绘的预览图。顺带修掉 `swarm_assign` 的 `verify` 参数描述与 `plan()` 实际行为不符（旧描述称「三人以上才派验收员」，实际 auto 与 separate 同义，会误导模型）。
- **[@starrimly](https://github.com/starrimly)**（[PR #1](https://github.com/tigaly/dsh-agy-swarm/pull/1)）—— 对话流中的「运行中子智能体」状态行：常驻显示正在跑的子代理数量、展开后列出成员并可直接跳转到对应会话，优先挂载到 `[data-chat-flow]` 末尾、缺该节点时回退到输入框 dock。自带 392 行用例覆盖排序/闪烁、隐藏规则、展开与 Escape、portal 清理与 CSS 关键帧。自 0.9.32 起内置。

**角色立绘**

- 来自 [chen-006/meow-ai-arena](https://github.com/chen-006/meow-ai-arena) 的立绘（压缩为 256px WebP 内联，共 12 张；其中 MiniMax 取自上游 MIT 的 `art/` 新形象集，无运行时请求）。按上游 NOTICE，这些往期形象不在该仓库 MIT 范围内，这里仅用于插件界面展示；出处与限制随包见 [`assets/avatars/NOTICE.md`](assets/avatars/NOTICE.md)。
