# 鲸群客户端离线预览与 UI 验收

本目录提供真实 `lib/client.js` 的离线浏览器预览。预览只替换 ModuleLoader 注册表和 remote 出口，React 组件、状态与样式均来自当前工作区；不连接 DSH Host，不启动常驻服务，也不改写 `lib/client.js`。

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

# 滚动到文档底部，检查窄屏 sticky 保存区
npm run preview -- --page settings --viewport 560x720 --scroll bottom --out .artifacts/preview/settings-bottom-560x720.png --metrics .artifacts/preview/settings-bottom-560x720.json

# config/options 都返回 404
npm run preview -- --page settings --mode unsupported --viewport 800x800 --out .artifacts/preview/settings-unsupported-800x800.png --metrics .artifacts/preview/settings-unsupported-800x800.json

# config 成功、options 永不返回：100ms 后检查加载中的独立渲染
npm run preview -- --page settings --mode timeout --timeout-ms 100 --viewport 800x800 --out .artifacts/preview/settings-loading-options-800x800.png --metrics .artifacts/preview/settings-loading-options-800x800.json

# 保留产品真实 20 秒 options 超时，20.5 秒后检查错误与重试
npm run preview -- --page settings --mode timeout --timeout-ms 20500 --viewport 800x800 --out .artifacts/preview/settings-timeout-options-800x800.png --metrics .artifacts/preview/settings-timeout-options-800x800.json
```

JSON 记录 client SHA-256、视口、document 横溢出、保存按钮组、sticky 定位与底距、焦点、Graph 内部滚动区域、options 加载/重试状态、config 控件可用性、remote 事件及 pending 调用。

### 会话布局：`--layout internal|page`（默认 internal）

`internal` 复刻真机 DSH 的会话链路，也是滚轮相关断言唯一可信的布局：

```text
.root{display:flex;flex-direction:column;height:100%;overflow:hidden}   # 宿主会话壳
  .header{flex:none;min-height:76px}                                    # 宿主页头（页签行）
  .body{display:flex;flex:1;flex-direction:column;min-height:0}
    .scrollBody{display:flex;flex:1;flex-direction:column;min-height:0;overflow-y:auto}  # ← 真正吃滚轮的元素
      div[data-slot=conversation.session]{display:contents}
        .viewArea{display:flex;flex:1 0 auto;flex-direction:column;min-height:auto}       # ← 高度由内容决定
          .agy-swarm.agy-session                                                          # 插件面板（不自建滚动器）
      .composerSeat{position:sticky;bottom:0}                          # 宿主输入栏座位
```

`page` 是非受限宿主：没有 `overflow` 祖先，面板 `height:auto / overflow:visible`，滚轮驱动 `window`。

指标里 `session.scroll.selector` 会写出当前解析出的滚动器（`.scrollBody` / `document`），`session.host` 给出 `scrollBody` / `viewArea` / `panel` / `.agy-session-scroll` 的尺寸、`overflowY`、`overscrollBehaviorY` 与 `scrolls`，`session.host.toolbar` 记录吸顶位置——这几项就是「滚轮到底滚了谁」的证据。

## 测试

```bash
# 主套件现在包含 test/visual 的 fixtures、参数和源码契约检查；无环境变量时跳过真实 Edge
npm test

# 只跑离线预览静态检查
node --test test/visual/*.test.mjs

# 实际启动 Edge，覆盖正常、窄屏底部、options 加载中与超时重试
SWARM_PREVIEW_BROWSER_TEST=1 node --test test/visual/*.test.mjs
```

浏览器用例不缩短或替换产品的 20 秒 options 超时；加载中与超时后重试由两个独立场景验证。

## 本地实测（2026-12-08，master A 后）

被测 `lib/client.js` SHA-256 为 `31edd0d99c2e57ef3559dc4b334e28f80b05aac031aa5538aace90c8b572ec98`，预览前后文件未变。所有场景 `previewError` 均为空。

`.artifacts/` 被 `.gitignore` 忽略，以下 PNG/JSON 是**运行上述命令后在本地生成的结果路径，不是仓库内链接**。干净 clone 需先复跑命令，再查看对应文件。

| 场景 | 本地生成路径（均位于 `.artifacts/preview/`） | 实测结果 |
|---|---|---|
| Settings 800×800 | `settings-800x800.png` / `.json` | 无横溢出；页头重复操作组为 0，sticky 区操作组为 1；底部 padding 为 88px |
| Settings 560×720 | `settings-560x720.png` / `.json` | `clientWidth=scrollWidth=545`；底部 padding 为 140px；document 高 4597px；builder 高 903px；第一条既有规则从 y=1172 开始 |
| Settings 1200×760 | `settings-1200x760.png` / `.json` | 无横溢出；双列选择与 worker 布局正常 |
| 560px 键盘焦点 | `settings-focus-560x720.png` / `.json` | 真实 Tab 后 `.agy-choice-card` 为 `:focus-visible`；outline 为 `2px solid rgb(52, 120, 246)` |
| 560px 文档底部 | `settings-bottom-560x720.png` / `.json` | 保存区为 `position:sticky; bottom:8px`、高 87px；底部内容与按钮均可见 |
| Session 560×720 | `session-560x720.png` / `.json` | 活跃成员、统计、通信与工作台内容正常，无横溢出 |
| Graph 560×720 | `session-graph-560x720.png` / `.json` | 3 个节点；document 宽 545/545；Graph 容器 `clientWidth=485`、`scrollWidth=680`、`overflow-x:auto` |
| Host API 缺失 | `settings-unsupported-800x800.png` / `.json` | config 404 显示「无法读取鲸群配置」及重试按钮，不再误报为目录错误 |
| options 加载中 | `settings-loading-options-800x800.png` / `.json` | config 已渲染且控件未禁用；options 显示独立 loading；pending 仅 `['options']` |
| options 真实超时 | `settings-timeout-options-800x800.png` / `.json` | 约 20.6 秒后出现「无法加载任务、角色或 Provider 目录」与重试；config 表单仍可编辑 |

## 合并后结论

- config 与 options 已独立加载，options 不再阻塞已解析的 config；加载中与 20 秒超时后的状态均有真实 Edge 回归。
- config 404 与 options 超时使用各自错误标题，并保留重试入口。
- 页头重复保存操作已移除，只保留 sticky 操作区；宽屏 padding 88px、≤680px padding 140px 均有断言。
- 560px 无 document 横向溢出，Graph 横向滚动被限制在自身容器；键盘焦点可见。
- 既有规则入口仍位于完整创建向导之后，可作为后续信息架构优化项，但不阻塞当前合并。

## 边界与复跑

本工具验证的是 fake remote 下的真实客户端，不证明 Host 实现、网络或持久化正确。修改组件或样式后，至少重跑 normal 560/800/1200、unsupported、options loading/timeout、focus 和 Graph，并用新的 client SHA-256 与实测值更新本文件。