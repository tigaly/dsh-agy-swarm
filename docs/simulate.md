# 鲸群组队预演（R8）

`tools/simulate-team.mjs` 在不启动 DSH Host、不激活子 agent、不查询模型目录、不访问网络的前提下，预演一条用户任务会命中哪些规则，以及真实建队逻辑会规划哪些成员。

预演直接调用生产代码的 `resolveAutoAssignment()`、`openBoard()` 和 `plan()`；没有另写关键词匹配、verifier 分配或路由继承算法。输出会去掉运行时才需要的随机 UUID 和时间戳，因此同一配置、任务与协调者路由的 JSON 可重复比较。

## 快速开始

预演当前 desktop profile：

```bash
node tools/simulate-team.mjs --text "配置页面很丑，很多按钮位置不对"
```

输出稳定 JSON：

```bash
node tools/simulate-team.mjs --text "修复 API 并补回归测试" --json
```

使用独立配置并保存结果：

```bash
node tools/simulate-team.mjs \
  --config N:/pi-tmp/my-swarm.json \
  --text "修复 API" \
  --coordinator test/base \
  --effort max \
  --json \
  --out N:/pi-tmp/my-swarm-preview.json
```

`--out` 与标准输出得到同一份正文（文件末尾多一个换行）；父目录必须已经存在。除了显式指定的 `--out`，工具只读配置，不写 profile 或仓库文件。

## 参数

| 参数 | 含义 |
| --- | --- |
| `--text <任务>` | 必填，原始用户任务文本。匹配语义与实际 `/swarm <任务>` 相同。 |
| `--config <file>` | JSON 或 YAML 文件。可以是单独的 agy-swarm 配置，也可以是包含该插件条目的 loader patch。省略时读取 desktop profile。 |
| `--json` | 输出稳定 JSON；成功与失败都不打印额外日志到标准输出。 |
| `--out <file>` | 同时把输出写入指定文件。 |
| `--dsh-home <dir>` | 覆盖 `$DSH_HOME`，仅影响默认 profile 的定位。 |
| `--coordinator <provider/model>` | 覆盖协调者路由，用于 worker 继承和 verifier 路由。只在第一个 `/` 处分隔，因此 model 自身可以继续包含 `/`。 |
| `--effort <effort>` | 协调者推理强度，必须和 `--coordinator` 一起使用。 |
| `--help` / `-h` | 显示帮助。 |

未指定 `--config` 时，路径为：

```text
${DSH_HOME:-D:\DSH_HOME}/profiles/desktop/cordis.patch.yml
```

Windows 示例使用 `$env:DSH_HOME` 设置环境变量；bash 示例使用 `DSH_HOME=/path`。命令行 `--dsh-home` 优先于环境变量。

## 配置与协调者路由

### Loader patch

工具从 patch 中读取：

- `id: agy-swarm`，或 `name: @tigaly/dsh-whale-pod` 的 `config`；为读取已有 profile，模拟器继续兼容历史 `name: dsh-agy-swarm`。这三个标识都可定位同一鲸群配置，其中 Loader `id: agy-swarm` 与旧 `name` 属于 legacy 兼容入口，0.8.0 的新 npm 包名是 `@tigaly/dsh-whale-pod`；
- `id: agent-default-model` 或 `name: "@deepseek-ai/dsh-agent-default-model"` 的 `config`，作为协调者默认路由。

重复的任一目标条目会被拒绝，避免静默选择错误配置。desktop profile 中的默认模型只是静态配置；如果当前会话临时切换过模型，请用 `--coordinator` / `--effort` 指定实际路由。

### 单独配置文件

单独 JSON/YAML 文件可以直接包含 `quietMs`、`autoAssign`、`blockedModels`、`maxWorkersPerRound` 和 `rules`。也可使用以下包装形式提供协调者路由：

```json
{
  "coordinatorRoute": {
    "provider": "test",
    "model": "base",
    "reasoningEffort": "max"
  },
  "config": {
    "autoAssign": true,
    "maxWorkersPerRound": 2,
    "rules": [
      {
        "id": "api",
        "name": "API",
        "keywords": ["api"],
        "workers": [
          {
            "name": "backend",
            "role": "backend",
            "brief": "Fix the API and run regression tests.",
            "provider": "test",
            "model": "base"
          }
        ]
      }
    ]
  }
}
```

没有包装时，也接受顶层 `coordinatorRoute` 字段。未提供协调者路由不会妨碍显式 worker 路由的预演，但继承路由和 verifier 路由只能显示为未指定。

## 输出解释

文本输出包含命中规则及关键词、成员表、配置角色、provider/model/推理强度、reviewer、预计总人数和人数上限信息。

JSON 顶层字段顺序固定：

