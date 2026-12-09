import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createPreviewData } from '../../tools/preview/fixtures.mjs';
import { buildPreviewHtml, instrumentClient } from '../../tools/preview/html.mjs';
import { parseArgs } from '../../tools/preview/render.mjs';
import { capturePreview, findEdge, findReactUmd } from '../../tools/preview/edge.mjs';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

test('fixtures satisfy the real component config, catalog and board contracts', () => {
  const { config, options, board } = createPreviewData();
  assert.equal(config.rules.length, 2);
  assert.deepEqual(config.rules.map((rule) => rule.workers.length), [3, 3]);
  assert.equal(config.rules.some((rule) => 'workerNames' in rule), false);
  assert.ok(config.rules.flatMap((rule) => rule.workers).every((worker) => worker.name && worker.brief && worker.provider && worker.model));
  assert.deepEqual(options.providers.map((provider) => provider.id), ['gateway', 'moma']);
  assert.equal(options.providerModels.gateway.provider, 'gateway');
  assert.ok(options.providerModels.gateway.models.every((model) => model.id && model.name));
  assert.ok(board.id && board.title && board.objective && board.phase);
  assert.equal(board.members.length, 8);
  assert.equal(board.posts.length, 14);
});

test('client instrumentation is in memory and does not modify the checked-in file', async () => {
  const path = new URL('../../lib/client.js', import.meta.url);
  const before = await readFile(path, 'utf8');
  const result = instrumentClient(before);
  const after = await readFile(path, 'utf8');
  assert.equal(sha256(after), sha256(before));
  assert.equal(sha256(after), result.sha256);
  assert.match(result.source, /window\.__swarmPreview = \{ createComponents, zh, en \};/);
});

test('HTML uses real remote endpoints and serializes fixture text safely', async () => {
  const source = await readFile(new URL('../../lib/client.js', import.meta.url), 'utf8');
  const html = buildPreviewHtml({
    clientSource: instrumentClient(source).source,
    reactSource: 'window.React = {};',
    reactDomSource: 'window.ReactDOM = {};',
    data: createPreviewData(),
    page: 'settings', locale: 'zh', mode: 'normal', timeoutMs: 15000,
  });
  assert.match(html, /name === 'config'/);
  assert.match(html, /name === 'options'/);
  assert.match(html, /name === 'models'/);
  assert.doesNotMatch(html, /config\/get|options\/get/);
  assert.match(html, /definition\.id === 'dsh-agy-swarm'/);
});

test('CLI validates dimensions, graph alias and failure-mode scope', () => {
  const graph = parseArgs(['--page', 'graph', '--viewport', '560x720', '--out', 'graph.png']);
  assert.equal(graph.page, 'session');
  assert.equal(graph.tab, 'graph');
  assert.deepEqual(graph.viewport, { width: 560, height: 720 });
  assert.equal(parseArgs(['--scroll', 'bottom', '--out', 'bottom.png']).scroll, 'bottom');
  assert.equal(parseArgs(['--page', 'session', '--layout', 'page', '--out', 'page.png']).layout, 'page');
  assert.throws(() => parseArgs(['--layout', 'page', '--out', 'x.png']), /--layout/);
  assert.throws(() => parseArgs(['--page', 'session', '--layout', 'other', '--out', 'x.png']), /--layout/);
  assert.throws(() => parseArgs(['--scroll', 'middle', '--out', 'x.png']), /--scroll/);
  assert.throws(() => parseArgs(['--page', 'settings']), /--out/);
  assert.throws(() => parseArgs(['--viewport', '12x20', '--out', 'x.png']), /viewport/i);
  assert.throws(() => parseArgs(['--page', 'session', '--mode', 'timeout', '--out', 'x.png']), /only applicable/);
  assert.equal(parseArgs(['--help']).help, true);
});

async function browserHtml(mode = 'normal', timeoutMs = 15000, page = 'settings', constrainSession = true) {
  const client = await readFile(new URL('../../lib/client.js', import.meta.url), 'utf8');
  const deps = findReactUmd();
  const [reactSource, reactDomSource] = await Promise.all([
    readFile(deps.react, 'utf8'), readFile(deps.reactDom, 'utf8'),
  ]);
  return buildPreviewHtml({
    clientSource: instrumentClient(client).source, reactSource, reactDomSource,
    data: createPreviewData(), page, locale: 'zh', mode, timeoutMs, constrainSession,
  });
}

