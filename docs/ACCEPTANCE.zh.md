# 导出可贴进 PR 的验收单

`tools/acceptance.mjs` 把**一轮** Whale Pod 的 board JSON 快照整理成 Markdown。内容涵盖目标、轮次、成员路由、逐成员交付、命令与结果、独立验证者的返工/通过结论、未完成项、风险和数据缺口。

它只是证据整理器：**不会重跑报告中的命令，也不会代替独立验证者作出通过结论。**

## 候选版的核对规则

同一份快照中，执行者和签收人的成员名及会话 ID 都应唯一。报告应对应当前简报，签收须引用相同报告且有证据。通过帖面向协调者，返工帖面向原执行者。签收后更换验收员不会改变当时的签字人。身份冲突、编号失序、简报变化或报告缺失时，导出保留可读取的原始证据，结论显示为无法核实。成员的可选字段 `deliveryHold` 表示投递等待原因，不参与签收判断。

## 快速使用

在源码仓库根目录运行，需要 Node.js；不需要安装额外依赖。

```sh
# 从 board 文件导出到 stdout
node tools/acceptance.mjs --board board.json

# 写入文件；父目录不存在时会创建
node tools/acceptance.mjs --board board.json --out acceptance.md

# 生成内置的最小完整示例（含一次返工和最终 pass）
node tools/acceptance.mjs --demo

# 查看 board 字段结构说明
node tools/acceptance.mjs --print-schema

# 查看命令帮助
node tools/acceptance.mjs --help
```

每次选择且只能选择 `--board`、`--demo`、`--print-schema` 中的一种输入方式。`--out` 仅用于前两种；省略时写 stdout，便于重定向或接入发布脚本。为防止破坏证据，`--out` 不允许与输入 `--board` 指向同一路径。

## 输入契约

字段以 `src/board.js` 的 `boardSchema` 和 `projection.wire.view` 为准。支持两种 JSON 根结构：

```json
{
  "id": "round-id",
  "title": "短标题",
  "objective": "目标原文",
  "phase": "complete",
  "members": [],
  "posts": []
}
```

或 Remote `snapshot()` 使用的包装结构：

```json
{
  "board": {
    "id": "round-id",
    "title": "短标题",
    "objective": "目标原文",
    "phase": "complete",
    "members": [],
    "posts": []
  }
}
```

成员使用 `name/role/brief/started/state/cursor/report/verdict` 等字段；路由位于 `route.provider`、`route.model`、`route.reasoningEffort`，worker 的指定验证者位于 `reviewer`。帖子使用 `no/at/from/to/kind/text`。完整字段类型和可选字段通过 `--print-schema` 查看。

获取快照时应保存 `agySwarm` 投影的 view 对象，或保存 Remote 返回的 `{ "board": ... }` 包装。本工具**不会**连接正在运行的 DSH Host、搜索 Session 存储或自行选择轮次；`/swarm board` 的文本输出也不是本命令可读取的 JSON。一次运行只导出输入文件中的这一轮。

### 缺字段与错误输入

- 快照缺字段时仍尽量输出 Markdown，相应位置显示 `—`，并在文末「数据缺口」逐项说明。
- 非对象成员/帖子会被忽略并记录；无法关联的评审、非指定验证者、缺失的报告引用也会列入数据缺口。
- 非法 JSON、不存在的文件、根值不是对象、未知参数、冲突输入方式或试图覆盖输入文件时，命令以非零状态退出并输出可读错误。
- `--print-schema` 打印的是结构说明，不是 JSON Schema，也不表示导出前会强制拒绝所有缺字段快照。

## 报告怎样归集

执行者提交 `swarm_report` 时，把自己实际收到并据以完成工作的简报帖号填入 `brief`，交付证据填入 `evidence`。改简报会生成新的帖号，旧简报下工作的报告不能提交到新指派上。在升级期间，一份由旧版发出、已经收件且从未修订的首次指派只有一个可能的版本，旧工具调用在这种情况下仍可省略 `brief`。

报告和评审保留可阅读的原文。新记录通过可选的 `post.fact` 同时保存成员身份、简报帖号及评审与报告的关联，沿用现有的 v1 事件类型。旧快照通过原简报、报告收件人、验收交接和评审开头的固定格式读取。若旧报告出现在修订之后、缺少版本关联，或被评报告已不在快照内，导出器会标注证据缺口。在活动轮次中，执行者可对最新已收到的简报重新提交。

导出器保留报告原文。要填写摘要列，可以在 `evidence` 中使用以下段落标签。

```text
变更文件：
- src/example.js：修复入口校验
- test/example.test.js：补回归用例
命令与结果：
- npm test：147 tests / 133 pass / 0 fail / 14 skipped
风险：
- 未覆盖真实 RC Host；需按 TESTING.md 复验
```

支持 `变更文件` / `改动文件` / `Changed files` / `Files changed`，`命令与结果` / `验证` / `测试` / `Tests` / `Verification`，以及 `风险` / `未完成` / `限制` / `Risks` / `Limitations` 等等价标签；中英文冒号均可。未标注的内容不会被猜测成文件或命令，报告原文仍可展开核对，摘要位置显示 `—` 并记录数据缺口。