| 字段 | 含义 |
| --- | --- |
| `version` | 预演输出结构版本，目前为 `1`。 |
| `ok` | 是否没有预演侧阻塞项。超过 `maxWorkersPerRound` 时为 `false`；协调者或 worker 命中黑名单时通过结构化错误返回 `false`。 |
| `objective` / `mode` | 规范化后的任务文本，以及 `auto` 或 `followup`。 |
| `coordinatorRoute` | 本次预演使用的协调者路由。 |
| `matchedRules` | 按真实匹配顺序排列的规则名与实际命中关键词。 |
| `members` | 按 `openBoard()` + `plan()` 的真实顺序排列的 coordinator、monitor、verifier 和 worker。 |
| `counts` | worker、verifier、总成员数、上限及超出人数。`totalMembers` 是完整计划数，不是实际已激活数。 |
| `limit` | 是否超限、超出上限的 worker 名及与运行时一致的错误文案。 |
| `notices` | 未命中、关闭自动组队或超限等可读说明。 |

成员的 `overLimit` 只标记按顺序超出 `maxWorkersPerRound` 的 worker；不会把 verifier 计入 worker 上限。预演不会裁剪名单、替换模型或自行决定谁可以启动。真正的建队准入仍由 `src/runtime.js` 负责，本工具只呈现上限影响。

黑名单使用两道生产校验：worker 显式路由由 `normalizeConfig()` 检查；协调者当前路由在 `openBoard()` 前复用 `assertRouteAllowed()` 检查，与真实 `startConfigured()` 一致。后者同时覆盖自动建队、协调者-only followup，以及继承协调者路由的 worker/verifier。命中时输出下面的结构化错误、退出码 1，不生成看似可启动的成员计划；该策略检查仍是纯本地计算，不调用 Host 或模型目录。

退出码：

- `0`：预演完成；未命中规则是正常的 `followup` 结果，也为 `0`。
- `1`：配置校验失败、命中模型黑名单或超过人数上限。超限时仍输出完整计划与 `limit.overflowWorkers`。
- `2`：命令行参数错误。

失败（退出码 `1`/`2`）只写标准错误，**不会写 `--out` 指定的文件**；`--out` 与输入配置文件是同一个文件（含 Windows 大小写/短名别名）时直接拒绝，避免把配置覆盖成预演结果。这两条都是 0.7.12 起的行为。

`--json` 下，配置加载、生产配置校验或路由策略抛出的错误使用稳定结构：

```json
{
  "version": 1,
  "ok": false,
  "error": {
    "message": "..."
  }
}
```

## YAML 支持边界（无新增依赖）

仓库没有 `yaml` / `js-yaml` 依赖，本工具不安装新包，只实现 agy-swarm 配置所需的极小子集：

- 空格缩进的 block mapping 和 block list；
- 普通、单引号、双引号标量，布尔值、数字、`null` 和注释；
- JSON 语法的行内数组/对象，例如 `[]`、`["api"]`、`{}`。

不支持锚点、别名、tag、`!!js`、`|`/`>` 多行标量、tab 缩进，以及非 JSON 语法的 flow collection（例如 `[api]`）；遇到这些语法会明确报错，不会静默生成错误计划。请改用缩进列表和逐行 mapping 写法。

读取 loader patch 时只解析两个目标条目，其他插件条目即使使用不支持的 YAML 特性也不会影响预演。若需要完整 YAML 1.2 或宿主组合语义（多层 patch、`!!js` 求值、变量展开），应在宿主内读取最终配置后导出为单独 JSON，再传给 `--config`；本 CLI 不执行这些表达式。

## 回归验证

```bash
npm ci --ignore-scripts
node --loader ./tools/test-loader.mjs --test test/simulate.test.mjs
npm test
```

若本机尚未安装锁定的开发依赖，改用 R7 提供的显式 Host runtime 通道（路径必须指向解包后的 `dsh/index.js`）：

```bash
DSH_RUNTIME_ENTRY=/path/to/extracted/dsh/index.js node --loader ./tools/test-loader.mjs --test test/simulate.test.mjs
DSH_RUNTIME_ENTRY=/path/to/extracted/dsh/index.js npm test
```

`test/simulate.test.mjs` 覆盖：YAML/JSON 与 profile 条目读取、稳定 JSON、未命中与关闭自动组队、worker/协调者黑名单校验透传、超限成员呈现，以及最重要的生产一致性断言——同一配置和任务下，预演的成员名/角色/完整路由序列与真实 `SwarmRuntime.startConfigured()` 的 board 完全一致；显式非黑名单 worker 与继承 worker 两类黑名单协调者路径也与运行时同样拒绝，且 board/模型校验/激活均为 0。测试还确认正常预演阶段的 `listModels`、`resolveCallConfig` 和 `startActivation` 调用次数均为 0。

已知限制：预演展示的是建队计划，不预测后续并发排队、worker 暂停、动态 `swarm_assign`、移除成员或运行时模型故障。