test('real Edge renders populated settings without document overflow', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 30000,
}, async () => {
  const result = await capturePreview({
    html: await browserHtml(), viewport: { width: 800, height: 800 }, page: 'settings', edgePath: findEdge(),
  });
  assert.equal(result.png.subarray(1, 4).toString(), 'PNG');
  assert.ok(result.metrics.settings.form, JSON.stringify({ bodyText: result.metrics.bodyText, previewError: result.metrics.previewError, remoteEvents: result.metrics.remoteEvents }));
  assert.equal(result.metrics.document.horizontalOverflow, false);
  assert.equal(result.metrics.settings.headerActions, 0);
  assert.equal(result.metrics.settings.savebarActions, 1);
  assert.equal(result.metrics.settings.settingsPaddingBottom, '88px');
});

test('real Edge bottom capture keeps the narrow sticky savebar in view', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 30000,
}, async () => {
  const result = await capturePreview({
    html: await browserHtml(), viewport: { width: 560, height: 720 }, page: 'settings',
    scroll: 'bottom', edgePath: findEdge(),
  });
  const { savebar, savebarPosition, savebarBottom, settingsPaddingBottom } = result.metrics.settings;
  assert.equal(savebarPosition, 'sticky');
  assert.equal(savebarBottom, '8px');
  assert.equal(settingsPaddingBottom, '140px');
  assert.equal(result.metrics.document.horizontalOverflow, false);
  assert.ok(savebar.y >= 0 && savebar.y + savebar.height <= 720);
});

test('real Edge options loading does not block the resolved config form', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 30000,
}, async () => {
  const result = await capturePreview({
    html: await browserHtml('timeout', 100), viewport: { width: 800, height: 800 },
    page: 'settings', mode: 'timeout', timeoutMs: 100, edgePath: findEdge(),
  });
  assert.deepEqual(result.metrics.pendingRemoteCalls, ['options']);
  assert.ok(result.metrics.elapsedFromFirstRemoteCallMs >= 100);
  assert.ok(result.metrics.settings.form);
  assert.equal(result.metrics.settings.optionsLoading, true);
  assert.equal(result.metrics.settings.optionsRetry, false);
  assert.ok(result.metrics.settings.configControls.length > 0);
  assert.ok(result.metrics.settings.configControls.every((control) => !control.disabled));
  assert.match(result.metrics.bodyText, /正在加载任务类型/);
  assert.ok(result.metrics.remoteEvents.some((event) => event.name === 'config' && event.type === 'resolved'));
});

test('real Edge options timeout exposes retry while config remains editable', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 35000,
}, async () => {
  const result = await capturePreview({
    html: await browserHtml('timeout', 20500), viewport: { width: 800, height: 800 },
    page: 'settings', mode: 'timeout', timeoutMs: 20500, edgePath: findEdge(),
  });
  assert.deepEqual(result.metrics.pendingRemoteCalls, ['options']);
  assert.ok(result.metrics.elapsedFromFirstRemoteCallMs >= 20000);
  assert.ok(result.metrics.settings.form);
  assert.equal(result.metrics.settings.optionsLoading, false);
  assert.equal(result.metrics.settings.optionsRetry, true);
  assert.ok(result.metrics.settings.configControls.length > 0);
  assert.ok(result.metrics.settings.configControls.every((control) => !control.disabled));
  assert.match(result.metrics.bodyText, /无法加载任务、角色或 Provider 目录/);
});

test('real Edge session IA renders pixel avatars and opens discussion at latest', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 30000,
}, async () => {
  const result = await capturePreview({
    html: await browserHtml('normal', 15000, 'session'), viewport: { width: 375, height: 800 },
    page: 'session', tab: 'messages', edgePath: findEdge(),
  });
  assert.equal(result.metrics.document.horizontalOverflow, false);
  assert.deepEqual(result.metrics.session.tabs.map(tab => tab.text), ['概览', '讨论板14', '成员8', '关系图']);
  assert.equal(result.metrics.session.posts, 14);
  assert.equal(result.metrics.session.avatars, 14);
  assert.equal(result.metrics.session.scroll.atBottom, true, JSON.stringify(result.metrics.session));
  assert.equal(result.metrics.session.latestButton, false);
  const toolbar = result.metrics.session.layout.find(region => region.selector === '.agy-session-toolbar');
  assert.equal(toolbar.position, 'sticky');
  assert.equal(Math.round(toolbar.rect.y), 0);
});

