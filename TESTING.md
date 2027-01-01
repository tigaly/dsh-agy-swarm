# 异机验收

在一套可对话的 DSH `0.3.x` 或 `0.4.x` 环境中验收（`engines.dsh` 为 `^0.3.0-rc.1 || ^0.4.0-rc.1`；0.2.x 会被拒绝）。下面列的是预期结果。请在实际运行后记录 DSH 版本、Node 版本、模型 ID、相关帖号和观察到的结果。

## 当前正式版的异机放行条件

当前正式版见 [`CHANGELOG.md`](./CHANGELOG.md) 顶部条目（安装用 `@tigaly/dsh-whale-pod@latest`，或本地 tgz）——**这里不写死版本号**：`0.9.0` 那句一路留到 0.9.32，被外部评审当事实核对时才暴露。每次发布都需重新验收。请为每个通道选择满足对应宿主 `engines.node` 的 Node 版本，记录 tgz 的 SHA-256，保留一份带有非默认规则、黑名单和旧会话的独立 profile。请同时更新宿主插件和 Web 资产。历史版本的实机结论只供对照。

### 本轮重点

| 操作 | 应观察到的结果 | 建议留存的证据 |
| --- | --- | --- |
| 在主会话的鲸群讨论板点击已启动 worker / 验收者 / 审计员 / 解读助理的头像（连续再点同一头像一次），并分别在成员页、旧版网格与运行中子智能体列表重复 | 对应子智能体对话在右侧栏打开，当前主会话与主视图不变；同一子会话重复点击聚焦已有标签、不出现重复标签；协调者 / 监控者 / 用户头像保持不可点；未启动 / 已退出成员保持禁用；运行中子智能体列表的「在主视图打开」按钮仍切到主视图 | 点击前后的主会话标题、右侧栏标签与截图；旧宿主无 `subagentchat` 时回退主视图的结果 |
| 查看含 `@system` 通知（收尾 / 异常提醒）的旧板，对照 `@user` 与 `@monitor` 头像 | `@system` 通知头像显示鲸群插件自己的小鲸鱼标志（与插件图标同源），tooltip/aria 为「系统通知（由鲸群插件发布）」，不再显示 MiMo 等模型立绘；`@user` 火柴人、`@monitor` 眼睛保持不变，无外部图片请求 | `@system` 帖号与头像截图 / 悬停提示 |
| 派一名 worker 完成任务并让验收员签收，报告带 `changes/checks/notRun`、签收带逐条 `verification` | 概览与讨论板的「验收证据」卡逐条显示命令、结果徽标（通过/失败/未运行）与独立核验条目；讨论板报告/验收原帖里也能看到 `Changes:`/`Checks:`/`Verification:` 段落 | 报告帖号、验收帖号、证据卡截图 |
| 打开一轮 0.9.69 及更早的旧板（报告与验收没有结构化字段） | 证据卡正常渲染且所有空项如实显示「未记录 / 未记录结构化自测项」，不崩溃、不出现任何被反推出来的命令 | 旧板帖号、证据卡截图 |
| 观察默认开启的解读助理：等第一条简报落板后打开它的对话，再问它「测了什么」 | 它以 `whale-assistant` 只读 preset 启动（只挂 persona），用平实中文转述并引用帖号；对板上未记录的检查明确说「讨论板上未记录，无法判断」；它调用任何非 swarm_board 工具都会被拒 | 子会话提示截图、板上帖号、拒绝信息 |
| 在设置里关掉「启用解读助理」再开新一轮 | 新一轮没有 @assistant 成员；收队统计、关系图、工作线不含它；重新打开后下一轮恢复 | 前后两轮的成员名单 |
| 收队一轮带解读助理的协作（只有 worker/auditor 满足验收） | `swarm_finish` 不被 narrator 阻塞；停止/完成后它的子会话随轮取消 | finish 帖号、成员状态 |
| 填满并发名额，连续两次点击一个等待成员的恢复按钮，再释放名额 | 先显示排队，原帖和游标保持不变。释放后只接纳原任务，更新进度并隐藏重试。其他成员没有因按钮被额外点名 | 目标成员 ID、原帖号、前后游标、实际启动或收件次数 |
| 让已收完消息的成员执行失败，再恢复。用另一个停留在旧简报的面板重试 | 仅写一个定向公开提醒。过期操作明确失败，不能修改新简报，也不能唤醒同名替补 | 两次操作前后的板和子会话记录 |
| 切换等待成员的模型，同时公开点名。再试一次并在握手期间退员或重开根会话 | 该成员的公开投递等待换模结论，其他成员可继续工作。退员后无旧结果复活，重开后不会等待旧投递 | 目标路由、实际使用路由、事件顺序和成员状态 |
| 目录不可用时创建继承团队并保存重开，再只选 Provider，最后改成禁用路线 | 继承可以保存，半条路线和命中黑名单的显式路线均被拒绝。使用协调者的实际路由开班 | 保存的规则、有效路由与配置错误提示 |
| 同一验收员待审两份，返工其中一份，签收另一份后更换验收员 | 两份代码报告各出现一次。返工回到执行者，已签报告继续署原签收人，新的报告交给新验收员 | 工作线、交接面板、公开验收帖、导出的 Markdown |
| 在侧栏 380/420 和主区 900/1100 像素点击「最新」与发送，跳到长板早期证据后注入新帖 | 两个按钮可分别命中，目标帖高亮且获焦，未读更新不移走目标，回到最新后重新跟随 | 当前焦点帖号、发送次数、滚动位置 |
| 用受控任务板查看 32 名执行者、8 名验收员、协调者与监控者 | 全屏画布能纵向读取全部 42 个节点，标签完整且节点不相交。可使用预制板验证布局，无需实际启动 40 个子会话 | 视口尺寸、末行节点、退出全屏后的状态 |
| 给协调者一个含「查文件 + 改代码 + 跑测试」的任务，再单独问一个简单问题（例如「这个 API 为什么报错？」），观察它如何推进和汇报 | 协调者只派工、判断、协调并向用户汇报解释；**每条用户请求无论难度（简单提问、查资料/状态、小改动、短追问）都先用 `swarm_assign` 交给 worker**，不凭自己的知识直接回答实质问题，不自己实现/改文件/搜索/跑命令或测试/发布/修评审问题（空板只允许用 read/glob/grep/read_image 了解任务、写准 brief，读完仍须派工；既有的无独立验收员时合并线冒烟自验除外）；有 worker 后调用 `write`/`edit`/`apply_patch`/`str_replace_editor` 仍被工具守卫拒绝，`read` 与 shell 放行以保留落地；尚无 retained worker/auditor 时，协调者可以先用 `read`/`glob`/`grep`/`read_image` 只读了解任务、写准 brief，读完仍必须 `swarm_assign` 派工，web_search/web_fetch/bash/pwsh/niubash/write/edit/apply_patch/str_replace_editor/subagent/session_send_message/team_task_*/cua_run_code/enter_worktree 等写、执行、联网与变更类工具仍被拒并提示先 `swarm_assign`（另放行 `swarm_*`/`timeline_*`、ask_user_question、present、list_subagent_models、list_agents 与 goal 工具）；每次有意义的进展（派工/报告/通过或打回/阻塞/收尾）都用平实中文说明在做什么、刚发生什么、卡在谁、下一步；解释术语、测试含义、证据与风险，不贴原始日志；板上未记录的检查明说「板上未记录，无法判断」，不从「通过」反推；用户追问先读板，需要新查证或改动就派工 | 协调者的派工帖、进展汇报消息、板上帖号对照、是否出现亲手改文件/跑测试的工具调用、守卫拒绝原文 |
| 开启「启用鲸群协作」后分别发送「继续」「好的」以及一个含规则关键词的问句（如「今天这个 API 为什么报错？」）；等上一轮结束后再发短确认；在轮次仍活跃时再发第二条消息 | 无活跃轮次时短确认与问句都会开新一轮并参与规则匹配；命中规则时板上只出现候选名单（`NOT staffed automatically`，`result.mode='propose'`），不自动创建/启动任何 worker，`proposalText`/roundNote 要求协调者本回合用 `swarm_assign` 派至少一个 worker（简单问题/小任务也不得自己回答或动手）；未命中或 `autoAssign:false` 时只开 coordinator+monitor 空板，roundNote 明确要求立即派工；活跃轮次内第二条消息不另开 board；自动轮次从不插入合成 user 消息；关闭开关只影响后续消息 | 前后轮的 board、成员名单、roundNote/系统提示片段、协调者首个请求及派工帖号 |
| 让 worker 交付一项结果，并让 verifier 打回一个缺陷 | worker 帖直接给结果与证据，不打招呼/确认、不 @ 无关成员；verifier 只报告不编辑产品文件，缺陷带 file:line 与观察行为 vs 期望行为，相关缺陷可合并成批并引用帖号；修复后 verifier 重跑结论依赖的检查并记录实际结果 | 简报/报告/验收帖号、verifier 未改动产品文件的 diff 证据、重跑的命令与实际输出 |
| 在「插件 → 鲸群 → 设置」为解读助理、独立验收者、最终审计员分别选择模型与推理强度并保存；再清空其中一项保存 | 保存后重开设置仍显示所选模型与推理强度；清空项恢复默认（验收者与审计员沿用 DSH 默认子代理模型或继承协调者，不额外指定路由；解读助理留空时不带路由，沿用既有继承启动）；下一轮新建成员按配置的路由启动，已运行成员不被追溯修改 | 保存后的 config、设置页截图、成员卡路由、子会话首个模型请求 |
| 角色默认路由与显式路由同时存在：设置 verifierRoute 后在 `swarm_assign` 显式传 `verifier_route`，并给 auditor/worker 显式 `route`；另试一个被宿主未授权或被 blacklist 命中的 `narratorRoute` | 显式 `verifier_route` / 成员 `route` 优先于配置默认值；未显式指定时验收者/审计员分别使用配置默认；普通 worker 仍继承协调者或 DSH 默认；非法/未授权的 narratorRoute 明确报错或让解读助理暂停并显示原因，不会静默改用另一个模型 | 配置与派工参数、板上成员路由/routeOrigin、解读助理 fault 文案与对应子会话模型 |
| 打开概览或讨论板的「验收证据」卡，对照同一轮的 worker 报告与 verifier 签收帖 | 证据卡只显示简短、能直接看懂的人话摘要，不出现长命令与整段输出；完整命令、输出与逐条核验仍保留在报告与验收帖里，可按帖号查看；未记录的项如实显示「未记录/未核实」 | 证据卡截图、报告/验收帖号与原文中的命令对照 |

