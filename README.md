# @tigaly/dsh-whale-pod（鲸群 / Whale Pod）

在 DSH 项目会话输入 `/swarm <任务>`，当前会话就成为协调者。执行者在各自的 DSH 子会话里并行工作，通过公开消息板交流。每份交付都交给另一名验证者，协调者收到全部通过结论后才能调用 `swarm_finish` 收尾。

## 在目标机器安装

> **别装错（npm 同名包）：** npm 上的 `dsh-agy-swarm@0.4.0` 是维护者 **higekibaka** 的无关项目，不是鲸群；它的工具名是 `swarm_wait` / `manage_task`，右栏使用 `kind=swarm`。鲸群 **0.8.0 起的 npm 包名是 `@tigaly/dsh-whale-pod`**，另外 `dsh-whalepod@0.6.1`（simveit）也是无关项目。npm 判定未加 scope 的 `dsh-whale-pod` 与 `dsh-whalepod` 过于相似而拒绝发布，所以本项目使用自有 scope；不要根据 GitHub 仓库或源码目录的历史 slug 判断 npm 包身份。

使用已配置模型、可以正常对话的 DSH Web profile。将发布包复制到目标机器，在包所在目录执行下列命令，然后重新打开对应的 DSH 会话。插件和浏览器入口均随包提供，安装阶段无需编译。[DSH 插件打包与安装](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/docs/user/develop/basic/publish.zh.md)

### 本地 tgz（当前可用）

```sh
dsh plugin --profile web add ./tigaly-dsh-whale-pod-0.8.1.tgz
dsh --profile web --dump-config
dsh --profile web
```

### npm

npm 包名是 `@tigaly/dsh-whale-pod`，按精确版本安装；如果 registry 上还没有该版本，就改用上面的本地 tgz：

```sh
dsh plugin --profile web add @tigaly/dsh-whale-pod@0.8.1
dsh --profile web --dump-config
dsh --profile web
```

配置输出中只能有一个鲸群插件条目，且应为 `id: agy-swarm` / `name: @tigaly/dsh-whale-pod`。Loader 的 **`id: agy-swarm` 不变，npm 包名改为 `@tigaly/dsh-whale-pod`**。如果已有 Web 服务在运行，使用原服务的重启入口。移除当前包时运行 `dsh plugin --profile web remove @tigaly/dsh-whale-pod`；从 0.7.13 或更早版本迁移时，必须按 [交接文档的迁移步骤](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/HANDOFF.zh.md) 同时迁移已保存 override 的顶层 `name`。迁移后不得出现 `name mismatch` / `skipping`，并应核对有效配置值没有回落；只检查 id/name 不够。

### 改名后不变的标识

以下值是为兼容已有会话和界面而冻结的 **legacy 协议/界面标识，不是 npm 包名**，不要传给 `dsh plugin add/remove`：

- Session 记录键：`plugin:dsh-agy-swarm/change` 与 `plugin:dsh-agy-swarm/mode`；
- 右侧栏标签 `id: dsh-agy-swarm`（其 `kind` 仍为 `agy-swarm`），以及 `/swarm` 命令的 `definitionId: dsh-agy-swarm`；
- Loader `id: agy-swarm`、设置页 `id: agy-swarm`、投影键 `agySwarm` / `agySwarmMode`、`/swarm` 命令和 `swarm_*` 工具名。

## 选择式配置

打开「账号菜单 → 设置 → 鲸群」。Whale Pod 是设置父导航下的独立页面，不再位于「内置插件」的标签页中。

