# v0.7.8 评审整改清单（合并去重版）

> 来源：`docs/dsh-agy-swarm-0.7.8-代码审查与迭代计划.md` 与 `docs/dsh-agy-swarm-v0.7.8-审查与待办.md`（热心网友用 GPT 对 `63e9a21` 的评审，两份内容基本一致，这里合并去重）。
> 本文只做排期与验收口径；每条改完在这里打勾并写落点版本。

## 一、P1（先修，影响真实可用性）

| # | 问题 | 落点 | 验收 |
| --- | --- | --- | --- |
| R1 ✅0.7.10 | Web「定向消息」漏传宿主 `prompt` 需要的 `AbortSignal`，真实宿主抛 `TypeError`、收件数 0 | `src/remote.js` tell | 私信拿到宿主消息 ID；离线用例覆盖 |
| R2 ✅0.7.10 | 旧页面（A 轮）的停止/改简报/移除成员会作用到新的 B 轮——请求只带 `sessionId` | `src/remote.js` + `lib/client.js` | 请求带 `boardId` 且与当前轮次不一致时拒绝；A 页停止不影响 B |
| R3 ✅0.7.10 | 建队途中点停止后，协调者仍收到旧任务提示 | `src/runtime.js` start/startConfigured | 等待投递结束后复核轮次；停止后新增旧任务提示为 0 |

## 二、P2（下一批）

| # | 问题 | 落点 | 验收 |
| --- | --- | --- | --- |
| R4 ✅0.7.10 | 重交报告后界面仍显示「已通过」；改简报后卡片保留旧标题 | `lib/client.js` worklineFor | 评审必须绑定它评的那份报告号；「通过→重交→返工→再通过」逐步回放与宿主一致 |
| R5 ✅0.7.10 | 等待并发名额（inflight 待投递）时会被判为「停摆」，新消息把这一轮顶掉 | `src/auto.js` + `src/runtime.js` open | 有 inflight 投递时不算停摆 |
| R6 ✅0.7.10 | 并发发帖时回执显示另一条的收件人 | `src/remote.js` + `lib/client.js` | 发帖响应返回本帖编号，回执按编号取帖 |

## 三、基础设施与后续功能

| # | 事项 | 说明 |
| --- | --- | --- |
| R7 ✅0.7.11 | 可复现的发布检查 | `package-lock.json` + 可移植 `tools/test-loader.mjs` + `tools/release-check.mjs`；含 `.git` 的干净 clone/worktree 可跑测试；RC/Alpha 分通道记录，缺失 runtime 明确 SKIP；「回到最新」共用滚动稳定等待 |
| R8 ✅0.7.11 | 组队预演 + 每轮人数上限 | `tools/simulate-team.mjs` + `test/simulate.test.mjs` + `docs/simulate.md`；复用生产匹配与 plan，预演零 Host/模型调用、与实际建队一致，超限完整呈现且不裁剪名单；root 黑名单同样拒绝（#106） |
| R9 ✅0.7.11 | 导出可贴 PR 的验收单 | `tools/acceptance.mjs` + `test/acceptance.test.mjs` + `docs/ACCEPTANCE.zh.md`；按轮导出目标/改动/命令结果/具名验证者/返工项/风险与数据缺口（#81） |
| F1 ✅0.7.11 | 模型黑名单 | `blockedModels` 精确匹配 + `maxWorkersPerRound`；建队/启动/续投/tell/插件换模/恢复激活拦截，含继承路由、异步策略复检与 fresh 快照；设置页提示（#124） |
| F2 ✅0.7.11 → 重做于 0.7.12 | 侧边栏直接打开鲸群概览/讨论板 | 0.7.11 用主区 View 切换 + `#whale-pod/<tab>/<sessionId>` 深链；实机反馈「点了没反应」，且宿主里 `selectView` 到不了该 slot、`activate()` 不写 View store。0.7.12 改为**右侧栏标签**（`sidebarRightTabs.register` + `sidebar.right.pane.tab` + `openTab`）+ `agy-swarm:tab:<sessionId>` 页签记忆，删深链与死回退；不改投影协议 |

## 四、排期

1. 0.7.10：R1–R6 已全部落地（P1 三连 + P2 三连）。
2. 0.7.11：F1 + F2 + R7 + R8 + R9 在同一工作树交付，五项均已独立验收通过，并完成含真实 Edge 的统一集成验证；未发布未经整体验证的 0.7.11/0.7.12 中间拆分版。

