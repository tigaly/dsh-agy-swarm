# 异机验收

在两套各自可对话的 DSH 环境中分别验收 `0.2.2-rc.5` 和 `0.2.3-alpha.4`。下面列的是预期结果。请在实际运行后记录 DSH 版本、Node 版本、模型 ID、相关帖号和观察到的结果。

## 加载与入口

可直接使用已有测试 Web profile，也可在测试机上用一个全新的 profile 名称创建隔离的 Web 配置。`--from-default-profile` 会替换同名配置，因此以下示例使用一个此前未用过的名称。[DSH CLI 行为参考](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/apps/cli/reference/README.md)

```sh
dsh --profile swarm-acceptance --from-default-profile web --dump-config
dsh plugin --profile swarm-acceptance add ./dsh-agy-swarm-0.7.10.tgz
dsh --profile swarm-acceptance --dump-config
dsh --profile swarm-acceptance
```

确认配置中只有一行 `agy-swarm`，Web 命令选择器能找到 `/swarm`。在普通新会话中输入 `/swarm help` 应显示帮助，`/swarm status` 应提示当前没有 Whale Pod。发送普通问题，应保持正常对话。配置显示插件只证明 bundle 被组合，仍需验证下面的实际工作流。

## 配置页和会话页

1. 打开「账号菜单 → 设置 → 鲸群」，确认这是设置父导航下的独立 entry，「内置插件」中不再有 Whale Pod 标签。页面首屏显示「鲸群自动组队」及「选择任务 → 选择团队 → 选择模型」。
2. 多选「前端、测试验收」，选择「质量交付」，从真实 Provider/模型目录选择路由及推理强度，点击「生成并添加团队」。确认自动生成规则名、内置关键词、成员角色、唯一别名和职责，不需要手填关键词或简报。连续点击或双击主按钮，应变为「查看团队」并定位同一规则，不得重复 append。切换 Provider 时模型重置，切换模型时推理强度读取该模型的真实 efforts，并可选择「模型默认」。
3. 用角色下拉菜单添加一个重复角色，确认别名使用确定性的 `-2`/`-3` 后缀；为成员填写自定义别名和职责后切换角色，确认两项保留，点击「重置为角色默认」才恢复模板值。移除一个成员，修改团队默认模型并「应用到全部成员」。再给单个成员设置不同路由，确认团队批量路由显示「多个值」且不自动统一，只有重新选择并明确应用才覆盖全组。展开高级设置，修改规则名、匹配方式、额外自定义关键词、别名、职责、group、cwd，保存后离开再返回，确认显式 `taskTypes`、`role` 和自定义字段均持久化。
4. 检查空态、未保存提示、重置、重复添加幂等、保存校验和加载态。修改配置后切换到其他设置栏目再返回，以及关闭整个设置 Shell 再打开，确认恢复最新脏草稿并显示「已恢复未保存修改」；模拟 Host 配置在离开期间变化，返回的 config/options 响应也不得覆盖草稿或 baseline。重置或完整成功保存后再次离开/返回，不应恢复旧草稿。模拟慢速保存并在请求期间继续修改，响应返回后后续修改仍在且仍标记未保存；保存中按钮应在无障碍树中暴露 `aria-busy=true`。脏草稿重置必须出现确认。用空规则名、非法别名、空简报或无效路由尝试保存，应看到可点击的本地化错误摘要，自动展开并聚焦对应字段，profile 不被写入。删除临时规则并恢复测试前配置。
5. 分别模拟 Provider 总目录、单 Provider 模型目录和 modelInfo 请求失败。Provider 总目录失败时仍应显示任务、模板、已有规则及高级字段，并提供局部重试；含已下线 Provider/模型或旧 reasoningEffort 的配置必须原样显示为不可用/未验证，保存其他无关修改不得删除旧值。目录恢复后重试应重新出现真实可选项，不显示假模型。
6. 在有未保存修改时切换 zh/en，确认所有新文案和 Host 下发的任务/角色/模板 label、description 同步切换，但草稿不被重载或覆盖。仅用键盘完成类型多选、模板选择、角色添加、模型选择、详情展开和保存，检查 `aria-invalid` / `aria-describedby`、错误焦点和焦点可见性。分别在 320px、375px 和 ≤680px 宽度检查任务/模板单列、长英文换行及无横向溢出。
7. 在一个新会话输入 `/swarm <专用关键词>`。对话里应显示命中规则并已自动建队；会话上方应出现「对话｜轨迹｜鲸群」，且「鲸群」显示该规则配置的 worker、独立验证者、目标、任务简报和初始通信。
8. 等 worker 交付后，在「讨论板」「成员」「关系图」之间切换，按成员和关键词筛选并打开原帖。用页面发送一条公开消息和一条定向消息，确认它们进入正确的会话/消息板；修改简报或移除成员前先确认影响。
9. 打开另一个主会话，确认看不到第一条会话的 board 和未发送草稿。重新打开原主会话，确认历史通信与验收状态恢复。

