# 鲸群插件 UI 与 DSH 原生组件对照清单

本清单把 `lib/client.js` 里自绘的每一个 UI 构件，与 DSH 自己的前端组件库
`@deepseek-ai/dsh-client-ui-primitives`（下文简称 primitives）逐条对照，给出「能否复用、差在哪、下一步怎么做」。

## 0. 先看结论：能不能直接 import？

**不能。** DSH 插件开发规范明令禁止：

- `references/plugin-development.md`：「Do not `require('@deepseek-ai/dsh-client-ui-primitives')` or load any other Harness Client package as a module; `dsh.client.inject` entries only order activation and stay allowed.」
- 官方验收清单：「verify that … the plugin imports no Harness Client package such as `@deepseek-ai/dsh-client-ui-primitives`」

机制上也确实「看起来能用」——一个插件的 `dsh.client.inject` 只排序激活，`dsh.client.external` 才登记非基线运行时导入；
把它们写进 `client.js` 的 `require(...)` 在浏览器模块表里是能解析的（内置插件 `dsh-client-ui-agent-team` 就是这么拿到 primitives 的）。
但那正是规范禁止的形态：插件会被判不合规，且升级 DSH 时有直接崩掉的风险。

因此本清单里所有「复用」都只有两种落地方式：

| 方式 | 含义 | 适用 |
|---|---|---|
| **R（复刻规格）** | 照 DSH 源码/CSS 的**逐值规格**在我们自己的 CSS/组件里重写，注释标明来源与版本 | 视觉与交互一致，代码仍归我们 |
| **P（保留自研）** | 结构差异太大，照抄反而更差，只对齐设计 token（圆角/颜色/间距/字号） | 复杂布局与业务组件 |

> 已按 R 落地：**开关（Switch）** 与「模型与推理等级」菜单里的 **ModeRow 整行**。

## 1. 证据来源（都是本机 DSH 安装里的真身，不是推测）

| 内容 | 位置 |
|---|---|
| 内置团队开关行（结构 + CSS） | `app.asar` → `dsh/node_modules/@deepseek-ai/dsh-client-ui-agent-team/src/client/TeamModeToggle.tsx`、`TeamModeToggle.module.css`；编译产物 `lib/client.js` 里的 `css$2` / `_64OBAq_*` |
| primitives 的 `Switch` 实现 | `dsh-web-frontend/dist/assets/index-Ciz7DZxv.js`：`function OH({checked,onChange,label,disabled,title,className})` |
| primitives 的 `Switch` 样式 | 同包 `dist/assets/index-CSAdOBx6.css`：`._switch_1ik0f_5` / `._thumb_1ik0f_33` |
| primitives 的 `Button` 实现与样式 | `const Pi=x.forwardRef(...)`；`._button_1ulci_2` / `._md_1ulci_23` / `._sm_1ulci_28` / `._primary_1ulci_36` / `._ghost_1ulci_46` / `._outline_1ulci_56` / `._icon_1ulci_78` |
| primitives 的导出清单（450 项） | `dist/assets/index-Ciz7DZxv.js` 的 `const DK=Object.freeze({__proto__:null,…})` |
| `IconInfoOutlineRegular` 的图形 | 同包图标表 `"info-outline":{size:14,svg:…}`（viewBox 0 0 14 14，三条填充路径） |
| 设计 token 实值 | `dsh-client-ui-theme/src/styles/design-platform.css`、`base.css`、`focus.css` |

对照截图与实测数字见 `tools/preview/mode-row.mjs` 产出的 `mode-row-800x200.png` / `.json`。

## 2. 逐条对照

图例：**能一键复用**＝可以照 R 方式逐值复刻（primitives 有等价组件）；**必须复刻**＝有等价组件但尺寸/结构与业务贴合不深；**保留自研**＝primitives 无对应组件或结构差异过大。

### 2.1 开关 / Switch

