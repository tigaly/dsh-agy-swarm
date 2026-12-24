# 发版前独立验收清单

策略在 `$DSH_HOME/AGENTS.md` 第六节，这里记的是**本项目踩过的坑**，每条都写成可执行检查。

## 闸门怎么工作

```
.git/hooks/pre-push        → git push 前校验本次推送的每个 ref 的提交
package.json               → prepublishOnly 校验当前 HEAD
```

两者都调用 `tools/require-acceptance.mjs`，只认 `.git/accept/<sha>.json`：

```sh
# 验收通过（主 Agent 复核完报告）后写入
node tools/require-acceptance.mjs --record <sha> --by accept-xxxx --note "结论摘要"

# 查看已有记录
node tools/require-acceptance.mjs --list
```

记录只存在 `.git/accept/`（不进版本库、不进 npm 包）。换机器或删掉后需要重新验收——这是有意的。

应急放行只有两条路，且必须在答复里说明：`DSH_SKIP_ACCEPT=1`，或 `git push --no-verify`。

**钩子要装**：`.git/hooks` 不进版本库，新 clone / 换机器后跑一次

```sh
npm run install:hooks      # 写入 .git/hooks/pre-push（失败关闭）
```

**闸门的三种拒绝**（都实测过）：

| 情形 | 结果 |
|---|---|
| 没有该提交的记录 | 拒绝，并打印要跑的命令 |
| `--record` 没带 `--by` | 拒绝，且不留下记录文件 |
| 工作树有未提交改动 | 拒绝——npm 打包的是工作树，脏内容没人验过 |

`pre-push` 是**失败关闭**的：`tools/require-acceptance.mjs` 缺失时直接拒绝推送，不静默放行。

## 历史坑位（每条都曾真实发生过）

| # | 坑 | 检查方式 |
|---|---|---|
| 1 | **行尾符被改**：0.9.56 把两个文件写成 CRLF，整文件显示为改动（1794/2596 行），448 项测试全绿也没发现 | `git show --stat <sha>` 与 `git diff --numstat <上一发布点>` 的行数是否与改动量相符；不符就先查行尾符：`git show <sha>:<file> \| tr -cd '\r' \| wc -c` 应为 0 |
| 2 | **绝对路径过期**：`cordis.patch.yml` 的 `ghCommand` 指向已搬走的 `N:\goldbach-tools\gh\bin\gh.exe`，导致代码评审面板所有多行 GraphQL 报 `cannot contain a line break on Windows` | 配置里出现的每个可执行文件绝对路径都要 `test -e`；能写成 PATH 引用（带扩展名）的就别写绝对路径 |
| 3 | **图标按「包 + 版本」缓存**：只换 `icon.svg` 不升版本号，插件列表继续显示旧图（研发工作台 K3 至今未生效过） | 改图标的提交必须同时升版本，或明确告知"需重启才生效" |
| 4 | **预览快照与版本号耦合**：升版本会让构建把新版本写进 `lib/client.js`，`test/preview-consistency` 立刻红（研发工作台 0.7.9 事故） | 改版本前后各跑一次该用例；要升就准备好重新生成快照 |
| 5 | **npm 传播延迟**：`npm publish` 后立刻装会拿到旧包 | 用 `npm view <pkg>@<ver> version` 轮询，别信 dist-tags |
| 6 | **profile 装的是哪个来源**：本仓库走 registry，`@tigaly/dsh-ecpan-*` 走本地 `file:` tgz | 改完 `package.json` 的版本要同步对应的 `file:` 路径，再 `pnpm install --no-frozen-lockfile`（**绝不用 `--force`**） |
| 7 | **装盘副本与仓库不一致** | 装完比对：`fs.readFileSync(installed) === fs.readFileSync(repo)`，逐字节 |
| 8 | **插件在宿主里没加载**：0.9.58 的 `apply()` 返回了 `{ runtime }`（为测试方便），Cordis 把返回值当 effect 校验 → `fiberPhase: failed / Invalid effect`，重启后所有鲸群工具消失；463 项测试与发版闸门全绿也没发现（测试 harness 不跑 Cordis 校验） | 装盘并重启后查宿主：`plugin_manager list_plugins` 找到 `include:agy-swarm`，`fiberPhase` 必须是 `active`；`failed` 就看 `diagnostic`。单元测试绿 ≠ 插件能加载 |

## 每次发版的机械检查

```sh
cd /d/pi/dsh-agy-swarm
git status --porcelain | wc -l          # 期望 0
git show --stat --pretty=format:%h HEAD # 改动规模是否合理（见坑 1）
npm test 2>&1 | grep -E '^ℹ (tests|pass|fail)'
npm run release:check                    # 守卫 + 元数据 + 真 Edge + lockfile
node tools/require-acceptance.mjs        # 独立验收记录是否存在
```

发版后：

```sh
npm view @tigaly/dsh-whale-pod@<ver> version    # 轮询到为止
node -e "…比对 profile 安装副本与仓库…"          # 见坑 7
```

## 验收者 brief 必须包含的三样

1. 仓库绝对路径 + 待验收 commit。
2. 2–3 条**机械命令**（含期望输出），不是"看看对不对"。
3. **变异检验**：把关键实现改回旧版本，新增用例必须失败——用例没牙等于没测。

最后一条最容易省，也最值钱：新用例在旧实现下仍然通过，说明它压根没锁住行为。
