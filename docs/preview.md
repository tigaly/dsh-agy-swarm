# 蜂群客户端离线预览与 UI 验收

本目录提供真实 `lib/client.js` 的离线浏览器预览。预览只替换 ModuleLoader 注册表和 remote 出口，React 组件、状态与样式均来自当前工作区；不连接 DSH Host，不启动常驻服务。

## 快速开始

```bash
npm run preview -- --page settings --viewport 800x800 --out .artifacts/preview/settings-800x800.png --metrics .artifacts/preview/settings-800x800.json
npm run preview -- --page settings --viewport 560x720 --out .artifacts/preview/settings-560x720.png --metrics .artifacts/preview/settings-560x720.json
npm run preview -- --page settings --viewport 1200x760 --out .artifacts/preview/settings-1200x760.png --metrics .artifacts/preview/settings-1200x760.json
npm run preview -- --page session --viewport 560x720 --out .artifacts/preview/session-560x720.png --metrics .artifacts/preview/session-560x720.json
npm run preview -- --page graph --viewport 560x720 --out .artifacts/preview/session-graph-560x720.png --metrics .artifacts/preview/session-graph-560x720.json
```

依赖只有 Node.js、本机 Edge，以及 React/ReactDOM UMD。React 默认从 `N:\pi-tmp\swarm-preview-deps\node_modules` 等候选位置发现，也可用 `--deps <目录>` 指定；Edge 可用 `--edge <msedge.exe>` 指定。临时 HTML 和浏览器 profile 默认写入 `N:\pi-tmp` 并在结束时删除。

### 交互与失败态

```bash
# 真实键盘 Tab 聚焦，记录 :focus-visible 与实际 outline
npm run preview -- --page settings --viewport 560x720 --focus task --out .artifacts/preview/settings-focus-560x720.png --metrics .artifacts/preview/settings-focus-560x720.json

# 滚动到文档底部，检查 sticky 保存区
npm run preview -- --page settings --viewport 560x720 --scroll bottom --out .artifacts/preview/settings-bottom-560x720.png --metrics .artifacts/preview/settings-bottom-560x720.json

# config/options 都返回 404
npm run preview -- --page settings --mode unsupported --viewport 800x800 --out .artifacts/preview/settings-unsupported-800x800.png --metrics .artifacts/preview/settings-unsupported-800x800.json

# config 成功、options 永不返回；默认观察 15 秒
npm run preview -- --page settings --mode timeout --viewport 800x800 --out .artifacts/preview/settings-timeout-options-800x800.png --metrics .artifacts/preview/settings-timeout-options-800x800.json
```

JSON 记录 client SHA-256、视口、document 横溢出、保存按钮组、sticky 定位与底距、焦点、Graph 内部滚动区域、remote 事件及 pending 调用。测试：

```bash
node --test test/visual/*.test.mjs
SWARM_PREVIEW_BROWSER_TEST=1 node --test test/visual/*.test.mjs
```

第二条命令实际启动 Edge；第一条只跑 fixtures、参数和源码契约检查。

## 实测证据（2026-12-08）

被测 `lib/client.js` SHA-256 为 `1c1b40191cbdc136e0ced1092efa87ba319e27b9ebefb832008c946a70bc105a`，预览前后文件未变。所有正常页面 `previewError` 为空。

| 场景 | 截图 / 指标 | 实测结果 |
|---|---|---|
| Settings 800×800 | [PNG](../.artifacts/preview/settings-800x800.png) · [JSON](../.artifacts/preview/settings-800x800.json) | 配置、目录、模型均成功；无横溢出；页头与 sticky 区各有 1 组保存操作 |
| Settings 560×720 | [PNG](../.artifacts/preview/settings-560x720.png) · [JSON](../.artifacts/preview/settings-560x720.json) | `clientWidth=scrollWidth=545`；document 高 4531px；builder 高 903px；第一条既有规则从 y=1218 开始 |
| Settings 1200×760 | [PNG](../.artifacts/preview/settings-1200x760.png) · [JSON](../.artifacts/preview/settings-1200x760.json) | 无横溢出；双列选择与 worker 布局正常 |
| 560px 键盘焦点 | [PNG](../.artifacts/preview/settings-focus-560x720.png) · [JSON](../.artifacts/preview/settings-focus-560x720.json) | 真实 Tab 后 `.agy-choice-card` 为 `:focus-visible`；outline 为 `2px solid rgb(52, 120, 246)` |
| 560px 文档底部 | [PNG](../.artifacts/preview/settings-bottom-560x720.png) · [JSON](../.artifacts/preview/settings-bottom-560x720.json) | 保存区为 `position:sticky; bottom:8px`、高 87px；底部内容与按钮均可见，没有观察到遮挡 |
| Session 560×720 | [PNG](../.artifacts/preview/session-560x720.png) · [JSON](../.artifacts/preview/session-560x720.json) | 活跃成员、统计、通信与工作台内容正常，无横溢出 |
| Graph 560×720 | [PNG](../.artifacts/preview/session-graph-560x720.png) · [JSON](../.artifacts/preview/session-graph-560x720.json) | 3 个节点；document 宽 545/545；Graph 容器 `clientWidth=485`、`scrollWidth=680`、`overflow-x:auto`，横向滚动被限制在组件内 |
| Host API 缺失 | [PNG](../.artifacts/preview/settings-unsupported-800x800.png) · [JSON](../.artifacts/preview/settings-unsupported-800x800.json) | `config/options` 均报 404；出现可重试 Alert，无未捕获异常 |
| options 挂起 | [PNG](../.artifacts/preview/settings-timeout-options-800x800.png) · [JSON](../.artifacts/preview/settings-timeout-options-800x800.json) | 15 秒后 config 已 resolved、options 仍 pending；页面一直停在「正在读取蜂群配置…」 |