| 项 | 我们（改前） | 我们（改后，R） | primitives `Switch` |
|---|---|---|---|
| 轨道 | 34×20，`padding:2px` | **36×20，`padding:2px`** | 36×20，`padding:2px` |
| 圆角 | 999px | **999px + `corner-shape:round`** | 999px + `corner-shape:round` |
| 容器 | `min-width:36px;min-height:36px;padding:8px 1px`（按钮有 36×36 的点击盒，视觉上又大又圆） | **无额外盒，只有 36×20 轨道本身** | 无额外盒 |
| 关底色 | `--dsw-alias-border-l3` | `--dsw-alias-border-l3` | `--dsw-alias-border-l3` |
| 开底色 | `--dsw-alias-state-business-primary`（蓝） | **`--dsw-alias-brand-primary`（深色）** | `--dsw-alias-brand-primary` |
| 滑块 | 16×16 白 + `box-shadow` 阴影 | **16×16 白，无阴影** | 16×16，`--dsw-alias-label-primary-foreground`（关态 `--dsw-alias-switch-thumb`） |
| 位移 | `translateX(14px)`（34−2×2−16=14） | **`translate(16px)`** | `translate(16px)` |
| 动效 | `background .18s` + `transform .18s` | **只有 `transform .12s ease`** | 只有 `transform .12s ease` |
| 禁用 | `opacity:.6` | **`opacity:.5; cursor:default`** | `opacity:.5; cursor:default` |
| 焦点 | 走全局 `button:focus-visible` 2px | **独立 ring：`var(--dsw-focus-ring-width)` + `outline-offset:2px`** | 同 |
| 结构 | 外层按钮 + `.agy-switch-track` + `.agy-switch-thumb` + `.sr` 文本 | **外层按钮（role=switch）+ 直接 `span` 滑块** | 同（无中间 track 层） |
| 判定 | 保留自研 | **R 复刻完成（逐值一致）** | — |

### 2.2 「模型与推理等级」菜单行 / TeamModeToggle

| 项 | 我们（改前） | 我们（改后，R） | 内置 `TeamModeToggle` |
|---|---|---|---|
| 行容器 | `gap:12px`，hover 无条件给底色 | `position:relative; gap:16px; min-height:34px; padding:0 8px; radius md; 13px/20px` | 同 |
| 标签 | 单 span + `title` 原生提示 | `inline-flex; align-items:center; gap:4px; min-width:0` | 同 |
| 信息图标 | 无 | **20×20 ghost 按钮 + `IconInfoOutlineRegular` 11px（内联 SVG 逐路径复刻）** | `Button ghost sm` + 同名图标 size 11 |
| 图标颜色 | — | `--dsw-alias-label-caption` | 同 |
| 悬停 | 整行变色（含禁用时） | **`@media (hover:hover)` + `:has(.switch:not(:disabled))` 才变色**；`:has(.switch:focus-visible)` 也给底色 | 同 |
| 点击热区 | 只有开关本体 | **开关 `::after` 铺满整行**，`mode-info` 用 `z-index:1` 保持可点 | 同 |
| 排序 | 未指定 `order`（随激活次序漂移） | **`order: 10`，恒定紧贴内置行下方，无空白间隔** | 内置为默认 `0` |
| 判定 | — | **R 复刻完成** | — |

### 2.3 按钮 / Button

| 项 | 我们 `.agy-btn` | primitives `Button` |
|---|---|---|
| 边框 | 1px 实线 `--dsw-alias-border-l2`（ghost 才透明） | **无边框**，靠背景分层 |
| 内边距 | `6px 11px` / small `5px 9px` | `0 14px` / sm `0 10px` |
| 高度 | `min-height:34px` / small 32px | `height:36px` / sm **28px** |
| 圆角 | `--dsw-radius-md`(12) / small 同 | md 12 / sm **`--dsw-radius-sm`(8)** |
| 字号 | 继承 14 / small 13 | 14/22 / sm 12/18 |
| 变体 | primary / ghost / danger / small / icon-only | primary / ghost / outline / toolbar / md / sm |
| 按下反馈 | `transform: translateY(1px)` | 仅换背景色（`--dsw-alias-interactive-bg-*`） |
| 禁用 | `opacity:.48` + 全局 `cursor:not-allowed` | `opacity:.4` |
| 图标位 | `gap:6px`，图标 15/13px | `gap:4px`，图标槽 16×16 |
| 判定 | **必须复刻**：把 36/28 高度、12/8 圆角、`0 14px` 内边距、去边框改为背景分层、按下改背景——影响面覆盖全站按钮，建议单独一轮 | — |

### 2.4 输入框 / 文本域 / 下拉

