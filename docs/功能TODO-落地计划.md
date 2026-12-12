# Whale Pod 功能 TODO 落地计划

> 基线：`D:\pi\dsh-agy-swarm` 的 **0.8.7-rc.2**（代码基线 `6af0c73`，与本文撰写时的 `15dcabb` 相比只多了一处 `switchModel` 投递释放修复，不影响本文的文件与函数判断）。
> 本文只做实施设计，不代表这些新功能已经实现或测试已经通过。
> 宿主事实通过本机 DSH `0.2.2-rc.5` 的运行时 Inspect 核对；Alpha `0.2.3-alpha.4` 必须另测，不能由 RC 结论代替。
> 在 0.8.7-rc.2 上实跑：默认 297 项 / 270 通过 / 0 失败 / 27 项 Edge 条件跳过；`SWARM_PREVIEW_BROWSER_TEST=1` 为 297/297/0/0（exit 0）。交付包 tgz 解包后的 44 个文件也已与包内 `源码/` 逐字节核对一致。

## 0. 排期结论

工作量口径：**S** = 半天内、纯 Client；**M** = 1–2 天，可改插件 Host 并增加插件自己的 Remote；**L** = 需要 DSH 新公共能力、跨进程 receipt、或新的持久化/查询层。插件自有 Remote 归为 M，不与“需要改 DSH 宿主”混为一谈。

| 顺序 | 条目 | 档位 | 当前能否完整落地 | 关键边界 |
| --- | --- | --- | --- | --- |
| 1 | P1 交接待办直达 | S | 能 | 只改 Client；复用投影、成员卡和 `openPost`，不增加写操作 |
| 2 | P1 设置页组队预演 | M | 能 | 把纯预演核心移入发布包内的 `src/`，增加只读 `previewTeam` Remote |
| 3 | P1 简报变更对照与草稿保留 | M | 能 | 后端已有 `expectedBriefNo` 防覆盖；主要补编辑器的差异、影响确认和草稿版本 |
| 4 | P2 可分享诊断摘要 | M | 能 | 白名单汇总；配置来源不能确认时明确为 `unknown` |
| 5 | P2 安静时段与一次性提醒 | M / L | 应用内提醒能；后台/系统通知不能 | 应用内版本只在 Client 展示；后台通知阻塞于宿主通知与调度能力 |
| 6 | P2 执行范围与工作树交接 | M / L | 公开记录可支撑的摘要能；可靠实际改动全集不能 | 文件清单只认明确报告段；真实目标分支和持久化改动记录不能猜测 |
| 7 | P2 大板按需取帖 | M 测量 / L 实施 | 完整传输优化现在不能做 | 阻塞于宿主参数化投影/窗口读取；单加 Remote 仍会下发整板 |
| 8 | P3 轮次对比与实际用量 | M 最小 / L 完整 | 当前轮简报版本对比能；真正跨轮与费用需新层 | 当前投影会替换旧 board；token、成本、排队时长阻塞于可靠树级用量 |

**先做交接直达和设置页预演。** 二者直接对应维护者排期的前两项，用户价值立刻可见，而且不改 v1 写路径。简报编辑放第三：它虽然已有防覆盖后端，但涉及保存中继续编辑、并发冲突和历史签收，交互回归面更大。

建议每个 P1 单独 PR；不要把新功能悄悄塞进已经验收中的 0.8.7-rc.1。P2 先交付不伪造事实的最小版本，大板和实际用量在宿主能力到位前只保留测量与未知态。

## 1. 必须保持的仓库约束