test('real Edge scrolling up reveals latest and clicking it returns to bottom', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 30000,
}, async () => {
  const result = await capturePreview({
    html: await browserHtml('normal', 15000, 'session'), viewport: { width: 375, height: 800 },
    page: 'session', tab: 'messages', scroll: 'latest', edgePath: findEdge(),
  });
  assert.equal(result.metrics.session.latestSeen, true);
  assert.equal(result.metrics.session.latestButton, false);
  assert.equal(result.metrics.session.unread, '0');
  assert.equal(result.metrics.session.scroll.atBottom, true, JSON.stringify(result.metrics.session));
});

test('real Edge new posts preserve scroll-back and unread until latest is clicked', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 30000,
}, async () => {
  const result = await capturePreview({
    html: await browserHtml('normal', 15000, 'session'), viewport: { width: 375, height: 800 },
    page: 'session', tab: 'messages', edgePath: findEdge(),
    probe: async ({ evaluate, waitUntil }) => {
      assert.equal(await evaluate(`document.querySelector('.agy-session-scroll').scrollTop > 0`), true);
      await evaluate(`document.querySelector('.agy-session-scroll').scrollTo({ top: 0, behavior: 'instant' })`);
      await waitUntil(`Boolean(document.querySelector('.agy-latest-button'))`);
      assert.equal(await evaluate(`window.__previewAppendPost()`), 15);
      await waitUntil(`document.querySelector('.agy-unread-badge')?.textContent === '1'`);
      assert.equal(await evaluate(`[...document.querySelectorAll('.agy-post')].at(-1).getBoundingClientRect().top < innerHeight`), false);
      await evaluate(`document.querySelector('.agy-latest-button').click()`);
      await waitUntil(`[...document.querySelectorAll('.agy-post')].at(-1).getBoundingClientRect().bottom < innerHeight`);
      assert.equal(await evaluate(`Boolean(document.querySelector('.agy-latest-button'))`), false);
    },
  });
  assert.equal(result.metrics.session.posts, 15);
  assert.equal(result.metrics.session.unread, '0');
  assert.ok(result.metrics.session.visiblePosts.includes(15));
  assert.equal(result.metrics.session.scroll.atBottom, true);
});

