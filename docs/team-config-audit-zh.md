# 鲸群（agy-swarm）团队配置审计

- 审计日期：2026-12-08
- 代码基线：`2641b58`，工作区分支 `audit/team-config`
- 用户配置：`$DSH_HOME/profiles/desktop/cordis.patch.yml`
- 模拟工具：`tools/simulate-team.mjs`

## 一、结论：能启动子 agent，但当前分派规则不够准确

**配置语法、worker 别名、显式模型路由和插件加载状态均正确；关键词命中时，确实会自动创建子 agent。** 但如果预期是“前端样式问题交给前端、文档调研只交给文档/调研角色”，当前规则并不符合预期：

1. `修复登录按钮样式错位` 只命中“调试修复”，**不命中前端**，并一次派出 7 个 worker。
2. “调试修复”把 debug/refactor/testing/docs/research 五类关键词放在一条 `any` 规则中；任意一个词命中，就派出该规则全部 7 个 worker。
3. `调整配色和间距，改善可访问性` 没有任何关键词命中，自动 worker 数为 0。
4. 多个规则命中时不是二选一，而是取 worker 并集；同时包含“页面”和“修复”会派出 8 个 worker。
5. **用户原话“配置页面很丑，很多按钮位置不对”包含现有关键词“页面”，会命中前端并自动创建 `frontend`，不是零命中。** 如果当时实际没有自动建队，应继续核对是否从 `/swarm <任务>` 入口启动，以及保存配置、重载插件和发起任务的先后顺序，不能把它误归因于关键词。

因此，准确判断是：**“可运行”是对的，“已经合理分工”则不是。** 第七节的完整 YAML 可直接替换现有 `agy-swarm` 条目，保留现有模型选择并修正上述分派问题；本次审计没有改写用户配置文件。

## 二、已核验的事实

| 检查项 | 结果 | 证据 |
|---|---|---|
| 插件条目 | 通过 | Host 当前存在 `include:agy-swarm`，patch id 为 `agy-swarm`，Config 状态为 `schema` |
| 配置结构 | 通过 | 实际 `normalizeConfig` 返回 4 条规则、11 个全局唯一 worker |
| 自动分派开关 | 通过 | 插件 `disabled:false`，配置 `autoAssign:true`，4 条规则均 `enabled:true` |
| 前端/调试等路由 | 通过 | 当前子 agent 目录包含 `moma-gateway/moma/kimi-k3.1-pro`，支持 `max` |
| 后端路由 | 通过 | 当前目录包含 `moma-gateway/moma/deepseek-latest-flash`，支持 `max` |
| 安全路由 | 通过 | 当前目录包含 `moma-gateway/moma/glm-5.3`，支持 `max` |
| 全量测试 | 通过 | `npm test`：58/58，fail 0（含独立 `runtime-route` 回归） |
| 路由回归自检 | 通过 | 继承路由、同模型不同 effort、无命中回退三项均 PASS |
| 空关键词回归自检 | 通过 | `any`、`all` 两种空关键词均在配置校验期拒绝，不进入匹配 |

模型目录检查证明路由和 effort 在当前安装中被授权、可识别；它不等于已经消耗真实模型额度完成一次外部调用。本次没有擅自运行真实 `/swarm` 任务，也没有创建真实外部子 agent。

## 三、基线失败用例：是断言过时，不是校验退化

失败用例为 `configuration rejects empty briefs, invalid aliases/routes and incomplete rules`。

旧断言期待：

- 只写 `model`、将 `provider` 置空时报 `provider requires text`；
- 只写 `provider`、将 `model` 置空时报 `model requires text`。

当前真实契约已经改为：**provider/model 必须同时填写，或同时留空以继承协调者。** 单边留空仍会被拒绝，真实错误为：

```text
provider and model must either both be set or both be empty to inherit the coordinator.
```

所以校验没有放宽，反而把“可继承的完整路由”和“残缺的显式路由”区分得更准确。`test/config.test.js:56-62` 现在检查两种单边为空都报同一条成对路由错误，并明确检查双边为空的继承写法合法；空 brief、非法别名、非法 match、空关键词和空 worker 的拒绝断言全部保留。

### 同步修复的运行时真实缺陷