### 原有能力回归

1. **载入和迁移**　比较升级前后的有效配置、原板和其他 bundle 顺序。首次打开设置并调用 config/options。分别验证引号、换序键、重复 override、错误模块名与安装失败恢复。严格发布门禁传入对应宿主包内的入口，核对宿主版本、Node、两版 peer 及 Alpha 的 session-store。
2. **消息与轮次**　给成员写私信后移除该成员，点击发送时应保留草稿、公开板零新增。重新选择协调者的公开定向或另一名成员的私信，检查真实接纳和可见范围。两个面板分别输入草稿，切页、连续按两次快捷键、延迟回执、超时重试；同一操作仍只有一条，下一份草稿保留。让 A 轮的停止确认框跨到 B，B 不得改变。
3. **实际模型与调度**　启用会话模式，记录首个模型请求中的协调工具和提示，子成员只应看到其角色可用的工具。在异步目录校验挂起期间关模式、重载服务、降低上限；相应取消或拒绝不得增加板或启动成员。容量被占时等待超过静默窗口，释放槽位后只接纳一次。显式路由分别测父路由被排除、继承路由及改 effort。
4. **验收链**　启动两名 worker、一名 verifier，让其中一名 worker 运行中改简报。新 `swarm_report` 用参数 `brief` 指向该 worker 已收到的简报帖号，旧成果不能通过新版任务验收。按新简报重交并签收。在返工证据中引用字面量 `[pass]` 和其他成员名字。比较实时板、早期历史帧和导出单，三处都应保留真实返工关系。再移除验收员，合法历史签收仍在；从副本中移走所评报告，导出不能显示最终通过。
5. **老数据与回退**　开启旧活动板并读旧记录，能核实的历史结论继续显示。旧记录缺少关联时保留原文和缺口，可对最新简报重新报告。新增字段沿用 v1 事件外壳；老读端会忽略新事实，也不执行新验收校验。在隔离副本完成降级与再次升级，正式回退前先停掉活动写入并保留原 profile/Session 备份。
6. **记录结果**　列出每个通道实际运行的宿主、Node、包哈希、模型、关键板/帖号和跳过项。先在干净源码检出执行 `npm ci --ignore-scripts`、`npm run check`、`npm test`；再用该平台的浏览器开关和真实宿主走上述场景。