## 五、0.7.11 增量评审逐条复核（@audit，2026-12-10）

> 对象：`docs/dsh-agy-swarm-0.7.11-代码审查与迭代计划.md`（A–G 共 7 条 P1 + 第 2 节 9 条 + 第 3 节 11 项复核）。基线 `2e8752d`（v0.7.11）。
> 方法：把每条拆成「文件:行 + 期望行为」，读实现并用只读探针复现（脚本在 `N:\pi-tmp`，不入库）；评审本身也当可疑对象，**不成立/待定都给了反驳证据**。
> 判定：**成立** = 按描述可复现；**部分成立** = 只对一半（写清哪一半）；**待定** = 需真实宿主或跨层协议改造，本轮不落半成品。
> 客户端（`lib/client.js`、`test/client.test.mjs`、`test/whale-ui.test.mjs`）由 @rail 占用，涉及条目只出结论、不改代码。

### 5.1 第 2 节「本轮新增回归」九条

| 编号 | 判定 | 证据（文件:行 / 命令） | 修复 / 结论 | 回归 |
| --- | --- | --- | --- | --- |
| 2.1 P1 旧设置页保存无关选项、清掉新策略 | **成立** | 探针 `audit-probe.mjs`：`normalizeConfig({quietMs:5000})` → `blockedModels: []`、`maxWorkersPerRound: 8`；旧 `saveConfig` 先归一请求再整块覆盖当前配置 | 修 `src/remote.js:70-95`：请求只覆盖它显式提供的字段，缺失字段取最新实时配置；显式 `[]` 仍表示清空 | `test/remote.test.js`「an older settings page that omits new fields keeps the current model policy」 |
| 2.2 P2 新设置页无法解除最后一个禁用 | **成立** | 探针 `audit-probe2.mjs`：`validateConfig({blockedModels:['']})` → `blockedModels/blockedModel/#1`；客户端 textarea `split(/\r?\n/)` 先产生空行，`cleanConfig` 在校验之后才过滤 | 客户端问题，归 @rail：校验与序列化共用同一份非空条目，非法非空项保留原始行号 | 本轮不改客户端；`test/client.test.mjs` 在 @rail |
| 2.3 P1 替补验收员继承禁用模型 | **成立** | `src/board.js:202-218` `retire()` 用 `m.route` 造替补；`src/runtime.js` 投递时才拦 → 进暂停，而新指派已写板 | 修 `src/runtime.js:498-509`：退员前校验替补路由，命中黑名单则拒绝并保留原指派（提示先 `swarm_manage model` 换到允许模型） | `test/runtime.test.js`「retiring a verifier on a blocked route…」 |
| 2.4 P1 B 的评审正文提到 A，打掉 A 的有效通过 | **成立** | 探针 `audit-probe2.mjs`（客户端纯函数 `worklineFor`）：Ada 4/4 → 追加 `@bob #6 [pass] cross-checked with @ada` 后变 2/4；`reviewTargets()` 在自由证据里任意匹配 `@别名` | 客户端问题，归 @rail：只按评审**开头结构化**的 `@别名 #报告号` 归属，不在证据正文里搜名字（与上一轮“引用错层”同类误判） | 本轮不改客户端 |
| 2.5 P2 私信成功被显示为“无人收到” | **成立** | `lib/client.js` `receiptOf` 的局部 `target` 遮住收件人；`tell` 成功只回 `{ok,messageId}` 不含 board → `list` 为空 → `composer.receipt.none` | 客户端问题，归 @rail：私信成功与公帖编号分别生成回执 | 本轮不改客户端 |
| 2.6 P2 离开会话后刷新，旧深链把用户拉回 A | **成立** | HEAD `lib/client.js:3387-3405` 写 hash；`:3416-3424` 装载时 `followDeepLink()` 无条件按 hash 导航，离开会话不清理自己写过的 fragment | 客户端问题，归 @rail：离开时清理插件拥有的 fragment，保留显式外链 | 本轮不改客户端；真宿主三场景待异机 |
| 2.7 P1 R8 错误输出覆盖输入 + 合法补丁被误读 | **成立** | 探针：`- id: agy-swarm`（短横线内联）→ `No agy-swarm entry was found`；BOM JSON → `Unexpected token '\uFEFF'`；旧 `main()` 解析失败后仍 `writeFile(out)`；`disabled: true` 的条目仍按可启动预演 | 修：新增共享 `tools/file-identity.mjs`（realpath + BigInt `dev/ino`），`simulate-team`、`acceptance` 两个 CLI 共用；simulate 识别内联 `- id:`、BOM JSON、`disabled: true` 拒绝预演（并区分未知协调者路由）、失败只写 stderr 且绝不写 `--out`；两个 CLI 的 `--out` 与输入同文件（大小写/8.3 短名/硬链接/符号链接）均拒绝 | `test/simulate.test.mjs` 新增 3 项；`test/acceptance.test.mjs`「--out cannot alias the input board snapshot…」 |
| 2.8 P1 R9 丢失无法归属的报告 / 示例进入验证摘要 | **成立** | 探针：成员表外的 `ghost` 报告正文在导出中完全消失且“数据缺口：无”；围栏内 `Tests: PASS` 进命令结果；无证据 `[pass]` 导出成“最终通过”；退役验收者的历史 pass 被判“找不到” | 修 `tools/acceptance.mjs`：新增「无法归属的报告」保留帖号与原文；跳过围栏内容；最终通过要求证据非空；已退员（`killed`）验收者的历史签收仍有效 | `test/acceptance.test.mjs` 新增 4 项 |
| 2.9 P2 R7 把“能解析到依赖”打印成“宿主身份通过” | **成立** | 探针：`packageVersions('D:/pi/dsh-agy-swarm/index.js')` 返回本仓 devDependencies 的三项 `0.2.2-rc.5` → 旧日志 “runtime identity: PASS” | 修 `tools/release-check.mjs`：拒绝插件源码入口、拒绝从插件 `node_modules` 解析的包；日志改成 “dependency identity”，不再暗示宿主可用 | `test/visual/release-infrastructure.test.mjs` 新增 2 项 |

