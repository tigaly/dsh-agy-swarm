# CHANGELOG

> 关系图节点自 0.5.2 起为圆形；本文件 0.5.2 之前的条目只记录当时的实现，不代表现状。

## 1.1.2 · 2027-01-01 · 正式版

**新增真实执行器 `opencode`（OpenCode 2.6 本机 CLI，`src/cli-opencode.js`）：探测 `opencode`、调用 `opencode run --standalone --archived --format json --agent whale-pod`、解析 NDJSON 事件流并沿用结构化报告 / 验收门禁；权限保守默认（`read-only` 不需该开关但须通过 fail-closed 预检，`workspace-write` / `danger-full-access` 均须显式开启 `allowUnsandboxedOpencode`，仅 `danger-full-access` 传 `--auto`）。同时收入社区贡献 [PR #5](https://github.com/tigaly/dsh-agy-swarm/pull/5)（提交 `25bbce00`，作者 [@starrimly](https://github.com/starrimly)）：加严工具护栏与报告 / 验收证据门禁，新增讨论板筛选、分页与成员原地恢复，补齐 Mock 预览的收队语义，并打磨讨论板与设置界面；PR #5 经集成分支 `3060904` 合并及 `a6226bc`（仅模拟执行标 mock）、`795ba01`（mock 收队、验收覆盖与报告证据门禁）修复后收入本线。仅 agy 仍为 Mock；Codex / Grok 真实语义不变；OpenCode 的真实模型 smoke 尚未执行（需用户授权登录或提供凭据）。**

> **升级警示 / 行为变化**：`swarm_board` 工具在未指定分页参数时，默认由返回最早 40 条改为返回最新 20 条匹配帖；需要全量或更早历史时请显式传 `after` / `latest`（给出 `after` 后默认从该帖之后向后翻页，仍受 `limit` 限制）。`/swarm board` 无起始编号时同样改为返回最新一页（沿用 40 条上限）。依赖旧默认顺序的既有提示词或调用方需相应调整。旧板仍可读（`fact.mock` 为可选字段）；旧版插件读取新板时会忽略 `mock` 标识，但不阻塞回放。

- **报告与验收证据门禁（PR #5）**：`swarm_report` 的 `changes` / `checks` / `notRun` 至少一项非空（字符串去空白后非空、`checks` 为非空数组才算）；`checks[]` 的 `result` 与 `verification[]` 的 `method` / `outcome` 在 schema 中必填，`method: rerun` 必须带非空 `command`，`residualRisk` 至少 8 字符。CLI 结果契约与 CLI 写板路径同样校验报告证据；直接调用 DSH `board.report()` 的旧 evidence-only 路径保持兼容。`swarm_review` 的 `pass` 必须覆盖 worker 声明的每条 `acceptance[].command`：对应 `verification` 项须为 `method: rerun`、`outcome: confirmed` 且命令去首尾空白后匹配；校验放在 `board.review` 共享门禁中，DSH 工具验收与 CLI verifier 共用，`changes` 不受此限。
- **归属与成员恢复**：`swarm_assign` / `swarm_manage revise` 的 `owns` 规范化为仓库相对 POSIX 路径（反斜杠、`./`、内部 `..`、仓库内绝对路径均可归一，去重；越界绝对路径或经 `..` 逃逸仓库根的路径拒绝），`owns: []` 可清除独占归属，`revise` 可替换 `owns` / `acceptance`。`swarm_manage` 新增 `recover`：原地恢复暂停的 worker / verifier / auditor，或等待中仍有未送达积压的成员；CLI 成员仍不可原地恢复，需公开点名重新派工或改用 DSH。成员与 worker handle 接受前导 `@`。规则模板的 worker 预设也支持 `owns` / `acceptance`（受 `WORKER_PRESET_LIMITS` 约束），候选名单会列出预设值。
- **Mock 与收队语义**：报告 / 验收的 `fact.mock` 以实际执行结果为准——只有 `agy` 模拟执行（或运行结果带 `mock: true`）才标 mock，真实 `codex` / `grok` / `opencode` 与 DSH 不标；`swarm_finish` 在任一未移除 worker 的当前有效 pass 来自 mock 报告（`report.fact.mock === true`）或 mock 验收（`review.fact.mock === true`）时，要求显式 `mock_preview: true`，并在 finish 事实记 `mock: true`；混合轮次的错误只点名 mock 验收的 worker。`swarm_board` roster 的 `mock pass` 提示同样识别 mock 报告或 mock 验收。
- **看板过滤与分页**：`swarm_board` 新增 `kind`（按帖类型：`brief` / `post` / `report` / `review` / `notice` / `goal` / `finish` 等）与 `query`（正文大小写不敏感子串）过滤、`limit`（正整数，默认 20）与 `latest`（未给 `after` 时默认 true，给出 `after` 时默认 false），`member` 可带 `@`；过滤只作用于帖子与分页，roster 的验收结论仍按完整历史计算。翻页尾注区分工具路径（提示 `Call swarm_board with after: N` 并保留当前过滤条件）与命令路径；roster 增加 `queued` / `hold` / `can resume` / 未启动验收员提示。
- **运行期与配置护栏（PR #5）**：重复的相同暂停（含限流类自动重试）不再重复发通知；成员自己发的帖子不计入待收与暂停唤醒；已暂停成员忽略 start 事件；暂停前在途运行晚到的 end 事件只消费、不复活成员；恢复提示改为 `@system` 帖。设置持久化清空 `narratorRoute` / `verifierRoute` / `auditorRoute` 时删除存储键，不再把旧路由合并回来。
- **界面（PR #5）**：讨论板新增帖类型筛选 chips（全部 / 动态 / 报告 / 验收 / 通知，`aria-pressed`），接入过滤、计数、清除筛选与滚到最新；成员卡为修改 / 移除提供内联成功 / 错误反馈，编辑器关闭后焦点归还触发按钮；回放控件补齐可见 label、`role=status` 位置文案（N / N）、自定义滑杆焦点环，Esc 收起展开面板并归还焦点到运行中 dock 触发按钮；同步提升对比度 / 焦点环 / 信息图标（非文本对比度 ≥ 3:1）与侧栏筛选、帖子元数据等宽数字等细节。Mock「模拟验收 / Mock preview」徽标仅在 `report` / `review` 且 `fact.mock === true` 时显示，与后端 mock 语义一致。
- **PR #5 测试与文档**：新增 `test/tools-guardrails.test.mjs`、`test/board-mock-and-filters.test.mjs`、`test/owns-normalize.test.mjs`、`test/swarm-recover.test.mjs`、`test/config-worker-evidence.test.mjs`、`test/runtime-pause-guard.test.mjs`、`test/board-delivery-hints.test.mjs`、`test/ui-enhance.test.mjs`、`test/visual/ui-enhance-browser.test.mjs`；扩展 `test/runtime-cli.test.js`、`test/cli-mock.test.mjs` 与 `test/visual/preview-harness.test.mjs`。README、CHANGELOG 与 `docs/ARCHITECTURE.zh.md`、`docs/CLI-MODE-PLAN.zh.md`、`docs/CLI-MODE-TEST-PLAN.zh.md` 同步；PR #5 当时未改版本，本版收尾统一升至 1.1.2。
- **OpenCode 2.6 真实执行器（`opencode`）**：新增 `src/cli-opencode.js` 与 `test/cli-opencode.test.mjs`，复用 `src/cli-runner.js` 的进程管理。探测 `WHALE_OPENCODE_BIN` 或 PATH 上的 `opencode`（支持 `.exe` / `.cmd` / `.bat`）；调用 `opencode run --standalone --archived --format json --agent whale-pod`，prompt 走 stdin，cwd 继承会话 / 成员目录；可选 `--model provider/model#variant`。NDJSON 事件流解析：`text` 增量按 `messageID` + `part.id` 拼接；最终回答取**最后一条含非空文本的 assistant message（同一 `messageID`）内全部 `text` part 按顺序拼接后的完整文本**（忽略更早 `messageID` 的中间叙述），不是只取最后一段非空 text part；`error` 事件、空输出、坏行导致无有效事件或空答案一律失败。真实执行结果始终 `mock: false`，失败返回结构化错误，不伪造报告 / 验收。
- **OpenCode 权限（保守默认 + 最高权限可配）**：新增布尔配置 `allowUnsandboxedOpencode`（`index.js` Config schema、`src/config.js`、设置页与二次确认；默认缺省 / false）。`read-only` 不需要 `allowUnsandboxedOpencode`，但**启动前必须通过 fail-closed 预检**：用同一 env 运行 `opencode --standalone debug agents`，解析 `whale-pod` 的有效 `permissions`，断言通配 deny、显式 deny（`edit` / `shell` / `subagent` / `execute` / `external_directory` / MCP 等）与只读 allow 规则生效且 `.env` / `.env.local` 不被允许；预检失败、超时、解析失败或规则不符即拒绝运行（不降级为 allow-all）。预检通过后经 `OPENCODE_CONFIG_CONTENT` 注入 `update: 'disable'`、顶层 `permissions` 与 `agents['whale-pod']` 双份相同规则（通配 deny；显式 deny `edit` / `shell` / `subagent` / `execute` / `external_directory`；allow `read *` 之后再列 `*.env` / `*.env.*` 为 ask、`*.env.example` 允许，最后 allow `glob` / `grep` / `webfetch` / `websearch` / `skill` / `todowrite` / `question`，按 last-match-wins 保住 env ask），传 `--agent whale-pod`、不传 `--auto`。`workspace-write` 与 `danger-full-access` 均需 `allowUnsandboxedOpencode === true`，否则 runtime 与 executor 双重拒绝且不静默降级；`workspace-write` 不传 `--auto`，**仅 `danger-full-access` 传 `--auto`**。设置页勾选开关或选择全权限均需用户确认，文案明确「宿主机全权限、非 OS 沙箱」；OpenCode 权限只是 CLI 工具级规则，不是 OS 沙箱。
- **OpenCode 模型与环境认证**：`cliModel` 支持可选 `#variant`（如 `provider/model#high`）；仅 `opencode` 要求 `provider/model[#variant]` 且拒绝 `cliReasoningEffort`（传入即报错，改用 `#variant`）；`opencode --standalone models` 的纯文本输出剥 ANSI、去重、忽略噪声；设置页对 `opencode` 使用可输入 provider/model#variant 的输入框 + datalist（无 effort 下拉）。环境沿用 `sanitizeCliEnv` 白名单透传 `HOME` / `USERPROFILE` / `APPDATA` / `LOCALAPPDATA`，额外透传 `XDG_*`、`OPENCODE_API_KEY`（唯一显式前传的 provider 密钥）与 `OPENCODE_DB`（自定义凭据 DB 路径，非密钥）；剥离其他 `*_API_KEY` 与 `OTEL_*`（**有意限制**：依赖宿主 `OPENAI_API_KEY` 等其他 provider 环境密钥的 OpenCode 模型不可用，只能靠 OpenCode 本机 DB 登录或显式 `OPENCODE_API_KEY`）及 `OPENCODE_CONFIG` / `OPENCODE_CONFIG_DIR`；固定 `OPENCODE_DISABLE_AUTOUPDATE=1`、`OPENCODE_CONFIG_PROJECT_DISABLE=1`、`OPENCODE_DISABLE_PROJECT_CONFIG=1`。本机已登录的 OpenCode 账号（`opencode.db` 凭据表）或显式 `OPENCODE_API_KEY` 可用。
- **OpenCode 上游与未验证项**：上游为官方 npm `@opencode/cli`（官方仓库 `anomalyco/opencode`），2.6 线最后稳定版 2.6.7（2026-12-22），当前 latest 2.7.0（2027-01-01 时点）；Windows x64 支持，本机需安装 `@opencode/cli` 2.6.x。**真实模型 smoke 尚未执行**（需用户授权登录或提供凭据），自动化以 fake CLI / 替身为主；不得写成真实模型已验证，也未独立验证 OpenCode 的实际沙箱外行为。
- **验证口径（本版收尾实跑，不夸大）**：隔离工作树 `opencode-docs`（基于 `3f51c31`，环境 Windows / Node `v24.22.3` / npm `11.17.0`）实跑 `npm run check` exit 0；`SWARM_PREVIEW_BROWSER_TEST=1 npm test` 为 **tests 854 / pass 854 / fail 0 / skipped 0**（真实 Edge 用例实际执行）；`GUARD_BASE=v1.1.1 npm run release:check` 聚合 exit 0（`GUARD PASS` 对 v1.1.1、真实 Edge **44/44**、`PASS lockfile: @tigaly/dsh-whale-pod@1.1.2, lockfileVersion 3`；Host rc 通道因未提供 `DSH_RC_RUNTIME` 显示 `SKIP rc` 并报告 `host matrix is INCOMPLETE`，如实记录、未伪装通过）；`npm pack --dry-run --json` 确认 version `1.1.2`、**76 files**、包含 `src/cli-opencode.js` 与 README / CHANGELOG / TESTING / 两份 CLI 文档，不含 `test/`；`git diff --check` exit 0。该计数对应 docs 工作树基线 `3f51c31`；合并 `opencode-impl` 安全加固（read-only fail-closed 预检、`OPENCODE_DB`、最终答案解析修正）后的最终全套计数与 `release:check` 以协调者 / 验收员在新 HEAD 的复跑记录为准。**真实 OpenCode 模型 smoke、OpenCode / Codex / Grok 真机的独立复核、`npm publish` / tag / GitHub release 与隔离 profile 安装由协调者 / 发布者后续执行**。

## 1.1.1 · 2027-01-01 · 正式版

**社区贡献 [PR #4](https://github.com/tigaly/dsh-agy-swarm/pull/4)（主提交 `76cca0d`，作者 [@HanselGretel](https://github.com/HanselGretel)；后续提交 `88e9826`，作者 [@hansen111](https://github.com/hansen111)）：CLI 执行方式从 Mock 预览升级为真实本机执行——Codex CLI 与 Grok CLI 接入真实一次性进程、结构化报告与验收，支持按成员选择模型与推理强度；仅 agy 仍为 Mock。**

> **升级警示（1.1.0 → 1.1.1）**：1.1.0 的 `executor: codex` 原本是进程内 Mock，不会启动任何进程；升级 1.1.1 后同一配置会**真实启动本机 Codex CLI 进程**，使用本机登录账号、**消耗账号额度并真实写入工作区 / 修改文件**。升级前请检查团队规则与 `verifierRoute` / `auditorRoute` 角色默认值，清理不再需要的 CLI 规则。`danger-full-access` 会关闭 CLI 沙箱，必须由用户在设置页**显式确认**后才生效，插件不会自动升级或自动重试提权。**Windows Grok 2.0.31 没有强制文件隔离**：只读档默认拦截；工作区写入档须显式确认 `allowUnsandboxedGrok` 后才运行，且仍可能写到工作区之外。该开关不影响 Codex。请只在可信项目与可信环境使用。

- **真实 Codex CLI 与 Grok CLI（PR #4）**：新增 `src/cli-runner.js`、`src/cli-codex.js`、`src/cli-grok.js`、`src/cli-catalog.js`、`src/cli-models.js`，由现有 `SwarmRuntime.cliRuns` 管理一次性进程（未注册 DSH provider，`src/cli-provider.js` 未创建）；原有 `executor: codex` 路由与新增 `executor: grok` 路由走真实进程，**仅 `agy` 仍为进程内 Mock**。Codex 使用 `codex exec --json --ephemeral --skip-git-repo-check -C <cwd> -s <permission> -c approval_policy=never --output-last-message <file> -`（提示经 stdin、只读取隔离临时目录中的最终回答 ≤ 256 KiB、用完清理；Windows 非全权限档追加 `-c windows.sandbox=unelevated`）；Grok 使用临时提示文件与 `grok --prompt-file … --cwd … --sandbox … --output-format json --no-auto-update`（`workspace-write` / `danger-full-access` 另传 `--permission-mode auto`，`--json-schema` 尚未默认传入），解析 JSON 信封的 `text` 后交 `parseCliResult` 校验（仅 `report` / `review`，`post` 仍未支持）。取消、超时、非零退出、非法 JSON、缺终态或板面不一致一律不写成功记录，成员暂停并留 `@system` notice。可用宿主环境变量 `WHALE_CODEX_BIN` / `WHALE_GROK_BIN` 指定可执行文件；每次唤醒新开进程，默认权限 `workspace-write`、默认超时 15 分钟；CLI 成员不支持私信、运行中换模、`isolated` worktree 与重启续跑，暂停后经公开点名启动新运行。
- **按成员选择 CLI 模型与推理强度**：`cliModel` / `cliReasoningEffort` 可用于团队规则成员（扁平字段）、角色默认 `verifierRoute` / `auditorRoute`，以及 `swarm_assign` 的 `workers[].route` / `verifier_route`；未指定时省略对应 CLI 参数，沿用本机默认。设置页按需调用宿主 `models({executor})` 读取本机模型目录（60 秒缓存，同页同执行器共用请求），Codex 生成 `--model` / `--effort`，Grok 生成 `--model` / `--reasoning-effort`；显式选项在执行前校验，过期或已知不支持的强度会暂停成员并说明原因。规则命中仍只提案；协调者按提案原名与职责派工时保留提案中的 CLI 设置，单次显式路由（含只写 `{"executor":"codex"}`）替换整条路由并优先于配置默认值；保存改动只对之后派工的成员生效。agy 不提供这两项。
- **CLI 权限、超时与 Windows Grok 风险确认**：设置页新增 `cliPermission`（`read-only` / `workspace-write`（默认）/ `danger-full-access`，全权限须二次确认、撤回确认有组件测试）、`cliTimeoutMs`（默认 `900000`，整数 1–86400000 毫秒）与 `allowUnsandboxedGrok`（默认 false）。Windows Grok 只读档始终拦截；工作区写入档须先确认无沙箱风险，确认后仍传 `--sandbox workspace --permission-mode auto`，不会传 `--always-approve`。运行中取消 / 超时终止进程树并丢弃迟到结果。设置页同步展示 Codex / Grok 真实模型选项、CLI 隐藏并清空 DSH 路由字段、切回恢复；CLI 成员无独立子会话。
- **headless 无界面等待与发布预检修复（提交 `88e9826`，@hansen111）**：已安装鲸群的 headless 配置可用 `dsh headless "/swarm start …"` 发起单次任务；`index.js` 在 `agent/turn-stopping` 等待本轮 CLI 执行与后续验收（`runtime.waitForCliRuns`），避免派工后宿主提前退出；Web 端移除 CLI 成员无效的子会话 / 私信 / 原地恢复入口，提示用讨论板公开点名重新派工。发布预检 `tools/api-push.mjs` 改用 NUL 分隔的 `git diff --name-only -z` 与 `--literal-pathspecs ls-tree -z`，修复中文、空格与换行路径，并补充 fork 仓库、进程回收与界面回归测试。
- **配置、板面与 Remote**：`index.js` Config 新增 `cliPermission`、`cliTimeoutMs`、`allowUnsandboxedGrok`、`cliModel`、`cliReasoningEffort`；`src/config-policy.js` 已存在并被 Host/Client 共用；`src/config.js`、`src/board.js`、`src/remote.js` 支持 `grok`、CLI 模型字段与真实执行器状态，`options.executors` 返回 `codex`（真实，带 `available` / `reason`）、`grok`（真实，Windows 带 `windows: true`）与 `agy`（`mock: true`）；`lib/client.js` 增加 CLI 权限 / 超时 / Windows 确认控件与按成员模型、推理强度选择；`src/tools.js` 归一 CLI 路由并拒绝私信、换模、混用等不支持路径。
- **测试与文档**：新增 `test/cli-codex.test.mjs`、`test/cli-grok.test.mjs`、`test/cli-models.test.mjs`，扩展 `test/cli-config.test.mjs`、`test/cli-mock.test.mjs`、`test/cli-ui.test.mjs`、`test/client.test.mjs`、`test/runtime-cli.test.js`（移除旧 projection shim，直接回放原生讨论板事件）、`test/tools-cli.test.js`、`test/apply.test.js`、`test/running-dock.test.mjs`、`test/visual/preview-harness.test.mjs`、`test/visual/release-infrastructure.test.mjs`；README、TESTING、CHANGELOG、两份 CLI 文档与 `docs/功能TODO.md` 同步；`package.json` / `package-lock.json` 升到 1.1.1，README 致谢新增 @HanselGretel 与 @hansen111。
- **验证口径（不夸大）**：PR #4 描述自述 **macOS** 上 `SWARM_PREVIEW_BROWSER_TEST=1 npm test` 为 672 通过 / 0 失败 / 1 跳过（Windows 专用测试），并用真实 Codex 验证了 DS Web、headless 新任务、会话续跑、DSH 原生成员加 Codex 独立验收的混合流程及 Web 超时暂停；`npm run check`、`npm run guard`、`git diff --check` 通过；**Grok 自动化用替身，作者最终 macOS 复测未验证 Grok 登录后的端到端执行**。PR 测试方案另记录 Windows 真机：Codex CLI `0.180.0-alpha.5.1` 与 Grok `2.0.31`，T-E2E-02 / 04 / 15 有板号与报告 / 验收 / 收队记录（Codex worker 与 verifier、Grok worker 与 verifier），Codex 模型目录 9 项 / Grok 59 项，两种真实 CLI 实测运行中取消与 500 ms 超时，Codex 在 Windows 的只读 / 工作区写入边界有效；Grok 在 Windows 明确报告无法强制沙箱、工作区档可写父目录、只读档被插件拦截；尚未在运行中重启真实宿主、未实跑全权限、未验证未登录 / 认证失败的完整真机路径、`agy` 仍为 Mock 未接真实执行器；Windows 完整实跑与 Grok 登录 E2E 以待独立验收记录为准。本版本收尾在隔离工作树实跑 `npm test` 673 项 / 643 通过 / 0 失败 / 30 跳过（未开 `SWARM_PREVIEW_BROWSER_TEST=1` 的真实 Edge opt-in 用例，不是失败），`npm run check`、`node tools/guard-shortcuts.mjs --base v1.0.3` 通过，`npm pack --dry-run --json` 确认 1.1.1 包含 README、CHANGELOG、TESTING、两份 CLI 文档与 `src/cli-mock.js` / `src/cli-codex.js` / `src/cli-grok.js` / `src/cli-runner.js`，且不含 `docs/google/` 与 `test/`。未 push / publish / tag。

## 1.1.0 · 2026-12-31 · 正式版

**新增 CLI 执行方式的 Mock 预览：设置页可为 worker / verifier / auditor 选择 `Codex CLI（Mock）` / `agy CLI（Mock）`，由进程内确定性 Mock 经真实讨论板门禁写入模拟报告 / 验收；不启动真实 CLI，真实 CLI 接入与 E2E 未完成。**

- **设置页执行方式**：角色默认路由（verifier / auditor）、团队规则与成员路由新增执行方式选择（普通模型（DSH）/ Codex CLI（Mock）/ agy CLI（Mock））；选 CLI 时隐藏并清空 provider / model / reasoningEffort，只保存 `{ executor }`，切回 DSH 恢复；narrator 不提供 CLI 选项且校验拒绝；规则团队默认、规则 worker、WorkerCard / MemberCard 显示 `CLI: codex` / `CLI: agy`；旧宿主无 `options.executors` 时内置 Mock 回退；中英文案与校验消息成对；Mock 提示明确“仅模拟 CLI 调用，不会真实启动 Codex / agy”。
- **executor 契约**：配置 / 板 / Remote 的 CLI 路由 `{ executor: 'codex' | 'agy' }`；规则 worker 规范为扁平 `executor`（兼容输入 `route.executor` 并归一为扁平）；CLI 路由禁止混入 `provider` / `model` / `reasoningEffort`；未知 executor、大小写变体、narrator CLI 拒绝；缺省 / `null` / 空串 / `'dsh'` 归一为 DSH 且不写 `executor`，旧 DSH 路由输出字节不变；`resolveAutoAssignment`、`plan()`、`retire()` 透传 CLI 路由并标 `routeOrigin: 'explicit'`；`blockedModels` 不作用于 CLI；`options.executors` 返回 `codex` / `agy`（`available: true`、`mock: true`，标签 `Codex CLI（Mock）` / `agy CLI（Mock）`）；`saveConfig` 持久化 CLI 路由并拒绝非法值。
- **Mock 运行时与工具校验**：新增 `src/cli-mock.js`，进程内确定性 Mock（不 spawn、不联网、不登录、不读写工作区），`createCliMock().invoke(request, signal)` 返回带 `mock: true` 的结果对象，测试 / 预览可用 `WHALE_CLI_MOCK_RESULT`（success / fail / timeout / throw / invalid-json / schema-error / empty）与 `WHALE_CLI_MOCK_DELAY_MS`；worker / auditor 输出带 `[mock-cli][codex|agy]` 标识的 report，verifier 针对当前 pending 报告输出 pass review（`checks` 全 `not_run`，evidence / changes / notRun 明写模拟、未执行真实命令与未改文件）；`parseCliResult` 严格校验 schema 与板面一致性、拒绝歧义和 `post` 类型；runtime 的 CLI 分支（`route.executor`）使用成员状态 `waiting → working → waiting`，成功经真实 `board.report()` / `review()` 写板并沿用 deliver 唤醒，失败 / 超时 / 坏输出 / 旧 brief 暂停并写 `@system` notice、不伪造报告；取消 / stop / remove / close / dispose 中止并忽略迟到结果；重启后 CLI `working` 成员暂停不重试；拒绝对 CLI 成员私信 / 换模 / `isolated` / narrator；`proposalText` 显示 `CLI: codex (mock)` / `CLI: agy (mock)`；DSH 缺省路径不变。`swarm_assign` 接受并归一 CLI worker / verifier 路由、跳过 DSH 路由预检、混用 / 未知 / `isolated` 在写板前拒绝；`swarm_manage model` 拒绝 CLI 成员与切成 CLI；`index.js` Config schema 仅增加可选 `executor` 字段。
- **测试**：新增 `test/cli-config.test.mjs`、`test/cli-ui.test.mjs`、`test/cli-mock.test.mjs`、`test/runtime-cli.test.js`、`test/tools-cli.test.js`；合并线 `af69b7e` 实跑 `npm test` 637 tests / 608 pass / 0 fail / 29 skipped（既有真实 Edge opt-in 门控）、`npm run check` exit 0、`guard-shortcuts --base v1.0.3` GUARD PASS、定向 CLI 45/45 pass、验收者 8 文件 200/200 pass、仓库外真实模块合并冒烟 34/34 pass。README、TESTING、两份 CLI 文档同步；`package.json` / `package-lock.json` 升到 1.1.0。
- **边界（未实现）**：真实 `codex` / `agy` 子进程调用、真实登录 / 认证、权限三档设置与参数映射、外部 one-shot provider 注册、超时杀进程树 / Windows wrapper / agy exit0 部分输出、多轮 / 续聊 / 流式 / 会话恢复、真实宿主 apply / 真实 DSH 与 Edge 页面挂载均未实现或未验证；真实 CLI E2E（T-E2E-01…12）全部 blocked；本轮为 Mock 预览，不是真实 CLI 集成完成。

## 1.0.3 · 2026-12-30 · 正式版

**修复本轮代码评审确认的运行时、工具守卫、板与配置及客户端问题；空板协调者可在派工前用只读工具了解任务以写准简报。**

- **运行时 / 路由**：followup 轮次在异步路由预检结束后与提案路径共用同一组取消、开关、换轮与策略复检，已取消的 followup 不再开板；子会话的 aborted/interrupted turn/end 交由 `subagent/end` 统一决定重试或暂停（仅协调者与真实失败终态在此暂停），宿主重试的唤醒帖改为 `@system` 发布；`/swarm tell` 接受已启动的 auditor；`remove()` 对替补验收者继承的显式路由补授权校验（黑名单校验保持）；路由预检以 live adapter 的 `resolveCallConfig` 为准，DSH 模型目录只作参考、不再硬拦截目录外模型；用户取消时间戳只记录当前 active board 的会话，并在换轮、detach、close、dispose 时清理。
- **工具 / 接缝**：`isolated: true` 检查优先用 `getRegistration('enter_worktree')`，PTC root 下不再误判；程序入口判定兼容 `run_code` 与 `*_run_code`（如 `cua_run_code`），仅当直接工具目录非空且全部为程序入口时放行外层 `run_code`，原生 root、混合/空/异常目录与目录查询失败仍 fail closed；协调者额外拦下 `str_replace_editor`、`session_send_message` 与 `team_task_*`；无仓库轮次的 `no_repo_reason` 在 `swarm_assign` 校验通过后作为 `@system` 通知落板，`swarm_finish` 未重复提供时沿用；`resolveSeamRepo` 末档回退到会话仓库，共享 cwd 的多 worker 轮次不再误判无法推断仓库；seam reflog 改用 `\x1f` 分隔，提交信息含 `|` 时不再漏检 reset/amend。
- **空板只读规则（1.0.3，用户确认）**：active 板尚无 retained worker/auditor 时，协调者可先用 `read` / `glob` / `grep` / `read_image` 了解任务、写准 brief；读完仍必须 `swarm_assign` 派工，不得把只读当自己实现或回答的许可，写文件、改代码、shell、联网、构建/测试与 `enter_worktree` 等仍被拒绝。PTC 内层嵌套调用按真实工具名重入 guard：只读四个工具放行，工作工具仍拒。
- **板与配置**：`retire()` 生成的替补验收者 brief 保留原 worker 声明的 acceptance 命令与 verification/residualRisk 约束（未声明验收项时原文不变）；`ownsPath` 按 POSIX 语义折叠 `..`、`//`、`/./` 并把 `..` 钳制在仓根（归一到 `.` 时在冲突检查中覆盖所有路径）；规则自动分配只透传 board 认可的 `worker` / `auditor` 角色，规则中的 auditor 路由（`auditorRoute`）在开板前预检生效，自定义角色标签不进入 plan。
- **客户端**：`verify: 'self'` 时 coordinator 签收不再在 Web UI 被误报 unverified/unsigned；客户端新增与 `src/facts.js` 规则一致的 `reviewerRoleAllowed`/`isValidReviewer`，恢复票据与未签收报告只把缺失、已退出或无效的验收者视为未签收。
- **测试与文档**：新增/更新替补验收者简报、ownsPath、规则 auditor 路由、followup 复核、子会话中断结算、`/swarm tell` auditor、remove 替补路由授权、目录/预检、userCancels、工具守卫（空板只读、程序入口、`str_replace_editor`/`team_task_*`）、seam 回退与 reflog、`no_repo_reason`、客户端自验与验收者有效性的回归；README、TESTING.md、docs/ARCHITECTURE.zh.md 同步；`package.json` / `package-lock.json` 升到 1.0.3。

## 1.0.2 · 2026-12-29 · 正式版

**修复 PTC preset 下协调者空板守卫把 `run_code` 也拒绝导致的死锁：协调者现在能经 `run_code` 调用 `swarm_assign` 创建首位 worker，内层具体工作工具仍被同一守卫拒绝。**

- **根因与宿主语义**：PTC preset 的模型请求只声明 `run_code` 一个直接工具（`dsh-tool-registry-ptc` 的 `mountRoot()` 只暴露程序入口），`swarm_assign`/`swarm_board` 等只作为 `tools.*` 绑定在程序内调用。宿主 `ptc.ts` 为每个嵌套绑定调用构造 `input.name = 被调用的真实工具名`，并经自身的 `ToolExecutionPipeline.prepare()` 运行 `tools/pre-execute`、审批与 `ctx.tools.guard`（README.zh.md 亦写明「嵌套调用保留正常审批、guard…」）。1.0.1 的协调者守卫只放行 `swarm_*`/`timeline_*` 与少量元工具，空板时 `exec.name === 'run_code'` 被直接拒绝，代码根本不执行，`tools.swarm_assign` 永远到不了；一次真实诊断会话里 18 次 `run_code` 调用全部返回同一条 “There are no retained workers…” 错误。
- **修复**：`src/tools.js` 新增 `programEntryOnly(agent)`：仅当 `ctx.tools.getAll(agent)` 返回的直接工具目录恰好只有 `run_code` 一项（即 PTC 程序入口）时，空板协调者才放行外层 `run_code`；内层 `swarm_*`/`timeline_*`/meta 继续由原白名单放行，内层 read/grep/glob/web_search/web_fetch/bash/pwsh/niubash/write/edit/apply_patch/cua_run_code/enter_worktree 仍被拒并返回先 `swarm_assign` 的指引。有 worker 后旧契约不变（write/edit/apply_patch 仍拒，read/shell 可落地）；原生 root、混合目录、空目录、其他程序工具、目录查询抛错均 fail closed，继续拒绝 `run_code`；worker/verifier/auditor/narrator 行为不变。残余风险：`run_code` 本身仍能执行 JS 计算（PTC Node 运行时默认 `disableNodeApi: false`，文件/进程边界由宿主 sandbox 负责），因此只对「直接目录仅 `run_code`」的协调者放行，不向普通协调者开放；宿主内层工具调用仍逐个过 guard。
- **测试与文档**：`test/tool-visibility.test.js` 把原空板断言标注为 native root，并新增 PTC 空板回归：外层 `run_code` 放行、`ctx.tools.getAll(agent)` 被实际查询、内层 `swarm_assign`/`swarm_board`/`swarm_post`/`timeline_*`/meta 放行、内层具体工作工具全部被拒、内层 `swarm_assign` 真正执行创建 `@onboard`、派工后旧契约不变、worker/narrator 不变；另新增非 PTC、混合目录、空目录、其他程序工具、目录查询抛错、killed worker 的 fail-closed 回归。README、TESTING.md、docs/ARCHITECTURE.zh.md 同步说明 PTC 例外与宿主语义；package.json / package-lock.json 升到 1.0.2。

## 1.0.1 · 2026-12-29 · 正式版

**鲸群讨论板／成员页的子智能体头像改在右侧栏打开，不再替换当前主会话；@system 通知头像改用鲸群插件自己的小鲸鱼标志。**

- **右侧栏打开**：讨论板帖子头像、成员页成员卡与旧版网格头像（以及概览解读助理入口）统一走 `openChildSession` → 宿主的 `subagentchat` 资源（`dsh-resource://subagentchat/session/<child>?parent=<parent>&mode=continuable`，`sidebarRight.openResource`），worker / verifier / auditor / narrator 都在右侧栏打开对应子智能体会话，当前主会话与主视图保持不动；同一子会话再次点击由宿主按 kind + contentId 去重并聚焦已有标签，不重复开标签。协调者 / 监控者 / 用户头像保持静态不可点；未启动或已退出成员的 `aria-disabled` 与提示保持不变。
- **降级**：宿主没有 `subagentchat` 标签类型或 `openResource` 时沿用既有回退（`uiWorkspace.openSession` 到主视图），不伪造右侧栏成功；运行中子智能体列表原有「在主视图打开」按钮保留。
- **文案**：头像 tooltip/aria 中英文改为「在右侧栏打开 @{value} 的子智能体对话 / Open @{value}’s subagent chat in the right sidebar」，不再暗示会切走当前会话。
- **@system 头像**：系统通知（runtime 以 `from='system'` 发布的收尾 / 异常提醒）不再落入按名字哈希的模型立绘（此前是 MiMo）。`Avatar()` 新增 `role === 'system' || name === 'system'` 分支：显示与仓库 `icon.svg` 同源的鲸群小鲸鱼标志（`systemAvatarSvg`，七条路径与配色逐值取自 `icon.svg`，只去掉 DOM id 并整体缩放 0.82 居中留白），圆形容器沿用 user / monitor 的样式，tooltip/aria 为「系统通知（由鲸群插件发布） / System notification (posted by Whale Pod)」，不借用任何模型立绘、不发外部请求。`lib/avatar.js` 与 `lib/client.js` 内嵌区块经 `tools/sync-avatar.mjs` 同步；通用 `avatarSvg('system')` 仍保留原有按名字哈希的兼容语义，特判只在 Avatar 组件层生效。
- **测试与文档**：更新原先把 worker 固定为主视图的断言，新增讨论板 worker / 验收者 / 审计员头像点击走右侧栏且 `openSession` 零调用、协调者与用户头像保持不可点的回归；`test/avatar.test.mjs` 新增 system 头像与 `icon.svg` 七条路径 / 眼睛逐值一致、无位图 / 无外链、尺寸夹取的回归，`test/client.test.mjs` 新增 Avatar / DiscussionAvatar 对 name/role system 渲染鲸鱼且不受模型路由影响、中英文 tooltip/aria 与圆形容器样式的回归；README、TESTING.md 与 docs/ARCHITECTURE.zh.md 同步；`package.json` / `package-lock.json` 升到 1.0.1。`docs/DETAIL*.md` 未描述头像点击或结构头像行为，未改动；服务端与派工逻辑未改。

## 1.0.0 · 2026-12-29 · 正式版

**规则命中不再自动建队：显式 `/swarm` 与 Web 启动也改为只提供候选名单。**

- **取消手动入口的旧例外**：`/swarm <任务>`、`/swarm start <任务>`、Web 面板启动与常驻开关的自动路径现在共用同一契约——规则命中只把候选名单贴到讨论板（`result.mode = 'propose'`），不创建或启动任何 worker/verifier/auditor。由协调者在同一回合决策，并只能用 `swarm_assign` 创建/派发 worker；即使简单问题、状态查询或小任务也不得自己回答或动手。
- **手动入口仍完成交接**：`/swarm` 命令文本不会进入模型上下文，因此手动与 Web 入口命中规则时仍随插件 notice 交接触发目标、候选名单（成员、简报、路由）与「本回合必须 `swarm_assign` 派至少一个 worker」的要求；自动开关路径继续只写入系统提示 `roundNote`，不注入合成 user 消息。未命中或 `autoAssign: false` 仍开空板并强制协调者当回合派工，0.9.73 的全消息进入鲸群、无问句降级/短确认跳过与协调者工具守卫均不变。
- **路由预检不跳过**：规则中的显式 worker 路由、配置的 `verifierRoute`/`auditorRoute` 默认路由与 `narratorRoute` 仍在开板前校验授权、catalog 与 call config；非法/未授权路由仍在开板前报错、不留活动板或候选帖，协调者随后 `swarm_assign` 时仍会再校验。
- **命令与界面文案**：命令成功语与 Web 启动提示增加 `propose` 分支（明确「候选名单已贴到讨论板，由协调者本回合用 `swarm_assign` 派工」），设置页的自动匹配规则说明与启动面板说明改为只提案，不再写「直接按名单派工/开工」。
- **测试与文档**：更新原先断言手动 `/swarm` 命中规则自动建队的用例，新增 `/swarm`、`/swarm start`、Web 启动命中规则仅提案 + 候选名单帖 + 协调者交接回归，并保留路由预检、未命中空板、自动路径仅提案且不插 user 消息的覆盖；README、TESTING.md、docs/ARCHITECTURE.zh.md 与 8 个语种的 docs/DETAIL*.md 同步；`package.json` / `package-lock.json` 升到 1.0.0。`tools/release-check.mjs` 未改：其 Host rc 通道仍需显式提供 `DSH_RC_RUNTIME`（或 `--runtime`）才会运行，否则显式 SKIP 并标记宿主矩阵不完整。

## 0.9.73 · 2026-12-29 · 正式版

**解读助理头像按所选模型显示；鲸群开关开启后每条直接消息都进入鲸群流程；协调者只分配、不亲自动手。**

- **解读助理头像**：概览等处的解读助理头像按成员实际路由（配置的 `narratorRoute` 或继承协调者回退）选择模型形象，不再退到 Claude/固定形象。
- **鲸群常驻开关 = 每条直接消息都等同 `/swarm`**：去掉短确认（「继续」「好的」等）跳过与自动路径的问句降级（问号/吗/呢）；无活跃轮次时提问、短回复都会开班并参与规则匹配。自动路径命中规则仍只**提案**——把候选名单贴到板上（`result.mode = 'propose'`），不自动创建或启动 worker；`proposalText` 与 `roundNote` 明确要求协调者当回合用 `swarm_assign` 派至少一个 worker，即使简单问题/小任务也不得自己回答或动手，可调整候选、brief、owns 与 acceptance。未命中或 `autoAssign: false` 时仍开班（协调者 + 监控者），`roundNote` 写明本条消息必须由 worker 处理、必须立即 `swarm_assign`。自动轮次仍不插入合成 user 消息；活跃轮次复用现有 board；关闭开关只影响后续消息。
- **协调者只分配、不亲自动手**：`coordinatorPolicy` 与 mode 系统提示明确每条直接用户请求——无论简单提问、查资料/状态、小改动还是短追问——都必须先通过 `swarm_assign` 交给 worker；协调者不得凭自己的知识直接回答实质问题，也不得自己读文件/搜索/写代码/改文件/跑命令/跑测试来代替 worker；可以读板/报告、判断证据、拆解派工、协调、汇报解释，以及按协议落地已验证的提交/合并/发布/安装（保留无独立 verifier 时合并线冒烟自验的窄例外）。工具层守卫：active board 的协调者在尚无 retained worker/auditor 时只允许 `swarm_*`/`timeline_*` 与少量元工具（`ask_user_question`/`present`/`list_subagent_models`/`list_agents`/goal 工具），其余调用一律拒绝并指引先 `swarm_assign`；有 worker 后仍拒绝 `write`/`edit`/`apply_patch`，shell 保留给落地/提交/发布；worker/verifier/auditor/narrator 不受影响。
- **测试与文档**：新增/更新开关触发、提案与强制派工、问句匹配、提示词与协调者守卫回归；README、TESTING.md 与 docs/ARCHITECTURE.zh.md 同步；`package.json` / `package-lock.json` 升到 0.9.73。

## 0.9.72 · 2026-12-28 · 正式版

**角色默认模型与推理强度可配置；验收按交付物分组、最终审计不重复全量验证；验收证据卡改为简短人话摘要。**

- **角色默认模型 / 推理强度**：配置顶层新增可选 `narratorRoute`（解读助理）、`verifierRoute`（验收者）、`auditorRoute`（审计者），每项为 `{ provider, model, reasoningEffort? }`，在鲸群设置里可分别选择模型与推理强度。留空（缺省、空对象、空串或 provider/model 都空）视为未设置并从规范化配置省略，沿用既有默认（verifier 与 auditor 继续走 DSH 默认子代理模型或继承协调者，不额外指定路由；narrator 未设置时不带路由，沿用既有继承启动）；显式 `verifier_route` 或成员 `route` 优先于配置默认值。配置默认路由按显式路由校验宿主允许列表与 `blockedModels`；配置的 `narratorRoute` 非法/未授权时明确报错或暂停，绝不静默改用另一个模型。配置改动只影响之后创建的成员或新一轮，旧配置完全兼容。
- **验证分工**：协调者按一个连贯交付物或一组共享风险配验收者，不默认每个 worker 单独配一个；工具已让一名 verifier 最多覆盖同组 4 名相关 worker，只有工作确实相互独立或风险需要时才拆组，验收者只核对该组报告所依赖的主张与接缝、不重做整份改动。最终 auditor 是合并 / 发布门槛，不是第二次全量验证：只在发布/上传、闭合跨模块接缝或需要合并结果的新独立证据时启用，并要求它利用已有 verifier 证据，只复核发布级 / 合并线风险与未解决缺口。既有的独立验证、发布前审计、无独立验收者时的自验窄例外与收队门禁保持不变。
- **验收证据摘要**：验收证据卡改为简短、能直接看懂的人话摘要；完整命令、输出与逐条核验仍保留在报告与验收帖里，可按帖号查看。
- 测试与文档：新增配置规范化/校验、角色路由优先级、narrator 启动/恢复/授权/黑名单、Remote 保存合并等回归；README、TESTING.md 与 docs/ARCHITECTURE.zh.md 同步；`package.json` / `package-lock.json` 升到 0.9.72。

## 0.9.71 · 2026-12-28 · 正式版

**协调者只派工、判断、协调并向用户汇报解释；worker/verifier 沟通纪律对齐 Google Antigravity 协作提示词的可借鉴做法。**

- **协调者 charter（`src/tools.js` 的 coordinatorPolicy）**：用户只和协调者沟通；协调者不亲自实现/修改代码或文件、写测试或文档、调研、跑构建/测试/发布/上传、修评审问题，这些通过 `swarm_assign` 分派；读板/读报告/判断/快速只读查阅仍是职责；不因「自己更快」动手，无合适 worker 就拆人/补派/改派，确实无法委派则如实告知并记录阻塞。保留既有验收/收队门禁（含无独立验收员时合并线冒烟自验、共享目录提交协议，以及所有既有断言）。新增：进展随时用平实中文汇报（在做什么、刚发生什么、卡在谁、下一步），解释术语/检查含义/通过或打回原因/证据/风险，不贴日志黑话；板上未记录必须说「板上未记录，无法判断」，不从「通过」反推检查；用户追问先读板，需要新查证或改动就派工。
- **brief 与沟通纪律**：brief 公开且是全新 worker 的全部起点——写清产出、owns 与禁区、可执行验收标准（绝对仓库路径、期望输出、必要时 commit/HEAD）、约束和真实可用工具；只指真实存在的文件/工具；一交付物一 owner、一文件一 owner；不派空/重复/无决策作用的侦察兵；改派引用帖号 #N 不重贴原文。`@name` 是唤醒门铃不是抄送，只 @ 下一步要行动的人；`@all`/`@workers` 只用于全员需知的规则/接口/计划变更而非进度；要求结果而非状态、不寒暄确认；peer 直接交接，仅最终交付/阻塞/需决策时 @coordinator。全员等待而工作未完成时协调者主动给下一步；monitor 提醒读帖即办、不在板上回复 monitor；不给只读解读助理 @assistant 派活/改派/验收。
- **worker/verifier 提示词**：worker 发结果不发状态、不寒暄/确认、引用帖号不重贴、权限或策略拒绝不换壳重试并报告阻塞继续能做的；verifier 永不编辑产品文件或自己修缺陷，缺陷给作者/协调者带 file:line + 观察行为 vs 期望行为，相关缺陷可合并成批引用帖号，修复后重跑结论依赖的检查并记录实际结果。
- **只落提示词契约**：不新增频道/分叉/等待工具/定时 monitor 等鲸群没有的机制，不改 tool schema、runtime、UI；`docs/google/` 仅作参考材料，不纳入版本库。
- **测试与文档**：`test/verifier-brief.test.mjs` 新增 6 条回归锁定协调者 charter、进展汇报解释、brief 质量、沟通监督、worker 与 verifier 纪律；README 角色表与「协调者怎么工作」、TESTING.md 人工验收提示、ARCHITECTURE.zh.md 提示词段落同步。版本 0.9.70 → 0.9.71。`npm run check` 通过；`npm test` 520 条（491 pass / 29 skipped / 0 fail）；`npm run test:browser` 真实 Edge 43 条全过（BROWSER: PASS）。

## 0.9.70 · 2026-12-28 · 正式版

**结构化验收证据 + 一等只读「解读助理」：把「做了、测了、过了」变成可核对的清单和能追问的对话对象。**

用户看讨论板只看到「做了，测了，过了」，不知道测了什么、有什么证据。本版分两阶段落地产品决定：先补确定性证据，再加只读转述角色。

- **阶段 1 · 结构化证据与证据卡**：`swarm_report` 新增可选 `changes`（改动/提交摘要）、`checks`（每条 `{ command, result: pass|fail|not_run, output?, evidenceRef? }`）与 `notRun`（未执行项及原因）；`swarm_review` 的 `verification` 改为必填数组，每条 `{ claim, method: rerun|inspect, command?, observed, outcome: confirmed|refuted|unverified }`，**`pass` 至少需要一条 `confirmed`**，缺数组、空数组、非法枚举与空字段都被拒绝。结构化字段同时进 fact 与报告/验收原帖正文（`Changes:` / `Checks:` / `Verification:` 段落），讨论板原文即可看出测了什么。验收者简报与角色提示同步要求逐条记录独立核验，worker 提示要求尽量填结构化自测。
- **阶段 1 · 客户端证据卡**：概览与讨论板新增「验收证据」卡（`EvidenceCards`，类名 `agy-evidence-card/section`）：对每个未退出 worker/auditor 显示身份+状态、简报验收项（`acceptance` 的 command→expect）、报告的 changes/每条 checks（结果徽标中英文「通过/失败/未运行」+命令+输出/证据位置）、notRun、独立核验每条（claim/method/command/observed/outcome）与 residualRisk。规则：**只展示板上记录，空项一律「未记录/未核实」，绝不从「通过」反推任何检查**；审计员无 review 时注明「审计员不另配独立复核」。旧板缺字段正常渲染「未记录」，i18n zh/en 齐全（parity 用例扩展 `role/evidence.*` 动态键组）。
- **阶段 2 · 解读助理角色**：`memberSchema` role 枚举增加 `narrator`；配置 `narrator`（`index.js` Config schema 默认 true；`normalizeConfig` 缺省关闭以保护直接构造 runtime 的旧测试；设置页新增「启用解读助理」开关 zh/en）。`runtime.open()` 在 openBoard 后按配置自动加入固定名 `@assistant`（displayName 解读助理，`assistant` 进保留别名），不经 plan/swarm_assign、不占 maxWorkersPerRound、无简报/报告/验收义务。
- **阶段 2 · 生命周期与会计**：narrator 绝不进入交付统计：`isChild`/`liveChild`/`busy`/`deferCoordinatorDelivery`/finish 门禁/验收单/overview 统计（本地 `boardStats` 与成员页均不含）保持只算 worker/auditor；空轮 TTL 不因它保活；监控者只按交付成员判定。但它有真实子会话：收队/停止随轮取消（interrupt）、重启恢复（`resumeAfterRestart`）、`canResume/recoverMember` 均包含；`drain` 首次启动传 `agentPreset: 'whale-assistant'`，preset 不可用即暂停、不回退继承父会话工具（DSH 0.3 之前的宿主无此能力，注释已说明）。**暂停后可被新触发帖重新唤醒**：`change()` 的解除暂停规则对 narrator 改按触发帖（简报/报告/验收/退休通知/@assistant，与 `pendingForMember` 共用同一 `narratorTrigger` 判定）而非按帖内点名——否则一次暂停（preset 启动失败、宿主中断耗尽）会让它永久哑掉；非触发帖仍不打扰。成员页 `MemberBlock` 同样放行 narrator：暂停/待投递状态与「恢复发送」按钮对它可见可点（评审 #6 打回的两处缺口）。
- **阶段 2 · 增量播报与只读硬约束**：`pendingForMember` 对 narrator 特判——返回 cursor 之后直到最后一个触发帖（brief/report/review/退休通知/显式 @assistant）的全部帖子（含中间普通帖），没有触发帖时普通闲聊不唤醒；每次 turn 合批消费。双门：`swarm_board` 之外的六个鲸群工具对 narrator 全部不可见；`ctx.tools.guard` 再拒绝它对任何其他工具（含原生读写/终端/委派）的调用。系统提示 narrator 分支写明只读契约、引用帖号、「讨论板上未记录，无法判断」、禁止由「通过」反推。`cordis.patch.yml` 新增 `preset-whale-assistant` 声明（只挂 `@deepseek-ai/dsh-persona`，`complete: true`、`includeRuntimeContext: false`，无任何工具插件）。
- **客户端入口**：概览在存在 narrator 时显示独立 `agy-assistant-card`（头像/「解读助理」/状态 +「打开解读助理对话 / Open interpreter conversation」按钮，调 `openMemberSession` 打开其子会话）；成员页头像与讨论板头像允许打开 narrator 对话；`canDirect/canRevise/canRemove`、关系图、并行分工均不含它。
- **兼容性**：新旧字段全为可选、挂在 v1 事件外壳内；旧板（report 无 changes/checks、review 无 verification）照常回放并允许 `finish`；`review` 缺 `verification` 的历史签收不影响既有门禁（residualRisk 门禁保留）。`--print-schema`（tools/acceptance.mjs）同步 role 枚举与 fact 描述。
- 测试同步与新增：所有 `review()` 调用点补 verification；新增报告/签收结构化字段校验与持久化、pass 缺 confirmed 拒绝、旧板回放不卡死；narrator 自动加入/不占上限/agentPreset/finish 不阻塞/触发帖合批/@assistant 唤醒/不保活空轮/收队取消/重启恢复/启动失败暂停/**暂停后触发帖唤醒（普通帖不打扰、worker 原名规则不外溢）**/**暂停块与恢复按钮**；narrator 工具可见性与 guard 拒绝；cordis.patch.yml 只读 preset 声明；证据卡新旧板渲染、助理入口、设置开关、`boardStats` 排除、i18n parity；预览头像指标改为时间线作用域（`timelineAvatars`），证据卡头像不再稀释「每帖一头像」的断言。`npm run check` 通过；`npm test` 514 条（485 pass / 29 skipped / 0 fail）；`npm run test:browser` 真实 Edge 43 条全部通过（BROWSER: PASS）。已知局限：收队后的最终一条帖子若再无触发帖，narrator 不会被单独唤醒（收尾说明由协调者/用户直接阅读）；旧版 UI 保存的配置不含 `narrator` 时按关闭处理，需在设置里重新打开；未在真实 DSH Host 端到端实跑 narrator 子会话（preset 挂载/agentPreset/guard 为源码与单测核对）。

## 0.9.69 · 2026-12-28 · 正式版

**移除右键会话菜单重复的「讨论板」项，只保留「鲸群概览」。**

- 0.9.68 从会话行移除重复的「讨论板」图标按钮后，右键会话的「…」菜单仍同时有「鲸群概览 / 鲸群讨论板」两项。本版再删除 `sidebar.workspaces.session.menu.item` 的 `agy-swarm-messages` 项，只保留 `agy-swarm-overview`（order 300，点击打开 overview）；`sidebar.workspaces.session.row.action` 保持不变，仍只注册 `agy-swarm-overview`（order 300）。行入口与右键菜单现在一致，都只有「鲸群概览」。
- 右侧栏「鲸群」页签本身、`sidebar.right.pane.tab` 正文与内部四页签不变，讨论板仍从右侧栏「鲸群」标签内部进入；`SidebarAction`、`SidebarMenuAction`、CSS 与 `sidebar.open.overview` / `sidebar.open.messages` 文案保留。
- 配置 schema、存储键、projection 与 remote 协议未改动；版本 0.9.68 → 0.9.69。
- 测试同步：右栏服务齐备时注册数 10→9（无右栏服务时基础数仍为 6）；会话行与菜单都断言只存在 `agy-swarm-overview`（order 300、locale `dsh-whale-pod`、inject 打开 `overview`）并反向断言无 `agy-swarm-messages`；重试取消、冷会话、延迟成功、延迟服务与样式单例用例改用菜单 overview，延迟成功用例额外断言事件 tab 为 `overview`；源码回归断言菜单为单条注册、不是 for 循环双项。`npm run check` 通过（node --check ×4、metadata、sync-wire、sync-avatar）；`npm test` 482 条（453 pass / 29 skipped / 0 fail）；`npm run test:browser` 真实 Edge 43 条全过（BROWSER: PASS）。

## 0.9.68 · 2026-12-28 · 正式版

**移除会话行重复的「讨论板」图标按钮。**

- 用户反馈会话列表行上鲸群的两个图标按钮功能重复：现在 `sidebar.workspaces.session.row.action` 只注册「鲸群概览」一项（`agy-swarm-overview`，order 300），删除重复的「鲸群讨论板」行内按钮；右侧栏「鲸群」页签正文与 `sidebar.right.pane.tab` 正文插槽不变。
- 「…」菜单仍保留「鲸群概览 / 鲸群讨论板」两项（`sidebar.workspaces.session.menu.item`，`agy-swarm-overview` order 300 / `agy-swarm-messages` order 310）；`SidebarAction`、`SidebarMenuAction`、CSS 与 i18n 字符串（`sidebar.open.messages` 仍供菜单使用）都保留。
- 配置 schema、存储键、projection 与 remote 协议未改动；版本 0.9.67 → 0.9.68。
- 测试同步：右栏服务齐备时注册数 11→10（无右栏服务时基础数仍为 6）；会话行断言只存在 `agy-swarm-overview` 并反向断言无 `agy-swarm-messages`，菜单两项的 id/order/locale 与点击行为不变；重试取消、冷会话、延迟服务与样式单例用例改用仍存在的入口；新增源码回归断言 `row.action` 只注册 overview。`npm test` 482 条（453 pass / 29 skipped / 0 fail），`npm run test:browser` 真实 Edge 43 条全过。

## 0.9.67 · 2026-12-27 · 正式版

**设置入口迁入插件页：`插件 → 鲸群 → 设置`（插件页默认「设置」页签）。**

- Client 不再注册 `settings.section` / `settings.section.icon`，全局设置侧栏不再有「鲸群」入口；改为注册 `plugins.bundle.config`，以 npm 包名 `@tigaly/dsh-whale-pod` 为 key、locale 为插件命名空间 `dsh-whale-pod`，组件仍是同一个 `SettingsPage`。
- `package.json` 的 `dsh.client.inject` 新增 `@deepseek-ai/dsh-client-ui-plugin-manager`，保留 `@deepseek-ai/dsh-client-ui-conversation` 与 `@deepseek-ai/dsh-api-remotes`。
- `SettingsPage` 删除自带的整页标题与简介（`.agy-settings-head` 及其中的 `agy-settings-title` / `agy-settings-intro`），改由插件页 hero 提供标题与描述；所有卡片、字段、校验、保存条、dirty 草稿恢复与保存后焦点逻辑保持不变。删除只服务旧图标的 `SettingsIcon`，并清理不再引用的 `settings.title` / `settings.intro` / `settings.tab` 文案键。
- 测试同步：无右栏服务时注册数 7→6、右栏服务齐备时 12→11；验证 `plugins.bundle.config` 的 key/locale/组件并反向断言无 `settings.section` / `settings.section.icon` 注册与源码残留；新增 package.json inject 用例；设置页渲染用例断言树中不再有重复页头，同时全局开关与建队器仍在。测试 481→**482**（`npm run test:browser` 真实 Edge 43 条全过）。
- 配置 schema、存储键、remote 协议与 Host 端逻辑均未改动；版本 0.9.66 → 0.9.67。

## 0.9.66 · 2026-12-27 · 正式版

**适配 DSH 0.4.0-rc.1：`engines.dsh` 放宽为 `^0.3.0-rc.1 || ^0.4.0-rc.1`。**

- 旧范围 `^0.3.0-rc.1` 的上界只到 `0.4.0-0`，0.4.0-rc.1 会被版本门拒载（整包不加载）。新范围同时接受 0.3.0-rc.*、0.4.0-rc.1 及 0.4.x 正式版。
- 对照 0.4.0-rc.1 的升级指南（v0.4.0-alpha.1 / alpha.2 / alpha.3）逐项核对：鲸群没有用到被改动的宿主接口；`@deepseek-ai/dsh-llm` 只从包根导入 `createUserMessage` 函数（alpha.3 只动 TS 的 `declare module` 类型合并，函数导入不变）。
- README 的宿主版本对照表补 0.4.x 行。无代码行为变化；测试 481。
## 0.9.65 · 2026-12-26 · 正式版

**新增 `auditor` 角色：发版验收类 worker 不再需要 verifier 签字**。

- `swarm_assign` 的 worker 项可以写 `role: 'auditor'`（默认 `worker`）。审计员是一种 worker：有自己的 brief、能 `swarm_report`，但
  - 不会为它自动创建 verifier（`plan()` 不把它算进分组），`reviewer` 指向 coordinator；
  - 不能对它 `swarm_review`（只有 worker 的报告可被签收）；
  - `swarm_finish` 不以 `currentPass` 要求它：只要报告已经落板（对应当前 brief）即可收尾；**没交报告仍被拦**（`Acceptance report pending`）。
- 混合批次（worker + auditor）时 verifier 只为 worker 分组创建，worker 仍须走完 pass。
- runtime / delivery / tools / facts / remote / 客户端 UI（成员卡、关系图、概览、handoff、验收单 CLI）都把 auditor 当交付者处理；`@workers` 提及仍只匹配 worker 角色。
- 文档：README 角色表、`docs/ARCHITECTURE.zh.md`、`$DSH_HOME/AGENTS.md` 第六节第 2 步同步（发版验收者用 `role: 'auditor'` 派）。
- 验收后补漏（首轮验收不通过）：① `runtime.isChild` 缺 auditor 行为用例（变异存活：auditor 轮会被空轮 TTL 当「无成员」收尾、stop 时不置 killed）→ 新增 runtime 用例；② 客户端 5 处角色门漏改 → 补上：运行浮坞 `runningDockState`、打开子会话/头像可点、成员卡「发消息」「移除」按钮、私信收件人、成员卡 `DeliveryChain`；③ 审计员不适用 `pass` 的 verdict 标签（改用 `verdict.audited`「验收报告已提交」/`Report filed`）、英文 noTarget 文案补 auditor；④ `tools.js` 协调者策略补 auditor 例外。

测试 476 → **481**（board 3 条 + runtime 2 条）。

## 0.9.64 · 2026-12-25 · 正式版

**空轮不再永远挂着**（用户反馈：在 A 会话「停止本轮」后，B 会话的协作看起来仍未停止）。

排查结论：停止本身没问题（按会话隔离），问题是 **12-21 自动开的一轮从没派过工、也没被关闭**。历史上 `open()` 对停摆的旧轮只「替换」不打终态，空轮也没有任何超时，因此会以 `active` 一直显示「进行中」。

- **空轮自动收尾**：一轮若没有任何还在场的 worker/verifier（从没派过工，或成员都被退掉了），协调者空闲超过 TTL（默认 10 分钟，可用 `rt.emptyRoundTtlMs` 调小作测试）后自动写 `phase: 'stopped'` 并留一条「本轮没有在跑的成员，已自动收尾」说明。有人在场（`change()` 看到活着的 worker）会撤表，协调者重新 running 也会撤表；重启后 `restore()` 会为仍然空转的轮重新装表，所以升级后旧僵尸轮也会自己消失。
- **替换旧轮时显式关闭**：`open()` 让位给新一轮时，把被替换的 idle active 旧板写成 `stopped`（附「被新一轮替换」说明），不再只 warn 一行就替换。

测试 472 → **476**（新增：替换旧轮写 stopped、空轮自动收尾、派工撤表、退员后成空轮也会收尾）。

## 0.9.63 · 2026-12-25 · 正式版

**清理 0.9.62 验收留下的过期文案**（R1 / R2，无行为变化）：

- `TESTING.md` 人工验收第 7 步改为：会话顶部不再有「鲸群」页签，改从会话行入口或右侧栏的「鲸群」标签打开面板。
- `lib/client.js` 的几条注释不再以「主区视图」描述已不再挂载的 SessionPage 分支；`test/whale-ui.test.mjs` 一条注释同步。

测试 472（纯注释/文档改动）。

## 0.9.62 · 2026-12-24 · 正式版

**去掉会话顶部的「鲸群」页签**（`conversation.view` / id `agy-swarm`）：右侧栏的「鲸群」标签已经够用，主区那一页是重复入口。入口只保留右侧栏标签与会话行/菜单入口。

- 删除 `slots.inject('conversation.view', …)` 注册；`SessionPage` 仍供右侧栏正文使用（`sidePanel` 形态）。
- 顺带删除 `writeConversationViewPreference()` —— 右栏打开失败时原先把会话的 View 偏好写向 `agy-swarm`，没有那个页签后这个偏好会把下次进入会话带到空视图。现在失败只广播 `agy-swarm:fallback` + 行内提示，不改 View 偏好。
- 测试随行为更新：注册数 8→7 / 13→12、删掉偏好写入用例、新增"移除"断言（无 `conversation.view` 注册、无偏好写入）；`docs/ARCHITECTURE.zh.md` 同步。
- 文案清理（验收 D1/D2/D3）：右侧栏打开失败的提示不再叫用户去点已删除的「鲸群」页签（中英文都改）；README 与 8 篇 DETAIL 不再说「会话顶部/会话页签」；代码注释与一个测试名里的旧说法一并改掉，并加断言锁住这两句提示文案。

测试 472（删 1 条旧偏好用例、加 1 条移除断言用例）。

## 0.9.61 · 2026-12-24 · 正式版

**重启之后，被中断的 worker 会自动接上**。

- **重启留下的两种残局**：宿主关机时在跑的成员要么还停在 `working`（结束边没来得及来），要么被记成 `paused`、`fault: 'aborted'`（关机 `turn/end` 的 `disposed` 被通用分支记成了 `aborted`）。此前 `restore()` 只把 `working` 翻成 `waiting` 再 `deliver()`——但它们的 outbox 早就消费完（cursor 到位），没有待投递 → 永远静默等待；`paused` 的更不会动（`pending()` 对 paused 返回 `[]`，除非有人点名）。
- **现在 `restore()` 调 `resumeAfterRestart()`**：对 `working`（agent 已不在 running）或 `paused + fault:'aborted'` 的 worker/verifier，置回 `waiting` 并补一条定向唤醒 post。
- **预算跨重启有效**：计数不放在进程内存（重启即清零、崩溃循环会无限重试），而是数看板上已为该成员记过的 `interrupted by the Host` 公告；每次重启重试记一条带 `(n/10)` 的公告，第 11 次直接 `host-cancelled ×11` 停住。
- **不碰** `user-cancelled` 与真实错误（`RATE_LIMIT…` / `TIMEOUT…` / `AUTH…`）的 paused —— 那些是刻意的停止或真实失败。
- 协调者自己不受影响：下一次 `running` 时 `agentStatus` 会把 lead 从 paused 恢复成 working。

测试 468 → **472**（新增：restart 留下的 working 被重新武装、paused+aborted 被重新武装、user-cancelled 与真实失败不被重新武装、预算记在看板上跨重启有效）。

## 0.9.60 · 2026-12-24 · 正式版

**收窄「用户取消」的 15 秒窗口**（独立验收 N1 的最后三条）。

- **只给 `aborted` 改标**：之前通用 `turn/end` 分支对任何 kind（`error` / `blocked` / `max-tokens` …）只要窗口内命中 `cancelledByUser` 就写成 `user-cancelled` —— 用户取消某人后 15 秒内另一成员的无关错误会被改标，掩盖真实失败原因。现在只有 `reason.kind === 'aborted'` 才改写，其余保留自己的 `detail`。
- **窗口有下界**：`at < cancelledAt` 的边不算用户取消（取消之前刚发生的 end 不再被晚到的记录改标）；过期的条目查询时清掉。
- **一次性消费**：`onEnd` 改用 `consumeUserCancel()`，判完即删；同一窗口内该成员的再次中断按宿主中断续跑。`turn/end` 的通用暂停分支只读不消费 —— 随后到达的 `subagent/end` 还要靠这条记录决定「不续跑」。
- **root 戳不消费**：root Session 上的戳属于它停掉的所有成员，第一个结算的成员不能把它取走；只有成员自己的戳是一次性的。修掉「root 级取消 + 两个以上成员时只有第一个被暂停」的回归（验收 D1）。
- **下界用事件时间**：`turn/end` 的 `event.time` 现在同时用作取消戳与比对时刻（`onEnd` 的 `SubagentRunEndInfo` 没有时间戳，只能用处理时刻——注释已写明）。

测试 463 → **468**（新增：只给 aborted 改标、窗口下界、消费后不再当用户取消、root 戳两个成员都被暂停、事件时间早于取消戳不改标）。

## 0.9.59 · 2026-12-24 · 正式版

**修回 0.9.58 把插件加载弄挂的问题**：装 0.9.58 并重启后，鲸群插件在宿主里 `fiberPhase: failed`、诊断 `Invalid effect`，所有鲸群工具消失（会话里只剩核心工具）。

- **根因**：0.9.58 为了让测试拿到 runtime，在 `index.js` 的 `apply()` 末尾写了 `return { runtime: rt }`。Cordis 会把 apply 的返回值当作 effect 校验，`{ runtime }` 不合法，整个插件加载失败。
- **为什么没拦住**：463 项测试全绿、发版闸门全绿——测试里的 harness 不跑 Cordis 的 effect 校验。只有真机重启加载才暴露。
- **修法**：`apply()` 不返回值；观察面改为 `ctx.__agySwarmRuntime = rt`，测试从 `f.ctx.__agySwarmRuntime` 取。
- **新增守卫**：第一条 apply 测试断言 `await apply(...) === undefined`，并写明原因（返回值会被当 effect）。
- **新增坑位**（`docs/RELEASE-VERIFY.md`）：发版后必须确认插件在宿主里真的加载了——`plugin_manager list_plugins` 查该条目的 `fiberPhase` 是否为 `active`，`failed` 时看 `diagnostic`。单元测试绿不等于插件能加载。

测试 463（不变，新增 1 条断言）。

## 0.9.58 · 2026-12-24 · 正式版

**用户直接停止某个成员时，那个成员会被暂停而不是自动续跑。**

**怎么做到的**（0.9.57 里这是已知限制）

- 宿主的 `subagent/end` 只给一个 `stopReason: 'aborted'`，把多种情况压成同一个值，插件分不开。
- 但宿主在 `turn/end` 里分得开：`AgentCancelCause = user | parent | hook | disposed`。被用户停止的那个 Session，它自己的 `turn/end` 就是 `aborted + reason.kind === 'user'`。
- 插件本来就订阅 `session/event`，现在多一个分支：看到 `turn/end` 且取消原因是 `user`，把**那个 Session** 记进 15 秒窗口（`USER_CANCEL_WINDOW_MS`）。`onEnd` 命中窗口（成员自己的会话 id 或 root 的会话 id）就**暂停该成员（fault: `user-cancelled`）、不补唤醒 post、不消耗重试预算**；窗口外照旧按宿主中断续跑。
- 这个分支**不提前 return**：原有的通用 `turn/end` 分支仍要把该会话对应的成员暂停掉（0.9.58 的初版在这里写错，会把暂停路径短路掉）。
- **暂停原因由先到的那个分支写对**：真实顺序是先提交 `turn/end`（通用分支暂停成员）、后到 `subagent/end`（`onEnd`）。`pause()` 对已暂停成员是幂等的，所以通用分支自己也查一次 `cancelledByUser`，命中就写 `user-cancelled`——否则公告会写成 `paused: aborted`。

**范围要说清楚**：在真机上，**停协调者不会连带取消子代理**——宿主只对 root 执行 `cancel({kind:'user'})`。所以这条修复真正生效的是「用户直接停某个成员」；root 会话 id 的检查只是留给宿主将来改变行为时的安全网，今天它不会命中。

**真机数据**（1310 个会话文件、5975 条 `turn/end`）

```
外层 kind   completed 5271 · aborted 398 · error 156 · interrupted 133 · max-tokens 17
aborted 的取消原因   parent 298 · user 56 · disposed 44 · hook 0
```

`user` 真实存在（56 条，分布在 26 个会话），全部出现在 root 会话；`parent` 出现在子会话。另外查了「被 abort 的子会话能否再被唤醒」：298 条 `parent` 取消的 turn 分布在 **283 个子会话**，其中 **54 条 turn（50 个会话）在此之后又起了新 turn**（`disposed` 20 条里 13 条）——0.9.57 的续跑路径在真机上成立。

**顺手清掉** 0.9.57 遗留的死代码 `exists()`（`tools/require-acceptance.mjs`，`canonical()` 重构后已无调用点）。

测试 457 → **463**（新增：用户取消后暂停且不重投、窗口外的旧取消仍会续跑并真的重投、直接停成员也能识别、接线只对 `user` 取消生效、以及 `turn/end` 单独到达时就已经把成员按 `user-cancelled` 暂停）。

## 0.9.57 · 2026-12-24 · 正式版

**宿主中断后的自动续跑真正生效**，并修掉 0.9.56 里三处名不副实的地方；同时新增发版前的独立验收闸门。

**0.9.56 的问题（被独立验收抓出来）**

- **只改状态，没有真续跑**：中断分支只把成员置 `waiting`，而 `deliver()` 只调度 outbox 非空的成员。被取消的那次工作，成员早把简报消费完（cursor 已到位），于是永远静默 `waiting`——"retrying up to 10×" 是空头支票，预算也到不了第 11 次。
- **重复 end 重复计数**：epoch 在第一次 end 就删掉，同一 run 的重复 end 会再花一次预算。
- **计数漏清**：`pause()`、`cancelMember()`、`remove()`、`close()` 都不清 `interrupts`，成员在"中断 N 次 → 失败暂停 → 被唤醒"之后，下次中断的计数从 N+1 开始，可能被过早暂停。

**修法**

- 中断时若 outbox 为空，补一条**定向唤醒 post**（和手动 resume 走同一条路，`recoverMember` 的既有做法），由投递层把它真正发出去；outbox 本来就有积压时不重复补。
- 用 `settledRuns`（成员 id → 最近结束的 runId）挡掉同一 run 的重复 end。
- `pause()` 与 `cancelMember()`（`remove`/`close` 都经过它）清掉计数。

**发版闸门**

- `tools/require-acceptance.mjs`：只认 `.git/accept/<sha>.json`。默认/`--release` 校验 HEAD **且要求工作树干净**（npm 打包的是工作树）；`--pre-push` 校验本次推送的每个 ref，删除远端 ref 不拦；`--record` 必须带 `--by`。
- `.git/hooks/pre-push`：**失败关闭**——脚本缺失就拒绝推送，不再静默放行；`npm run install:hooks` 安装（`.git/hooks` 不进版本库）。
- `package.json` 的 `prepublishOnly` 走同一闸门。
- `docs/RELEASE-VERIFY.md` 把踩过的坑写成检查项：行尾符被改、绝对路径过期、图标按包+版本缓存、预览快照与版本号耦合、npm 传播延迟、profile 来源、装盘副本逐字节比对。

**行尾符**：0.9.56 把 `src/runtime.js` 与 `test/runtime.test.js` 写成了 CRLF（仓库其余一律 LF），已在 39a8e33 还原；本版 tarball 与仓库源码一致。

测试 448 → **457** 项（新增：中断后真的重新投递、重复 end 不重复计数、闸门要求 `--by`、脏工作树拦住发布）。

## 0.9.56 · 2026-12-24 · 正式版

**被宿主取消不再等于成员失败**：子代理被中止后自动续跑，不再一律暂停。

- **现象**：网关抖动时 DSH 的模型流会长时间无数据（日志里是 `pi-ai stream idle timeout after 300000ms`），宿主因此取消在跑的子会话，`turn/end` 报 `aborted`（内层原因 `parent`）。插件在 `onEnd` 里只认 `completed`，其余一律 `pause`，于是成员被标成 `paused: aborted` 并贴公告——尽管它一步都没走错，只是被殃及。
- **修改**：`stopReason` 命中 `aborted / cancelled / canceled / interrupted / timeout` 时按宿主中断处理——成员回到 `waiting`、清空 `fault`，由已有的 `setImmediate(deliver)` 把待办续上；连续中断 10 次以内都这样重试，第 11 次才暂停并把原因写成 `host-cancelled ×11`。
- **公告只在首次和末次发**：`@x interrupted by the Host (aborted); retrying up to 10×` 与 `@x paused: host-cancelled ×11`，中间静默。
- **计数放内存 Map**（成员 id → 连续中断次数），一次 `completed` 结束即清零；不新增 board 字段，老会话与投影不受影响。
- **已有的保护不变**：`phase !== 'active'`（`swarm_stop` / 界面「停止本轮」）直接返回、`state === 'killed'` 跳过——这两种停止不会把成员重新拉起来。
- **已知限制（0.9.58 起已修）**：DSH 把「宿主取消」与「用户取消」都报成同一个 `aborted`，插件无法区分。**用 DSH 原生的停止生成按钮取消协调者那一轮时，被牵连的子代理会被当作宿主中断并自动续跑（最多 10 次）**。0.9.58 改用 `turn/end` 的取消原因（`user`）来识别，见该版本条目。
- **测试**：新增 2 条用例（首次中断回到 `waiting` 且只发一次公告、10 次预算内保持静默、第 11 次暂停；`completed` 清零预算）。446 → **448** 项通过，release 闸门（真实 Edge）全绿。

## 0.9.55 · 2026-12-23 · 正式版

**插件图标换成角色立绘同源的小鲸鱼**（设计：**@弥莫薇**），详情页预览同步，README 去掉历史版本细节。

- **新图标**：一只戴女仆头带、系琥珀色蝴蝶结的小鲸鱼，和插件内置的那套角色立绘同一个血脉——用户看到成员头像再回到插件列表，能认出是同一个东西。上一版的三鲸回转（K）在 16–24px 的结构分更高，但也只是一组抽象色块；这一版有角色感。
- **为什么鲸身要提亮**：原稿鲸身 `#3C3D63` 对白底 10.30:1、对深底只有 **1.60:1**——深色主题下身体会整块消失，只剩几片奶白色碎块。改成 `#7285C6` 后白底 3.57:1、深底 4.62:1，两侧都高于图标可辨的 3:1 底线。头带的奶白（对白底 1.04:1）本身看不见，但它被蓝色身体包住，读起来是缺口而不是消失；真正决定成败的是身体轮廓，现在两边都成立。
- **图标契约**：`36×36` viewBox、无文字、透明无底托、2.6 KiB。SVG 内只保留 `<!-- 图标设计：弥莫薇 -->` 一行出处。
- **详情页预览图同步**：`docs/preview.svg` 里那个品牌符号换成新图标（22px）。单鲸图形靠一个整体轮廓，缩到 22px 依然成立，不像三鲸那样依赖三块之间必须撑开的间隙。
- **README 精简**：删掉历史版本的具体内容（`0.8.15 修了什么`、`0.2.2-rc.1` 为何没有可装版本、`从 0.7.13 升级`的迁移细节），只保留「哪条宿主线装哪个版本」这张可执行的表，其余指向变更记录与本仓库代码。致谢新增图标设计者。
- 校验：`npm run check`、`release:check` 全过，`npm test` 446 项通过（真 Edge 全开）。

## 0.9.54 · 2026-12-23 · 正式版

**插件图标换用「洄游」原稿（K）**，详情页预览图同步。

设计方出了 K / K1 / K2 / K3 四款（都是同一只鲸按 0°/120°/240° 回转成的三鲸构图）。选 K 的依据来自真机尺寸对照：三只都是实心剪影、靠颜色区隔，16px 下负形间隙还能撑开；K1 的鳍部缺口、K2 的大面积负形、K3 的家纹细节在 16px 都会并成一团。**K1–K3 在 64px 反而更好看**，它们的问题只在小尺寸——所以行内图标选能活的，细节版留给将来的大尺寸场景。

- **配色没直接照搬**：原稿给了浅底（`#122C74`/`#195DF4`/`#0094B8`）和深底（`#7CDFFF`/`#5FA1FF`/`#A7BCFF`）两套，但插件图标只有一个文件，必须同时活在两种主题里——直接用浅底那套，最深那只在深色背景上会沉掉；用深底那套，浅色背景上会发白。实测四种配色后改用中亮调 `#2A55C8`/`#4C8DFF`/`#16B0D0`，是唯一两边都立得住的。
- **图标契约**：`36×36` viewBox、无文字、透明无底托、只含三条 path、949 字节。`fill-rule="evenodd"` 保证眼睛是真镂空，不会在深色主题下露出白点。
- **详情页预览图同步**：`docs/preview.svg` 里原先那个白色节点簇符号换成 K。这里踩了一个坑——先把 K 做成白色放进蓝色药丸里，缩到 16px 糊成一团：**K 靠三色区隔，一白化这层信息就没了**。改成把彩色 K 直接放在浅灰轨道上（22px），蓝色药丸退到右侧只当标签底，4× 放大确认三只鲸清楚。
- 校验：`npm run check`、`release:check` 全过，`npm test` 446 项通过（真 Edge 全开）。

## 0.9.53 · 2026-12-23 · 正式版

**README 按插件详情页重组，补上演示视频与外部贡献者鸣谢。**

- **README 重写**：主体改为与详情页一致的五个概念段——两种开启方式、职责分工与验收机制、团队预设/模型与推理强度、可视化任务管理与讨论板、命令速查；安装、版本对照、已知边界这些 README 专属内容保留在后半部分。顶部加一行快速安装，完整安装/升级细节移到独立小节。
- **顺手修正了过期描述**：README 原先写「已登板 / 仍在排队 / 已接纳 / 无法核实」，而界面自 0.9.51 起已统一为「待送达 / 消息排队发送中 / 已读到 #编号 / 待核实」，按实际文案改正。同时补上 0.9.47 之后的真实行为——自动路径命中规则只**提案**、报告会合并后约 5 秒投递、有 worker 长跑时最迟 `quietMs` 兜底。
- **演示视频**：[《鲸群 · 欢乐小剧场》](https://www.bilibili.com/video/BV1qkCRz5E4Z)（B 站，作者 **@纽扣戒指**）。README 与 8 个语种的详情页顶部都放了链接。
- **鸣谢补齐**：新增 [@krysta1-maii](https://github.com/krysta1-maii)（PR #2 文案与图标重做、PR #3 8 语种与详情页指南）与视频作者 @纽扣戒指；原有的 @starrimly（PR #1）与角色立绘出处保留。
- 校验：README 里出现的数字逐条对照源码核实过（默认 8 / 上限 32 名执行者、黑名单 64 条、6 套模板、10 种内置角色、目标 50,000 字符、合并窗口 5 秒）。`npm run check`、`release:check` 全过，`npm test` 446 项通过（真 Edge 全开）。

## 0.9.52 · 2026-12-23 · 正式版

**社区贡献：说明页指南 + 8 语种本地化（PR #3，作者 @krysta1-maii），并补上守卫的两处漏洞。**

PR #3 零运行时代码，只改文档、locale、预览图与元数据守卫。合并前实测：`npm test` 439/439（真 Edge 全开）、`check`、`release:check` 全过。

- **8 个语种**：新增 `ja/es/fr/de/ru/pt` 六套 locale 与对应 `docs/DETAIL.*.md`，加上原有的 `en/zh`。中文标题按维护者意见保留「鲸群」，其余语种用「Whale Pod」。
- **详情页改为「图片 + 使用指南」**：`docs/DETAIL.*.md` 从一行图片扩成 36 行——两种开启方式、三角色职责与验收机制、团队预设与模型配置、四个视图、命令速查与使用须知。这是**有意偏离** DSH「详情文档只放一行图片、用法写进 meta.description」的约定；依据是 DSH 在未声明 `meta.detail` 时会退回渲染整份 README，说明详情页确实支持多行 Markdown，而这份指南经核对事实全部准确。偏离的理由已写进守卫源码注释。
- **预览图重做**：用项目自己的 5 张角色立绘（内嵌 WebP data URL、无 `<text>`、无 `<style>`、640×300、约 111 KiB）画出协调者 + 三名执行者 + 右侧验收面板，深浅两主题都成立。
- **修正守卫对 `<image>` 的误报**：DSH 允许详情图内嵌 base64 PNG/JPEG/WebP，原守卫把「图标禁用 `<image>`」的规则误套到详情图上，严格跑会误报失败。现在 icon 与 preview 使用不同的禁用集合，并新增「`<image>` 必须是 base64 数据 URL」与「禁用已废弃的 `xlink:href`」两条约束。

**评审后补的两处硬化（本轮新增）：**

- **locale 从磁盘枚举**：守卫原先写死 `locale/en.json`、`locale/zh.json`（PR 里扩成 8 个硬编码路径），新增第 9 个语种会被静默跳过。现在 `readdirSync('locale')`，加语种自动纳入检查。
- **守卫自身有测试**：`tools/check-metadata.mjs` 拆出可导入的 `checkMetadata(root)`，新增 `test/metadata.test.mjs` 7 条用例钉死契约——首行必须是图片、图片文件必须存在、详情文档必须在 `files` 里、`<image>` 必须是数据 URL、图标不得含 `<text>`、locale 必须自动发现。**已用变异测试验证这些用例会咬人**：改回「必须恰好一行」→ 2 条失败；去掉首行校验 → 1 条失败；locale 退回固定列表 → 1 条失败。
- 起因值得记一笔：PR #3 放松守卫后所有门禁仍然全绿，因为 `guard-shortcuts.mjs` 只检查测试代码，不检查守卫本身。现在守卫的语义由测试固定，以后再放松就会直接红。

## 0.9.51 · 2026-12-23 · 正式版

**社区贡献：界面文案与图标全面重做**（PR #2，作者 @krysta1-maii）

这一版的内容来自 PR #2，我做过完整评审后合并（评审记录在 PR 上）。合并前实测：`npm test` 439/439（真 Edge 全开）、`npm run check`、`release:check` 全过，仓库自带 `guard-shortcuts` 判定无弱化断言，中英字典 144/144 键位完全对齐且与旧版同构。

- **说明页与微文案围绕三个概念重组**：三角色闭环（任务 → 报告 → 验收）、一块讨论板（`#编号` 留痕、`@谁` 唤醒谁）、两种开局（`/swarm` 直接建队 vs 自动推荐常用团队）。`/swarm help` 按「开局与收尾 / 查看进展 / 讨论沟通 / 调整成员」重排，并补上 `/swarm start <任务>` 与 `@workers` / `@verifiers` 群组唤醒。
- **术语统一**：界面文案里的「通信 / 投递 / 接纳」清零，统一为「讨论板 / 消息 #编号 / 已送达」；「子代理」统一为 DSH 官方术语「子智能体」；`{count} 个待处理` 澄清为 `{count} 个已暂停`。
- **修掉几个真 bug**：`swarm_assign` 的 `verify` 参数描述与 `plan()` 实际行为不符（auto 与 separate 同义，旧描述称「三人以上才派验收员」，会误导模型）；设置页成员分组占位符硬编码英文 `'group'`；错误提示缺 `displayName` / `taskTypes` 字段名映射；`session.next.*` 缺 `@` 前缀；英文环境用全角冒号；关系图回放节奏把 `#{no} at {time}` 位置模板当 aria-label 念给读屏软件；私信模式下占位与按钮文案互相矛盾。
- **视觉对齐 DSH 原生风格**：全套 16×16 细线功能图标重做（`non-scaling-stroke`、圆角细线），图控件的 `|◀ ▶ − ＋` 等文本符号全部换成矢量图标；`@user` / `@monitor` 头像重绘为线条风格；插件图标与详情预览图重绘——图标改用 `evenodd` 真镂空（不再用不透明白色圆片，深色主题下不再露白底），预览图补上「独立验收」与「汇总交付」两个环节，完整呈现三角色闭环。
- 评审中提出、但未阻塞合并的三点已记录在 PR 上：图标 hub 在 20px 下镂空会塌成实心点；`meta.description` 少了两条用户可感知行为（命中常用团队只给候选名单、报告合并约 5 秒唤醒）；插件卡片标题「鲸群协作」与界面里的「鲸群」不一致。

## 0.9.50 · 2026-12-23 · 正式版

**补上插件图标和详情页——这两样之前根本不存在。**

`@tigaly/dsh-whale-pod` 一直没有 `icon.svg`、没有 `locale/*.json`、没有 `docs/DETAIL.md`，在插件管理器里显示的是通用占位图和 README 兜底页。`@tigaly` 自己的 lingji-mcp（`icon.svg`）和 im-connector（`icon.webp`）都有，就这个没有。

- **图标**：36×36、透明背景、不画底托（Plugin Manager 自己画）。主体是「一个协调者 + 三个 worker」的节点簇——这是这个产品最有辨识度的画面（会话关系图），也比鲸鱼剪影在 20px 行高下可读。蓝→青渐变与 lingji-mcp 同族，浅色和深色主题都对比度过关。试过两版鲸鱼剪影（v1/v2）：20px 下糊成一条蓝色，且都读成「鱼」而不是「鲸」，弃用。备选图放在仓库外，没有进包。
- **详情页**：`docs/DETAIL.md` / `docs/DETAIL.zh.md` 各一行图片，指向同一张无文字 `docs/preview.svg`（640×300）——一名协调者派出三份简报（虚线）、三份报告汇聚成一次投递（青色合并点 + 单箭头）。图里没有文字，所以中英文共用一张，不需要字体轮廓化。
- **元数据**：`locale/en.json`、`locale/zh.json` 提供 `meta.title`/`meta.description`/`meta.detail`，写明能力、入口（会话「鲸群」标签页、设置「鲸群」分区）和限制（改文件的轮次需要 git 仓库、worker 路由必须在 DSH 子代理模型设置里授权）。
- **新增 `tools/check-metadata.mjs` 并接进 `npm run check` 与 `release:check`**：校验图标尺寸/禁用元素/底托、locale 的 `meta` 字段、`meta.detail` 指向的文档恰好一行图片、图片存在且为 640×300、这些文件确实在 `files` 里。以上任何一项退化，`npm run check` 直接失败，不再等到 UI 上出现诊断。
- 验证：`npm run check` 通过（含新守卫；已用「删掉 preview.svg」验证它会失败）；`npm pack --dry-run` 确认 7 个新增文件都进包、`docs/` 只带 9 项没误带整目录；`npm test` **439 项全部通过**（真 Edge 全开）。

## 0.9.49 · 2026-12-22 · 正式版

**合并汇报的触发条件在真机上根本没生效——一直靠 30 秒保底兜底。**

0.9.48 发布后做了真机验证（3 个错峰到达的只读 worker）：

```
t+30.4s  第一份报告
t+41.9s  最后一份报告
t+49.8s  整波空闲（三个 worker 全部落定 waiting）
t+60.4s  协调者被唤醒，一次拿到三份报告
```

**成本目标达成**（3 份报告 → 1 次唤醒，正文核对确认三份都在），但 `60.4 = 30.4 + 30`——触发的是 `quietMs` 保底定时器，「整波空闲立刻冲刷」一次都没命中。

- 原因：整波空闲靠成员 `state === 'working'` 判断。最后一个 worker 落定时，代码先写状态变更再 `setImmediate` 调投递，投递读到的投影里它可能还是 `working`，于是继续等，最后只能等保底。
- 改法：**防抖**。每来一份报告重置一个 5 秒窗口，窗口内没有新报告就冲刷；整波空闲的立即冲刷保留（命中更快）；`quietMs` 保底保留，但从第一份报告起算、**不**重置，避免报告持续到来时无限推迟。
- 新增 2 条用例：防抖不等整波空闲就冲刷、新报告会重置窗口。
- 验证：`npm test` **439 项全部通过**（真 Edge 全开）；`npm run release:check` 三道全过。

## 0.9.48 · 2026-12-22 · 正式版

**合并汇报：一波 worker 全部空闲时，一次性唤醒协调者。**

协调者每被唤醒一次，就是一次带完整上下文的重推理。9 个 worker 各报一次就是 9 次唤醒——这是大轮次里最大的一笔开销，比单个派工误判更贵。

- `deliver()` 现在会把「协调者读子成员报告」这一件事攒起来：只要这一波还有 worker 在 `working`，就先不投；等最后一个 worker 落定，把整批报告一次性投递（一次唤醒、多条报告）。
- **只合并子成员发来的消息。** 人类消息、暂停/阻塞通知一律立即投递——判断依据是待投递的每一条都来自 child 成员，否则不攒。
- **只推迟协调者那一份。** 成员之间的派活与评审照常立刻投递。
- **保底冲刷。** 只按「一波全空闲」触发有一个真实失败模式：只要一个 worker 卡在长任务里，其余已完成的报告会全部滞留、协调者一直不被唤醒，而 monitor 也因为有 worker 在跑而不报警，整轮就停住。所以补了一个以 `quietMs` 为上限的强制投递，两个条件取先到。
- 默认开启，不新增配置项：保底窗口复用已有的 `quietMs`。
- 验证：`npm test` **437 项全部通过**（真 Edge 全开，新增 3 条用例覆盖「攒到全空闲才投」「人类消息不攒」「卡住时保底冲刷」）；`npm run release:check` 三道全过。

## 0.9.47 · 2026-12-22 · 正式版

**自动组队太贵了：先派工再重排，近六成派工没有任何产出。**

真机实测（kimi 那个 session，22 个板）：38 人次派工里 **23 人次（61%）没有任何报告或评审产出**。最荒唐的一次是「你没提交git和发 confluence 吗？」——`confluence` 里的 `ue` 命中了「前端」规则，自动开出整套 **5 个 `reasoningEffort: max`** 的 worker 去回答一个是非问句。

- **短拉丁关键词改按词边界匹配。** 纯 ASCII 且 ≤4 字母的词（`ui`/`ue`/`ux`/`css`/`api`/`bug`/`test`/`docs`）用「非字母数字」边界匹配；中文关键词仍走子串。`ue` 不再命中 confluence/queue/value，`test` 不再命中 latest；长词（`frontend`）保持子串语义，`frontend-ui` 照样命中。
- **问句不自动派工。** 以 `?` 结尾或含「吗」「呢」的 objective 在自动路径降级为 followup，由协调者自己判断。只在自动建队路径生效——显式 `/swarm` 是用户的明确意图，不受影响。
- **一句话确认不再新开一轮。** 整句匹配「继续/对/做/发/重启了/我发了」这类（≤16 字、允许尾部标点）且已有板时直接跳过自动开板。22 个板里有 15 个是这么来的、一个 worker 都没派。不做前缀匹配：「对账单做一下」是任务，不会被误判。
- **规则命中改为「先提案」。** 规则只把候选名单写成一份提案帖并写进协调者的系统提示，由它在同一回合决定：确实需要并行且每人有可独立交付的产物才 `swarm_assign`（并补 `owns`/`acceptance`），问句、状态汇报或一个人更快就不派工。预检流程（路由校验、取消、换轮、容量）完全没动，只有「落成员」换成「落候选名单」；显式 `/swarm` 仍然直接派工并激活。
- 配置层同步收紧（不在包里，改的是 profile）：删掉「前端 · 前后端协同」规则里 `UI/UE/UX/页面/样式/按钮/布局/配色/间距/交互/响应式/组件/CSS` 这些宽词，只留 `前端`/`frontend`/`界面改版`。
- 验证：`npm test` **434 项全部通过**（真 Edge 全开）；`npm run release:check` 三道全过。改了 4 条钉住「直接派工」的旧契约用例。

## 0.9.46 · 2026-12-22 · 正式版

**协调者头像一直是 DeepSeek，不跟随主会话模型。**

- 协调者的 `route.model` 本来就是主会话当前模型——`src/board.js` 的 `openBoard` 用 `root.model.current()` 写进去。但渲染层有三处把它压成 0 号（DeepSeek 鲸鱼娘）：`avatarSvg` 的 `opts.coordinator ? 0`、`normalizeSeed` 里的 `seed !== 'coordinator'` 例外、以及 `Avatar` 先传数字种子（数字在 `normalizeSeed` 里又先于模型返回）。主会话换成 kimi / minimax 之后，协调者仍是 DeepSeek。
- 改为**模型优先**：`normalizeSeed` 先认模型再回退数字种子，`avatarSvg` 只在认不出模型时才用 `opts.coordinator` 兜底 0 号。无模型或未知模型时行为与以前一致。
- 端到端实测（预览夹具，只改 `coordinator.route.model`）：三个模型产出三个不同位图——kimi 的 `href` 长度 21063、deepseek 18895（正是硬编码的 `AVATAR_BITMAPS.deepseek`）、minimax 23431；渲染出来协调者从蓝发鲸鱼娘变成白发 Kimi 角色。
- 顺带清掉「协调者固定 0 号」的过时说法：`lib/avatar.js` 注释、`docs/avatars-zh.md`（表格 + 说明）、`docs/whale-pod-ui-zh.md`、预览夹具的示例帖文、头像对照表标题。CHANGELOG 的历史条目按惯例不改。
- 测试：`avatar.test.mjs` 原先把旧行为钉死（协调者带 opus 也必须等于 0 号），改成断言协调者与同模型普通成员同头像、且不等于 0 号，并补 minimax（只能靠模型匹配命中）；`client.test.mjs` 里那条同义反复的断言改成真正的回归守卫。
- 验证：`npm test` **429 项 400 通过 / 0 失败 / 29 跳过**；真 Edge 全开（`SWARM_PREVIEW_BROWSER_TEST=1`）**429 项全部通过 / 0 失败 / 0 跳过**；`npm run release:check` 三道全过。

## 0.9.45 · 2026-12-19 · 正式版

**头像本身已经是圆的，但外面那圈蓝框还是圆角方框。**

- 那圈是 `.agy-hex-node.coordinator .agy-hex-avatar` 的 `box-shadow`，而 `box-shadow` 跟着 `border-radius` 走——`border-radius` 在 SVG `<foreignObject>` 里正是 0.9.43 实测到的那条退化路径。
- 第一版改用「绝对定位伪元素 + `clip-path`」画圆环，预览里是对的，但 `inset:-4px` 把包裹层撑出 4px 横向溢出，**420px 窄栏那条真实 Edge 用例直接挂掉**（`agy-hex-avatars` 78 > 74）。这是我引入的回归，已放弃该方案。
- 最终改为在 `HoneycombNode` 里按每个头像的位置渲染**原生 SVG `<circle class="agy-hex-ring">`**，放在 `foreignObject` 外、与节点圆同级：原生 SVG 圆不走那条退化路径，也不占 HTML 布局。半径 = `avatars.size / 2 + 3`；协调者常亮，hover / focus-visible 时其余节点点亮。
- 验证：`npm test` **429 项 400 通过 / 0 失败 / 29 跳过**；真 Edge 全开（`SWARM_PREVIEW_BROWSER_TEST=1`）**429 项全部通过 / 0 失败 / 0 跳过**（420px 溢出用例恢复通过）；`npm run release:check` 三道全过。预览渲染确认圆环为正圆。**真机效果需重启 DSH 后确认。**

## 0.9.44 · 2026-12-19 · 正式版

**选中节点时那个罩住「节点+标签」的矩形焦点框。**

- 节点是圆的，但选中时会出现一个罩住节点 + 标签的直角矩形。根因：图节点是带 `tabindex` 的 SVG `<g>`，`.agy-swarm [tabindex]:focus-visible{outline:2px solid …}`（特异性 0,3,0）会给它画外接盒矩形，压过了 `.agy-graph-node{outline:none}`（0,1,0）。
- 补一条 `.agy-swarm .agy-graph-node[tabindex]:focus-visible{outline:none}`（0,4,0）关掉矩形框，焦点指示交给已有的 `.agy-graph-node:focus-visible .agy-hex-avatar` 圆环。
- 预览夹具实测（聚焦后）：`activeElement` 是节点、`matches(':focus-visible')` 为 true、`outlineStyle` 为 `none`、包裹层 `box-shadow` 变为 `0 0 0 3px` 且 `border-radius` 为 `50%`。
- 验证：`npm test` **429 项 400 通过 / 0 失败 / 29 跳过**；真 Edge 全开（`SWARM_PREVIEW_BROWSER_TEST=1`）**429 项全部通过 / 0 失败 / 0 跳过**；`npm run release:check` 三道全过。

## 0.9.43 · 2026-12-19 · 正式版

**图节点头像在真机上不是正圆——`<foreignObject>` 里的圆角裁剪退化了。**

- 0.9.42 把头像统一成 `border-radius:50%` 之后，成员卡头像确实是正圆，但**图节点头像在真机上仍是圆角方框**。根因：图节点的头像渲染在 SVG `<foreignObject>` 里，真机 Electron 的 Chromium 对 `foreignObject` 内的 `border-radius` + `overflow:hidden` 圆角裁剪走了退化路径，渲染成圆角矩形；预览夹具用 Edge，同一份代码渲染成完美正圆。
- 判别依据（都在真机实测）：成员卡头像（普通 HTML）12 倍放大是正圆；图节点头像（`foreignObject` 内）6 倍放大是圆角方框，四边平、圆角约占边长 25%；真机工具条容器有圆角，说明 CSS 确实是 0.9.42，不是旧包。
- 改法：给 `.agy-avatar` / `.agy-hex-avatars .agy-avatar` / `.agy-avatar-user,.agy-avatar-monitor` 加 `clip-path:circle(50% at 50% 50%)`——与 `border-radius`+`overflow` 是两条不同的合成路径，`border-radius` 保留作兜底。
- 副作用：头像自身的 2px `box-shadow` 白边会被 `clip-path` 一并裁掉（浅色底上几乎不可见）。
- 验证：`npm test` **429 项 400 通过 / 0 失败 / 29 跳过**；真 Edge 全开（`SWARM_PREVIEW_BROWSER_TEST=1`）**429 项全部通过 / 0 失败 / 0 跳过**；预览夹具 16 方向射线探针实测 72/72 正圆。**真机效果需重启 DSH 后确认**——预览夹具无法复现 `foreignObject` 的退化行为。

## 0.9.42 · 2026-12-19 · 正式版

**阶段 2：关系图首屏只落进一两个节点、6 处被 token 迁移弄丢的圆角、头像三种形状并存。**

- **关系图面板首屏只看得见 1–2 个节点。** 根因不在写死的坐标，在分支判据：`buildHoneycomb` 只在 fullscreen 时才传 `box`，面板走 compact 单列分支（viewBox 只有 360 宽、节点直径占 52%），而 compact 的判据是**图卡自身宽度 < 640**（不是窗口宽度）——600px 面板必然命中，7 个节点竖排成 3077px。改成面板也传 `canvasBox`，与全屏共用 `fullscreenGrid`（按宽度选列数、节点直径取能放下且可读的最大值）。实测 600px 面板图区 3077px → 586px、7/7 节点首屏可见；1020px 面板图区 936×852、7/7 可见、无横向溢出。
- **新布局引入的缺陷一并修掉。** 右上角缩放/全屏工具条是绝对定位浮在画布上的（`top:12px` + 约 38px 高），节点排密后会压住右上角那个。`fullscreenGrid` 的上内边距 8 → 52，实测最顶节点 `top=57` > 工具条底边 50。
- **6 处 `border-radius` 被 token 迁移弄丢。** 上一轮收敛圆角时只删了属性名、值留在原地（`var(--dsw-radius-sm,8px)` 之类），变成没有属性名的声明，浏览器直接丢弃——**CSS 不报错，所以一直没被发现**。受影响：首字母头像、未读徽标、协作图/提及图切换容器、缩放工具条容器、帖子头像、成员卡头像按钮。全部补回 `border-radius:`。
- **头像统一为圆形。** 此前三种形状并存：token 方框（sm/md）、5px、50% 圆——成员卡是方框、图节点是圆、运行中停靠栏是 5px。统一为 `50%`（改 8 处，另 4 处本来就是 50%）。图节点那条测试本来就断言头像必须是 50%，这次是让它更一致。
- 验证：`npm test` **429 项 400 通过 / 0 失败 / 29 跳过**；真 Edge 全开（`SWARM_PREVIEW_BROWSER_TEST=1`）**429 项全部通过 / 0 失败 / 0 跳过**；`npm run release:check` 三道全过。
- 一条断言跟随刻意变更：`whale-ui` 里钉死的 `buildHoneycomb` 调用签名改为 `box: canvasBox`。

## 0.9.41 · 2026-12-19 · 正式版

**设置页两处粗糙点：选中指示器语汇错位、模型黑名单要手打。**

- **选中指示器的语汇错位且不一致。** 任务类型卡是多选（`aria-pressed`），却画成圆圈——圆圈是单选语汇；团队模板卡是单选（`role=radio`），压根没有指示器，只换边框底色。改成多选用圆角方框 + 勾、单选用圆圈 + 圆点，两类都常驻（选中前就看得见可点）。勾和点改用 CSS 画，不再依赖字体里的 `✓` 字形。语义不变：`aria-pressed`、`role=radio` + `aria-checked`、roving tabindex 与方向键导航都没动。
- **模型黑名单要手打 `provider/model`。** 4 行 textarea，大小写敏感、打错静默无效；而同一页下方的「团队模型」早就是 Provider→模型两级下拉，两种录入方式并存本来就别扭。改成 Provider 下拉 + 模型下拉 + 「加入黑名单」，已屏蔽项渲染成带删除按钮的 chip。wire 格式不变（仍是 `string[]` 的 `provider/model`）。
- **两个刻意保住的边界**：已有的条目一律原样显示成 chip——黑名单里可能留着目录里已不存在的旧模型，必须照样看得见、删得掉；目录不可用（没有 Provider，或该 Provider 拉不到模型）时退回文本输入，避免在降级状态下彻底没法加。**不做「提前屏蔽目录里还没有的模型」**：目录里没有的模型在 UI 里本来也选不到，屏蔽它是空操作。
- **顺带修掉一处文案错**：黑名单的 Provider 下拉首项原本显示「继承协调者模型」（那是团队模型那行的占位语），现在是「选择 Provider」。
- 验证：`npm test` **429 项 400 通过 / 0 失败 / 29 跳过**；真 Edge 全开（`SWARM_PREVIEW_BROWSER_TEST=1`）**429 项全部通过 / 0 失败 / 0 跳过**；`npm run release:check` 三道全过。
- 一条断言跟随结构变更：黑名单不再是 `Field` + `textarea`，测试改为直接驱动 `BlockedModelPicker`。

## 0.9.40 · 2026-12-19 · 正式版

**设置页保存条：滚到文档底不再浮空，干净态不再占位挡内容。**

- **滚到文档底时保存条浮空 87px。** `.agy-settings` 的 `padding-bottom`（88px，窄屏 140px）在保存条的 **sticky 包含块内部**——滚到文档底时包含块底边比视口底高 88px，条被顶到 `y=752 h=61`（1282×900 实测），下面留一条空白。0.9.39 的 P0-4 把 `bottom` 从 8px 改成 0px，只在「下面还有内容」时成立，滚到底就露馅。`padding-bottom` 归零后，脏态条滚到文档底也贴住视口底（`y=839 h=61`，底边 900 = 视口高）。
- **干净态仍常驻 61px 挡内容。** 「配置已同步」+ 两个禁用按钮，滚动中途盖住「三步创建鲸群团队」卡片的正文，也就是用户正在配置的任务类型/团队模板选择器。改为干净态不渲染保存条。
- **保存条被移除时焦点会退回 BODY。** 脏 → 干净那一刻（点完「保存配置」或「重置」），焦点原本落在已被移除的按钮上。改为交给 `role=status` 的「已保存」状态；没有状态时退到页面标题（`tabIndex=-1`）。实测保存后 `document.activeElement` 是 `DIV.agy-status`，不是 BODY。
- 验证：`npm test` **429 项 400 通过 / 0 失败 / 29 跳过**；真 Edge 全开（`SWARM_PREVIEW_BROWSER_TEST=1`）**429 项全部通过 / 0 失败 / 0 跳过**；`npm run release:check` 三道全过。
- 断言跟随刻意变更，不是放宽检查：`savebarActions` 1 → 0（新增 `savebar === null`）；`settingsPaddingBottom` 88px / 140px → `0px`；窄屏用例改成先 `focus:'save'` 致脏再滚到底，并把 `y + height <= 720` **收紧**为 `=== 720`；保存后 `idleButtons > 0` → `=== 0`，并**新增**焦点落在 `agy-status` 的断言。

## 0.9.39 · 2026-12-18 · 正式版

**第一轮 UI 优化：四条 P0 功能缺陷 + 视觉取值收敛。** 依据 `docs/ui-design-review-2026-12-18.md`（三个独立成员评审 + 独立验收）。

- **P0-1 完成度圆点的对勾看不见。** `.agy-completion-check` 的背景被写成成功绿、文字色也是成功绿，✓ 与底色同色；而且 `0 / N` 时也是绿色，读起来像「已完成」。改成三态：0 完成是空心灰环、部分完成蓝环、全部完成才填绿。
- **P0-2 展开按钮没有可访问名称。** 工作线卡与成员卡的展开按钮把文字 `display:none`、图标 `aria-hidden`，只剩 `aria-expanded`，读屏只念「按钮，折叠」。补 `aria-label`（含成员名）。
- **P0-3 讨论板空态的死按钮。**`emptyAction` 恒传「清除筛选」，0 帖的新板也会出现一个点了没有任何变化的按钮。改为只在该板有筛选时才给。
- **P0-4 吸底浮层没有阴影。** 发帖框与保存条的 `box-shadow` 用背景色混合当颜色，在灰底上等于没有；保存条还浮起 8px 切断内容。改用带方向的真实投影，保存条改贴底通栏。
- **视觉层收敛到宿主词汇**：进度条默认业务蓝、仅完成态用成功绿；页签选中下划线改 `--dsw-alias-link`、字重 700→500、间距 12→20px、高度 42→40px（对齐宿主 Timeline）；回放滑轨从原生近黑实心条改自绘 4px 浅轨 + 12px 圆钮；字号 `11.5/12.5/9/19/26px` → `11/12/10/20/21px`；字重 `650/550/750` → `600/500/600`（30 处）；圆角 `7px/9px` → `--dsw-radius-md` / `--dsw-radius-sm`。
- **修掉 3 个插件自造的 CSS 变量名**（宿主零定义零引用，长期靠兜底值硬扛）：`--dsw-alias-radius-md`（5 处）、`--dsw-alias-state-warning-primary`（4 处，拼错，真名 `state-warn`）、`--dsw-mono-font`（1 处）；等宽字体统一走已定义的 `--dsh-font-family-code-default`，模型名那行不再掉到 Courier New。
- **同时纠正一处自己的误判**：初稿称「5 个宿主变量根本不存在」，实现时逐个核对宿主**引用**次数后确认，`--dsh-content-font-size`（宿主引用 79 次）与 `--dsw-font-mono`（18 次）是运行时注入的契约名，不是插件写错——真正自造的只有 3 个。文档已更正。
- **预览器补上侧栏模式**：新增 `--side` 与 `--panel`，视口保持真实窗口宽度、面板固定宽度，`@media (max-width:700px)` 不再因为「视口=面板宽」而误触发。此前所有离线预览图都是主区形态，与真机（1282 窗口里 600 面板、2560 窗口里 1020 面板）不等价。
- 验证：`npm test` **429 项 400 通过 / 0 失败 / 29 跳过**；`npm run release:check` 三道全过。前后对比图见 `N:\pi-tmp\whale-ui\round1\compare-*.png`（600px 侧栏，等价真机）。

## 0.9.38 · 2026-12-17 · 正式版

- **补上第 12 个角色：MiniMax。** 配置里加了 `moma/minimax-m4` 之后才发现，11 张立绘对应 11 个模型，**minimax 不在其中**——认不出模型就退回按成员名字哈希，于是同一个模型出来的成员各自顶着别人的立绘（`glm` 的、`kimi` 的），正是代码注释里说要避免的「对应关系错乱」。
- **素材取自上游 MIT 的那一套。** 现有 11 张来自 `ctf/renderer/assets/avatars/`（上游 NOTICE 明确**不在 MIT 内**）；MiniMax 只存在于上游顶层 `art/outfits/elevator/MiniMax/`（第 10 集起的新形象集，按上游说明属于 MIT）。所以本目录现在**两种许可并存**，`NOTICE.md` 与 `docs/avatars-zh.md` 都写清了哪张是哪种、再分发时分别对待。
- **取景按现有风格处理**：源图是 720×1080 级的全身白底立绘，现有 11 张是「头肩特写 + 深蓝底」。做法是裁 360×360 头肩方图 → **只从四角漫水填充**把连通的白底换成与其余一致的 `rgb(17,34,56)`（不碰角色身上的白色）→ 256×256 WebP q86（17.1 KB，与最大的 `opus` 17.2 KB 相当）。裁切位置对着 24/32/48/64/96px 实际尺寸比对过：鹿角、耳朵、脸三个识别点都在框内，小尺寸也看得出是谁。
- **一个不能想当然的细节**：`MEMBER_COUNT` 原本是 `AVATAR_VARIANTS.length - 1`。直接把 minimax 追加进变体表会让它变成 11，**所有按名字哈希的成员会整体换一遍头像**。已改成常量 10 并写明理由——`minimax` 只通过模型匹配命中，不参与名字哈希。回归里钉死了这条（种子必须落在 1..10、不带模型时不得命中 minimax）。
- **顺手纠正一个自己踩的坑**：第一次改完只跑了 `tools/sync-wire.mjs`，而真正把 `lib/avatar.js` 同步进 `lib/client.js` 的是 `tools/sync-avatar.mjs`——两者都在 `npm run check` 里，单独跑错那个会让「本地改了、浏览器端没改」静默通过。已按正确流程同步，`client.js` 的头像区块现在含 minimax。
- 验证：`npm test` **429 项 400 通过 / 0 失败 / 29 跳过**（新增 1 条 minimax 映射与哈希稳定性回归）；`npm run check` 头像区块一致；位图合计 170,742 字节，仍在 300KB 预算内。

## 0.9.37 · 2026-12-17 · 正式版

- **用测试目录 + `git init` 实测 `repositoryOf` 的四种形态**：普通目录 → null；**只 `git init`、一次提交都没有 → 识别为仓库**（说明门禁在首个提交前就放行，可接受——worker 的提交会成为首个提交）；有提交的仓库 → 仓库；**仓库里的子目录 → 返回父仓库**（符合 git 语义）。判据可靠。
- **实测顺带暴露一个我原先没想到的缺口：门禁只查协调者的工作目录。** worker 可以用 `cwd` 指到仓库之外，那种情况下「有版本控制」只是协调者那一侧的表象，实际产物依然无处落地。现在 **派活与收队两侧都逐个检查 worker 的 `cwd`**，报错点名是哪个成员指到了哪里。
- **#1 做成了「读 reflog」，而不是装 git hook。** hook 要写进用户的 `.git/hooks`，会和已有 hook 冲突，代价远大于收益。改成收队时只读检查：轮次开始之后 reflog 里若出现 `reset: moving to …` 或 `commit (amend) …`，要求用 `rewrite_reason` 说明（≥8 字符，记进 `finish` 事实），否则拒绝收队——这正是那次事故的证据形状（`git reflog` 里两行：`reset → 80fc979`、`commit (amend) R1R3`）。
- **写这条检查时踩到一个真 bug 并修掉了**：reflog 的 `%cd` 只到秒，而轮次开始时间是毫秒，**同一秒内发生的改写会被算成「早于轮次」而整条漏掉**（实测：板子建于 `.602s`，同秒内的 amend 记成 `.000s` 被过滤）。下界改为回退不到一秒，代价是最多少算 1 秒之前的一条，换来不漏检；补了一条「同一秒内不能漏检」的用例钉死它。
- **#3 不做**（不拦自动建队）：拦了会把非仓库目录里的研究类回合全部打死，包括日常使用本身。保留「收队必须显式交代」作为兜底，并把它记为设计边界。
- 验证：`npm test` **428 项 399 通过 / 0 失败 / 29 跳过**（新增 3 条：worker 越界 cwd、reflog 改写、同秒边界）；`npm run release:check` 三道全过。

## 0.9.36 · 2026-12-17 · 正式版

- **一次真实事故的直接原因，是我们提示词里那半句话。** 另一个会话在共享工作区里跑开发：一个 worker 提交后又 `--amend`，把**别人已经 staged 的文件**卷进了自己的提交；发现后用 `git reset` 回基线重来，**把另一个 worker 的提交从分支上抹掉了**，而对方不知道自己的提交已经消失。内容没丢（`reset` 默认 mixed 不动工作区），但提交身份没了、分支历史被改写。
- **我们写了什么**：`run git add and commit with a clear message`。**没限定只加自己 `owns` 的路径**——在多人共享同一个索引、同一条分支的目录里，这就是 `git add -A` 的起点。事故复盘的五条禁令里，第一条正是「只 add 自己 owns 的精确路径，禁 `-A`」。
- **现在写进两侧提示**：worker 侧「只 stage 自己 owns 的精确路径（不要 `git add -A`，也不要 `git add .`）；共享工作区里**禁止改写历史**——no `--amend`、no `git reset`（任何形式）、no `rebase`、no `checkout -- .`；撤暂存用 `git restore --staged <path>`；提交写错了就再提交一条说明；断言范围用 `git show --stat <sha>`，不要用 `base..HEAD`，因为 `base..HEAD` 里还有别人的提交」。协调者侧同样约束自己的收队提交，并点明 `reset` 可能悄悄抹掉一个作者都不知道已经消失的提交。
- **为什么这是插件的责任**：`--amend` 与 `git reset` 默认「索引和分支是我一个人的」——这个假设只在独占分支上成立。而本插件的**默认模式就是共享目录**，等于把五个 agent 放进一个假设失效的环境里，却只教了它们 `git add`。
- 验证：`npm test` **425 项 396 通过 / 0 失败 / 29 跳过**（新增 1 条锁住两侧措辞）；`npm run release:check` 三道全过。

## 0.9.35 · 2026-12-17 · 正式版

- **一整夜的项目开发可以在没有版本控制的目录里做完，事后什么都没留下。** 这不是假设：另一个会话用鲸群做了一夜开发，**全程没有 `git init`**，于是没有 diff、没有回滚、没有提交，worker 的「必须提交」、合并线冒烟、`owns` 冲突检测全部无处落地——而所有门禁都静默通过。
- **根因**：0.9.23 起的整套提交纪律默认「已经有仓库」。没有仓库时它不会报错，只是什么都不做。0.9.29 曾把「推断不出仓库」改成拒绝收队，但只要协调者把 `seam_repo` 指向别的仓库（比如插件仓库）就能满足门禁——这也正是 S-4 残余风险。
- **修法（按用户要求放在派活时，而不是收队时）**：`swarm_assign` 现在会先问会话工作目录属于哪个仓库；拿不到仓库时**直接拒绝派活**，并给出两条出路——先 `git init` 并完成首个提交，或者传 `no_repo_reason`（≥8 字符）说明这轮为什么不需要版本控制，理由记进会话语境。**收队时的同一检查保留为兜底**（`swarm_finish` 的 `no_repo_reason`，写进 `finish` 事实）。
- **为什么不猜「像不像写代码」**：启发式必然漏判，而这次失手的恰恰是规则模板批——它们结构上没有 `owns`、没有验收项，看起来像「轻量任务」。改成声明式门禁后，研究类回合只需一句话，真在写代码的回合就必须先建仓库，否则得撒谎——而撒谎会被记进板史。
- **自动建队那条路没有人可以拦**（它在用户消息到达时自动起，协调者还没介入），所以改为在协调者拿到的指引里强提示：指出工作目录不是仓库、要求先把 `git init` 与首个提交做掉、否则本轮产物既无法评审也无法回滚、且收队时必须解释。
- 验证：`npm test` **424 项 395 通过 / 0 失败 / 29 跳过**（新增 3 条：派活门禁拒绝且不写板、理由过短同样拒、自动路径提示在仓库里保持安静）；`npm run release:check` 三道全过。

## 0.9.34 · 2026-12-17 · 正式版

- **自动建队的简报里，结构上就不可能有验收项和归属——现在这件事会被明确说出来。** DSH 0.3.0-rc.3 上重启后跑了一轮实测，一位成员从 `cordis.patch.yml` 反查到：这一批的简报是规则模板逐字下发的，`resolveAutoAssignment` 返回的 worker 只有 `name/brief/displayName/route/group/cwd`，**`config.js` 的 `normalizeWorker` 里根本没有 `acceptance` 与 `owns` 这两个字段**。也就是说按规则自动建的每一批，交付都无法机器验收——这正好绕开了 0.9.11 起反复加固的那套契约。
- 处置：**不废掉自动建队**（快速开局是特性），也不偷偷给它加 schema（那是产品决定），而是把「这批没有可检契约」写进协调者拿到的那段指引：点名是哪几个成员、说明没有验收项与归属、并提示需要真契约时用 `swarm_manage revise` 补。**故意不发成帖子**——那会移动板上帖号，打乱所有按编号引用的地方；第一次尝试正是这么撞的，一串用例全红。
- **顺带修掉两处自己文档里的过期说法**（外部评审在核对时逐条复现出来的）：`TESTING.md` 里「当前正式版为 0.9.0」从 0.9.0 一路留到 0.9.32；「发布 tgz 不含 `test/` 和 `tools/`」也不准——发布包实际含 `tools/guard-shortcuts.mjs` 与 `tools/browser-check.mjs`（发版闸门要用）。前者改成指向 CHANGELOG 顶部并写明「这里不写死版本号」，后者改成准确描述。
- 验证：`npm test` **421 项 392 通过 / 0 失败 / 29 跳过**（新增 1 条：纯模板批必须点名、有契约时不得噪声、只有 `owns` 缺 `acceptance` 时不触发）；`npm run release:check` 三道全过。

## 0.9.33 · 2026-12-16 · 正式版

- **只改一个链接：致谢里的账号写错了。** 0.9.32 的 README 与 CHANGELOG 把贡献者写成 `@starrim`（那是他的 git 署名），但他的 GitHub 账号是 **`starrimly`**——写出去的链接指向一个不存在的页面。发现方式是合并后用 `gh pr view 1 --json author` 核对真实登录名，而不是照抄 commit 的 `%an`。零代码改动。
- 顺带确认了一件用户问过的事：**GitHub 的 Contributors 列表是自动的**，按提交邮箱统计，不存在的「手动加成员」这一步。`gh api repos/tigaly/dsh-agy-swarm/contributors` 现在返回 `tigaly 215` 与 `starrimly 1`，即合并保留原作者身份后自动出现。
- 验证：`npm test` **420 项 391 通过 / 0 失败 / 29 跳过**；`npm run release:check` 三道全过。

## 0.9.32 · 2026-12-16 · 正式版

- **对话流里的「运行中子智能体」状态行**（外部贡献：[`@starrimly`](https://github.com/starrimly) 的 [PR #1](https://github.com/tigaly/dsh-agy-swarm/pull/1)）。注册在 `conversation.input.dock` 槽位上：常驻显示正在跑的子代理数量（有 `working` 成员时文字带描边扫光），展开后列出成员、按 `working > paused > started` 排序，点一行直接跳到那个子代理的会话；`paused` 的单独计数显示。优先把自己挂到对话流 `[data-chat-flow]` 末尾，节点不存在时回退到 dock 内，卸载时清理 host 与 MutationObserver。
- **合入前核过的**（不是"CI 绿就合"）：
  - `conversation.input.dock` 槽位在运行时真实存在，且 PR 用到的 props 与槽位 `standardProps` 对得上；槽位文档里「fixed overlay 必须 portal 到 body」的要求，PR 用 `require('react-dom').createPortal` 实现——这个 bundle 本身就是 `window.__ModuleLoader__.load({factory: require => …})`，master 里已有 3 处 `require('react')`，所以 portal 路径不是死代码。
  - `inject()` 是既有 API（master 的 5004/5360/5368 同形），PR 复用了已有的 `openWhale` / `onScreenSession`，`getSessions` 包了 try/catch 并在缺失时降级到 `useProjection`。
  - `npm test` **419 项 390 通过 / 0 失败 / 29 跳过**（较 master +6，无回退）；sync-wire 一致性通过（`lib/client.js` 内联副本未被破坏）；GUARD PASS（无断言削弱、无 skip/only、未删测试）；真 Edge **43/43**；lockfile PASS。
  - 该 PR 顺带把 `test/client.test.mjs` 里的注册数从 7/12 更新到 8/13——这是新增一条注册的必然结果，不是弱化断言。
- **README 增加「外部贡献」小节致谢**；GitHub 的 Contributors 列表按提交邮箱自动统计，合并保留原作者身份后会自动出现，不需要手动加成员。
- **顺带修掉一个既有缺陷：兜底推送工具不认合并提交。** 合完 PR 跑全量时 2 条 `api-push` 用例红了，原因不是 flaky——`tools/api-push.mjs`（github.com:443 不通时改用 REST API 推送的兜底路径）在 `collectLocal` 里写死 `parents.length !== 1` 就抛「只支持单父提交」。**每次 `--no-ff` 合 PR 都会造出双父提交，也就是兜底工具最需要它的时候恰好不可用。** 现在支持多父：树以第一父为 base 重建，`parents` 数组原样交给 GitHub 的建提交接口；根提交仍拒绝（没有父提交可算 base）。新增一条用真实 git 造 `--no-ff` 合并的用例，断言 plan 带出两个 parent 且改动面以第一父为基准。
- 已知边界：预览 harness 只验证 `lib/client.js` 在合成环境下的行为，**「在真实 GUI 里长什么样」无法用它证明**；这条仍是上线后靠眼睛确认的部分。另外该状态行的 `order: 20` 与内置 `timeline`、`queue` 同序，三者相邻渲染。
- 验证：`npm test` **420 项 391 通过 / 0 失败 / 29 跳过**；`npm run release:check` 三道全过（guard 基线 `v0.9.31`、真 Edge 43/43、lockfile）。

## 0.9.31 · 2026-12-16 · 正式版

- **委派是干净上下文，这条纪律写进规则并钉进代码。** 鲸群从第一版起就用 `provider: 'spawn'`，成员**从来没看过协调者的对话**；但这只是「反正一直这么做」，规则里一个字都没有。用户问起才发现：换成 fork 也照样能跑，而没人会察觉。
- **两个 provider 是两套不同契约**（`app.asar` 里读到的实现）：`SpawnInProcessProvider` 的 `inheritsParentContext = false`——注释原文是 *"a spawned child starts fresh … it never sees the parent conversation"*；`ForkInProcessProvider` 的 `inheritsParentContext = true`。分叉点由 `forkAsOf = currentProvider().inheritsParentContext ? parent.session.seq : void 0` 决定，spawn 拿到 `undefined`。
- **为什么 fork 在这里是错的选择**：它继承的不只是事实，还有**协调者的结论和错误**。一个 fork 出来的 verifier 读的是我的推理而不是工件，它签的 pass 属于伪独立——今晚四个真问题（全量全绿但工具全断、门禁空转、缺失分支、数字取自旧快照）全是「子代理没有我的前提」才发现的，继承前提的那个不会去质疑。
- **规则原文**：成员在全新上下文里运行、永远看不到本对话，所以简报必须自包含；需要对话里已知的信息时，**把它摘进简报，而不是 fork 上下文**——你知道自己压掉了什么；**fork 出来的意见永远不能算独立验证**。
- **结构性回归**：新增 `test/fresh-context.test.mjs`，直接读 `src/runtime.js` 断言 `startActivation` 用的是 `provider: 'spawn'`、全文件不出现 `provider: 'fork'`、且缺 provider 时必须显式失败（`getProvider('spawn')`）——策略管不到代码，这条管得到。
- **顺带修掉发布闸门的一个结构性脆弱点。** 出闸时浏览器检查红了 29 条，报 `React UMD files were not found`：`findReactUmd` 的搜索路径最后一条是 `N:\pi-tmp\swarm-preview-deps`，而 AGENTS.md 要求「任务收尾把 `N:\pi-tmp` 清掉」——**闸门依赖的目录正好是规则要求清理的临时卷上目录**，清一次就红一次，只能靠重新 `npm install` 糊过去。现在把 `react@18.3.1` / `react-dom@18.3.1` 收进仓库自己的 devDependencies，搜索顺序里 `node_modules` 那条会命中，**闸门自包含，不再依赖外部临时目录**（真 Edge 43 条随即全过）。
- 验证：`npm test` **413 项 384 通过 / 0 失败 / 29 跳过**（新增 2 条：一条锁协调者措辞，一条锁 provider 名字）。

## 0.9.30 · 2026-12-16 · 正式版

- **只发改版说明里的两个数字，因为那是发版面。** 0.9.29 的验证行写的是 `410 项 381 通过` / `seam 三件套 20/20`，而**提交进去的树实际是 411/382 和 21/21**——成员在提交前把第 13 条用例（`PATH` 指向空目录模拟 git 不可用）加进了工作树，我的数字取自那次之前。**这已经是今晚第二次犯同一个错**（0.9.15 也是数字取自旧快照）。
- 顺带把那条用例的价值记下来：新报错里的 `or git is unavailable here` 这半句原本没有任何用例走到，只有「路径写错」和「commit 真没有」被覆盖；补上之后四种失败原因（无仓库 / 非 git 仓库或 git 不可用 / sha 不存在 / 存在但没合并）各有独立断言且文案互不重叠。
- 零代码改动。`npm test` **411 项 382 通过 / 0 失败 / 29 跳过**，seam 三件套 21/21。
- **反复出错的地方记在这里**：发版数字必须取自**最终提交那棵树**，不能沿用开发过程中的某次运行。两次都是靠外部评审抓到的，我自己没发现——说明「写完跑一次再提交」这个动作我执行得不稳定，下次要么改成提交后立刻复跑并核对，要么给发版脚本加一道自动比对。

## 0.9.29 · 2026-12-16 · 正式版

- **推断不出仓库时，从「记一笔 false 放行」改成拒绝收队。** 0.9.28 遇到仓库不可推断时只把 `commitVerified` 记成 false 就放行——而那个字段**没有任何消费者**，等于给闭锁开了个后门。这条路在本会话就有得走：成员 cwd 是 `D:\pi`（不是 git 仓库），不传 `seam_repo` 就静默跳过全部校验。现在直接拒绝：

  ```
  Cannot check the seam commit <sha>: no repository could be inferred.
  Pass seam_repo with the absolute path of the repository that commit lives in — evidence nobody can check is not evidence.
  ```

- **`does not exist` 不再一句话盖住三种原因。** 之前不管「sha 真不存在」「git 不可用」还是「`seam_repo` 路径写错」，报的都是「commit 不存在」——排查时只能猜。现在先用 `rev-parse --show-toplevel` 探一次：不是仓库就先报**仓库问题**，是仓库再报**commit 问题**。
- 验证：`npm test` **411 项 382 通过 / 0 失败 / 29 跳过**；seam 三件套 21/21（其中第 13 条由成员补上：把 `PATH` 指向空目录模拟 git 不可用，`finally` 恢复后同一条调用必须重新通过——此前 "or git is unavailable" 那半句没有任何用例走到）。改契约同时同步了三条按旧契约写的用例（`seam.test.mjs:61`、`seam-gate.test.mjs:145`、`seam-gate.test.mjs:257`），并把「指向不存在的 `seam_repo`」那条的预期从「commit 不存在」改成「仓库问题」。
- 这两个问题都是成员在收队前独立发现的（`@developer-2` 报 1(a) 与「三种原因混一句」，`@reviewer-8` 在 #13 残余里标记 S-2），不是我自己看出来的。

## 0.9.28 · 2026-12-16 · 正式版

- **「commit 存在但没合并」从软信号改成硬拒绝。** 0.9.27 只校验了 commit 存在，`is-ancestor` 的结果只记成 `commitOnHead: false`——一个没人会读的布尔。审计者指出：那等于「拿别的分支的 / 拿还没合并的」照样能过，0.9.27 的承诺是空的。现在 `exists 但不在 HEAD 祖先链上` 直接抛错：

  ```
  The seam commit <sha> exists in <repo> but is not on the line HEAD is on.
  Either merge it first, or point seam_repo at the checkout whose HEAD is the merged line.
  ```

  三种状态因此明确分开：**不存在**（`cat-file` 128）、**存在但没合并**（`is-ancestor` 1）、**在合并线上**（都通过）。
- **seam 校验抽成 `src/seam.js`。** 之前它埋在 `tools.js` 里，单测够不着，只能靠真机跑一轮才知道对不对。现在 `verifySeamCommit(seam, repo)` / `resolveSeamRepo(members, explicit)` 可独立测试。
- **补上「工具胶水」的覆盖缺口——这条是本轮最有价值的产出。** 评审在发版前抓到一次在途断裂：`tools.js` 的调用点没跟上 `seam.js` 的新签名，多 worker 轮次的收队全断，**而全量套件依然全绿**。原因：所有用例都直接调 `board.js` 的纯函数 `finish()`，**从来没有人走「工具参数 → seam 校验 → finish」这段胶水**。新增 `test/finish-tool.test.mjs`：真板（两个 worker 都签收）+ 真 git 仓库，从 `swarm_finish` 的 execute 入口驱动四条路径（无凭据拒 / 旁支 commit 拒 / 伪造 sha 拒 / 真 HEAD commit 放行且落 `commitVerified: true`）。
- 验证：`npm test` **409 项 380 通过 / 0 失败 / 29 跳过**；新增 19 条回归（`test/seam.test.mjs` 6 条锁模块语义、`test/finish-tool.test.mjs` 1 条锁工具路径、`test/seam-gate.test.mjs` 12 条由成员贡献、用真实 git 驱动三态）。全部用 `git init` 造场景，不手写 diff 形状。
- 已知边界：`is-ancestor` 判的是相对**被比对仓库的当前 HEAD**。若在另一个 checkout 里合并，必须用 `seam_repo` 指对，否则会被判成「没合并」——这是刻意 fail-closed。

## 0.9.27 · 2026-12-16 · 正式版

- **凭据里的 merge commit 不再只靠声明。** 0.9.26 的 `finish()` 已经强制要 `seam_commit`，但那个 sha 是协调者自己写的——编一个不存在的、拿别的分支的、拿还没合并的，都能过。现在收队前用**本地 git** 做两层零成本校验：① `git cat-file -e <sha>^{commit}` 确认这个 commit 在仓库里真的存在；② `git merge-base --is-ancestor <sha> HEAD` 确认它真的合进主线了。
- **刻意不做的事**：不重放那条命令、不 clone。跑任意命令的成本和风险不可控（可能拉起浏览器、跑全量套件），而「编一个不存在的 sha」才是最常见的敷衍——两件事的性价比差一个数量级。要指定仓库就用 `seam_repo`，不指定则从成员的 worktree/cwd 推断。
- **沉默不是通过**：校验结果一律写进 `finish` 的结构事实（`commitVerified` / `commitOnHead` / `repo`）。没推断出仓库时记 `commitVerified: false` 而不是省略——省略等于假装验过。
- 机制实测（本仓）：真 commit → `cat-file exit=0`、`is-ancestor exit=0`；伪造 `deadbeef` → `exit=128`；非仓库目录 → `exit=128`。
- 验证：`npm test` **390 项 361 通过 / 0 失败 / 29 跳过**；新增回归断言「没给 repo 不能假装验过」「给了 repo 且校验通过时两个字段都落盘」。
- 已知边界：`is-ancestor` 判的是相对**当前 HEAD**，若协调者在合并后又提交了一次仍成立；但若在另一个 clone 里合并，本机没这个 commit，会直接拒绝——那属于 `seam_repo` 要指对的地方。

## 0.9.26 · 2026-12-16 · 正式版

- **两条闭锁从措辞变成结构门禁。** 0.9.25 把「没跑合并线冒烟不得报整体可用」和「合并线检查做完才退休」写进了提示词——但提示词管不到工具本身：我当天刚写下这两条，转头自己就踩了「先退休导致报告永久悬空」。现在改成机器拒绝。
- **① `finish()` 拒绝没有合并线凭据的多 worker 收队。** 轮次里有 ≥2 个 worker 时，收队必须给出 `seam_commit` + `seam_command` + `seam_output`（commit 必须是 7–40 位十六进制），或者给出足够具体的 `seam_skip_reason`（≥8 字符）说明为什么这轮根本没有接缝。凭据写进 `finish` 帖的结构事实，可回放、可审计。单 worker 轮次不强制——没有接缝风险。`seam_self_verified` 用来标记「没有独立验收者、协调者自跑」，与独立通过区分开。
- **② `retire` 拒绝让报告永久悬空。** 成员只要还有未签收的报告（`report > 0 && verdict === 'pending'`），直接退员会被拒绝并提示先签收；确实要退，必须显式传 `void_reports: true`，该报告被作废**并记进板史**（`fact.voidedReport`）。此前的行为是：retire 把成员置 `killed` → review 只认 live → 那份报告永远没有任何人能签。
- 验证：`npm test` **389 项 360 通过 / 0 失败 / 29 跳过**；新增 2 条回归覆盖两个门禁的正反路径（有凭据/无凭据/不适用理由过短/单个 worker 不强制；有悬空报告拒绝/显式作废留痕）。`npm run release:check` 三道全过（guard、43 条真 Edge、lockfile）。
- 一个实现时的坑记在这里：用 PowerShell here-string 生成代码时 `\$` 会被原样保留，正则里就变成了「匹配字面美元符」，导致合法 commit 也被拒——是被测试抓出来的。

## 0.9.25 · 2026-12-16 · 正式版

- **退休时序：人退了就没人可问。** `retire` 立刻把成员置为 `killed`，`recipients()` 只认 live 成员，`facts.js` 也把 retired 签的 review 判无效。于是「合并后在板上问验收者」的前提是**它活到合并之后**——按「全部有 pass 就 retire」立刻收人，冒烟就退化成没人可问，闭锁条款只剩散文。现在写死：**合并线检查做完、merge commit 上了板，才退休成员**。
- **共享目录也算合并线。** 共享目录下没有每人的分支，协调者收口时那个 commit 就是合并线——点名它，而不是含糊说「合并后」。
- **跨模块冒烟从 worker 的验收项里搬走，交给「验合并线的人」。** 0.9.23 让协调者把跨模块冒烟写进同一批 worker 的验收项，但单个分支缺另一边：那条命令要么跑不起来，要么跑起来也证明不了接缝。现在写清：**它不进任何 worker 的验收项**，worker 只对自己的接口契约负责，端到端冒烟落在合并后的线上。
- **责任在运行时解析到唯一角色，不写成「A 或 B」。** 这一批有独立验收者：协调者**先合并**，再在板上点名验收者在 merge commit 上跑并等结论——这条由协调者声明，验收者不算自创检查；没有独立验收者（`self` 模式）：协调者自己跑，在 finish 摘要里记成 **self-verified**，绝不记成独立通过。两条路径都要报出跑在哪个 merge commit 上。
- **冒烟失败阻断这一轮，不阻断 worker。** 自身验收项已过的 worker 保持已验收——没过的是集成；「还没跑」也不是中性状态：集成未证实就不能把组合报成可用。
- **验收者侧补了合法通道和边界。** 协调者点名后跑合并线冒烟属于职责内，要报出所在 commit、回帖，且**不得把接缝失败记成对已通过 worker 的 `changes` 评审**——否则集成问题会被误判给个人重做。简报（开工前）与角色提示（运行期）两处同时下发；只改一侧，验收者就有权按「不跑简报外的检查」拒跑。
- 用例必须强弱可区分：给大数或边界输入，温和输入下两套实现常常一致，那种冒烟什么也证明不了。
- **采纳两条来自成员的改动**（越界但内容正确，如实记录）：① 有成员在未声明 `owns` 的情况下直接改了 `src/board.js`，把失败路由那句「不得把接缝失败记成对 worker 的 `changes` 评审」搬进了验收者简报——这正是我漏掉的一半（我写进了协调者策略，没写进简报），故采纳；② 另有成员新增了未认领的 `test/cross-module-smoke.test.mjs`（7 条，全绿），锁住「简报与角色提示必须同频」，与实现者自补的回归互补，故一并纳入。
- 验证：`npm test` **387 项 358 通过 / 0 失败 / 29 跳过**；`npm run release:check` 三道全过（guard 基线 `v0.9.22`、BROWSER PASS 43 条真 Edge、lockfile）；lockfile 与 `package.json` 的 0.9.25 一致。本改动只动服务端提示文案与回归，未触及客户端渲染。
- 已知 flaky：`api-push parses flags` 在全量并发跑时会因超时偶发失败（单独跑 8.5s 通过，全量里 4.8s 报错），重跑即绿。本次已观察一次，未修，记在这里以免下次被当成真回归。

## 0.9.24 · 2026-12-16 · 正式版

> ⚠️ 这一版**发布时没有写条目**（版本号与 lockfile 都升了，CHANGELOG 直接跳到 0.9.25）。补记在这里，避免审计轨迹缺一段。

- **跨模块冒烟的归属改成「运行时解析到一个唯一角色」，不写「协调者或验收者」。** 扁平并列的「或」在没人负责时永远落到「没人」——两个可选责任人互相等，失效还不可归因。现在的规则是：这一批有独立验收者，就由它验合并线；没有独立验收者（`self` 模式）才轮到协调者，且只能记 **self-verified**，不得记成独立通过。
- **端到端跨模块冒烟不进任何 worker 的验收项。** 单分支缺对端改动，那条命令要么跑不起来，要么跑起来也证明不了接缝。worker 仍然对自己的**接口契约**负责，端到端冒烟落在合并后的线上。
- **闭锁条款：没跑也不等于没事。** 冒烟失败阻断这一轮、不阻断 worker；但「根本没跑」也不是中性状态——集成未证实，就不能把组合报成可用。
- **给验收者补了合法通道。** 验收者简报原本写死「只跑简报里声明的那几条，不许自创替代检查」，所以协调者事后在板上说「请再跑一条接缝」，从验收者自己的指令看正是被禁止的行为，结局是被跳过或降级成「我同意」。现在简报与角色提示两处同时声明：协调者点名的合并线冒烟属于职责内，要报出所在 commit、回帖，且**不得把它记成对已通过 worker 的 `changes` 评审**。

## 0.9.23 · 2026-12-16 · 正式版

- **worktree 里的工作不提交，等于没交付。** 这是用户问出来的：「worker 干完有没有把文件提交到 git？」答案是**没有，而且没有任何一处要求它提交**。`enter_worktree` 会建分支、board 会告诉 worker 它在哪个分支上、协调者策略也写着「验收通过后把分支合并回主线」——但**分支上从来没人保证有 commit**。worker 把改动留在工作树里，分支仍等于 base，协调者去合并时没有东西可合。现在 worker 提示写死：在孤立 worktree 或自己的分支上工作时，`git add` + `commit` 之后才算交付，报告里要带上**分支名、commit 号、改了哪些文件**——**协调者合并的是分支，不是工作树**。
- **合并前要核对 commit 真的在分支上。** 协调者策略补一条：报告里点名了分支和 commit，还要确认那个 commit 确实在分支上；「工作树干净」不等于交付，「分支还停在 base」等于什么都没提交。
- **共享目录模式下由协调者负责最终提交。** 没有分支可分时，验收完的改动还躺在工作树里——现在明确由协调者收口前提交，否则整轮结束、改动未提交。
- **多个 worker 共享接口时，验收项里必须有跨模块冒烟。** 上一轮多文件任务实测暴露的：两个模块各自对自己的验收项全绿，拼起来仍然可以断（`csv` 若不 trim，`money` 的严格口径会直接 throw）。现在写进协调者策略：同一批里两个 worker 共享接口时，验收项必须含一条跨模块冒烟命令；**写不出这条命令，说明这个拆分没划清，不该并行**。
- 验证：`npm test` **379 项 350 通过 / 0 失败 / 29 跳过**；`npm run release:check` 三道全过（guard 基线 `v0.9.21`、**BROWSER PASS 43 条真 Edge**、lockfile）；新增 3 条回归分别锁住「提交才算交付」「合并前核对 commit」「共享目录由协调者提交」与「跨模块冒烟必填」。

## 0.9.22 · 2026-12-16 · 正式版

- **规格正文与可执行验收项冲突时，以验收项为准，且必须上报——不许静默选一个。** 来源是一次真实小任务：简报正文写「求和后按分四舍五入」（1.005+2.675=3.680 → 3.68），而验收项写的是 **3.69**（逐行舍入 1.01+2.68）。两个都是我自己写的，自相矛盾。当时那个 worker 做对了——按可执行的那条实现、在文件头写明口径、在报告里要求裁决——但这个行为是靠它自觉，协议里没有任何一条要求它这么做。
- 现在写进两处：worker 角色提示里「当简报正文与它声明的验收项不一致时，**验收项才是契约**：按它实现，并在报告里说明你这么做以及冲突在哪，绝不悄悄选一个」；协调者策略里「正文和验收项是同一份契约的两种描述，冲突时你要么修简报要么裁决，别让 worker 去猜——并且记住真正会被执行的是验收项」。
- 这条和 0.9.20 的 `revise` 是一对：发现冲突要么改简报（含验收项），要么改实现，不能两头都改一半。
- 验证：`npm test` **376 项 347 通过 / 0 失败 / 29 跳过**；新增回归同时锁住 worker 与协调者两侧的措辞。

## 0.9.21 · 2026-12-15 · 正式版

- **真机冒烟跑出来的缺口：`verify: 'self'` 时首版验收项在板上看不见。** 验收项原本只被摊进「验收者简报」，而 self 模式根本不建验收者——于是它只躺在成员的 `acceptance` 字段里，板上没有任何一处显示。**协调者代验时恰恰最需要看到它**，等于自己给自己发了一份看不见的验收标准。
- 现在 `plan()` 在 self 模式且声明了 `acceptance` 时，额外发一条给协调者的 `Acceptance for @x (coordinator verifies this one)` 帖，逐条列出 `命令 → 期望输出`；有独立验收员时不发（那时验收项走验收者简报）。
- 冒烟还顺带确认了这些能力在真实宿主上确实成立：self 模式不建验收员、`reviewer` 指向协调者、`revise` 替换验收项并发出「旧命令作废」通知、签收必须带残余风险、签收后才允许收队。
- 验证：`npm test` **375 项 346 通过 / 0 失败 / 29 跳过**；`npm run release:check` 三道全过（guard 基线 `v0.9.19`、**BROWSER PASS 43 条真 Edge**、lockfile）；新增回归同时断言「self 模式必须发、separate 模式必须不发」。

## 0.9.20 · 2026-12-15 · 正式版

- **改判终于能换验收项和文件归属了。** 之前 `revise()` 只写 `brief`/`briefNo`，`acceptance` 和 `owns` 原封不动——于是「验收标准变了 → 用 revise 改」这条路上，验收者手里跑的还是**上一版命令**，协调者以为门关上了，实际是旧标准在放行。这是评审点出的 M2，一直挂着。
- 现在 `swarm_manage` 的 `revise` 接受可选的 `owns` 和 `acceptance`：给了就整体替换，不给就保持原样（不静默清空）。换归属仍然走同一套重叠检查，**但会排除这个成员自己的旧声明**（否则换自己的文件必然撞到自己）。
- **改验收项时必须通知验收者**：`revise` 会在 brief 之外额外发一条给该成员的验收者，写明「旧命令作废，按这些重新验」，并把新的 `命令 → 期望输出` 逐条列出来；只改归属时也会通知新的范围。没有改动就**不发**这条通知，避免噪音。
- 验证：`npm test` **374 项 345 通过 / 0 失败 / 29 跳过**；`npm run release:check` 三道全过（guard 基线 `v0.9.18`、**BROWSER PASS 43 条真 Edge**、lockfile）；新增 3 条回归：改判替换验收项并发出作废通知、换归属撞别人被拒但换自己可以、不带 patch 时保持原样且不发通知。
- 说明：`acceptance` 的替换是**整体替换**而不是追加——验收标准是「这一版要跑什么」，追加只会让验收者跑一堆过期命令。

## 0.9.18 · 2026-12-15 · 正式版

- **真实浏览器用例进了发版闸门，不再默认 skip。** 那 29 条真 Edge 用例只有 `SWARM_PREVIEW_BROWSER_TEST=1` 才跑，默认全被跳过——也就是说默认门禁里**一条真实浏览器行为都没有**，而 0.9.8 那个发帖框偏上的 bug 恰恰是单测全绿、真实渲染错的形态。新增 `tools/browser-check.mjs`（`npm run test:browser`）并串进 `release:check`：默认必须真跑那 29 条，**跳过只能显式**（`SWARM_SKIP_BROWSER=1`），且会打印 `BROWSER: SKIPPED (explicit …)`——不允许用「默认 skip」冒充通过。实测这一步 68.5 秒、43 条全过。
- **签收必须自带「你没有覆盖的那一条风险」。** `swarm_review` 新增必填 `residualRisk`（至少 8 字符），它同时写进帖子正文和结构事实；`finish()` 额外门禁：结构化签收若没有记录残余风险，直接拒绝收队。此前 `evidence: "ok"` + `pass` 就能收队——验收退化成盖章。旧板的纯文本 review（没有 fact）豁免这条，否则历史回放会永远结束不了。
- 这是 Astra 对照分析里那条 80/20：把「轻量但诚实」从提示词希望变成结构上做不到。
- 验证：`npm test` **371 项 342 通过 / 0 失败 / 29 跳过**；`npm run release:check` = guard（基线 `v0.9.16`，有真实 diff）+ **BROWSER PASS（43 条真 Edge）** + lockfile 三道全过；新增 3 条回归（残余风险必填并落到两处、浏览器闸门跳过必须说出来、闸门确实接上了）。
- 已知边界：`revise` 仍不会更新 `acceptance`/`owns`（改了验收标准，验收者还跑旧命令）——这条留到下一版，因为要改协议字段而不是加校验。

## 0.9.17 · 2026-12-15 · 正式版

- **`verify: 'self'` 之前是死开关，现在真的能用。** 0.9.15 交付时它一条测试都没有，只有默认路径被覆盖。这次补测才暴露出根本问题：`facts.js` 的 `signedByReviewer()` 把签收人**硬编码成必须 `role === 'verifier'`**，所以协调者代验时那票永远被判定为无效 → `finish()` 一直报 `Independent verification pending`。也就是说这个「省掉一个 agent」的开关从发出去那天起就走不通。
- 修法：允许协调者作为签收人，**但只在它就是这个成员被指派的验收者时**（`worker.reviewer === 'coordinator'`）；有独立验收员时协调者仍然不能代签。语义没变——协调者不是作者本人，独立签收的约束保留。
- 补三条端到端回归：①`verify: 'self'` 不建验收员、reviewer 指向协调者、两个 worker 都走完「报告 → 协调者签收」后 `finish()` 能过；②有独立验收员时协调者代签仍被拒；③`auto` 目前等同 `separate`（按人数自动分级还没开启，用例把这个事实钉住，避免有人以为已经生效）。
- **关于「按人数自动分级」的更正**：我此前说它会让 1–2 人批次「卡死」，那个判断不准确。实测（`--test-timeout=15000`）显示：改动后是 7 个 runtime 用例和 8 个 board 用例**断言失败**（它们编码了「派工必有验收员」），其中一条断言失败后留下了未兑现的 promise，把整个测试文件拖住才看起来像挂死——**产品侧没有死锁**。真正不能工作的是上面那个 `signedByReviewer` 硬编码。这一版把堵塞点修掉了，但**默认分级仍没有开启**：开启要改约 15 处用例的预期，属于单独一版的事，且要先想清楚「1 个 worker 时没有独立验收」是不是真的可接受。
- 验证：`npm test` **368 项 339 通过 / 0 失败 / 29 跳过**；`npm run release:check` = guard（默认基线 `v0.9.15`，有真实 diff）+ lockfile 双 PASS；`lib/client.js` 已按 `tools/sync-wire.mjs --write` 与 `src/facts.js` 重新同步（这份内联副本有契约测试守着）。

## 0.9.16 · 2026-12-15 · 正式版

- **只改一句发版数字，因为那是发版面。** 0.9.15 的验证行写的是 `365 项` 之外的另一组数字（`364/335`）——那是在加完「真实 git 驱动改名判定」那条用例**之前**取的数，加完没重跑就照旧写进了 CHANGELOG。独立验收者用**精确的 +1/+1 差**当场抓到（它自己跑出 `365/336`）。
- 更正为 **365 项 336 通过 / 0 失败 / 29 跳过**（本次发版在干净树上重跑确定），并在原文里标明「发布时写的是 364/335、事后未复核」，不抹掉这笔账。
- 这一条本身没有任何代码改动。修它的理由和修 0.9.14 那句假声明一样：**发布说明可以写错，但不能明知写错还留着**——用户会拿它当验收依据。
- 顺带把这次抓错的方式记下来：+1/+1 的精确差不可能是随机波动，只能是「数字取自另一个快照」。以后凡是要写进 CHANGELOG 的数字，必须在**最终那次提交的树上**重跑，而不是沿用开发过程中的某次结果。

## 0.9.15 · 2026-12-15 · 正式版

- **帖子要短，引用帖号。** 角色提示补上 Astra 通用成员模板里那句原话的含义：引用早前帖子用 `#12` 而不是复述，原始日志留在本地只摘关键那一行——**每条帖子全队都要为它付上下文**。
- **验收要覆盖「接缝」。** 验收简报补一句：改动触及共享模块或其调用方时，要查模块之间那一道缝——**每个模块各自绿、合在一起仍然可以错**（跨页勾选三笔、导出只剩一笔就是这个形状）。
- **`swarm_assign` 新增 `verify`：`auto | self | separate`。** `self` 让小队伍不另派验收员，由协调者以验收者身份签收，**省掉一整个 agent**；`separate` 与旧行为一致（每四人一个验收员）。**`auto` 目前与 `separate` 同义**——把「按人数自动分级」做成默认这件事我试过并撤回：改完 8 个 board 用例失败、`runtime.test.js` 直接挂住（1–2 人批次走协调者验收时会卡死），在没有查清那个挂起之前不拿默认行为冒险。默认分级留到单独一版。
- **护栏补了四个真洞，其中三个是「写法上以为自己修了」。**
  - **纯 100% 改名**：`git mv test/foo.test.js src/foo.js` 时 git **只输出四行**（`diff` / `similarity` / `rename from` / `rename to`），既没有 `deleted file mode` 也没有 `--- a/`——0.9.14 只解析 `--- a/`，于是整条记录被丢掉，纯改名照样 PASS。现在直接解析 `rename from/to`。
  - **子目录改名**：`test/sub/foo.test.js`、`test/visual/foo.test.js` 名字仍像测试，但 test 脚本的 `test/*.test.js` 是单层 glob，它们已经不在套件里。现在从 `package.json` 的 test 脚本**推导真实 glob** 判断「是否仍被收集」，而不是看名字。这条同时消掉一类误报：`test/notes.md → src/notes.md` 这种非收集文件改名不再被当成搬走测试。
  - **护栏对自己失明**：0.9.14 的夹具豁免是整文件级的，`test/guard.test.mjs` 里断言真被削弱反而放行。现在只对「字形检测」豁免，断言计数照算。
  - **空转不失败**：`GUARD VACUOUS` 原本 exit 0，`guard && release-check` 链照样放行。新增 `--require-diff`（`release:check` 已接线），空 diff 直接断链。
- **回归夹具不再手写 diff 形状。** 0.9.14 漏掉纯改名的根因是夹具里手写了真实 git 从不产出的 `--- a/` 行——用例绿了、现实漏了。现在有一条用例**在临时仓库里真跑 `git init` + `git mv`，用 git 实际产出的 diff 驱动判定**，并先断言「真实 git 在这里不给 `--- a/`」。
- 验证（只列真正跑过的）：`npm test` **365 项 336 通过 / 0 失败 / 29 跳过**（⚠️ 0.9.15 发布时这里写的是 364/335，是加完真实 git 驱动用例之前取的数字，事后未复核——被验收者以 +1/+1 的精确差当场抓到，0.9.16 更正）；`npm run guard` 默认基线解析到 `v0.9.13` 并 PASS；护栏单测 **19/19**；五个独立 `git init` 探针仓库端到端跑 `node <guard> --base HEAD`：纯改名 → FAIL、改 `.md` → FAIL、搬到 `srcs/` → FAIL、搬到 `test/sub/` → FAIL、合法搬动 `test/old.test.mjs → test/visual/new.test.mjs` → PASS。
- 已知边界（下次别当成已修）：`package.json` 读不到 glob 时会退回名字启发式并在 stderr 打 `GUARD WARN`，此时子目录改名仍会漏；`**` 段目前按单层 `*` 近似；护栏仍是 diff 启发式，读不懂「实现里硬编码期望值」这类语义捷径。

## 0.9.14 · 2026-12-15 · 正式版

- **修护栏自己身上的三个洞——它们是独立评审实测出来的，不是推测。** 上一版把「走捷径」做成硬护栏，但 `@reviewer-5` 在真机 git 探针里发现护栏本身可以被绕过、可以误伤、还可以空转：
- **① 改名绕过（最严重）。** `git mv test/foo.test.js src/foo.js` 时 git 只给 `rename from/to`，既没有 `deleted file mode`，也没有 `+++` 内容行；而 `parseDiff` 只认新路径 `+++ b/`，于是整条记录被丢掉 → **GUARD PASS**。现在记录 `--- a/` 的旧路径，**测试文件被改名/搬到非测试路径视同删除**；rename 到另一个测试路径仍然放行（不误伤）。
  ⚠️ **更正（0.9.15）**：本条在 0.9.14 只修好了一半。当时只解析 `--- a/`，而**纯 100% 改名时 git 根本不输出 `--- a/`/`+++ b/` 这两行**（只有 `diff`/`similarity`/`rename from`/`rename to` 四行），所以纯改名仍然整条漏掉。0.9.14 的回归用例还手写了 git 从不产出的 `--- a/` 行，于是用例绿了、现实漏了——这正是它要防的那种「自述 vs 现实」缺口。真正的修复在 0.9.15。
- **② 发布时刻必然空转。** 默认基线是 `origin/master`，而发布时 `origin/master == HEAD` 且树干净 → 空 diff → 打印一个信息量为零的 `GUARD PASS`。也就是说我在 0.9.11/0.9.13 里写的「guard PASS（对比 origin/master）」在推送前不可能成立、推送后是空 diff，两种情况都证明不了任何事。现在默认改成**上一个发布 tag**（自动跳过指向 HEAD 的 tag），并且空 diff 一律打印 `GUARD VACUOUS` 而不是 PASS——**假 PASS 是护栏失效最隐蔽的形态**。
- **③ 在自己的 diff 上误伤。** CHANGELOG 里描述规则时写的 `assert.ok(true)`、以及护栏自身夹具里故意写的 `test.skip(...)` 字符串，都会被当成真实捷径 → 护栏在引入它的那个 diff 区间上必红，维护者只能学会忽略红护栏（那正好导致 ②）。现在豁免 `.md` 文档、护栏自身夹具、以及**代码注释行**。
- 验证：`npm run guard` 默认基线自动选到 `v0.9.12`（跳过指向 HEAD 的 `v0.9.13`）并 PASS；`npm test` **360 项 331 通过 / 0 失败 / 29 跳过**；护栏用例 10 → 14，新增四条：rename 到非测试路径被拦、rename 到另一个测试路径放行、注释/文档里的规则原文不算捷径、自身夹具不算捷径。
- 仍未修（评审同时点出，按风险留到后续）：`swarm_review` 的 `residualRisk` 还没进 schema（Astra 的 80/20）；`revise` 无法更新 `acceptance`/`owns`；强度检查只在「断言总数不变」分支做，`1 条 assert.equal → 2 条 assert.ok`（净增）仍放行；`expect().toBeTruthy()` 这类 matcher 弱化未识别。

## 0.9.13 · 2026-12-15 · 正式版

- **首条消息里简报正文不再重复一遍。** 子代理开工时拿到的第一条消息是 `Swarm objective → 你的公开简报 → 讨论板`，而讨论板里本来就有那条公开简报帖——同一段正文出现两次。512 字符的简报就是白付一遍上下文，而**每个成员每次开工都要付**。现在只有当简报正文确实已在将送达的文本里时才省略 `Your public brief` 段，其余情况逐字节保持原样；`Use swarm_report with brief: N` 提示仍然保留。定位来自用户的 Antigravity 对照分析，属「纯浪费、零判断风险」项。
- **护栏补三个真实可用的捷径（由 `@debugger-2` 实现，我评审后合入）。** 上一版 `npm run guard` 只认「脚本被删除」，实测这三类仍然全绿通过：① `npm test` 从全量套件改成只跑单个文件（脚本被**改弱**而非删除）；② `npm test` 改成 `echo tests passed` 这种永远成功的东西；③ `assert.equal(actual, expected)` 改成 `assert.ok(actual)`（断言总数不变，但强度掉了一档）。现在分别拦：解析 `"test"` 脚本的实际值，新脚本必须**保留原命令**（相等，或以原命令为前缀再 `&&` 追加），否则报「无法证明测试范围没有缩小」；新增强断言净减少检测（等值/异常/匹配类断言被真值断言替换）。JSON 解析失败 fail-closed。
- 护栏用例从 6 条增到 10 条，其中两条是**防误报**的：保留原命令并追加检查应放行、`echo` 里出现原命令不能当成执行了原测试。
- 验证：`npm test` **356 项 327 通过 / 0 失败 / 29 跳过**；`node tools/guard-shortcuts.mjs --base 7a3551c` 对本次改动 PASS（本次没有走捷径）；定向 `test/guard.test.mjs` 10/10；首条消息去重有专门回归（断言同一段简报只出现一次、且不再出现 `Your public brief`）。
- 一处协调失误记在这里：我在派 `@guard-1` 时没先看工作树里已有的未提交改动，把这两个文件又分了一次，导致 `@debugger-2` 的实现差点被覆盖。根因是**机制缺口**——`owns` 只比对还活着的成员的声明，自动建队进来的成员没有 `owns`，它已写进工作树的东西对后来者完全不可见。已列为后续改进项，本版不改。

## 0.9.12 · 2026-12-15 · 正式版

- **证据必须可复核：命令 + cwd/repo + HEAD，三件套缺一不可。** 起因是实测出的一个矛盾：两个验收者对着同一个 HEAD 报出 **342/313/0/29** 和 **301/300/1** 两个互斥数字，差异只能来自 cwd、测试子集与快照没说清——也就是说「复用 worker 的证据」在这一刻根本不可能，因为证据本身不可复核。现在验收者角色提示写死：引用任何结果都要给出**确切命令、它运行的 cwd/repo、以及运行时的 HEAD**，并明说「没有这三样的数字谁也没法复用」。
- **验收命令必须带绝对仓库路径。** `D:\pi` 不是 git 仓库（`git -C D:\pi rev-parse` 直接 `fatal: not a git repository`），而子代理的默认 cwd 往往就是那里。所以协调者策略与 `acceptance.command` 的参数说明都补上：命令要写绝对 repo 路径，必要时写 `git -C <repo> …`，结果依赖提交时还要注明期望的 commit。
- 验证：`npm run release:check` = guard + lockfile 双 PASS；默认套件 **351 项 322 通过 / 0 失败 / 29 跳过**；新增一条回归同时锁住验收者的三件套措辞与协调者的「绝对 repo 路径」要求。
- 说明：这仍然是**提示词层**约束。硬校验（`acceptance` 里 cwd 缺失即拒绝派工）需要解析命令本身，容易误伤（`node -e`、相对路径脚本都合法），本版没做。

## 0.9.11 · 2026-12-15 · 正式版

- **并行施工靠协议，不靠口头约定。** `swarm_assign` 的 worker 新增 `owns`（文件归属）：`src/board.js` / `test/board.test.js` 这样写，**归属重叠会被直接拒绝**，前缀关系也算重叠（`src` 覆盖 `src/tools.js`），并做归一化（反斜杠、`./`、大小写、尾斜杠）。两个 subagent 改同一行然后合并冲突的根源是"没人声明过谁的文件"，现在声明是强制的。
- **验收项必须可执行。** worker 新增 `acceptance: [{ command, expect }]`：验收简报会把它们摊开成「`命令` → `期望输出`」，并写明 *Run exactly these declared acceptance commands and compare their actual output*；跑不了就说明原因，**不许自创替代检查**。这是把「验收靠判断」改成「验收靠比对」的载体——之前 brief 是自由文本，验收者没有可执行的抓手，只能复算哈希、重跑全套。
- **验收简报改为 diff 优先。** 明确要求先读 diff 再看摘要：查改动是否越出 `owns`、是否真的实现了 brief 要的东西、有没有把断言削弱或删掉来让测试变绿；并补上证据绑定——worker 的测试输出只有在写明同一 base/head 时才可复用，快照一动证据作废。
- **走捷径进 CI 硬护栏。** 新增 `tools/guard-shortcuts.mjs`（`npm run guard`），把审查里真实抓到过、且当时全量测试全绿的三类捷径固化为阻塞项：①测试里断言净减少；②新增 `skip` / `only` / `todo`；③删除测试文件或移除 `npm test` 脚本。另拦 `assert.ok(true)` 这类永远为真的断言。`release:check` 现在串上 `guard`，默认对比 `origin/master`（可 `--base` / `GUARD_BASE` 覆盖）。**审查发现的问题写进护栏，而不是靠下一次审查再抓一次。**
- **协调者策略同步**：写清 `owns` 不得重叠、并行走 `isolated` worktree、**验收通过后主代理才合并回主线**、抓到捷径要落成 CI 护栏。
- 验证：`npm run guard` PASS（对比 `origin/master`）；`npm run release:check` = guard + lockfile 双 PASS；默认套件 **350 项 321 通过 / 0 失败 / 29 跳过**；新增 4 条归属/验收项回归 + 6 条护栏回归（含"正常新增测试不误伤""删旧断言补等价断言放行"两个防误报用例）。护栏本身用一段人造坏 diff 实测：5 类捷径全部被拦。
- 已知边界：`guard` 只覆盖测试侧捷径（断言、跳过、删文件、改脚本），不覆盖"实现里硬编码期望值"这类语义走捷径——那需要能读懂代码的检查，本版没做。另外 `owns` 是路径前缀匹配，不做 glob 展开。

## 0.9.10 · 2026-12-15 · 正式版

- **验收收窄：只核「结论所依赖的主张」，不再把整件事重做一遍。** 用户反馈验收反复去验不存在的问题——比如把作者已经给出证据的版本号、文件哈希、安装路径再算一遍，或者为确认一个数字重跑整轮测试；线性烧时间和 token，却几乎不提高置信度。
- 根因是验收者 brief 的原文：`Independently verify … exercise the stated acceptance criteria`。`exercise` 这个词把「判断」变成了「重演」，于是验收者照着作者的路径再走一遍，还会顺着自己的猜测扩到 brief 之外的范围。现在 brief 明确写死边界：读交付物、**只复算报告未证明或结论真正依赖的部分**、默认跳过已确立且无争议的事实（版本串 / 文件哈希 / 安装路径 / 第二次全量测试）；一次 verdict 一条消息，`pass` 必须附「未覆盖的残余风险」，`changes` 必须给 `file:line` + 观察到的行为 + 期望行为。
- 同步收窄了验收者角色提示（`agy-swarm:role`）：从「inspect … reproduce checks」改成「判断，而不是重演」。另外给协调者加了一句：写验收标准时只写真正能证明工作的那几个行为，**把产物自带的事实（版本、哈希）写成验收项，等于命令验收者去重做**。
- **顺手治了源头：团队模板里的三个默认简报同样是「全量审计」口吻。** `src/options.js` 里 tester / reviewer / security 的默认 brief 原本是「覆盖正常、边界和失败路径」「检查需求覆盖、兼容性、安全与测试证据」「检查输入边界、鉴权、数据暴露」，用模板建队时它们直接变成 worker/tester 的 brief，验收自然照着做全套。现在改成：tester 只跑本次改动的最小必要用例且不重跑已通过的全量套件；reviewer 只评审改动、只报可定位可复现的缺陷（`file:line` + 观察行为）、建议标非阻塞、不复核无关哈希与版本；security 只审改动触及的面、沿用已有结论、非本次引入的问题单独标注不作阻塞。developer 的默认简报也从「运行相关检查」收紧到「只运行本次改动相关的检查」。
- 验证：`npm run check` exit 0；`npm run release:check` PASS（0.9.10 与 lockfile 同步）；默认套件 **342 项 313 通过 / 0 失败 / 29 跳过**；新增回归锁住新 brief 的六个特征（judgement 而非 replay、只核 verdict 依赖的主张、默认跳过已确立事实、每份报告一次验收、`pass` 必须给一行理由 + 未覆盖风险、`changes` 必须给 `file:line` 与实测/预期），并做了一次 `src/` 全量源码扫描，断言旧文案（`exercise the stated acceptance criteria` / `Independently inspect each assigned report` / `reproduce checks`）不得回流；同时断言 worker 简报、协调者策略、完成门禁没有被这次改动带偏。
- 说明：这是**提示词层面的收窄**，不是硬性拦截——验收者真的想复算哈希也不会被拒绝。要硬拦截就得加「验收者不得执行 X」的白名单，那属于另一件事，本版没做。

## 0.9.9 · 2026-12-15 · 正式版

- **会话面板里的整块鲸群讨论板收成一行状态条。** 用户反馈主会话右侧「会话面板」里再显示一遍鲸群没有必要。查下来比"多余"更糟：那个位置（`conversation.session.panel.section`）和子代理头部 footer（`conversation.session.header.actions.subagent.footer`）挂的都是 `LivePanel → BoardPanel → LegacyBoard`，也就是 **0.5.0 之前那套旧界面**——三页签（讨论板/成员/关系图）+ 成员筛选 + 完整消息流 + 回放，被原样塞进只有几百像素高的 section 里，和「鲸群」视图、右栏标签是三份不同的实现。
- 现在两处都只画**一行**：`鲸群 · 进行中 · 3/5 完成 · 1 个待处理 ›`。点一下开右栏鲸群标签；宿主没给 `sessionId` 的槽位用 `sidebarRight.mounted` 兜底，仍然拿不到就渲染成不可点的纯展示，**不渲染死按钮**；没有鲸群时返回 `null`，完全不留空壳。
- 数据仍然读同一个 `agySwarm` 投影、复用同一个 `boardStats()`，没有新增 RPC；「待处理」= 状态为 `paused` 的成员数。
- `LegacyBoard` 组件保留，`/swarm` 命令回显（`CommandView`）里它仍然是对的——那里要看完整历史。
- 验证：`npm run check` exit 0；`npm run release:check` PASS（0.9.9 与 lockfile 同步）；默认套件 **333 项 304 通过 / 0 失败 / 29 跳过**；新增用例断言「渲染结果是单行 button、className 含 `agy-strip`、不再出现 ≥3 项的页签栏、点击开 `overview` 标签、`resolveSessionId` 兜底可用、无会话时 `disabled`、无鲸群时返回 null」。
- 已知边界：状态条只回答「还在跑吗 / 几条线几条完成 / 有没有要人处理」，想看消息流仍要进「鲸群」视图或右栏标签——这是有意的取舍，不是能力缺失。

## 0.9.8 · 2026-12-15 · 正式版

- **修右栏发帖框「侧栏拉宽后停在中间、下不来」。** 用户反馈：右栏一开始开得很窄，之后拉宽，发帖框就停在中间不再贴底。真机（Edge）实测确认有两个独立成因，必须一起治：
- **① 宿主把 `--dsh-composer-height` 注册成带 152px 初始值的 `@property`。** 宿主 `dsh-client-ui-conversation` 的 `ConversationRoot.module.css` 里有 `@property --dsh-composer-height{syntax:'<length>';inherits:true;initial-value:152px}`；注册过的自定义属性**永远拿不到 `var(..., 0px)` 那个兜底**，因为初始值本身就是合法值。而主会话只有自己的滚动容器会把真实座位高度写进去，右栏不是它的后代——于是右栏读到的是 152px，`position:sticky; bottom:152px` 把发帖框实打实吊在半空。实测：修复前 `bottom` 计算值为 `152px`，距滚动盒底 **168px**。
- **② 滚动盒到讨论板之间没有传递剩余高度，末端也没有 `margin-top:auto`。** 发帖框长在滚动盒内容末尾，`sticky` 只能把元素往上顶、**永远不能往下推**；内容比滚动盒矮时，它就停在正常流的位置（中间）。另外那个 `.agy-session-scroll` 原本是块容器，光给 `.agy-session-inner` 写 `flex` 根本不生效。实测（视口 560×3200，内容 3155px 矮于滚动盒）：修复前发帖框距底 **437px**。
- 修法：右栏形态下把 `--dsh-composer-height` 的偏移钉回 `bottom:0`（右栏里没有宿主输入栏需要避让），并把 `滚动盒 → inner → content → 讨论板` 整条链改成可伸展的 flex 列，末端用 `margin-top:auto` 吃掉剩余空间。内容够高时 `auto` 退化成 0，行为与改动前一致；主区形态（宿主滚动 + 宿主输入栏）完全不动。实测修复后：两种内容高度下距底均为 **17px**（= 滚动盒 `padding-bottom` 16px + 1px 取整），`margin-top:auto` 在内容变矮时吃掉 419.78px 余量。
- 验证：`npm run check` exit 0；`npm run release:check` PASS（0.9.8 与 lockfile 同步）；默认套件 **332 项 303 通过 / 0 失败 / 29 跳过**；真实 Edge 同一份渲染做 A/B（把旧规则用 `!important` 盖回去再测）复现并确认修复，420×1400 / 420×3200 / 560×3200 三种尺寸均通过。新增 4 条样式回归锁住「滚动盒是 flex 列」「三段可伸展」「末端 margin-top:auto」「右栏 bottom:0」，防止以后被同优先级的旧规则反超。
- 已知边界：本修复只覆盖右栏形态；主区形态仍依赖宿主发布真实座位高度，若宿主某天不再发布该变量（例如归档会话没有输入栏），主区发帖框同样会吃到 152px 的注册初始值。这条没有在本版改动，属于宿主契约变化的风险。

## 0.9.7 · 2026-12-14 · 正式版

- **补 0.9.6 没收口的两条绕过。** 0.9.6 把授权名单改成实时读 Host 服务后，还有两个入口没走新名单，安全审查用生产 `SwarmRuntime` 直接复现出来了：
- **① 退员产生的替补验收者会丢掉「来源」。** `retire()` 复制了原验收者的 `route`，却没复制 0.9.6 新加的 `routeOrigin`。结果替补节点的来源变成未知，而来源未知时的失败闭合推断是「路由 ≠ 协调者模型才算显式」——一旦被撤销的显式路由**恰好等于协调者模型**，就会被误判成继承而放行。现在 `retire()` 连 `routeOrigin` 一起继承，显式就是显式，撤销后替补照样激活不了。
- **② 冷恢复的 `pendingRoute` 只查了插件黑名单。** `restore()` 在把挂起的换模应用回去之前，只跑 `assertRouteAllowed`（鲸群自己的 `blockedModels`），没查 Host 名单。于是「切到 Kimi → Host 撤销 Kimi → 进程冷恢复」这条链上，仍然会 `model.select(Kimi)` 并把 `pendingRoute` 清掉，等于撤销失效。现在改成走 `assertMemberRouteAllowed`（黑名单 + 实时名单 + 来源判定一起），被拒就暂停该成员并**保留** `pendingRoute`，等策略变化后还能重试。
- 这两处都是「读名单的地方漏了一处」，不是模型设计问题；但正因为漏在边角路径上，不主动构造场景测不出来。
- 验证：`npm run check` exit 0；`npm run release:check` PASS（0.9.7 与 lockfile 同步）；默认套件 **332 项 303 通过 / 0 失败 / 29 跳过**。新增两条回归都按安全审查给的复现构造：①显式路由=协调者模型 + 只授权别的模型 + 退员 → 替补 `routeOrigin` 仍为 `explicit` 且激活被拒；②`pendingRoute` 指向已被撤销的显式路由 → 冷恢复 `select` 调用次数为 0、成员暂停、`pendingRoute` 保持 `true`。宿主矩阵（`release:check --channel rc`）本轮仍 SKIP，原因同 0.9.6：本机没有可指向的 DSH 运行时目录。

## 0.9.6 · 2026-12-14 · 正式版

- **修掉一个把自己锁死的授权门 bug（用户报的「恶性」）。** 鲸群一直从 Session 事件投影 `subagent/model-selection-policy` 读「允许的子代理模型名单」，但当前 DSH 已经把这个事件降级成仅日志的遗留记录——`@deepseek-ai/dsh-tool-subagent` 的 `src/model-selection-state.ts` 原文写着「Current releases neither append nor read it: delegation reads the Host setting at each call」。于是新会话里那个投影**恒为 `null`**，鲸群一律走「只能继承协调者模型」分支：用户明明在设置页勾了 `lingji/moma/kimi-k3.1-pro`，`swarm_assign` 照样报 `no authorized DSH child model route`。以前没被发现，是因为「协调者=目标模型」这条路径本来就不需要授权，把 bug 完全遮住了；连报错都还在劝用户「再去设置里勾一次」。
- 现在名单唯一来源是 DSH 的 Host 服务 `ctx.get('subagentModelSelection').allowedRoutes()`，**每次委派实时采样**；只有服务缺失（老 DSH）才回退旧投影。名单里的模型直接放行，不再要求与协调者同模型。
- **`human` 授权通道整个删掉。** 原来 `/swarm model` 带 `human=true` 可以绕过名单，但在当前 DSH 下绕过也没用——DSH 自己会在 spawn 阶段拒；留着就是一条看着能走、实际走不通的第二条路。现在设置页是唯一权威，人类命令同样受限（`/swarm model` 本身保留，它只管换模，不再兼「授权」）。按「如无必要，勿增实体」删掉，不留兼容分支。
- **规则建队的默认路由改为真正读 Host `defaultModel`。** 上一个修复里 `omittedRouteText()` 承诺「不传 route 就用 DSH 默认子模型」，但 `plan()` 与激活路径仍用协调者模型，文案与实际不符。新增 `resolveDefaultRoute()`：有 Host 默认就用它（并做黑名单、模型目录、并发变更三重预检），没有才继承协调者；新增 `routeOrigin`（`explicit` / `default` / `inherited`）写进成员投影，让「这个模型是谁选的」变成可判定的事实而不是猜测。
- **补三条授权绕过。** ① 已启动成员的显式路由在每次激活与投递前按实时名单重校（原来只在建队时校验一次，Host 撤销后仍能继续用）；② 替补验收者补写 `routeOrigin`，老看板没有该字段时按「与协调者不同即显式」失败闭合，不会被误判成继承而放行；③ 冷恢复应用 `pendingRoute` 前先按当前策略校验，被撤销就不应用。
- 已知限制：Host 撤销某模型后，**已经 spawn 出去的成员**不会跟着换模型——撤回等于杀进程，DSH 自己也只在 spawn 阶段把关。这条写在这里而不是假装能处理。
- 验证：`npm run check` exit 0；`npm run release:check` PASS（0.9.6 与 lockfile 同步）；默认套件 **330 项 301 通过 / 0 失败 / 29 跳过**（0.9.5 是 325 项）。新增用例覆盖：Host 实时授权放行（无遗留事件）、Host 撤销后拒绝、Host 抛 `INVALID_MODEL_SELECTION_SETTINGS` 原样传播且不回退、Host 默认子模型文案与**实际传给激活的 agentOptions.route** 一致（自动建队与手工 `swarm_assign` 各一条）、遗留投影只作为无服务时的回退且人类命令无法借它放行。宿主矩阵（`release:check --channel rc`）本轮 SKIP：本机没有可指向的 DSH 运行时目录，该项从未通过不等于通过。

## 0.9.5 · 2026-12-14 · 正式版

- **报错补上免授权出口，别再让人去点菜单。** 0.9.3 的文案只说「停下来让用户运行 `/swarm model`」，但**不传 `route` 就会继承协调者模型，本来不需要任何授权**（`board.js:201` 用 `spec.route ?? defaultRoute`，而授权校验只针对显式传入的 route）。于是一个只想干活的模型被自己的报错卡住。现在文案先给这条零成本路径并点名协调者当前模型，再给需要用户动手的那条。
- **自动建队失败不再只写日志。** 0.9.4 之前，规则钉死未授权模型时，自动建队失败只进 `logger.warn`，界面表现为「开了鲸群但没有队伍」，用户以为插件坏了，接着手动 `swarm_assign` 指定模型 → 撞上授权拒绝。现在这类失败会在板上留一张 `phase: 'stopped'` 的终局板 + 一条系统公告，写清被拒的 provider/model、两个出口，并可被 `swarm_board` 读到。终局板不参与 `boardIsLive` 判定，不影响下一轮开班，同一失败也不会重复刷屏。
- 只对「没有已授权子模型路由」这一类失败写公告；模型目录缺失、被黑名单禁用、以及取消/停止/换轮这类竞态仍然只记日志、不建板——避免每次被打断的启动都留下一张空板。
- 验证：`npm run check` exit 0；默认套件 **321 项 292 通过 / 0 失败 / 29 跳过**；真实 Edge **321/321/0/0**；新增用例做了反向变异（把公告接线去掉，断言立刻变红）。

## 0.9.4 · 2026-12-14 · 正式版

- **修「没配模型的成员被画成无关模型角色」的谎报头像。** 没配 `route` 的成员是常态（规则建队与手动派活默认都「继承协调者模型」），但 `Avatar` 在拿不到 `model` 时会走 `avatarSeedOf(name)` 把名字哈希成 0–10，落到任意模型立绘上。实算一批真实成员名：`verifier→Sonnet`、`verifier-2→GLM`、`verifier-3→Fable`、`verifier-4→Sol`、`audit-cloud→Astra`、`audit-policy→Fable`、`audit-messaging→Kimi`、`tester→MiMo`——它们实际跑的都是协调者的模型，头像却在谎报另一个模型。
- 现在头像语义是「这个成员实际跑的模型」：有 `route` 用它，没有则回退到**协调者当前模型**；悬停提示同时改为「继承协调者模型（<model>）」，中英都有。`monitor`（注视的眼睛）、`user`（火柴人）、`coordinator`（固定 0 号）三个特例的优先级保持不变、仍在模型判定之前。
- 副作用是**有意的**：同模型的多名成员现在长得一样——它们确实跑同一个模型，个体靠旁边的别名区分。
- 验证：`npm run check` exit 0；默认套件 **318 项 289 通过 / 0 失败 / 29 跳过**；真实 Edge **318/318/0/0**；验收者用像素级对比确认前后差异**只落在两个原本错画头像的圆内**（21852 px），并做了反向变异（删掉回退后旧行为复现、断言变红）。

## 0.9.3 · 2026-12-14 · 正式版

- **修「未授权子模型」的报错让模型自己绕圈。** 原文案是并列句：`Select an authorized DSH child model route, or ask the user to use /swarm model.` 读起来像「两个可选方案」，于是模型会去试「在 `swarm_assign` 里显式传 `route`」这条死路——而那道门检查的正是这个值，工具调用又走 `human = false`（`src/runtime.js:224-231`），**传参永远不可能自我授权**，否则模型就能给自己开任意模型。现在改成只有一个出口的祈使句：*「本会话没有已授权的子代理模型路由。停下来让用户运行 `/swarm model` 选择模型；给 `swarm_assign` 传 route 不能授予这个授权。」*
- 起因：其他会话里 AI 反复在「试 route / 猜是不是插件没配子模型 / 要不要问用户」之间循环。真正的机制是：会话投影里的 `allowedRoutes` 来自客户端模型菜单（`src/board.js:63` 监听 `subagent/model-selection-policy`），没有授权过就是 `null`，此时子代理只能沿用协调者当前模型；规则里钉死的其他模型一律被拒。
- 测试加强：`test/runtime.test.js` 现在断言新文案同时包含「没有已授权路由」「让用户运行 /swarm model」「传 route 不能授权」三个要素，并做了变异验证（把文案改回旧句，该断言立即变红）。
- 验证：`npm run check` exit 0；默认套件 **318 项 289 通过 / 0 失败 / 29 跳过**；真实 Edge **318/318/0/0**。

## 0.9.2 · 2026-12-13 · 正式版

- **概览时间线区块改成原生那种「数据列表」，不再是卡片堆叠。** 0.9.1 里每个任务是一张大圆角卡片，一屏只放得下 6 条；现在改成 52px 扁平行 + 细分隔线，一屏能看十几条。逐行补上：状态图标（完成=绿勾、进行中=蓝点、待处理=灰点、受阻=警示色）、彩色状态词、右侧 40×4px 细分条与百分比、子任务缩进体现层级。`打开 Timeline` 从居中独占一行移到标题区右上。
- **顶部加进度摘要**：绿色已完成段 + 蓝色剩余段的进度条、大号 `x/y`、以及「叶任务完成单元 x/y（非官方进度）」。
- **故意不显示总体百分比。** 原生 Timeline 的百分比是按 `timeShare` 加权归一算出来的（`dsh-timeline/src/tasks.ts:297-336`，`records.ts:76` 定义字段），同样的树会出现 `20/26` 却显示 `81.82%`；我们只有叶任务 `task.done` 二元组，自己除会与原生数字打架。**逐行百分比照常显示**（`done[0]/done[1]`，与原生同源），总体只给 `x/y` 并标注非官方。
- 无障碍：状态图标 `aria-hidden`，逐行进度条带完整 ARIA，长标题 `overflow-wrap:anywhere`；420px 窄栏无横向溢出。
- 验证：`npm run check` exit 0；默认套件 **318 项 289 通过 / 0 失败 / 29 跳过**；真实 Edge **318/318/0/0**；420px 下 `horizontalOverflow: false`。

## 0.9.1 · 2026-12-13 · 正式版

- **新增：概览页内嵌「时间线」区块。** 只读展示当前会话的 DSH Timeline：活动树标题、树数量、叶任务完成单元、任务层级与官方状态；点击任务或「打开 Timeline」调宿主 `sidebarRight.openTabIn(sessionId,'timeline')` 切到原生右栏页。数据直接读宿主投影 `useProjection('timeline')`（key 见 `dsh-timeline/src/projection.ts:90`），**不新增 RPC、不复制官方加权进度算法、不写死树数据**；仅在概览页挂载，切走即卸载。计数是对叶任务 `task.done` 元组的求和，文案明确标注「非官方进度」，官方进度仍在原生 Timeline 面板内。
- **「未启用」与「空树」拆成两种状态。** 宿主 `projection-store` 里 `undefined` 同时代表「插件未挂载」与「首帧未到」，所以给首帧 250ms 确认窗口：窗口内显示「正在确认 Timeline 是否可用…」，超时仍无投影才显示「Timeline 不可用」并给出启用路径；有投影但无树显示独立空态。此前未启用 Timeline 的用户会永久停在加载态。
- **`isolated` 缺 `cwd` 时给出可执行提示，而不是硬拒绝。** 会话 cwd 本身是 checkout 时不传 `cwd` 也能成功，所以只在 `swarm_assign` 返回串与 guard 文案上补「隔离树基于会话 cwd，若它不是 Git 仓库请带 `cwd=<checkout>` 重新指派」，工具缺失分支的报错保持原样。
- **`revise` 后的 `cursor` 拒绝文案给出行动指令。** 原先只报「Submit against the numbered brief you received…」，调用者读完不知道该结束回合还是换号。现在拆成三种成因分别给指令：非法号保留原文；引用了旧号但 `cursor` 已到 → 直接按当前号重交（**不要求结束回合**，否则白丢一轮）；引用了当前号但 `cursor` 落后 → 明确「结束本回合以接收最新 brief」。
- **HANDOFF 沉淀「编排与审计的十一条教训」**（`docs/HANDOFF.zh.md`）：含自动建队 brief 不带范围、先退休导致报告永久无法签收、全量测试不能在剥掉 `.git` 的副本里跑，以及协调者三次「把局部观测当全局事实」的实例与对策。
- 验证：`npm run check` 通过；默认套件 **318 项 289 通过 / 0 失败 / 29 项 Edge 条件跳过**；真实 Edge（`SWARM_PREVIEW_BROWSER_TEST=1`）**11/11**，含右栏 420/600px 四页无横向溢出；`lib/client.js` +235/−9、`src/tools.js` 与 `src/board.js` 为提示与文案层改动，`engines.dsh` 仍为 `^0.3.0-rc.1`。

## 0.9.0 · 2026-12-13 · 正式版 · 适配 DSH 0.3.0

- **兼容范围改为 `^0.3.0-rc.1`。** 之前声明的 `0.2.2-rc.5 || 0.2.3-alpha.4` 让 DSH 0.3.0-rc.1 以 `incompatible-version` 整包拒绝、插件在启动时被禁用。现在声明 0.3.x 全系列（含 0.3.0 的预发布版本）；0.2.x 宿主不再由本线支持，会明确被拒而不是半可用，0.2.x 用户改走同日的 0.8.15 `legacy` 线（下一条）。四个 `@deepseek-ai/dsh-*` peer 依赖同步到 `^0.3.0-rc.1`。
- **按升级指南迁移 `create_worktree`。** DSH 自 0.2.2-rc.4 起把这个模型工具并入 `enter_worktree`（既建又进），插件的隔离工作树提示、`beforeCheckout` 白名单与 `swarm_assign` 的能力探测仍指向旧名，导致 isolated worker 永远被挡在「先建工作树」这一步。现在统一改为 `enter_worktree`。
- 核对了其余被用到的接口在 0.3.0 上仍然成立：`ctx.sessionProjections.register` 的投影定义形状（key/stateVersion/stateSchema/init/apply/wire）、`ctx.tools` 的 `defineTool`/`guard`/`get`、`appendPluginRecord` 与 `SessionStore.flush`（后者已迁到 `@deepseek-ai/dsh-session-store`）、`ctx.subagents.startActivation` 的 `childId` 契约、以及 Client 侧的 `settings.section`、`settings.section.icon`、`sidebar.right.pane.tab` 与 `sidebarRightTabs` 服务。
- 发布检查收敛为单一 `rc` 通道（0.3.0-rc.1），并把 `@deepseek-ai/dsh-session-store` 纳入固定的依赖身份校验。
- 验证：默认 310 项 281 通过 / 0 失败 / 29 项 Edge 条件跳过；真实 Edge 310/310/0/0；本机 desktop profile 安装 0.9.0 后在 DSH 0.3.0-rc.1 上重启，`include:agy-swarm` 的 `fiberPhase` 为 `active`（此前是被 `incompatible-version` 禁用的空行）。

## 0.8.15 · 2026-12-13 · 0.2.x 兼容线（`legacy` 通道，发布晚于 0.9.0）

从 `v0.8.14` 起的分支 `legacy/0.2`，运行时只改一处；主线不受影响。发布位是 npm `legacy` dist-tag 与 GitHub `v0.8.15`（非 Latest），`latest` 仍是 0.9.0。

- **修 isolated worker 在 0.2.x 上开不了工。** `create_worktree` 在 DSH `0.2.2-rc.4` 并入 `enter_worktree`，旧代码仍按旧名探测，于是本包自己声明的 `0.2.2-rc.5` / `0.2.3-alpha.4` 上，`swarm_assign` 带 `isolated: true` 会直接报“Enable DSH's worktree bundle”而不肯开工。现在按宿主实际存在的名字探测（`enter_worktree` 优先，退回 `create_worktree`），工具描述、成员初始提示、`beforeCheckout` 白名单与 guard 文案都跟随解析结果。补两条单测覆盖「只有新名 / 只有旧名 / 两个都有 / 两个都没有」四种宿主。
- **放宽 `engines.dsh`，下界有据可依。** 从两个精确版号 `0.2.2-rc.5 || 0.2.3-alpha.4` 改为 `^0.2.2-rc.2 || ^0.2.3-alpha.4`：worker 启动路径要调 `ctx.subagents.rootOf()` 与 `ctx.subagents.resolveName()`，逐个下发 `@deepseek-ai/dsh-subagent` 比对后确认这两处在 `0.2.2-rc.1` 不存在、`0.2.2-rc.2` 才出现（`sessionProjections`、`defineTool`、`appendPluginRecord` 在 rc.1 已具备，不是卡点）。同步放宽四个 `@deepseek-ai/dsh-*` peer。
- 验证：默认 312 项 283 通过 / 0 失败 / 29 项 Edge 条件跳过；真实 Edge 312/312/0/0；npm 回读 tarball 与本地逐字节一致（1,068,136 B，`sha256 c111d724…`）。**以上均为「源码级 + 离线 harness + 真实 Edge 渲染」的结果，不含 0.2.x 真宿主验收**；`legacy/0.2` 冻结在 `a6c170c`，后续补丁另起 `0.8.16`，不改写已发布提交。

## 0.8.14 · 2026-12-13 · 正式版

- **文档修正（无运行时改动）。** README 的安装段落仍停在交付包时代的 0.8.7-rc.1 本地 tgz，改为 npm `@latest` 通用安装，并补上镜像滞后时的官方源写法；TESTING 的放行条件标题与安装命令去掉候选版号；ARCHITECTURE 的「适用版本」改成随 CHANGELOG 走的正式版表述。
- 验证：默认 310 项 281 通过 / 0 失败 / 29 项 Edge 条件跳过（本轮未改代码）。

## 0.8.13 · 2026-12-13 · 正式版

- **监控者不再借用模型立绘。** 监控者是结构角色（不跑模型），此前按名字哈希落到了 Sonnet 的角色上，看起来像「监控者用了 Claude」。现在与人类用户一样使用中性图形：监控者是一枚「注视的眼睛」，右上角带高光；中英文读屏「监控者（只观察，不跑模型）」。
- 协调者仍是 DeepSeek 鲸鱼娘（品牌位），模型成员按 \`route.model\` 取角色。
- 验证：默认 310 项 281 通过 / 0 失败 / 29 项 Edge 条件跳过；真实 Edge 310/310/0/0。

## 0.8.12 · 2026-12-12 · 正式版

- **修掉「设置里头像不跟模型」的真因。** `Avatar` 之前把名字预先哈希成数字种子再交给 `avatarSvg`，而 `normalizeSeed` 对数字种子直接返回、不会走模型映射——所以 0.8.10/0.8.11 的「按模型选角色」在界面上从未生效。现在传原始名字，模型映射先执行，认不出才退回名字哈希。
- 验证：默认 309 项 280 通过 / 0 失败 / 29 项 Edge 条件跳过；真实 Edge 309/309/0/0；预览探针确认同模型的两名成员头像 SVG 字节一致。

## 0.8.11 · 2026-12-12 · 正式版

- **用户头像换成手绘火柴人。** 上一版借用 15px 的 UI 人形图标，放大后发虚、和成员立绘风格也不搭；现在用 64×64 栅格、圆头圆角笔画自绘（`userAvatarSvg`），任意尺寸都清晰，仍用主题 token 上色。
- 验证：默认 309 项 280 通过 / 0 失败 / 29 项 Edge 条件跳过；真实 Edge 309/309/0/0。

## 0.8.10 · 2026-12-12 · 正式版

- **人类用户不再借用模型立绘。** DSH 没有把登录用户的头像暴露成客户端或宿主服务（客户端只有 layout/locale/sessions/slots/theme/timer/uiWorkspace/workspaces，宿主也没有 account/profile），所以 `user` 现在渲染为中性人形徽标（中英文 `avatar.user` 读屏），不再随机落到某个模型角色上。
- **设置页头像跟随所选模型。** 成员行的头像预览现在传 `worker.model`，改模型时预览同步换脸；角色名（无模型）仍按名字稳定取脸。
- 验证：默认 309 项 280 通过 / 0 失败 / 29 项 Edge 条件跳过；真实 Edge 309/309/0/0。

## 0.8.9 · 2026-12-12 · 正式版

- **头像按模型对应，不再随机。** 这些头像在上游本来就是「一个模型一个角色」（`assets/avatars/NOTICE.md` 记了出处：deepseek 鲸鱼娘 / kimi / glm / qwen / doubao / opus / sonnet / astra / fable / mimo / sol）。现在成员优先按自己的 `route.model` 选角色：同一模型在任何别名下都是同一张脸，协作者换模型后头像也跟着换；认不出的模型才退回按名字哈希。协调者固定 0 号（鲸鱼娘），即使它跑在别的模型上。
- 匹配按词元而不是裸子串：`qwen3-max` 命中 qwen、`claude-opus-4-1` 命中 opus，而 `solution-9` 不会误命中 sol。
- **未做（宿主能力缺口）：** 清理历史子智能体不可行——`sessions` 没有删除方法，`agents` 没有移除方法，`subagents` 只有 `interrupt` 与整棵树 teardown 的 `drainDescendants`，客户端也没有子智能体行列表的排序槽位（只有 `conversation.session.header.actions.subagent.footer`）。因此「开新一轮时删掉旧子智能体」和「原生入口倒序」都需要 DSH 核心提供删除/排序能力。
- 验证：默认 308 项 279 通过 / 0 失败 / 29 项 Edge 条件跳过；真实 Edge 308/308/0/0。

## 0.8.8 · 2026-12-12 · 正式版

**关系图连线上的交互时序。** 每条真实交互的连线上有一枚帖号徽标，点击/Enter/空格直接跳到该帖在讨论板的位置（复用现有原帖定位链路，不会顺手把通信筛成某个成员）。

- 徽标显示**绝对帖号**（如 `#12`），不是重排的 1..N：帖号天然有序，并与讨论板、导出、日志里的 `#编号` 对应。
- 同一对成员多次交互只显示首次帖号，完整帖序与次数进悬停提示与读屏文案（`#12 → #18 → #21`）。
- 提及图按真实 `from → to`；协作图的结构边回退到建立它的事实帖（执行者取简报帖、评审虚线取对应评审帖、监控边取 monitor 帖）。**找不到事实帖的边不显示徽标**，不硬编号。
- 回放拖动游标时徽标随窗口重算：早期交互退出窗口后徽标消失，不出现「未来的帖号」。
- 密集图不再重叠：徽标先沿自己的曲线选位，再以锚点做环形偏移（带细引导线），两轮都无零碰撞位置时**隐藏徽标**——绝不画已知重叠。被隐藏的边仍可在连线 tooltip 里读到首个相关帖、完整帖序与次数，图例也写明这一降级。
- 结构边 tooltip 用「首个相关帖」而不是「首次交互」，避免标称 A→B 却点开 B→A 的帖。

**验证**：默认 307 项 278 通过 / 0 失败 / 29 项 Edge 条件跳过；真实 Edge 307/307/0/0。密集板（9 成员 / 72 条有向边）在 1100 主区、1100 全屏、800×520 全屏、380 侧栏均 0 碰撞；1100 全屏可见徽标 56.9%、800×520 全屏 83.3%，其余两档 100%，隐藏策略已写入图例。3 人反向板与 8 人密集板两条新用例都用「剥掉修复」的副本验证过会变红。

## 0.8.7 · 2026-12-12 · 正式版

在 0.8.6 基础上并入第三方 0.8.7-rc.1 审查修复包，并由本仓修复其审查发现的阻断缺陷、补齐验收者显示名。rc.1 → rc.2 → rc.3 的完整过程见下方三个候选条目的记录；正式版与 rc.3 内容一致，仅在真机验收通过后改版本号。

**宿主协作语义**
- 恢复投递改为按收件游标判定（新增第 13 个 Remote `recoverMember`），回执区分排队/已接纳/暂停，并按轮次、成员、简报、报告、结论、游标做票据校验。
- 新增成员级调度器：同一成员换模与投递串行，其他成员照常；任务按根对象隔离，旧任务不会吞掉重开会话的新任务。
- **选择失败也会释放投递队列**（rc.2 修复）：此前「已有 capacity/closing 积压 → 换模失败 → 期间无新帖」会让积压留在板上却不再自动投递。
- 事实链区分「当前负责」与「实际签字人」：换验收员后旧签收不会记到接任者名下，多份待审按验收员聚合，返工归执行者。
- 配置允许整组或单人继承协调者模型（Provider/模型同时留空），只填一项会明确报错。

**界面**
- 讨论板证据按精确帖号定位，聚焦不再被新消息挤走，旧卡片 `#2` 不再匹配 `#200`。
- 「最新 ↓」移到输入区上方，不再遮挡发送按钮（380/420/900/1100 实测）。
- 大队伍关系图 1–32 执行者 × 四档窗口无重叠、无越界，可滚动。
- **验收者带显示名**（rc.3）：自动创建的验收者默认「验收 · 本组执行者显示名」，`swarm_assign` 支持 `verifier_display_name`；旧板退回角色名「验收者」。

**质量**
- 新增 `docs/Review&Debug.md`、`docs/功能TODO.md`、`docs/功能TODO-落地计划.md` 与 `TESTING.md` 异机验收清单。
- 默认 299 项 272 通过 / 0 失败 / 27 项 Edge 条件跳过；真实 Edge 299/299/0/0。
- 边界：自动化全部运行在本仓离线 harness（Host 为受控替身）与真实 Edge 客户端；真实 DSH 宿主/提供商/模型的验收以当次真机结果为准。
- 已知边界：工作树绝对路径与宿主错误文本会进入公开板与验收单导出，外发前需脱敏。

## 0.8.7-rc.3 · 2026-12-12 · 审查候选

- **验收者也有显示名。** 验收者由运行时自动创建，以前只有 `@别名`，在关系图与成员卡上和带显示名的执行者混在一起时会显得格格不入。现在默认显示名是「验收 · 本组第一个执行者的显示名」（无显示名时用别名）；`swarm_assign` 新增可选 `verifier_display_name`，显式传入时原样使用；替补验收者沿用原验收者的显示名。
- **旧板回退。** 对没有显示名的旧板（或历史记录），关系图节点退回角色名「验收者」，与协调者/监控者的标签风格一致，不再单独露出 `@别名`；`@别名` 仍是协议标识，`aria-label`/`title` 保留。
- 验证：默认 299 项 272 通过 / 0 失败 / 27 项 Edge 条件跳过；真实 Edge 299/299/0/0。

## 0.8.7-rc.2 · 2026-12-12 · 审查候选

- **换模失败也会释放投递队列。** rc.1 里，如果成员已有 capacity/closing 积压，用户再换模、原生选择失败，且期间没有新帖，调度任务结束后积压会留在板上却不再自动投递，只能等外部事件或手动恢复。根因是 `src/tools.js` 的 `switchModel` 只在选择成功后调用 `deliver`。现在无论选择成功、失败还是被取消，都会释放一次 outbox；失败仍原样抛出。新增回归：回退该释放即变红。
- **测试可信度修正。** `test/remote.test.js` 的端点委派用例改为按真实端点表 `ENDPOINTS` 构造，少委派一个 Remote 就会红；新增「恢复在 await 期间成员被退员」的回归（回退 `src/runtime.js` await 后的复查即变红）；真实 Edge 的恢复回执用例改名为「client」，并在注释里写明假 Remote 自己写游标，**不能**用来证明 Host 侧已接纳语义。
- **已知边界（本版未改行为，只写清风险）：** 工作树绝对路径会写进公开板 notice 并随报告进入验收单导出；宿主错误文本截断后进入 `fault`。把验收单外发前需要自行脱敏，后续版本再考虑白名单。
- 验证：默认 297 项 270 通过 / 0 失败 / 27 项 Edge 条件跳过；真实 Edge 297/297。

## 0.8.7-rc.1 · 2026-12-12 · 审查候选

- 宿主新增 `recoverMember`。恢复时核对轮次、成员与版本，只重试目标成员，回执区分排队、暂停和收件进度。已有公开及私信接口保持兼容。
- 新增按成员协调模型切换和投递的调度器。取消、退员、关闭与重开会话时隔离新旧任务。工具可退出共享建队等待。
- 统一收件、签收、别名及配置规则。允许整组和单个执行者继承模型。交接列表区分返工、待签和缺证，历史详情保留实际签字者。
- 修正讨论板证据焦点、旧帖定位、最新按钮与输入栏遮挡、大队伍全屏布局。统一当前板的证据索引。
- 增强验收快照容错、迁移前校验、锁文件一致性与临时目录清理。新增 [异机验收清单](TESTING.md)。本候选尚未完成 RC、Alpha 真实宿主及模型验证。

## 历史版本

- 0.8.6（基于 0.8.5，仅客户端）
  - 讨论板筛选栏按一个规格对齐：`--agy-control-h:40px` 同时管住搜索框、成员下拉与筛选图标；删掉早期 `align-items:flex-end` 时代留下的两处 `padding-bottom:9px` 基线补偿（栏早已居中，它把「N 条通信」顶高了约 4.8px）。窄屏换行后下拉吃满该行、计数靠右。380 侧栏 / 560 / 700 / 1100 四档实测：文字中心差 −4.8px→−0.3px，控件高度差 0.7px→0，计数右缘与栏内容右缘差 0。
  - 成员页头像可直接打开子代理会话：目录与旧网格两处都复用讨论板那套头像按钮（鼠标与键盘 Enter 一致），协调者/监控者保持静态头像，未启动与已退出成员保持禁用。顺带修掉旧网格的父会话缺陷——`parentSessionId` 原先取 `board.sessionId ?? board.id`，但正式 projection 没有 `sessionId` 字段，`board.id` 是随机 UUID，真实环境会把板子 UUID 当父会话；现在改取协调者 `member.id`（即 root session id），回归测试改用真实 `openBoard()` 输出，不再人为注入生产里不存在的字段。
  - 关系图补上验收者：新增 `verifier` 节点（已退出的不画），并画「协调者→验收者」与「被验收 worker→验收者」的评审虚线（按节点对去重）；提及图映射包含验收者，其收发的消息能落到自己的节点上。非全屏首行由既有节点的真实 bottomMost（含标签）推出，全屏复用同一批网格槽位，四个视口与全屏下圆两两不相交、标签不被裁切。
  - 图例新增「验收关系 / Review relationship」：此前评审虚线是蓝色虚线，而图例只有绿实线、蓝实线、灰虚线三项，等于画了线却不解释；现在图例色与 `.kind-review` 边一致，等待项的样式与提示文案未改。
  - 验证：默认 267 项 245 通过 / 0 失败 / 22 项 Edge 条件跳过；`SWARM_PREVIEW_BROWSER_TEST=1` 为 267/267/0/0（含四条 LegacyBoard 真实导航路径与四档筛选几何的 Edge 断言）。
- 0.8.5（基于 0.8.4，仅客户端）
  - 修正 0.8.4 的成员等待卡：协调者与 monitor 不再显示并不适用的「子代理等待/恢复」卡（它们的公开收件游标不代表工作队列）。
  - 验收员自己的等待文案改为「待你签收 @worker 的报告 #N」，不再错把 worker 写成签收人；中英文与 420px 右栏均已用真实 Edge 探针复核。
  - 其余行为与 0.8.4 相同；默认 258 项 240 通过、真实 Edge 258/258。
- 0.8.4（基于 0.8.3）
  - 右侧栏鲸群面板改为自己吃滚动：宿主右栏 tabBody 是定高 `overflow:hidden`，侧栏形态现在建立内部滚动区（`overflow-y:auto` + `scrollbar-gutter:stable`），讨论板/成员/关系图都能正常滚到底；主区形态仍交宿主文档滚动。
  - 讨论板头像可点：除协调者/监控者外，点任意成员头像（或键盘 Enter）直接用 `uiWorkspace.openSession({parentSessionId, childSessionId, mode})` 打开该子代理的会话页，可查看其思考与工具细节。
  - 完成 Astra TODO 的 P1 两项：成员行显示当前等待原因、最后已接纳帖号、待投递数，并提供单次「恢复投递」；成员卡增加「简报 / 交付 / 签收」定位链，点击跳到对应原帖，缺失时明确标出；复制摘要与导出验收单同源。
  - 新增「交接与恢复」摘要：只按已有事件列出未接纳投递、未签收报告与最后操作，打开面板不触发模型请求。
  - 仍未做：大板分页/传输性能、跨轮实际用量与费用、运行前配置诊断、跨进程投递恢复、运行中配置热更新（见 `docs/功能TODO.md`）。
  - 验证：默认 258 项 240 通过、18 项 Edge 条件跳过；`SWARM_PREVIEW_BROWSER_TEST=1` 为 258/258 全绿。
- 0.8.3（正式发布，基于 0.8.2）
  - 指派、简报、报告、评审和成员交接写入可选结构化记录。宿主、时间线回放、验收单使用同一套证据规则；旧记录保留原文，无法佐证时标为待核实。
  - 面板操作固定轮次与成员。收件人离开后保留草稿并等待重新选择；区分成员私信与协调者公开定向。重复发送有操作 ID，晚到回执不会清除下一条草稿。
  - 自动建队可随模式关闭或实例销毁取消，首笔写入前复核策略；满载时保留排队任务，已追平的收件游标直接跳过。RC 和 Alpha 使用各自公开的角色工具选择接口。
  - 迁移助手按 YAML 条目更新包名，安装由目标机包管理器同步依赖和锁。补齐 Alpha peer 范围，集中维护十二个 RPC 的身份与描述符。
  - 保留 0.8.2 的 README、界面截图、原有命令、工具名和页签。文档补齐普通消息真实模型验收、Remote 写参数、发布门禁入口和包内容边界。
  - 本版验收：RC 真机完成普通消息自动组队（7 worker + 2 verifier）与真实模型调用；默认 253 项 238 通过、真实 Edge 253/253；`release-check --strict` 双通道 exit 0。Alpha 0.2.3-alpha.4 仍只有契约与依赖门禁证据，未跑真宿主，不能宣称 Alpha 通过。
- 0.8.2：README 重写为面向使用者的短文档 + 5 张真实界面截图。
  - 结构：一句话 → 安装（npm / 本地 tgz）→ 两种开局 → 四页导览（配图）→ 设置页（配图）→ 命令速查 → 已知边界 → 文档。
  - 移出：0.2.1–0.6.3 的历史变更段落、实现与官方接口对照表、头像来源长文、组队预演与验收单的详细说明；这些内容分别在 CHANGELOG 更早条目、ARCHITECTURE、docs/ 与 git 历史里。
  - 新增 docs/images/ 5 张图（概览 / 讨论板 / 成员 / 关系图 / 设置页），由 tools/preview/render.mjs 用真实 Edge 渲染真实组件（演示数据），并裁掉预览壳。包内 files 增加 docs/images 与 CHANGELOG.md，保证 npm 页面能显示图片。
  - 运行时零改动。
- 0.8.1：**修复 0.8.0 的致命注册错误**（`typert: invalid invocation namespace "@tigaly/dsh-whale-pod"`，导致设置页读不到鲸群配置、DSH 启动即崩，只能禁用插件）。
  - 根因：Typert 的 namespace / Cordis service key 只接受 `[A-Za-z0-9_$.-]`，0.8.0 把带 `@` 与 `/` 的 npm 包名直接当 RPC 标识使用，违反宿主校验。
  - 修法：拆成两个身份。`PACKAGE = @tigaly/dsh-whale-pod` 只用于 npm 包名与 Web ModuleLoader id；`SERVICE = dsh-whale-pod` 用于 Cordis service key、Typert serviceKey/namespace、Remote namespace 与 `remote.<namespace>` 访问器；descriptor id 按官方格式 `<package>#<namespace>/<method>`。
  - 新增契约测试：`SERVICE` 必须匹配 Typert 段语法，且 descriptor 的 service/namespace 一律取 `SERVICE`，防止再次把包名当 RPC 标识。
  - 其余行为与 0.7.13 一致；**0.8.0 不要使用**，请直接装 0.8.1。
- 0.8.0：分发包改名为 **`@tigaly/dsh-whale-pod`**。
  - 改名动机：npm 上的 `dsh-agy-swarm@0.4.0` 是 higekibaka 维护的无关同名项目。为避免网络故障、registry 回退或手工搜索时误装另一套代码，鲸群从 0.8.0 起只使用 `@tigaly/dsh-whale-pod` 作为 npm 分发名。
  - 本次只改变分发/装载身份，不改变协作协议。冻结项包括：Loader `id: agy-swarm`；Session 记录键 `plugin:dsh-agy-swarm/change` 与 `plugin:dsh-agy-swarm/mode`；投影键 `agySwarm` / `agySwarmMode`；`/swarm` 命令；七个 `swarm_*` 工具；右侧栏 `id: dsh-agy-swarm` / `kind: agy-swarm`；设置页 `settings.section` 与 `settings.section.icon` 的 `id: agy-swarm`；命令 `definitionId: dsh-agy-swarm`。这些含旧字符串的值都是 legacy 协议/界面标识，不是 npm 包名。
  - 从 0.7.13 迁移（先备份 profile manifest 与已有的 `cordis.patch.yml`；desktop 将 `web` 换成 `desktop`）：
    ```sh
    dsh plugin --profile web remove dsh-agy-swarm
    dsh plugin --profile web add ./tigaly-dsh-whale-pod-0.8.0.tgz
    # 已有 override 时，先按 HANDOFF 1.1 更新其与 id 同级的顶层 name。
    dsh --profile web --dump-config
    ```
    第一条命令只用于移除旧分发包。配置中应只剩一个鲸群条目，且为 `id: agy-swarm` / `name: @tigaly/dsh-whale-pod`；同时不得出现 `name mismatch` / `skipping`，有效配置值也不得回落为默认值。重开原主会话后旧 board 仍在，因为 Session 记录键和投影键均未改变。
  - npm 发布前置条件与 `next` 先行流程见 [HANDOFF.zh.md](https://github.com/tigaly/dsh-agy-swarm/blob/master/docs/HANDOFF.zh.md)；在发布完成前，只能使用经过核对的本地 tgz，不要把 npm 安装命令当作当前可用入口。
- 0.7.13：修复右侧栏入口在真机上不出现。0.7.12 在 `apply` 里一次性探测 `sidebarRight`/`sidebarRightTabs`，而插件装配顺序晚于右栏 → 行/菜单入口被永久跳过（正文插槽却已注册，所以只看到半个功能）。现在整组「类型 + 正文 + 行/菜单入口」由 `ctx.inject(['sidebarRight','sidebarRightTabs'], …)` 在服务就绪时安装，`ctx.inject` 不可用时退化为 50ms×40 有界重试并告警；注册后 `tabs.get(kind)` 读回校验；re-inject/热重载幂等。验证：`npm test` 221/206/0/15，`SWARM_PREVIEW_BROWSER_TEST=1 npm test` 221/221/0/0。
- 0.7.12：把会话直达改成**右侧栏标签**（按用户实机反馈重做 F2），并按 0.7.11 增量评审修掉一批真问题。
  - F2 重做：`sidebarRightTabs.register` 注册「鲸群」标签类型 + `sidebar.right.pane.tab` 注册正文 + `sidebarRight.openTab` 打开；会话行图标/行菜单改为在**右栏**展开概览/讨论板/成员/关系图，正文复用同一棵 `SessionPage`（窄栏版式）。删掉了 0.7.11 里那套主区 View 切换（`viewBridges`/`selectView`/`activateWhale`/header 插槽注册）与 `#whale-pod/...` fragment 深链——前者在宿主里是空操作，后者桌面版没有地址栏。`sidebarRightTabs` 不存在时不注册入口，避免死按钮；冷会话按 `mounted` + `store adopt` 轮询重试，失败只提示不反向导航。
  - 设置保存不再清掉新策略：旧设置页提交时，未包含的字段取最新实时配置（显式 `[]` 仍可清空 `blockedModels`）。
  - 协调者唤醒补最后一道准入：`await publish` 之后、`root.followup` 之前再校验，命中黑名单则暂停协调者、零 followup 并留可见 notice。
  - 退员前校验替补路由：验收员路由被拉黑时拒绝退员并保留原指派，不再先写板后暂停。
  - 预演/验收单 CLI 输入保护：新增 `tools/file-identity.mjs`（`realpath` + `dev/ino`），两个 CLI 写前拒绝「`--out` 与输入同文件」的所有别名（大小写、8.3 短名、硬链接、符号链接），失败路径不写 out；预演识别内联 `- id:`、去 BOM、`disabled: true` 不再当启用预演。
  - 验收单不再丢报告：成员表外的报告进「无法归属」段；围栏内容不进命令结果；无证据的 `[pass]` 不算最终通过；退役验收者的历史签收仍有效。
  - 发布检查：拒绝用插件源码入口冒充宿主身份（改名「依赖身份」），新增 `--strict`（缺通道即非零）。
  - 建队顺序：候选板先在内存 plan+校验，通过才提交，超限不再先 append 再 close。
  - `package.json` 补 `@deepseek-ai/cordis`、`@deepseek-ai/schemastery` 的 optional peer 声明。
  - 验证：`npm test` 216 tests / 202 pass / 0 fail / 14 skipped；未能实测的项（暖会话切主区、真实右栏视觉、Alpha 通道）在文档中明确标注。
- 0.7.11：模型准入、会话直达入口与可复现交付链（F1 + F2 + R7 + R8 + R9 同树交付）。
  - F1 模型黑名单：新增 `blockedModels: string[]`（最多 64 条），一行一条 `provider/model`；按第一个 `/` 分隔并 trim 两段，model 内可继续含 `/`，大小写敏感精确匹配，不支持 provider-only 或通配。规则保存在归一化阶段拒绝命中项；手动/自动建队、首次/恢复激活、已启动成员续投递、Web `tell`、`/swarm tell`、插件换模和冷恢复选模均检查有效路由（含继承协调者路由），投影与 live 路由任一命中即拒，不静默替换模型。异步模型校验后按最新配置复检，公开投递在 flush 后使用同一份 fresh 成员快照，关闭校验期间改配置与新旧快照混用的 TOCTOU 绕过。
  - F1 运行边界：`running` 的公开当前回合不 retroactively 打断，不投递、不推进 cursor、不发新帖，下一次投递/激活才拦；新的 `tell` 私信无论 waiting/running 都先过策略。原生 `model/selection` 写入仅记录偏好、本身不拦，不宣称覆盖宿主原生所有即时切模路径。
  - F1 每轮人数上限：新增 `maxWorkersPerRound`（整数 1–32，默认 8），统计未移除 worker 与本批新增 worker；超限整批拒绝且不会先启动半支队伍。设置页提供黑名单与上限输入、校验及 Host 错误提示。
  - F2 会话直达：工作区侧边栏的会话行图标和会话菜单均可直接打开「鲸群概览」或「鲸群讨论板」；新增 `#whale-pod/<tab>/<sessionId>` fragment 深链，支持 `overview/messages/members/graph` 及 `board/discussion` 别名。每个会话用 `localStorage` 的 `agy-swarm:tab:<sessionId>` 恢复上次页签，坏值回退概览；未改投影协议或 Remote 端点。
  - R7 可复现检查：提交 npm `package-lock.json`；测试 loader 优先使用锁定的本地 devDependencies，并支持显式 RC/Alpha runtime 入口，移除个人临时路径依赖。新增 `npm run release:check` 通道身份检查与 RC/Alpha 矩阵，未提供 runtime 的通道明确 `SKIP`，不伪装通过；干净验收使用含 `.git` 的 clone/worktree。真实 Edge 的「回到最新」统一等待滚动稳定且确实到底，取代固定 sleep。
  - R8 组队预演：`tools/simulate-team.mjs` 改为只读 CLI，支持 JSON/YAML 配置、默认 desktop profile、`--text`、`--json`、`--out`、`--dsh-home` 与协调者路由覆盖；复用生产匹配和 plan，零 Host/模型调用，稳定输出不含 UUID/时间戳。超限保留完整名单并标记 `overLimit` / `limit.overflowWorkers`，未命中正常输出 followup；worker 与协调者黑名单都复用生产校验，root 命中时与真实建队一致拒绝。
  - R9 PR 验收单：新增 `tools/acceptance.mjs`、`test/acceptance.test.mjs` 与 `docs/ACCEPTANCE.zh.md`。从一轮 board JSON 或 `{ "board": ... }` 导出稳定 Markdown，包含目标、轮次时间、成员路由、逐成员报告、命令结果、指定 verifier 的返工/最终 pass、风险与数据缺口；支持 `--demo`、`--print-schema` 和 `--out`，不连接 Host 或重跑证据命令。
  - 集成验证：2026-12-10 最终工作树 `npm test` 为 **192 tests / 178 pass / 0 fail / 14 skipped**；`SWARM_PREVIEW_BROWSER_TEST=1 npm test` 为 **192 tests / 192 pass / 0 fail / 0 skipped**。RC 包通道已实测，Alpha 未实测，不声称 RC/Alpha 真宿主矩阵已全部执行。
- 0.7.10：按 0.7.8 外部评审修掉 3 个 P1 与 3 个 P2（清单见 `docs/REVIEW-ACTIONS.md`）。
  - P1 定向消息：宿主 `subagents.prompt(request, signal)` 的第二个参数是 `AbortSignal`，原先漏传，真实宿主抛 `TypeError`、收件数 0。现在传入一次性 controller 的信号，并把宿主返回的 `messageId` 透出。
  - P1 跨轮次停止：`post`/`tell`/`revise`/`removeMember`/`stop` 增加可选 `boardId`（客户端自动带上当前面板显示的轮次），与当前轮不一致直接拒绝——旧面板再也停不掉新一轮。
  - P1 停止后仍投递旧任务：`startConfigured` 在等待投递结束后复核轮次，已被停止/替换就不再给协调者补旧任务提示。
  - P2 重交报告仍显示「已通过」：工作线的评审必须绑定它所评的报告号（`@name #N`），旧评审自动失效。
  - P2 等待并发名额被换轮：`boardIsLive()` 增加「在途投递」判据（`runtime.busy()`），有 inflight 的一轮不算停摆。
  - P2 并发发帖回执错：`post`/`tell` 返回本帖编号，客户端按编号取帖生成回执。
  - 版本与验收：`package.json` 0.7.10；147 项测试全绿（含 18 项真实 Edge）。
- 0.7.9：头像出处与致谢口径修正（纯文档/注释，无运行时行为变化）。
  - `README.md` 头像段落改为致谢 `chen-006/meow-ai-arena` 与项目作者、说明用它的 11 张立绘作为界面角色头像；不再保留旧版对素材许可的推断式表述，也不再提及与本插件无关的另一个仓库。
  - 明确边界：上游该目录的 `NOTICE.md` 声明这些往期形象**不适用**其仓库级 MIT（大部分形象来自 B 站 ZipZipPipe），本插件只作界面内头像展示、不另行授权；新增随包分发 `assets/avatars/NOTICE.md`（上游中英文原文 + 派生说明）。
  - `docs/avatars-zh.md` 第二节由「用户授权」重写为「来源与使用边界」；`docs/HANDOFF.zh.md` 第 6 条与 C1/C9 同步。
  - 清掉随包发布的残留授权断言：`lib/avatar.js` / `lib/client.js` 头部注释、`CHANGELOG.md` 0.5.0 条目、`tools/preview/avatar-sheet.mjs` 标题。
  - `test/avatar.test.mjs` 的素材目录白名单扩为「11 张 WebP + `NOTICE.md`」，仍用精确 `deepEqual` 拒收任何多余文件。
  - 版本与验收：`package.json` 0.7.9；143 项测试全绿（14 项真实 Edge 按既有条件跳过）。
- 0.7.8：概览顶部不再把同一段话印两遍。
  - 修复：`board.title` 是 `objective` 首行前 90 字，短目标两者完全相同，概览的大标题与下面那行「目标」正文就成了「一大一小一模一样的字」。现在只在目标真的比标题多出信息时才显示：相等 → 不显示；标题是截断 → 只补 `…剩余部分`；自定义标题（`swarm_assign` 的 title）→ 仍完整显示目标。展开按钮的阈值也改按实际显示的那行算。
  - 版本与验收：`package.json` 0.7.8；143 项测试全绿（含 18 项真实 Edge）。
- 0.7.7：讨论板 = 人的异步指挥通道。
  - 新增：**定向消息可以选协调者**。协调者没有私有通道（它读的就是这块板），所以给它的定向留言会落成板上的定向帖（发起者 `user`、`to: [coordinator]`），由正常投递链异步交给它，其余成员也能在时间线上看到。
  - 新增：**公开发言的投递回执**。发完立刻显示「已投递给 @coordinator（异步送达…）」「已写入讨论板，但没有人被 @，成员不会收到通知」或「已私下发给 @x，不写入公开时间线」——此前不 @ 任何人就等于没送达，很容易让人以为发失败了。
  - 文案：公开发言的占位符直接写明「写 @lead 就是交给协调者」。
  - 预览：假 Remote 现在会真的解析 `@提及`（含 `@lead → 协调者`）并把这条写进假 board，UI 回执可以端到端验证。
  - 版本与验收：`package.json` 0.7.7；142 项测试全绿（含 18 项真实 Edge）。
- 0.7.6：没有 worker 的 board 不再「提醒」。
  - 修复：监控者在「全员安静」时发的 `All members are quiet while the swarm is open…` 会在**只有协调者和监控者**的 board 上反复触发，并作为一条 user 消息插进会话（真机反馈）。现在没有 worker 的 board（命令回退、等协调者派工）不再提醒——这种 board 根本没有「缺报告/缺评审」可言。
  - 保留原有去重：同一状态最多一条提醒，提醒本身不会重新拉起已结束的子会话（测试断言起点数量不变）。
  - 版本与验收：`package.json` 0.7.6；141 项测试全绿（含 18 项真实 Edge）。
- 0.7.5：自动轮次仍然插队（第三次真机复现）。
  - 修复：**没有规则命中时的自动轮次仍会注入 `Swarm objective: …`**。0.7.3 只堵住了「命中规则」那条分支，而 `startConfigured` 在无命中时会回退到 `start()`，那条路径照样 `root.followup` 一条 user 消息。现在 `startConfigured`/`start` 增加 `delivery` 参数：自动路径传 `prompt`（只写系统提示，绝不进会话记录），命令路径 `/swarm <任务>` 仍传 `followup`（命令文本不进模型上下文，必须显式交接）。
  - 无命中时的系统提示会说明「本轮只有协调者和监控者，请用 `swarm_assign` 自己派工」，避免协调者不知道该建队。
  - 契约测试补齐三条：自动+无命中不插队、自动+命中不插队、命令路径必须插队。
  - 版本与验收：`package.json` 0.7.5；140 项测试全绿（含 18 项真实 Edge）。
- 0.7.4：两处排版微调（真机反馈）。
  - 讨论板：头像下方的角色名 10px → **12px**（标签盒同步加宽 14px，四字名不再折行）；发件人 `@A → @B` 之前不同高——旧版 `.agy-post-recipients` 自带 `margin-top:5px` + `font-size:11px`，把收件人压成小字并下沉半行，现在收件人/箭头与发件人同为 14px 且按基线对齐。
  - 关系图：名称与头像之间的空白从约 36px 收到 **7px**。做法是把节点「脸块」高度从整个节点圆收到「圆心 + 头像半径」，头像贴住脸块底部（仍精确落在圆心），名称紧随其后；回归断言改成「名称不得压住头像，且与头像间距 ≤ 24px」。
  - 版本与验收：`package.json` 0.7.4；138 项测试全绿（含 18 项真实 Edge）。
- 0.7.3：鲸群模式「开着却不建队」与自动注入「插队消息」两个真机缺陷。
  - 修复：**停摆的 active board 会把后续消息永久挡掉**。0.7.2 及之前只要 `phase === 'active'` 就拒绝新一轮，而一轮没收尾（协调者忘了 `swarm_finish`、会话被压缩、用户直接关掉）就会永远 active —— 表现为「模式开着，上两轮也没建队」。现在只有真正在跑的一轮才拦（非协调者成员 `working`，或最近 `max(2 分钟, quietMs)` 内有帖子）；停摆的一轮让位给新一轮，`open()` 用同一判据，手动 `/swarm` 不再被卡死。
  - 修复：**自动建队不再插一条 user 消息**。原来会 `root.followup` 一条「`Swarm objective: … Assignments were created automatically by rules: …`」，在会话里排在用户消息后面等着插队；现在改为 `systemPrompt.section('agy-swarm:role')` 的协调者分支下发同样的信息（规则名、成员已有简报、不要重复建队），不写进会话记录。手动 `/swarm <任务>` 仍用 followup（命令文本不进模型上下文）。
  - 配置：把 `refactor` 别名对齐为 `refactorer`（重构工程师），让旧舰队里的 `@refactorer` 也能取到中文显示名。
  - 版本与验收：`package.json` 0.7.3；138 项测试全绿（含 18 项真实 Edge）。
- 0.7.2：真机反馈两处收口（显示名补齐 + 关系图进度）。
  - 修复：**验收通过的 review 帖发给协调者**（只有返工才发给执行者），而工作线判定只看收件人 → 通过的执行者在关系图里永远停在 2/4、协调者节点「已完成 0/5」，概览却按 `verdict` 显示 4/4。现在「已评审/已通过」按正文 `@别名 #报告号` 归属，并支持回放（放到第 N 帖时只算前 N 帖）。
  - 修复：概览与关系图改为**同一份工作线判定**（都按 posts 推进），概览的「已完成 N/M」、完成明细与团队卡统计全部改用该结果，读数不再两套。
  - 修复：消息头像下方的标签补上角色兜底（显示名 → 实时配置 → 协调者/监控者/验收者/执行者），不再出现「有的有名字有的空着」；`role.worker` / `role.monitor` 原本是英文 Worker / Monitor，现已中文化。
  - 修复：关系图里监控者节点主标签改为「监控者」（原本显示 `@monitor`），进度行显示状态而不是重复角色名。
  - 修复：单段简报不再把整段重复印成工作线第二行（`acceptance` 只取简报的第二段）。
  - 预览夹具加入监控者节点与一条 monitor 帖子，覆盖监控者的图形与标签。
  - 版本与验收：`package.json` 0.7.2；134 项测试全绿（含 18 项真实 Edge）。
- 0.7.1：显示名真正落地 + 三处版式收口。
  - 根因：`src/board.js` 的 `memberSchema` 没有声明 `displayName`，zod 在投影 `apply` 与 `wire` 两处把 `plan()` 写入的显示名胜静默剥掉——0.7.0 的显示名因此从未出现在任何界面上，所有成员只剩 `@别名`。现在 schema 显式声明该字段，并有回放/wire 两条回归测试。
  - 修复：`src/config.js` 的 `resolveAutoAssignment()` 补上 `displayName`，按规则自动建队不再丢显示名（此前只有显式 `swarm_assign` 能带）。
  - 新增：从角色创建成员时自动填角色标签作为显示名（重构工程师 / 测试工程师…）；切换角色会跟着换，手填的名字不会被覆盖；「重置角色」恢复角色名。
  - 新增：设置页「已配置团队」右上角「补齐显示名」按钮，按角色名给空显示名的成员补一个可读标签（只补空值、只影响界面）。
  - 新增：会话页读取实时配置里的 `alias → displayName`，给「建队时还没有显示名」的老舰队兜底；用户在设置里补名字后，重新进入「鲸群」页签即可看到（快照 → 实时配置 → `@别名`）。
  - 修复：工作线卡片原本两行都在印同一段简报（标题 = 简报首行，第二行在单段简报时回退成整段），身份信息被挤掉；现在首行固定为「@别名 · 显示名」，第二行是任务摘要，只有简报确实有第二段时才追加一行。
  - 修复：讨论板发帖框比消息卡宽 40px——它原本挂在 stage 上，宽度按整块面板算；现在长在讨论板内部，宽度由同一套内边距决定（实测 420/600/768/1000/1200 宽度下与消息卡的左右边界误差均为 0），并去掉讨论板尾部空白，滚动到底时不再和宿主输入栏露出空隙。
  - 新增：消息卡头像正下方显示成员显示名（最多两行，别名仍在正文首行），解决「只知道 @别名，不知道是谁」。
  - 修复：面板关系图上方的 300px 空白——任务行被「监控带」整体下推、协调者仍按旧公式居中导致错位；现在行位置由 `ROW_TOP`/`ROW_GAP` 直接推出，协调者取首末行中点，画布高度仍由最底部节点反推（实测顶部留白 18–24px）。
  - 版本与验收：`package.json` 0.7.1；测试 129 项全绿（含 14 项真实 Edge 检查）。
- 0.7.0：新增成员显示名 `displayName`（可选，可中文）——成员卡、关系图主标签、消息作者按显示名展示，协议标识 `@alias` 与提及/验收匹配不变；设置页与 `swarm_assign` 均可填；控制字符清理 + 24 字上限，未填回退 `@别名`。
- 0.6.5：仅文档与预览夹具——安装示例统一到当前版本、交接文档基线刷新（含 lockfile 同步提醒与 C1–C10 清理清单）、`tools/preview/fixtures.mjs` 去掉 0.3.0 旧语义（版本号、像素头像、11 端点、kind=message）。运行时零改动。
- 0.6.4：仅文档变更——补齐 CHANGELOG 0.5.0–0.6.3、新增 ARCHITECTURE / HANDOFF 两份文档、校正 README「测试随包提供」与安装版本示例、修正 TESTING 的 `--layout host` 拼写、旧 UI 文档加历史横幅。运行时零改动。
- 0.6.3：关系图去掉节点外框（一圈一人后外环只是噪声），悬停改为头像外发光、协调者淡色描边；画布高度按「所有节点最低点 + 24px」贴合内容；监控者节点不再留空标题行。
- 0.6.2：监控者从协调者节点拆出独立成圈——非全屏排在协调者下方并把任务整体下移（无监控者不留带），全屏占用正式网格槽位；监控者不再自指「验收 @monitor」、不再显示 `undefined/0`；画布不再留大片空白。
- 0.6.1：留言板改卡片式，与消息卡同宽并吸底常驻（按 `--dsh-composer-height` 避开宿主输入栏）；375 窄屏压缩高度（输入行横排、隐藏底部提示行、提及行横向滚动），高度 310px → 163px。
- 0.6.0：留言板吸底不再随滚动消失；关系图一圈一人（验收者只作文字标签）；角色名字号 13px → 17px，「最新 ↓」上移避免压住发送按钮。
- 0.5.7：修全屏底行节点标签被画布裁切（超出 31px、进度行不可见），全屏排布改为在「画布高 − 标签高」内居中；新增逐子项与边界断言，并用变异测试确认可抓回归。
- 0.5.6：修全屏标签被压扁（labelHeight 60→84）、任务标题硬截 14 字改由 CSS 省略号、紧凑首行下移、多余头像显示 `+N`。
- 0.5.5：修「验收 @ @name」双 @、带验收者的节点丢失任务标题、协调者自指验收三个标签回归；行距容纳标签。
- 0.5.4：关系图文案与图形对齐圆形（协作图），「验收 @name」对比度提升至正文级 token，新增「不得写死色值」与「文案不得出现旧形状名」两条回归。
- 0.5.2：关系图节点由正六边形改为圆形（用户要求，圆形只有「圆心距 + 半径 ≤ R」一条判定）；圆内头像留 3px 边距、放不下显示 `+N` 而非越界。
- 0.5.0：头像换成 11 张真实角色立绘（256px WebP 内联，全套约 150KB；出处与限制见 `assets/avatars/NOTICE.md`），协调者固定 DeepSeek、按名字哈希稳定分配、退出成员灰度。
- 0.4.2：会话面板改为「宿主滚动 + 吸顶页签」，修掉真机讨论板滚轮失效（根因 `overflow:auto + overscroll-behavior:contain` 吞掉链式滚动）；自动滚底兼容面板/宿主祖先/window 三种滚动器，「最新 ↓」固定到视口并按 `--dsh-composer-height` 避让输入栏；关系图节点改回正六边形（`rx = ry·2/√3`，原 1.45 宽高比导致压扁；0.5.2 起已改为圆形）；离线 harness 复刻真机 DOM 链并新增 2 项回归用例。
- 0.3.1：字号/圆角对齐 DSH token。