test('real Edge unconstrained Host page follows document scrolling and unread', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 30000,
}, async () => {
  const result = await capturePreview({
    html: await browserHtml('normal', 15000, 'session', false), viewport: { width: 375, height: 800 },
    page: 'session', tab: 'messages', edgePath: findEdge(),
    probe: async ({ evaluate, waitUntil }) => {
      assert.equal(await evaluate(`document.scrollingElement.scrollTop > 0`), true);
      await evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`);
      await waitUntil(`Boolean(document.querySelector('.agy-latest-button'))`);
      await evaluate(`window.__previewAppendPost()`);
      await waitUntil(`document.querySelector('.agy-unread-badge')?.textContent === '1'`);
      await evaluate(`document.querySelector('.agy-latest-button').click()`);
      await waitUntil(`[...document.querySelectorAll('.agy-post')].at(-1).getBoundingClientRect().bottom < innerHeight`);
    },
  });
  assert.equal(result.metrics.session.posts, 15);
  assert.equal(result.metrics.session.pageScroll.atBottom, true);
  assert.ok(result.metrics.session.visiblePosts.includes(15));
  assert.equal(result.metrics.session.latestButton, false);
});

test('real Edge replay controls, live cursor, mentions, zoom and fullscreen work', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 35000,
}, async () => {
  const result = await capturePreview({
    html: await browserHtml('normal', 15000, 'session'), viewport: { width: 800, height: 800 },
    page: 'session', tab: 'graph', edgePath: findEdge(),
    probe: async ({ evaluate, waitUntil }) => {
      assert.match(await evaluate(`document.querySelector('.agy-replay-status').textContent`), /^14 of 14/);
      await evaluate(`document.querySelector('[aria-label="上一条"]').click()`);
      await waitUntil(`document.querySelector('.agy-replay-status').textContent.startsWith('13 of 14')`);
      await evaluate(`window.__previewAppendPost()`);
      await waitUntil(`document.querySelector('.agy-replay-status').textContent.startsWith('13 of 15')`);
      assert.equal(await evaluate(`document.querySelector('.agy-replay-player>.agy-live-note').textContent`), '已结束');
      await evaluate(`document.querySelector('[aria-label="末条"]').click()`);
      await waitUntil(`document.querySelector('.agy-replay-status').textContent.startsWith('15 of 15')`);
      await evaluate(`[...document.querySelectorAll('.agy-graph-modes button')].find(button => button.textContent === '提及图').click()`);
      await waitUntil(`[...document.querySelectorAll('.agy-graph-modes button')].at(-1).getAttribute('aria-pressed') === 'true'`);
      assert.equal(await evaluate(`document.querySelectorAll('.agy-graph-edge').length > 0`), true);
      await evaluate(`document.querySelector('[aria-label="放大"]').click()`);
      await waitUntil(`document.querySelector('.agy-honeycomb').style.width === '110%'`);
      await evaluate(`document.querySelector('[aria-label="全屏"]').click()`);
      await waitUntil(`(document.fullscreenElement || document.querySelector('.agy-graph-card.is-fullscreen')) && document.querySelector('[aria-label="退出全屏"]')?.getClientRects().length > 0`);
      await evaluate(`document.querySelector('[aria-label="退出全屏"]').click()`);
      await waitUntil(`!document.fullscreenElement && !document.querySelector('.agy-graph-card.is-fullscreen') && document.querySelector('[aria-label="全屏"]')?.getClientRects().length > 0`);
      await evaluate(`document.querySelector('[aria-label="首条"]').click()`);
      await waitUntil(`document.querySelector('.agy-replay-status').textContent.startsWith('0 of 15')`);
      await evaluate(`document.querySelector('.agy-replay-play').click()`);
      await waitUntil(`Number(document.querySelector('.agy-replay-status').textContent.split(' ')[0]) >= 1`);
      await evaluate(`document.querySelector('.agy-replay-play').click()`);
      await evaluate(`(() => { const input = document.querySelector('.agy-replay-range'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(input, '5'); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await waitUntil(`document.querySelector('.agy-replay-status').textContent.startsWith('5 of 15')`);
    },
  });
  assert.equal(result.metrics.session.replayControls.length, 5);
  assert.deepEqual(result.metrics.session.graphModes.map(item => item.disabled), [false, false]);
  assert.equal(result.metrics.session.graphModes[1].pressed, 'true');
  assert.match(result.metrics.session.replayStatus, /^5 of 15/);
  assert.equal(result.metrics.document.horizontalOverflow, false);
});
test('real Edge compact honeycomb has finite replay time and non-overlapping nodes', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 30000,
}, async () => {
  const result = await capturePreview({
    html: await browserHtml('normal', 15000, 'session'), viewport: { width: 375, height: 800 },
    page: 'session', tab: 'graph', edgePath: findEdge(),
  });
  assert.equal(result.metrics.document.horizontalOverflow, false);
  assert.equal(result.metrics.session.graphNodes, 6);
  assert.ok(result.metrics.session.avatars >= 6);
  assert.doesNotMatch(result.metrics.session.replayStatus, /NaN/);
  assert.equal(result.metrics.session.graphControls.length, 3);
  assert.equal(result.metrics.session.graphControls.filter(control => !control.disabled).length, 3);
  const rects = result.metrics.session.graphNodeRects;
  for (let a = 0; a < rects.length; a += 1) for (let b = a + 1; b < rects.length; b += 1) {
    const first = rects[a]; const second = rects[b];
    const separated = first.x + first.width <= second.x || second.x + second.width <= first.x
      || first.y + first.height <= second.y || second.y + second.height <= first.y;
    assert.ok(separated, `hexagon ${a} overlaps ${b}: ${JSON.stringify({ first, second })}`);
  }
});

// 真实滚轮：用 CDP Input.dispatchMouseEvent(mouseWheel) 发事件，断言 scrollTop 真的变化、页签钉住、
// 新消息到达后不会被自动弹回底部（用户反馈的「滚轮失效」就是这两个行为叠加出来的）。
test('real Edge mouse wheel scrolls the board, keeps tabs pinned and never snaps back', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 40000,
}, async () => {
  let parkedAfterWheel = null;
  const result = await capturePreview({
    html: await browserHtml('normal', 15000, 'session'), viewport: { width: 800, height: 800 },
    page: 'session', tab: 'messages', edgePath: findEdge(),
    probe: async ({ evaluate, waitUntil, wheel }) => {
      assert.equal(await evaluate(`(() => { const element = document.querySelector('.agy-session-scroll'); return element.scrollHeight > element.clientHeight + 1; })()`), true);
      const anchor = await evaluate(`(() => { const box = document.querySelector('.agy-session-scroll').getBoundingClientRect(); return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), start: Math.round(document.querySelector('.agy-session-scroll').scrollTop) }; })()`);
      assert.equal(await evaluate(`Math.round(document.querySelector('.agy-session-toolbar').getBoundingClientRect().top)`), 0);
      assert.ok(anchor.start > 200, `expected the board to start scrolled to the latest post, got ${anchor.start}`);
      for (let step = 0; step < 4; step += 1) await wheel({ x: anchor.x, y: anchor.y, deltaY: -320 });
      await waitUntil(`document.querySelector('.agy-session-scroll').scrollTop < ${anchor.start - 120}`, 5000, 'wheel scroll up');
      assert.equal(await evaluate(`Math.round(document.querySelector('.agy-session-toolbar').getBoundingClientRect().top)`), 0, 'tab strip must stay pinned while the wheel scrolls the board');
      await waitUntil(`Boolean(document.querySelector('.agy-latest-button'))`, 3000, 'latest button after wheel up');
      // 滚轮滚动是带惯性的动画：等 scrollTop 连续几帧不变再记录“用户停在这里”的位置。
      parkedAfterWheel = await evaluate(`new Promise((resolve) => {
        let last = -1; let stable = 0;
        const tick = () => {
          const top = Math.round(document.querySelector('.agy-session-scroll').scrollTop);
          stable = top === last ? stable + 1 : 0; last = top;
          if (stable >= 4) resolve(top); else requestAnimationFrame(tick);
        };
        tick();
      })`, true);
      await evaluate(`window.__previewAppendPost()`);
      await waitUntil(`document.querySelector('.agy-unread-badge')?.textContent === '1'`, 5000, 'unread badge after a new post');
      await evaluate('new Promise((resolve) => setTimeout(resolve, 260))', true);
      const afterWheel = await evaluate(`Math.round(document.querySelector('.agy-session-scroll').scrollTop)`);
      assert.ok(Math.abs(afterWheel - parkedAfterWheel) <= 8, `a new post must not move a wheel-scrolled board (${parkedAfterWheel} -> ${afterWheel})`);
      assert.equal(await evaluate(`Math.round(document.querySelector('.agy-session-toolbar').getBoundingClientRect().top)`), 0);
      for (let step = 0; step < 14; step += 1) await wheel({ x: anchor.x, y: anchor.y, deltaY: 640 });
      await waitUntil(`(() => { const element = document.querySelector('.agy-session-scroll'); return element.scrollHeight - element.clientHeight - element.scrollTop < 24; })()`, 5000, 'wheel scroll back to latest');
      await waitUntil(`!document.querySelector('.agy-latest-button')`, 3000, 'latest button cleared at the bottom');
    },
  });
  assert.equal(result.metrics.session.posts, 15);
  assert.equal(result.metrics.session.scroll.atBottom, true, JSON.stringify(result.metrics.session.scroll));
  assert.equal(result.metrics.session.latestButton, false);
  assert.ok(parkedAfterWheel !== null);
});