### 5.2 第 4 节 A–G

| 编号 | 判定 | 证据 | 结论 / 修复 | 回归 |
| --- | --- | --- | --- | --- |
| A 新客户端可能缺轮次 ID | **部分成立**（客户端半边成立，Host 半边本轮不做） | HEAD `lib/client.js:3097-3110`：`run` 的 `useCallback` 依赖只有 `[sessionId]`，`board?.id` 是首帧闭包（首次渲染没有板时请求只带 `sessionId`）；`src/remote.js:26-30` 对 `undefined/null/''` 直接放行 | 客户端半边归 @rail（依赖加 `board.id`，确认框绑定打开时的 ID）。**Host 半边不能单独严格化**：缺 ID 正是“首帧还没有投影”这条合法路径的产物，先拒绝会把它变成报错（“点了没反应”），必须与客户端修复同批发布。陈旧 ID 已拒绝（0.7.10 R2） | `test/remote.test.js`「a stale panel cannot stop or mutate a newer round」（原语义保持） |
| B 公开消息滞留 / 协调者唤醒绕过准入 | **成立**（含原文明示的最后一次 await 复核） | `src/runtime.js` `drain()` 协调者分支直接 `root.steer()`（无 `assertMemberRouteAllowed`）；`agentStatus()` 根转 idle 只调 `monitor()`，而 `monitor()` 对无 worker 的板直接返回 → 停在 outbox；`startConfigured` 在 `await publish` 后只查 `current(board)`，策略在等待期间变禁仍会 `root.followup` | 修：`src/runtime.js:310` 统一准入（被禁即暂停并留可见状态）；`:485` 根转 idle 补一次 deliver（无待投递直接返回，游标只在接纳后推进）；**`:186-196` 的 followup 前再走一次 `assertMemberRouteAllowed`**，被禁则暂停协调者、零 followup | `test/runtime.test.js`「a parked coordinator mention…」「a blocked coordinator…」「a policy change during the publish window stops the coordinator followup」（publish 挂起→改禁→释放，断言 0 followup + paused + notice） |
| C 宿主/界面/验收单结论不一致 | **部分成立**（导出器与界面两半成立；不可变交付链待定） | 探针：无证据 `[pass]` → “最终通过：#7（报告 #6）—”；退役验收者的 pass → “最终通过：—”；客户端 `worklineFor` 修订后仍取旧报告（2.4 同源）。另：`report()` 只按 `posts.length+1` 编号，修订后迟到的旧成果会拿到全新报告号 | 已修验收单两处（见 2.8）。**“不可变 assignment/briefRevision”需投影 schema v2 并同时改 Host/Client/导出器**，属跨层协议迁移，本轮标待定，不做半成品 | 见 2.8；客户端归 @rail |
| D 只读预演覆盖输入 / 合法补丁误读 | **成立**（两个 CLI 均已处理） | 同 2.7；`acceptance.mjs` 旧实现只比较 `resolve(out) === resolve(board)`，Windows 大小写别名/链接仍可覆盖输入 | 同 2.7（共享 `tools/file-identity.mjs`）。**未采纳“`--out` 一律独占创建”**：会破坏“重跑同一命令”的既有语义；真实风险（错误报告写回配置、`out` 指向输入的任意别名）已由“失败不写 + 文件身份相等则拒绝”闭合 | 见 2.7 |
| E 侧栏直达的测试给了宿主没有的参数 | **成立**（两半：导航桩 + 每行整份样式） | HEAD `lib/client.js:3383-3424,3430-3444`；`test/client.test.mjs:590-595` 手工注入 `selectView`，而 `ConversationSession` 以空 owner 渲染 `header.actions`。另：`SidebarAction`/`SidebarMenuAction` 各自 `h(Style)`（当前 `lib/client.js:3375,3383`），`CSS` 模板 **85,363 字符**，即每个会话行约 2 个 ~85KB 的 `<style>` | 导航半边随 F2 右侧栏重做（@rail 改 `sidebarRightTabs.register` + `sidebar.right.pane.tab` + `openTab`，并保留主区回退）。**样式半边列入 @rail 交接**：把 `Style` 提升到插件生命周期/单一挂载点，验收“style 节点数不随侧栏行数增长、卸载后移除”；真宿主点击待异机 | 客户端测试归 @rail；样式为读代码确认（未做浏览器实测） |
| F.1 首步协调入口早于组装 | **待定** | `src/tools.js:16-26` 依赖 `register(tool, { when })`；本机只有 RC 通道，离线无法核实 Alpha `register(tool)` 是否消费第二参数 | 执行期 `rt.require` 仍在（可见性问题≠越权）。Alpha 契约需用 Alpha 宿主源码/实机复核后再改 | — |
| F.2 先开板后校验，超限留下失败板 | **成立** | `src/runtime.js` 旧流程 `open()` → `plan()` → `validateAssignments()`；超限时先 append 新板再 close，覆盖用户正在看的上一轮（旧测试甚至断言 `phase === 'stopped'`） | 修 `src/runtime.js:171-182`：候选板在内存里算 `plan`+校验，通过后才 `open` 提交；存活轮次提示恢复优先于容量错误 | `test/runtime.test.js`「automatic staffing … failed board」「…leaves the previous visible board untouched」「a live round still wins…」 |
| F.3 黑名单 / 宿主授权 / effort 混在一起 | **待定（部分）** | `src/runtime.js:203-216` 确如评审所说：`sameRoute && sameEffort` 在宿主 allowlist 之前返回（注释表明是有意：当前路由本身已授权）；“无表的同 provider/model 改 effort 由 `llm.resolveCallConfig` 裁决”只能实机验证 | 不改：当前顺序有明确语义，属宿主契约边界；需真宿主四组用例（无表改 effort / 有表排除父模型 / 非法 effort / live 与投影不一致） | 现有 `test/runtime.test.js`、`test/runtime-route.test.js` 保持绿 |
| F.4 静默不等于可丢弃未结工作 | **成立但待定** | `src/auto.js:27-36` 用“最后帖时间 + working + busy”判活；`src/runtime.js:483-490` `busy()` 只看在途投递槽；`drain()` 容量拒绝后释放槽、游标不推进 | 需引入“持久待办”状态与显式换轮/归档语义（跨 auto/runtime/board 投影），本轮不做半成品 | — |
| G.1 发布门禁只看退出码 | **成立** | 实测 `node tools/release-check.mjs` → `PASS lockfile / SKIP rc / SKIP alpha / RESULT: 0 passed, 2 skipped`、退出码 0 | 修 `tools/release-check.mjs`：新增 `--strict`，支持通道缺 runtime 即非零；默认诊断模式保持原语义。依赖身份与“宿主可用/浏览器/模型”在输出里分开表述 | `test/visual/release-infrastructure.test.mjs`「strict release mode fails…」 |
| G.2 安装事务未闭环 / 缺直接 peer | **部分成立**（peer 已补齐；安装事务待实机） | `tools/install-local.sh:34-64` 仍是手工换模块 + 只改 `manifest.dependencies`；`index.js:1-3` 直接 import `@deepseek-ai/cordis`、`@deepseek-ai/schemastery`，原 peer 未声明这两个包 | 2026-12-11 coordinator 已补 `@deepseek-ai/cordis ^4.0.4`、`@deepseek-ai/schemastery ^3.19.0`（`optional: true`）并同步 lock 根节点，`checkLockfile` 通过 → 该半条关闭；安装/回滚仍需真 profile 与解包实测 | `test/visual/release-infrastructure.test.mjs` 5/5 |
| G.3 回执语义 | **成立** | 同 2.5，`lib/client.js` `receiptOf` 局部变量遮蔽 | 客户端归 @rail：返回窄类型回执（privateAccepted / publicCommitted / inboxAccepted），不靠整板猜 | 本轮不改客户端 |
| G.4 热更新 / 持久化边界 | **待定** | `src/remote.js` `setMode` 的 flush 与 `index.js:149` 的 dispose→interrupt 只能真宿主验证；“内存已生效 / 持久化未确认”需要 `flush` 返回 false/抛错两种实测 | 不落代码；异机按评审脚本验证 | — |