## 问题与建议

### P0：options 无超时，且通过 Promise.all 阻塞已成功的 config

- 位置：`lib/client.js:1021-1040`，关键行为在 `await Promise.all([remoteCall('config', {}), remoteCall('options', {})])`。
- 证据：[timeout JSON](../.artifacts/preview/settings-timeout-options-800x800.json) 中 `config=resolved`、`pendingRemoteCalls=['options']`，15092ms 后页面仍只有加载提示，没有错误、重试或已加载配置。
- 影响：任何一个目录请求悬挂都会让设置页永久不可用；即使 config 已返回也无法编辑。
- 建议：config 与 options 使用独立状态和独立超时，不用一个 Promise.all 决定整页状态；options 失败/超时时保留已加载配置，并提供目录重试。loading、failure、retry 都应可测试。该修复由 lead 在共享工作树处理，本预览分支不修改组件。

### P1：任一加载失败被统一呈现为“无法加载任务、角色或 Provider 目录”

- 位置：`lib/client.js:1161` 的 Alert 标题固定为 `settings.optionsError`，正文才是实际 `loadError`；`lib/client.js:1035-1039` 将 config 校验失败和 options 失败放进同一个 catch。
- 证据：[unsupported 截图](../.artifacts/preview/settings-unsupported-800x800.png) 的标题是目录错误，正文却为 `404 Method not found: config`。
- 影响：错误标题会误导排查方向，也不能区分配置、目录和网络超时。
- 建议：拆分 `configError` 与 `optionsError`，标题对应失败资源；保留原始消息和各自 retry。与上一项一起修复、一起回归。

### P2：长页同时保留两组完全相同的“重置 / 保存配置”

- 位置：页头 `lib/client.js:1153-1158`；sticky 保存区 `lib/client.js:1197-1200`。
- 证据：800/560/1200 的指标均为 `headerActions=1`、`savebarActions=1`；[800 截图](../.artifacts/preview/settings-800x800.png) 首屏直接出现两组按钮。
- 影响：视觉层级和 dirty/saving 状态需要双份维护；首屏空间被重复操作占用。不过 sticky 区对 4531px 的窄屏长页有实际价值，不建议简单全部删除。
- 建议：明确唯一的信息架构。例如页头只保留标题/帮助，sticky 区独占重置与保存；或宽屏仅页头、窄屏仅 sticky，并保证同一时刻只有一套可见操作。保留 dirty 状态和保存中反馈。

### P2：窄屏先展示完整创建向导，既有规则入口过深

- 证据：[560 指标](../.artifacts/preview/settings-560x720.json) 中创建向导从 y=195 到 1098（高 903px），第一条既有规则从 y=1218 才开始；整页高 4531px。
- 影响：已有配置的常见编辑任务需要先越过三步创建器；新建任务与编辑任务争夺首屏。
- 建议：增加「新建团队 / 已配置团队」锚点或分段导航；存在规则时允许默认收起创建器，同时保持当前键盘和屏幕阅读器语义。

## 已验证无需返工的能力

- 560px 无 document 横向溢出；`overflowingElements` 中设置页仅有故意隐藏的 `.agy-sr`，Graph 溢出由自身滚动容器承载。
- sticky 保存区不是 fixed；滚到底部时内容与按钮均可见，不能仅凭底部 padding 28px 推断存在遮挡。
- `saveConfig` 前已有 `validateConfig`、错误汇总和首错聚焦（`lib/client.js:1105-1145,1193-1195`）；本次没有把校验缺失列为问题。
- TaskTypePicker/TemplatePicker 有 roving tabindex、方向键和选中语义；Graph tab 也使用正确的 `aria-selected` 与 tabIndex。

## 边界与修复后复跑

本工具验证的是 fake remote 下的真实客户端，不证明 Host 实现、网络或持久化正确。修复方合入后，至少重跑 normal 560/800/1200、unsupported、timeout、focus 和 Graph，并用新的 client SHA-256 更新本文件。预期新行为是：options 超时会产生明确、可重试的目录错误，同时 config 内容仍可编辑；截图和 JSON 应一起更新。