1. **协议兼容**：`src/board.js:50-57` 的 delta `version: 1`、`plugin:dsh-agy-swarm/change`、`agySwarm` 均保持不变。新增事实只能作为可选字段；旧板缺字段时显示未知，不能重编号或改写历史帖。
2. **事实只有一份**：简报、报告、签收继续由 `src/facts.js` 的 `indexHistory()` / `deliveryFacts()` / `currentReport()` / `currentPass()` 判定。UI 不得用孤立 `member.verdict` 另造“通过”。
3. **现有 13 个 Remote**：`src/rpc-contract.js:7-12` 为 `config/saveConfig/options/models/modelInfo/start/post/tell/revise/removeMember/stop/setMode/recoverMember`。新增只读端点必须同步 `src/service.js`、`src/typert.js` 生成物及 Client descriptor，不可绕过参数白名单。
4. **Client 不是 ESM 包**：`lib/client.js` 是自包含 ModuleLoader bundle；`tools/sync-wire.mjs` 只同步 RPC/ALIAS/CONFIG_POLICY/FACTS/DELIVERY 标记区。任何新的共享纯函数都必须接入同一同步门禁，不能复制后靠人工记得同步。
5. **发布包没有 `tools/`**：`package.json:26-39` 的 `files` 包含 `src` 和指定文件，不包含 `tools/simulate-team.mjs`。因此 Host Remote 不能在生产包里 import 这个 CLI；纯核心必须先移到 `src/`。
6. **窄栏共用一棵树**：主区和右栏都走 `SessionPage`（`lib/client.js:3842-3844`）。新增定位、编辑和摘要只能在同一组件树完成，样式继续使用主题 token，并覆盖右栏 380/420/600px。
7. **测试风格**：纯函数与组件 VM 用例放 `test/client.test.mjs`；协议/Remote 放 `test/board.test.js`、`test/remote.test.js`；预演生产一致性放 `test/simulate.test.mjs`；真实 Edge 由 `SWARM_PREVIEW_BROWSER_TEST=1` 门控。Edge 未开启时必须显示 skipped，不能算 pass。
8. **当前测试证据的边界**：上述 295 项全部运行在本仓库的离线 harness，Host 使用受控替身；即使真实 Edge 295/295，也**没有连接真实 DSH 宿主、真实 provider 或真实模型**。这些结果可作为合并基线的回归证据，不能替代 `TESTING.md` 的真实宿主、真实路由、重开与跨进程验收。
9. **混合 Client 的强制门禁**：`lib/client.js` 是单一生成/手写混合文件。共享区域只能由 `node tools/sync-wire.mjs --write` 生成，提交前以无 `--write` 的 `node tools/sync-wire.mjs` 检查漂移，并通过 `npm run check`；不得只手改同步副本。

---

## 2. P1：交接待办直达

### 用户能感知的完成态

交接摘要按“需要我处理 / 等待成员 / 等待签收”分组；点击一条待办会展开正确成员卡，滚动并聚焦到带具体帖号的阻塞、简报或交付区，不再让用户逐卡寻找。

### 最小实现范围

- `lib/client.js:1359`：保留 `handoffItems()` 作为成员级事实汇总，新增纯函数 `handoffActions(board, history)`，把现有 `pendingNos/openBrief/unsignedReports/unverified/paused` 展平为动作行。不要另写一套待办判定。
- 动作行至少包含 `{ id, group, memberId, kind, postNo, postNos, targetSection }`。同一帖只在最高优先级组出现：暂停、未核实或缺失验收人归“需要我处理”；已投递但未完成的简报及未接纳积压归“等待成员”；当前有效待审报告归“等待签收”。
- `lib/client.js:3422`：改 `HandoffPanel`，以动作行而不是“一名成员一行”渲染；排序固定为组序、帖号、成员名，避免投影更新时跳动。
- `lib/client.js:3844`：在 `SessionPage` 增加 `memberFocus` 状态和 `locateHandoff(action)`。该函数只清成员搜索、切到 members、记录 `{ boardId, memberId, section, postNo, nonce }`；不得调用 `post/tell/recoverMember/revise/start`。
- `lib/client.js:3438`：`MemberCard` 接收 `focusTarget`，用 effect 展开 `detailsOpen`；成员根节点增加 `data-member-id`，阻塞区、简报区、交付区增加稳定 section 标识。目标区展示对应 `#帖号` 锚点并 `focus({preventScroll:true})` + `scrollIntoView({block:'center'})`；原帖全文仍复用 `openPost(no)`。
- 只新增中英文字典和 CSS。无需 Remote、Session 事件或配置迁移。

### 风险与兼容面

- 不改 v1、board 写路径或模型唤醒；这是硬性验收，不只是实现意图。
- 目标帖已经不存在时退化为成员卡并提示“该帖已不在当前投影”，不能抛异常。
- 主区/右栏同时挂载时，目标状态必须带 `sessionId + boardId`，防止旧轮焦点落到新轮同名成员。
- 焦点区标题、长路径和多个帖号在窄栏必须换行；不新增固定像素 `min-width`。

### 验收方式

- `test/client.test.mjs` 新增 `handoffActions` 用例：构造两名返工 worker、同一 verifier 的两份待审报告、一名排队成员，逐项断言组、成员 ID、section 和帖号；再处理其中一项，断言新投影中的动作自动消失。
- 组件用例点击每个动作，断言成员卡展开和焦点目标；spy 所有写 Remote，浏览、排序、切页和重开后调用数均为 0，board posts 不变。
- `test/visual/preview-harness.test.mjs` 增加真实 Edge：主区与 420px 右栏逐项定位，检查焦点、滚动位置和横向溢出；随后由另一投影副本处置条目，两处都不再显示该项。
- 命令：
  - `node --loader ./tools/test-loader.mjs --test test/client.test.mjs`
  - `SWARM_PREVIEW_BROWSER_TEST=1 node --test test/visual/preview-harness.test.mjs test/whale-ui.test.mjs`

### 工作量

**S**。现有事实模型和成员卡已足够，主要是动作投影与焦点管理。

---

## 3. P1：设置页组队预演

### 用户能感知的完成态

