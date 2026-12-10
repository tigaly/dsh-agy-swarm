# dsh-agy-swarm v0.7.8 代码审查与开发清单

tigaly/dsh-agy-swarm　·　2026-12-10　·　[审查提交 63e9a21](https://github.com/tigaly/dsh-agy-swarm/tree/63e9a21aefdc39b8475eddffdba3c5583cdb48c6)

建议下一补丁版先修复 Web 定向消息、跨轮次停止和停止后仍投递旧任务这三个问题。

## 审查发现

### P1　Web 面板给执行者或验证者发定向消息会失败

Web 的 `tell` 漏传了宿主 `prompt` 要求的 `AbortSignal`。用 DSH RC 的实际方法和内存收件箱复测，抛出 `TypeError`，收件数为 0。传入信号后投递成功。Alpha 的实现也读取该参数。 [src/remote.js 137-139](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/src/remote.js#L137-L139) · [DSH RC 投递实现](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/subagent/subagent/src/manager.ts#L629-L635) · [DSH Alpha 投递实现](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.4/packages/subagent/subagent/src/manager.ts#L650-L656)

### P1　旧页面的停止请求会中断新一轮任务

同一会话从 A 轮切到 B 轮后，再提交 A 页面的停止请求，实际进入 `stopped` 的是 B 轮。请求只带 `sessionId`，宿主按当前活动轮次执行。修改简报和移除同名成员也使用这套定位方式。 [src/remote.js 159-164](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/src/remote.js#L159-L164) · [Web 请求入口](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/lib/client.js#L2954-L2959)

### P1　建队途中停止后，协调者仍会收到旧任务

手动启动一项命中组队规则的任务，在子任务等待投递时点击停止。恢复投递后，启动调用仍返回 `auto`，并给协调者追加 1 条旧任务提示。等待结束处只检查了启动请求的信号。 [src/runtime.js 149-164](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/src/runtime.js#L149-L164)

### P2　报告重交后，概览和关系图仍显示旧版已通过

报告 `#4` 通过后重交 `#6`，宿主已将新版标为 `pending`，界面仍显示「4/4 已通过」。改简报后，卡片还保留旧标题。界面分别取最近的报告和评审，未核对评审所对应的报告号。 [lib/client.js 827-841](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/lib/client.js#L827-L841) · [宿主的报告与评审规则](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/src/board.js#L221-L241)

### P2　等待并发名额的任务可能被自动换轮

开启会话自动协作，宿主满载时仍有 1 份简报待投递。默认配置下，距最后一帖超过两分钟后再发进度追问，插件就开了新一轮，原简报离开当前调度。活动轮次的判断遗漏了待投递工作。 [src/auto.js 27-34](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/src/auto.js#L27-L34) · [宿主满载时的处理](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/src/runtime.js#L259-L263)

### P2　同时发帖时，回执可能显示另一条帖子的收件人

两条帖子分别提及 `@left` 和 `@right`，消息板正确记录了收件人，两次回执却都显示 `@right`。界面从返回快照中取最后一帖，并发发帖会改变这个位置。 [lib/client.js 2853-2861](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/lib/client.js#L2853-L2861) · [发帖响应](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/src/remote.js#L114-L120)

## 实测结果与范围

**完整套件**　Windows、Node 24.22.1、Edge 158。开启真实浏览器用例后，143 项中 140 项通过、3 项失败。3 项都涉及「回到最新」，单独复跑仍失败。两种布局在动画结束后都到达底部，按钮会在中途重新出现，部分断言取样早于动画结束。 [3 个浏览器用例](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/test/visual/preview-harness.test.mjs#L189-L248)

**干净检出**　按文档执行 `npm ci` 因缺少锁文件失败。改用 `npm install` 后，默认加载器仍导致 6 个测试文件加载失败。本次通过 `DSH_RUNTIME_ENTRY` 显式指定了依赖解析入口。 [测试说明](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/TESTING.md#L62-L69) · [测试加载器](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/tools/test-loader.mjs#L20-L39)

**验证范围**　已覆盖 RC 的实际投递方法、内存会话中的轮次与验收行为，以及离线页面在真实 Edge 中的交互。两套完整 DSH 宿主搭配真实模型的端到端验收仍待执行。

## 开发待办

建议按以下顺序处理。前四项用于下一补丁版，后两项用于后续功能迭代。

- [ ] **修复定向消息和停止操作**　向宿主传递取消信号。Web 写请求带上显示时的 `boardId`，启动在等待投递后复核轮次。

  验收条件　Web 私信获得宿主消息 ID。A 轮旧页面不能停止 B 轮。停止成功后新增旧任务提示为 0。

- [ ] **绑定报告版本与发帖回执**　记录任务修订号、报告号、验证者和结论。发帖接口返回本帖编号与各收件人的状态。

  验收条件　逐步回放「通过 → 重交 → 返工 → 再通过」，界面与宿主一致。并发两帖各有准确回执。

- [ ] **保留并恢复等待容量的任务**　区分等待容量、等待评审、暂停和已结束，恢复时沿用原帖号。

  验收条件　满载三分钟后追问进度，原轮次仍可查看。名额释放或会话重开后，原任务继续投递。

- [ ] **建立可复现的发布检查**　提交 npm 锁文件，默认从项目解析依赖。为 RC 和 Alpha 建测试矩阵，让滚动断言等待动画稳定。

  验收条件　干净检出可跑测试。发布包能在临时 profile 中走通建队、私信、返工、收尾和重开。

- [ ] **增加组队预演和每轮人数上限**　复用现有模拟器的匹配逻辑，预览命中关键词、执行者和验证者数量、模型路由。 [现有组队模拟器](https://github.com/tigaly/dsh-agy-swarm/blob/63e9a21aefdc39b8475eddffdba3c5583cdb48c6/tools/simulate-team.mjs#L68-L99)

  验收条件　预演消耗零次模型调用。同一配置和任务的预演名单与实际建队一致。

- [ ] **导出可贴进 PR 的验收单**　按轮导出目标、改动文件或提交、验证命令与结果、具名验证者、返工项和未完成项。

  验收条件　由一名未参与会话的同事根据验收单定位交付版本，并重做关键检查。
�任务继续投递。

- [ ] **建立可复现的发布检查**　提交 npm 锁文件，默认从项目解析依赖。为 RC 和 Alpha 建测试