`src/config.js` 允许继承路由，但原 `src/runtime.js:94` 对所有 worker 无条件读取 `worker.route.provider`。继承 worker 没有显式 `route`，会在建队前触发：

```text
TypeError: Cannot read properties of undefined (reading 'provider')
```

现已在路由预校验前过滤无显式路由的 worker。后续 `plan` 会把协调者当前的完整 `{ provider, model, reasoningEffort }` 传给 worker 和 verifier。模拟器的内存 DSH fixture 实测该链路通过。用户当前 11 个 worker 都显式填写了路由，因此这个缺陷不是用户配置无法工作的直接原因。

**修前 → 修后对照：** 将 `src/runtime.js` 临时恢复为 `HEAD` 基线后，同一条 `node tools/simulate-team.mjs` 以退出码 1 失败，报错为 `TypeError: Cannot read properties of undefined (reading 'provider')`，栈定位旧 `src/runtime.js:96:37` 与 `startConfigured`；恢复修复后，同一命令的三项运行时自检全部 PASS。回归断言放在 `tools/simulate-team.mjs` 的继承路由场景中，检查 worker/verifier 的完整继承路由及实际激活路由；没有修改 `test/runtime.test.js`，因为本任务授权只允许修改 `test/config.test.js` 中的既有失败用例。

追加授权后，独立的 `test/runtime-route.test.js` 又将显式覆盖与隐式继承两条路径纳入 `npm test`：它同时检查显式路由只校验一次、继承 worker 和 verifier 的完整路由，以及两个实际 `startActivation.agentOptions`。该测试在旧 runtime 上按预期以同一 `undefined.provider` 失败，在修复后通过；全量测试为 58/58。

## 四、任务文本到子 agent 的真实判定链

```text
/swarm <任务>
  → index.js command 读取当前配置
  → SwarmRuntime.startConfigured
  → resolveAutoAssignment
  → 按规则顺序筛选 enabled 规则
  → objective 与 keywords 均转小写，做“子串包含”匹配
  → any：任一关键词命中；all：全部关键词命中
  → 合并所有命中规则的 worker
  → 对每个显式路由去重并校验 provider/model/reasoningEffort
  → plan 创建成员；每最多 4 个 worker 配 1 个 verifier
  → publish 公开分工
  → startActivation，将 member.route 作为 agentOptions 启动子 agent
```

匹配实现位置：`src/config.js:150-159` 的 `resolveAutoAssignment`；`src/config.js:154` 与 `src/config.js:157` 分别对任务和关键词做小写转换，`src/config.js:158-159` 执行 `haystack.includes(keyword)`。

**正向实测：本轮用户原始目标确实自动建了队。** 当前公开 board 的 #1 是原始目标，#2/#3 分别是给 `@verifier` 与 `@frontend` 的自动简报；成员列表出现 coordinator、monitor、verifier、frontend。实际链路为“子串匹配 → 命中前端规则 → 建 coordinator/monitor/verifier + frontend”，证明 autoAssign 不是只在模拟器中成立。此时实际协调者路由是 `moma/deepseek-latest-flash`，worker 是 `moma/kimi-k3.1-pro`。

关键边界：

- **`taskTypes` 不参与匹配。** 它是配置页的任务分类/模板元数据，不是运行时过滤条件。
- **不支持排除词。** 配置只有正向 `keywords` 和 `any/all`，没有 `excludeKeywords`、否定词、正则、优先级或“命中后停止”；无法表达“包含页面但排除配置页面”。需要避免误命中时，只能收窄词表/拆规则，或回退到协调者手动 `swarm_assign`；增加排除词能力需要另行扩展配置契约与 UI。
- 中文可以正常匹配，但只是字面量子串，不是语义理解，也不会自动补同义词。
- 未命中或 `autoAssign:false` 时走原协调者 followup：建立 coordinator + monitor，要求协调者再调用 `swarm_assign`。**它不会按规则立即创建 worker，也不保证协调者一定继续调用工具。** 用户可用 `/swarm status` 或 `/swarm board` 检查。
- verifier 默认继承协调者路由，而不是继承某个 worker 的安全模型或后端模型。
- 并发上限由 Host 控制；超过容量时成员会排队，不代表规则没有命中。