| 项 | 我们 | primitives | 判定 |
|---|---|---|---|
| 单行输入 | `input` 1px `--dsw-alias-border-l2`、radius md、`padding:8px 10px`、`min-height:36px`、focus 用 2px 外发光 box-shadow | `Input` = `_wrap`（`height:32px; padding:0 8px; border:.5px; radius md; bg-layer-1`，`focus-within` 只换边框色）+ `_input`（无边框，14/22） | **必须复刻**：0.5px 边框、32px 高、focus 只换边框色、图标槽 gap 6 |
| 多行文本 | 同 chrome，`min-height:74px`、`resize:vertical` | 无 `Textarea` 导出；`InlineEditor` 是内联编辑场景 | **保留自研**（primitives 无等价组件），仅对齐 token |
| 原生 `select` | 与输入框同一套 chrome | 无 `Select` 导出（菜单里用 `Menu`/`MenuItemButton` 做选择器） | **保留自研**（无等价组件） |
| 字段壳（label/hint/error） | `.agy-field` + `agy-field-label/hint/error`，`aria-describedby`/`aria-errormessage` 全接好 | `SettingsForm*`（`settingsTextField`/`settingsNumberField`/`SettingsSecretField`）是**设置页专用**表单 DSL，不是通用字段壳 | **保留自研**（语义已达标；换用会把设置页绑死到 primitives 的 schema 形态） |

### 2.5 复选框 / 单选 / 选择卡

| 项 | 我们 | primitives | 判定 |
|---|---|---|---|
| 复选框 | 无独立复选框（开关承担） | `Checkbox`：`inline-flex; gap:6px; 14/20`，`input` 16×16、`accent-color: brand-primary`、focus ring 2px | **能一键复用**（将来需要时照 R） |
| 单选 | 无独立单选 | 无 `Radio` 导出 | — |
| 选择卡（任务类型/模板） | `.agy-choice-card`：`min-height:118px`、`radius 6`、hover 抬升 `translateY(-1px)`、选中换边框 + 8% 底色 + 25% 外环 | 无卡片选择组件；最接近的是 `Menu` 的选择项 | **保留自研**（primitives 无等价组件） |

### 2.6 页签 / Tabs

| 项 | 我们 `.agy-tabs`/`.agy-tab` | primitives | 判定 |
|---|---|---|---|
| 容器 | `padding:3px`、1px 边框、`radius 16`、`bg-module-platform`、可横向滚动 | `SegmentedTabs`：`--segmented-tabs-inset:4px`、`radius lg`、**无边框**、`bg-module-platform`、指示器绝对定位滑动 | **必须复刻**：去掉 1px 边框、inset 4px、改用滑动指示器 |
| 单项 | `padding:6px 12px`、`min-height:32px`、选中 `bg-hover-solid` + `font-weight:600` + 阴影 | `height:34px; padding:0 12px; radius md; 14/20`；选中只改**文字色**，底色由指示器负责 | 同上 |
| 胶囊分段（视图切换） | 我们另用同一套 tab 样式 | `SegmentedControl`：`padding:4px; gap:2px; radius md; bg=interactive-bg-hover`，项 `height:28px; padding:0 16px; 13/20; weight 500` | **能一键复用**（R） |

### 2.7 徽标 / 标签

| 项 | 我们 `.agy-badge` | primitives | 判定 |
|---|---|---|---|
| 外形 | `radius 999`、`padding:1px 7px`、1px 边框、12/18 | `Tag`：`radius 999`、`padding:1px 8px`、**11/17、weight 500**、边框 0.5px（tone=outline）/ 实心（tone=solid） | **能一键复用**（R） |
| 变体 | primary / error / neutral（用 `color-mix` 合成） | `data-tone` = outline / solid 两档 | 复刻时对齐两档语义 |
| 状态胶囊 | 无 | `Pill`：`height:24px; padding:0 8px; radius 999; 12/18; bg-layer-2` | **能一键复用**（R） |

### 2.8 工具提示

| 项 | 我们 | primitives | 判定 |
|---|---|---|---|
| 提示 | 只有原生 `title`（延迟与样式不可控） | `Tooltip`：`_bubble`（`padding:3px 7px; radius sm; bg=tooltip-bg; 13/20; .15s` 淡入）、支持 `side/align/delayMs/portal/openOnClick/maxWidth`、自动避让视口、`aria-describedby` 关联 | **能一键复用**（R）：需要自研一个小气泡也要把尺寸/颜色/淡入对齐；本轮 ModeRow 先用 `title` 保底 |

### 2.9 确认条 / 对话框