当前风险从成员字段所引用的报告提取。已明确标注风险或验证段落时，围栏代码块可承载该段的原始输出，围栏内的文字不建立新段落。当前报告缺少风险说明时显示未知。评审帖保留以下兼容格式。

```text
@worker #6 [changes] 需要修正的证据
@worker #7 [pass] 独立验证证据
```

最终 pass 必须能在帖子中关联同一 worker、当前报告号及其指定 verifier。另一个 verifier 的 pass 或成员字段里孤立的 `verdict: "pass"` 不会被静默当作有效的指定独立验收。

## 输出为何可稳定 diff

- 固定章节与字段顺序，成员、报告、评审保持快照中的顺序。
- 不写入导出时刻、随机值或 ANSI 颜色。
- 开始时间取首个带时间的 `goal` 帖；缺失时回退到首条带时间的帖子并记录数据缺口。
- 结束时间取最后一条 `finish` 帖；进行中或已停止但没有 `finish` 的轮次显示 `—`，不会把导出时间伪装成结束时间。
- 「最近活动」取最后一条带时间的帖子。所有时间字符串均来自快照。
- 报告原文使用可扩展代码围栏，报告内已有 Markdown 代码块也不会提前截断。

相同输入会产生相同 Markdown。工具只整理已有证据，不验证时间是否真实、命令是否确实运行过，也不把历史返工项删除。

## 一页实际输出样例

下面节选自 2026-12-10 的本地验证：用生产 `openBoard()`、`plan()`、`report()`、`review()`、`finish()` 和 `projection.apply()` 构造一轮包含两次报告、一次返工和最终 pass 的 board，经 `projection.wire.viewSchema` 校验后，以 `{ "board": ... }` 文件输入导出。它是**生产状态迁移生成的真实结构快照**，不是一次真实模型调用。报告原文折叠块在此省略，其余关键字段保持实际输出。

````markdown
# Whale Pod 验收单

## 轮次

| 字段 | 内容 |
| --- | --- |
| 标题 | 验证生产 board 快照可以导出 PR 验收单，并保留返工与最终通过。 |
| 轮次 ID | b4714708-aeb2-45b8-905a-ff4d727ff4bb |
| 状态 | complete |
| 开始时间 | 2026-12-10T10:58:12.593Z |
| 结束时间 | 2026-12-10T10:58:12.600Z |
| 最近活动 | 2026-12-10T10:58:12.600Z |

## 目标原文

```text
验证生产 board 快照可以导出 PR 验收单，并保留返工与最终通过。
```

## 成员

| 成员 | 角色 | 模型 | 推理强度 | 状态 | 指定验证者 |
| --- | --- | --- | --- | --- | --- |
| @coordinator | coordinator | gateway/moma/kimi-k3.1-pro | — | waiting | — |
| @monitor | monitor | — | — | waiting | — |
| @verifier | verifier | gateway/moma/kimi-k3.1-pro | max | waiting | — |
| @developer | worker | gateway/moma/kimi-k3.1-pro | max | waiting | @verifier |

## 按成员归集的交付

### @developer

- 任务简报：实现验收单并运行独立检查。
- 当前报告：#6；当前结论：pass；指定验证者：@verifier

| 报告 | 时间 | 改动 | 命令与结果 |
| --- | --- | --- | --- |
| #4 | 2026-12-10T10:58:12.599Z | - tools/acceptance.mjs：初版 | - node tools/acceptance.mjs --demo：失败，未保留返工 |
| #6 | 2026-12-10T10:58:12.600Z | - tools/acceptance.mjs：保留完整评审时间线 | - node --check tools/acceptance.mjs：通过<br>- node tools/acceptance.mjs --demo：通过 |

- 返工项：#5 独立复跑确认返工历史缺失。
- 最终通过：#7（报告 #6）独立重跑语法与 demo 检查，结果一致。

## 独立验证者结论

| 帖号 | 时间 | 验证者 | 成员 | 报告 | 结论 | 证据 |
| --- | --- | --- | --- | --- | --- | --- |
| #5 | 2026-12-10T10:58:12.599Z | @verifier | @developer | #4 | changes | 独立复跑确认返工历史缺失。 |
| #7 | 2026-12-10T10:58:12.600Z | @verifier | @developer | #6 | pass | 独立重跑语法与 demo 检查，结果一致。 |

## 未完成与风险

- 无（仅依据当前快照；不包含快照之外的检查。）

## 数据缺口

- 无
````

## 回归验证

```sh
node --test test/acceptance.test.mjs
```

测试夹具全部内联，不依赖本机临时目录。覆盖稳定输出、生产 board 状态迁移与 wire schema、缺字段降级、畸形评审、指定验证者与当前报告的 pass 约束、标签解析、代码围栏、CLI 参数及 `--print-schema` 和生产 schema 的字段一致性。

## 已知限制

1. 没有 Host/Session 自动读取能力；必须先取得一轮 JSON 快照。
2. 不执行交付中的命令、不访问工作区文件、不联网核对提交，因此不能替代 `TESTING.md` 的异机验收或 verifier 的独立检查。
3. 任意自由文本里的文件、命令和风险不会被强行推断；需要结构化摘要时使用上述标签。
4. 「无风险」仅表示快照中没有待办或最新报告未声明风险，不代表快照之外没有风险。