### 5.3 第 3 节上一轮 11 项的落点

| 原项 | 本轮判定 | 说明 |
| --- | --- | --- |
| 1 自动首步派工 | 待定 | `index.js:162-166` 确在 `user/message` 写入后异步 `startConfigured`；“空队/首答即结束”需真实首包验证，与 F.1 同源 |
| 2 Alpha 角色工具可见性 | 待定 | 同 F.1：离线无法核实 Alpha `register(tool)`；执行期角色门仍在 |
| 3 生命周期和晚到启动 | 部分修复（残留成立） | `current(root, board.id)` 已挡住旧协调提示；但 `startConfigured` 在轮次已被替换时仍返回 `mode:'auto'`（成功语义），属 F.4 的同一族问题，待定 |
| 4 跨轮写操作 | 见 A | Host 拒绝陈旧 ID，缺 ID 放行；Web 首帧闭包问题属实 |
| 5 Web 私信 | 原故障已修；残项见 2.5 | AbortSignal 与 `messageId` 已具备（`src/remote.js:135-156`） |
| 6 显式路由和推理强度 | 见 F.3 | 待定 |
| 7 交付绑定简报版本 | 待定 | `report()` 不引用收到过的简报版本；同 C 的不可变链路 |
| 8 实时进度和回放 | 客户端（@rail） | `worklineFor` 重交分支已按报告号（0.7.10 R4），修订分支仍取旧帖（2.4/2.6 同源） |
| 9 投递回执 | 部分修复（界面残项） | `src/remote.js:124-147` 返回本次帖号属实；整板快照与“已登板/已被接纳”未区分，属 G.3 |
| 10 Alpha 紧凑面板 | 待定（客户端） | `conversation.session.panel.section` 注册仍无 `label`；Alpha 过滤规则需真宿主确认 |
| 11 可复现发布与回滚 | 见 G.1/G.2 | 锁文件与 loader 已改进；安装回滚未闭环 |