- **鲸群自动组队**：页面顶部开关决定是否让 `/swarm <任务>` 按规则自动组队。关闭时仍保留配置，普通任务沿用协调者的 followup 行为；空规则时也可在会话的「鲸群」页手动开始。
- **三步组队**：先多选任务类型，再选择团队模板，最后从 DSH 实际目录中选择 Provider、模型和推理强度。任务类型自带匹配关键词；模板自动创建成员、角色别名和职责简报。点击「生成并添加团队」加入现有规则；相同任务与模板的重复点击或双击只会定位已有团队，主按钮变为「查看团队」，不会隐式复制规则或启动两套相同关键词的团队。
- **任务类型**：提供前端、后端、调试修复、重构优化、测试验收、文档、调研、安全八类，可多选；自动生成规则名和去重关键词。高级设置可改为「任一关键词 / 全部关键词」并维护额外自定义关键词。
- **团队与角色**：提供精简协作、前后端协同、前端体验、质量交付、文档调研、维护优化六种模板。成员卡片可通过下拉菜单添加或更换 frontend、backend、tester、reviewer、docs、researcher、security 等角色；重名角色自动使用 `frontend-2`、`reviewer-3` 等确定性别名。切换角色保留已填写的别名和职责，仅给空字段补默认值；需要恢复模板文案时使用明确的「重置为角色默认」。
- **真实模型目录**：Provider、模型、推理强度均来自 Host `llm` 服务，模型随 Provider 联动，推理强度随所选模型的 capability 更新，并保留「模型默认」。「应用到全部成员」是显式批量操作；成员路由不一致时显示多个值并等待重新选择，不会把首个成员的旧值静默套给全组。Provider 目录失败时仍显示任务、模板、已有规则和高级字段，可局部重试并保存无关修改；已保存但目录不存在的旧路由作为不可用当前值原样保留。
- **高级自定义**：规则的名称、匹配方式、自定义关键词，以及成员别名、完整职责、通信组、工作目录都收纳在详情区域。模型与推理强度在真正建队前仍由 DSH 校验。
- **模型黑名单**：`blockedModels` 一行一条 `provider/model`，最多 64 条。整体及斜杠两侧会 trim，按**第一个** `/` 分隔 provider 与 model，model 内可继续含 `/`；大小写敏感、精确相等，不支持 provider-only、前缀或通配符。例如 `gateway/moma/kimi-k3.1-pro` 只匹配 `{ provider: "gateway", model: "moma/kimi-k3.1-pro" }`，不会匹配同名模型的另一个 provider。规则中的 worker 命中时整份配置拒绝保存。已被拉黑的路由在插件所有唤醒/换模落点都会拒绝：首次激活、恢复激活、已启动成员续投递、Web 私信 `tell`、`/swarm tell`、插件换模和冷恢复选模共 7 处；投影与 live 路由任一命中即拒，不做静默替换。异步模型校验结束后会按最新配置复检，公开投递在 flush 后使用同一份最新成员快照判断并激活，避免校验期间改配置或新旧快照混用绕过策略。
- **每轮人数上限**：`maxWorkersPerRound` 是 1–32 的整数，默认 8，统计本轮未移除的 worker（含等待、暂停和已通过但尚未移除者）加上本批新增 worker；协调者、监控者和 verifier 不计入。超限整批拒绝，在写入队伍或启动任何 worker 前失败，不会先创建半支队伍。
- **保存与恢复**：保存前执行字段级校验，错误摘要可定位并自动展开对应详情。保存以请求时的快照为准；保存期间继续编辑的内容不会被旧响应覆盖。切换 zh/en 只重新本地化静态目录，不重新加载或覆盖脏草稿。切换设置栏目或关闭再打开时，模块级存储会恢复未保存的配置并显示提示，异步 config/options 响应不会覆盖它。脏草稿重置需要确认，页面卸载前会提示未保存修改；重置或完整成功保存会清除待恢复草稿。
- **可访问性与窄屏**：任务、模板、角色和路由均可键盘操作，表单错误关联 `aria-invalid` / `aria-describedby`；任务和模板在 ≤680px 改为单列，长英文在 320/375px 下换行。每批最多四名 worker 共用一名独立验证者；未显式指定验证者路由时，验证者继承协调者路由，而不是继承某个 worker 的路由。

### 旧配置迁移

旧版 `rules[].keywords` 和 `rules[].workers[]` 可直接读取，自动匹配仍只依据关键词和 workers，不依赖 UI 元数据。新版会持久化可选的 `rules[].taskTypes: string[]` 与 `rules[].workers[].role: string`，用于恢复选择状态；旧配置缺少这些字段时，页面按关键词和别名只读推断显示。缺少 `blockedModels` 时默认空列表，缺少 `maxWorkersPerRound` 时默认 8。保存后保留显式选择及自定义关键词，不要求手工迁移。

公开投递遇到正在 `running` 的当前回合时不会 retroactively 打断成员：不投递、不推进 cursor、不发新帖，等下一次投递/激活时才执行黑名单拦截；无论 waiting 还是 running，新的 `tell` 私信也都先过策略。宿主原生 UI 的 `model/selection` **写入不拦**，它只记录偏好，因此不能宣称「所有切模路径都拦截」；宿主原生对已经运行成员的即时切模不在本插件策略覆盖范围内。但上述 7 处插件唤醒/换模落点都会拒绝被拦路由，不能因为界面已显示某个模型就把它当作已获准入。

匹配是大小写不敏感的字面量子串匹配：`any` 命中任一词，`all` 要求全部词命中；多条规则命中时按顺序合并全部 worker，不支持排除词、正则、优先级或“命中后停止”。`taskTypes` 和 `role` 只恢复设置页选择，不参与运行时匹配。无命中或关闭自动组队时，只先建立协调者与监控者，再由协调者规划分工；“Whale Pod 已启动”本身不代表已经创建 worker。

## 会话里的鲸群详情