设置页输入示例任务即可看到逐条规则的命中/未命中原因、实际关键词、成员与工作组、验收归属、继承路线、黑名单冲突和超限成员；未保存草稿也能预演，且不会写板、保存配置或启动子会话。

### 最小实现范围

1. **先抽纯核心，不能直接复用整个 CLI 文件。**
   - 新建发布包内的 `src/simulate.js`：移入 `tools/simulate-team.mjs:95-102` 的路线规范化、`139-222` 的 `simulateTeam()` 及其纯辅助函数。
   - `tools/simulate-team.mjs` 保留 YAML/JSON、文件、参数和输出职责，从 `src/simulate.js` import 并继续 re-export `simulateTeam`，保持现有 CLI/测试调用兼容。
   - 扩充稳定结果为 `ruleEvaluations[]`（规则 id/name、顺序、enabled、any/all、命中与缺失关键词、未命中原因）以及成员 `group`；保留现有 `matchedRules/members/counts/limit/notices`，避免 CLI 文本输出回归。
2. **增加插件自己的只读 Remote。**
   - `src/rpc-contract.js`：增加 `previewTeam: 'profile'`。
   - `src/remote.js`：实现 `previewTeam(args)`，参数白名单仅 `{ objective, config, coordinatorRoute? }`；调用 `src/simulate.js`，不得调用 `rt.startConfigured/open/publish/deliver`，也不得调用模型目录。
   - 默认继承路线通过可选 `ctx.get('agentDefaultModel')?.currentSelection()` 获取；拿不到就传 `null`，沿用现有“协调者路线未知”提示。不要把 Provider 目录里的第一个模型当协调者。
   - `src/service.js` 增加委托；运行 `node tools/sync-wire.mjs --write` 更新 RPC 描述符和 `lib/typert.host.js`。
3. **设置页只提交内存草稿。**
   - `lib/client.js:2960` 的 `SettingsPage` 增加 `TeamPreview` 区域，放在团队生成器与规则列表之间；点击时取 `draftRef.current`，经 `cleanConfig()` 后调用 `previewTeam`，绝不调用 `saveConfig`。
   - 请求带递增 request id 和编辑 revision；旧响应不能覆盖新输入/新草稿的结果。校验失败和黑名单冲突显示在预演卡内，沿用现有字段错误定位。
   - 明示“按当前默认协调者模型预演；会话临时换模可能不同”。无默认路线时显示未知，不伪造继承结果。
   - 新 Client 对旧 Host 的 `METHOD_NOT_FOUND` 只禁用预演卡并提示升级，不影响其余设置页。

### 风险与兼容面

- 不触碰 v1 board；新增 profile 只读 Remote 是唯一协议面变化。
- 预演只表示初始 `plan()`，不预测动态 `swarm_assign`、容量排队或后续故障；UI 必须保留这一边界。
- `maxWorkersPerRound` 继续只标超出者，不自行裁剪团队；`any/all`、多规则并集、规则顺序必须与 `resolveAutoAssignment()` 完全一致。
- CLI 现有稳定 JSON 的顶层键测试需要随新增字段更新，但不能删除原有字段或改变退出码语义。

### 验收方式

- `test/simulate.test.mjs`：同一配置/任务分别跑 CLI 与 `src/simulate.js`；保留并扩展“与真实 `SwarmRuntime.startConfigured()` 成员名、角色、group、reviewer、完整 route 一致”的断言。预演期间 `listModels/resolveCallConfig/startActivation` 均为 0。
- `test/remote.test.js`：验证 `previewTeam` 参数白名单、草稿不被写入 `configEditor`、默认路线缺失为未知、旧配置快照不被结果修改。
- `test/client.test.mjs` 设置页 harness：未保存修改先体现在请求 payload；无命中、规则 disabled、命中多组、继承路线未知、黑名单冲突、超限均有可见结果；调用记录中没有 `saveConfig/start/post/tell/recoverMember`。
- 真实 Edge 在 560px 与 800px 设置页操作上述场景，长模型 ID/关键词无横向溢出，迟到的旧预演响应不覆盖新结果。
- 命令：
  - `node --loader ./tools/test-loader.mjs --test test/simulate.test.mjs test/remote.test.js test/client.test.mjs`
  - `SWARM_PREVIEW_BROWSER_TEST=1 node --test test/visual/preview-harness.test.mjs`
  - `npm run check`

### 工作量

**M**。不需要 DSH 新能力，但需要安全抽取生产纯核心并增加一个插件 Remote。

---

## 4. P1：简报变更对照与草稿保留

### 用户能感知的完成态

修改已开工成员的简报前，用户能看到新旧差异、将失效的报告/签收及重新投递影响；并发保存被拒绝后，自己的草稿仍在，可复制、对照最新版并以其为新基线手工合并，旧签收始终能从历史交付区回到原帖。

### 最小实现范围

