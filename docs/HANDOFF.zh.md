# Whale Pod 交接与发布 SOP

> 文档基线：当前分发包 **`@tigaly/dsh-whale-pod` 0.8.2**（README 精简 + 界面截图；运行时与 0.8.1 相同）；0.8.0 因 Typert namespace 崩溃已 deprecated。
>
> 上一已发布基线：**0.7.11**，`master@99b48c5`（tag `v0.7.11`）。
>
> 源码：`D:\pi\dsh-agy-swarm`（历史目录名，不是 npm 包名）。
>
> 上游：[GitHub `tigaly/dsh-agy-swarm`](https://github.com/tigaly/dsh-agy-swarm)（Git 仓库 slug 暂未改，不是 npm 包名）。
>
> 架构依据：[ARCHITECTURE.zh.md](ARCHITECTURE.zh.md)
>
> 0.8.2 独立验收（2026-12-11；运行时与 0.8.1 相同）：`npm test` 为 **227 tests / 212 pass / 0 fail / 15 skipped**；`SWARM_PREVIEW_BROWSER_TEST=1 npm test` 为 **227/227**。0.8.0 因 Typert namespace 崩溃不可用。这是带日期的实测证据，后续改动以当次实跑为准，不沿用这里的计数。
>
> 0.7.13 已发布基线验证：`npm test` 为 **221 tests / 206 pass / 0 fail / 15 skipped**；`SWARM_PREVIEW_BROWSER_TEST=1 npm test` 为 **221 tests / 221 pass / 0 fail / 0 skipped**。Alpha 真宿主通道未实测，不把 RC 结果当作 Alpha 通过。

## 1. 当前状态与发布位

| 项 | 当前事实 | 接手后先做什么 |
| --- | --- | --- |
| 版本 | 当前 `package.json` 为 **0.8.2**，`name` 为 **`@tigaly/dsh-whale-pod`**，**已发布**（npm + GitHub Release + Confluence）。Loader `id: agy-swarm` 不变。0.8.0 因 Typert namespace 崩溃不可用，已 deprecated。F2 为**右侧栏标签**（会话行/行菜单 → 右栏四页），0.7.11 的主区切换链路与 `#whale-pod` 深链已删除；历史审查文档 `docs/dsh-agy-swarm-0.7.11-代码审查与迭代计划.md` 中成立的 P1 已修（设置保存清策略、publish 后缺最后一道准入、退员替补路由、CLI 输入覆盖、验收单丢报告、`disabled` 预演、建队先开板后校验等）。`docs/REVIEW-ACTIONS.md` 记录判定与落点。 | README 位于 tgz 内，文档变更后必须重新 pack；不要复用文档修改前计算的字节数或 hash。 |
| Git | 0.8.2 已推送：annotated tag `v0.8.2`，指向发布提交；上一已发布提交为 `a68ed12` / `v0.7.13`。 | 改动后重新核对 `git rev-parse HEAD origin/master` 与 `git ls-remote --tags origin v0.8.2`，不要复用同名 tag。 |
| GitHub Release | `v0.8.2` 已发布（<https://github.com/tigaly/dsh-agy-swarm/releases/tag/v0.8.2>），资产 `tigaly-dsh-whale-pod-0.8.2.tgz` 为 **1,018,506 B**，`gh release view v0.8.2 --json assets` 回读 `digest = sha256:20f2a4bf81e7c264ae95950a48e5d26baeb92bcb2c043042765fb9fafbd69342`，与本地文件一致。创建方式见第 5 节（`gh` 需 `GH_CONFIG_DIR=N:\goldbach-tools\gh-config`）。 | 后续补丁要重新打包并 bump 版本；不要覆盖同名 tag/资产。GitHub 直连偶发 `Recv failure`/`Could not connect`，push 与 `gh` 都需要重试并回读确认。 |
| npm | `@tigaly/dsh-whale-pod@0.8.2` 已发布，`dist-tags` 的 `latest` 与 `next` 均为 `0.8.2`；`0.8.0` 已 `npm deprecate`（Typert namespace 崩溃）。安装命令：`dsh plugin --profile <p> add @tigaly/dsh-whale-pod@0.8.2`。注意本机默认 registry 是华为镜像（只读），发布必须显式 `--registry=https://registry.npmjs.org`（`publishConfig.registry` 已固定该值）。 | 同名版本不可覆盖；发布失败先回读 registry 实际状态，再决定补丁版本。`npm publish <dir>/x.tgz` 会把路径当 git spec，必须用 `./dist/x.tgz` 或绝对路径。 |
| 本地包 | 最终发版包为 `dist/tigaly-dsh-whale-pod-0.8.2.tgz`，**1,018,506 B**，SHA-256 `20f2a4bf81e7c264ae95950a48e5d26baeb92bcb2c043042765fb9fafbd69342`；从 registry `npm pack` 回来与本地逐字节一致。`dist/` 被 gitignore。 | Release、npm、Confluence 与 profile 必须使用同一组字节/hash；上传或安装后回读核对，不再改动包内 README/TESTING。 |
| Confluence | 页面 **461473105**（`http://conf.cmss.com/pages/viewpage.action?pageId=461473105`）子页已更新到 **v23**（0.8.2：README 精简 + 5 张截图说明，附件换成 0.8.2 tgz 并刷新 README/CHANGELOG），标题「鲸群 Whale Pod（@tigaly/dsh-whale-pod）：可配置多 Agent 协作插件」；父页 `457936594` 更新到 **v8**（鲸群行 0.8.2，npm 直装示例同步）。子页附件为 0.8.2 tgz + 8 份文档，旧 0.8.1 tgz 已删除。`verify --hash` 为 **ALL PASS**，tgz 回环 SHA-256 一致。 | 下次更新前先 `get` 回读版本与附件；更新后立刻 `verify --hash`，删旧包走 `DELETE /rest/api/content/{attachmentId}`（`conf_client` 无 delete 子命令，用 `cli.s.delete`）。 |
| Desktop profile | desktop `package.json` spec 指向 0.8.1 tgz（0.8.2 与其运行时字节相同，未重装）、`pnpm-lock.yaml` 已同步、`dsh.profile.bundles` 与 `- id: agy-swarm` 覆盖行的顶层 `name` 均为新包名；**625,522 B / `d52d8311…cebadc8` 的 0.8.1 包在 desktop，0.8.2 只改了 README/截图**，重启后设置页/右栏/旧 board 由用户验收通过。 | 核对 `$DSH_HOME/profiles/<profile>/package.json`、lockfile、`cordis.patch.yml`、`node_modules/` 与上述 hash；重启后按 TESTING 验收，不把安装成功等同于 GUI 已验收。 |
| 用户验收 | 自动化与真实 Edge 全绿不替代真机观感验收；0.7.5～0.7.11 的宿主端修复需要重启 DSH 才生效。 | 安装最终包并重启后核对进程 StartTime、GUI 地址、`设置 → 鲸群`、两个侧边栏入口（应打开**右侧栏**鲸群标签）、右栏四页与页签记忆。 |

### 1.1 0.8.0 改名与从 0.7.13 迁移

0.8.0 只把 npm 分发名改为 `@tigaly/dsh-whale-pod`，Loader `id: agy-swarm`、legacy Session 记录键、投影键、工具名和界面 id 均保持兼容。npm 上旧名对应的 0.4.0 包属于无关项目，不能用它升级或回滚本插件。

**下面是不运行源码安装脚本、只把发布 tgz 交给 `dsh plugin` 时的手工迁移路径。** 使用 `tools/install-local.sh` 时不必预先手工 remove/add，自动迁移见 4.1 节。

**步骤 1：备份并替换分发包。** 备份目标 profile 的 `package.json` 和 `cordis.patch.yml`（若存在）；手工 CLI 路径不会自动备份，也不会自动迁移 override。随后在发布 tgz 所在目录执行（desktop 将 `web` 换成 `desktop`）：

```bash
# 第一条只用于移除 0.7.13 及更早的旧分发包。
dsh plugin --profile web remove dsh-agy-swarm
dsh plugin --profile web add ./tigaly-dsh-whale-pod-0.8.2.tgz
```

**步骤 2：迁移已保存的 override。** 检查 `$DSH_HOME/profiles/<profile>/cordis.patch.yml`。如果存在 `- id: agy-swarm` 的鲸群 override，只把这一块中与 `id` **同级的顶层 `name:`** 改为 `name: '@tigaly/dsh-whale-pod'`（YAML 必须加引号，`@` 不能开始未加引号的标量）；`id` 和整个 `config` 必须原样保留，尤其不能误改 `config.rules[].name`。没有该 override 时跳过本步。不要做全局文本替换，也不要改动其他插件条目。

**步骤 3：核对组合后的身份和有效配置。**

```bash
dsh --profile web --dump-config
```

必须同时满足：

- 鲸群插件条目只出现一次，且为 **`id: agy-swarm` / `name: @tigaly/dsh-whale-pod`**，不能同时残留新旧两个包；
- 完整 stdout/stderr 中没有 `name mismatch` 或 `skipping` 告警；
- 组合后的 `quietMs`、`autoAssign`、`rules`，以及已有的 `blockedModels` / `maxWorkersPerRound` 等配置值与迁移前一致，没有回落成包内默认值。

**只看到正确的 id/name 不足以证明 override 已生效。** 若出现 name mismatch、skipping 或配置值回落，先停止后续验收并修正 override，不要继续使用默认配置运行。

随后重启原 DSH 服务，打开「设置 → 鲸群」复核已保存规则，再重开原主会话；旧 board 仍在，因为 `plugin:dsh-agy-swarm/change`、`plugin:dsh-agy-swarm/mode` 和 `agySwarm` / `agySwarmMode` 都是冻结的 legacy 键，迁移不重写 Session 数据。最后按 `TESTING.md` 验收 `/swarm`、右栏和原 board 恢复。

### 1.15 0.8.0 事故与 0.8.1 修复（2026-12-11）

**0.8.0 不可用，已从 npm 标为 deprecated；当时 latest 指向 0.8.1，现为 0.8.2。** 已装 0.8.0 的机器会出现 `typert: invalid invocation namespace "@tigaly/dsh-whale-pod"`，设置页读不到鲸群配置，客户端装载失败，只能禁用插件才能启动 DSH。

根因：Typert 的 namespace / Cordis service key 只接受 `/^[A-Za-z0-9_$.-]+$/`（`dsh-typert-registry` 的 `validateWireName`），0.8.0 把带 `@` 与 `/` 的 npm 包名直接当 RPC 标识使用。

修法：拆成两个身份。`PACKAGE = @tigaly/dsh-whale-pod` 只用于 npm 包名与 Web ModuleLoader id；`SERVICE = dsh-whale-pod` 用于 Cordis service key、Typert serviceKey/namespace、Remote namespace 与 `remote.<namespace>` 访问器；descriptor id 按官方格式 `<package>#<namespace>/<method>`。契约测试已加段语法断言。

升级：装 0.8.1 后重启即可，配置与 board 无需迁移（legacy 键未变）。若某台机器因 0.8.0 崩溃导致 profile `cordis.patch.yml` 被压缩丢了其它 override，用同一目录下 DSH 自动生成的 `cordis.patch.yml.bak-*` 备份把缺失条目补回，注意保留用户之后对 `llm-pi-ai` 等条目的更新。

### 1.2 npm 发布前置条件与 `next` 先行

发布者必须先在仓库外配置对 `@tigaly/dsh-whale-pod` 有发布权限的 npm 账号/token，并满足 npm 的 2FA 要求；不得把 token 写入仓库、文档、命令回显或验收帖。

发布后新版本在 registry 上是**异步落库**（先 202，约 1 分钟内 `npm view` 仍可能是旧版本或 404）；本机默认走华为镜像，**旧 packument 缓存会让 `npm pack <pkg>@<新版本>` 报 ETARGET/404**。核验前先换全新缓存（`npm view … --cache <空目录> --prefer-online`）或 `npm cache clean --force`，不要把缓存滞后当成发布失败。

```bash
# 核对登录身份与新名占用状态；未占用时 npm view 返回 404 是预期结果。
npm whoami
npm view @tigaly/dsh-whale-pod name version
npm pack --dry-run --ignore-scripts --json

# 首次只发 next，不直接占用 latest。
npm publish --access public --tag next
```

发布后先把 `next` 包装进隔离 profile：

```bash
dsh plugin --profile web add @tigaly/dsh-whale-pod@next
dsh --profile web --dump-config
```

核对包内 manifest/patch、`dump-config` 和真实工作流；通过后才执行 `npm dist-tag add @tigaly/dsh-whale-pod@0.8.2 latest`，并用 `npm dist-tag ls @tigaly/dsh-whale-pod` 回读。任一步失败都先读取 registry 实际状态，不盲目重发同一版本。

本仓库没有自动 `npm publish` 流程。当前发布路径是：源码检查 → 本地 tgz → profile 真机验收 → 具备 npm 凭据后先发 `next` → GitHub Release 资产与 Confluence 正文/附件 → 回读验收 → 最后才提升 `latest`。

## 2. 源码地图与日常命令

先读 `docs/ARCHITECTURE.zh.md`，再按改动进入对应模块：

- Host 组合根：`index.js`；状态协议：`src/board.js`；运行时：`src/runtime.js`。
- 自动组队：`src/config.js`、`src/options.js`、`src/auto.js`、`src/mode.js`。
- Agent 工具与 Remote：`src/tools.js`、`src/remote.js`、`src/service.js`、两处 typert。
- Client：`lib/client.js`；头像：`lib/avatar.js` + `assets/avatars/`。
- 离线浏览器：`tools/preview/`；本地安装：`tools/install-local.sh`。
- 组队预演：`tools/simulate-team.mjs` + `docs/simulate.md`；只读 JSON/YAML/profile，复用生产匹配与 plan，不启动 Host/子 agent。
- PR 验收单：`tools/acceptance.mjs` + `docs/ACCEPTANCE.zh.md`；输入 board JSON，输出稳定 Markdown，不连接 Host 或重跑证据命令。

常用命令（在仓库根目录）：

```bash
npm ci --ignore-scripts
npm run check
node tools/sync-avatar.mjs
npm test
SWARM_PREVIEW_BROWSER_TEST=1 node --test test/visual/preview-harness.test.mjs
node --test test/acceptance.test.mjs
node tools/acceptance.mjs --demo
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

### 4.1 自动备份、改名迁移与安装

`tools/install-local.sh` 现在会自动备份 profile 的 `package.json`、`cordis.patch.yml`、`pnpm-lock.yaml`（存在的文件才复制），并把当前 `node_modules/@tigaly/dsh-whale-pod` 移到备份目录的 `old-install/`。本次备份统一放在 `$DSH_HOME/backups/install-<时间戳>/`，不再需要先额外复制 manifest；备份目录在安装成功或失败后都保留。

```bash
# 默认 desktop。
./tools/install-local.sh
# 或安装到 web。
PROFILE=web ./tools/install-local.sh
```

脚本实际顺序：

1. 语法检查与 `npm test --silent`，再 `npm pack` 到 `dist/`；
2. 建立上述 `install-<时间戳>` 备份，保存三个 profile 文件和已有的新包安装目录；
3. 解包到 `node_modules/@tigaly/dsh-whale-pod`，再由 `tools/install-profile.mjs` 一次性同步 profile 身份：
   - 写盘前检查关键文件，并校验解包后的 `package.json` 的 `name` 确为 `@tigaly/dsh-whale-pod`；缺失文件或包名不符立即失败，不写 manifest/patch；
   - 删除旧依赖键，写入新包的 `file:` spec；
   - 将 `dsh.profile.bundles` 中的旧名替换为新名；旧/新名同时存在或旧名重复时保留首个新名并去重，不打乱其他 bundle 顺序；原本未列出时才追加新名；
   - 把已有 `id: agy-swarm` override 中与该 id 同级的顶层 `name` 改为 `name: '@tigaly/dsh-whale-pod'`（单引号必须保留），并保留 id、整个 config 和规则名；
4. 备份完成后任一步失败，EXIT trap 会恢复上述 profile 文件和之前的 `old-install`，并保留备份目录供核对。

因此从 0.7.13 或更早版本直接运行源码安装脚本时，**不需要先执行 1.1 节的手工 remove/add**。脚本迁移的是 manifest 依赖、bundle 选择和 override；旧包目录仍可能留在 `node_modules` 下，不能把“目录是否删除”当作迁移成功的判据。安装后必须确认 `dump-config` 只有一个 `id: agy-swarm` / `name: @tigaly/dsh-whale-pod` 条目、没有 `name mismatch` / `skipping` 告警，并核对有效配置值与备份一致；只核对 id/name 或目录存在都不够。

脚本**不会重启 DSH，也不会跑真实 Edge 或异机验收**。

### 4.2 重启与真机验收

使用原 DSH Desktop/Web 的重启入口，加载同一个 profile；不要另起无关服务后声称原 GUI 已更新。重启后：

1. 打开「账号菜单 → 设置 → 鲸群」，读取并保存一项可回滚的配置变更，确认 Provider/模型目录与草稿恢复。
2. 在测试会话启动 `/swarm`，检查「概览 / 讨论板 / 成员 / 关系图」、公开/定向消息、交付和独立验收。
3. 重点看 375px 与全屏关系图：监控者独立节点、无空标题行、一圈一人、圆形头像、标签不裁切、底部无大片空白。
4. 重开原主会话验证 board/开关/游标恢复；普通 fork 不应接管原队伍。
5. 按 `TESTING.md` 继续真实模型闭环和异常路径。

### 4.3 回滚

安装失败时脚本已通过 EXIT trap 自动回滚，先读取输出并核对恢复结果，不要重复执行移动操作。若要在一次成功安装后手工回滚，先完全退出 DSH，再核对脚本打印的 `$DSH_HOME/backups/install-<时间戳>` 与 profile 绝对路径；使用脚本末尾打印的回滚命令，同时恢复：

- 删除当前 `$DSH_HOME/profiles/<profile>/node_modules/@tigaly/dsh-whale-pod`；
- 将备份中的 `package.json`、`cordis.patch.yml`、`pnpm-lock.yaml` 复制回 profile（只复制实际存在的备份文件）；
- 若备份含 `old-install/`，将其移回上述新包目录；没有该目录说明安装前没有已安装的新包。

然后再重启同一 DSH。不要只删当前目录，也不要在未核对备份和目标的绝对路径时递归删除；如果备份不存在，停止回滚并先盘点现状。恢复 manifest/patch 后，再用 `dump-config` 核对实际回到的插件身份。

## 5. GitHub Release SOP

### 5.1 推送与超时处理

GitHub 推送曾出现间歇超时。超时**不等于没有推送成功**，重试前先对账：

```bash
git rev-parse HEAD
> 本节命令中的版本号以当前 `package.json` 为准（示例为 0.8.2），发版时整体替换。

git ls-remote origin refs/heads/master refs/tags/v0.8.2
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
gh release view v0.8.2 --repo tigaly/dsh-agy-swarm
```

若确认 Release 不存在，且 tag 指向最终提交：

```bash
gh release create v0.8.2 \
  dist/tigaly-dsh-whale-pod-0.8.2.tgz \
  --repo tigaly/dsh-agy-swarm \
  --title 'Whale Pod 0.8.2' \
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
python -X utf8 "$scripts\conf_client.py" update --id 461473105 --md '<页面正文.md>' --message 'Whale Pod 0.8.2'
python -X utf8 "$scripts\conf_client.py" attach --id 461473105 --replace '<绝对路径>\tigaly-dsh-whale-pod-0.8.2.tgz' --comment '0.8.2'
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

**附件只保留最新安装包（2026-12-10 用户确认）**：每发布一版，传完新 tgz 后把上一版的 tgz 从页面上删掉，页面上永远只有
`tigaly-dsh-whale-pod-<当前版本>.tgz` + 当前文档附件清单。理由：GitHub Release 已经保留全部历史包，页面上堆一长串旧包只会让人下错版本。

删除走 REST：`DELETE /rest/api/content/{attachmentId}`（返回 204）。**不要**用
`DELETE /rest/api/content/{pageId}/child/attachment/{attachmentId}`——这个实例上它返回 **405**（实测）。

```python
import sys; sys.path.insert(0, r'D:\DSH_HOME\skills\confluence-publish\scripts')
from conf_client import Client
cli = Client()
atts = cli.get('/rest/api/content/461473105/child/attachment?limit=100')['results']
keep = 'tigaly-dsh-whale-pod-0.8.2.tgz'
for a in atts:
    if a['title'].endswith('.tgz') and a['title'] != keep:
        assert cli.s.delete(cli.base + '/rest/api/content/' + a['id'], timeout=60).status_code == 204
```

删完必须重跑 `verify --hash`：正文若还引用被删文件名会当场失败（正文只应引用当前版本包）。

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
| 模式开着却不建队 | 自动建队/`open()` 只能按「这一轮是否真的在跑」判断，不能只看 `phase === 'active'`：一轮没收尾就会永久拦截。判据是 `boardIsLive()`（非协调者 working，或最近 `max(2min, quietMs)` 内有帖子）。排查时先看 board 的 `posts.at(-1).at` 与成员 state。 |
| 监控者刷屏 | 空 board（无 worker）不能发「All members are quiet」提醒：它没有任何可跟进的报告/评审，只会变成会话里的一条 user 消息。`monitor()` 先判 `members.some(role==='worker' && state!=='killed')`，再做原有的「实质变化」去重。 |
| 注入消息插队 | 插件不要用 `root.followup(userMessage)` 给协调者补上下文——那条消息会排在用户消息后面等下一轮，真机观感就是「插件自己发了一段话」。自动路径的说明走 `systemPrompt.section('agy-swarm:role')`；只有命令路径（`/swarm <任务>`，文本不进模型上下文）才用 followup。 |
| 进度两套算法 | 工作线进度只能有一个实现（`worklineFor(member, posts)`）。曾经的坑：概览按 `member.verdict`、关系图按帖子收件人，而通过帖 `to` 是协调者 → 图里 0/5、概览 4/5。评审归属用正文 `@别名 #报告号` 判定，并保留回放语义。 |
| 显示名静默消失 | `displayName` 必须同时出现在 `config.resolveAutoAssignment`、`board.memberSchema`、`wire.viewSchema`（同一个 schema）三处；跳过任一处，zod 会静默剥掉字段，界面只剩 `@别名`，而日志里没有任何报错。回归：`test/board.test.js` 的回放/wire 用例 + `test/config.test.js` 的自动分派用例。 |
| 发帖框变宽 | 发帖框必须在 `.agy-discussion-panel` 内部；挂到 `.agy-session-stage` 会按整块面板算宽度，比消息卡宽 40px 以上。改完用 `--metrics` 比对 `spot.composer` 与 `spot.post`。 |

## 8. 未完成项与残余风险

1. **真机 GUI 观感待用户确认。** 自动化与 14 个 Edge 场景全绿，不替代用户对实际桌面/Web 字体、密度、颜色和滚动的验收。
2. **`+N` 分支当前生产不可达。** `hexAvatarLayout()` 有多人裁剪与 `hidden` 逻辑，但 `buildHoneycomb()` 已是一圈一人，生产调用总是一个成员，且当前半径下一人可放下；纯函数多人测试不能当作该徽标的生产验收。若将来恢复一圈多人，必须新增从真实 board 到 `+N` 的端到端用例。
3. **紧凑布局的 0.5px / 空盒重叠仍待处理。** 现有几何断言含 0.5px 容差，紧凑节点的外接空盒/边缘仍可能出现观感重叠；“数值测试通过”不能关闭这个视觉项。修时同时检查节点圆、foreignObject、标签与相邻节点，不只放宽 tolerance。
4. **恢复可能重投同帖号。** 对端接受与 cursor 提交之间存在崩溃窗口；按帖号去重并核查实际文件副作用。
5. **关键词不是语义理解。** 多规则会并集派队，无排除词/优先级/命中即停；无命中时还要等协调者实际分派。
6. **旧头像不适用上游仓库级 MIT。** 当前 11 张 WebP 源自 `ctf/renderer/assets/avatars/`，上游该目录 NOTICE 明确将旧头像排除在 MIT 之外。必须保留 `docs/avatars-zh.md` 与随包 `assets/avatars/NOTICE.md` 的真实出处和使用限制，不得把顶层 `art/` 新形象的 MIT 许可套用到旧头像。
7. **清理尚未执行。** 废弃文档、旧 dist、`.artifacts/`、worktree 与 `N:` 临时产物必须等只读清单和用户确认后按项处理，本轮未删除任何文件。完整旧盘点在 `.artifacts/docs-inventory.md`；它自身是被忽略的待归档证据，且其中“lockfile 仍引用 0.3.1/0.6.3”的版本事实已过时，以第 1 节的实时复核为准。

### 8.1 待用户逐项判断的清理清单（2026-12-10 刷新）

以下都是**候选，不是已获授权的删除动作**。不要在仓库运行 `git clean -xdf`，也不要把整个 `docs/`、`dist/`、`.artifacts/` 或 `N:\pi-tmp` 当作垃圾目录。

| 编号 | 对象 | 建议与用户需要决定的事 |
| --- | --- | --- |
| C1 | 历史文档：`docs/team-config-audit-zh.md`、`whale-pod-ui-zh.md`、`ui-parity-zh.md`，以及 `preview.md` 的旧实测段 | **归档而非直接删。** 选择留原位加历史横幅，或移到 `docs/history/` 并修链接；`avatars-zh.md` 的来源与使用边界和 `preview.md` 的现行操作说明必须保留。 |
| C2 | `.artifacts/r4`、`r41`、`r50`、`r52`–`r58`、`r60`–`r73`：24 个旧截图目录、约 42 个文件 | 可优先批准删除，先保留仍需的回归对照；不要顺带删当前 `.artifacts/preview/`、debugger 三份日志和 `docs-inventory.md`。 |
| C3 | 8 个 clean 且 HEAD 已入 master 的 D 盘 worktree：`wt-art`、`wt-art2`、`wt-polish`、`wt-team`、`wt-ui2`、`wt-ui5`、`wt-ux`、`wt-verify` | 确认无会话占用后用 `git worktree` 流程移除；已合并的本地分支是否另删是独立决定。 |
| C4 | 4 个 dirty worktree：`wt-audit`（4 路径）、`wt-preview`（6）、`wt-team2`（5）、`wt-ui`（2） | **当前不删。** 先导出补丁并逐项评审未提交差异，再由用户决定合并、归档或放弃；分支已合并不代表未提交内容无价值。 |
| C5 | 10 个 clean N 盘临时 worktree：`N:\pi-tmp\verify-053`、`verify-055b`、`verify-polish2`；`N:\tmp\verify-060/061/062`；`N:\verify-wt`、`verify-wt-055/056/057` | 先归档 `N:\verify-*.md` 与必要探针/截图，确认无活动验证，再按 worktree 流程移除。 |
| C6 | 可再生浏览器/视觉临时产物：`agy-swarm-edge`（约 448 MiB）、`edge-agy-*`（约 193 MiB）、13 个随机 `swarm-preview-*`（约 87 MiB）、`agy-visual`（约 36 MiB）及旧 DOM/log/PNG | 删除当刻先查 Edge/CDP 进程，按明确路径分批处理；**`N:\pi-tmp\swarm-preview-deps`（约 5 MiB）是预览依赖自动探测来源，保留。** |
| C7 | 16 个旧 tgz：根目录 0.1.0；N 盘 0.2.0/0.2.1；dist 的 0.3.1、0.4.1/0.4.2、0.5.0–0.5.7、0.6.0/0.6.1 | 先确认 GitHub/Confluence 是否有 durable archive、核对文件名/hash 及所有 profile 引用，再删本地副本。保留当前 0.6.4、外部附件核对前的 0.6.3，以及用户真机验收前的 0.6.2 回滚包。 |
| C8 | 验证证据与备份：`N:\verify-probes`、关键 PNG/JSON/diff/patch、`.artifacts/docs-inventory.md`、`agy-swarm-backup`、choice-ui 备份、`installed-pre-020`、`agy-upstream-040` | 先选 durable 归档位置和回滚保留窗口，再清理本地过程副本；不能把“Git 有源码历史”当成 tgz/截图已有归档。 |
| C9 | `N:\art-ref`、`N:\art2` 头像源素材与来源记录 | 由维护者选择**合规归档**；不作为普通垃圾，也不直接放进公开附件。公开再分发前仍需核对上游 NOTICE 与各原作者要求。 |
| C10 | 临时 probe / ASAR / test 脚本和 merge-check 输出 | 若仍是唯一复现入口，先收编到正式工具或归档；确认已由正式工具与文档取代后才删除。 |

清理范围只覆盖已点名且明确关联本项目的条目；其他项目、npm/pnpm 缓存、认证目录和系统目录均未获审计或删除授权。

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
4. 运行 install-local（自动备份 profile 并迁移旧身份），重启同一 DSH，按 TESTING 验收；手工回滚使用安装输出里的 install-<时间戳> 备份。
5. push 超时先 ls-remote；gh 超时先 release view；恢复正确 GH_CONFIG_DIR。
6. 更新 461473105，attach，verify --hash，截图与下载 SHA-256 回环。
7. 等只读清理清单 + 用户确认后，才删除旧文档和过程产物。
```