## 五、用户当前配置的实测表格

路由简称：

- **K**：`moma-gateway / moma/kimi-k3.1-pro / max`
- **D**：`moma-gateway / moma/deepseek-latest-flash / max`
- **G**：`moma-gateway / moma/glm-5.3 / max`
- **C**：协调者默认路由；本次模拟为 K。

| 任务文案 | 命中规则与词 | 自动 worker → 路由 | verifier |
|---|---|---|---|
| 修复登录按钮样式错位 | 调试修复 `[修复]` | debugger、refactorer、tester、reviewer、docs、researcher、developer → 全部 K | 2 个 → C |
| 给报告加导出 PDF 接口 | 后端 `[接口]` | backend、backend-2 → 全部 D | 1 个 → C |
| 分析这批需求文档并出评审意见 | 调试修复 `[文档]` | debugger、refactorer、tester、reviewer、docs、researcher、developer → 全部 K | 2 个 → C |
| 配置页面很丑，很多按钮位置不对 | 前端 `[页面]` | frontend → K | 1 个 → C |
| 调整配色和间距，改善可访问性 | 无 | 无自动 worker | 无自动 verifier |

复现命令：

```bash
node tools/simulate-team.mjs
```

该命令使用真实的 `normalizeConfig`、`resolveAutoAssignment`、`openBoard`、`plan` 和 `SwarmRuntime.startConfigured`；仅将最终子 agent 激活替换成内存 fixture，因此不会消耗模型额度或改动用户配置。

## 六、盲区与逐项判断

### 6.1 中文任务描述：能匹配，但当前关键词覆盖不足

当前前端词为 `前端/frontend/UI/页面/UE/UX/高保真页面设计/前端开发编码`。`按钮`、`样式`、`错位`、`布局`、`丑`、`配色`、`间距`、`可访问性`、`a11y`、`无障碍`均不在其中；`分析`、`需求`、`评审`也不在文档调研相关词中。原话因为包含`页面`能够命中，但不能据此认为近义表述已完整覆盖。

这不是中文编码问题。相同函数能命中 `修复`、`文档`、`页面`，问题是词表和团队划分。建议采用第七节词表，并继续保留 `any`；若改成 `all`，任务必须同时包含该规则的所有关键词，会更容易完全不命中。

### 6.2 一条过宽的 `any` 规则会放大团队规模

当前“调试修复”含 20 个关键词和 7 个 worker。`文档` 或 `测试` 单独出现，也会同时派 debugger、refactorer、developer 等角色。这是配置语义问题，不应靠修改匹配引擎来掩盖。

**实测并集规模：** 输入「设计新的设置页面并修复样式」同时命中前端与调试修复，产生 **8 个 worker = frontend + 调试大规则的 7 人**，以及 2 个 verifier；该结果已由独立 verifier 复核。这就是应拆分大规则、而不是继续堆关键词的直接理由。

两种改法的取舍：

| 改法 | 优点 | 代价 / 边界 | 建议 |
|---|---|---|---|
| **按职责拆规则**（推荐） | 文档只派 docs/researcher/reviewer，测试只派 tester，调试只派 debugger/developer；每个任务只得到相关专业角色 | 规则数量增加；任务同时含多类关键词时仍会按并集派多人，这是有意保留的跨专业协作 | 采用第七节完整配置 |
| **保留大规则、减少 worker 数** | 配置短，直接把 7 人缩成例如 debugger/developer 2 人 | 只是降低成本和噪音，仍会把文档、测试、调研任务错派给调试角色；删掉的角色在需要时不会出现 | 只适合临时降噪 |

引擎没有独立的 `maxWorkers` 配置项；“限制 worker 数”就是减少该规则的 `workers` 条目，不能指望一个不存在的人数阈值自动裁剪。

### 6.3 同 provider/model、不同 reasoningEffort：运行时没有误判

- 路由去重键包含 `provider + model + reasoningEffort`。
- 与协调者当前路由相同时，只有 effort 也相同才跳过重复校验；effort 不同仍进入模型能力校验。
- 授权名单按 provider/model 判断，具体 effort 再由 `resolveCallConfig` 校验，这是正确的两层检查。
- 模拟器实际让同一 `test/base` 分别以 `low`、`max` 启动，二者均独立验证、独立保留。现有测试也验证非法 effort 不会因为 provider/model 与当前模型相同而绕过。