## 加载与入口

可直接使用已有测试 Web profile，也可在测试机上用一个全新的 profile 名称创建隔离的 Web 配置。`--from-default-profile` 会替换同名配置，因此以下示例使用一个此前未用过的名称。[DSH CLI 行为参考](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.1/apps/cli/reference/README.md)

```sh
dsh --profile swarm-acceptance --from-default-profile web --dump-config
dsh plugin --profile swarm-acceptance add @tigaly/dsh-whale-pod@latest
# 或本地 tgz：add ./tigaly-dsh-whale-pod-<版本>.tgz
dsh --profile swarm-acceptance --dump-config
dsh --profile swarm-acceptance
```

确认配置中只有一个鲸群插件条目，且为 `id: agy-swarm` / `name: @tigaly/dsh-whale-pod`；完整 `dump-config` 输出不得含 `name mismatch` / `skipping`。若从旧版升级，还必须比对有效 `quietMs`、`autoAssign`、`rules`、`blockedModels` / `maxWorkersPerRound` 等值与升级前一致，不能只凭 id/name 判定 override 已生效。Web 命令选择器能找到 `/swarm`。在普通新会话中输入 `/swarm help` 应显示帮助，`/swarm status` 应提示当前没有 Whale Pod。保持「启用鲸群协作」为默认关闭时，发送普通问题应保持正常对话。配置显示插件只证明 bundle 被组合，仍需验证下面的实际工作流。

## 配置页和会话页

1. 打开「插件 → 鲸群 → 设置」，确认设置内容直接渲染在插件详情默认的「设置」页签中，外层由插件页显示鲸群标题与描述，设置区块内不再重复「鲸群协作设置」整页标题；全局设置导航不再有「鲸群」入口。页面首屏应显示全局开关与建队器（「选择任务 → 选择团队 → 选择模型」）。
2. 多选「前端、测试验收」，选择「质量交付」，从真实 Provider/模型目录选择路由及推理强度，点击「生成并添加团队」。确认自动生成规则名、内置关键词、成员角色、唯一别名和职责，不需要手填关键词或简报。连续点击或双击主按钮，应变为「查看团队」并定位同一规则，不得重复 append。切换 Provider 时模型重置，切换模型时推理强度读取该模型的真实 efforts，并可选择「模型默认」。
3. 用角色下拉菜单添加一个重复角色，确认别名使用确定性的 `-2`/`-3` 后缀；为成员填写自定义别名和职责后切换角色，确认两项保留，点击「重置为角色默认」才恢复模板值。移除一个成员，修改团队默认模型并「应用到全部成员」。再给单个成员设置不同路由，确认团队批量路由显示「多个值」且不自动统一，只有重新选择并明确应用才覆盖全组。展开高级设置，修改规则名、匹配方式、额外自定义关键词、别名、职责、group、cwd，保存后离开再返回，确认显式 `taskTypes`、`role` 和自定义字段均持久化。
4. 检查空态、未保存提示、重置、重复添加幂等、保存校验和加载态。修改配置后切换到另一个插件详情再返回（让设置组件卸载后重挂），以及离开插件页再重新进入「插件 → 鲸群 → 设置」，确认恢复最新脏草稿并显示「已恢复未保存修改」；模拟 Host 配置在离开期间变化，返回的 config/options 响应也不得覆盖草稿或 baseline。重置或完整成功保存后再次离开/返回，不应恢复旧草稿。模拟慢速保存并在请求期间继续修改，响应返回后后续修改仍在且仍标记未保存；保存中按钮应在无障碍树中暴露 `aria-busy=true`。脏草稿重置必须出现确认。用空规则名、非法别名、空简报或无效路由尝试保存，应看到可点击的本地化错误摘要，自动展开并聚焦对应字段，profile 不被写入。删除临时规则并恢复测试前配置。
5. 分别模拟 Provider 总目录、单 Provider 模型目录和 modelInfo 请求失败。Provider 总目录失败时仍应显示任务、模板、已有规则及高级字段，并提供局部重试；含已下线 Provider/模型或旧 reasoningEffort 的配置必须原样显示为不可用/未验证，保存其他无关修改不得删除旧值。目录恢复后重试应重新出现真实可选项，不显示假模型。
6. 在有未保存修改时切换 zh/en，确认所有新文案和 Host 下发的任务/角色/模板 label、description 同步切换，但草稿不被重载或覆盖。仅用键盘完成类型多选、模板选择、角色添加、模型选择、详情展开和保存，检查 `aria-invalid` / `aria-describedby`、错误焦点和焦点可见性。分别在 320px、375px 和 ≤680px 宽度检查任务/模板单列、长英文换行及无横向溢出。
7. 在一个新会话输入 `/swarm <专用关键词>`。命中规则时板上应先只出现候选名单（`NOT staffed automatically`，`mode='propose'`），不会自动创建或启动 worker；协调者收到目标与「本回合用 `swarm_assign` 派至少一个 worker」的交接后实际派工，板上才出现该规则（或调整后）的 worker、独立验证者、目标、任务简报和初始通信。会话顶部不应再有「鲸群」页签（只有宿主自己的页签）。未配置规则或未命中时仍开空板，由协调者立即 `swarm_assign` 派工；非法/未授权规则路由应在开板前报错且不留活动板。
8. 等 worker 交付后，在「讨论板」「成员」「关系图」之间切换，按成员和关键词筛选并打开原帖。用页面发送一条公开消息和一条定向消息，确认它们进入正确的会话/消息板；修改简报或移除成员前先确认影响。
9. 打开另一个主会话，确认看不到第一条会话的 board 和未发送草稿。重新打开原主会话，确认历史通信与验收状态恢复。