- **后端防覆盖已经存在，不重写协议。** `src/board.js:231-239` 的 `revise(...expectedBriefNo)` 已在版本不符时拒绝，`src/remote.js:238-247` 已传递该参数；继续以它为最终闸门。
- `lib/client.js` 纯函数区新增：
  - `briefChangePreview(board, member, history, baseBriefNo, draft)`：用 `briefOf()` 取基线/最新版，用 `history.forMember(member)` 找当前报告和评审；输出差异行、影响帖号及 `stale`。
  - 有界 line diff（共同前后缀或有大小上限的 Myers），超长中段折叠，不能在 10,000 字简报上做无界 O(n²) 矩阵。
  - `briefDeliveryHistory(board, member, history)`：按简报帖分段列历史报告/评审，只标“历史记录，不代表当前通过”；结构化记录按 `fact.briefNo/reportNo`，旧记录只按现有 `briefOf/reviewOf` 格式，不发明归属。
  - `createBriefDraftBook()`：以 `memberId` 为键保存 `{ text, baseBriefNo, revision }`，参照 `createComposerDraftBook()` 的对象身份确认机制。
- `SessionPage` 按 `[sessionId, boardId]` 创建 brief draft book，使成员页切走再回来仍保留未保存简报；换会话/轮次清空，不写 localStorage。
- `MemberCard:3441-3504` 的编辑区改为明确两步：编辑 → 影响确认 → 调现有 `revise`。确认中列出 @成员、基线简报 #、当前报告 #、评审 #、重新交付提示，并提供原帖链接。
- 保存时记录提交 revision；请求期间继续输入的内容不能在成功响应后被清掉。若提交版本未再编辑才清除草稿，否则只更新已保存基线并继续显示未保存状态。
- 冲突条内同时显示“最新版”和“我的草稿”，提供复制两者及“以最新版为比较基线”；**不自动三路合并、不覆盖草稿**。用户手工合并后再次经过影响确认。
- `DeliveryChain` 增加可折叠历史交付区，旧 pass/changes 仅作历史证据；当前通过仍由 `currentPass()` 决定。
- 无需新 Remote、无需新 Session 事件。

### 风险与兼容面

- `revise` 已会把 `report` 归零、`verdict` 置 pending 并触发 `publish/deliver`；确认框必须明确这是写操作，不能做成“保存差异但旧签收仍有效”的错觉。
- 历史签收不能被重新计入当前通过，也不能因验收员后来退休而改署名。
- 草稿只存活于当前面板和轮次，避免把敏感任务正文持久化；重开面板后恢复草稿不属于本最小项。
- 主区与右栏仍各有草稿；不能用同名成员把另一轮草稿带过来。

### 验收方式

- 扩展 `test/client.test.mjs:1218` 的现有冲突用例：A 基于 #2 编辑，B 先保存成 #5，A 再保存必须仍提交 `expectedBriefNo:2`、board 不新增；随后草稿可 copy，最新版可见，rebase 后草稿正文不变。
- 增加“保存中继续编辑”用例：迟到的成功响应不能清除后输入文本；切 members→overview→members 草稿仍在，换 board 后清空。
- 差异/影响用例：有 pending report、changes、pass 各一份，确认列出的失效帖号正确；新简报保存后 `currentPass()` 为 false，历史区仍能打开旧评审，且不把旧 pass 算当前通过。
- `test/remote.test.js:265` 与 `test/board.test.js:64` 的现有 stale revision/旧报告拒收断言必须原样通过。
- 真实 Edge 在 420px 右栏完成编辑、冲突、复制、rebase、再次确认；长 diff 不顶出窄栏。
- 命令：
  - `node --loader ./tools/test-loader.mjs --test test/client.test.mjs test/remote.test.js test/board.test.js`
  - `SWARM_PREVIEW_BROWSER_TEST=1 node --test test/visual/preview-harness.test.mjs test/whale-ui.test.mjs`

### 工作量

**M**。主要是编辑器状态机和历史证据 UI；后端已经有正确的并发保护。

---

## 5. P2：大板按需取帖

### 用户能感知的完成态

首屏只传最近窗口，跳到任意帖号时精确补齐前后文；翻页同时追加新帖不重复、不遗漏，历史前缀与完整板一致。

### 当前阻塞与最小可行版本

- 当前 `src/board.js:122` 的 `wire.view` 就是整个 `state.board`；`SessionPage:3849` 直接 `useProjection('agySwarm')`。`Timeline:3342-3366` 只限制 DOM 窗口，**不减少 Host→Client 传输**。
- 本机 RC Inspect 的 `sessionProjections.register/view/snapshot` 都没有按 board/帖号传参的 wire 查询面。因此完整传输优化**阻塞于宿主 `sessionProjections` / Client `useProjection` 的参数化窗口读取与增量订阅能力**。
- 只新增 `boardPage` Remote 而保留 `agySwarm` 整板 wire，仍会在每次更新传整板，是假优化；不要这样验收。
- 现在可做的最小版本是**测量与门槛**：新建 `tools/bench-board.mjs`，用 schema 合法的 100/1,000/10,000 帖快照输出完整 JSON 字节数、纯 `indexHistory()` 折叠耗时和 Edge 首屏/跳转数据；真实宿主传输字节、p95 必须在 RC/Alpha 真实例另采，不能用 preview 假 Remote 数字代替。