### 5.4 明确不采纳 / 反驳

1. **A 的“Host 对缺 `boardId` 一律拒绝”**：本轮不采纳。缺 ID 的主要来源是客户端首帧闭包，同步严格化会把合法操作变成错误；必须与客户端修复同批发布。陈旧 ID 已拒绝。
2. **D 的“`--out` 默认独占创建”**：不采纳。它破坏重跑同一预演命令的语义，而真实 P1 风险（错误报告写回、`out` 指向输入）用“失败不写 + 同文件检测”即可闭合。
3. **F.3 的“显式选择先判宿主 allowlist”**：不改。`sameRoute && sameEffort` 提前返回的语义是“当前正在使用的路由已获授权”，改成先查 allowlist 反而会在无表时误拒当前路由；effort 的合法性由 `resolveCallConfig` 裁决。
4. **G.1 的“缺通道直接非零”**：不采纳为默认行为。`release-check` 的默认定位是诊断（帮助文本已写明），发版门禁用新增的 `--strict`，两者语义分开。
5. **C 的完整“不可变交付链”**：待定，不做半成品——需要投影 schema v2 与 Host/Client/导出器同批迁移。

### 5.5 verifier-2 复审（#24）三项变更请求的闭环

| 复审缺口 | 处理 | 证据 |
| --- | --- | --- |
| **D**：`acceptance.mjs` 只比较 `resolve()`，`--board board.json --out BOARD.JSON` 仍会覆盖输入 | 新增共享 `tools/file-identity.mjs`：`realpath`（解析大小写别名与符号链接）+ BigInt `dev/ino`（解析硬链接）；`simulate-team.mjs` 与 `acceptance.mjs` 都改用 `sameFile()`，在写之前拒绝；错误路径不写 out | 探针 `audit-probe3.mjs`：`BOARD.JSON`、硬链接、8.3 短名（`AUDIT-~1\BOARD~1.JSO`）三种别名均 `status:1`、`inputUnchanged:true`、stderr 命中 `must not overwrite`；正常 `--out` 仍写成功；坏 JSON 输入 `status:1` 且不创建 out。回归见 `test/acceptance.test.mjs` 新增用例（大小写/硬链接/可用符号链接/8.3 短名 + 错误不写 + 正常写） |
| **B**：`startConfigured` 在 `await publish` 后只查 `current(board)`，未再走准入就 `root.followup` | `src/runtime.js:186-196` 在 followup 前调用 `assertMemberRouteAllowed(root, coordinator)`；命中则 `pause()`（协调者 paused + notice），**零 followup**；`delivery='prompt'` 不产生唤醒，只写 roundNote | 确定性回归 `test/runtime.test.js`「a policy change during the publish window stops the coordinator followup」：`flush` 挂起 → `blockedModels:['test/base']` → 释放，断言 `coordinatorInbox:0`、`state:'paused'`、`fault` 为黑名单消息、存在 notice；`--test-name-pattern="publish window"` 单跑通过 |
| **D**：`disabled: true` 仍被当作可启动预演 | `parseConfiguration` 返回 `{config, coordinatorRoute, disabled}`；`simulateTeam` 接受加载文档并直接拒绝禁用条目；禁用的 `agent-default-model` 视为路由未知；未知协调者路由进 `notices`（禁用/未解析/可用三态可分辨） | 回归 `test/simulate.test.mjs`：`disabled` 解析 + `simulateTeam` 拒绝 + CLI `status:1` 且不写 out；id-only / name-only / 默认模型短横线 id 对照；未知路由 notice。探针 `audit-probe3.mjs` 输出 `disabled:true`、`threw:"…disabled (disabled: true)…"`、`wroteOut:false` |
| **E 报告完整性**：原评审 124 行还要求两个行入口的整份 `Style` 提升到插件生命周期 | 补判定为 E 的**样式半边**（成立）：`SidebarAction`/`SidebarMenuAction` 各自 `h(Style)`，CSS 模板 85,363 字符；列入 @rail 交接（本报告不改客户端） | 读代码确认 `lib/client.js:3375,3383,1481`（样式数量与行数线性相关）；浏览器节点数实测留给 @rail/异机 |