### 旧数据兼容

升级前保存一份只有 `keywords/workers`、没有 `taskTypes/role` 的 0.1.0 配置。升级后打开「插件 → 鲸群 → 设置」，确认规则、关键词、别名、职责和路由完整；页面可按关键词/别名/已知职责推断选择状态。保存后仍按原 keywords/workers 匹配，不要求用户手工迁移。

针对 0.7.13 → 0.8.0 的分发名迁移，另准备一份**非默认** override，例如 `quietMs: 15000`、`autoAssign: false`、自定义规则、模型黑名单和人数上限。迁移后确认 `- id: agy-swarm` 同级的顶层 `name` 已在 YAML 中写成 `name: '@tigaly/dsh-whale-pod'`，且上述有效配置值全部保留。若 `dump-config` 虽显示正确 id/name，却出现 `name mismatch` / `skipping` 或回落为 `quietMs: 30000` 等默认值，本项明确失败。

## 真实模型闭环

### 普通消息自动组队

1. 在隔离 profile 配一条含唯一关键词 `whale-real-smoke` 的规则，安排两名职责不同的 worker，并使用真实可调用的 Provider/模型。新建根会话，在「模型与推理等级」中开启「启用鲸群协作」。
2. **不输入 `/swarm`**，直接发送 `whale-real-smoke：分别核对两个独立输入并给出结果`。命中规则时板上应出现候选名单（`proposalText`，声明 `NOT staffed automatically` / `mode='propose'`），**不会自动创建或启动任何 worker**；首个协调者请求必须读到候选名单与要求本回合用 `swarm_assign` 派至少一个 worker 的 roundNote，并实际用 `swarm_assign` 派工（可调整候选、brief、owns、acceptance）。记录候选帖、实际创建的两个 worker 子会话及独立 verifier 的会话 ID、Provider/模型/推理强度和公开简报帖号。只有内存板或静态预览不算真实模型验收。
3. 确认同一目标只创建一轮，worker 的 `swarm_report` 使用参数 `brief` 引用各自实际收到的简报帖号；verifier 亲自核对产物后用当前报告号提交 `swarm_review`。全部当前报告通过后协调者才能 `swarm_finish`。保留报告、评审和收尾帖号作为证据。
4. 本轮仍在运行时再发一条普通消息（也可以是「继续」或一个问句），不得重复开班，由同一协调者在现有上下文处理。另开根会话发送不含任何规则关键词的普通任务或简单提问：可以先只有 coordinator + monitor，但 roundNote 必须明确要求立即用 `swarm_assign` 派至少一个 worker，首个协调者请求必须实际派工，不能把“空队已开班”写成“自动创建 worker 成功”。
5. 在上一轮已结束后，用同一条开启开关的会话分别发「继续」「好的」「今天这个 API 为什么报错？」/含规则关键词的问句：无活跃轮次时应各开新一轮；问句命中规则时同样只贴候选名单、不因是问句被降级；短确认与问句都不再被跳过。`autoAssign: false` 时即使命中规则也不建 worker，只开空板并在 roundNote 强制要求 `swarm_assign`。
6. 观察协调者守卫：本轮尚无 retained worker/auditor 时，协调者可以先用 `read`/`glob`/`grep`/`read_image` 只读了解任务、写准 brief，读完仍必须 `swarm_assign` 派工；`web_search`/`web_fetch`/bash/pwsh/niubash/write/edit/apply_patch/str_replace_editor/subagent/session_send_message/team_task_*/cua_run_code/enter_worktree 等写、执行、联网与变更类工具仍必须被拒绝并返回「先 swarm_assign 派 worker」的指引，另只放行 `swarm_*`/`timeline_*`、ask_user_question、present、list_subagent_models、list_agents 与 goal 工具；已有 worker 后 `write`/`edit`/`apply_patch`/`str_replace_editor` 仍拒，`read`/shell 放行以保留落地，worker/verifier/auditor/narrator 的既有守卫行为不变。PTC preset 下模型唯一可直接调用的是程序入口（`run_code` 或 `*_run_code`，如 `cua_run_code`；`swarm_assign` 等是程序内 `tools.*` 绑定）：直接工具目录非空且所有入口都是程序入口时，空板协调者的外层 `run_code` 必须被放行并能执行内层 `tools.swarm_assign` 创建首位 worker；同一程序内调用 `tools.read`/`tools.glob`/`tools.grep`/`tools.read_image` 按真实工具名重入 guard 后放行，`tools.write`/`tools.edit`/`tools.apply_patch`/`tools.str_replace_editor`/`tools.bash`/`tools.pwsh`/`tools.web_search`/`tools.cua_run_code` 等写、执行、联网工具仍必须被拒绝；原生 root、混合工具目录（如 `run_code`+`read`）、空/异常目录或工具目录查询失败时外层 `run_code` 仍被拒绝（fail closed）。
7. 记录命中的规则名、实际包版本和首个模型请求证据。若自动启动失败，应只有 Host warning，原对话继续；不得把 warning、仅有 goal 帖或只有 roster 当成真实模型闭环通过。

### `/swarm` 手动命令对照