### 宿主能力到位后的实现范围

- 宿主提供带游标的投影 view/订阅后，新增 `agySwarm` 兼容窗口层：成员与当前交付摘要保持稳定，posts 以 `before/after/limit` 或等价游标读取；Client 以 `post.no` 为身份合并窗口。
- `indexHistory` 所需的历史前缀必须由 Host 维护或可按段求值；不能让 Client 在缺前缀时猜当前 pass。跳帖时返回目标前后文和缺口标记。
- 旧 Host 没有窗口能力时继续读现有整板投影；不得改变旧 `agySwarm` 的含义让旧 Client 突然只能看到尾页。

### 风险与兼容面

- 最大风险不是列表渲染，而是 `deliveryFacts/currentPass/boardAt` 依赖有序历史；局部窗口若直接喂给现有 reader 会伪造“缺报告/未通过”。
- 追加时按帖号去重，缺口显式保留；不得用数组下标当帖号。
- 大板优化不能顺手改变事件编号或删除历史帖。

### 验收方式

- 新增 `test/board-window.test.mjs`：100/1,000/10,000 帖，随机向前翻页并并发 append；合并结果无重复/遗漏，已取前缀逐帖等于完整板，缺口为未知而不是失败结论。
- 性能测试每档至少 30 次首屏与跳转，报告 p50/p95、实际传输字节和 Host/Client 版本；没有真宿主数据时结论只能是 `INCOMPLETE`。
- Edge 命令可复用 preview harness，但真宿主传输矩阵要加入 `TESTING.md`，不能用 Edge 门控用例替代。

### 工作量

**M（测量工具）/ L（真正实现）**。在宿主窗口 API 出现前，不承诺完整功能交付。

---

## 6. P2：安静时段与一次性提醒

### 用户能感知的完成态

用户只接收自己订阅的暂停、返工、等待决策和全部通过提醒；同一原因最多提示一次，可设安静时段或临时静音，重开和浏览旧帖不会再次骚扰或唤醒模型。

### 最小实现范围（应用内版本）

- `lib/client.js` 新增纯 `reminderEvents(board, history)`：从现有事实生成稳定事件：
  - 暂停：对应 pause notice 帖号；
  - 返工：`reviewOf(post).verdict === 'changes'` 的评审帖号；
  - 等待决策：未核实/缺验收人等 handoff 动作的 member+brief+report 标识；
  - 全部通过：当前 retained workers 全部 `currentPass()`，以最后一份有效签收帖及 roster 指纹作为事件身份。
- 新增模块级 reminder store，主区和右栏共享同一 Client 模块实例；`localStorage` 只存订阅、安静时段、muteUntil 和已见事件 ID，不存任务正文。存储不可用时退化为内存去重。
- 首次启用或首次打开一个已有 board 时先把当前事件标为已见，不回放历史提醒；之后仅对新事件提示。安静/静音期间的事件直接记为已见，不在解除后集中补发。
- `ReminderControls` 复用于设置页与交接面板，文案明确“仅控制本浏览器的界面提醒，不暂停成员，也不改变 monitor 的 `quietMs`”。跨午夜时段用纯函数按本地墙钟判断；开始等于结束定义为关闭安静时段。
- 提醒点击复用本计划的 handoff 定位；没有可定位目标时只打开 overview。
- 不改 `src/runtime.js:496-518` 的 monitor，不新增 board 帖，不调用任何写 Remote。

### 完整后台版本阻塞

DSH 未运行、浏览器未打开时的系统通知和跨设备调度，**阻塞于宿主通知服务及 durable scheduler/reminder 查询 API**。当前 `schedule` 事件存在不等于插件已有可投递系统通知的公共契约；不能把应用内 toast 宣称为后台通知。

### 风险与兼容面

- 以帖号/事实 ID 去重，不以“原因文字”全局去重，否则同一成员第二次独立返工会被吞掉。
- 主区/右栏双挂载只提示一次；localStorage 异常、重放、历史回放均不能写 Session。
- 全部通过事件在新成员或新简报出现后必须重新计算，不能沿用旧 roster 的“全通过”。

### 验收方式

- `test/client.test.mjs`：同一事件重复投影、主区+右栏、重开、旧帖回放各一次，提示计数均为 1；不同评审帖的两次返工各提示一次。
- 安静时段覆盖跨午夜、临时静音、解除不补发、localStorage 抛错；全部通过在新简报后撤销。
- 所有浏览/静音操作的 `post/tell/start/recoverMember/revise` 调用为 0，posts 数不变。
- 真实 Edge 同步挂载两种形态并验证 420px 控件布局。