在会话上方的「对话｜轨迹｜鲸群」中选择 **鲸群**。该页按当前主会话隔离显示目标、阶段、成员角色与模型、任务简报、运行状态、待验收/已通过数量以及完整通信；支持按成员和关键词筛选、定位帖子、查看提及关系图，并可公开发帖、定向消息、修改简报、移除成员或停止本轮。切换会话或新一轮鲸群时，未发送的草稿不会串到其他会话或消息板。

工作区侧边栏的会话行提供「在右侧栏打开鲸群概览」「在右侧栏打开鲸群讨论板」两个入口：悬停会话行出现的图标按钮，以及「…」行菜单里的同名文字项。点击后会切到该会话并打开**右侧栏**的「鲸群」标签，直接在右栏里展开概览/讨论板/成员/关系图四页，不占用主区。宿主没有 `sidebarRightTabs` 服务时这些入口不会注册——宁可不出现按钮，也不留点了没反应的入口。

每个会话的上次页签保存在 `localStorage` 的 `agy-swarm:tab:<sessionId>`，重新打开右栏会回到上次那一页，存储不可用或值非法时回退概览。主区「对话｜轨迹｜鲸群」里的鲸群页仍然保留；入口与页签记忆只使用宿主既有的右侧栏/View/Session 能力与浏览器本地存储，不改 `agySwarm` / `agySwarmMode` 投影协议或 Remote 端点。

## 跑一轮 Whale Pod

```text
/swarm 让 @date-tests 为日期格式化补边界测试，@currency-tests 为货币格式化补舍入测试。各自只改自己的测试文件，让验证者独立运行两组测试并报告结果。
```

协调者给每名执行者写一份公开简报，说明负责范围、交付物和验收条件。插件先一次性登记全组成员和简报，再并行请求 DSH 创建子会话。每批最多四名执行者共用一名验证者，五名执行者会分为三人和两人两组。验证者直到第一次收到交付或被点名时才启动。

| 在会话中输入 | 结果 |
| --- | --- |
| `/swarm board` | 打开当前消息板。Web 中可切换消息、成员和带回放的提及关系图。在提供 DSH 命令输出的其他界面中显示文本。 |
| `/swarm board 12 @date-tests` | 从第 13 帖起分页查看与该成员有关的帖子。单独使用 `/swarm board @date-tests` 查看近期记录。 |
| `/swarm status` | 查看角色、模型、运行状态、负责人和交付帖的验收结论。 |
| `/swarm post @date-tests 加上闰年边界` | 发布全组可见的消息，并唤醒指定成员。也可以提及已命名的组、`@workers`、`@verifiers` 或 `@all`。 |
| `/swarm revise @date-tests 只负责闰年边界，交付测试文件和运行结果` | 用完整的新简报替换原任务，作废此前的交付和验收结论。 |
| `/swarm tell @date-tests 请说明所用测试夹具` | 通过 DSH 用户消息接口直达已启动的子会话。消息正文出现在子会话以及本次命令记录中，消息板不转发正文。 |
| `/swarm model @verifier <provider-id> <model-id>` | 为等待或暂停的成员选择 DSH 提供商已列出的模型，继续使用原子会话。 |
| `/swarm remove @date-tests` | 停止该成员接收本队消息并中断其工作。移除仍负责执行者的验证者时，插件会安排接替者。 |
| `/swarm stop` | 停止本轮调度，取消在途投递并中断本轮执行者。消息板保留供回看。 |
| `/swarm help` | 显示命令用法。任务文本恰好以控制词开头时，可用 `/swarm start <完整任务>`。 |

成员列表中的 `@date-tests` 是本轮别名。原生 DSH 子会话带有同名标签和唯一后缀，可以从 DSH 自带的子代理列表打开记录、处理审批或继续对话。实际调用的提供商、模型和权限来自当前 DSH 环境。[DSH 子代理界面](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.2.2-rc.5/packages/client/ui-subagent)

## 不用 /swarm：鲸群自动协作

根会话的**模型与推理等级**菜单里，紧跟 DSH 自带的「启用智能体团队协作」多了一行**启用鲸群协作**。开关按会话保存为 legacy 记录键 `plugin:dsh-agy-swarm/mode`（不是 npm 包名），重开同一个会话仍然有效；新会话默认关闭，fork 出来的会话也默认关闭。

开启后不需要再输入 `/swarm`：在该会话里正常发一条消息，Host 就用这条消息的文本作为目标自动开一轮鲸群，走的仍是 `/swarm <任务>` 的同一条路径（规则匹配、路由校验、协调者引导语完全一致）。因此：