1. 在一个可回滚的测试工作区放入 `left.txt` 和 `right.txt`，两份文件的初值都是 `pending`。在 DSH 中打开这个目录，选定可调用工具的模型。
2. 输入下列任务。观察同一主会话下的两份公开分工、两条不同的子会话 ID、两名执行者及一名验证者。先后次序可不同，两个执行者应能同时工作。
   若本 profile 配置了命中该任务的团队规则，板上先只贴候选名单，不自动创建 worker；必须等协调者本回合用 `swarm_assign` 派工后才出现 worker/verifier。显式 `/swarm <任务>`、`/swarm start <任务>` 与 Web 面板启动在此行为一致。
3. 输入 `/swarm board`。记录两个执行者的 `report` 帖号。验证者应亲自读取两份文件并复核每份报告，`review` 帖要引用相应报告号。在两份报告都获 `pass` 后，主会话应给出总结。检查磁盘上的两份文件确实满足要求。
4. 在 Web 面板按成员筛选、关闭和开启跟随，再拖动关系图时间滑块。历史位置只统计截至该帖的提及。切回实时应能看到新增帖子。文本入口 `/swarm board 2 @left` 应仅列第 2 帖之后与 `@left` 相关的记录。

5. 用一条含唯一关键词的规则分别验证 `/swarm <关键词>`、`/swarm start <关键词>` 与 Web 面板启动：三个入口命中规则时都只贴候选名单、板上的 worker 数为 0，没有子会话被激活；协调者收到任务目标与候选名单（成员、路由、brief）及强制 `swarm_assign` 要求，并在本回合实际派工后才创建/启动 worker。把该规则的 worker 路由改成未授权或 live adapter 的 `resolveCallConfig` 无法解析的值后重试，应在开板前报错，不留下活动 board 或候选帖（DSH 模型目录只是参考，目录外模型只要 adapter 能解析就放行）。

```text
/swarm 分成 @left 和 @right 两个执行者并行工作。@left 只把 left.txt 的内容改为 left-ok，@right 只把 right.txt 的内容改为 right-ok。完成后提交路径和读取结果。请独立验证者重新读取两个文件，并分别给出验收结论。
```

## 生命周期和异常路径

| 场景 | 操作 | 可核实的结果 |
| --- | --- | --- |
| 公开沟通与唤醒 | 要求两名成员加入同一组 `editors` 并等待用户信号。用 `/swarm post @editors 继续`，再用 `/swarm tell @left 只回复你看到的文件名`。 | 公开帖子仅有一个编号，全组均可查看。被提及者在原有会话中接收。定向用户消息只进入指定子会话及用户命令记录。 |
| 拒绝、返工与旧报告 | 要求验证者先检查一条尚未满足的验收条件，向作者发送 `changes`。修正后再次提交，用旧报告号尝试 `swarm_review`。 | 缺陷回到原作者。新版有新帖号；旧帖不能签收新版。只有分配的验证者可评审。 |
| 改变已验收的任务 | 让第二名执行者先等待，使整轮保持开放。对已验收的第一名执行 `/swarm revise @left 改为 left-v2 并重新读取`。 | 原通过结论失效，`swarm_finish` 在新报告通过前返回错误。 |
| 并发上限 | 将测试 profile 的宿主子代理并发上限设为 1，分配至少三名执行者。 | 任务在板上保持可见，活动子会话依次释放容量并启动余下成员。没有重复分配或遗漏的简报。 |
| 安静与模型故障 | 让整组在未结束的任务上停下且暂不发帖。随后在测试提供商中触发一次可恢复的配额或模型错误。 | 空闲约 30 秒有一次 `@monitor` 提醒。相同的空闲状态不会产生连续提醒。故障成员显示暂停，新的定向消息或换模后可以继续。 |
| 移除与停止 | 在成员尚活动时 `/swarm remove @left`，再向其发帖。用 `/swarm stop` 结束，随后在同一会话开始新一轮并重用 `left` 别名。 | 旧成员不能被本轮提及唤醒。停止后不再派发本轮新任务；新轮的同名成员使用新的 DSH 子会话 ID。 |
| 会话隔离与恢复 | 并行开两个主会话，使用同样的成员名但不同的任务。关闭并重新打开第一个持久化会话，再向已休眠成员发帖。也可从主会话创建普通 fork。 | 两个主会话的帖子互不可见。恢复原会话保留原帖号、简报、验收状态及子会话 ID；普通 fork 不接管原队伍。 |
| 冷启动游标 | 在测试环境模拟非正常退出并恢复，检查原帖号和成员 ID。 | 已登记的待投递项仍在板上。接受与游标提交之间发生中断时允许原帖重投，应核对帖号和实际文件改动。 |
| 选择模型 | 配置两个真实可用的模型。让休眠的验证者执行 `/swarm model @verifier <provider> <model>`。 | 在同一验证者会话的下一次请求中观察到新模型。未被允许的模型请求应有错误提示。 |
| 工作树 | 在 Git 仓库启用 DSH 工作树工具，要求一个成员使用 `isolated: true`。在验证前让协调者安排合入。 | 子会话先经 DSH 原生工具创建工作树；公开记录显示分支、路径和基准提交。验证者可据此检查独立副本和最终合入结果。 |

## 可单独运行的回归用例

从**源码仓库**运行以下命令；发布 tgz 只含发版闸门要用的 `tools/guard-shortcuts.mjs`、`tools/browser-check.mjs` 与 `tools/check-metadata.mjs`，**不含 `test/` 和其余 `tools/` 脚本**（如 `api-push.mjs`），所以不能只解包发布包来跑源码回归。此组用例使用内存会话和受控的子代理接口，覆盖编号、过期复核、返工、重放、容量、提及、暂停和停滞监控。真实 DSH 对话和 Web 界面由上面的步骤覆盖。

R7 选择 **npm + `package-lock.json`（lockfileVersion 3）**，因为仓库既有脚本和验收命令都使用 npm，不再引入第二套包管理器。前置条件是 Node `>=24.9.0` 与可访问锁文件 registry 的网络；`npm ci` 会严格按锁文件安装 RC 开发依赖，不修改 manifest，也不需要复制任何已有 `node_modules`。