| 项 | 我们 | primitives | 判定 |
|---|---|---|---|
| 行内确认条 | `.agy-confirm`：错误色边框 + 6% 底 + 圆角 md | 无同名组件；危险确认是 `RiskConfirmation`（带标题/说明/按钮组） | **保留自研**（行内轻确认是我们的交互，硬换会变成重模态） |
| 提示/错误块 | `.agy-alert`（error/neutral 两档） | 无 `Alert` 导出 | **保留自研** |
| 模态 | 无（全部走行内确认） | `Modal` + `modalSelector` + `isBehindModal` + `closeTopModal` + `useModalLayer`（焦点陷阱、层级栈、Esc 关闭） | **保留自研**（暂无用例；将来真做模态必须复刻这套无障碍行为，不能只抄外观） |

### 2.10 加载 / 空态 / 分页

| 项 | 我们 | primitives | 判定 |
|---|---|---|---|
| 骨架屏 | `.agy-skeleton`：三色渐变 shimmer、1.5s | 无 `Skeleton` 导出；最接近 `TextShimmer`（逐字高亮） | **保留自研**（无等价组件），动效时长与缓动对齐 DSH 的 token |
| 行内 spinner | `.agy-spinner`：13px、2px、`.7s linear` | `StateDot appearance=…`：`dot` 或 24 栅格 `spinnerTrack/spinnerArc`（14px），`prefers-reduced-motion` 下停转 | **能一键复用**（R） |
| 空态 | `.agy-empty`（图标 42px 方块 + 标题 + 说明 + 动作） | 无 `EmptyState` 导出；`GuideArtwork*` 是引导插画专用 | **保留自研** |
| 「加载更多」 | 我们自绘按钮 + 计数 | 无 `Pagination`/`LoadMore` 导出 | **保留自研** |
| 长列表 | 我们手写 `limit` 截断 | `AnimatedRows` + `@tanstack/react-virtual` 在平台模块表里 | 下一轮评估（会话时间线变长再换） |

### 2.11 折叠摘要

| 项 | 我们 | primitives | 判定 |
|---|---|---|---|
| `<details>` 摘要 | 自绘 `›` 旋转 + `list-style:none` | `DisclosureRow`：`height:calc(24px + font-delta)`、`color:label-tertiary`、`transition:color .1s`、`prefers-reduced-motion` 关动效 | **能一键复用**（R） |

## 3. 排期建议

| 轮次 | 内容 | 理由 |
|---|---|---|
| 本轮（已完成） | Switch + ModeRow 逐值复刻；`order` 固定紧贴内置行 | 用户每次打开模型菜单都看得见 |
| 下一轮（高） | `Button`（36/28 高、12/8 圆角、无边框、去 `translateY` 按下） | 全站按钮密度与 DSH 不一致最显眼，改动集中在一段 CSS |
| 下一轮（高） | `Tabs` → `SegmentedTabs` 的滑动指示器 + 去边框 | 页签是鲸群会话页第一屏元素 |
| 下一轮（中） | `Tag`/`Pill`、`Input`（0.5px 边框 / 32px 高）、`DisclosureRow`、`StateDot` | 纯尺寸/透明度对齐，风险低 |
| 下一轮（中） | `Tooltip` 自研气泡（尺寸/颜色/淡入对齐 `_bubble`） | 现在只有原生 `title`，信息量同上但体验割裂 |
| 观察 | `AnimatedRows` 长列表、`Modal` 无障碍栈 | 需要真实用例驱动，不提前改 |

## 4. 复刻守则（后续按此执行）

1. 只从**本机已安装 DSH 的产物**取规格（asar / 已编译 bundle / `src/*.module.css`），并在注释里写明来源包名、类名与版本号。
2. 颜色一律用 `var(--dsw-alias-*)` / `var(--dsw-radius-*)` / `var(--dsw-focus-ring-*)` 主题 token，**不写死色值**（`npm test` 已有「CSS 不得出现十六进制色」的断言）。
3. 尺寸/圆角/位移/时长/曲线逐值抄，不凭感觉；动效也要抄 `transition` 的具体属性（例如 Switch 只有 `transform` 过渡，没有背景过渡）。
4. 无障碍行为（`role`、`aria-checked`、`aria-label`、focus ring、禁用态）与视觉同等重要。
5. 复刻后用 `tools/preview/mode-row.mjs` 这类并排预览，量出两边实测数字再交付。