### 工作量

**M（应用内）/ L（后台系统通知）**。

---

## 7. P2：可分享的诊断摘要

### 用户能感知的完成态

用户可预览并手工复制一份脱敏 Markdown，看清插件版本、配置来源、当前轮次、成员/收件状态、失败类别和时间；默认不含私信、草稿、凭据、绝对路径和任务正文。

### 最小实现范围

- `src/remote.js:97-100` 的 `config()` 做**附加式**响应扩展：`{ config, meta: { pluginVersion, configSource } }`，旧 Client 只读 `.config` 不受影响。
- 版本从包 `package.json` 静态 JSON import 取得，不读 profile 文件路径。配置来源只有在 `configEditor.configuration()` 能明确对应 entry 和层值时才返回已核实来源；初版宁可统一 `unknown`，不能根据“存在 override 字段”猜整份配置来源。
- `lib/client.js` 新增 `diagnosticSummary(board, history, meta)`，采用**字段白名单**而不是先拼接再正则脱敏：
  - board：ID、phase、帖子数、首/末帖时间；
  - 成员：别名、角色、state、started、verified verdict、brief/report/review 帖号；
  - 收件：cursor、pending 数、`deliveryHold`、recovery 类别；
  - 失败：只输出固定类别（capacity/closing/blocked/unauthorized/aborted/unavailable/unknown），不复制原始 `fault`。
- 不读取 `draftBook`、brief draft、objective、post.text、member.brief、cwd、checkout.path/repositoryRoot、配置 rules 正文或任何凭据服务。
- `SessionPage` 增加“诊断摘要”按钮，用户点击时才调用 `config` 取 meta；预览弹层复用主题组件模式，复制逻辑从 `copySummary` 抽成通用 `copyText`，不自动联网、不自动上传、不写运行状态。

### 风险与兼容面

- 允许列表比路径正则更可靠；模型错误文本可能含 URL、token 或绝对路径，所以原始 fault 永不进入默认摘要。
- 只有当前 board；没有历史轮次时明确写“历史轮次未知”，不能从 Session 名称推测。
- RC 可静态 JSON import 不代表 Alpha 已验证；需在两个 Node/Host 通道各跑一次。
- 弹层与长成员表在右栏不能形成双滚动或横向溢出。

### 验收方式

- `test/client.test.mjs` 用 canary 构造目标、简报、私信草稿、伪 token、Windows/POSIX 路径，断言输出均不包含 canary；成员状态、0 待收、真实时间与 unknown 来源仍准确。
- `test/remote.test.js`：旧 `config` 字段不变、meta 可省略/为 unknown、响应 snapshot 不可反向修改实时配置。
- 真实 Edge 点击预览和复制，剪贴板与预览逐字一致；所有写 Remote 为 0，断网不影响生成。
- 命令：`node --loader ./tools/test-loader.mjs --test test/client.test.mjs test/remote.test.js`，再跑设置/会话 Edge 文件。

### 工作量

**M**。不需要 DSH 新接口，但需要 Host 元信息和严格的脱敏测试。

---

## 8. P2：执行范围与工作树交接

### 用户能感知的完成态

成员卡集中展示当前简报约定的范围、cwd/worktree、工作分支、基准提交、目标分支（未记录则未知）和报告明确列出的交付文件；两名成员报告同一路径时互相提示并可跳到双方报告。

### 最小实现范围

- 新建 `src/report-facts.js`，把 `tools/acceptance.mjs:95-189` 的 section label 与 `extractReportSections()` 抽为共享纯函数；验收 CLI 改从该模块导入，避免 UI 与导出器各写一套解析。
- 在同一模块新增保守的 `changedFileList(reportText)`：只接受“变更文件/Changed files”等已识别段中的列表项或反引号路径；普通散文、围栏示例、glob 和不能确定的路径不进入可靠清单。
- `tools/sync-wire.mjs` 增加 REPORT 标记区同步到 Client；`test/whale-ui.test.mjs` 像 FACTS 一样校验同步副本逐字一致。
- `lib/client.js` 新增 `worktreeHandoff(board, member, history)` 和 `workspaceOverlaps(...)`：
  - 范围直接引用当前 `facts.brief` 与 brief #；
  - 工作树只读 `member.cwd/checkout`，目标分支没有事实就显示“未记录”；
  - 文件清单只取当前有效 `facts.report`，并保留报告 # 链接；
  - 仅当双方仓库身份可比较且路径可规范化时报告相交。相同 `repositoryRoot` 下比较相对路径；同 cwd 才可比较非隔离成员。跨仓库同文件名不算冲突，身份缺失显示未知。