```sh
npm ci --ignore-scripts
npm test
```

未设置 `SWARM_PREVIEW_BROWSER_TEST=1` 时，真实 Edge 场景会明确显示为 skipped；跳过数必须和这类场景数量一致，不能把 skipped 写成 pass。

2026-12-10 R7 在独立 worktree（不复制原 `node_modules`）、Node `v24.22.3` / npm `11.17.0` 实测：`npm ci --ignore-scripts` 新增 24 包，随后 `npm test` 为 `tests 150 / pass 136 / fail 0 / skipped 14`；其中 150 包含新增 3 项 R7 基础设施检查，14 项均为未开启环境变量的真实 Edge 场景。后续合入其他功能测试后总数会增加，应记录当次真实输出。

### 本机 CLI 回归

```sh
node --loader ./tools/test-loader.mjs --test test/cli-*.test.mjs test/runtime-cli.test.js test/tools-cli.test.js
```

自动化测试使用临时程序、替身和真实讨论板投影，无需账号。仅 agy 默认使用 Mock。`WHALE_CLI_MOCK_RESULT` 和 `WHALE_CLI_MOCK_DELAY_MS` 不会把 Codex / Grok / OpenCode 切回 Mock。

2027-01-01 在隔离工作树（PR #4 head `88e9826` + 1.1.1 版本文档收尾）实跑：`npm test` 为 tests 673 / pass 643 / fail 0 / skipped 30（30 项为未设置 `SWARM_PREVIEW_BROWSER_TEST=1` 的真实 Edge opt-in 用例）；`npm run check` exit 0；`node tools/guard-shortcuts.mjs --base v1.0.3` 为 `GUARD PASS`。真实 CLI 的 PR 自述（macOS/Codex）与 PR 测试方案记录的 Windows 真机结果、未验证项见[测试方案](docs/CLI-MODE-TEST-PLAN.zh.md)文首。

2027-01-01 1.1.2 发布前在隔离工作树（`opencode-docs`，基于 `3f51c31`，含 PR #5 与 OpenCode 2.6 执行器）实跑：`npm run check` exit 0；`SWARM_PREVIEW_BROWSER_TEST=1 npm test` 为 **tests 854 / pass 854 / fail 0 / skipped 0**（真实 Edge 用例实际执行）；`GUARD_BASE=v1.1.1 npm run release:check` exit 0——`GUARD PASS`（no shortcut against v1.1.1）、真实 Edge **44/44**、`PASS lockfile: @tigaly/dsh-whale-pod@1.1.2, lockfileVersion 3`，Host rc 通道因未提供 `DSH_RC_RUNTIME` 显示 `SKIP rc` 且 `host matrix is INCOMPLETE`（如实记录，不冒充通过）；`npm pack --dry-run --json` 为 version `1.1.2` / 76 files / 含 `src/cli-opencode.js` / 不含 `test/`；`git diff --check` exit 0。**真实 OpenCode 模型 smoke 尚未执行**（需用户授权登录或提供 `OPENCODE_API_KEY`）；OpenCode 权限默认保守、`workspace-write` / `danger-full-access` 需显式开启 `allowUnsandboxedOpencode`、仅 `danger-full-access` 传 `--auto`，且 OpenCode 没有 OS 沙箱（权限是 CLI 工具级规则），详见[测试方案 §12](docs/CLI-MODE-TEST-PLAN.zh.md)。该计数对应 docs 工作树基线 `3f51c31`；合并 `opencode-impl` 安全加固提交（read-only fail-closed 预检、最终答案取末条 assistant message 全部 text part 拼接、`OPENCODE_DB`）后的最终全套计数与检查由验收在新 HEAD 复跑记录。

模型选择回归时，先将同一团队的两个 Codex 成员配置成不同模型和推理等级。保存后重开，检查各成员选项、切换模型后无效等级的清除和按原名派工的实际参数。再用 Grok 成员和空配置 Codex 验收员检查反向链路。分别清空模型、推理强度和两者，确认没有残留参数，不改动全局配置。目录读取失败时应保留旧值并可重试。

真机使用独立 DSH profile 和临时 Git 仓库，避免沿用旧的 Codex 模拟派工配置。Web 启动后先确认会话工作区与模型账号，按[测试方案](docs/CLI-MODE-TEST-PLAN.zh.md)分别核对真实文件、报告、独立验收、提交和收队。Windows Grok 2.0.31 会写到工作区外，仅在可信测试环境显式确认风险后联调。取消与超时须检查进程退出和迟到结果。不要打印登录凭据。

### 干净副本与可移植 runtime 解析

完整源码 ZIP 可直接解压到新目录后安装锁定的开发依赖。Git 检出也可用以下命令建立独立工作树，目标目录须尚未存在。

```sh
git worktree add --detach ../whale-check HEAD
cd ../whale-check
npm ci --ignore-scripts
npm run check
npm test
```

验证未提交补丁时，请先把对应源码、脚本和锁文件同步到验收副本。不要复制 `node_modules`。从开发机打出的候选包应与验收副本的运行文件逐项一致。

源码命名检查在 Git 检出中读取跟踪文件，在完整源码 ZIP 内直接检查源文件。发布记录仍应注明对应提交、实际验收包哈希和真实宿主结果。

`tools/test-loader.mjs` 按以下顺序解析 `@deepseek-ai/*`：

1. 显式 `DSH_RUNTIME_ENTRY=/path/to/node_modules/@deepseek-ai/dsh/lib/bin.js`（npm 安装或完整解包后的宿主包）；显式通道优先，避免混用宿主版本。`DSH_ASAR` 本身不能当 Node 包解析根使用：stock Desktop 的 `app.asar.unpacked/dsh` 里只有 Electron 解包的原生模块，没有 `@deepseek-ai/dsh`。请先 `npx @electron/asar extract <app.asar> <dir>`，再设 `DSH_RUNTIME_ENTRY=<dir>/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js`。
2. 未显式指定时，优先使用 `npm ci` 安装的本地锁定 devDependencies，普通离线回归不依赖某台机器的 DSH 目录。
3. 本地包不存在时，自动探测项目相对 `.runtime/node_modules/@deepseek-ai/dsh/lib/bin.js` 与完整解包的 `app.asar.unpacked/dsh`；stock Desktop 的 native-only 解包目录不参与自动发现。

