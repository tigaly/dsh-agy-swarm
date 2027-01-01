# 鲸群 CLI 模式接入方案（RFC / Roadmap）

> **2027-01-01 · v1.1.2**（1.1.2 版本文档：在 1.1.1 真实 Codex / Grok 基础上新增 OpenCode 2.6 真实执行器与 `allowUnsandboxedOpencode` 权限开关，并收入 PR #5 护栏；`package.json` / `package-lock.json` 已升至 1.1.2，发布由维护者在验收后执行）。本节与 §10 / §11 是当前运行契约；§1.1 与 §9 保留为 1.1.0 Mock 历史基线，§2–8 是原方案与设计背景，与本节或代码冲突时以代码与本节为准。
>
> **证据口径**：① **PR #4 实现内容**：Codex CLI 与 Grok CLI 真实本机执行（`src/cli-codex.js` / `src/cli-grok.js` / `src/cli-runner.js`）、按成员选 CLI 模型与推理强度、`cliPermission` / `cliTimeoutMs` / `allowUnsandboxedGrok` 设置与二次确认、headless 等待修复（`88e9826`）、CLI 成员入口收口、中文 / 空格路径发布预检修复、配套测试与文档；**agy 仍为 Mock**。② **贡献者自述已验证（PR #4 描述）**：macOS 上 `SWARM_PREVIEW_BROWSER_TEST=1 npm test` 为 672 通过 / 0 失败 / 1 跳过（Windows 专用），真实 Codex 在 DS Web、headless 新任务、会话续跑、DSH 原生成员 + Codex 独立验收的混合流程及 Web 超时暂停；`npm run check` / `npm run guard` / `git diff --check` 通过。③ **PR 测试方案记录的 Windows 真机结果**（见[测试方案](./CLI-MODE-TEST-PLAN.zh.md)文首）：Codex `0.180.0-alpha.5.1` 与 Grok `2.0.31` 的 T-E2E-02 / 04 / 15 闭环、模型目录与权限 / 取消 / 超时记录。④ **仍未验证 / 风险**：PR 描述明确其最终 macOS 复测**未验证 Grok 登录后的端到端执行**（Grok 自动化用替身）；Windows 完整实跑与 Grok 登录 E2E 以独立验收记录为准；Windows Grok 2.0.31 **无强制文件隔离**，只读档默认拦截、工作区写入需显式确认 `allowUnsandboxedGrok` 且仍可能写到工作区外；`danger-full-access`、运行中重启真实宿主、未登录 / 认证失效真机路径与 `agy` 真实执行均未验证。
>
> **⑤ 1.1.2 新增**：OpenCode 2.6 真实执行器（`src/cli-opencode.js`，`opencode run --standalone --archived --format json --agent whale-pod`，NDJSON 事件流解析）、保守权限默认与 `allowUnsandboxedOpencode` 开关、模型 `provider/model#variant`、认证 env 透传；PR #5 证据门禁 / mock 收队 / 看板过滤分页与成员恢复。**OpenCode 真实模型 smoke 尚未执行**（需用户授权登录或凭据）；1.1.2 的验证为 fake CLI 自动化 + 本工作树 `npm run check` / `SWARM_PREVIEW_BROWSER_TEST=1 npm test` / `GUARD_BASE=v1.1.1 npm run release:check` / `npm pack --dry-run --json` 实跑（计数见测试方案 §1.0；Host rc 通道 SKIP）。
>
> [真机验收记录](./CLI-MODE-TEST-PLAN.zh.md) · [配置入口](../README.md) · [按成员选择模型](#按成员选择模型与推理强度)

## 当前接入方式

- Codex、Grok 和 OpenCode 使用真实 CLI，agy 使用进程内 Mock。原来保存的 Codex Mock 路由升级后也会启动真实进程，请先核对自动派工规则。协调者、解读助理和监控者仍走 DSH。
- 规则成员写 `executor: codex`、`executor: grok` 或 `executor: opencode`。工具使用 `workers[].route.executor` 和 `verifier_route.executor`。角色默认值为 `verifierRoute` 和 `auditorRoute`。一次派工的显式路由优先。CLI 使用自己的模型与推理强度字段，不继承 DSH 的 provider、model、reasoningEffort 或 blockedModels。
- 采用现有 `SwarmRuntime.cliRuns` 管理一次性进程，未注册 DSH provider。每次唤醒传入目标简报、负责路径、验收项与待处理帖子。验收员按顺序逐份处理报告，结论必须对应此次投递的报告号。未指定目录时沿用会话目录，验收优先使用被验成员目录。取消、超时、非零退出或无效 JSON 不得生成成功记录。
- `src/cli-runner.js` 限制环境变量和输出，支持 Windows 原生程序与 .cmd/.bat 包装器，关闭时终止进程树。PATH 以外可设置宿主环境变量 `WHALE_CODEX_BIN`、`WHALE_GROK_BIN` 或 `WHALE_OPENCODE_BIN`。Windows 也检查用户的 `.grok/bin/grok.exe`。可用性只检测文件，不验证登录或模型额度。
- Codex 使用 `codex exec --json --ephemeral --skip-git-repo-check -C <cwd> -s <permission> -c approval_policy=never --output-last-message <file> -`。提示经 stdin 输入，只读取隔离临时目录中的最终回答文件（上限 256 KiB），结束后清除。不会从工具事件中提取报告。Windows 沙箱档指定 `-c windows.sandbox=unelevated`，本机仅传 `-s workspace-write` 曾退回只读。未添加 `--trust` 或绕过审批和沙箱的参数。
- Grok 使用临时提示文件与 JSON 信封，详见 §10。各 CLI 使用各自的本机账号或本机凭据，插件不登录，不注入宿主 API 密钥（仅对 OpenCode 显式透传用户提供的 `OPENCODE_API_KEY`）。CLI 自身配置和工具可影响行为，请使用可信环境。
- OpenCode 使用 `opencode run --standalone --archived --format json --agent whale-pod`，prompt 走 stdin，cwd 继承，可选 `--model provider/model#variant`。NDJSON 事件流中 `text` 增量按 `messageID` + `part.id` 拼接；最终回答取**最后一条含非空文本的 assistant message（同一 `messageID`）内全部 `text` part 按顺序拼接后的完整文本**（忽略更早 `messageID` 的中间叙述），不是只取最后一段非空 text part；`error` 事件、空输出、坏行导致无有效事件或空答案一律失败。真实执行结果始终 `mock: false`，失败返回结构化错误，不伪造报告 / 验收。详见 §11。
- OpenCode 权限：`read-only` 不需要 `allowUnsandboxedOpencode`，但**启动前必须通过 fail-closed 预检**：用同一 env 运行 `opencode --standalone debug agents`，解析 `whale-pod` 的有效 `permissions`，断言通配 deny、显式 deny（`edit` / `shell` / `subagent` / `execute` / `external_directory` / MCP 等）与只读 allow 规则生效且 `.env` / `.env.local` 不被允许；预检失败、超时、解析失败或规则不符即拒绝运行（不降级为 allow-all）。预检通过后经 `OPENCODE_CONFIG_CONTENT` 注入 `update: 'disable'`、顶层 `permissions` 与 `agents['whale-pod']` 双份相同规则（通配 deny；显式 deny `edit` / `shell` / `subagent` / `execute` / `external_directory`；allow `read *` 之后再列 `*.env` / `*.env.*` 为 ask、`*.env.example` 允许，最后 allow `glob` / `grep` / `webfetch` / `websearch` / `skill` / `todowrite` / `question`，按 last-match-wins 保住 env ask），传 `--agent whale-pod`、不传 `--auto`。`workspace-write` 与 `danger-full-access` 均需 `allowUnsandboxedOpencode === true`（默认 false，设置页勾选 / 选择全权限均需二次确认），否则 runtime 与 executor 双重拒绝、不静默降级；`workspace-write` 不传 `--auto`，**只有 `danger-full-access` 传 `--auto`**。权限是 CLI 工具级规则，不是 OS 沙箱。
- OpenCode 环境：沿用 `sanitizeCliEnv` 白名单，额外透传 `XDG_*`、`OPENCODE_API_KEY`（唯一显式前传的 provider 密钥）与 `OPENCODE_DB`（自定义凭据 DB 路径，非密钥），剥离其他 `*_API_KEY` 与 `OTEL_*` 及 `OPENCODE_CONFIG` / `OPENCODE_CONFIG_DIR`；固定 `OPENCODE_DISABLE_AUTOUPDATE=1`、`OPENCODE_CONFIG_PROJECT_DISABLE=1`、`OPENCODE_DISABLE_PROJECT_CONFIG=1`。本机已登录的 OpenCode 账号（`opencode.db` 凭据表）或显式 `OPENCODE_API_KEY` 可用；**有意限制**：依赖宿主 `OPENAI_API_KEY` 等其他 provider 环境密钥的 OpenCode 模型不可用（只能靠本机 DB 登录或 OpenCode 自己的配置）。插件不登录、不写板 / 日志输出凭据。上游为官方 npm `@opencode/cli`（`anomalyco/opencode`），2.6 线最后稳定版 2.6.7（2026-12-22），当前 latest 2.7.0（2027-01-01 时点），Windows x64 支持，本机需安装 `@opencode/cli` 2.6.x。
- **证据与收队（PR #5，1.1.2）**：CLI worker / auditor 的报告与 `swarm_report` 共用证据门禁，`changes` / `checks` / `notRun` 至少一项非空；verifier 的 `pass` 须覆盖 worker 声明的每条 `acceptance[].command`（`verification` 条目为 `method: rerun`、`outcome: confirmed` 且命令匹配），校验在 `board.review` 共享门禁，DSH 与 CLI 验收一致。报告 / 验收的 `mock` 以实际运行结果为准（缺省仅 agy 视为模拟），真实 codex / grok / opencode 不标 mock；`swarm_finish` 在 mock 报告或 mock 验收的当前 pass 上必须显式 `mock_preview: true`，并在 finish 事实记 `mock: true`。
- **成员恢复（PR #5，1.1.2）**：`swarm_manage { action: "recover" }` 可原地恢复暂停的 DSH worker / verifier / auditor，或等待中仍有未送达积压的成员；CLI 成员仍不可原地恢复（一次性进程不可续跑），暂停后通过讨论板公开点名重新派工或改用 DSH。

### 按成员选择模型与推理强度

在设置页的团队规则中展开成员的高级设置，选 Codex CLI、Grok CLI 或 OpenCode CLI。可按团队统一应用，也可逐个修改。模型与推理强度都可单独留在「本机默认」。解读助理只走 DSH，agy 模拟执行不提供这两项。旧配置只写 `executor` 仍有效。OpenCode 用 `cliModel` 指定模型，模型可带 `#variant` 后缀，不支持 `cliReasoningEffort`。

| 可选字段 | Codex CLI | Grok CLI | OpenCode CLI |
| --- | --- | --- | --- |
| `cliModel` | `--model` | `--model` | `--model provider/model[#variant]` |
| `cliReasoningEffort` | `--effort` | `--reasoning-effort` | 不支持（传入即拒绝，改用 `#variant`） |

OpenCode 的 `cliModel` 必须为 `provider/model`，可追加可选 `#variant`（例如 `provider/model#high`）。`opencode --standalone models` 的纯文本输出经剥 ANSI、去重、忽略噪声后作为模型目录；`#variant` 由调用方填写，不来自目录。设置页对 OpenCode 使用可输入的 provider/model#variant 输入框 + datalist（无 effort 下拉）。显式指定的基础模型须存在于 `opencode --standalone models` 目录。

留空就省略对应参数，插件不写入用户的全局 CLI 配置。下面是插件配置片段，模型 ID 以本机目录为准。

```yaml
verifierRoute:
  executor: grok
  cliModel: grok-4.7
  cliReasoningEffort: medium
rules:
  - id: cli-test
    name: 双成员测试
    keywords: [联调]
    workers:
      - name: writer
        brief: 编写功能
        executor: codex
        cliModel: gpt-6.2-sol
        cliReasoningEffort: low
      - name: tester
        brief: 补充测试
        executor: codex
        cliModel: gpt-6-luna
```

1. 规则匹配只生成提案。协调者派工时，显式 `workers[].route` 或 `verifier_route` 替换整条路由。例如显式 `{"executor":"codex"}` 恢复本机默认。
2. 省略路由、成员别名和职责与本轮提案吻合时，采用提案中记录的 CLI 设置。团队统一应用会把值复制到成员配置中，之后可单独调整。其他审计员和验收员按 `auditorRoute`、`verifierRoute` 取默认值，未配置则保留原有 DSH 行为。
3. 成员创建后，后续唤醒和验收交接沿用板上保存的路由。调整规则不会改写已派工成员的设置。运行中不支持 `swarm_manage model` 换 CLI 模型。

设置页按需调用 `models({executor})`，宿主只返回可选 ID 和强度。成功结果在宿主缓存 60 秒，同页同一执行器共用一次请求。显式指定的选项在执行前校验，过期的模型或已知不支持的强度会暂停成员并显示原因。两个选项均留空时，执行不依赖目录读取成功。目录不代表额度或登录保证。

**本机实测快照（2027-01-01）**。Codex CLI 0.180.0-alpha.5.1 的 `codex debug models` 中有 9 个面向用户的模型。模型变更时以当前登录账号返回的列表为准。

| 模型 ID | 可选推理强度 |
| --- | --- |
| `gpt-6.3-astra` | low、medium、high、xhigh、max、ultra、persistent |
| `gpt-6.2-astra`、`gpt-6.2-sol`、`gpt-6.1-terra`、`gpt-6.1-sol`、`gpt-6-astra`、`gpt-6-sol` | low、medium、high、xhigh、max、ultra |
| `gpt-6-luna`、`gpt-5.6-luna` | low、medium、high、xhigh、max |

Grok CLI 2.0.31 的 `grok --no-auto-update models` 在测试账号列出 59 个具体 ID，包括 `grok-4.7`（当时默认）、`grok-4.6`、`grok-4.5` 及其他系列。设置页用「本机默认」表示 `default` 别名。本机参数解析器接受 low、medium、high、xhigh，目录没有逐模型强度表。个别模型可能忽略或拒绝该值。Codex 只指定强度时也无法预知本机默认模型，会展示目录中的强度并集。

### 插件全局配置

| 字段 | 缺省 | 说明 |
| --- | --- | --- |
| `cliPermission` | `workspace-write` | 可选 `read-only`、`workspace-write`、`danger-full-access`。全权限在设置页须二次确认，不会自动升级。 |
| `cliTimeoutMs` | 900000 | 单次进程超时，整数 1–86400000 毫秒。 |
| `allowUnsandboxedGrok` | false | Windows Grok 2.0.31 实测可写工作区外。在工作区写入档需要确认风险才运行，仍传 `--sandbox workspace`。只读档始终拦截 Windows Grok。此开关不改变 Codex。 |
| `allowUnsandboxedOpencode` | false | OpenCode 没有 OS 沙箱：`read-only` 不需要此开关（但启动前须通过 `opencode --standalone debug agents` 的 fail-closed 权限预检，否则拒绝运行）；`workspace-write` 与 `danger-full-access` 均需显式开启（设置页勾选 / 选择全权限需二次确认），否则 runtime 与执行器双重拒绝、不静默降级。只有 `danger-full-access` 传 `--auto`（宿主机全权限、非沙箱）。 |

---

## 目录

1. [摘要](#1-摘要)
  - [1.1 历史基线](#11-历史基线110)
2. [背景与问题](#2-背景与问题)
3. [已确认决策与 MVP 范围](#3-已确认决策与-mvp-范围)
4. [目标架构与契约](#4-目标架构与契约)
5. [生命周期与协议](#5-生命周期与协议)
6. [改动面、文件所有权与实施阶段](#6-改动面文件所有权与实施阶段)
7. [风险与缓解](#7-风险与缓解)
8. [贡献者指南](#8-贡献者指南)
9. [历史状态与非承诺声明](#9-历史状态与非承诺声明110)
10. [GROK CLI 支持](#10-grok-cli-支持)
11. [OpenCode 2.6 支持](#11-opencode-26-支持)

---

## 1. 摘要

- **一句话**：保留现有 DSH 模型路由与进程内子代理不变，为 `worker` / `verifier` / `auditor` 增加一个独立的**执行方式（executor）**维度：`dsh`（缺省）、`codex`、`agy`、`grok`、`opencode`；被选中的成员由本机安装的 Codex / Grok / OpenCode CLI 以**一次性（one-shot）子进程**执行，完成后把最终回答里的**结构化 JSON** 交回插件校验，翻译成讨论板上的 `report` / `review` / `post`。GROK CLI（`executor: 'grok'`）已接入，见 §10；OpenCode 2.6（`executor: 'opencode'`）已接入，见 §11。
- **不做**：不把 CLI 伪装成 LLM provider / chat adapter；不动协调者、解读助理（narrator）、监控者（monitor）的 DSH 执行路径；不采用宿主官方 Codex bundle 自带的固定载荷（用户已选本机 CLI 路线）。
- **权限**：插件设置提供 CLI 权限选项，**默认可写当前工作区（workspace-write）**；只读（read-only）可用；危险全权限（danger-full-access）必须由用户显式开启，插件不会自动升级权限，也不会自动重试提权。OpenCode 另有保守默认：`workspace-write` / `danger-full-access` 均须额外开启 `allowUnsandboxedOpencode`，详见 §11。
- **运行形态**：MVP 只做 one-shot。同一个成员可以被多次唤醒（例如 verifier 退回修改），但每次唤醒都是一次**全新的 CLI 调用**，由插件重放必要上下文；不支持 CLI 会话续聊、私信 CLI 成员、给 CLI 成员换模、`isolated` worktree、宿主重启后冷恢复。
- **登录与凭据**：CLI 的安装、登录、模型选择、原生配置由用户在本机自行完成；除用户显式提供且仅向 OpenCode 子进程透传的 `OPENCODE_API_KEY`（以及仅透传路径、非密钥的 `OPENCODE_DB`）外，插件不读写、不保存、不转发任何 CLI 凭据，也不把宿主 LLM 的 API key 注入子进程。

## 1.1 历史基线（1.1.0）

> 本节是 v1.1.0（合并线 `af69b7e`）的历史事实记录（冻结保留）；当时 §2–§6 仍是真实 CLI 的目标设计。1.1.1 的现状见文首与测试方案 §1.0。

### 1.1.1 已实现并合并到 master 的范围

代码已合并到 master `af69b7e`（合并提交 `62f1dc4` / `3213352` / `af69b7e`，前置实现提交 `2e6f886` 配置 / 板 / options、`90feca1` 设置 UI、`074e5c1` Mock 运行时与工具校验）。本轮交付是 **Mock 预览**，不是真实 CLI 调用。

| 层 | 提交 | 已实现内容 |
| --- | --- | --- |
| 配置 / 板 / Remote | `2e6f886` | `src/config.js`：规则 worker 支持扁平 `executor: 'codex' \| 'agy'`（兼容输入 `route.executor` 并归一为扁平），角色默认路由 `verifierRoute` / `auditorRoute` 接受 CLI，`narratorRoute` 拒绝 CLI；缺省 / `null` / 空串 / `'dsh'` 归一为 DSH 且不写 `executor`；CLI 路由与 `provider/model/reasoningEffort` 混用、未知 executor 一律拒绝；`resolveAutoAssignment` 候选、`plan()`、`retire()` 透传 CLI 路由并标 `routeOrigin: 'explicit'`；`blockedModels` 不拦 CLI。`src/board.js`：路由 schema 可选 `executor: 'dsh' \| 'codex' \| 'agy'`，显式 `dsh` 规范化时移除，CLI 混用字段 / 未知值在 schema 层拒绝，板面显示 `CLI: codex` / `CLI: agy`。`src/remote.js`：`options()` 返回 `executors: [{ id:'codex', label:'Codex CLI（Mock）', available:true, mock:true }, { id:'agy', label:'agy CLI（Mock）', available:true, mock:true }]`（每次返回新数组；无 `dsh` 项，UI 自行提供「普通模型（DSH）」选项）；`saveConfig` 经 `normalizeConfig` 持久化 CLI 路由并拒绝非法值。 |
| 设置页 UI | `90feca1` | `lib/client.js`：角色默认路由（verifier / auditor）与团队规则 / 成员路由增加「执行方式」选择：普通模型（DSH）/ Codex CLI（Mock）/ agy CLI（Mock）；narrator 不提供 CLI 选项且保存校验拒绝 CLI narrator；选择 CLI 后隐藏并清空 provider / model / reasoningEffort，只保存 `{ executor }`，切回 DSH 恢复原字段；规则团队默认、规则 worker、WorkerCard、MemberCard 显示 `CLI: codex` / `CLI: agy`；旧宿主 `options` 无 `executors` 时使用内置 Mock 回退；中英文案与校验消息成对；Mock 提示明确「仅模拟 CLI 调用，不会真实启动 Codex / agy」。 |
| Mock 运行时与工具 | `074e5c1` | 新增 `src/cli-mock.js`：进程内确定性 Mock，不 `spawn`、不联网、不登录、不读工作区。`createCliMock().invoke(request, signal)` 返回 `{ ok, mock:true, executor, runId, exitCode, timedOut, stdout, stderr, finalText, durationMs }`（失败路径同样带 `mock` 标识）；测试 / 手工预览可用 `WHALE_CLI_MOCK_RESULT`（`success` \| `fail` \| `timeout` \| `throw` \| `invalid-json` \| `schema-error` \| `empty`）与 `WHALE_CLI_MOCK_DELAY_MS` 控制，也可通过 `options.cliMock` 注入替身。worker / auditor 的 Mock 输出 `type:'report'`，verifier 输出 `type:'review'`（针对其当前 pending 报告，`pass` 含一条 `inspect/confirmed`），均为带 JSON 围栏的最终文本并带 `[mock-cli][codex\|agy]` 标识；报告的 `checks` 全为 `not_run`，并明确写出未执行真实命令、未改工作区、未创建提交。`parseCliResult` 严格校验 schema（未知字段 / 缺必填 / 枚举 / 超长）与板面一致性（brief、worker、report、指定 verifier），多候选歧义拒绝；只接受 `report` / `review`，**不支持 `post` 类型**。`src/runtime.js`：`route.executor` 走后台 Mock 运行，写入 `cliRuns` 句柄表（不调用 `ctx.subagents` / 无 `childId`）；成员状态 `waiting → working → waiting`；成功的 report / review 只经真实 `board.report()` / `review()` 门写入并沿用 deliver 唤醒；失败 / 超时 / 抛错 / 坏 JSON / schema 错 / 旧 brief 一律 `paused` + `@system` notice，不伪造报告；取消 / stop / remove / close / dispose 中止 Mock 并忽略迟到结果；重启后 CLI `working` 成员置 `paused` 且不重试；对 CLI 成员私信、换模、`isolated: true`、narrator CLI 明确拒绝；`proposalText` 对 CLI 候选显示 `CLI: codex (mock)` / `CLI: agy (mock)`；无 executor 成员的 DSH `spawn` / `sendMessage` / `interrupt` 路径保持原样。`src/tools.js`：`swarm_assign` 接受并归一 worker `route.executor` 与 `verifier_route`，配置的 CLI `verifierRoute` / `auditorRoute` 生效；CLI 路由跳过 DSH `validateRoute` / `resolveCallConfig`，只做已知 executor 可用性检查（Mock 恒可用）；混用 / 未知 executor / `isolated: true` + CLI 在写板前整批拒绝；`swarm_manage model` 拒绝 CLI 成员及把成员切成 CLI。`index.js`：Config schema 仅给规则 worker 与角色路由增加可选 `executor` 字段。 |

### 1.1.2 与原 RFC 设计的差异（1.1.0 基线时点；后续已在 v1.1.1 变化）

> 以下差异是 **v1.1.0 基线时点（2026-12-31）**的记录，冻结保留以说明 Mock 演进。v1.1.1 已落地真实 Codex / Grok 执行、`cliPermission` / `cliTimeoutMs` / `allowUnsandboxedGrok`、共享 `src/config-policy.js` 等；现状见文首、§3.2 / §4.3 / §4.4 的 v1.1.1 注与 §10，本节「尚未落地 / 未实现」表述不代表 v1.1.1。

- **执行接缝是进程内 Mock，不是外部 provider**：当前 runtime 通过 `options.cliMock`（缺省 `createCliMock()`）执行，未调用 `ctx.subagents.registerProvider()`，也未实现 `src/cli-runner.js`、`src/cli-codex.js`、`src/cli-agy.js`、`src/cli-provider.js`；`options.executors` 的 `available: true` 只表示 **Mock 可用**，不探测本机二进制或登录态。
- **权限设置尚未落地**：`cliPermission` / `cliTimeoutMs` 不在 `index.js` Config schema 中，设置页也没有权限三档控件；runtime 只是把 `policy().cliPermission ?? 'workspace-write'` 放进 Mock 请求（Mock 不使用），没有真实权限参数映射或沙箱语义。§3.2 / §4.4 的三档权限仍是目标设计。
- **不做真实预检**：CLI 路由不做 DSH 授权 / `resolveCallConfig`，也不探测真实 CLI 是否安装；派工只检查 executor 是已知的 `codex` / `agy` 且 Mock 可用。
- **`post` 输出类型未实现**：`parseCliResult` 仅支持 `report` / `review`；§5.5 的 `post` 契约留待真实适配器阶段决定。
- **Host / Client 判定未抽共享模块**：没有新增 `src/config-policy.js`；Host 侧路由判定在 `src/cli-mock.js` 与 `src/config.js`，Client 侧在 `lib/client.js` 内各自实现，两边由测试保证一致。后续接入真实 CLI 时建议抽出共享策略，避免漂移。
- **尚未拆出真实 CLI 权限枚举、超时与并发上限**：`open questions`（§8.5）中的权限粒度、`cliTimeoutMs`、`cliMaxConcurrency`、额外参数、诊断文件等仍待决定。
- **文档提交不改变发布 / 安装状态**：本轮同时把 `package.json` / `package-lock.json` 升到 1.1.0 并更新 README / TESTING / CHANGELOG / 两份 CLI 文档；这不等于已 `npm publish` 或已安装到任何 profile（发布由协调者 / 发布者在合并验收后执行）。

### 1.1.3 已实现的验收证据（2026-12-31）

| 检查 | 结果 | 说明 |
| --- | --- | --- |
| `npm test`（合并线 `af69b7e`，隔离工作树 `cli-docs-110` 实跑） | **637 tests / 608 pass / 0 fail / 29 skipped，exit 0** | 29 skipped 为既有真实 Edge opt-in 门控（未设置 `SWARM_PREVIEW_BROWSER_TEST=1`），不是失败 |
| `npm run check`（同上） | exit 0 | `node --check` + `check-metadata` + `sync-wire` + `sync-avatar` 全部通过 |
| `node tools/guard-shortcuts.mjs --base v1.0.3`（同上） | exit 0，`GUARD PASS` | 无断言削弱 / skip / 删除测试等捷径 |
| 定向 5 个 CLI 测试文件（本轮实跑） | **45 tests / 45 pass / 0 fail / 0 skipped，exit 0** | `cli-config` / `cli-ui` / `cli-mock` / `runtime-cli` / `tools-cli` |
| 定向 8 文件（验收者 @verifier-2 #29 在合并线实跑） | **200 tests / 200 pass / 0 fail / 0 skipped** | CLI 5 文件 + `config` / `board` / `client` 回归 |
| 仓库外只读合并冒烟（`N:\pi-tmp\verifier-2\merge-smoke.mjs`，验收者 #29，本轮复核） | **34/34 PASS**，`smoke_failures=0` | 直接导入合并后真实模块、不使用 projection shim：CLI worker Mock report → DSH verifier review → finish、DSH worker → CLI verifier Mock review → finish、executor 投影往返保留、UI 形载荷经 `remote.saveConfig` / `normalizeConfig` → `resolveAutoAssignment` → `board.plan`、`options.executors`、`proposalText`、拒绝项与失败暂停不伪造 |
| 真实 CLI E2E（T-E2E-01…12） | **未执行 / blocked** | 真实适配器未实现；`agy` 未安装；`codex` 登录态未验证；不得用 Mock 结果替代 |

新增测试文件：`test/cli-config.test.mjs`、`test/cli-ui.test.mjs`、`test/cli-mock.test.mjs`、`test/runtime-cli.test.js`、`test/tools-cli.test.js`。其中 `test/runtime-cli.test.js` 在分支阶段内置 test-only projection shim（把 CLI 路由临时映射成占位 DSH 路由）；合并线 `src/board.js` 已原生支持 `executor`，该 shim 已冗余但无害，列为后续清理 / 保留评估项（测试方案 §10）。

---

## 2. 背景与问题

### 2.1 为什么在 API 模式之外要 CLI 模式

现有鲸群 1.0.3 的成员全部通过 DSH 的 LLM 路由运行：成员的路由形状是 `{ provider, model, reasoningEffort? }`，由 `ctx.subagents.startActivation({ provider: 'spawn', childId: member.id, ... })` 创建进程内容器会话（`src/runtime.js`），模型调用、工具调用、审批与沙箱都由 DSH 宿主提供。用户已经可以用 DSH 支持的 API 提供方组合出不同的模型阵容。

CLI 模式要解决的是另一类需求：用户本机已经安装并登录了完整的编程 Agent CLI（Codex CLI、agy CLI），希望把这些 **CLI 自带的 Agent 能力**（自己的工具集、文件编辑、终端、上下文管理与原生登录/额度）作为鲸群成员的执行后端，而不是再配置一套 API 提供方。它和“换一个模型 API”不是同一件事。

### 2.2 CLI 是完整 Agent，不是 chat completion

- 一个 chat completion 模型按协议返回文本或 DSH 的工具调用；DSH 子代理会话依赖这套协议来产生 `swarm_*` 工具调用、流式事件、模型选择与中断。
- `codex exec` / `agy --print` 这类一次性 CLI 是**自带工具循环的完整 Agent**：给它任务，它自己读写文件、运行命令，最后给出一段最终回答。它在自己的会话里不认识 `swarm_report`、`swarm_review`、`swarm_post` 这些 DSH 工具，也不会产出 DSH 的 tool-call 协议。
- 因此 CLI 成员与鲸群的接口只能是**文本进、结构化文本出**：插件把简报、板面上下文和输出契约写进提示词，CLI 在真实工作区里完成任务，最终回答按约定输出 JSON；插件校验后用现有板协议落账。

### 2.3 方案比较

| 方案 | 做法 | 结论 |
| --- | --- | --- |
| **A. CLI 当 LLM provider / adapter** | 通过 `ctx.llm.registerAdapter()` 或自建 chat adapter 把 CLI 注册成模型提供方，复用现有成员路由 | **不选**。CLI 是完整 Agent，无法可靠地按 DSH 的 tool-call 协议与流式事件工作；`swarm_*` 工具调用、模型/推理强度参数、审批与中断语义都对不上。只能做纯文本演示，无法承担 worker/verifier 的真实交付与验收。 |
| **B. 另起一套 CLI 成员运行时** | 新做成套的 CLI 成员模型、会话记录、板面与恢复 | **不选**。重复实现现有讨论板、验收事实链、投递/游标/暂停机制，改动面和风险过大。 |
| **C. 混合执行器（已认可方向）** | 保留现有 DSH 路由与 `spawn` 子代理完全不变；只在成员维度增加 `executor`。CLI 成员仍走现有 board/report/review/deliver 协议，只把“执行这一段工作”换成外部 one-shot 子进程 | **推荐**。对现有 API 模式零侵入，讨论板、独立验收、结构化证据、收队门禁全部复用。 |
| **C2. C 的落地变体（用户已拍板，讨论板 #12）** | 自研薄驱动直接调用**本机安装的** `codex` 与 `agy` CLI；不使用宿主官方 bundle 自带的固定 Codex 载荷 | **MVP 采用**。两个 CLI 走同一套插件配置、权限与解析契约；不依赖官方 bundle 是否安装。 |

### 2.4 与宿主官方 Codex bundle 的对比

调查记录（讨论板 #9/#10、#13）显示：DSH 0.4.0-rc.2 在按需 bundle 目录里列出 `@deepseek-ai/dsh-subagent-codex`（以及 `-claude-code`），其描述是 “One-shot Codex subagent provider over the official app-server protocol”，自带固定版本的 `@openai/codex` 载荷，不要求本机 `codex` 可执行文件；它通过 `ctx.subagents.registerProvider()` 接入，但 desktop profile 并未安装/启用，也没有 agy 的官方 bundle。仓库内没有安装该包，本方案**不以它为依赖**。

| 维度 | 宿主官方 Codex bundle | 本方案 C2（本机 CLI） |
| --- | --- | --- |
| 可执行来源 | bundle 自带固定版本载荷 | 用户本机安装、用户自己更新的 `codex` / `agy` |
| 协议 | 官方 app-server JSON-RPC（one-shot 线程） | 自研驱动调用一次性 CLI 模式（Codex：`codex exec`；agy：打印/非交互模式，以安装后 `--help` 为准） |
| 覆盖的 CLI | 只有 Codex | 同时覆盖 Codex 与 agy，共用权限/超时/解析框架 |
| 权限控制 | bundle 的 profile 配置项（如 `permissionMode`） | 鲸群插件设置统一提供权限选项，映射到各 CLI 参数 |
| UI | 走宿主 provider 配置 | 设置页“执行方式”选择器，与成员/角色默认路由联动 |
| 用户选择 | 不在首期路线内 | **已确认采用**（讨论板 #12：使用本机 `codex` 与 `agy`，登录由用户完成） |
| 冲突处理 | 官方 bundle 的 provider 名通常是 `codex` | 本方案注册带命名空间的内部 provider id（见 §4.3），避免与官方或社区 provider 重名 |

官方 bundle 仍可作为用户自行安装的独立插件存在，但 MVP 不读取它、不假定它已启用、不在两者之间自动回退。

---

## 3. 已确认决策与 MVP 范围

### 3.1 已确认决策（用户，讨论板 #12）

1. **CLI 是执行方式，不是模型提供方**：为 `worker` / `verifier` / `auditor` 增加 `executor` 维度；协调者、解读助理（narrator）、monitor 仍走 DSH；现有 API 路由保持不变。
2. **权限由插件设置提供**：**默认可写当前工作区**（让 CLI worker 能实际改代码）；危险的全权限必须用户显式开启；只读模式也可用。
3. **CLI 来源是本机实际安装的 `codex` 与 `agy`**：不采用宿主官方 bundle 自带载荷作为首期 Codex 路线；安装与登录由用户完成。
4. **MVP 先 one-shot**：成员的一次交付 = 一次独立 CLI 调用；结构化 JSON 交回讨论板；**不支持** CLI 成员私信、换模型、`isolated` worktree；重启/冷恢复、CLI 会话视图等列为后续。

### 3.2 MVP 范围（in scope）

> 注：v1.1.1 已实现真实 Codex / Grok 执行、权限三档与设置校验、真实可用性探测（只检测可执行文件）与真实子进程；v1.1.2 新增 OpenCode 2.6 真实执行器（`src/cli-opencode.js`）、`allowUnsandboxedOpencode` 开关、模型 `#variant` 与认证 env 透传（OpenCode 无 OS 沙箱，权限为工具级规则）；agy 仍为 Mock。实现走 runtime 进程表 `cliRuns`，**未注册外部 provider**（未调用 `ctx.subagents.registerProvider()`、未创建 `src/cli-provider.js`）；1.1.0 的 Mock 基线见 §1.1。

| 项 | MVP 约定 |
| --- | --- |
| 可配置角色 | `worker`、`auditor`（含审计员），以及独立验收者 `verifier` |
| 不可配置角色 | `coordinator`、`narrator`（解读助理 `@assistant`）、`monitor` 固定 `dsh` |
| 执行方式取值 | `dsh`（缺省，行为与 1.0.3 一致）、`codex`、`agy`、`grok`、`opencode`（`codex` / `grok` / `opencode` 真实执行，`agy` 仍为 Mock；`grok` 见 §10，`opencode` 见 §11） |
| 配置入口 | 角色默认路由（`verifierRoute` / `auditorRoute`）、团队规则 worker、成员/`swarm_assign` 的 `route`、`verifier_route` |
| 运行 | 外部 one-shot 子进程，工作目录为成员 `cwd` 或会话工作目录；一次交付一次运行；同一成员同一时间至多一个在途运行 |
| 权限 | 插件级设置，三档：`read-only` / `workspace-write`（默认）/ `danger-full-access`（显式开启）。OpenCode 另须 `allowUnsandboxedOpencode` 才运行 `workspace-write` / `danger-full-access`（`read-only` 不需该开关但须通过 fail-closed 预检并注入显式 deny 规则），详见 §11 |
| 结果 | CLI 最终回答中的 JSON → `report` / `review`（`post` 未支持），沿用现有板协议与验收门禁 |
| 板面 | 复用现有 report/review/evidence/rework/finish 流程；CLI 成员不新增独立会话视图 |
| 可用性 | 设置页显示执行器是否可用（只检测可执行文件，不验证登录或额度）；派工前预检；未安装/无法启动给出明确错误，不回退到其他模型或执行器 |
| 兼容 | `executor` 缺省或为 `dsh` 时，旧配置、旧板、旧行为不变 |
| 失败处理 | 任何失败、超时、取消、坏输出、越权输出都不伪造报告/验收；成员暂停并留 notice；绝不自动提权或换模型 |

### 3.3 MVP 明确不做（out of scope）

- CLI 成员的**私信**（`/swarm tell`、Web 面板“私信成员”）与 CLI 侧 `swarm_*` 工具调用。
- 给已派工的 CLI 成员运行中换模（`/swarm model`、`swarm_manage model`、面板换模）。新成员可以在派工前按文首约定选模型。
- CLI 成员的 **`isolated: true` worktree**（无法调用 DSH 的 `enter_worktree`，也没有子会话工作树事件）。
- **冷恢复 / 重启续跑**：宿主重启后 CLI 成员的在途运行不可恢复，置 `paused` 并说明原因；不自动重放，避免重复副作用。
- **CLI 会话续聊 / resume**（Codex `exec resume`、agy 会话、ACP、app-server 等）与流式进度展示、CLI 内部对话视图、CLI 成员在右侧栏打开子会话。
- **协调者 / narrator / monitor 走 CLI**；把 CLI 当 LLM 提供方（方案 A）。
- 宿主官方 Codex bundle 的安装、配置、联动与自动回退。
- CLI 自己的权限提示/审批桥接（CLI 必须非交互完成；挂起等待审批由超时兜底）。
- 登录自动化、凭据托管、额度/计费管理、CLI 版本管理。
- Windows 以外的首期真机验收承诺（POSIX 作为兼容目标与测试项，不作为 MVP 发布门槛的必要条件，见测试方案）。

---

## 4. 目标架构与契约

> 本节区分：**用户已确认**（§3）、**目标架构设计**（以下契约以 “建议/提议” 表述；v1.1.0 仅落地 Mock 接缝，差异见 §1.1.2；v1.1.1 已落地 Codex / Grok 真实执行，v1.1.2 新增 OpenCode 2.6 真实执行器与 `allowUnsandboxedOpencode`、agy 仍为 Mock，实际接缝以文首与代码为准）、**待安装后验证**（标记 TODO）。

### 4.1 总体架构

```mermaid
flowchart LR
  subgraph DSH["DSH Host（现有，不变）"]
    RT[SwarmRuntime]
    SP[ctx.subagents<br/>spawn provider]
    DSHMEM[worker/verifier/auditor 子会话]
  end
  subgraph WP["鲸群插件（新增部分用 ★）"]
    BOARD[board.js<br/>报告 / 验收 / 发帖 / 门禁]
    CFG[config.js / config-policy.js<br/>executor 契约]
    EXE[★ 执行器路由<br/>member.route.executor]
    PROV[★ 外部 one-shot provider<br/>registerProvider]
    RUN[★ 共享 CLI runner]
    AD1[★ Codex adapter]
    AD2[★ agy adapter]
    AD3[★ Grok adapter]
    PARSE[★ 输出提取 / JSON 校验]
  end
  CLI1[本机 codex CLI]
  CLI2[本机 agy CLI]
  CLI3[本机 grok CLI]

  RT --> EXE
  EXE -->|executor=dsh 或未设置| SP --> DSHMEM
  EXE -->|executor=codex/agy/grok| PROV --> RUN
  RUN --> AD1 --> CLI1
  RUN --> AD2 --> CLI2
  RUN --> AD3 --> CLI3
  CLI1 --> PARSE
  CLI2 --> PARSE
  CLI3 --> PARSE
  PARSE -->|合法 JSON| BOARD
  BOARD -->|现有 deliver / 唤醒| RT
  CFG --> BOARD
```

要点：

- **板面是唯一事实源**。CLI 只在工作区产生代码与最终 JSON；报告、验收、发帖、成员状态一律由插件通过现有 `board.js` 规则写入。
- **DSH 路径零改动语义**：`executor` 缺省时完全走既有 `spawn` 分支、既有事件与既有冷恢复。
- **CLI 分支自管运行句柄**：外部运行不是 DSH 子会话，不套用 `childId` / `sendMessage` / `selectModel` / `interrupt` / 子会话事件。

### 4.2 路由与配置数据模型（P1 契约，建议）

> v1.1.1 现状：§4.2 的路由字段、互斥、角色限制、规则透传、`blockedModels` 不拦 CLI、旧 DSH 字节兼容已在 Host / Client 实现并有测试，共享判定位于 `src/config-policy.js`；`grok` 已接入；CLI 路由另允许 `cliModel` / `cliReasoningEffort`；`cliPermission`、`cliTimeoutMs`、`allowUnsandboxedGrok` 已进入 Config 与设置页。

**路由对象**统一为：

```jsonc
// DSH 路由（旧形状，executor 缺省即 dsh）
{ "provider": "ecloud", "model": "…", "reasoningEffort": "high" }

// CLI 路由：只允许 executor；禁止混入 provider / model / reasoningEffort
{ "executor": "codex" }
{ "executor": "agy" }
{ "executor": "grok" }

// 显式 dsh 也接受，但规范化时视同缺省（不写入 executor，保持旧输出字节兼容）
{ "executor": "dsh", "provider": "ecloud", "model": "…" }
```

字段规则（建议由 `src/config-policy.js` 提供共享判定，Host 与 Client 共用）：

| 规则 | 说明 |
| --- | --- |
| `executor` 取值 | `dsh` \| `codex` \| `agy` \| `grok`；缺省、`null` 或空串视同 `dsh`；其他值（含大小写变体与未知串）拒绝 |
| CLI 路由 | `executor` 为 `codex`/`agy`/`grok` 时，`provider`/`model`/`reasoningEffort` 必须缺省或为空；任一非空 → 拒绝，报错点明“executor 与 provider/model/reasoningEffort 不能混用”。CLI 自有可选字段 `cliModel` / `cliReasoningEffort` 只允许出现在 CLI 路由上 |
| DSH 路由 | `executor` 缺省或 `dsh` 时沿用现有规则：`provider`/`model` 成对，`reasoningEffort` 依赖显式 provider+model，长度受 `LIMITS` 约束 |
| 规范化输出 | 已是 DSH 的路由不新增 `executor` 字段，旧配置与旧成员 route 的规范化结果保持字节兼容；CLI 路由才带 `executor` |
| 角色限制 | `narratorRoute` 只接受 DSH 路由，写入 CLI executor 即拒绝；`verifierRoute`、`auditorRoute` 接受 DSH 或 CLI；`coordinator`/`monitor` 没有可配置执行器，恒为 DSH |
| 黑名单 | `blockedModels` 只匹配 `provider/model`，对 CLI 路由不适用（CLI 没有 provider/model）；CLI 路由也不查询 `list_subagent_models` |
| 预检 | CLI 路由不做 `allowedRoutes` 授权检查与 `ctx.llm.resolveCallConfig`，改为**执行器可用性预检**（只解析可执行文件：PATH、`WHALE_CODEX_BIN` / `WHALE_GROK_BIN`，Windows 另检查 `%USERPROFILE%\.grok\bin\grok.exe`）；不依赖外部 provider 扩展点，不预检登录态或额度（登录只在真实调用时由 CLI 自己判断） |
| `isolated` | CLI 路由与 `isolated: true` 互斥：`swarm_assign` 预检直接拒绝，不创建成员 |
| 缺省继承 | 未写 route 的 worker/verifier 仍继承 DSH 默认/协调者路由，因此缺省永远是 `dsh`；CLI 只能显式配置（规则、角色默认路由、成员 route、`verifier_route`） |

**各入口的字段落点**（建议）：

| 入口 | 形状 | 说明 |
| --- | --- | --- |
| 规则 worker（`config.rules[].workers[]`） | 现有扁平 `provider/model/reasoningEffort` + 新增扁平 `executor?` | 与现有配置扁平风格一致；`normalizeWorker` 校验互斥；`resolveAutoAssignment` 把 `executor` 随候选名单带出（组装成成员 route） |
| 角色默认路由（`verifierRoute` / `auditorRoute`） | 路由对象，可带 `executor` | `normalizeRoleRoute` 校验；`plan()` 第五个参数 `roleRoutes` 透传到成员 `route` 与 `routeOrigin: 'explicit'` |
| `swarm_assign` worker | `workers[].route`（路由对象，可带 `executor`）；`isolated` 互斥 | 不新增顶层 provider/model；worker 规格中的 `route` 原样透传校验 |
| `swarm_assign` verifier | `verifier_route`（路由对象，可带 `executor`） | 与 worker 同一路由校验器 |
| 成员 route（board） | 路由对象，可带 `executor` | 新增可选 `executor`；旧板无该字段按 `dsh` 回放 |
| `swarm_manage model` / `/swarm model` | `route` 仅接受 DSH 路由 | CLI 成员不支持换模；也不支持借换模把 DSH 成员切成 CLI（MVP 明确拒绝） |

> v1.1.1 已确定的落点：规则 worker 用扁平 `executor` + `cliModel` + `cliReasoningEffort`；`swarm_assign` 的 worker / verifier 用 `route` / `verifier_route` 对象，CLI 路由可带 `executor`、`cliModel`、`cliReasoningEffort`。

**成员与 board 字段（建议）**：

- `member.route.executor`：`codex` / `agy` / `grok`（仅 CLI 成员存在；DSH 成员不写）；CLI 路由另可带 `cliModel` / `cliReasoningEffort`。
- `member.runId`（可选，仅诊断/展示）：外部 provider 返回的 run id，**不是**成员 id，不用于 `ctx.subagents.sendMessage` 等调用。
- `member.started`：沿用现有字段语义（首条交付已被接受）；但 CLI 成员没有 DSH 子会话，所有 `ctx.subagents.sendMessage/prompt/selectModel/interrupt` 调用必须按 `executor` 分支绕开。
- 板面投影 schema 必须显式声明新增可选字段（zod 会剥掉未声明键，见 `docs/ARCHITECTURE.zh.md` §3.4 的教训）；不提升 `stateVersion`（新增字段全是可选，旧记录照常回放）。

**职责分工（建议）**：

| 文件 | 职责 |
| --- | --- |
| `src/config-policy.js` | 共享的路由/执行器字段判定、互斥规则、权限枚举与默认值；Host/Client 同源 |
| `src/config.js` | 规则 worker 与角色默认路由的 `executor` 规范化；`resolveAutoAssignment` 透传 `executor` |
| `src/board.js` | `memberSchema` / `routeSchema` 增加可选 `executor`；`plan()` 透传；CLI 成员仍用现有 `report()` / `review()` / `message()` 写板 |
| `src/tools.js` | `swarm_assign` 参数 schema（route 可带 executor）、`verifier_route`；预检分支（CLI 跳过 DSH 路由校验、改查执行器可用性）；`swarm_manage model` 对 CLI 成员拒绝；`isolated` 互斥 |
| `src/runtime.js` | 预检分支、`drain()` 的 CLI 分支、运行句柄表、状态转换、取消/失败/重启处理、prompt 组装、结果译码后写板、现有私信/换模路径的拒绝 |
| `src/remote.js` | `options` 增加 `executors`（id、available、version?、reason?）；`saveConfig` 不因本机缺 CLI 而拒绝保存（但保存时校验字段形状）；其余端点参数白名单不变（不新增 `tell` CLI 能力） |
| `lib/client.js` | 设置页“执行方式 + CLI 权限”控件、模型字段隐藏/禁用、可用性提示、成员显示；中英文案 |
| `index.js` | Config schema 增加 `cliPermission`（及可选 `cliTimeoutMs`）；在 `apply()` 注册外部 CLI provider，在 dispose 时清理 |
| `src/cli-runner.js`（已实现） | 共享进程运行器：启动、stdin、环境限制、cwd、缓冲上限、UTF-8、超时、取消、杀进程树；可注入 spawn 供测试 |
| `src/cli-codex.js` / `src/cli-grok.js`（已实现）；`src/cli-agy.js`（未创建） | Codex / Grok 的参数构造、权限映射、输出提取与终态判定、可用性探测（Grok 见 §10）。agy 仍为进程内 Mock，无真实适配器 |
| `src/cli-provider.js`（未创建，实际未走该设计） | 原计划用 `ctx.subagents.registerProvider()` 注册外部 one-shot provider；v1.1.1 实际采用 `SwarmRuntime.cliRuns` 进程表直接管理一次性子进程 |

### 4.3 执行器与 external one-shot provider 抽象（建议）

> v1.1.1 状态：第 2–3 层已落地（`src/cli-runner.js`、`src/cli-codex.js`、`src/cli-grok.js`），但**未走第 4 层的外部 provider 注册**（未调用 `ctx.subagents.registerProvider()`、未创建 `src/cli-provider.js`），由 `SwarmRuntime.cliRuns` 进程表直接管理一次性子进程。`src/cli-mock.js` 的 `createCliMock()` 仅用于 agy 的默认 Mock 路径，测试也可通过 `options.cliMock` 注入替身；下面 1–4 层保留为原设计，实际接缝以文首与代码为准。

**模块分层**：

1. **执行器解析**：`resolveExecutor(route, ctx)` → `dsh` 或某个 CLI adapter；未知执行器在配置/派工阶段已拒绝。
2. **共享 runner**（`cli-runner.js`）：与具体 CLI 无关。负责：
   - 解析可执行文件：显式配置/环境变量覆盖（建议 `WHALE_CODEX_BIN` / `WHALE_AGY_BIN`，并兼容已有的 `AGY_BIN`）→ PATH 查找（Windows 按 `PATHEXT` 支持 `.exe`/`.cmd`/`.bat`；`.ps1` 是否需要 PowerShell 包装待定；`dsh-free-search` 的 `lib/agy.js` 只查 `.exe` 是其缺陷，不能照抄）→ 解析后的绝对路径缓存并带过期/手动失效。
   - 启动：`spawn` 不经过 shell 拼接字符串；`.cmd`/`.bat` 经 `cmd.exe /c` 或等价安全启动；`windowsHide: true`；`cwd` 为成员/会话工作区；stdin 写入完整 prompt（避免 Windows 命令行长度限制；若某 CLI 不支持 stdin 提示词则回退到 argv 并明确上限，待校准）。
   - 环境：默认最小 allowlist + 显式覆盖；不注入宿主 LLM 凭据；清洗已知 API key 环境变量（建议列表见 §4.5）。
   - 捕获：stdout/stderr 分别收集，设缓冲上限（建议 16MB，参照 `dsh-free-search` 的取值；超限截断并标记，不得无限增长）；用 `Buffer` 收集后 `TextDecoder('utf-8')` 解码，避免分块切断多字节字符与 Windows 代码页乱码；统一处理 CRLF。
   - 生命周期：运行方自管超时计时器（建议默认 15 分钟，可配置，数值 P1 冻结）和 `AbortSignal`；超时/取消 → 杀进程树（Windows `taskkill /PID <pid> /T /F`，POSIX 进程组/负 pid 或等价方式；先温和后强杀，宽限期建议 2–5 秒）；返回 `{ exitCode, signal, stdout, stderr, timedOut, aborted, durationMs, truncated }`。
3. **CLI adapter**（每个 CLI 一个）：
   - `buildInvocation({ prompt, cwd, permission, timeoutMs, schema })` → 可执行文件与参数、stdin。
   - `parse(rawResult)` → `{ finalText, terminalOk, diagnostics }`，**必须校验终态**，不能只看退出码。
   - `permissionArgs(mode)` → 各权限档参数；未校准项集中在一处并标注 TODO。
4. **外部 one-shot provider**（`cli-provider.js`）：
   - 在 `apply()` 中调用 `ctx.subagents.registerProvider()`（DSH 0.4.0-rc.2 的公开扩展点；`dsh-subagent/src/index.ts:573` 附近，具体签名以宿主类型为准）。建议注册**命名空间化的 provider id**：`whale-cli-codex`、`whale-cli-agy`，避免与官方 bundle 的 `codex` 或社区插件抢名字。注册失败/重名 → fail closed 并报告，不静默覆盖。
   - 每个 CLI 执行器对应一个 provider；`startActivation(request)` 返回外部契约的句柄（形如 `{ info, result, dispose() }`，以宿主类型为准）：`info.id` 是 provider run id；`result` 是最终答案或错误；`dispose()` 取消并杀进程树 — 参见讨论板 #10 对 `types.ts:281-319` 的摘录。
   - runtime 调用 provider 时传入最小必需字段（`provider`、`parent`、`prompt`、`delivery: 'caller'`、`signal`、`cwd` 等，**P2 对照宿主类型冻结**）；**不传** `childId`、`name`、`agentOptions`、`agentPreset`、`maxDepth`，也不假定 host 会为 CLI 运行创建子会话。具体 provider 方法名/字段以当前宿主源码为准。

**成员 id 与 run id（关键差异）**：

| 项 | DSH 成员 | CLI 成员 |
| --- | --- | --- |
| 身份 | `member.id` 同时是 DSH 子会话 id（`childId`） | `member.id` 只是鲸群成员 id；没有 DSH 子会话 |
| 运行标识 | 宿主子会话 id/事件 | provider 的 `info.id`（run id），仅作诊断/去重，**不是成员 id** |
| 启动 | `subagents.startActivation({ provider: 'spawn', childId: member.id, ... })` | 通过内部 CLI provider 启动；request 不含 `childId` |
| 后续消息 | `subagents.sendMessage` / `prompt` | 不支持私信/续聊；新消息 = 新的 one-shot 运行 |
| 换模型 | `selectModel` / 重新激活带 `agentOptions` | 不支持 |
| 取消 | `subagents.interrupt(member.id, ...)` | `activation.dispose()`（或等效取消句柄）+ 杀进程树 |
| 完成事件 | `subagent/start`、`subagent/end`、`agent/status` 等 | 以 `activation.result` 的 settle 为准（以及内部 abort/timeout）；不接子会话事件 |
| 重启恢复 | 宿主冷恢复/游标重投 | 不可恢复：在途成员置 `paused` 并说明；不自动重跑 |

**宿主兼容**：

- `ctx.subagents.registerProvider` 在 DSH 0.4.x（调查为 0.4.0-rc.2）可用。`0.3.x` 若缺少该扩展点：插件启动不得失败，`options.executors` 中 `codex`/`agy` 标为 `available: false`（reason 指向“当前宿主不支持外部子代理 provider，请升级 DSH 或使用 dsh 执行方式”），DSH 路由完全照旧。切到 CLI 的 `swarm_assign` 在预检阶段拒绝并给出同样原因。
- 不依赖 `ctx.llm.registerAdapter()`。
- 该扩展点是否在所有 0.4.x 小版本都可用、外部 provider 的完整能力位（capabilities）与错误码：**待 P2 对照宿主源码/类型核对**。

### 4.4 权限模型（建议映射，未验证处标 TODO）

> v1.1.1 状态：`cliPermission` 三档、`cliTimeoutMs` 与 `allowUnsandboxedGrok` 已进入 Config 与设置页，全权限须二次确认。Codex 映射为 `-s read-only|workspace-write|danger-full-access`（Windows 非全权限另加 `-c windows.sandbox=unelevated`）；Grok 映射为 `--sandbox read-only|workspace|off`（只读档不传 `--permission-mode`，其余带 `--permission-mode auto`）。Windows Grok 2.0.31 无强制文件隔离：只读档由插件拦截，`workspace-write` 需显式确认 `allowUnsandboxedGrok`；`danger-full-access` 未实跑。agy 仍为 Mock，未接真实权限参数。

插件级权限设置（建议字段 `cliPermission`，三档枚举，缺省 `workspace-write`；`danger-full-access` 只有用户显式保存该值才生效）：

| 权限档 | 默认 | 含义 | 与 CLI 参数的关系 | 状态 |
| --- | --- | --- | --- | --- |
| `read-only` | 否 | CLI 只能只读查看工作区，不能修改文件 | Codex：`-s read-only`；Grok：`--sandbox read-only`（无 `--permission-mode`） | Codex 已实现，Windows 真机记录只读档工作区内写入被拒；Grok 已实现，Windows 上插件直接拦截只读档运行（CLI 无强制沙箱，只读档写请求因无法审批取消，不能证明隔离）；agy 仍为 Mock |
| `workspace-write` | **是** | CLI 可在当前工作区（成员 `cwd`）内改文件、跑命令；工作区之外不可写 | Codex：`-s workspace-write`；Grok：`--sandbox workspace --permission-mode auto` | Codex 已实现，Windows 真机记录工作区写入生效（需 `-c windows.sandbox=unelevated`）、父目录写入被拒；Grok 已实现但 Windows 无强制隔离，需显式确认 `allowUnsandboxedGrok`，确认后仍可能写到工作区外；agy 仍为 Mock |
| `danger-full-access` | 否（必须显式开启） | 跳过 CLI 自身的沙箱/审批限制，可影响工作区之外 | Codex：`-s danger-full-access`（Windows 不加 `windows.sandbox`）；Grok：`--sandbox off --permission-mode auto` | v1.1.1 已实现参数映射与设置页二次确认；仅用户显式确认后生效，**真机未实跑**；agy 仍为 Mock |

约束：

- **CLI 的权限/沙箱与 DSH 审批独立**。DSH 的沙箱、审批与工具守卫不会自动约束 CLI 子进程内部的行为；插件能做的边界是：选对 CLI 权限参数、限定 `cwd`、清洗环境、超时/取消杀进程树、不自动提权。用户需理解“workspace-write”是 CLI 自己的沙箱语义。
- **不可交互**：CLI 必须非交互完成。需要审批的 CLI 操作若在 one-shot 中挂起等待输入，会被插件超时终止并暂停成员；绝不向 CLI 喂自动批准。
- **不自动重试提权**：权限不足 → CLI 失败 → 成员暂停 + notice，由用户决定是否在设置里显式开启更高权限后再恢复/重新派工。
- 权限是**插件级**还是**成员级覆盖**：MVP 建议插件级全局一档（实现简单、用户心智清晰）；成员级覆盖列为待决定问题。无论哪种，`danger-full-access` 都需要显式用户动作。

**Codex 调用模板（v1.1.1 实际使用，`src/cli-codex.js`）**：

```text
codex exec --json --ephemeral --skip-git-repo-check -C <cwd> -s <read-only|workspace-write|danger-full-access>
  -c approval_policy=never
  [--model <cliModel>] [--effort <cliReasoningEffort>]
  [-c windows.sandbox=unelevated（仅 Windows 且非全权限档）]
  --output-last-message <临时文件> -
```

- prompt 经 stdin 传入（`-`）；只读取 `--output-last-message` 指向的隔离临时目录最终回答文件（上限 256 KiB），**不从 `--json` JSONL 事件流提取报告**；临时目录用完清理，路径与内容不写讨论板。未传 `--output-schema`。
- `--ephemeral` 每次新开一次会话；`approval_policy=never` 仅用于非交互，不绕过权限档；不传 `--trust` 或 `--dangerously-bypass-approvals-and-sandbox`。
- 本机历史（2026-12-31）`codex-cli 0.180.0` help 已见三档 `-s`、`-C`、`--skip-git-repo-check`、`--json`、`-o/--output-last-message`；PR 测试方案记录 2027-01-01 Windows 用 `0.180.0-alpha.5.1` 完成真实调用、独立验收与取消 / 超时，作者另自述 macOS 真实 Codex 验证；后续版本变化以安装后 help 为准。

**agy 调用模板（待安装后校准，TODO）**：

- 参考只读线索（讨论板 #6 对 `dsh-free-search@1.7.5` 的 `lib/agy.js` 摘录）：`agy -p <prompt> --output-format json [--model …] [--print-timeout 25s]`；`AGY_BIN` 优先；解析整段 JSON，`status` 为 `SUCCESS` 才算成功，结果取 `structuredOutput` / `structured_output` 或 `response` / `text`。
- 本方案建议：prompt 走 stdin 或 `-p`（以 `agy --help` 为准）；`--output-format json`；**不**默认加 `--model`（用用户本机默认模型）与 `--dangerously-skip-permissions`；`--print-timeout` 若存在，应大于插件自身超时，且**绝不能**用 CLI 的 timeout/退出码代替终态校验。
- agy 的权限三档如何映射、Windows 是否为 `.exe`/`.cmd` 包装、stdin 是否支持、`--json-schema` 是否存在：全部**待安装后按实际 help 校准**。

**Grok 调用模板**：见 §10.4。本机 `grok 2.0.31 --help` 已确认 `--prompt-file`。当前 adapter 走临时 prompt 文件，不走 stdin。

### 4.5 认证、环境与凭据

- 登录由用户在本机自行完成（例如 Codex 的 `codex login`；agy 的登录方式以其安装后 help/官方文档为准，需用户亲自操作浏览器/设备码）。插件**不自动登录、不打开登录流程、不弹交互、不读取或复制任何认证文件**。
- 插件不保存凭据：不把 CLI 的 token/auth 文件路径写入配置或讨论板；CLI 自己从自己的用户目录读取登录态。
- 环境清洗（v1.1.1 已实现，`sanitizeCliEnv`）：父进程环境只透传允许列表——`PATH`、`PATHEXT`（Windows）、`HOME`/`USERPROFILE`/`HOMEDRIVE`/`HOMEPATH`、`APPDATA`/`LOCALAPPDATA`、`SystemRoot`/`WINDIR`、`TEMP`/`TMP`/`TMPDIR`、`COMSPEC`、`LANG`/`LC_ALL`/`LC_CTYPE`，以及显式覆盖项（Codex 额外透传 `CODEX_HOME`）。**不**注入 DSH 的 provider 密钥（`OPENAI_API_KEY`、`GEMINI_API_KEY`、`GOOGLE_API_KEY`、`ANTHROPIC_API_KEY`、`DEEPSEEK_API_KEY`、`XAI_API_KEY` 等不在允许列表）。因此仅靠环境变量 `XAI_API_KEY` 登录 Grok 的用户需自行在本机 CLI 配置中登录；这是 v1.1.1 的已知边界（§8.5 #13）。
- 不打印、不入库 `env` 全量；错误诊断只输出退出码与截断后的 stderr/stdout 片段，并做长度上限（建议 ≤ 2–4KB）与敏感模式过滤。
- CLI 自身的联网、下载、插件/MCP 配置不在插件控制面内；worker 提示词要求它不要打印密钥，但这只是约束而非强隔离。

---

## 5. 生命周期与协议

### 5.1 端到端时序

```mermaid
sequenceDiagram
  participant C as Coordinator
  participant RT as SwarmRuntime
  participant B as board.js / Session
  participant P as CLI provider + runner
  participant X as codex / agy 子进程
  participant U as 用户 / UI

  C->>RT: swarm_assign(workers[].route={executor:'codex'})
  RT->>RT: 校验路由（CLI 互斥）+ 执行器可用性预检
  RT->>B: plan() 创建成员（waiting）
  Note over RT: deliver() → drain()
  RT->>RT: 组装 prompt（目标/brief/owns/acceptance/板面/输出契约）
  RT->>P: startActivation({provider:'whale-cli-codex', parent, prompt, signal, cwd})
  P->>X: spawn（非交互、权限参数、env 清洗）
  X-->>P: 工作区副作用 + 最终回答 / 事件流
  P-->>RT: result=最终文本 / error；dispose()=杀进程树
  RT->>RT: 提取 JSON + schema/身份校验
  alt 校验通过
    RT->>B: report() / review() / post()（以成员身份，现有门禁）
    RT->>RT: 更新成员状态（waiting / 唤醒验收者与协调者）
    U->>U: 投影看到新帖与证据卡
  else 失败/坏输出/超时
    RT->>B: 成员 paused + fault + notice（不写假报告）
  end
```

### 5.2 派工与预检

- `swarm_assign` 对每个 worker/verifier 的 route 走统一校验（§4.2）。CLI 路由：跳过 `allowedRoutes` / `resolveCallConfig`，执行**执行器可用性预检**（二进制可解析 + 宿主支持注册外部 provider；不测登录态）。不可用 → 整批拒绝，不创建半支队伍，错误说明原因与可选动作（安装 CLI / 改用 `dsh` / 升级宿主）。
- `isolated: true` + CLI → 在创建任何成员前拒绝。
- 角色默认路由（`verifierRoute` / `auditorRoute`）里的 CLI executor：在开班前做同样的可用性预检；`narratorRoute` 的 CLI 在保存配置时即拒绝。
- 自动路径（`/swarm` 规则候选、Web 启动、常驻开关）沿用“命中规则只提案”的 1.0.x 契约：候选名单带 `executor`，真正的 CLI 预检在协调者 `swarm_assign` 时执行；若开班前对配置中的显式路由做预检且发现 CLI 不可用，按现有路由预检失败模式处理（手动入口报错、自动入口写日志/板面说明），绝不静默换成 DSH。

### 5.3 运行与 prompt 组装

一个 CLI 成员一次交付的 prompt 至少包含（建议模板，P2 冻结）：

1. **角色与身份**：你是 `@name`（worker / verifier / auditor），为鲸群的一轮工作交付；不能调用 `swarm_*` 工具（它们不存在），一切板面动作由交回的结构化 JSON 完成。
2. **目标**：整个 board 的 `objective`。
3. **任务简报**：该成员当前的 `brief`（含 owns、禁区、验收标准），以及它在板上的简报帖号 `briefNo`。
4. **板面上下文**：与本成员相关的近期公开帖——自己的上一份报告、指向自己的 review（`verdict: changes` 时必须带给 worker）、协调者的修订/补充、验收者的核验要求；以及有界化的板面摘要（例如最近 N 帖，超出截断并标注；完整历史可让 CLI 自行运行 `swarm_board`？不存在——**不要**让 CLI 读 DSH 板，摘要由插件负责）。
5. **工作区与约束**：`cwd` 的绝对路径；权限档位（只读/可写/全权限）；Git 提交协议（若可写：只 stage 自己 owns 的精确路径，绝不 `git add -A` / `git add .`，不 amend/reset/rebase，提交后用 `git show --stat <sha>` 核对；提交哈希写入报告）；不改 owns 之外的文件；不打印凭据；不执行登录。
6. **输出契约**：明确要求最终回答只包含一个符合 schema 的 JSON 对象（可放在 ```json 围栏中，允许少量说明文字），给出字段说明与一个最小示例；强调“没有完成任务就不要伪造报告；失败就如实说明并给出非零想法”——但如果 CLI 失败退出，插件同样不会写报告。
7. **角色专属**：
   - worker：必须提交 `type: "report"`，`brief` 等于简报帖号；`evidence` 必填，`changes`/`checks`/`notRun` 尽量如实填写（未运行的检查写 `notRun`，不得写成 pass）。
   - auditor：同 worker 的报告格式；没有验收者。
   - verifier：必须提交 `type: "review"`，针对指定 worker 的指定 `report` 帖号；`verification` 至少一条 `confirmed` 才能 `pass`；不得编辑产品文件（沿用 verifier 只报告不修复）；可重新运行它依赖的检查。
   - `post`：原设计保留为后续能力；v1.1.1 的 `parseCliResult` **只接受 `report` / `review`**，输出 `post` 仍被拒绝，不会写板。

- 大小边界：prompt 组装设上限（简报本身最长 10,000 字符；板面摘要与控制段各自设上限，超限截断并在 prompt 中说明），防止把整个讨论板塞进一次调用。
- **每次唤醒都是新运行**：CLI 没有 DSH 会话记忆。成员被再次唤醒（例如 review `changes` 退回、协调者公开发帖点名、修订简报）时，runtime 以最新板面快照重新组装 prompt，启动新的 one-shot；不复用上一次 CLI 进程或会话。同一成员同一时刻只允许一个在途运行：运行期间到达的待收帖子留在 outbox，本次 settle 后再排下一次 drain（与 DSH 成员“working 时不重入”的语义一致）。
- 成员状态建议：等待投递 `waiting` → 运行中 `working` → 成功写板后回到 `waiting`（等待新帖子/验收）；失败/取消/坏输出 → `paused`（取消/移除等沿用既有 `killed`/移除语义）。在 board 上对 CLI 成员显示执行器（如 `CLI: codex`）。

### 5.4 取消、超时、失败与权限拒绝

| 情形 | 检测 | 行为 |
| --- | --- | --- |
| `/swarm stop`、`removeMember`、`revise`、板轮换、运行时 dispose | 现有取消入口 | 中止 signal + `activation.dispose()` + 杀进程树；不把任何迟到输出写入板；成员状态按既有语义（停止/移除/killed/暂停） |
| 超时 | runner 自己的计时器（建议默认 15 分钟，可配置）到点 | 杀进程树；成员 `paused`；notice 写明超时与耗时；不写报告。**不依赖** CLI 自己的超时退出码 |
| 非零退出 / 被信号终止 | `exitCode !== 0` 或 `signal` 非空 | 不写报告；`paused` + fault（退出码 + 截断的 stderr/stdout 尾部，已脱敏）；若退出码为 0 但终态缺失/不完整也按失败处理 |
| CLI 部分输出但 exit 0（agy `--print-timeout` 已知风险，见 #6） | 终态校验：缺最终消息、`status !== SUCCESS`、缺少完成标记 | 按失败处理，绝不把半截输出当报告；`paused` + notice |
| CLI 未安装/无法启动（ENOENT/EACCES/包装器错误） | 预检或启动时报错 | 预检阶段：派工/开班前拒绝；运行期：`paused` + notice |
| 未登录/认证失效 | CLI 自身的退出码/stderr（可能提示登录） | `paused` + notice；**不**自动登录、不等待浏览器/设备码，由超时兜底；用户登录后重新投递或重新派工 |
| 权限不足/沙箱拒绝 | CLI 返回非零/错误信息；或成员报告如实写失败 | `paused` + notice；**不自动提权重试**；不换模型/执行器 |
| 输出非法 JSON | 解析失败 | `paused` + notice（含截断后的错误位置/片段）；不写报告 |
| 输出 schema 不符 / 未知字段 / 必填缺失 / 类型错误 | 严格校验 | `paused` + notice（指出字段）；不写报告/验收 |
| 输出与板面事实冲突（brief/worker/report 号不对、越权 verdict、非指定 verifier） | 写板前一致性校验（复用 board.js 的既有门禁） | 拒绝写入；`paused` + notice；不伪造、不自动修正 |
| 大输出 / 超长 stderr | 缓冲上限 | 截断并标记 `truncated`；notice 只带摘要（≤ 建议 2–4KB）；不 OOM |
| 运行中宿主重启/冷加载 | 启动时重建状态发现 CLI 成员在途 | 置 `paused` + fault（“CLI 运行在宿主重启后已丢失，无法恢复；请重新派工或改用 DSH”）；不自动重启 CLI。`recoverMember` 对 CLI 成员直接拒绝并给同样指引（建议；待 P1 冻结） |

### 5.5 结果 JSON 契约（建议，P1 冻结）

**Worker report**（`worker` / `auditor` 的最终回答）：

```json
{
  "type": "report",
  "brief": 17,
  "evidence": "实现了 X；核心检查通过；残留风险 Y。",
  "changes": "commit <sha>；仅修改 docs/… 与 README.md（或：未改文件，只读调查）",
  "checks": [
    { "command": "npm run check", "result": "pass", "output": "exit 0", "evidenceRef": "pr 描述 / 日志" },
    { "command": "真机 E2E", "result": "not_run" }
  ],
  "notRun": "未运行真实 E2E：本机未登录 CLI"
}
```

- `type` 必填，`report`；`brief` 必填，必须等于 prompt 给出的简报帖号（与 `swarm_report` 的 `brief=<已收到简报帖号>` 同义）；`evidence` 必填非空；`changes`、`checks`、`notRun` 可选，但字段形状与 `swarm_report` 现有结构化证据一致（`checks[].result ∈ pass|fail|not_run`，每条含 `command`、`result`，可选 `output`、`evidenceRef`）。长度/数量上限沿用现有 `src/tools.js`/`src/board.js` 的 `swarm_report` 校验（P1 对照冻结，不另造一套）。
- 不接受 worker 输出 `verdict`、`review`、`pass`；verdict 只能由指定 verifier 的 `review` 产生。

**Verifier review**（`verifier` 的最终回答）：

```json
{
  "type": "review",
  "worker": "docs",
  "report": 23,
  "verdict": "pass",
  "evidence": "核对了改动范围与 npm run check 输出；…",
  "verification": [
    { "claim": "仅修改 owns 文件", "method": "inspect", "observed": "git show --stat 只列出 3 个文件", "outcome": "confirmed" },
    { "claim": "真实 E2E 通过", "method": "rerun", "command": "…", "observed": "未执行", "outcome": "unverified" }
  ],
  "residualRisk": "未覆盖真实 CLI 登录场景"
}
```

- 字段与 `swarm_review` 保持一致：`worker`、`report`（被验收报告的帖号）、`verdict ∈ pass|changes`、`evidence`、`verification`（至少一条且 `pass` 至少一条 `confirmed`）、`residualRisk` 必填；核验方式 `method ∈ rerun|inspect`，结论 `outcome ∈ confirmed|refuted|unverified`。由运行时把成员身份与当前 board 校验后调用现有 `review()`，旧报告/越权 verifier 一律拒绝。

**Post**（可选，允许公开交流的角色）：

```json
{ "type": "post", "text": "简要进展或给 @coordinator 的说明", "to": ["coordinator"] }
```

- 作者身份由运行时固定为当前成员，不接受 CLI 指定 `from`；`to` 必须是当前 board 的合法成员名（与 `swarm_post` 的提及解析一致）；不允许冒充 `system`/`user`/协调者，不允许借此发私信。

**解析与校验策略（建议，P1 冻结）**：

1. 只取 CLI 的**最终回答文本**（Codex：`--output-last-message` 文件/最终消息事件；agy：JSON 信封的最终 `response`/`structured_output`）。stdout 的 JSONL 事件流不是报告，不从中拼报告。
2. 最终回答允许前后说明文字与 Markdown 围栏。解析顺序：优先最后一个 ` ```json `（或无语言标记）围栏中完整的 JSON 对象；没有围栏时从末尾向前扫描平衡的 `{…}` 候选（正确处理字符串、转义与嵌套）。若出现**多个**都能通过 schema 且内容不同的候选 → 视为歧义，拒绝并暂停（不猜）。BOM、CRLF、首尾空白先规范化。
3. 严格 schema：未知顶层字段/枚举外取值/缺失必填 → 拒绝（避免静默丢字段或误读）；校验失败的错误只写入截断后的 notice。
4. **板面一致性校验**不可省略：`brief` 必须等于当前简报号；`worker`/`report` 必须是当前 pending 的匹配项；任何一条不满足都不写板。写板本身再走 `board.js` 既有门禁，形成双保险。
5. 失败的 CLI 运行/解析永远不产生 report/review/post；notice 是 `@system` 的系统说明，不是伪造的成员发言。

### 5.6 写板与唤醒后续成员

- 成功的 worker report：以成员身份追加 `report` 帖（`briefNo`、`evidence`、`changes`、`checks`、`notRun`），成员 `verdict = pending`；随后沿用现有 deliver/monitor 逻辑：首次报告触发未启动的 verifier，协调者在安静窗口收到投递；CLI verifier 收到的是报告摘要与核验要求，作为它下一次 one-shot 的输入。
- 成功的 verifier review：以 verifier 身份追加 `review` 帖；`pass` 通知协调者（收件人按现有规则是协调者），`changes` 唤醒 worker（下一次 one-shot 带 review 发现）；旧报告/旧验收的失效规则不变（revise/重新派工使旧验收失效）。
- auditor：报告落板即可收尾（无 verifier），`finish` 规则不变。
- 由 `change()`/投影驱动的 UI、事实链（`src/facts.js`）、PR 验收导出与 `/swarm board` 命令不需要为 CLI 做特例——它们读到的仍是同一套 board 事件与结构；仅需在成员展示上补执行方式标签与恢复入口的明确拒绝。

### 5.7 重启后处理

- CLI 运行完全在内存与子进程里：宿主重启/插件实例销毁后，run 句柄与子进程（若未被 OS 清理）都不可作为宿主子会话恢复。
- 重建投影时，凡 `executor` 为 `codex`/`agy` 且状态为 `working` 的成员，标记 `paused` 并写入 fault/notice（原因：“CLI 执行在宿主重启后不可恢复；请重新派工或改用 dsh 执行”）。`waiting` 但存在未消费 outbox 的 CLI 成员同理不自动启动——MVP 不自动重放已开始过的工作；由协调者/用户显式重新派工（或 P1 决定显式恢复=新运行，但绝不隐式续跑）。
- 现有 DSH 成员的冷恢复、游标重投与验收恢复逻辑保持原样，不受影响。

### 5.8 与现有 DSH 路由的兼容 / 回归边界

- **旧配置**：无 `executor`、无 `cliPermission` 的配置规范化输出不因本功能改变（DSH 路由不写 `executor`；`cliPermission` 缺省按默认值处理，是否写入规范化对象由 P1 决定并加回归测试锁住）。
- **旧 board**：无 `executor` 的成员按 `dsh` 回放；不提升 `stateVersion`。投影 schema 只新增可选字段（`executor`、`runId` 等）。
- **旧行为**：`swarm_assign` 不带 executor、`verifier_route` 不带 executor、`/swarm model`、`/swarm tell`、`isolated: true`（DSH 成员）等路径全部保持 1.0.3 行为；`test/` 现有用例必须全部通过，不允许削弱断言。
- **CLI 配置对 DSH 成员无影响**：`cliPermission` 仅作用于 CLI 子进程；DSH 成员的审批/沙箱仍由 DSH 控制。

### 5.9 MVP 不支持的路径与建议错误文案

> 文案为建议（现有 Host 错误多为英文、UI 有中英文），最终措辞在 P1/P4 冻结；要求是“明确拒绝 + 说明原因与替代动作”，不能静默忽略或回退。

| 路径 | 行为 | 建议文案 |
| --- | --- | --- |
| CLI 路由混入 provider/model/effort | 保存配置/派工拒绝 | `executor=codex cannot be combined with provider/model/reasoningEffort. Use either a CLI executor or a DSH route.` |
| 给 CLI 成员发私信（`/swarm tell`、Web 私信） | 拒绝，不启动运行、不写板 | `CLI members do not support private messages. Post on the board or reassign with a new brief.` |
| `swarm_manage model` / `/swarm model` 指向 CLI 成员，或把目标 route 设为 CLI | 拒绝 | `CLI members cannot switch models. Their model is chosen by the local CLI configuration.` |
| `isolated: true` + CLI 路由 | `swarm_assign` 预检拒绝 | `CLI members do not support isolated worktrees. Use a shared workspace with owns, or use the dsh executor.` |
| 协调者 / narrator / monitor 配 CLI | 配置保存或开班拒绝 | `Only worker, verifier and auditor can use a CLI executor.` |
| CLI 不可用（未安装/宿主不支持外部 provider） | 预检拒绝（不建成员） | `CLI executor "codex" is not available: <reason>. Install it on this machine or choose the dsh executor.` |
| 启动时 CLI 消失/不可执行 | 成员暂停 + notice | `CLI executor failed to start: <reason>. The member is paused; nothing was reported.` |
| 运行超时 | 杀进程树，暂停 + notice | `CLI run timed out after <ms>ms and was terminated. No report was created.` |
| 输出不是合法契约 JSON | 暂停 + notice | `CLI produced no valid result JSON (<reason>). The member is paused; no report was created.` |
| 未登录/认证失败 | 暂停 + notice | `CLI exited with code <n> (authentication may be required). Sign in to the CLI on this machine, then retry.` |
| 重启后在途 CLI 成员 | 暂停 + notice | `This CLI run was lost when Whale Pod restarted and cannot be resumed. Reassign the work or use the dsh executor.` |

---

## 6. 改动面、文件所有权与实施阶段

> 参考讨论板 #9 §6 的分组，但按用户拍板的 **C2（本机 CLI，自研驱动）** 调整：Codex 与 agy 都由鲸群自研适配器驱动，不依赖 `@deepseek-ai/dsh-subagent-codex` 与社区 provider。每组以互斥文件所有权划分，便于并行 PR；实际 PR 可按贡献者能力合并阶段，但契约（P1）先冻结。

| 阶段 | 建议所有者范围（文件所有权） | 交付物 | 依赖 | v1.1.1 状态 |
| --- | --- | --- | --- | --- |
| **P1 契约冻结** | `src/config-policy.js`、`src/config.js`、`src/board.js` 及 `test/config*.test.*`、`test/board*.test.*`、`test/team-role-route*` | `executor` 字段/互斥/规范化；板成员 schema 可选 `executor`；`cliPermission` 枚举与默认；规则候选透传；旧配置/旧板字节兼容；错误文案表与纯函数判定 | 无 | **已实现（v1.1.1）**：`executor` 字段/互斥/规范化（`dsh` / `codex` / `agy` / `grok` + `cliModel` / `cliReasoningEffort`）、板 schema、规则候选与 `plan()` / `retire()` 透传、Remote `saveConfig` / `options`、共享 `src/config-policy.js`；旧配置/旧板兼容有测试；`cliPermission` / `cliTimeoutMs` / `allowUnsandboxedGrok` 已落地。1.1.2 增 `opencode`、`allowUnsandboxedOpencode`、`provider/model[#variant]` 与设置页二次确认。 |
| **P2 CLI runner 与适配器** | `src/cli-runner.js`、`src/cli-codex.js`、`src/cli-grok.js`、`src/cli-catalog.js`、`src/cli-models.js`、`src/cli-mock.js`；`test/cli-codex.test.mjs`、`test/cli-grok.test.mjs`、`test/cli-models.test.mjs` 等 | 可注入 spawn 的运行器：可执行文件解析、env 清洗、stdin/cwd、UTF-8、缓冲上限、超时/取消杀树；Codex/Grok 参数构造与输出提取、终态校验、权限映射与模型参数 | P1 的接口形状；可与 P4 并行 | **已实现（v1.1.1）**：`src/cli-runner.js`、`src/cli-codex.js`、`src/cli-grok.js`、`src/cli-catalog.js`、`src/cli-models.js` 已实现真实 spawn、env 限制、stdin / 临时文件、超时 / 取消杀进程树、权限映射与模型参数；`src/cli-mock.js` 仅用于 agy 的默认 Mock 与测试替身。`src/cli-agy.js` / `src/cli-provider.js` 未创建（agy 仍 Mock；未注册外部 provider，改用 runtime `cliRuns`）。1.1.2 增 `src/cli-opencode.js` 与 `test/cli-opencode.test.mjs`（OpenCode 2.6 真实执行器、NDJSON 解析、权限规则注入、认证 env）。 |
| **P3 Runtime / Tools / Remote / 注册** | `src/runtime.js`、`src/tools.js`、`src/remote.js`、`index.js`（Config schema）+ 新增 `test/runtime-cli.test.*`、`test/tools-cli.test.*`、`test/remote-cli.test.*`、`test/index-cli*.test.*` | drain 的 CLI 分支与运行句柄表；prompt 组装；结果译码写板；取消/超时/失败/重启处理；不支持路径拒绝；`options.executors`；`cliPermission` 保存；headless 等待 | P1 冻结 + P2 接口；由 P3 集成 | **已实现（v1.1.1）**：runtime / tools / remote / index 的 CLI 路由、真实子进程（`cliRuns` 进程表）、结构化结果写板、失败暂停、取消 / 超时 / 重启、拒绝路径、`options.executors`（真实 codex / grok 与 mock agy）、`cliPermission` / `cliTimeoutMs` / `allowUnsandboxedGrok`、headless 等待（`88e9826`）已实现并有测试；未注册外部 provider、`post` 输出未支持、agy 仍 Mock。1.1.2 增 `opencode` 执行器路由、runtime 与 executor 双重权限拒绝、`allowUnsandboxedOpencode` 配置、`options.executors` 的 OpenCode 探测。 |
| **P4 UI / 文档** | `lib/client.js`、`lib/typert.host.js`（仅在 options 形状需要时）、`README.md`、`docs/ARCHITECTURE.zh.md`、`CHANGELOG.md`、`TESTING.md`、`docs/CLI-MODE-*.zh.md`、`test/client*.test.mjs`、`test/whale-ui*.test.mjs` | 设置页“执行方式 + CLI 权限”控件、CLI 时隐藏/禁用 provider/model/effort、可用性提示与危险权限二次确认；成员页 CLI 标签；中英文案；文档更新 | P1 契约；options 形状与 P3 对齐 | **已实现（v1.1.1）**：`lib/client.js` 设置页执行方式（真实 Codex / Grok 与 Mock agy 标签）、CLI 权限 / 超时 / Windows Grok 风险确认、按成员 CLI 模型与推理强度、CLI 隐藏 DSH 字段、规则 / 成员路由编辑与展示、中英文案与校验（测试覆盖）；PR 自述 macOS Chrome 实跑 672 通过 / 0 失败 / 1 跳过，Windows 完整实跑待独立验收；本规划、测试方案、README、TESTING、CHANGELOG 与版本 1.1.1 随版本收尾更新；`docs/ARCHITECTURE.zh.md` 不在本轮改动范围（1.1.2 收尾已补 OpenCode / CLI 说明）。1.1.2 增 OpenCode 设置页可输入模型框 + datalist（无 effort 下拉）、`allowUnsandboxedOpencode` 二次确认与「宿主机全权限、非 OS 沙箱」文案。 |
| **P5 真机验收与发布** | 发布者/协调者：`package.json`（1.1.2）、`package-lock.json`、`CHANGELOG.md`、`TESTING.md` 验收记录、`docs/ACCEPTANCE` / PR 验收单；`package.json files[]` 决定是否随包发布 CLI 文档 | 在真实 DSH 0.4.x + 已登录的 `codex` / `grok` / `opencode` 上跑测试方案 §4 的 E2E 与失败路径；0.3.x 降级验证；发布门槛与回滚说明 | P1–P4 合并后；需要真实 CLI 与登录 | **已实现并随 1.1.2 收尾（发布由协调者执行）**：`package.json` / `package-lock.json` 已升到 1.1.2；1.1.2 收入 OpenCode 2.6 真实执行器（`src/cli-opencode.js`）、`allowUnsandboxedOpencode` 保守权限开关、模型 `#variant`、认证 env 与 PR #5 护栏；两份 CLI 文档在 `package.json files[]` 内，本工作树 `npm pack --dry-run --json` 已核对 version 1.1.2、包含 `src/cli-opencode.js` 与 README / CHANGELOG / TESTING / 两份 CLI 文档，不含 `docs/google/` 与 `test/`；本工作树实跑 `npm run check`、`SWARM_PREVIEW_BROWSER_TEST=1 npm test`（854/854/0/0）、`GUARD_BASE=v1.1.1 npm run release:check`（GUARD PASS、真实 Edge 44/44、lockfile 1.1.2、Host rc 通道 SKIP，exit 0）与 `npm pack --dry-run --json`（version 1.1.2、76 files；计数见测试方案 §1.0）。**仍未完成**：OpenCode 真实模型 smoke（需用户授权登录或凭据）、各 CLI 真机的独立复核、`npm publish` / tag / GitHub release 与隔离 profile 安装（由协调者 / 发布者执行）。 |

**跨组验证命令（在源码检出根目录执行；改动涉及 UI/Remote 时必跑）**：

```sh
npm test
npm run check
node tools/guard-shortcuts.mjs --require-diff
node tools/check-metadata.mjs
node tools/browser-check.mjs        # 或 SWARM_PREVIEW_BROWSER_TEST=1 跑相关 UI 用例，按 TESTING.md
npm run release:check               # 发布前由发布者执行
```

- 修改 `lib/typert.host.js`/Remote 描述符或 `src/typert.js` 时必须按 [架构文档 §9](./ARCHITECTURE.zh.md) 的同步流程运行 `node tools/sync-wire.mjs --write` 并跑 contract/client/remote 测试。
- 修改 `lib/client.js` 后必须跑离线预览与真实 Edge 检查（见 `TESTING.md`）。
- 1.1.1 版本收尾（文档 + 版本号，不含源码 / 测试改动）：隔离工作树实跑 `npm test`（673 tests / 643 pass / 0 fail / 30 skipped）、`npm run check`、`node tools/guard-shortcuts.mjs --base v1.0.3`、`npm pack --dry-run --json` 与 `git diff --check`，记录见测试方案 §1.0。
- 1.1.2 版本收尾（文档 + CHANGELOG + 版本号，不含源码 / 测试改动）：隔离工作树 `opencode-docs`（基于 `3f51c31`，环境 Windows / Node v24.22.3 / npm 11.17.0）实跑 `npm run check` exit 0、`SWARM_PREVIEW_BROWSER_TEST=1 npm test` 为 854 tests / 854 pass / 0 fail / 0 skipped（真实 Edge 用例实际执行）、`GUARD_BASE=v1.1.1 npm run release:check` exit 0（GUARD PASS vs v1.1.1、真实 Edge 44/44、lockfile 1.1.2、Host rc 通道 SKIP 且宿主矩阵标记 INCOMPLETE）、`npm pack --dry-run --json`（version 1.1.2、76 files、含 `src/cli-opencode.js`、不含 `test/`）与 `git diff --check`，记录见测试方案 §1.0。

**验证层级说明**：`npm run check` 只做语法与元数据/同步校验，不能证明运行时行为；`npm test` 默认套件不含真实 CLI 与真实 Edge：Codex / Grok 的自动化用临时程序 / 替身 / fake spawn，agy 默认走进程内 Mock，均不依赖真实账号、不产生额度费用；真实 CLI E2E 必须人工按测试方案执行并记录证据。

---

## 7. 风险与缓解

| # | 风险 | 表现 | 缓解 |
| --- | --- | --- | --- |
| 1 | 本机无 CLI / 未登录 | 预检失败或运行时认证错误；无法验收 | 设置页清晰提示与可用性原因；派工预检不建半支队伍；失败暂停不伪造；E2E 列为人工门槛；插件永不自动登录 |
| 2 | CLI 输出格式随版本漂移 | JSON 字段/包装/事件流变化；解析失败 | 只把最终回答当契约；严格 schema + 明确错误；版本探测写入诊断；参数与解析集中在 adapter；测试覆盖噪声/围栏/坏样例；不把 stdout 事件流当报告 |
| 3 | 退出码陷阱（agy `--print-timeout` 可能 exit 0 但输出不完整） | 半截输出被误当成功 | 终态校验（`status`/最终消息/完整性），退出码 0 不等于成功；插件自己的超时与杀树为准；测试 T-OUT/T-CLI-RUN 强制覆盖 |
| 4 | 权限/沙箱认知错位 | 用户以为 DSH 沙箱约束 CLI；或默认只读干不了活 | 文档明确“CLI 权限独立”；默认 `workspace-write` 已由用户确认；危险档需显式开启 + 警告；只用 CLI 参数表达权限；不自动提权 |
| 5 | 副作用不可回滚 | CLI 已改文件/提交/删文件，随后失败/取消/超时 | 提示词与 brief 要求只改 owns、小步提交；失败只暂停不自动重跑；取消杀树但不承诺回滚；测试在临时仓库进行 |
| 6 | 并发与 owns 约束无强制隔离 | 多个 CLI 共享工作目录互相覆盖 | 沿用 owns 约定与 briefing 规则；default 不提供 isolated（明确拒绝）；建议后续加 CLI 并发上限（`cliMaxConcurrency`，待决定）与调度说明；真实 E2E 用临时仓库 |
| 7 | 宿主重启丢运行 | CLI 进程/结果丢失；成员卡 working | 恢复时置 paused + 明确 fault；不自动续跑；DSH 冷恢复不受影响 |
| 8 | 宿主版本兼容 | 真实 CLI 与 headless 等待依赖宿主 0.4.x 的 turn 事件 / headless 入口；0.3.x 降级与真实宿主 apply 未系统验证 | 实际实现走 runtime `cliRuns` 进程表，不依赖 `ctx.subagents.registerProvider()`；`index.js` 在 `agent/turn-stopping` 等待 CLI 运行；DSH 路由不变；0.3.x 降级与完整宿主加载待独立验证 |
| 9 | 安全与凭据泄漏 | 子进程继承宿主 API key；stderr/临时文件/日志泄漏 token | 环境 allowlist + 已知 key 剥离；不读取/不保存 auth 文件；错误片段截断脱敏；不把完整 env/日志写板；文档要求用户自行登录 |
| 10 | Windows / 跨平台进程处理 | `.cmd/.ps1` 不可直接 exec、编码乱码、杀不掉孙进程 | 可执行文件解析支持 `.cmd`/`.bat` 并显式测试；UTF-8 Buffer 解码；Windows `taskkill /T /F` + POSIX 进程组；超时/取消用小间隔集成测试验证无孤儿进程 |
| 11 | 输出被伪造/越权 | CLI 自报 pass、自报其他成员、引用旧 brief | 运行时固定作者身份；板面一致性校验 + `board.js` 既有门禁；worker 不能发 review；pass 需指定 verifier 且至少一条 confirmed；未知/歧义输出拒绝 |
| 12 | 测试缺口与 CI 无法覆盖真实 CLI | 假 CLI 全绿但真机不通 | 明确分层：fake 自动化只证明协议与进程处理；真实 E2E 人工必做并记录版本/结果；CI 默认不跑真实 CLI；退出标准单列（见测试方案 §7） |
| 13 | 成本/耗时/资源 | 长任务占满进程/CPU；多次唤醒重复上下文 | 超时上限与可配置；一次交付一个在途；prompt 有界截断；测试大输出；并发上限列为待决定问题 |
| 14 | 用户误解 CLI 支持范围 | 把 agy 当真实执行、把 Windows Grok 当已隔离，或忽略升级后真实 Codex 会消耗额度 / 写文件 | README / CHANGELOG / 设置页明确：Codex / Grok 真实执行，仅 agy 为 Mock；1.1.0 的 `executor: codex` 升级后真实启动；Windows Grok 2.0.31 无强制文件隔离，只读档拦截、工作区写入需显式确认 `allowUnsandboxedGrok`；发布说明不夸大已验证范围 |
| 15 | Mock 结果被误当真实交付 | 仅 agy 仍为 Mock；若把 agy 报告当作真实 CLI 交付或验收证据 | agy 输出带 `[mock-cli]` 标识且 report `checks` 全 `not_run`、evidence 明写未执行真实命令 / 未改文件；文档反复标注 agy 未接真实执行器；Codex / Grok 失败或坏输出一律暂停且不伪造报告 |

---

## 8. 贡献者指南

### 8.1 准备本机 CLI（人工）

1. 按各自官方渠道安装：`codex`、`agy` 与 `grok`（本机 `codex-cli 0.180.0` 已通过 npm 全局目录可见；`agy` 安装方式与可执行名以官方文档为准，截至本文编写时 PATH 未找到 agy。`grok` 必须安装 TUI / 统一 CLI，见 §10.2；只装 Grok Build 桌面版只会得到 `grok-build`，PATH 仍无 `grok`）。
2. 用户本人完成登录（例如 `codex login`；agy 的登录方式以安装后 help 为准；Grok 为 `grok login` 或用户自行设置的本机凭据），**不要把账号、token、验证码写进仓库、issue、PR 或讨论板**。
3. 只读确认：`codex --version`、`codex exec --help`、`codex login status`（如果该子命令存在）；`agy --version`、`agy --help`（以及实际非交互 help）；`grok --version`、`grok --help`（以及 headless / sandbox 相关 help）。把版本/help 摘要记录到 PR 的“真机环境”一栏，不粘贴凭据或认证文件内容。
4. 本机环境：Node ≥ 24.9.0、npm、Windows 10/11 或 POSIX shell、DSH 0.4.x（开发测试可用 fake provider 覆盖大部分逻辑）。

### 8.2 用 fake CLI 做自动化

- 自动化测试不依赖真实 CLI、不需要登录、不产生费用：通过注入 spawn（单元）或临时目录里的 fake 可执行脚本（集成/契约）模拟。
- fake CLI 需覆盖的行为清单、目录布局与样例见 [测试方案 §5](./CLI-MODE-TEST-PLAN.zh.md#5-测试数据与-fixture-建议)。
- 真实 E2E 默认跳过/不加入 `npm test` 的必跑集；若加环境变量 opt-in，必须保证未设置时完全不影响现有套件。

### 8.3 提 PR 的最低要求

- **先开 issue/讨论**：涉及契约字段名、权限档位、错误文案的变更，先在 issue 中对齐 §8.5 的待决定问题，避免大改后返工。
- 按 §6 的阶段拆分 PR，保持文件所有权互斥；一个 PR 不要同时改 P1 契约与 P3 运行时（除非是同一维护者的小步提交且测试齐全）。
- 需要新增/更新的测试：至少覆盖 §4 的单元、契约（fake CLI）、集成（runtime 假宿主/假 provider）、Remote/UI（若改设置页）与回归；不得通过删改现有断言来让测试变绿。
- 需要更新的文档：`README.md`（功能状态：Codex / Grok 真实执行、仅 agy 为 Mock；Windows Grok 无强制文件隔离，升级警示与验证口径如实写明，不把 agy Mock 或未独立复跑项写成已通过）、`docs/ARCHITECTURE.zh.md`（合并后架构）、`CHANGELOG.md`（实现版本）、`TESTING.md`（真机步骤）、本 RFC 与测试方案的“状态/当前未验证项”。
- 本地验证命令（在 PR 描述中记录实际输出摘要，不贴长篇日志）：`npm test`、`npm run check`、`node tools/guard-shortcuts.mjs --require-diff`、`node tools/check-metadata.mjs`；UI 改动加 `node tools/browser-check.mjs`/真实 Edge 检查；真实 CLI E2E 按测试方案人工执行并把环境/结果/跳过项写进 PR。
- 提交里不要包含任何凭据、登录产物、真实 CLI 日志中的敏感内容或 `docs/google/` 参考材料。

### 8.4 本机验证清单（2027-01-01）

> 下表汇总 PR #4 自述（macOS，见 PR 描述）与 PR 测试方案记录的 Windows 真机结果（见[测试方案](./CLI-MODE-TEST-PLAN.zh.md)文首）；**不是本版本收尾 worker 重新实跑**。独立验收的 Windows 完整结果以验收记录为准。

| 项 | 现状（v1.1.1 / 1.1.2） | 何时验证 |
| --- | --- | --- |
| `codex` 登录态与真实 `codex exec` 行为 | PR 自述 macOS 已登录、真实调用通过（DS Web / headless / 会话续跑 / 混合验收）；PR 测试方案记录 Windows `0.180.0-alpha.5.1` 已登录，T-E2E-02 / 04 有真实闭环 | T-E2E-02、04（待独立验收复核） |
| `codex exec --output-schema` 对最终回答的约束效果 | help 列出该 flag；行为未验证 | 真实 adapter 阶段 |
| `agy` 是否已安装、可执行名 / 路径、版本、help | 编写时 PATH 未找到；本轮未改变 | 真实 adapter 前 |
| `agy` 打印 / 非交互入口、`--output-format json`、schema、stdin、权限参数、`--print-timeout` | 仅参考实现与资料；未验证 | 真实 adapter 校准 |
| `agy` 默认（不加危险参数）能否以 `workspace-write` 语义工作 | 未知 | 真实 adapter 真机 |
| 宿主 `ctx.subagents.registerProvider()` 签名 / 能力 / 错误码 / `dispose()` | 未使用：v1.1.1 采用 runtime `cliRuns` 进程表，未注册外部 provider | 不再作为 1.1.1 接缝 |
| 宿主 0.3.x 无该扩展点时的运行时表现 | 未验证；实现不依赖该扩展点，但 0.3.x 宿主降级仍待实测 | 独立验收 / 后续 |
| Windows 子进程树终止、`.cmd` wrapper、UTF-8 分块解码 | PR 测试方案记录：已测进程树、cmd 包装器和长中文 stdin；两种真实 CLI 实测运行中取消与 500 ms 超时；父子进程清理另有自动化 | Windows 待独立验收复核 |
| POSIX 环境（路径、进程组、wrapper） | PR 自述 macOS Chrome 跑 `SWARM_PREVIEW_BROWSER_TEST=1 npm test` 672 通过 / 0 失败 / 1 跳过（Windows 专用）；POSIX 进程树 / wrapper 未系统验证 | 可选 / 后续 |
| 设置页 / Remote options 实际渲染 | VM 组件和配置回写通过，Edge 基线（1.1.0 记录 43/43）通过；PR 自述 macOS Chrome 跑通 1.1.1 套件；1.1.2 收尾 `release:check` 真实 Edge 44/44 通过（本工作树实跑） | 1.1.1 Windows 完整实跑与 1.1.2 真实宿主页面挂载仍待独立验收 |
| `cliPermission` 三档与危险二次确认 | 已实现，设置页确认和撤回有组件测试 | 未实跑全权限 |
| 真实 E2E（Codex / agy worker → report → verifier → finish） | Codex 已通过（PR 自述 macOS + Windows 记录）；agy 仍为 Mock，无真实 E2E | agy 待接真实适配器 |
| `grok` 是否已安装、版本、`--help`、登录态 | 已安装 `2.0.31` 并完成 `--help`；登录后 `whoami` 为已登录 | 已完成 |
| `opencode` 是否已安装、版本、登录态 | 上游为 `@opencode/cli`（2.6 线最后稳定版 2.6.7，当前 latest 2.7.0，2027-01-01 时点）；**本机需安装 2.6.x；真实模型 smoke 尚未执行**（需用户授权登录或凭据） | 用户授权后做最小真实 OpenCode smoke |
| OpenCode 权限与 `allowUnsandboxedOpencode` | 已实现：`read-only` 不需要该开关，但启动前用同一 env 运行 `opencode --standalone debug agents` 做 fail-closed 预检，规则不符 / 解析失败 / 超时即拒绝运行；通过后注入 `update: 'disable'` 与双份 deny/allow 规则并保住 `*.env` ask；`workspace-write` / `danger-full-access` 需显式开启并经二次确认（否则 runtime 与 executor 双重拒绝）；仅 `danger-full-access` 传 `--auto`；自动化覆盖（`test/cli-opencode.test.mjs` / `test/cli-ui.test.mjs`） | 真实模型 smoke 时核对行为；不得写成已由真实模型验证 |
| Grok headless 参数、`--prompt-file`、`--output-format json`、`--json-schema`、`--sandbox`、Windows 沙箱是否生效 | help 已确认这些 flag。Windows 实测 `--sandbox workspace` 无强制。`workspace-write` 另传 `--permission-mode auto` | Windows 写入隔离仍未强制 |
| Grok 真实 E2E（worker → report → verifier → finish） | PR 测试方案记录 Windows 通过：worker 闭环（T-E2E-14：`#9` / `#10` / `#11`）、verifier（T-E2E-15：`#4` / `#6` / `#8`）；**PR 描述同时注明其最终 macOS 复测未验证 Grok 登录后的 E2E，自动化使用替身** | 待独立验收复核 Windows 记录并补 Grok 登录 E2E |

### 8.5 待决定问题（open questions，不替用户预设答案）

> v1.1.1 进展：#1 权限粒度按插件级 `cliPermission` 三档实现（`danger-full-access` 须设置页二次确认；无成员级覆盖）；#2 `cliTimeoutMs` 默认 15 分钟、单次全局上限已实现（无分角色配置）；#4 规则 worker 扁平 `executor` / `cliModel` / `cliReasoningEffort` 与其余入口路由对象已确定（见文首）；#7 按成员传 `cliModel` / `cliReasoningEffort` 已实现；#13 Grok 环境变量 `XAI_API_KEY` 默认不透传（需本机 CLI 自身登录）；#14 工作区写入档用 `--permission-mode auto`；#15 Windows 实测 `--sandbox` 无强制隔离 → 插件拦截只读档、工作区写入需显式确认 `allowUnsandboxedGrok`。其余问题（并发上限 `cliMaxConcurrency`、`post` 输出、多轮 / 续聊 / 流式、诊断文件、0.3.x 提示等）仍未决定或未实现。1.1.2 进展：OpenCode 采用保守权限默认（`read-only` 不需该开关但启动前以同一 env 运行 `opencode --standalone debug agents` 做 fail-closed 预检，规则不符 / 解析失败 / 超时即拒绝；`workspace-write` / `danger-full-access` 均需显式 `allowUnsandboxedOpencode`，仅 `danger-full-access` 传 `--auto`），模型支持 `provider/model#variant` 并拒绝 `cliReasoningEffort`，`OPENCODE_API_KEY`、`OPENCODE_DB` 与 `XDG_*` 仅对 OpenCode 子进程透传，其他 `*_API_KEY` 与 `OTEL_*` 有意剥离；真实模型 smoke 未做。

1. 权限设置的粒度：仅插件级全局一档，还是允许角色/成员覆盖？`danger-full-access` 的“显式开启”是否需要在 UI 二次确认之外再加一个独立布尔开关？
2. `cliTimeoutMs` 与其他 CLI 默认值（建议 15 分钟、输出缓冲 16MB）是否合适？是否需要分角色/分任务时长配置？
3. 是否限制同时运行的 CLI 数量（`cliMaxConcurrency`）与资源消耗提示？
4. 规则 worker 的字段是扁平 `executor?` 还是统一改成嵌套 `route` 对象？（v1.1.0 已落地：规范形态为扁平 `executor`，兼容输入 `route.executor` 并归一为扁平；改嵌套会影响旧配置兼容，仍需谨慎。）
5. CLI 成员接收公开 `post`/修订后重新运行是否算 MVP 范围？还是 MVP 只允许首次 brief 与 review 退回触发？（本文按“新消息 = 新 one-shot”设计；需冻结边界。）
6. 是否支持 `post` 类型输出（以及是否把中间进展限定在最终回答的 `post` 中）？
7. 是否允许用户在插件里为 CLI 传额外参数/模型（例如 `codex -m`、`agy --model`、`grok -m`）？MVP 默认让用户在本机 CLI 配置里设置模型，是否需要覆盖？
8. 失败/原始输出是否保留诊断文件、保留多久、放在哪里（必须避免把密钥写盘/写板）？
9. 宿主 0.3.x 用户的 CLI 功能是“明确不可用”还是值得做版本门禁的额外提示/文档？
10. 宿主官方 Codex bundle 后续是否作为备选/共存提供？本 MVP 是否需要在 `options.executors` 中说明“官方 bundle 已安装但本插件不自动使用”？
11. Windows `.ps1` 包装是否支持（经 PowerShell 启动）还是只支持 `.exe/.cmd/.bat`？
12. 共享工作区下多个 CLI worker 并发时的资源与冲突提示是否需要插件强制（MVP 建议只沿用 owns 约定，不强制隔离）？
13. Grok 的 `XAI_API_KEY`：用户若靠环境变量登录，runner 的环境 allowlist 是否只对 `grok` 子进程透传该变量？默认建议不把宿主或其他 CLI 的密钥传给无关进程。
14. Grok headless 在 `workspace-write` 下若因审批挂起：是保持“不自动批准、超时失败”，还是另定非交互批准策略？默认建议前者。
15. Windows 上 Grok `--sandbox` 是否实际生效（官方文档只写了 Linux Landlock / macOS Seatbelt）？未确认前不得把 Windows 上的权限档写成已隔离。

---

## 9. 历史状态与非承诺声明（1.1.0）

> 本节是 2026-12-31 v1.1.0 的历史记录，冻结保留以说明 Mock 演进事实；1.1.1 现状见文首、测试方案 §1.0 与 §10。

- 截至 2026-12-31，v1.1.0 已合并 **CLI Mock 垂直切片**（master `af69b7e`）：设置页可选 `Codex CLI（Mock）` / `agy CLI（Mock）`，Mock 运行可完成「派工 → 模拟报告 / 验收 → 真实讨论板门禁 → 收队」，自动化回归与合并冒烟见 §1.1.3。
- **这不是真实 CLI 集成**：真实 `codex` / `agy` 子进程调用、登录 / 认证、权限三档设置与映射、外部 one-shot provider 注册、多轮 / 续聊 / 流式 / 会话恢复、Windows wrapper / 超时杀进程树、真实宿主 apply 与真实 DSH / Edge 页面挂载均未实现或未验证；真实 CLI E2E（测试方案 T-E2E-01…12）全部 blocked。
- 本机环境：`codex-cli 0.180.0` 在 PATH（仅 `--version` / `exec --help` 只读查看），`agy` 仍不在 PATH，二者登录态未验证。Grok Build 桌面版 `3.37.9` 已安装（`grok-build`），但 `grok` 仍不在 PATH；另有 `agent` `2026.11.19-f005e9d`。GROK CLI 仅有 §10 规划，未实现、未用 `grok --help` 校准、未验收。
- `package.json` / `package-lock.json` 已在本轮升至 1.1.0，README / TESTING / CHANGELOG / 两份 CLI 文档同步；**尚未 `npm publish`、未安装到任何 profile**，发布与真机验收由协调者 / 发布者在合并后执行。
- 下一阶段的实现与补测清单见 [测试方案 §10](./CLI-MODE-TEST-PLAN.zh.md#10-后续需要补测修改的清单next--follow-ups)；真实适配器接入前，本文 §2–§6 中标注「建议 / 待决定 / TODO」的内容仍是设计目标，不是已验证事实；Mock 结果不得作为真实 CLI 验收证据。
- GROK CLI 的目标设计、官方命令面与未验证项见下文 §10。

---

## 10. GROK CLI 支持

> **v1.1.1 现状**：Grok 真实执行已实现（`src/cli-grok.js` + 共享 `src/cli-runner.js`），不再是规划或 Mock。PR 测试方案记录的 Windows DSH Web 真机结果：worker 与 verifier 均完成闭环（T-E2E-13 / 14 / 15）；Windows 文件沙箱强制隔离测试失败（CLI 明确警告该平台无沙箱强制）。PR 描述同时注明其最终 macOS 复测未验证 Grok 登录后的 E2E（自动化使用替身），Windows 记录待独立验收复核。

### 10.1 定位与范围

- **是什么**：Grok Build TUI 是终端里的编程 Agent，官方可执行名为 `grok`。它和 Codex / agy 一样是自带工具循环的完整 CLI，不是 chat completion。鲸群只把它当作 `worker` / `verifier` / `auditor` 的一种执行方式。桌面版 Agents Window 是另一套安装，命令是 `grok-build`。
- **不是什么**：不把 `grok` 注册成 DSH LLM provider；不走 ACP（`grok agent stdio`）；不使用 Grok 自己的 `-w/--worktree` 代替鲸群 `isolated`；不把协调者 / narrator / monitor 切到 Grok。
- **与现有 CLI 模式的关系**：复用同一套 `executor` 路由、one-shot、结构化 JSON、板面门禁、失败暂停、权限三档、凭据边界。Grok 成员同样禁止私信、换模、`isolated: true`、冷恢复续跑。
- **当前状态（v1.1.1）**：真实执行已实现；PR 测试方案记录的 Windows 真机结果中 T-E2E-13 / 14 / 15 通过（worker 与 verifier 闭环）。Windows 只读档由插件拒绝运行，工作区写入须确认无沙箱风险（`allowUnsandboxedGrok`）。PR 最终 macOS 复测未验证 Grok 登录 E2E，独立验收的 Windows 复跑结果为准。

实际路由形状与 Codex / agy 相同：

```json
{ "executor": "grok" }
```

禁止与 `provider` / `model` / `reasoningEffort` 混用。规则 worker 仍用扁平 `executor: 'grok'`。`narratorRoute` 继续拒绝一切 CLI，包括 `grok`。

### 10.2 安装、登录与本机现状

Grok Build 有两套分开安装的界面，不能互相替代（见 [安装说明](https://docs.grok.com/build/agents-window/help/getting-started/install)）：

| 你要的东西 | 安装对象 | 本机命令 | 能否作为鲸群 CLI 执行器 |
| --- | --- | --- | --- |
| 带编辑器的桌面 Agent 窗口 | Grok Build 桌面版（Agents Window） | `grok-build` | **否**。这是编辑器启动器，help 是打开窗口 / 扩展 / tunnel，不是 one-shot Agent |
| 终端、脚本、SSH 里的 Agent | Grok Build TUI / 统一 CLI | `grok` | **是**。本文规划的执行器 |
| 旧版 Cursor Agent CLI | 独立安装的 `agent` | `agent` / `cursor-agent` | **否**。命令面与 `grok` 不同，不能直接套用 §10.4 |

官方 TUI 安装（安装后新开终端，用 `grok --version` 或 `grok version` 确认；版本号以实际输出为准）：

```text
# Windows PowerShell
irm https://x.ai/cli/unified/install.ps1 | iex

# macOS / Linux / WSL
curl -fsSL https://x.ai/cli/unified/install.sh | bash
```

桌面版用官网安装包安装。**只装桌面版不会把 `grok` 加进 PATH。**

登录由用户本人完成，插件不代劳：

| 场景 | 官方方式 |
| --- | --- |
| 本机有浏览器 | `grok` 首次启动或 `grok login` |
| 远程 / 无浏览器 | `grok login --device-auth` |
| 用户自己为 CLI 配置的密钥 | 环境变量 `XAI_API_KEY`（由用户设置；插件不写入、不转发到讨论板） |

**本机只读复核（2026-12-31，安装 Grok Build 桌面版之后）**：

| 检查 | 结果 |
| --- | --- |
| `grok` | 已安装：`C:\Users\15893\.grok\bin\grok.exe`，版本 `grok 2.0.31 (6601fc1d2a9d, public 1.0.122) [unified]`。`grok --help` 已列出 `--prompt-file`、`--prompt-json`、`--json-schema`、`--cwd`、`--sandbox`、`--output-format json`、`--permission-mode`。`--no-auto-update` 未出现在 `--help` 摘要里，但 `grok --no-auto-update --version` 可用。登录后 `grok whoami`：已登录 |
| Grok Build 桌面版 | 已安装，版本 `3.37.9`；路径 `C:\cursor\resources\app\bin\grok-build`。`product.json` 的 `nameDisplay` 为 `Grok Build`，`cliCommandName` 为 `grok-build`。`grok-build --help` 首行打印 `Cursor 3.37.9`，用法是编辑器启动器，子命令含 `tunnel`、`agent`（后者说明为在终端启动 Grok Build agent） |
| `grok-build agent --help` | 仍打印编辑器 help，没有给出 `grok -p` 那套 headless 参数 |
| `agent --version` / `cursor-agent --version` | `2026.11.19-f005e9d` |
| `agent --help` 摘要 | `-p, --print` 是打印模式，不是 prompt；prompt 是位置参数；`--output-format` 为 `text\|json\|stream-json`；`--sandbox` 为 `enabled\|disabled`；工作目录用 `--workspace`；登录是 `agent login` |
| 登录态 | 2027-01-01：登录前 `whoami` 未登录，headless 失败。用户登录后 `whoami` 为已登录；headless PONG 与宿主写文件闭环通过 |

命令面来源：

| 来源 | 能确认什么 | 不能当成什么 |
| --- | --- | --- |
| [docs.grok.com Headless](https://docs.grok.com/build/cli/headless-scripting) / [CLI reference](https://docs.grok.com/build/cli/reference) | `grok -p` / `--single`、`--cwd`、`--output-format json`、`--sandbox`、`--always-approve`、`--no-auto-update`、`grok login` | 完整 flag 清单。公开页目前没列出 `--prompt-file` / `--json-schema` |
| GitHub 用户指南与 CLI 源码 | `--prompt-file`、`--prompt-json`、`--json-schema`；headless 不读 stdin prompt；JSON 信封字段 | 本机已安装版本的实测结果 |
| 本机 `grok --help` | 已执行。确认 `--prompt-file`、`--json-schema`、`--cwd`、`--sandbox`、`-p/--single` | 不得用 `grok-build --help` 或 `agent --help` 代替 |

因此：§10.4 模板已按本机 `grok 2.0.31 --help` 校准。Windows 上真实调用 `--sandbox workspace` 时，CLI 警告 **this build has no sandbox enforcement for this platform**，不得把 Windows 权限档写成已隔离。

建议的可执行文件覆盖环境变量：`WHALE_GROK_BIN`。探测只解析 `grok` 路径与 `--version`，不把 `grok-build` / `agent` 误识别为 `grok`，不发送真实 prompt，不等待登录。

### 10.3 与 Codex / agy 的关键差异

| 项 | Codex | Grok（本机 2.0.31 `--help`） | 对鲸群的影响 |
| --- | --- | --- | --- |
| 非交互入口 | `codex exec` | `-p/--single`、`--prompt-file`、`--prompt-json` | Grok 走 headless。不要用 `grok-build`。`grok -p` 是 prompt |
| prompt 输入 | stdin（`-`） | `--prompt-file <PATH>` 已在本机 help 列出 | 长简报写临时 prompt 文件，用完删除 |
| 工作目录 | `-C` / `--cd` | `--cwd <CWD>` | runner 同时设置进程 `cwd` 与 `--cwd` |
| 结构化输出 | `--json` + `--output-last-message` | `--output-format json`；`--json-schema` 已在 help 列出 | 当前 adapter 取 JSON 信封的 `text`，再交给 `parseCliResult`；尚未默认传 `--json-schema` |
| 权限 / 沙箱 | `-s read-only\|workspace-write\|danger-full-access` | `--sandbox <PROFILE>`，也可 `enabled` / `disabled` | 插件显式传 `--sandbox`。本机 Windows 实测 `workspace` **没有沙箱强制** |
| 会话 | `exec resume` 等 | 默认每次 `-p` 新建会话；`-r` / `-c` 可续聊 | MVP 每次唤醒都是新 one-shot，不传 resume / continue |
| 自动更新 | 无对等默认打扰 | headless 可能后台检查更新 | 建议加 `--no-auto-update`，避免脚本场景被更新流程打断 |

官方还提供 `--output-format streaming-json` 与 ACP。MVP 不使用流式，也不接 ACP。

### 10.4 调用模板（已按本机 grok 2.0.31 `--help` 校准）

公开页已示例的最小 headless 调用：

```text
grok -p <prompt>
  --cwd <成员 cwd>
  --sandbox <read-only|workspace|off>
  --output-format json
  --no-auto-update
```

鲸群当前 adapter 使用的模板（`--prompt-file` 已在本机 help 确认；`--json-schema` 也在 help 中，但本轮 adapter 尚未默认传入）：

```text
grok --prompt-file <临时 prompt 文件>
  --cwd <成员 cwd>
  --sandbox <read-only|workspace|off>
  --output-format json
  --no-auto-update
  [--model <cliModel>]
  [--reasoning-effort <cliReasoningEffort>]
  [--json-schema <schema>]
```

约定：

- 仅为显式选择的字段传 `--model` 或 `--reasoning-effort`。其余沿用本机 Grok 配置。
- **不**默认传 `--always-approve`、`--yolo`、`--dangerously-skip-permissions`、`--permission-mode bypassPermissions`。
- **不**传 `-r` / `-c` / `-s` / `-w`。
- `--json-schema` 是否采用、schema 内容是否与 §5.5 的 report / review 契约一致，留待 adapter 阶段实测。GitHub CLI 源码说明该 flag 会约束模型输出并隐含 `--output-format json`；公开 docs.grok.com 页目前未列出该 flag。
- 临时 prompt 文件放系统临时目录，权限收紧，运行结束删除。
- 自动化 / 脚本场景建议始终带 `--no-auto-update`。

### 10.5 输出解析与终态

公开页写明 `--output-format json` 会在结束时给出一个 JSON 对象；GitHub 用户指南列出常见字段 `text`、`stopReason`、`sessionId`、`requestId`，以及在到达模型后可能出现的用量字段。失败时可能输出 `{ "type": "error", "message": "..." }`，进程退出码非 0。PR 测试方案记录 Windows 已用真实 `grok 2.0.31` 核对 headless PONG、宿主写文件与 worker / verifier 闭环；PR 描述注明其最终 macOS 复测未验证 Grok 登录 E2E。

已实现判定（`src/cli-grok.js`，自动化见 `test/cli-grok.test.mjs`；以下保留判定口径）：

1. 进程未能启动、超时、被取消 → 失败，不写板。
2. 退出码非 0，或 stdout 是 `type: "error"` → 失败。GitHub 用户指南退出码：`0` 成功，`1` 错误，`130` SIGINT，`143` SIGTERM。
3. 退出码为 0 但缺少完整 JSON 信封、缺少最终文本、或 `stopReason` 不是正常结束（例如 `max_tokens`）→ 失败。
4. 最终回答取 `structured_output`（若使用了 `--json-schema`）或 `text`；再交给现有 `parseCliResult` 做围栏 / schema / 板面一致性校验。
5. `sessionId` 只可作诊断，不用于续聊，不写进讨论板正文。
6. 用量 / 费用字段不写板、不进 notice 全文。

不得把 `--output-format streaming-json` 的事件流拼接成报告。

### 10.6 权限映射（Windows 限制见文首）

Grok 把“工具调用是否要批准”和“沙箱能读写哪些路径”分成两层。官方沙箱默认 `off`。Windows 是否执行 Landlock / Seatbelt 同类限制，官方文档未写明；**本机 Windows 2.0.31 实测无强制沙箱**（CLI 警告 `this build has no sandbox enforcement for this platform`），工作区档能写父目录，只读档写请求因无法审批被取消。因此 v1.1.1：Windows 只读档直接拦截，工作区写入档必须显式确认 `allowUnsandboxedGrok`，确认后仍传 `--sandbox workspace --permission-mode auto`。

| 鲸群 `cliPermission` | Grok 参数（已实现） | 说明 |
| --- | --- | --- |
| `read-only` | `--sandbox read-only`（不传 `--permission-mode`） | 官方语义：可读各处，只写 `~/.grok/` 与临时目录；Windows 上插件直接拦截、不运行（不能证明隔离） |
| `workspace-write`（默认） | `--sandbox workspace --permission-mode auto` | headless 无法弹出审批，`auto` 允许工作区写入与普通命令，**不附带 `--always-approve`**；Windows 须先显式确认 `allowUnsandboxedGrok`，确认后仍可能写到工作区外 |
| `danger-full-access`（必须显式开启） | `--sandbox off --permission-mode auto` | 仅设置页二次确认后使用；未实跑全权限。仍不传 `--always-approve` |

补充约束：

- 用户本机 `~/.grok/config.toml` 或 `GROK_SANDBOX` 可能已有沙箱设置。插件应通过命令行显式传入本次档位，避免静默沿用用户的 `off`。
- headless 默认审批模式会因无法询问而取消 Write / shell（`stopReason: cancelled`，退出码仍可能为 0）。当前 adapter 在 `workspace-write` / `danger-full-access` 使用 `--permission-mode auto`，不改成 `--always-approve`。
- `workspace-write` 下如果 Grok 仍因审批失败，按现有规则暂停成员，不自动改成 always-approve。
- `read-only` 官方仍允许写 `~/.grok/`。这是 Grok 自己的会话目录，不是用户工作区；文档和 notice 应如实说明，不把它写成“整机只读”。
- 不自动提权，不因失败改用 `danger-full-access`。

### 10.7 环境与凭据

沿用 §4.5：

- 插件不执行 `grok login`，不打开浏览器，不读写 `~/.grok/auth.json`。
- 默认环境 allowlist 不包含 `XAI_API_KEY`。若用户只靠该变量登录 Grok，是否仅向 `grok` 子进程透传，见 §8.5 #13。
- 不得把 `XAI_API_KEY` 传给 `codex` / `agy` / DSH 子进程，也不得写入配置、日志或讨论板。
- 错误诊断只保留退出码与截断、脱敏后的 stderr / stdout 片段。

### 10.8 原规划落点（v1.1.1 实际实现，使用 runtime 进程表）

| 文件 | v1.1.1 实际落点 |
| --- | --- |
| `src/config.js` / `src/config-policy.js` / `src/board.js` / `lib/client.js` | 把 `grok` 纳入已知真实 executor（含 `cliModel` / `cliReasoningEffort`、`cliPermission`、`cliTimeoutMs`、`allowUnsandboxedGrok`）；设置页展示 Grok 真实选项与 Windows 无沙箱风险确认；未保留 Grok Mock 标签 |
| `src/cli-grok.js` | `buildGrokInvocation`、权限映射、JSON 信封解析、终态判定、可用性探测（`grok` / `WHALE_GROK_BIN` / Windows `%USERPROFILE%\.grok\bin\grok.exe`，拒绝把 `grok-build` / `agent` 当 grok） |
| `src/cli-runner.js` | 复用共享 spawn / 环境限制 / 超时 / 杀进程树；Grok 的 prompt 走临时文件，不走 stdin |
| `src/cli-provider.js` | **未创建**：未注册命名空间 provider id，改用 `SwarmRuntime.cliRuns` 进程表 |
| `src/runtime.js` / `src/tools.js` / `src/remote.js` | 与现有 CLI 分支相同；`options.executors` 增加 `{ id:'grok', label:'Grok CLI', available, mock:false, windows }`；Windows 只读档拦截、工作区写入需 `allowUnsandboxedGrok` |
| 测试 | `test/cli-grok.test.mjs` + fake spawn；`test/cli-models.test.mjs` / `cli-config` / `cli-ui` / `runtime-cli` / `client` 覆盖模型、配置与入口；真机记录见测试方案 T-E2E-13…15 |

### 10.9 明确不做

- Grok TUI、ACP（`grok agent stdio`）、`-r` / `-c` 续聊、`-w` worktree、插件市场 / MCP 管理。
- 把桌面版 `grok-build` 或旧版 `agent` / `cursor-agent` 当成 `executor: 'grok'`。
- 插件内登录、设备码、代填 `XAI_API_KEY`。
- 把 Grok 官方默认的 `--sandbox off` 当作鲸群默认权限。
- 在已测 Windows 版本上宣称 `read-only` / `workspace-write` 已在 Windows 上强制隔离。

### 10.10 验收口径（v1.1.1）

1. **已实现**：代码接受 `executor: 'grok'`（规则成员扁平字段、`swarm_assign` 的 `route` / `verifier_route`、`verifierRoute` / `auditorRoute`）；真实 adapter 启动本机 `grok`，自动接受并传递 `cliModel` / `cliReasoningEffort`。
2. **已覆盖的自动化**：`test/cli-grok.test.mjs` 用 fake spawn 覆盖参数构造、prompt 文件、JSON 信封、失败终态、超时取消；配置 / 模型 / 设置页 / 运行时回归覆盖拒绝路径与角色入口。
3. **真机记录（PR 测试方案 Windows）**：用户已安装并登录 `grok 2.0.31` 后，T-E2E-13 / 14 / 15 有 worker 与 verifier 闭环记录（板号与报告 / 验收 / 收队帖号见测试方案文首与 §11）。
4. **文档与标签**：README / CHANGELOG / 设置页已把 Grok 从 Mock / 规划改为真实执行；`options.executors` 中 Grok `mock: false`；仅在 Windows 风险上保留明确限制说明。
5. **仍未完成 / 不得宣称**：PR 描述注明其最终 macOS 复测未验证 Grok 登录后的端到端执行（自动化使用替身）；Windows 完整实跑与 Grok 登录 E2E 仍待独立验收记录；Windows 2.0.31 无强制文件隔离，`read-only` / `workspace-write` **不能**写成已在 Windows 上强制隔离；`danger-full-access` 真机未实跑。

结论：Grok 真实执行已实现并随 1.1.1 收尾，但证据分层为「PR 自述 macOS 未验证 Grok 登录 E2E + PR 测试方案记录的 Windows 真机通过 + 待独立验收复核」；不得宣称 Windows 完整文件隔离或全部真机项已独立复核。

---

## 11. OpenCode 2.6 支持

> **v1.1.2 实现**：OpenCode 2.6 是继 Codex / Grok 之后第三个真实 CLI 执行器（`src/cli-opencode.js`），权限**保守默认 + 最高权限可配**。仅 agy 仍为 Mock；**真实模型 smoke 尚未执行**（需用户授权登录或提供凭据）。

### 11.1 上游、安装与认证

- 上游为官方 npm `@opencode/cli`（官方仓库 `anomalyco/opencode`）。2.6 线最后稳定版 **2.6.7**（2026-12-22）；2027-01-01 时点 npm `latest` 为 **2.7.0**。Windows x64 支持；**本机需安装 `@opencode/cli` 2.6.x**，并以 `opencode --version` / `--help` 校准。
- 探测：`WHALE_OPENCODE_BIN` 或 PATH 上的 `opencode`（支持 `.exe` / `.cmd` / `.bat`）。可用性只检查可执行文件，不验证登录或额度。`options.executors` 返回 `{ id: 'opencode', label: 'OpenCode CLI', available, mock: false, reason? }`。
- 认证：沿用 `sanitizeCliEnv` 白名单透传 `HOME` / `USERPROFILE` / `APPDATA` / `LOCALAPPDATA`（本机已登录的 OpenCode 账号凭据在 `opencode.db` 的 credential 表，Windows 默认位于 `%USERPROFILE%\.local\share\opencode`，`XDG_DATA_HOME` 可覆盖），**额外透传 `XDG_*`、`OPENCODE_API_KEY`（唯一显式前传的 provider 密钥）与 `OPENCODE_DB`（自定义凭据 DB 路径，非密钥）**；剥离其他 `*_API_KEY` 与 `OTEL_*` 及 `OPENCODE_CONFIG` / `OPENCODE_CONFIG_DIR`。本机已登录的 OpenCode 账号或显式 `OPENCODE_API_KEY` 可用；**有意限制**：其他 provider（OpenAI / Anthropic / DeepSeek / OpenRouter 等）的宿主 `*_API_KEY` 不透传，依赖这些环境变量密钥的模型只能改用 OpenCode DB 登录或 OpenCode 自己的配置；插件不执行登录，不把凭据写板或写日志。
- 固定环境变量：`OPENCODE_DISABLE_AUTOUPDATE=1`、`OPENCODE_CONFIG_PROJECT_DISABLE=1`、`OPENCODE_DISABLE_PROJECT_CONFIG=1`（防止项目 `opencode.json(c)` 放宽注入的权限策略）；注入配置另带 `update: 'disable'`。

### 11.2 调用与输出

```text
opencode run --standalone --archived --format json --agent whale-pod
  [--auto]                       # 仅 danger-full-access
  [--model provider/model#variant]
```

- prompt 走 stdin，cwd 继承会话 / 成员目录；`--model` 仅在显式指定 `cliModel` 时传入。
- NDJSON 事件流：`text` 增量按 `messageID` + `part.id` 拼接；最终回答取最后一条含非空文本的 assistant message（同一 `messageID`）内**全部 `text` part 按顺序拼接后的完整文本**（忽略更早 `messageID` 的中间叙述），交 `parseCliResult` 校验。`error` 事件、坏行导致无有效事件、空输出、空答案、截断或非零退出均失败，不伪造报告 / 验收。真实执行结果始终 `mock: false`。
- 模型：`cliModel` 必须为 `provider/model`，可附可选 `#variant`（例如 `provider/model#high`）；`cliReasoningEffort` 对 OpenCode **拒绝**（报错提示改用 `#variant`）。`opencode --standalone models` 的纯文本输出剥 ANSI、去重、忽略噪声；`#variant` 由调用方填写，基础模型须存在于目录。设置页对 OpenCode 用可输入的 provider/model#variant 输入框 + datalist（无 effort 下拉）。

### 11.3 权限（保守默认 + 最高权限可配）

| 档位 | 运行条件 | 注入 / 参数 |
| --- | --- | --- |
| `read-only` | 不需要 `allowUnsandboxedOpencode`；启动前必须通过 fail-closed 预检 | 预检：用同一 env 运行 `opencode --standalone debug agents`，解析 `whale-pod` 的有效 `permissions`，断言通配 deny、显式 deny `edit` / `shell` / `subagent` / `execute` / `external_directory` / MCP 等、只读 allow 生效且 `.env` / `.env.local` 不被允许；预检失败 / 超时 / 解析失败 / 规则不符即拒绝运行（不降级为 allow-all）。通过后经 `OPENCODE_CONFIG_CONTENT` 注入 `update: 'disable'`、顶层 `permissions` 与 `agents['whale-pod']` 双份规则：通配 `*` deny；显式 deny 同上；allow `read *` 之后再列 `*.env` / `*.env.*` ask、`*.env.example` allow；最后 allow `glob` / `grep` / `webfetch` / `websearch` / `skill` / `todowrite` / `question`（按 last-match-wins 保住 env ask）。传 `--agent whale-pod`，**不传 `--auto`** |
| `workspace-write` | 需 `allowUnsandboxedOpencode === true`，否则 runtime 与 executor 双重拒绝 | 设置页勾选开关需二次确认；不传 `--auto`；OpenCode 无 OS 沙箱，进程以宿主机用户权限运行 |
| `danger-full-access` | 需 `allowUnsandboxedOpencode === true`，否则 runtime 与 executor 双重拒绝 | 设置页勾选开关 / 选择全权限均二次确认；**仅此档传 `--auto`**；宿主机全权限、非 OS 沙箱 |

- `allowUnsandboxedOpencode` 为布尔配置，默认缺省 / false，位于 `index.js` Config schema、`src/config.js`、设置页（`lib/client.js`）。勾选或选择全权限失败不生效；**不静默降级**到 `read-only` 或其他执行器。
- 设置页文案明确「宿主机全权限、非 OS 沙箱」：OpenCode 权限只是 CLI 工具级规则，不能当成 OS 沙箱或文件隔离。`--auto` 只结算非必需询问，已配置的 deny 仍优先。
- 自动化测试：`test/cli-opencode.test.mjs`（探测、参数、双份规则注入与 env ask 顺序、`--auto` 仅全权限、拒绝路径、read-only fail-closed 预检（缺失 / 错误 permissions / 解析失败 / 超时拒绝启动）、NDJSON 解析（末条 assistant message 全部 text part 拼接、忽略更早 messageID、空答案失败）、env 清洗与 `OPENCODE_DB` 透传、executor spawn fake `opencode`）、`test/cli-config.test.mjs`（配置默认/校验、runtime + executor 双重拒绝）、`test/cli-ui.test.mjs`（输入框 + datalist、二次确认与回写）、`test/cli-models.test.mjs`（`#variant` 与拒绝 effort）。

### 11.4 验证口径

- 已实现并有自动化覆盖：探测、调用参数、NDJSON 解析（末条 assistant message 全部 `text` part 顺序拼接、忽略更早 messageID、空答案失败）与失败处理、read-only fail-closed 预检与规则顺序、权限二次确认 / 双重拒绝、模型 `#variant`、`XDG_*` / `OPENCODE_API_KEY` / `OPENCODE_DB` 透传与其他密钥剥离、路由 / 板面 / UI。
- **未验证 / 不得宣称**：真实 OpenCode 2.6 模型调用的 smoke 尚未执行（需用户授权登录或提供凭据），自动化使用 fake CLI / 替身；真实模型的权限行为、认证失败路径、额度消耗均未真机验证。1.1.2 收尾的 `npm run check` / `SWARM_PREVIEW_BROWSER_TEST=1 npm test`（854/854/0/0） / `GUARD_BASE=v1.1.1 npm run release:check`（GUARD PASS、真实 Edge 44/44、Host rc 通道 SKIP） / `npm pack --dry-run --json`（1.1.2、76 files）实跑记录见测试方案 §1.0；该计数对应 docs 工作树基线 `3f51c31`，合并 `opencode-impl` 安全加固提交后的最终全套计数与 `release:check` 以验收在新 HEAD 的复跑记录为准（文档口径已对齐 `opencode-impl` 的加固实现，包括最终答案拼接、fail-closed 预检与 `OPENCODE_DB`；若实现继续调整，以合并后的代码为准）。

---

*相关讨论：讨论板 #9（架构调查）、#10（调查摘要）、#12（用户确认的设计前提）、#13（verifier 复核）、#17（本规划任务）。本文由鲸群 @cli-plan-author 整理；问题与补充请直接在 GitHub issue / PR 中提出。*