// 全屏关系图必须撑满视口：容器、画布与六边形网格都按视口重新计算，退出后恢复卡片尺寸。
test('real Edge fullscreen graph fills the viewport and restores the card', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 40000,
}, async () => {
  let fill = null;
  let overlay = null;
  let card = null;
  const result = await capturePreview({
    html: await browserHtml('normal', 15000, 'session'), viewport: { width: 1200, height: 800 },
    page: 'session', tab: 'graph', edgePath: findEdge(),
    probe: async ({ evaluate, waitUntil, input }) => {
      card = await evaluate(`(() => { const box = document.querySelector('.agy-graph-card').getBoundingClientRect(); return { width: Math.round(box.width), height: Math.round(box.height) }; })()`);
      await evaluate(`document.querySelector('[aria-label="全屏"]').click()`);
      await waitUntil(`document.querySelector('[aria-label="退出全屏"]')?.getClientRects().length > 0`, 5000, 'fullscreen graph');
      await evaluate(`new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 120))))`, true);
      fill = await evaluate(`(() => {
        const box = (element) => { const value = element.getBoundingClientRect(); return { x: Math.round(value.x), y: Math.round(value.y), width: Math.round(value.width), height: Math.round(value.height) }; };
        const card = document.querySelector('.agy-graph-card.is-fullscreen') || document.fullscreenElement;
        const canvas = document.querySelector('.agy-graph-canvas');
        const svg = document.querySelector('.agy-honeycomb');
        const nodes = [...document.querySelectorAll('.agy-hex-shape')].map(box);
        const union = nodes.reduce((total, node) => ({
          left: Math.min(total.left, node.x), top: Math.min(total.top, node.y),
          right: Math.max(total.right, node.x + node.width), bottom: Math.max(total.bottom, node.y + node.height),
        }), { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
        return { card: box(card), canvas: box(canvas), svg: box(svg), union, nodes, viewport: { width: innerWidth, height: innerHeight } };
      })()`);
      await evaluate(`document.querySelector('[aria-label="退出全屏"]').click()`);
      await waitUntil(`!document.querySelector('.agy-graph-card.is-fullscreen') && !document.fullscreenElement && document.querySelector('[aria-label="全屏"]')?.getClientRects().length > 0`, 5000, 'fullscreen exit');
      // 原生全屏被宿主禁用时的 CSS 覆盖层 + Esc 也必须同步按钮状态。
      await evaluate(`document.querySelector('.agy-graph-card').requestFullscreen = undefined`);
      await evaluate(`document.querySelector('[aria-label="全屏"]').click()`);
      await waitUntil(`Boolean(document.querySelector('.agy-graph-card.is-fullscreen')) && document.querySelector('[aria-label="退出全屏"]')?.getClientRects().length > 0`, 5000, 'css fullscreen overlay');
      await evaluate(`new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))`, true);
      overlay = await evaluate(`(() => { const box = document.querySelector('.agy-graph-card.is-fullscreen').getBoundingClientRect(); return { width: Math.round(box.width), height: Math.round(box.height), viewport: { width: innerWidth, height: innerHeight } }; })()`);
      await input('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await input('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await waitUntil(`!document.querySelector('.agy-graph-card.is-fullscreen') && document.querySelector('[aria-label="全屏"]')?.getClientRects().length > 0`, 5000, 'escape closes the css overlay');
    },
  });
  assert.ok(fill, 'fullscreen measurement missing');
  assert.ok(Math.abs(fill.card.width - fill.viewport.width) <= 1, `fullscreen width ${fill.card.width} vs viewport ${fill.viewport.width}`);
  assert.ok(Math.abs(fill.card.height - fill.viewport.height) <= 1, `fullscreen height ${fill.card.height} vs viewport ${fill.viewport.height}`);
  assert.ok(fill.canvas.width >= fill.viewport.width - 2, `canvas ${fill.canvas.width} narrower than the viewport`);
  assert.ok(fill.canvas.height >= fill.viewport.height * 0.55, `canvas ${fill.canvas.height} too short for ${fill.viewport.height}`);
  assert.ok(fill.svg.width >= fill.canvas.width - 2 && fill.svg.height >= fill.canvas.height - 2, `svg ${JSON.stringify(fill.svg)} does not fill ${JSON.stringify(fill.canvas)}`);
  assert.ok((fill.union.right - fill.union.left) / fill.canvas.width >= 0.75, `hexagon grid spans ${fill.union.right - fill.union.left} of ${fill.canvas.width}`);
  for (const node of fill.nodes) {
    assert.ok(node.x >= fill.canvas.x - 1 && node.x + node.width <= fill.canvas.x + fill.canvas.width + 1, `hexagon ${JSON.stringify(node)} clipped horizontally by ${JSON.stringify(fill.canvas)}`);
    assert.ok(node.y >= fill.canvas.y - 1 && node.y + node.height <= fill.canvas.y + fill.canvas.height + 1, `hexagon ${JSON.stringify(node)} clipped vertically by ${JSON.stringify(fill.canvas)}`);
  }
  assert.ok(overlay, 'css overlay measurement missing');
  assert.ok(Math.abs(overlay.width - overlay.viewport.width) <= 1 && Math.abs(overlay.height - overlay.viewport.height) <= 1, `css overlay must cover the viewport: ${JSON.stringify(overlay)}`);
  assert.equal(result.metrics.session.layout.find(region => region.selector === '.agy-session-toolbar').rect.y, 0);
  assert.equal(result.metrics.document.horizontalOverflow, false);
  const restored = result.metrics.session.graphNodeRects.length;
  assert.equal(restored, 6);
});