显式路径不存在会给出可读错误，不再回退到 `<asar-dir>` 之类的个人临时路径。`tools/release-check.mjs` 对未提供 runtime 的宿主通道标记 `SKIP`；离线测试则通过本地 devDependencies 正常运行，不会把缺失宿主静默伪装成通道通过。

### RC 可复现矩阵

`engines.dsh` 当前声明 `^0.3.0-rc.1 || ^0.4.0-rc.1`（0.3.x 与 0.4.x）；0.2.x 宿主会被直接拒绝。`tools/release-check.mjs` 目前只定义 `rc` 通道（`0.3.0-rc.1`，`DSH_RC_RUNTIME`）：`--channel alpha` 会被参数校验拒绝（`--channel must be rc.`），也不读取 `DSH_ALPHA_RUNTIME`。因此 release-check 只给出 0.3.0-rc.1 通道的结果，0.4.x 宿主需按本文前面的真实 Web profile 步骤另行验收。

```sh
# 只校验锁文件；未提供 runtime 的通道明确 SKIP，不伪装成通过
npm run release:check

# RC 包通道：--runtime 必须是解包后的 DSH 宿主入口（插件源码入口会被拒绝），不是 ./index.js
npm run release:check -- --channel rc --runtime /path/to/rc/node_modules/@deepseek-ai/dsh/lib/bin.js

# 真宿主通道：传入对应版本解包后的入口；加 --browser 同时跑真实 Edge
npm run release:check -- --channel rc --runtime /path/to/rc/node_modules/@deepseek-ai/dsh/lib/bin.js --browser
```

也可用 `DSH_RC_RUNTIME=/path/to/rc/node_modules/@deepseek-ai/dsh/lib/bin.js`（或 `--runtime` 配合 `--channel rc`，或显式 `DSH_RUNTIME_ENTRY`）提供入口。脚本读取 `dsh-llm`、`dsh-session`、`dsh-session-store`、`dsh-tools` 与 `cordis`/`schemastery` 的实际版本，发现错通道会立即失败。没有 RC runtime 时只能记录 `SKIP rc / host matrix is INCOMPLETE`，不得声称已通过；真实 Web profile 验收仍按本文开头步骤执行。

### 会话面板与关系图的真实浏览器回归

真实 Edge 场景分布在 `test/visual/preview-harness.test.mjs` 和 `test/whale-ui.test.mjs`。默认关闭时这些测试会列为 skipped。请以当次总数为准。下面的命令运行两份文件，覆盖真实渲染、键盘焦点、滚动、全屏几何、设置保存和收件回执。预览中的 Remote 与投影由演示数据提供。

浏览器套件按测试文件启动独立的 Edge 进程，每次截图都创建新的临时浏览器上下文。启用 `SWARM_PREVIEW_TIMING=1` 可分别观察进程启动、单次预览和首个 Remote 请求后的时间。命令行单次预览仍独立启动和关闭进程。

优先使用现有 React 18 UMD。可将 `SWARM_PREVIEW_DEPS` 指向含 `node_modules/react` 和 `node_modules/react-dom` 的独立目录。浏览器使用临时配置，默认在系统临时目录中运行，也可设置 `SWARM_PREVIEW_TEMP` 指向已有可写目录。Edge 在非默认位置时设置 `EDGE_PATH`。

```sh
SWARM_PREVIEW_BROWSER_TEST=1 node --test test/visual/preview-harness.test.mjs test/whale-ui.test.mjs
```

「回到最新」共用 `tools/preview/edge.mjs` 的 `waitForScrollStable()`：它按真实滚动器逐帧采样，要求 `scrollTop` 连续多帧稳定且确实到底；超时输出 selector、`scrollTop`、`scrollHeight`、`clientHeight` 与剩余距离，不用固定 sleep 或断言重试掩盖动画竞态。下面命令可单独复跑三条相关场景；发布前连续执行三次，三次都应是 `tests 3 / pass 3 / fail 0 / skipped 0`：

```sh
SWARM_PREVIEW_BROWSER_TEST=1 node --test --test-name-pattern="scrolling up reveals latest|new posts preserve scroll-back|unconstrained Host page follows document scrolling" test/visual/preview-harness.test.mjs
```

历史基线记录：2026-12-10 在 0.6.3 基线 `8ded2f5`、Node `v24.22.3` 实跑为 `tests 121 / pass 107 / fail 0 / skipped 14`；同一基线浏览器文件为 18/18 通过。当前变更的计数以当次命令输出为准，不能沿用历史数字。与面板/关系图修复直接相关的是：