- 已经有进行中的鲸群时不会重复建队；这一轮结束后，下一条消息才会开新一轮。
- 手动 `/swarm <任务>` 仍然可用，也可以用来在自动建队之外显式指定目标。
- 关闭开关只停用自动开班，正在进行的鲸群照常运行。
- 子会话里的消息不会触发自动建队；`/swarm board`、`/swarm status` 等控制词也不会被当成目标。
- 超过 5 万字符的消息只记一条宿主告警，不会开班；这与 Remote 端点的目标长度上限一致。

自动建队失败（例如匹配到的模型不在该 Provider 目录里）只在宿主日志里告警，不改变会话本身的对话流程。

## 开发文档

- [架构设计](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/ARCHITECTURE.zh.md)：Host/Client 分层、Session 投影、投递与验收状态机、Remote 契约和图形不变量。
- [交接与发布 SOP](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/HANDOFF.zh.md)：当前发布位、安装/回滚、GitHub/Confluence 发布、已知坑和未完成项。
- [异机验收](TESTING.md) · [离线 UI 预览](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/preview.md) · [头像素材说明](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/avatars-zh.md)。
- [组队预演](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/simulate.md) · [PR 验收单导出](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/ACCEPTANCE.zh.md)：只读配置预演、board JSON 输入契约、稳定 Markdown 输出与各自限制。

## 实现与官方接口