- `MemberCard` 增加交接区，在双方卡片列出对方、双方报告和工作树；按钮只调用现有 `onOpenPost/onOpenSession`。明确提示“不会自动提交、覆盖或合并代码”。
- 最小版不改 Config/v1。后续若要结构化记录 `targetBranch`，需同时扩展 `index.js workerConfig`、`src/config.js normalizeWorker/resolveAutoAssignment`、`src/tools.js swarm_assign`、`src/board.js memberSchema/plan`、Client WorkerCard/clean/validate，并专门处理旧设置页保存时的字段保留；不能只在 member schema 加一行。

### 宿主能力边界

- 当前 `plugin:worktree/created` 只投影 path/branch/baseCommit/repositoryRoot（`src/board.js:13`、`src/runtime.js:489-494`），**不能把工作分支冒充目标合入分支**。自动目标分支阻塞于宿主 worktree 元数据，或由插件另做上述显式赋值链。
- RC Inspect 的 `workspaceChanges` 只按 live `sessionId + event seq` 提供 turn summary/diff，并明确 Session disposed 后可能消失；当前 board 没保存这些 seq。因此它不能独立支撑“重开后的完整交付清单”。可靠实际改动全集阻塞于宿主持久化、可按成员/轮次查询的 workspace change 记录，或另做受控 Git 查询层。

### 风险与兼容面

- 报告是自由文本，清单不全时必须显示未知，不宣称“无重叠”。
- Windows 大小写、链接、8.3 短名和不同 worktree 根不能仅凭字符串判定为同一物理文件；只能标“可能相交”，不能自动处置。
- 路径在 UI 原样可见但在诊断摘要中仍禁止输出。

### 验收方式

- `test/acceptance.test.mjs` 原有用例全过，确保抽取不改变验收单。
- `test/client.test.mjs`：两名成员报告同一相对文件且 repositoryRoot 相同，双方各出现一条提示和两个报告链接；不同仓库、缺清单、仅围栏示例均为未知/无误报。
- `test/board.test.js`：旧板无 checkout/targetBranch 仍可重放，报告中的 branch/base 不变。
- Edge 在 420px 验证长路径换行和链接可达；操作不调用 git、submit、merge 或任何写 Remote。

### 工作量

**M（公开记录摘要）/ L（持久化真实改动与自动目标分支）**。

---

## 9. P3：轮次对比与实际用量

### 用户能感知的完成态

用户能选择同一配置规则产生的两轮，比较报告次数、返工次数、签收用时并打开相关原帖；缺少的数据明确为未知，实际 token/成本/排队时长只有宿主提供可靠记录后才出现。

### 现状与最小版本

- `src/board.js:84` 遇到新 `open` 直接替换 `state.board`，当前 wire 也只有单 board；因此**现在没有可选择的旧轮次**。不能拿当前 board 的两次 report 冒充两轮。
- 可先做一个明确命名的“当前轮简报版本对比”：复用 P1 的历史交付区，比较同一成员不同 brief # 的报告数、changes 数和签收耗时。这是最小替代，不应标成完整“轮次对比”。
- 真正跨轮需要插件先增加持久化归档层，或宿主提供按 Session 记录索引的只读历史查询；不能靠翻旧 UI 缓存。

### 完整实现范围

1. **归档与身份**：扩展 projection 的 Host-only state，在 `open` 替换前保存有界的历史轮摘要及证据定位；wire 对旧 Client 仍返回当前 board。stateVersion 升级后应能从旧 v1 事件完整重放，不能改变事件本身。
2. **保留策略先定论**：明确保留最近 N 轮还是完整历史、证据正文大小与 checkpoint 成本。若不设上限，长 Session 会再次制造大板问题；若只保 N 轮，UI 必须说明更早轮次不可用。
3. **同模板/规则判定**：自动轮在 `startConfigured` 的 prepare 阶段记录稳定 rule id 列表及计划指纹；旧轮没有该字段显示未知。不能只凭相同 objective 或相似成员名认定同模板。
4. **比较 Remote**：增加只读 `compareRounds(sessionId, leftBoardId, rightBoardId)`，从归档计算并返回有界结果；`rpc-contract.js/service.js/typert` 同步，Client 只负责选择、表格与原帖证据展示。
5. **指标算法**：报告数只数有效 assignment 下的 report；返工数只数对应报告的 `changes`；签收用时为同一 report 的 review.at − report.at，时间无效或证据缺失为 unknown。0 次是有效数值，不能与无数据合并。
6. **实际用量**：**阻塞于宿主 durable per-session/tree usage 与排队时间戳查询，以及带来源和生效时间的模型价格**。RC 的 `tokenMeter.measure()` 是当前上下文压力/估算接口，不是整棵树累计账单；`assistant/message.usage` 虽存在于 Session 事件类型中，当前根投影也没有汇总所有子会话。不得把估算 token 当实际消耗或自行乘一个无来源单价。

### 风险与兼容面