| 用例 | 断言 |
| --- | --- |
| `real Edge mouse wheel scrolls the board, keeps tabs pinned and never snaps back` | 在**真机 DOM 链**（`.root → .body → .scrollBody{overflow-y:auto} → [data-slot] → .viewArea`）里用 `Input.dispatchMouseEvent(mouseWheel)` 真发滚轮：解析出的滚动器必须是 `.scrollBody`、`.agy-session-scroll` 必须不可滚且 `overscroll-behavior:auto`；滚轮后宿主 `scrollTop` 必须真的变化；滚动前后 `.agy-session-header` 的 `getBoundingClientRect().top` 不变（吸顶）；`__previewChurnStart(16)` 高频重投影 + 新消息到达时，`scrollTop` 偏移 ≤8px 并出现未读徽标 |
| `real Edge unconstrained document scrolling drives the wheel, keeps tabs pinned at the viewport top` | **非受限文档**（`--layout page`，`height:auto / overflow:visible`）：滚轮后 `document.scrollingElement.scrollTop` 必须变大；滚动后页签 `top` 仍在 0±1px；新消息到达时上滚位置不被抢（≤8px）且出现未读；点「最新 ↓」回到文档底部 |
| `real Edge fullscreen graph fills the viewport and restores the card` | 全屏卡片尺寸与 `innerWidth/innerHeight` 差 ≤1px；画布与 `svg` 撑满画布；圆形节点网格横向 >=75% 画布且无节点越界；退出后按钮状态恢复；再用 CSS 覆盖层 + Esc 复验同一行为 |
| `real Edge circular node avatars are non-overlapping and inside the node` | 800px 与 375px 两档：节点外接盒必须是**正方形**（宽高差 ≤1px，0.5.2 起为圆形）；头像块高度 / 节点直径 ∈ [0.34, 0.8]（单人约 0.7，并排两人约 0.46）；头像为 `border-radius:50%` 的圆、互不重叠、按 360 点采样全部落在节点圆内（含 1px 渲染容差）；主标签 `.agy-hex-alias` 离开节点边线 >= 4px；单个头像 >= 40px |
| `real Edge compact graph has finite replay time and non-overlapping nodes` | 375px 下节点之间不重叠、回放时间不为 `NaN` |

### 关系图图形验收（与现状对齐的必跑项）

关系图节点自 0.5.2 起是**圆形**（`<circle>`），头像画在圆内并留 3px 呼吸边距；不再是正六边形。改样式或调布局后按下面命令复跑，列表里的五个 Edge 用例任一失败都不算通过：

```sh
SWARM_PREVIEW_BROWSER_TEST=1 node --test test/visual/preview-harness.test.mjs
```

- `real Edge mouse wheel scrolls the board, keeps tabs pinned and never snaps back`
- `real Edge unconstrained document scrolling drives the wheel, keeps tabs pinned at the viewport top`
- `real Edge fullscreen graph fills the viewport and restores the card`
- `real Edge circular node avatars are non-overlapping and inside the node`
- `real Edge compact graph has finite replay time and non-overlapping nodes`

只跑关系图这组时用 `--test-name-pattern="fullscreen graph|circular node avatars|compact graph"` 过滤即可。

### 离线 harness 为什么要复刻真机 DOM 链

0.4.0/0.4.1 的 harness 只做了「固定视口 + 面板内部滚动容器」，而真机上滚动的从来不是面板：DSH 的会话视图是 `.root{display:flex;flex-direction:column;height:100%;overflow:hidden} → .body{flex:1;min-height:0} → .scrollBody{flex:1;min-height:0;overflow-y:auto} → div[data-slot=conversation.session]{display:contents} → .viewArea{flex:1 0 auto;min-height:auto}`（app.asar 内 `ConversationRoot.module.css`）。

真机里 `.viewArea` 的高度由内容决定，面板 `height:100%` 等于内容高，内层 `.agy-session-scroll` 就成了「scroll container 但没有可滚内容」，再叠加 `overscroll-behavior:contain` 就被 Chromium 吞掉滚轮——离线 harness 里内层真的能滚，所以全绿。现在命令行 `--layout internal` 复刻上面这条真实链路，`--layout page` 覆盖非受限 document 流；`tools/preview/render.mjs` 只接受 `internal|page`，滚轮相关断言分别落在 `.scrollBody` 或 `window` 上。

出图自检（写入 `.artifacts/ux/`，不进入版本库）：

```sh
node tools/preview/preview.mjs --page messages --width 375 --out .artifacts/ux/messages-375x800.png
node tools/preview/preview.mjs --page messages --width 800  --out .artifacts/ux/messages-800x800.png
node tools/preview/preview.mjs --page messages --width 1200 --out .artifacts/ux/messages-1200x800.png
node tools/preview/preview.mjs --page graph    --width 1200 --out .artifacts/ux/graph-1200x800.png
node tools/preview/preview.mjs --page messages --scroll top --width 800 --out .artifacts/ux/messages-800x800-top.png
```

`--scroll top` 的截图用于确认「滚到最上面后页签仍在视口顶部」，`--scroll bottom` 用于确认底部同样常驻。全屏前后各一张需要交互，用 `capturePreview` 的 `probe`（`evaluate` / `wheel` / `input`）在脚本里点击 `[aria-label="全屏"]` 之后截图。

重新生成发布或验收 tgz 时，在完整源码目录运行 `npm run check` 和 `npm pack --ignore-scripts`。包内提供 Host、Web、头像、界面截图、功能 TODO、变更记录和使用说明。测试、迁移助手和验收导出 CLI 从交付 ZIP 的源码目录运行。

## 已知测试边界

- 自动开班守卫已有内存回归：`test/mode.test.js`、`test/auto.test.js` 覆盖启用后每条直接文本（含短确认「继续」「好的」与问句）开班、活跃 board 不重复、同根会话在途 start 合并、命中规则只贴候选名单且强制本回合 `swarm_assign`、无规则/`autoAssign:false` 空板与强制派工 roundNote、不注入伪用户消息、纯附件/超长按边界处理；`test/runtime.test.js` 另覆盖完成轮替换与进行轮拒绝；`test/tool-visibility.test.js` 覆盖协调者无 retained worker/auditor 时的工具守卫（含 `read`/`glob`/`grep`/`read_image` 空板只读白名单、PTC 程序入口与 fail-closed）及有 worker 后拒绝 write/edit/apply_patch/str_replace_editor；`test/config.test.js` 覆盖问句不再降级。这些证明受控 Host 接口下的逻辑，不替代首个真实模型请求中的工具可见性、真实路由和子会话激活验收。
- 关系图节点的几何断言用与实现同源的判定：圆形只有「圆心距 + 头像半径 ≤ 节点半径 − 3px」一条（`test/client.test.mjs` 的 `inside()`）。历史：六边形时代要按六条边的法线判定，4 轴 + 4×45° 采样会漏掉斜边（漏过 2.48px）；现在不要退回采样断言。验证方法：把 `inside()` 改回采样，`node --test test/client.test.mjs` 应出现 1 fail。