### 6.4 配置页“按模板重复添加”不会更新已有团队路由

`lib/client.js` 的 `findMatchingTeam` 只比较任务类型与角色组合，不比较 provider/model/reasoningEffort。相同组合再次从模板添加时会复用已有规则；不能把这个动作用作“更新已有团队路由”。

需要改路由时，应直接编辑现有 worker 卡片并保存，或删除旧规则后重建。该限制属于客户端模板选择逻辑；本次遵守权限边界，没有修改 `lib/client.js`。

### 6.5 无命中不是完全静默，但最容易被误认为“团队已经开工”

followup 会交给协调者，命令也会返回已启动；但在协调者实际调用 `swarm_assign` 之前，board 只有 coordinator + monitor。检查自动建队是否发生，应看是否存在 worker/verifier 成员，而不是只看“Whale Pod 已启动”。

### 6.6 空关键词不会触发 `every` 空真值误命中

`resolveAutoAssignment` 在 `src/config.js:151` 先调用 `normalizeConfig(input)`；后者在 `src/config.js:120` 对空 `keywords` 抛出 `requires at least one keyword`。因此 `all + []` 不会到达 `every` 并命中所有任务，`any + []` 也不会成为一条保存成功但永远不触发的规则。

模拟器分别为 `any`、`all` 增加两项断言：直接规范化和自动分派都必须报同一校验错误。基线与当前代码均通过；这是防止未来回归的测试，不是本次虚构的修前失败，也不需要添加不可达的匹配层 guard。

## 七、推荐配置：可直接粘贴的完整条目

以下片段保留现有 11 个 worker 和三种模型，仅做两件事：

1. 扩充前端、调试、文档调研等中文关键词；
2. 把原“调试修复”大规则拆成调试、重构、测试、文档调研等规则，避免一个关键词派出 7 人。

用法：在 `cordis.patch.yml` 中备份并**完整替换现有 `- id: agy-swarm` 条目**，保持顶层列表结构；不要把本片段重复追加在原条目后面。