- 归档若复制所有帖子，会放大 checkpoint 和内存；若只存摘要，则必须保留足够的原帖正文/可查询引用才能“回到原帖”。
- 旧轮、手写轮、模板被编辑后的轮次都可能无法可靠配对，统一显示未知。
- 成本必须区分 `0`、缺失、估算和实际；历史价格要有来源 URL/说明与适用日期。

### 验收方式

- 新增 `test/rounds.test.js`：从 v1 journal 连开两轮，重放后均能比较；旧轮缺 origin 为 unknown，boardId 不会串轮。
- `test/remote.test.js` / `test/client.test.mjs`：同规则两轮报告/返工/签收耗时和原帖链接准确；无效时间、缺评审、无数据与 0 次分别断言。
- 用量能力未接入前，UI/导出必须没有 token、成本、排队时长数值；宿主能力接入后再增加真实 RC/Alpha 子会话树汇总和价格来源验收。

### 工作量

**M（当前轮简报版本对比）/ L（真正跨轮归档）/ L 且阻塞于宿主（实际用量）**。

---

## 10. TODO 中另外三项宿主/异机工作

这三项不宜和上述 UI 功能混成“已实现”清单，应先出证据矩阵。

### 10.1 跨进程重试与收件确认 — L，当前不能承诺恰好一次

- 当前 `runtime.drain()` 在 Host 接受后才提交 cursor（`src/runtime.js:333-373`），接受与 cursor 提交之间仍有崩溃窗口；`messageOnce()` 的 WeakMap 仅在服务实例内去重。
- RC `subagents.prompt` 有 caller `requestId` 和 `messageId`，但 Inspect 没有“按 requestId 查询持久化 receipt / 重启后幂权重试”的方法。
- **阻塞于宿主持久化 receipt 查询或幂等发送契约。** 最小版本继续 `recoveryTicket + queued/paused/accepted`，不确定时提示人工查看，禁止自动补发私信。
- 在接纳前、接纳后 cursor 落盘前、落盘后分别故障注入；重启后核对真实 inbox/模型副作用。测试记录只能是“至多一次 / 可能重投 / 不确定”，没有宿主证据不能写“恰好一次”。

### 10.2 运行时配置变更 — M 验证，结果决定是否改代码

- `configEditor.edit()` 的 RC 契约是持久化并按 Loader 规则 reconcile；`remote.saveConfig()` 随后也更新本实例 `currentConfig`。这仍不能证明两通道的既有子会话存活和每字段生效时机。
- 在 RC/Alpha 各保存 quietMs、rules、blockedModels、maxWorkersPerRound，记录是否重载插件、board/子会话 ID 是否保留、正在运行/等待成员的下一次请求何时受新策略约束。
- 在结果出来前设置页只写保守生效说明；模型禁用仍在下一次启动/唤醒前复查。不要用单元测试的 `setConfig` 回调冒充真宿主重载证据。

### 10.3 恢复和切换的真实错误分型 — M 最小 / L 完整

- `index.js:195-203` 已保留 `turn/end` 的 kind 和 `LlmFailure.code/message`；最小版可只按稳定 kind/code 分类，未知保留原类别并禁止自动循环重试。
- 真实 Provider 的容量、策略、认证、用户中止、模型不可用需要分别制造；不能靠匹配任意 error message 猜类别。
- 若 Provider 不给出可区分的稳定 code，则完整统一分型阻塞于宿主/Provider 错误分类公共契约。

---

## 11. 推荐实施切片与总放行门槛

1. **PR 1（S）**：handoffActions + 成员卡定位；纯 Client，无写路径。
2. **PR 2（M）**：`src/simulate.js` 抽取 + `previewTeam` + SettingsPage；CLI、Remote、真实建队三方一致性是核心验收。
3. **PR 3（M）**：BriefEditor/draftBook/diff/history；保留现有 expectedBriefNo 后端语义。
4. **PR 4（M）**：诊断摘要；之后按价值选择应用内提醒或工作树摘要。
5. **PR 5（M 测量）**：大板基线数据；没有宿主窗口 API 就不进入“完整按需取帖”实现。
6. **后续 L**：宿主通知、持久化 workspace changes、跨轮归档、树级用量与跨进程 receipt 分别立项，不以前面 UI 的完成替代宿主工作。

每个 PR 至少执行：

```bash
npm run check
node --loader ./tools/test-loader.mjs --test test/client.test.mjs test/remote.test.js test/board.test.js
npm test
SWARM_PREVIEW_BROWSER_TEST=1 node --test test/visual/preview-harness.test.mjs test/whale-ui.test.mjs
```

涉及预演再加 `test/simulate.test.mjs`，涉及交付段解析再加 `test/acceptance.test.mjs`。发布前仍按 `TESTING.md` 分 RC/Alpha 做真实模型、重开、旧板与回退验收；Edge skipped 和宿主未测项必须明确列出，不能并入通过数。