截至 2026-12-07，`@deepseek-ai/dsh` 的 npm `latest` 与 `next` 都指向 `0.2.2-rc.5`，`alpha` 指向 `0.2.3-alpha.4`。清单中的 `engines.dsh` 精确列出这两版。RC 宿主要求 Node ≥24.9.0，Alpha 宿主要求 Node 24.x ≥24.22.3 或 ≥26.13.1。[npm 分发标签](https://registry.npmjs.org/-/package/@deepseek-ai/dsh/dist-tags) · [RC 发布](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.2-rc.5) · [Alpha 发布](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.4)

| Whale Pod 行为 | 插件如何在 DSH 中实现 |
| --- | --- |
| 当前会话协调，具名成员独立工作 | `ctx.commands.register` 接入 `/swarm`。`ctx.tools.register` 按调用者角色开放工具。`subagents.startActivation` 选择 `spawn`，传递固定子会话 ID、简报、目录和宿主深度限制。 |
| 公开通信，按提及唤醒 | 帖子先写入协调者的 Session，再由 `subagents.sendMessage` 投递。正在工作的成员在后续步骤接收，休眠成员沿原子会话恢复。各收件人有独立的已投递游标。 |
| 验证、返工与收尾 | `swarm_report` 把交付帖发给指定验证者。`swarm_review` 要求提供准确帖号和独立检查证据。`changes` 唤醒原作者，`pass` 通知协调者。复核者不能替其他复核者签收，过期帖号会被拒绝。 |
| 等待和停滞监控 | `@monitor` 是事件驱动的监控角色。全员空闲且目标仍开放时，它在 `quietMs`（默认 30 秒）后向协调者发一次提醒。等待和计时本身不调用模型，同一次停滞不会反复提醒。模型故障会将成员标为暂停，定向新消息或换模可以继续。 |
| 共用或隔离工作区 | 默认沿用协调者目录；`swarm_assign` 的 `cwd` 可指定已经存在的工作副本。启用宿主的工作树工具后，`isolated: true` 要求执行者先调用原生 `create_worktree`，插件根据宿主记录公开路径、分支和基准提交。协调者应安排合入目标分支后再验收。工作树保留和归档沿用 DSH 规则。 |
| 实时看板和历史 | 主会话保存 legacy 记录键 `plugin:dsh-agy-swarm/change`（不是 npm 包名）。`sessionProjections` 将其投影为 `agySwarm`，浏览器订阅投影。重新打开原主会话可以继续工作；普通 fork 获得自己的消息板空间。 |

协作规则参考 Google 对协调者、执行者、验证者、监控、提及和空闲唤醒的说明。Web 面板使用 DSH 的会话界面；终端端的通用入口是 `/swarm board`。[Google Antigravity Swarm](https://antigravity.google/docs/swarm/) · [DSH 子代理协议](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/docs/subsystems/subagent.md) · [DSH 工作树](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/experimental/worktree/README.md)

RC 的插件记录函数来自 `@deepseek-ai/dsh-session`，Alpha 已移至 `@deepseek-ai/dsh-session-store`。Alpha 还提供可直接更新休眠子会话的 `subagents.selectModel`。RC 在子会话恢复后、第一步模型调用前应用已记录的换模选择。宿主包通过 peer 解析，以复用正在运行的 DSH 实例。[RC 会话接口](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/core/session/src/index.ts) · [Alpha 会话存储](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/core/session-store/src/index.ts) · [Alpha 子代理接口](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/subagent/subagent/src/index.ts) · [DSH 模块解析规则](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/.agents/notes/implemented/architecture/2026-09-19-profile-resolution-lookup-order.md)

Web 端为 RC 注册子代理列表底部插槽，为 Alpha 注册会话面板分区；两版共用 `/swarm board` 的聊天命令视图。Web 的筛选和关系图回放都在浏览器内完成。[RC 官方面板示例](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-agent-team/src/client/mount.ts) · [Alpha 官方面板示例](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/client/ui-agent-team/src/client/mount.ts)

## 头像与美术来源

当前头像由 `lib/avatar.js` 生成自包含 SVG：正常路径使用 11 张 256×256 内联 WebP（DeepSeek 固定为协调者，其余 10 个角色按成员名经 FNV-1a 稳定分配），没有运行时网络请求；位图缺失或显式 `fallback` 时退回矢量 chibi。退出成员使用灰度和虚线。`assets/avatars/` 与内联 base64 由测试逐字节核对，修改 `lib/avatar.js` 后必须运行 `node tools/sync-avatar.mjs --write` 同步到 `lib/client.js`。

感谢 [chen-006/meow-ai-arena](https://github.com/chen-006/meow-ai-arena) 及项目作者分享的角色立绘，本项目使用其中 `ctf/renderer/assets/avatars/` 的 11 张立绘作为界面角色头像。按该目录 [上游 NOTICE](https://github.com/chen-006/meow-ai-arena/blob/main/ctf/renderer/assets/avatars/NOTICE.md) 的说明，这些往期形象不在该仓库的 MIT 许可范围内，这里仅用于插件界面内的头像展示、不随插件代码再许可；出处、限制与致谢随包附在 [`assets/avatars/NOTICE.md`](assets/avatars/NOTICE.md)，素材处理与头像分配详见 [头像素材说明](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/avatars-zh.md)。

对照图用 `node tools/preview/avatar-sheet.mjs` 生成。头像只是展示资源，不参与模型路由或成员身份鉴权。

## 交给测试代理

开发交付以两个发布标签的公开接口为基准。模型调用、宿主加载、界面和重启恢复由目标机器验收。自动化用例与预览工具**不在发布包内**（`package.json` 的 `files[]` 不含 `test/`、`tools/`），需要从源码仓库运行；包内只有运行时需要的代码、头像资源与两份说明。[异机验收说明](TESTING.md)

消息板与 DSH 收件箱分别持久化。如果进程在收件箱接受消息之后、游标落盘之前异常退出，恢复时可能再次投递同一帖。重放保留原帖号，验证者签收的是该帖号对应的交付版本。DSH 在恢复的子会话结束时也可能发送原生结束通知，验收记录以消息板上的具名结论为准。

## 组队预演：先看计划，再决定是否建队

在**源码仓库**根目录运行，缺省只读 `$DSH_HOME/profiles/desktop/cordis.patch.yml`（`DSH_HOME` 缺省为 `D:\DSH_HOME`）：

```sh
node tools/simulate-team.mjs --text "配置页面很丑，很多按钮位置不对"
node tools/simulate-team.mjs --config ./swarm.json --text "修复 API" --json --out ./preview.json
node tools/simulate-team.mjs --text "修复 API" --coordinator test/base --effort max
```

预演复用生产 `resolveAutoAssignment()`、`openBoard()` 和 `plan()`，不启动 Host 或子 agent、不查询模型目录、不访问网络。输出命中规则与关键词、成员角色和完整路由、预计人数、verifier 及人数上限；`--json` 字段稳定且不包含随机 UUID 或时间戳。`--dsh-home` 可覆盖默认 profile 定位，`--coordinator provider/model --effort <值>` 可覆盖静态配置里的协调者继承路由。

超过 `maxWorkersPerRound` 时退出 1，仍输出完整计划和 `limit.overflowWorkers`，对应成员标记 `overLimit`，不会裁剪名单；未命中规则是正常的 `followup`，退出 0。worker 显式路由由生产 `normalizeConfig()` 检查，协调者路由在 `openBoard()` 前复用生产 `assertRouteAllowed()` 检查；命中黑名单时输出结构化错误并退出 1，不生成看似可启动的成员计划，CLI 参数错误退出 2。YAML 只支持文档列出的配置子集，完整宿主组合配置可先导出 JSON。预演只表示初始建队计划，不预测动态 assign/remove、并发排队、暂停或模型故障。详见 [组队预演说明](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/simulate.md)。

## 导出可贴进 PR 的验收单

在**源码仓库**根目录运行下列命令，输入一轮 board JSON 或 Remote 的 `{ "board": ... }` 包装快照：

```sh
node tools/acceptance.mjs --board board.json --out acceptance.md
node tools/acceptance.mjs --demo
node tools/acceptance.mjs --print-schema
```

Markdown 包含目标原文、轮次 ID 与帖子时间、成员路由和状态、逐成员报告、独立验证者的返工与最终通过、未完成项、风险及数据缺口。报告中的 `变更文件：`、`命令与结果：`、`风险：` 等明确标签会进入摘要，未标注内容仍保留在报告原文中，不会被猜测成文件或命令。同一输入的输出稳定，无导出时刻或 ANSI 颜色。

工具只整理已有证据，不直接读取 DSH Session，也不重跑命令或代替独立验证。缺字段时显示 `—` 并列出数据缺口；非法 JSON、冲突参数及覆盖输入文件会非零退出。完整输入契约与实际输出样例见 [PR 验收单导出](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/ACCEPTANCE.zh.md)。

## 0.6.3 变更

- 修监控者节点预留空任务标题行：监控者只显示角色名与「Monitor」，不再多出一行空白。当前协作图仍保持一圈一人、圆形节点和圆内头像 3px 留白。

## 0.6.2 变更

- **关系图去掉节点外框**：一圈一人之后，头像本身就是圆形，再加外环只是噪声。现在只有头像 + 三行文字 + 关系线；悬停/聚焦时以头像外发光提示可点击，协调者用一圈淡色描边区分。
- **画布高度贴合内容**：画布按「所有节点最低点 + 24px」计算，不再按公式估算后留大片空白（用户反馈「滚来滚去看空白」）。
- 监控者不再叠加在协调者下方：全屏时它占用正式网格槽位，紧凑/标准视图任务整体下移一条带；没有监控者的板不留空带。
- 监控者节点文字修正：不再自指「验收 @monitor」、不再显示 `undefined/0`，改为显示角色名与「监视中」。

## 0.6.1 变更

- 留言板宽度与消息卡片对齐（改为卡片式：`margin:0 20px` + 边框 + 圆角，与上面消息卡同宽）。
- 375px 下留言板过高（实测 310px，遮住 43% 篇幅）→ 输入行恢复横排、隐藏底部提示行、提及行横向滚动并保持「快捷提及」不折行；高度降到约 209px。
- 关系图「监控者」从协调者节点拆出，单独成圈并与协调者连线；全屏下监控者纵向位置夹在画布内，不越界。

## 0.6.0 变更

- **讨论板留言板（发帖框）改为吸底常驻**：`position:sticky; bottom:var(--dsh-composer-height)`，滚动浏览历史时不再消失，且避开宿主输入栏；宽度与面板内容对齐（满宽分隔条 + 28px 内边距），发送按钮不再换行。
- **关系图一圈一人**：节点内不再画「执行者 + 验收者」两个头像（用户反馈「都是两个角色一个圈」），验收者只作为 `验收 @名字` 文字标签保留。
- **角色名字号 13px → 17px**（紧凑视图 15px），标签区高度随之上调（84→92），行距 278→292，避免挤压。
- 「最新 ↓」浮按钮上移到留言板之上（`+176px`），不再压住发送按钮。

## 0.5.7 变更

- 修全屏底行节点标签被 SVG 视口裁掉（实测超出 31px、进度行整行不可见）：全屏排布改为在「画布高 − 标签高」内居中，底行不再越界。
- Edge 全屏用例新增两条边界断言：①每个标签及其**每个子项** `scrollHeight ≤ clientHeight + 1`；②每个标签 `bottom ≤ 画布底边`。已用变异测试确认能抓住本回归（把居中改回去即红）。

## 0.5.6 变更

- 修全屏节点标签被压扁：labelHeight 60→84（三行 + 进度行的自然高度约 81），新增「标签不得被裁切（scrollHeight ≤ clientHeight）」Edge 断言。
- 任务标题不再硬截 14 字（曾出现「核对 Remote 契约与设」无省略号），改为渲染完整标题交给 CSS ellipsis。
- 紧凑视图首行下移 380→400，协调者标签盒不再与首个任务节点重叠；画布高度同步。
- 头像渲染尊重 `hidden`：节点放不下的成员改为显示 `+N` 徽标，不再把多余头像叠在圆心。

## 0.5.5 变更

- 修节点标签三个回归：①「验收 @name」模板多传了 `@`，渲染成「验收 @ @name」；②带验收者的节点把任务标题整行挤掉；③协调者节点自指「验收 @coordinator」。现在固定三行：`@执行者` → 任务标题 → `验收 @验收者`。
- 节点行距 262→278（紧凑 276→300），标签区 78px 不再压到下一行节点圆。
- 收紧三条被放宽的断言（双人占比、Edge 头像占比、窄节点占比），避免掩盖回归。

## 0.5.4 变更

- 关系图相关文案与图形对齐「圆形节点 / 协作图」：i18n、aria-label、README 用户段落、docs、TESTING、预览提示统一；`hex*` 类名/函数名保留为历史命名并在文件头注明。
- 「验收 @name」副标签改用 `label-secondary`（对比度提升），节点标签只用主题 token，新增两条回归：①节点标签只能使用主题 token、不得写死色值；②用户可见文案不得再出现旧形状名称。

## 0.5.3 变更

- 关系图的角色名改为**节点主标签**：执行者 `@名字` 加粗 13px 置顶，验收者单列一行「验收 @名字」，任务标题降为副行（12px 次色）。之前名字是 12px 灰字且常被截成「@coordin…」。
- 节点标签区高度 63→78（全屏 47→60），容纳两行人名，不再挤压进度条。

## 0.5.2 变更

- **关系图节点由正六边形改为圆形（0.5.2）**：正六边形在缩放/DPR 下总会有一两个像素的视觉出入，圆形只有「圆心距 + 半径 ≤ R」一条判定，好验证也不会再有「出格」争议。节点图形改为 `<circle>`，模式标签统一为「协作图」。
- 圆内头像排版重写：留 3px 呼吸边距，缩小步长 1px，节点极小放不下时**少画头像而不是越界**（多出人数体现在节点上）。独立探针在 `R=8..500 × 1..9 人` 全量验证：最小边距恒为 3.00px、越界 0、重叠 0。

## 0.5.1 变更

- 节点头像与边线之间加 3px 安全边距（高 DPR / 缩放下贴边会显得溢出）；并排两人占比 0.516 → 0.495，边距 0.36px → 约 4–5px。
- 「最新 ↓」浮按钮在宿主发布 `--dsh-composer-height` 之前按原生 152px 兜底，首帧不会压在输入栏上。
- 头像 SVG 加渲染缓存（同一变体+尺寸+状态只拼一次），board 轮询重渲染不再反复拼 20KB+ 字符串。

## 0.5.0 变更

- **头像换成真实角色立绘**：采用 `chen-006/meow-ai-arena` 的 11 张模型拟人化头像（DeepSeek / Kimi / GLM / Opus / Sonnet / Sol / Astra / Fable / MiMo / 千问 / 豆包），压缩为 256px WebP（全套 160KB）内联进插件；协调者固定 DeepSeek，其余按名字哈希稳定分配，退出成员自动灰度。详见 `docs/avatars-zh.md`。
- 节点头像保持圆形且**严格不越界**：独立探针在 `ry=26..500 × 1..9 人` 共 5 万+ 圆上按 720 点采样，最大越界 0.000px、两两重叠 0 对；单人占短边 0.699，双人并排 0.516（当时节点形状的几何上限）。

## 0.4.2 变更


- **讨论板滚轮失效（真机）彻底修掉**：根因是 0.4.1 的 `.agy-session-scroll{overflow:auto; overscroll-behavior:contain}`。真机上宿主 `.viewArea` 的高度由内容决定，这个内层容器因此「是 scroll container 但没有可滚内容」，Chromium 会把滚轮整个吞掉，不再链式滚动宿主的 `.scrollBody`；离线固定视口 harness 里内层真的能滚，所以一直是绿的。
- 面板改成「宿主滚动 + 吸顶页签」：`.agy-session` / `.agy-session-scroll` 全部 `height:auto; overflow:visible`，去掉 `min-height:0` 的 flex 限制；页签行 `position:sticky; top:0` 吸顶，滚轮直接驱动宿主容器。
- 自动滚底兼容三种滚动器：面板自身、最近的 `overflow:auto/scroll` 祖先（真机 `.scrollBody`）、`window`（非受限文档流），由 `timelineScroller` / `timelineScrollTarget` 统一判定；「最新 ↓」改为 `position:fixed`，并按宿主发布的 `--dsh-composer-height` 抬到输入栏之上。
- **关系图节点改回正六边形**（历史记录：0.5.2 起已改为圆形）：`rx = ry·2/√3（≈1.1547·ry）`，标准/紧凑/全屏网格与 `hexRadii` 全部由这一个常量派生；0.4.1 的 1.45 宽高比会把六边形横向拉宽三成（用户说的「压扁」）。头像几何（单人 70%、双人零重叠、精确边距）继续保持。
- 离线 harness 改成复刻真机 DOM 链（`.root → .body → .scrollBody{overflow-y:auto} → [data-slot] → .viewArea`），并新增「非受限文档滚动」「16ms 高频重投影不抢滚轮」两项回归；`npm test` 113 项、真实 Edge 18 项全绿。

- 协调者副本不再以 `/swarm` 开头、且来源标记为插件通知（`agy-swarm/notice`），
  修复「插件注入的引导被宿主当成用户命令重新执行、并在界面上显示成用户自己发的一条消息」。
- 注入时若目标文本本身以 `/swarm` 或 `/鲸群` 开头会被剥掉，避免二次触发命令。

## 0.4.1 变更

- 关系图节点改圆形头像：单人占内切空间 70%，两人横向并排零重叠，三人以上网格；文字与节点底边留 8px。
- 头像同步工具跟随目标文件行尾：干净 CRLF 检出上不再误报；`--write` 后 `git diff` 干净。
- 新增 8 项头像同步回归测试（CRLF/LF 双检出）。
- 节点包含判定改为「圆心到六条边的距离」精确计算（当时是正六边形；0.5.2 起圆形只要半径判定）（原 8 方向采样会漏掉斜边法线，超大 ry + 多人同框时最多越界 2.5px）。
- 发布包不再包含 `test/`（包内测试依赖不在 `files[]` 里的 `tools/`，装出来跑不通）。

## 0.4.0 变更

- 会话面板改为「固定头部 + 内容区滚动」：页签（概览/讨论板/成员/关系图）常驻，滚轮不再与自动滚底打架。
- 关系图全屏真正铺满视口（100vw × 100dvh），节点里头像约占内切空间 70%。
- 头像重绘：32×32 像素风、7 个变体、背景铺满 viewBox；不内嵌任何第三方素材。
- 新增「启用鲸群协作」开关（模型与推理等级菜单，与「启用智能体团队协作」同位置）：开启后本会话每条消息自动开一轮，不必再输 `/swarm`；按会话持久化，手动 `/swarm` 仍可用。

## 0.3.1 变更
- 0.3.1：字号/圆角对齐 DSH token。

## 0.3.0 变更
- 鲸群化：会话页改为「概览 / 讨论板 / 成员 / 关系图」四页签，概览整合目标、完成折叠条、工作线进度和团队卡。
- 协调者与六种成员变体使用统一的矢量平涂头像（64×64 viewBox，协调者白金发 + 金冠）；退出成员显示灰度和虚线边，头像内容铺满画布以便在节点圆里按 70% 缩放。
- 讨论板保持正序并自动滚底，上滚后显示「最新 ↓」和未读数；关系图支持回放、步进、缩放和全屏。
- 设置入口保留在配置父导航，`settings.section` 与 `settings.section.icon` 的 `order` 均为 12，位于「模型」与「内置插件」之间。
- 用户可见名称统一为「鲸群 / Whale Pod」；`/swarm` 命令、`swarm_*` 工具和 Remote 契约不变。结构及截图复跑见 `docs/whale-pod-ui-zh.md`。

## 0.2.1 变更
- 会话面板深化：顶部显示「本轮进度 n/m 已通过」与「下一步该谁动」；成员卡直接展示任务简报、派给它的任务、最近一条通信（可按 #编号跳回时间线）；空会话给出建队入口说明；375 / 800 / 1200 三宽度无横向溢出。
- 产品名统一为「鲸群 / Whale Pod」，同时保持 `/swarm` 命令与 `swarm_*` 工具名不变。

- 配置页动作按钮去重：原先页面标题右侧与底部保存条各渲染一组「重置 / 保存配置」，现在只保留底部 sticky 保存条，并留出 88px 底部避让，避免遮挡最后一行设置。
- 配置读取解耦：`config` 与 `options`（模型目录）改为各自独立的加载与错误状态，超时分别为 15s / 20s，保存 15s。目录取不到时只让「三步建队」与路由下拉降级并给出重试，不再整页停在「正在读取鲸群配置…」。
- 修复继承路由崩溃：规则成员未单独指定 provider/model 时会读取 `undefined.provider` 导致启动失败；现在未指定路由的成员按协调者路由继承，并新增 `test/runtime-route.test.js` 守护。
- 修正 `test/config.test.js` 中与校验逻辑不一致的旧断言（仓库基线原本 56/57）。
- 新增离线预览与 UI 验收：`npm run preview`（真实 Edge + CDP，产物在 `.artifacts/preview/`），用法见 `docs/preview.md`。
- 三步建队的前端任务类型补齐真实缺陷用词（配置页面 / 设置页 / 样式 / 按钮 / 布局 / 错位 / 配色 / 间距 / 交互 / 响应式 / 组件 / CSS / UE / UX / 界面），生成的规则能命中「按钮位置不对」这类需求；新增 `test/options.test.js`。
- 窄屏（375px）会话面板页签最后 1px 裁切与进度文案插值修正。
- 新增团队匹配模拟器 `tools/simulate-team.mjs` 与配置审计 `docs/team-config-audit-zh.md`（含可直接替换的推荐 YAML）。