### 5.6 验证记录

- 接手基线：工作树已含 @rail 的 F2 客户端改动，`npm test` = **197 tests / 183 pass / 0 fail / 14 skipped**（brief 里的 192/178 是 @rail 改动前的数，**不是回退**）。
- 本批新增 15 项回归（remote 1、runtime 5、simulate 3、acceptance 4、release-infrastructure 2），另更新/改写 3 项旧断言（容量失败板、release-check 身份、release 参数）。
- 最终 `cd /d/pi/dsh-agy-swarm && npm test` = **213 tests / 199 pass / 0 fail / 14 skipped**；14 项跳过全部是未设置 `SWARM_PREVIEW_BROWSER_TEST=1` 的真实 Edge 用例，与基线一致。
- 2026-12-11 01:00 coordinator 补齐 G.2 的 peer（cordis/schemastery）与 lock 根节点、并在 `docs/simulate.md` 补了 `--out`/stderr 说明。复核：`checkLockfile` PASS；**除 @rail 正在改的 `test/client.test.mjs`、`test/whale-ui.test.mjs` 外，其余 16 个测试文件 156 tests / 142 pass / 0 fail / 14 skipped 全绿**（当时全量的 2 项失败仅来自 @rail 编辑中的 `lib/client.js`，与本次修复和 peer/lock 改动无关）。
- verifier-2 复审后（#24）新增 5 项回归（runtime 1、simulate 3、acceptance 1）并加共享 `tools/file-identity.mjs`；其余 16 个测试文件 161 tests / 147 pass / 0 fail / 14 skipped。@rail 的客户端改动落定后复跑**全量 `npm test` = 216 tests / 202 pass / 0 fail / 14 skipped**；B 的 followup 回归用 `--test-name-pattern="publish window"` 单独复跑通过。
- 只读探针：`node N:/pi-tmp/audit-probe.mjs`、`node N:/pi-tmp/audit-probe2.mjs`、`node N:/pi-tmp/audit-probe3.mjs`（临时件，不入库）。