### 旧数据兼容

升级前保存一份只有 `keywords/workers`、没有 `taskTypes/role` 的 0.1.0 配置。升级后打开独立设置页，确认规则、关键词、别名、职责和路由完整；页面可按关键词/别名/已知职责推断选择状态。保存后仍按原 keywords/workers 匹配，不要求用户手工迁移。

## 真实模型闭环

1. 在一个可回滚的测试工作区放入 `left.txt` 和 `right.txt`，两份文件的初值都是 `pending`。在 DSH 中打开这个目录，选定可调用工具的模型。
2. 输入下列任务。观察同一主会话下的两份公开分工、两条不同的子会话 ID、两名执行者及一名验证者。先后次序可不同，两个执行者应能同时工作。
3. 输入 `/swarm board`。记录两个执行者的 `report` 帖号。验证者应亲自读取两份文件并复核每份报告，`review` 帖要引用相应报告号。在两份报告都获 `pass` 后，主会话应给出总结。检查磁盘上的两份文件确实满足要求。
4. 在 Web 面板按成员筛选、关闭和开启跟随，再拖动关系图时间滑块。历史位置只统计截至该帖的提及。切回实时应能看到新增帖子。文本入口 `/swarm board 2 @left` 应仅列第 2 帖之后与 `@left` 相关的记录。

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

从**源码仓库**运行以下命令；0.6.3 发布 tgz 不含 `test/` 和 `tools/`，不能只解包发布包来跑源码回归。`npm ci` 使用源码中的锁文件。此组用例使用内存会话和受控的子代理接口，覆盖编号、过期复核、返工、重放、容量、提及、暂停和停滞监控。真实 DSH 对话和 Web 界面由上面的步骤覆盖。

```sh
npm ci --ignore-scripts
npm test
```

2026-12-10 在 0.6.3 基线 `8ded2f5`、Node `v24.22.3` 实跑：`tests 121 / pass 107 / fail 0 / skipped 14`。这 14 项是未设置 `SWARM_PREVIEW_BROWSER_TEST=1` 时跳过的真实 Edge 场景，不应写成 121 项全部执行或通过。

### 会话面板与关系图的真实浏览器回归

下面这个测试文件含 4 项静态契约检查和 14 项真实 Edge（headless + CDP）场景。真实浏览器部分直接对渲染后的会话面板发滚轮事件、测量页签位置、全屏容器尺寸和圆形节点/圆内头像比例，不使用 mock 浏览器。React UMD 从仓库 `node_modules`、DSH profile 或 `N:\pi-tmp\swarm-preview-deps` 自动探测。

```sh
SWARM_PREVIEW_BROWSER_TEST=1 node --test test/visual/preview-harness.test.mjs
```

2026-12-10 在同一基线实跑上述命令：18/18 通过（4 项静态检查 + 14 项真实 Edge），失败 0、跳过 0。其中与面板/关系图修复直接相关的是：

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

需要重新生成投递包时，在源码目录运行 `npm pack --ignore-scripts`。0.6.3 的 `package.json files[]` 包含宿主代码、Web 入口、头像资产、`README.md` 和 `TESTING.md`；不包含 `docs/`、`test/` 或 `tools/`。因此不要在发布包内的说明中引用只能在包外运行的测试命令，源码回归请先 clone 仓库。

## 已知测试边界

- `src/auto.js` 的「已有 active board 就跳过」守卫没有独立断言；同一不变量由 `src/runtime.js` 的 `open()` 兜底（会直接 throw），删掉这层守卫只会多跑一次 `validateRoute`，不影响正确性。补断言时建议断言「board active 时不产生任何 start 尝试」。
- 关系图节点的几何断言用与实现同源的判定：圆形只有「圆心距 + 头像半径 ≤ 节点半径 − 3px」一条（`test/client.test.mjs` 的 `inside()`）。历史：六边形时代要按六条边的法线判定，4 轴 + 4×45° 采样会漏掉斜边（漏过 2.48px）；现在不要退回采样断言。验证方法：把 `inside()` 改回采样，`node --test test/client.test.mjs` 应出现 1 fail。
