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
| F2 ✅0.7.11 | 侧边栏直接打开鲸群概览/讨论板 | 会话行与菜单入口 + `#whale-pod/<tab>/<sessionId>` 深链 + `agy-swarm:tab:<sessionId>` 页签记忆；不改投影协议（#123） |

## 四、排期

1. 0.7.10：R1–R6 已全部落地（P1 三连 + P2 三连）。
2. 0.7.11：F1 + F2 + R7 + R8 + R9 在同一工作树交付，五项均已独立验收通过，并完成含真实 Edge 的统一集成验证；未发布未经整体验证的 0.7.11/0.7.12 中间拆分版。
