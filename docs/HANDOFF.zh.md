# Whale Pod 交接与发布 SOP

> 交接基线：`dsh-agy-swarm` **0.6.4**，`master@d75e31a`（0.6.4 与 0.6.3 运行时完全相同，仅文档变更）
>
> 源码：`D:\pi\dsh-agy-swarm`
>
> 上游：[GitHub `tigaly/dsh-agy-swarm`](https://github.com/tigaly/dsh-agy-swarm)
>
> 架构依据：[ARCHITECTURE.zh.md](ARCHITECTURE.zh.md)

## 1. 当前状态与发布位

| 项 | 当前事实 | 接手后先做什么 |
| --- | --- | --- |
| 版本 | `package.json` 为 0.6.4（运行时与 0.6.3 相同，仅文档变更）。 | 若内容变化，先决定是修补文档重打包，还是 bump 新版本；不要发布“同版本不同字节”却不给 hash。 |
| Git | HEAD 与 `origin/master` 均为 `d75e31a`；`v0.6.3`=8ded2f5、`v0.6.4`=d75e31a 两个 tag 均存在。 | `git status --short --branch`，再核对 `git rev-parse HEAD` 与 `git ls-remote --tags origin v0.6.3`。 |
| GitHub Release | `v0.6.3` tag 与 Release 已创建，资产为 `dist/dsh-agy-swarm-0.6.3.tgz`（594,533 B）；创建方式见第 5 节（`gh` 需 `GH_CONFIG_DIR=N:\goldbach-tools\gh-config`）。 | 改动源码后不要复用同名 tag/资产：重新打包并 bump 版本，再 `gh release view v0.6.3` 复核现状。 |
| 本地包 | `dist/dsh-agy-swarm-0.6.3.tgz`（SHA-256 `3efa0c54…f778d8`）已被 manifest 与 Confluence 引用；`dist/` 被 gitignore。**文档改动后需重新打包并重新发布**，否则包内 README 落后于仓库。 | 改完文档先 `tools/install-local.sh` 重打包，再同步 Confluence 附件，保证三处字节一致。 |
| Confluence | 交接记录指定页面 **461473105**，基线 **v5**：`http://conf.cmss.com/pages/viewpage.action?pageId=461473105`。 | 发布前 `get` 回读当前版本和正文；v5 只是交接基线，后续 update 不要写死版本号。 |
| Desktop profile | `tools/install-local.sh` 把 profile manifest 的 `dsh-agy-swarm` 依赖钉到 `file:<绝对路径>\dist\<tgz>`，防止重启后旧包覆盖新安装。**每次安装后必须重跑 `pnpm install --lockfile-only`**，否则 `pnpm-lock.yaml` 会停在旧版本（本次就发生过：manifest 0.6.3 / lock 0.3.1）。 | 检查 `$DSH_HOME/profiles/<profile>/package.json` 的 spec 是否指向本次包，而不只看 `node_modules/`。 |
| 用户验收 | 自动化通过不等于真机观感已经验收。 | 明天白天优先让用户看设置页、讨论板、成员页和关系图的实际效果。 |

本仓库没有自动 `npm publish` 流程。当前发布路径是：源码检查 → 本地 tgz → profile 真机验收 → GitHub Release 资产 → Confluence 正文与附件 → 回读验收。

## 2. 源码地图与日常命令

先读 `docs/ARCHITECTURE.zh.md`，再按改动进入对应模块：

- Host 组合根：`index.js`；状态协议：`src/board.js`；运行时：`src/runtime.js`。
- 自动组队：`src/config.js`、`src/options.js`、`src/auto.js`、`src/mode.js`。
- Agent 工具与 Remote：`src/tools.js`、`src/remote.js`、`src/service.js`、两处 typert。
- Client：`lib/client.js`；头像：`lib/avatar.js` + `assets/avatars/`。
- 离线浏览器：`tools/preview/`；本地安装：`tools/install-local.sh`。

常用命令（在仓库根目录）：

```bash
npm ci --ignore-scripts
npm run check
node tools/sync-avatar.mjs
npm test
SWARM_PREVIEW_BROWSER_TEST=1 node --test test/visual/preview-harness.test.mjs
npm pack --dry-run --ignore-scripts --json
```

2026-12-10 在基线 `8ded2f5`、Node `v24.22.3` 的实跑证据：

- `npm run check`：退出码 0；
- `node tools/sync-avatar.mjs`：头像区块一致；
- `npm test`：**tests 121 / pass 107 / fail 0 / skipped 14**；14 项是未启用真实 Edge 时跳过；
- 指定 browser 文件：**18/18 通过**，其中 4 项静态检查、14 项真实 Edge；
- `npm pack --dry-run --ignore-scripts --json`：30 个条目，确认 `test/`、`tools/`、`docs/` 不在包内。

这些结果不替代两套真实 DSH 的异机验收。按 `TESTING.md` 分别验证 `0.2.2-rc.5` 与 `0.2.3-alpha.4`，记录 Host/Node/Provider/模型、board 帖号和观察结果。

## 3. 发布前检查

1. 确认只包含预期改动，保存干净基线；记录最终 commit SHA。
2. 跑上面的语法、头像同步、主套件和真实 Edge；任何一项失败都先修复，不削减断言。
3. 如果修改了头像，先 `node tools/sync-avatar.mjs --write`，再跑无 `--write` 门禁；不要手改 Client 标记区。
4. 核对 `package.json` 版本、README 安装文件名、TESTING 安装文件名和发布说明一致。
5. 用 `npm pack --dry-run --json` 检查白名单。包内只应有运行时、头像、README/TESTING 等 `files[]` 内容；`docs/` 的仓库相对链接不要伪装成包内可用文件。
6. 发布说明写清 commit、DSH/Node 兼容版本、测试结果和仍未完成的真机事项。

## 4. 本地安装、备份、重启与回滚

### 4.1 安装前额外备份 manifest

脚本会备份旧 `node_modules/dsh-agy-swarm`，但**不会备份 profile `package.json`**，却会改写其中的依赖 spec。先自行备份 manifest，否则只恢复旧目录还不够，下一次 Host 启动仍可能按新 `file:` spec 再装回来。

```bash
# 默认 desktop；web 用 PROFILE=web
PROFILE=desktop
cp "$DSH_HOME/profiles/$PROFILE/package.json" \
   "$DSH_HOME/profiles/$PROFILE/package.json.before-agy-swarm-0.6.3"

./tools/install-local.sh
# 或：PROFILE=web ./tools/install-local.sh
```

脚本实际顺序：语法检查与 `npm test --silent` → `npm pack` 到 `dist/` → 移动旧安装到 `$DSH_HOME/backups/dsh-agy-swarm-<时间戳>` → 解包 → 写入 profile manifest 的 `file:` spec。它**不会重启 DSH，也不会跑真实 Edge 或异机验收**。

### 4.2 重启与真机验收

使用原 DSH Desktop/Web 的重启入口，加载同一个 profile；不要另起无关服务后声称原 GUI 已更新。重启后：

1. 打开「账号菜单 → 设置 → 鲸群」，读取并保存一项可回滚的配置变更，确认 Provider/模型目录与草稿恢复。
2. 在测试会话启动 `/swarm`，检查「概览 / 讨论板 / 成员 / 关系图」、公开/定向消息、交付和独立验收。
3. 重点看 375px 与全屏关系图：监控者独立节点、无空标题行、一圈一人、圆形头像、标签不裁切、底部无大片空白。
4. 重开原主会话验证 board/开关/游标恢复；普通 fork 不应接管原队伍。
5. 按 `TESTING.md` 继续真实模型闭环和异常路径。

### 4.3 回滚

核对脚本打印的备份目录和 profile 绝对路径后，同时恢复：

- `$DSH_HOME/profiles/<profile>/node_modules/dsh-agy-swarm`；
- 安装前备份的 `$DSH_HOME/profiles/<profile>/package.json`。

然后再重启同一 DSH。不要只删当前目录，也不要在未核对路径时递归删除；如果备份不存在，停止回滚并先盘点现状。

## 5. GitHub Release SOP

### 5.1 推送与超时处理

GitHub 推送曾出现间歇超时。超时**不等于没有推送成功**，重试前先对账：

```bash
git rev-parse HEAD
git ls-remote origin refs/heads/master refs/tags/v0.6.3
```

只有远端仍缺目标提交/tag 时才重试对应 push。若提交已上去而 Release 未建，继续 Release 步骤，不要重新制造提交或同名 tag。

### 5.2 `GH_CONFIG_DIR` 与 gh

发布 shell 必须能找到 `gh` 并使用**已认证的配置目录**。此前环境依赖 `GH_CONFIG_DIR`；新 shell 不继承时会出现未登录/找不到配置。不要凭猜测重新登录，也不要把 token 或 hosts 配置复制进仓库、文档和日志。

```bash
export GH_CONFIG_DIR='<上一发布会话实际使用且已认证的目录>'
gh auth status
gh repo view tigaly/dsh-agy-swarm
```

本次文档会话中 `GH_CONFIG_DIR` 为空且 PATH 未找到 `gh`，所以没有执行 Release 写操作。接手者应在原发布环境恢复该上下文，而不是把这里的占位符原样运行。

### 5.3 创建或补资产

先检查现状，避免把超时重试变成重复发布：

```bash
gh release view v0.6.3 --repo tigaly/dsh-agy-swarm
```

若确认 Release 不存在，且 tag 指向最终提交：

```bash
gh release create v0.6.3 \
  dist/dsh-agy-swarm-0.6.3.tgz \
  --repo tigaly/dsh-agy-swarm \
  --title 'Whale Pod 0.6.3' \
  --notes-file '<发布说明.md>'
```

若 Release 已存在，只上传经过核对且尚未存在的资产；替换同名资产前明确确认，避免无记录地覆盖。完成后重新 `gh release view`，下载资产到 `N:` 临时目录，对比本地与下载后的 SHA-256。

## 6. Confluence 更新、附件与验收

使用本机 `D:\DSH_HOME\skills\confluence-publish\scripts` 的既有工具。该站点是 Confluence 7.4.0，无 PAT；使用独立 Edge profile 的登录会话。Cookie 只放 `N:\conf-auth\`，不得提交或打印。

```powershell
$scripts = 'D:\DSH_HOME\skills\confluence-publish\scripts'
$env:PYTHONIOENCODING = 'utf-8'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()

python -X utf8 "$scripts\conf_client.py" me
python -X utf8 "$scripts\conf_client.py" get --id 461473105 --body storage --chars 1200
python -X utf8 "$scripts\conf_client.py" update --id 461473105 --md '<页面正文.md>' --message 'Whale Pod 0.6.3'
python -X utf8 "$scripts\conf_client.py" attach --id 461473105 --replace '<绝对路径>\dsh-agy-swarm-0.6.3.tgz' --comment '0.6.3'
python -X utf8 "$scripts\conf_client.py" verify --id 461473105 --hash
node "$scripts\shot.mjs" --ids 461473105 --out-dir N:\conf-auth\shots
```

注意：

- 同名附件已存在才用 `--replace`；首次上传去掉它。附件 comment 保持 ASCII，中文写正文。
- `update` 只传页面 ID，由工具处理版本与直接父页；不要自己 PUT 整条 ancestors 链。
- 正文必须保留产品简介、核心能力、安装入口、当前版本、验证与附件区，不能只贴 changelog。
- `verify --hash` 必须检查 `body.view`、附件列表宏、附件真实下载和 hash；只看 storage 或 HTTP 200 不够。
- 将下载的 tgz 与本地文件再做 SHA-256 回环，并检查页面截图的表格、代码块和附件区。
- 完成后报告实际新版本号，不预设一定是 v6；清理 `N:\conf-auth\` 前先保存非敏感验收结果。

## 7. 已知坑

| 坑 | 正确处理 |
| --- | --- |
| `app.asar` 读取 | 普通 PATH Node、ls/grep 不能遍历 asar。用 Host 文件读取工具，或按 DSH 文档以运行中的 Electron + `ELECTRON_RUN_AS_NODE=1` 读取；先确认安装/package 版本。 |
| 测试 peer 解析 | `tools/test-loader.mjs` 从解包 runtime 或 `app.asar.unpacked` 候选位置解析 `@deepseek-ai/*`；机器布局不同就显式设 `DSH_RUNTIME_ENTRY`，不要另装一套不相关 Host 充当测试依据。 |
| 头像双实现 | 改 `lib/avatar.js` 后必须 sync 到 Client；`node tools/sync-avatar.mjs` 是只读门禁，`--write` 才修改。CRLF/LF 也属于回归范围。 |
| Client ModuleLoader | `lib/client.js` 入口是 `window.__ModuleLoader__.load({...})`，不是普通 ESM。VM/浏览器桩必须调用 factory、提供 `require('react')` 并捕获 exports；`__AGY_PURE_START__/END__` 与 avatar 标记区不能破坏。 |
| 离线预览过绿 | preview 使用 fake Remote，只证明真实 Client 在测试桩下的行为；Host 鉴权、Provider、Session 重开、profile 写回仍须真机验收。 |
| manifest 覆盖 | 只替换 profile `node_modules` 不够；重启会按 manifest 重装。安装与回滚都必须处理 `file:` spec。 |
| 重试发布 | push、gh 或附件上传超时后先读取远端状态，避免重复 tag、Release 或附件版本。 |

## 8. 未完成项与残余风险

1. **真机 GUI 观感待用户确认。** 自动化与 14 个 Edge 场景全绿，不替代用户对实际桌面/Web 字体、密度、颜色和滚动的验收。
2. **`+N` 分支当前生产不可达。** `hexAvatarLayout()` 有多人裁剪与 `hidden` 逻辑，但 `buildHoneycomb()` 已是一圈一人，生产调用总是一个成员，且当前半径下一人可放下；纯函数多人测试不能当作该徽标的生产验收。若将来恢复一圈多人，必须新增从真实 board 到 `+N` 的端到端用例。
3. **紧凑布局的 0.5px / 空盒重叠仍待处理。** 现有几何断言含 0.5px 容差，紧凑节点的外接空盒/边缘仍可能出现观感重叠；“数值测试通过”不能关闭这个视觉项。修时同时检查节点圆、foreignObject、标签与相邻节点，不只放宽 tolerance。
4. **恢复可能重投同帖号。** 对端接受与 cursor 提交之间存在崩溃窗口；按帖号去重并核查实际文件副作用。
5. **关键词不是语义理解。** 多规则会并集派队，无排除词/优先级/命中即停；无命中时还要等协调者实际分派。
6. **头像权利链需保管。** 当前记录是用户转述的私下授权，仓库没有独立授权文件；公开再分发前应确认授权证据。
7. **清理尚未执行。** 废弃文档、旧 dist、`.artifacts/`、worktree 与 `N:` 临时产物必须等只读清单和用户确认后按项处理，本轮未删除任何文件。

## 9. README / TESTING 事实修正记录

| 文件 | 改前 | 改后与依据 |
| --- | --- | --- |
| `README.md` | 安装示例为 0.4.1。 | 改为 0.6.3，与 `package.json` 一致。 |
| `README.md` | 验证者默认继承被验证 worker 路由。 | 改为继承协调者路由；依据 `runtime.js` 构造 `defaultRoute` 与 `board.js plan()`。 |
| `README.md` | 当前头像被写成“无位图、六种纯矢量、未内嵌第三方图”。 | 改为 11 张内联 WebP + 矢量兜底，并保留素材权利限制；依据 `lib/avatar.js`、`assets/avatars/` 和头像测试。 |
| `README.md` | 空闲提醒写成固定 30 秒。 | 改为 `quietMs` 可配、默认 30 秒；依据 `config.js` 与 patch 默认值。 |
| `README.md` | 自动匹配边界和 0.6.3 变更未说明。 | 补字面量子串、多规则并集、无命中 followup、开发文档入口及 0.6.3 空标题行修复。 |
| `TESTING.md` | 安装示例为 0.2.0；页签写“通信”。 | 改为 0.6.3 与当前「讨论板」。 |
| `TESTING.md` | 暗示只拿发布 tgz 也能安装开发依赖后跑测试，且打包段称包内有测试。 | 明确必须 clone 源码；0.6.3 dry-run 证明包内无 `test/` / `tools/` / `docs/`。 |
| `TESTING.md` | “18 项真实浏览器”口径含混，主套件没有当前计数。 | 记录主套件 121/107/0/14，以及 browser 文件 18 = 4 静态 + 14 Edge 的实跑结果。 |
| `TESTING.md` | 离线 harness 段把布局参数写成 `internal/host`。 | 改为 `internal/page`；依据 `tools/preview/render.mjs` 的参数白名单，并实跑 `page` 布局确认可用。 |

## 10. 下一会话最短接续清单

```text
1. 读取 git status、最终 docs commit、用户真机观感反馈。
2. 若改实现：先跑主套件与真实 Edge，再决定版本号和发布说明。
3. 重新打包，不沿用本次文档修改前的 dist tgz。
4. 备份 profile manifest，install-local，重启同一 DSH，按 TESTING 验收。
5. push 超时先 ls-remote；gh 超时先 release view；恢复正确 GH_CONFIG_DIR。
6. 更新 461473105，attach，verify --hash，截图与下载 SHA-256 回环。
7. 等只读清理清单 + 用户确认后，才删除旧文档和过程产物。
```
