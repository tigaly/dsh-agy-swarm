# F2：鲸群侧边栏入口、深链与页签记忆机制调研

> 调研日期：2026-12-10；目标：Whale Pod 0.7.11。本文只读调研，不是实现完成记录。
> 本仓基线：`dsh-agy-swarm@0.7.10`，`master@274c728`；宿主基线：本机 `@deepseek-ai/dsh@0.2.2-rc.5`，官方 tag 对应提交 `9c2670d3bce5275e0d1610272958121af87787bb`（提交时间 2026-11-18T17:45:47+08:00）。
> 下文以 **事实 / 推断 / 建议** 标记结论；链接固定到 RC tag，避免 master 漂移。

## 结论先行

**建议采用「原生右侧栏 page tab + `openTab(kind, { params })` 应用内深链」，保留现有 `conversation.view` 主区入口作为回退；页签偏好按 Session 写入插件自己的 `localStorage` 键。** 不改 `agySwarm` / `agySwarmMode` 投影，不改 Host 协议，也不伪造地址栏 SPA 路由。依据是右侧栏公开的两阶段扩展机制（[tab-registry.ts:93-139](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar-right/src/client/tab-registry.ts#L93-L139)、[contract/slots.ts:52-78](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar-right/src/client/contract/slots.ts#L52-L78)）。

这里的“深链”应定义为**同一 DSH 页面里的导航意图**，不是可复制到另一台机器的 HTTP URL；若需求实际包含后者，本推荐被推翻，见第 4 节边界。

## 1. 可用导航 / 侧边栏 / 会话入口

| 事实 | 源码证据 | 对 F2 的推断 |
| --- | --- | --- |
| 当前 Client 已是 `window.__ModuleLoader__.load({id,factory})`，实际扩展调用是 `ctx.slots.inject/register`；当前 `exports.inject` 只有 `slots/locale/remote`。 | 本仓 `lib/client.js:1,3257-3259`；可用 `git show 274c728:lib/client.js` 复核。 | 新机制可继续在现有 factory 内用 Cordis service/slot，不需要 import 宿主 React 组件包。 |
| `conversation.view` 是 session-scope list；宿主按 entry id 选择视图，并把 `openView/viewRequest` 交给当前 View。 | [ui-conversation/apply.ts:396-430](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-conversation/src/client/apply.ts#L396-L430)、[DefaultConversationViews.tsx:13-42](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-conversation/src/client/skeleton/DefaultConversationViews.tsx#L13-L42)。 | 现有主区 `id:'agy-swarm'` 可复用；`openView('agy-swarm', focus)` 可携带一次定位请求，但不是跨组件通用 URL 路由器。 |
| 会话头部已有 `header.actions` list、`header.views.actions` list；官方子代理目录还在前者下声明 `subagent.footer` list。 | [ui-conversation/apply.ts:442-462](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-conversation/src/client/apply.ts#L442-L462)、[ui-subagent/index.ts:82-107](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-subagent/src/client/index.ts#L82-L107)。 | 可在现有会话/紧凑面板放“概览/讨论板”按钮；按钮动作仍应走官方导航 service，不读宿主 DOM。 |
| 右侧栏类型分两步：`sidebarRightTabs.register({id,kind,title,guide,...})` + 以同一个 `id` 为 key 注册 `sidebar.right.pane.tab` 正文；两个 service 由 `ctx.reflect.provide` 发布。 | [ui-sidebar-right/index.ts:100-117,182-192](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar-right/src/client/index.ts#L100-L192)、[README:85-95](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar-right/README.md#extension-seats)。 | 这是“直接开在侧边栏”的最贴切官方入口；可用 `ctx.inject(['sidebarRight','sidebarRightTabs'], …)` 等待可选能力，官方 subagent 有同类用法（[index.ts:50-64](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-subagent/src/client/index.ts#L50-L64)）。 |
| 左侧 `sidebar.panellist` 对应 root-scope `main` 全局面板，不带 Session；`sidebar.footer.action` 也只是全局动作点。 | [ui-layout/index.ts:54-89](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-layout/src/client/index.ts#L54-L89)、[ui-sidebar/contract/slots.ts:43-75](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar/src/client/contract/slots.ts#L43-L75)。 | 鲸群是 Session-bound，不宜伪装成左侧全局面板；只有明确要“跨会话总目录”时才另选此路。 |
| 设置页是 portal 到 `document.body` 的 `role=dialog`，左侧为 `nav > button`，正文只渲染当前 `settings.section`；section/icon 以相同 id 配对。 | [SettingsRoot.tsx:70-113](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-settings-general/src/client/SettingsRoot.tsx#L70-L113)、[ui-settings/contract/slots.ts:47-65](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-settings/src/client/contract/slots.ts#L47-L65)。 | 当前 `agy-swarm` 设置项与鲸群会话页是不同导航域；设置页不能当会话深链。 |

## 2. 官方深链 / URL 参数能力及限制

1. **事实：右侧栏有正式导航 API。** `openTab(kind,{params})` 打开页类型，`openResource(address,{kind,params})` 打开 `dsh-resource://`；后者遇未认领地址会 throw（[service.ts:215-244,375-393,442-454](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar-right/src/client/service.ts#L375-L454)）。正文经 `useTabInfo().tab.navigation` 读到 `address/params/revision`（[contract/slots.ts:109-120,184-220](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar-right/src/client/contract/slots.ts#L109-L220)）。
2. **建议：本版采用 page，不自造 resource。** 调用形如 `openTab('agy-swarm',{params:{tab:'overview'}})` 或 `{tab:'messages'}`；`params` 在宿主侧不运行时校验（[contract/params.ts:1-11](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar-right/src/client/contract/params.ts#L1-L11)），所以 Client 必须白名单化 `overview/messages/members/graph`。
3. **事实：`sidebar://<kind>` 是右侧栏内部簿记，调用方不应自行拼；`dsh-resource://` 才是资源入口。** 官方 subagent 的 `URLSearchParams` 示例是在 `dsh-resource://subagentchat/...` 内编码 parent/mode，不是写 `window.location`（[seed.ts:38-47](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar-right/src/client/contract/seed.ts#L38-L47)、[sidebar-chat/index.tsx:46-89](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx#L46-L89)）。
4. **事实：布局保存不等于参数保存。** RC 文档明确布局记录 tab 身份/选择等，但“navigation parameters 不属于 layout state”；schema 只覆盖布局与 tab 身份，无 navigation 字段（[README:76](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar-right/README.md)、[persistence.ts:18-25](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar-right/src/client/persistence.ts#L18-L25)）。因此深链参数不能替代内部页签的持久化。
5. **未找到通用浏览器地址栏路由。** 在官方提交 `9c2670d` 执行 `git grep -n -E '(window|globalThis)\.location|location\.(hash|search|pathname)|URLSearchParams|popstate|hashchange|history\.(pushState|replaceState)' HEAD -- packages/client/web packages/client/ui-workspace packages/client/ui-conversation packages/client/ui-sidebar packages/client/ui-sidebar-right packages/client/ui-session`，输出为空；web boot 仅负责插件加载/挂载。结论仅限该检索范围，不断言整个宿主永无深链。
6. **推断：仅操作 hash/query/history 会成为插件私有第二套路由。** 刷新时还需自行恢复 Session、处理无效 id、监听导航事件，并承担宿主未来引入正式路由后的冲突；本版不应这样做。

## 3. 会话级页签状态放哪里

- **事实：宿主已经持久化主区 View。** `conversationStore` 以 `dsh.conversation` 为 persist 名，session scope 下形成 `dsh.conversation.<sessionId>`；读取时选择已注册 View，否则回退 Chat（[stores.ts:8-35,58-73](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-conversation/src/client/stores.ts#L8-L73)、[view-selection.ts:3-20](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-conversation/src/client/view-selection.ts#L3-L20)）。**建议不要手写这个键**，它同时含草稿，覆盖会有数据风险。
- **事实：右侧栏也用 `localStorage`，键为 `dsh.sidebar-right.v1.<sessionId>`，并对坏数据只清理当前 Session。** 证据：[persistence.ts:6-8,58-100](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar-right/src/client/persistence.ts#L6-L100)。官方 store 的持久化同样是 JSON + localStorage，存储失败只失去持久化而不破坏内存状态（[store/src/index.ts:100-167](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/store/src/index.ts#L100-L167)）。
- **建议：鲸群内部页签用独立键 `agy-swarm:session-tab:<sessionId>`，值仅存白名单字符串；读取/写入都 `try/catch`，失效时回退 `overview`。** 主区和侧栏若同时挂载，要么在键中加 `main/sidebar` 明确各自记忆，要么共用键并用模块级 store 同步同窗口实例（`storage` 事件本身不通知发起写入的当前文档，[MDN storage 事件](https://developer.mozilla.org/zh-CN/docs/Web/API/Window/storage_event)）；不要默默出现“最后写者覆盖”的未定义产品语义。
- **建议：不用 `sessionStorage`。** 它在页面会话结束时清除且每个标签页独立，不能满足重开窗口后的记忆；[MDN localStorage](https://developer.mozilla.org/zh-CN/docs/Web/API/Window/localStorage)（页面更新 2025-12-02）与 [MDN sessionStorage](https://developer.mozilla.org/zh-CN/docs/Web/API/Window/sessionStorage)（2024-12-13）均说明该区别。也不需要为此新增 Host settings/configForms 或 Session 投影记录。

## 4. 三案对比与推荐边界

| 方案 | 成本 | 主要风险 | 回退 | 结论 |
| --- | --- | --- | --- | --- |
| A. 只扩展现有 `conversation.view`：用 `openView/viewRequest` 定位主区 | 最低；复用 SessionPage | **不产生真正的右侧栏入口**；openView 挂在会话 View 装配里，不是任意位置可调用的 URL 路由 | 删除新增定位分支即可 | 只够做主区回退，不单独满足 F2 |
| **B. 原生右侧栏 page tab + `openTab` 参数 + 自有 localStorage** | 中：注册类型/正文、包装 SessionPage、消费导航 revision | RC 专属 API 升级兼容；无 on-screen Session 时 open 会 throw；需处理两种滚动/窄屏 | 能力不存在时保留现有 conversation.view；卸载注册即恢复 | **推荐**，入口、参数、Session 隔离和刷新都有官方机制托底 |
| C. 仅 URL hash/query 深链，或在宿主 DOM 上注入按钮 | 表面低，实际要补路由/监听/恢复 | 未找到宿主路由契约；SPA 覆盖、刷新丢状态、样式和选择器漂移 | 可删代码，但兼容负担已产生 | 不推荐 |

**推翻 B 的边界条件：**（1）要求复制 HTTP 链接到另一浏览器并直达某 board；（2）要求无 Session 的跨会话全局目录；（3）目标宿主不提供 `sidebarRight/sidebarRightTabs` 且禁止能力降级；（4）产品只要主区快捷跳转而不要右侧栏。前两者需要另立 Host/Client 路由设计，第三种直接走 A，第四种 A 更省钱。

另有一个入口细节：默认 guide 卡片只调用 `openTab(entry.kind,{replaceTab:true})`，不会自动带每卡自己的 params（[GuideBody.tsx:118-142](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-sidebar-right/src/client/tabs/guide/GuideBody.tsx#L118-L142)）。**推断：**若一定要在 guide 同时放“概览”和“讨论板”两张卡，需要自定义 `sidebar.right.tab.guide.entry` 或在现有 LivePanel 提供两个按钮；不要假设两个 guide entry 能天然携带不同 tab。

## 5. 给 @developer：模型目录字段核对

**事实：`src/options.js` 本身没有 models 端点。** `configurationOptions()` 只返回 `version/taskTypes/roles/teamTemplates`（`src/options.js:55-57`）；`src/remote.js` 的 `options()` 再附 `providers/providerError`（`src/remote.js:85-95`）。

| Remote | 返回结构 | 黑名单设置页应如何消费 |
| --- | --- | --- |
| `config({})` | `{config}`；现有 worker 为扁平 `provider/model`，可有 `reasoningEffort`（`src/remote.js:66-69`、`src/config.js:62-84`）。 | 已保存路由直接读 worker；新契约的 `blockedModels/maxWorkersPerRound` 也应从 config 读取。 |
| `options({})` | 静态目录 + `providers:[{id,name}]` + `providerError`；**不含模型列表**。 | Provider 下拉用 `provider.id`，不是 name。 |
| `models({provider})` | `{provider,models:[...]}`；模型项经 Host 原样复制，标准字段为 `provider,id,name`，可有 `description/inputModalities/badge`（`src/remote.js:98-105`；实跑 `cordis_inspect_query host Service.listService {service:'llm'}` 的 `LlmModelInfo` 契约）。 | 精确项拼 `${provider}/${model.id}`；**没有 `model` 字段，也没有 `reasoningEffort` 字段**，展示名可用 name，匹配值绝不能用 name。 |
| `modelInfo({provider,model})` | `{provider,model,efforts,defaultEffort}`；effort 项来自 `reasoning.efforts`，至少有 `id`，可有 `name/description`（`src/remote.js:107-115`；同次 Inspect 的 `LlmResolvedModelInfo`）。 | 推理强度是独立第三次请求；blacklist 只匹配 provider/model，不把 effort 编入键。 |

## 给 @refactorer：可直接照做的实现要点

1. 保留现有 `conversation.view(id='agy-swarm')`；新增能力时通过 `ctx.inject` 获取 `sidebarRight/sidebarRightTabs`，不要 import 宿主组件或读取 DOM。
2. 注册唯一定义 id（建议 `dsh-agy-swarm/sidebar`）、kind（建议 `agy-swarm`）及同 key 的 `sidebar.right.pane.tab`；所有 disposer 归当前插件 effect，避免 HMR 重注册。
3. 做一个 SidebarSessionPage 薄包装：从 `useTabInfo()` 取 `navigation.params/tab` 与 `revision`，校验后传 `requestedTab/requestRevision` 给 SessionPage；同一 tab 被重复导航时也要靠 revision 再消费一次。
4. SessionPage 抽出 `setTabAndRemember()`，让 `changeTab/openPost/selectMember/tell` 全部走同一入口；深链优先于已存值一次，随后把有效选择写回；切 Session 时按新 sessionId 读键，不再固定 `setTab('overview')`。
5. 保持 board 草稿和写操作的 sessionId/boardId 隔离；不要把内部页签写入 board delta。无右侧栏能力或无当前 Session 时保留原主区，不让按钮报错打断会话。
6. 至少覆盖：默认 overview、messages 深链、同地址重复深链、非法 params、Session A/B 记忆隔离、损坏/禁用 localStorage、刷新恢复、卸载无泄漏；真实 Edge 复核 375px、宿主滚动、发帖框吸底及主区回退。

## 尚未验证

- 本机 live Client Inspect 的 Slots/Service 查询均在 10 秒超时，因此未把“当前页面已挂载右侧栏”当作事实；上述结论来自同版本安装源码和官方 tag。
- Alpha `0.2.3-alpha.4` 不在本次机制定论范围；若 0.7.11 继续声称 Alpha 等价支持，需另做能力探测与实机验收。
- 本文没有修改生产代码，也没有运行 UI；验收命令须由实现者实际执行并报告结果。
