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
  assert.throws(() => parseArgs(['--scroll', 'middle', '--out', 'x.png']), /--scroll/);
  assert.throws(() => parseArgs(['--page', 'settings']), /--out/);
  assert.throws(() => parseArgs(['--viewport', '12x20', '--out', 'x.png']), /viewport/i);
  assert.throws(() => parseArgs(['--page', 'session', '--mode', 'timeout', '--out', 'x.png']), /only applicable/);
  assert.equal(parseArgs(['--help']).help, true);
});

async function browserHtml(mode = 'normal', timeoutMs = 15000) {
  const client = await readFile(new URL('../../lib/client.js', import.meta.url), 'utf8');
  const deps = findReactUmd();
  const [reactSource, reactDomSource] = await Promise.all([
    readFile(deps.react, 'utf8'), readFile(deps.reactDom, 'utf8'),
  ]);
  return buildPreviewHtml({
    clientSource: instrumentClient(client).source, reactSource, reactDomSource,
    data: createPreviewData(), page: 'settings', locale: 'zh', mode, timeoutMs,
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