```yaml
- id: agy-swarm
  name: dsh-agy-swarm
  config:
    quietMs: 30000
    autoAssign: true
    rules:
      - id: rule-mxe30xhg-2
        name: 前端
        enabled: true
        match: any
        taskTypes: [frontend]
        keywords: [前端, frontend, UI, 页面, UE, UX, 高保真页面设计, 前端开发编码, 样式, 按钮, 错位, 布局, 丑, 配色, 间距, 可访问性, a11y, 无障碍, 交互, 响应式, CSS, 组件]
        workers:
          - name: frontend
            brief: 负责前端界面与交互实现，覆盖响应式、键盘操作和可访问性。只修改职责内的前端文件，交付变更说明、涉及路径以及实际运行的构建或测试结果。
            provider: moma-gateway
            model: moma/kimi-k3.1-pro
            role: frontend
            reasoningEffort: max
      - id: rule-mxedf4f5-2
        name: 后端
        enabled: true
        match: any
        taskTypes: [backend]
        keywords: [后端, backend, API, 接口, 服务, 数据库, 导出]
        workers:
          - name: backend
            brief: 负责后端接口、业务逻辑与数据处理。明确边界条件和错误处理，只修改职责内的文件；交付接口或行为变化、涉及路径及实际验证结果。
            provider: moma-gateway
            model: moma/deepseek-latest-flash
            role: backend
            reasoningEffort: max
          - name: backend-2
            brief: 负责后端接口、业务逻辑与数据处理。明确边界条件和错误处理，只修改职责内的文件；交付接口或行为变化、涉及路径及实际验证结果。
            provider: moma-gateway
            model: moma/deepseek-latest-flash
            role: backend
            reasoningEffort: max
      - id: rule-mxediku1-3
        name: 调试修复
        enabled: true
        match: any
        taskTypes: [debug]
        keywords: [调试, 修复, bug, debug, 报错, 异常, 失败, 错位]
        workers:
          - name: debugger
            brief: 负责复现和定位问题，先给出可验证的根因证据，再做最小修复并补充回归检查。交付复现步骤、根因、修复路径和测试结果。
            provider: moma-gateway
            model: moma/kimi-k3.1-pro
            role: debugger
            reasoningEffort: max
          - name: developer
            brief: 负责分配给你的实现任务。先确认范围和约束，只修改职责内的文件；完成后运行相关检查，交付变更摘要、文件路径和实际验证结果。
            provider: moma-gateway
            model: moma/kimi-k3.1-pro
            role: developer
            reasoningEffort: max
      - id: rule-refactor
        name: 重构优化
        enabled: true
        match: any
        taskTypes: [refactor]
        keywords: [重构, 优化, refactor, 性能, 可维护性]
        workers:
          - name: refactorer
            brief: 负责在保持既有行为和兼容性的前提下改善结构或性能。先识别约束与回归风险，交付重构说明、涉及路径以及对比或回归验证结果。
            provider: moma-gateway
            model: moma/kimi-k3.1-pro
            role: refactorer
            reasoningEffort: max
      - id: rule-testing
        name: 测试验收
        enabled: true
        match: any
        taskTypes: [testing]
        keywords: [测试, 验收, test, 回归, 边界测试]
        workers:
          - name: tester
            brief: 负责测试设计与执行，覆盖正常、边界和失败路径。独立运行相关测试，不修改生产实现来迎合用例；交付用例范围、命令、结果和未覆盖风险。
            provider: moma-gateway
            model: moma/kimi-k3.1-pro
            role: tester
            reasoningEffort: max
      - id: rule-docs-research
        name: 文档调研
        enabled: true
        match: any
        taskTypes: [docs, research]
        keywords: [文档, docs, README, 说明, 教程, 交付文档, 调研, 研究, research, 选型, 分析, 需求, 评审]
        workers:
          - name: researcher
            brief: 负责调研和方案对比，优先使用权威来源并记录日期与链接。区分事实、推断和建议，交付结论、关键证据、权衡及未解决问题。
            provider: moma-gateway
            model: moma/kimi-k3.1-pro
            role: researcher
            reasoningEffort: max
          - name: docs
            brief: 负责与实现一致的用户或开发文档，核对入口、参数、示例和限制。只修改分配的文档，交付变更路径、内容摘要和事实核对结果。
            provider: moma-gateway
            model: moma/kimi-k3.1-pro
            role: docs
            reasoningEffort: max
          - name: reviewer
            brief: 负责独立代码评审，检查需求覆盖、兼容性、安全与测试证据。按严重程度列出可定位的问题；没有问题时明确说明已检查的范围和残余风险。
            provider: moma-gateway
            model: moma/kimi-k3.1-pro
            role: reviewer
            reasoningEffort: max
      - id: rule-mxedmc5w-4
        name: 安全
        enabled: true
        match: any
        taskTypes: [security]
        keywords: [安全, security, 漏洞, 审计, 鉴权, 数据暴露]
        workers:
          - name: security
            brief: 负责安全审查，检查输入边界、鉴权、数据暴露和滥用路径。提供可复现证据与分级建议，不执行破坏性验证；交付发现、影响、修复建议和残余风险。
            provider: moma-gateway
            model: moma/glm-5.3
            role: security
            reasoningEffort: max
  disabled: false
```

按同一匹配算法，这份推荐配置会把：

- `修复登录按钮样式错位` 分派为 frontend + debugger + developer，而不是 7 人；
- `分析这批需求文档并出评审意见` 分派为 researcher + docs + reviewer；
- `调整配色和间距，改善可访问性` 分派为 frontend，不再落入无命中回退。

## 八、验证清单与边界

```bash
npm test
node tools/simulate-team.mjs
git diff --check
```

结果：58/58；5 条任务文案均输出规则、worker、路由和 verifier；空关键词与三项运行时自检全部 PASS；推荐 YAML 的解析、`normalizeConfig` 和 5 条推荐分派断言通过；diff 无空白错误。

本次只改授权范围：`src/**`、失败用例所在的 `test/config.test.js`、追加授权的 `test/runtime-route.test.js`、新增 `tools/simulate-team.mjs`、新增本文档。未改 `lib/client.js`、`index.js`、README 或 `package.json`，也未改用户的 `cordis.patch.yml`。