// 六边形里的头像：圆形、互不遮挡、全部落在六边形内，整体约占短边 62–70%，文字与边线留 6px。
test('real Edge hexagon avatars are circular, non-overlapping and inside the node', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 40000,
}, async () => {
  for (const viewport of [{ width: 800, height: 800 }, { width: 375, height: 800 }]) {
    const result = await capturePreview({
      html: await browserHtml('normal', 15000, 'session'), viewport,
      page: 'session', tab: 'graph', edgePath: findEdge(),
      probe: async ({ evaluate }) => {
        const nodes = await evaluate(`[...document.querySelectorAll('.agy-hex-node')].map((node) => {
          const box = (element) => { const value = element.getBoundingClientRect(); return { left: value.left, top: value.top, right: value.right, bottom: value.bottom, width: value.width, height: value.height }; };
          const hex = box(node.querySelector('.agy-hex-shape'));
          const block = box(node.querySelector('.agy-hex-avatars'));
          const circles = [...node.querySelectorAll('.agy-avatar')].map((element) => {
            const value = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return { cx: value.left + value.width / 2, cy: value.top + value.height / 2, width: value.width, height: value.height, radius: style.borderRadius, overflow: style.overflow };
          });
          const title = node.querySelector('.agy-hex-title');
          return { hex, block, circles, titleTop: title ? title.getBoundingClientRect().top : null };
        })`);
        assert.equal(nodes.length, 6);
        for (const node of nodes) {
          const rx = node.hex.width / 2;
          const ry = node.hex.height / 2;
          const centerX = node.hex.left + rx;
          const centerY = node.hex.top + ry;
          const ratio = node.block.height / node.hex.height;
          assert.ok(ratio >= 0.6 && ratio <= 0.8, `avatar block ratio ${ratio.toFixed(3)} outside 0.6-0.8: ${JSON.stringify(node)}`);
          // 圆形：不能用圆角方块直接压描边。
          for (const circle of node.circles) {
            assert.equal(circle.radius, '50%', `avatar is not circular: ${JSON.stringify(circle)}`);
            assert.ok(Math.abs(circle.width - circle.height) <= 1, `avatar is not square: ${JSON.stringify(circle)}`);
            // 八方向极值都要落在六边形边界 |x| ≤ rx * (1 - |y| / (2 * ry)) 之内。
            const radius = circle.width / 2;
            const diagonal = radius * Math.SQRT1_2;
            const points = [[circle.cx, circle.cy - radius], [circle.cx, circle.cy + radius], [circle.cx - radius, circle.cy], [circle.cx + radius, circle.cy]];
            for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) points.push([circle.cx + sx * diagonal, circle.cy + sy * diagonal]);
            for (const [x, y] of points) {
              const localY = Math.abs(y - centerY);
              const localX = Math.abs(x - centerX);
              assert.ok(localY <= ry + 1, `avatar pokes out of the hexagon vertically: ${JSON.stringify({ circle, hex: node.hex })}`);
              assert.ok(localX <= rx * (1 - localY / (2 * ry)) + 1, `avatar pokes out of the hexagon at the waist: ${JSON.stringify({ point: [Math.round(x), Math.round(y)], circle, hex: node.hex })}`);
            }
          }
          // 同一节点内的头像绝不互相叠压。
          for (let a = 0; a < node.circles.length; a += 1) for (let b = a + 1; b < node.circles.length; b += 1) {
            const first = node.circles[a];
            const second = node.circles[b];
            const distance = Math.hypot(first.cx - second.cx, first.cy - second.cy);
            assert.ok(distance >= first.width / 2 + second.width / 2 - 1, `avatars overlap: ${JSON.stringify({ first, second })}`);
          }
          // 标题与进度文字必须离开六边形边线（约 6px 视觉间距）。
          assert.ok(node.titleTop !== null && node.titleTop >= node.hex.bottom + 4, `title text touches the hexagon edge: ${JSON.stringify({ titleTop: node.titleTop, hex: node.hex })}`);
          assert.ok(node.circles.length >= 1 && node.circles[0].width >= 60, `avatar rendered only ${node.circles[0]?.width}px wide in a ${node.hex.width}px hexagon`);
        }
      },
    });
    assert.equal(result.metrics.session.graphNodes, 6);
    assert.equal(result.metrics.document.horizontalOverflow, false);
  }
});
