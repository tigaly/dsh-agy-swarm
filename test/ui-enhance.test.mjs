import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { instrumentClient } from '../tools/preview/html.mjs';

const clientUrl = new URL('../lib/client.js', import.meta.url);
const source = readFileSync(clientUrl, 'utf8');
const PACKAGE = '@tigaly/dsh-whale-pod';
const SERVICE = 'dsh-whale-pod';

function extractCss(sourceText) {
  const start = sourceText.indexOf('const CSS = `');
  assert.ok(start >= 0, 'const CSS template literal exists');
  const open = sourceText.indexOf('`', start);
  const close = sourceText.indexOf('`', open + 1);
  assert.ok(close > open, 'const CSS template closes with a backtick');
  return sourceText.slice(open + 1, close);
}

const css = extractCss(source);

// Evaluate the pure-function slice the same way test/client.test.mjs does.
const pureApi = (() => {
  const startMarker = '// __AGY_PURE_START__';
  const endMarker = '// __AGY_PURE_END__';
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker);
  assert.ok(start >= 0 && end > start, 'pure-function extraction markers exist');
  const context = vm.createContext({ PACKAGE, SERVICE, URL, crypto: globalThis.crypto });
  vm.runInContext(`${source.slice(start + startMarker.length, end)}\nglobalThis.pureApi = {
    LIMITS, filterPosts, reviewOf, boardStats, createRule, createWorker,
  }`, context, { filename: 'client-pure-ui-enhance.js' });
  return context.pureApi;
})();

const LIMITS = pureApi.LIMITS;

// In-memory instrumentation only: exposes internal components and runtime dictionaries
// from the factory without touching lib/client.js on disk.
const internals = (() => {
  let factory = null;
  const instrumented = instrumentClient(source).source.replace(
    'return { SettingsPage, SessionPage, LivePanel, RunningSubagentsDock, CommandView, ModeRow, SidebarAction, SidebarMenuAction, TimelineOverview, EvidenceCards, AssistantCard }',
    'return { SettingsPage, SessionPage, LivePanel, RunningSubagentsDock, CommandView, ModeRow, SidebarAction, SidebarMenuAction, TimelineOverview, EvidenceCards, AssistantCard, KindChips, PostCard, MemberCard, Composer, ConfirmBar, GraphView, RuleEditor, RunningSubagentsDock, Button, Badge, Alert, Field }',
  );
  assert.notEqual(instrumented, instrumentClient(source).source, 'extra components injected for in-memory test harness');
  const sandbox = {
    window: { __ModuleLoader__: { load(definition) { factory = definition.factory; } } },
    URL,
    Intl,
    console,
    crypto: globalThis.crypto,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  vm.runInNewContext(instrumented, sandbox, { filename: 'client-bundle-ui-enhance.js' });
  assert.equal(typeof factory, 'function', 'module factory loaded');
  const stubReact = {
    createElement: () => ({}), Fragment: 'fragment',
    useState: initial => [initial, () => {}], useRef: initial => ({ current: initial }),
    useEffect: () => {}, useMemo: fn => fn(), useCallback: fn => fn, useId: () => 'test-id',
  };
  factory(id => {
    if (id === 'react') return stubReact;
    if (id === 'react-dom') return {};
    throw new Error(`Unexpected module: ${id}`);
  });
  const exposed = sandbox.window.__swarmPreview;
  assert.ok(exposed && exposed.zh && exposed.en, '__swarmPreview exposes createComponents, zh and en');
  return exposed;
})();

function makeT(dict) {
  return (key, vars) => {
    let value = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
    if (vars) for (const [name, val] of Object.entries(vars)) value = value.split(`{${name}}`).join(String(val));
    return value;
  };
}

// Build component instances inside a vm realm that optionally supplies `document`,
// reusing the loaded client source with in-memory createComponents instrumentation.
function createUi({ locale = 'zh', document, reactDom } = {}) {
  const dict = internals[locale];
  const t = makeT(dict);
  let hooks = [], cursor = 0, pendingEffects = [], lastFocused = null;
  const fakeNodeCache = new WeakMap();
  const depsChanged = (a, b) => !a || !b || a.length !== b.length || a.some((value, index) => !Object.is(value, b[index]));

  const React = {
    Fragment: 'fragment',
    createElement(type, props, ...children) {
      return { type, props: { ...(props || {}), children: children.flat(Infinity) } };
    },
    cloneElement(element, props, ...children) {
      return { ...element, props: { ...element.props, ...props, children: children.length ? children.flat(Infinity) : element.props.children } };
    },
    useState(initial) {
      const index = cursor++;
      if (!hooks[index]) hooks[index] = { kind: 'state', value: typeof initial === 'function' ? initial() : initial };
      const cell = hooks[index];
      return [cell.value, next => { cell.value = typeof next === 'function' ? next(cell.value) : next; }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!hooks[index]) hooks[index] = { kind: 'ref', value: { current: initial } };
      return hooks[index].value;
    },
    useMemo(create, deps) {
      const index = cursor++, previous = hooks[index];
      if (!previous || !('deps' in previous) || depsChanged(previous.deps, deps)) hooks[index] = { kind: 'memo', deps, value: create() };
      return hooks[index].value;
    },
    useCallback(callback, deps) { return React.useMemo(() => callback, deps); },
    useEffect(create, deps) {
      const index = cursor++;
      const previous = hooks[index];
      const changed = !previous || !('deps' in previous) || depsChanged(previous.deps, deps);
      if (!previous) hooks[index] = { kind: 'effect', deps, cleanup: undefined };
      else if (changed) hooks[index].deps = deps;
      if (changed) pendingEffects.push({ index, create });
    },
    useLayoutEffect(create, deps) { return React.useEffect(create, deps); },
    useId() {
      const index = cursor++;
      if (!hooks[index]) hooks[index] = { kind: 'id', value: `ui-enhance-${index}` };
      return hooks[index].value;
    },
  };

  // createComponents is a closure over module-level helpers and the `document` binding of
  // its realm. When a document stub is requested (Dock Escape tests), evaluate the module
  // in a realm carrying that document so installGlobalStyles and document listeners see it.
  let createComponents = internals.createComponents;
  if (document) {
    let factory = null;
    const instrumented = instrumentClient(source).source;
    const sandbox = {
      window: { __ModuleLoader__: { load(definition) { factory = definition.factory; } } },
      document,
      URL,
      Intl,
      console,
      crypto: globalThis.crypto,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
    };
    vm.runInNewContext(instrumented, sandbox, { filename: 'client-with-doc-ui-enhance.js' });
    factory(id => {
      if (id === 'react') return React;
      if (id === 'react-dom') return reactDom || {};
      throw new Error(`Unexpected module: ${id}`);
    });
    createComponents = sandbox.window.__swarmPreview.createComponents;
  }

  const remoteCall = async () => ({ ok: true });
  const noop = () => {};
  const bundle = createComponents(React, t, remoteCall, noop, noop, noop);
  const pureInlineTypes = new Set([bundle.Button]);

  function expandInline(node) {
    if (node === null || node === undefined || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(expandInline);
    if (typeof node.type === 'function' && pureInlineTypes.has(node.type)) {
      return expandInline(node.type(node.props));
    }
    if (node.props && Array.isArray(node.props.children)) {
      return { ...node, props: { ...node.props, children: node.props.children.map(expandInline) } };
    }
    return node;
  }

  function makeFakeNode(element) {
    const fake = {
      isConnected: true,
      focusCount: 0,
      tagName: typeof element.type === 'string' ? element.type.toUpperCase() : 'COMPONENT',
      className: element.props?.className || '',
      focus() { fake.focusCount += 1; lastFocused = fake; },
    };
    return fake;
  }

  function attachRefs(node) {
    if (node === null || node === undefined || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const child of node) attachRefs(child); return; }
    const ref = node.props?.ref;
    if (ref && typeof ref === 'object') {
      if (!fakeNodeCache.has(ref)) fakeNodeCache.set(ref, makeFakeNode(node));
      ref.current = fakeNodeCache.get(ref);
    } else if (typeof ref === 'function') {
      // Callback refs only need a stable element-shaped handle for Tabs etc.
      ref({ focus() {} });
    }
    if (node.props?.children) attachRefs(node.props.children);
  }

  function render(Component, props = {}) {
    cursor = 0;
    pendingEffects = [];
    const raw = Component(props);
    const batch = pendingEffects;
    pendingEffects = [];
    for (const { index, create } of batch) {
      const cell = hooks[index];
      if (typeof cell.cleanup === 'function') cell.cleanup();
      const cleanup = create();
      cell.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
    }
    const tree = expandInline(raw);
    attachRefs(tree);
    return tree;
  }

  function unmount() {
    for (const cell of hooks) if (typeof cell?.cleanup === 'function') cell.cleanup();
    hooks = [];
  }

  function findAll(node, predicate, found = []) {
    if (node === null || node === undefined || typeof node !== 'object') return found;
    if (Array.isArray(node)) { for (const child of node) findAll(child, predicate, found); return found; }
    if (predicate(node)) found.push(node);
    findAll(node.props?.children, predicate, found);
    return found;
  }

  return { React, t, dict, bundle, render, unmount, findAll, getLastFocused: () => lastFocused, hooksCount: () => hooks.length };
}

function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'object') return textOf(node.props?.children);
  return '';
}

function byClass(node, className) {
  return uiFindAll(node, element => typeof element.props?.className === 'string' && element.props.className.split(/\s+/).includes(className));
}

function uiFindAll(node, predicate, found = []) {
  if (node === null || node === undefined || typeof node !== 'object') return found;
  if (Array.isArray(node)) { for (const child of node) findAllHelper(child, predicate, found); return found; }
  if (predicate(node)) found.push(node);
  findAllHelper(node.props?.children, predicate, found);
  return found;
}
function findAllHelper(node, predicate, found) { uiFindAll(node, predicate, found); }

function sampleBoard(overrides = {}) {
  const at = '2027-01-01T08:00:00.000Z';
  return {
    id: 'board-ui-enhance',
    sessionId: 'root-session',
    title: 'UI polish',
    objective: 'Polish swarm UI',
    phase: 'active',
    members: [
      { id: 'm-lead', name: 'coordinator', role: 'coordinator', state: 'working', started: true, brief: 'Coordinate team', report: 0, verdict: null },
      { id: 'm-ui', name: 'ui-worker', role: 'worker', state: 'paused', started: true, brief: 'Implement responsive cards', report: 0, verdict: 'pending' },
      { id: 'm-api', name: 'api-worker', role: 'worker', state: 'working', started: false, brief: 'Implement API routes', report: 0, verdict: 'pending' },
      { id: 'm-qa', name: 'qa-verifier', role: 'verifier', state: 'waiting', started: true, brief: 'Verify UI quality', report: 0, verdict: null },
    ],
    posts: [
      { no: 1, at, from: 'user', to: ['coordinator'], kind: 'goal', text: 'Build UI goal' },
      { no: 2, at, from: 'coordinator', to: ['ui-worker'], kind: 'brief', text: 'Implement UI cards' },
      { no: 3, at, from: 'ui-worker', to: ['coordinator'], kind: 'report', text: 'UI layout report complete' },
      // to 不含 ui-worker，但正文是 @ui-worker 验收：验证 reviewOf(post).workerName 成员匹配路径。
      { no: 4, at, from: 'qa-verifier', to: ['coordinator'], kind: 'review', text: '@ui-worker #3 [pass] verified responsive layout' },
      { no: 5, at, from: 'api-worker', to: ['coordinator'], kind: 'post', text: 'Backend UI progress note' },
      { no: 6, at, from: 'api-worker', to: ['coordinator'], kind: 'report', text: 'API report ready' },
      { no: 7, at, from: 'coordinator', to: [], kind: 'notice', text: 'System notice message' },
    ],
    ...overrides,
  };
}

test('const CSS 严禁 hex 与 rgb/hsl 字面量，且 proposal.css 原样位于末尾增强样式之前', () => {
  assert.equal(css.match(/#[0-9a-fA-F]{3,8}\b/g), null, 'CSS must not contain hex color literals');
  assert.equal(css.match(/\b(?:rgba?|hsla?)\s*\(/gi), null, 'CSS must not contain rgb()/rgba()/hsl()/hsla() literals');

  const proposalMarkers = [
    '/* === Whale Pod UI polish proposal (candidate) ===',
    '.agy-swarm .agy-btn.primary {',
    'background: var(--dsw-alias-brand-primary);',
    'color: var(--dsw-alias-label-primary-foreground);',
    '.agy-swarm .agy-badge.warn {',
    '.agy-session.is-side-panel .agy-mentions {',
    '.agy-session.is-side-panel .agy-discussion-panel > .agy-filterbar {',
    '.agy-session.is-side-panel .agy-discussion-panel > .agy-filterbar .agy-search {',
    'box-shadow: 0 16px 0 0 var(--dsw-alias-bg-base);',
  ];
  const proposalStart = css.indexOf(proposalMarkers[0]);
  assert.ok(proposalStart > 0, 'proposal header is embedded in const CSS');
  for (const marker of proposalMarkers) {
    assert.ok(css.indexOf(marker, proposalStart) >= proposalStart, `proposal marker present: ${marker}`);
  }
  const proposalLastRule = '.agy-running-dock .agy-running-dock-mainbtn { color: var(--dsw-alias-label-secondary); opacity: .85; }';
  const proposalLastIndex = css.indexOf(proposalLastRule, proposalStart);
  assert.ok(proposalLastIndex > proposalStart, 'proposal final rule is present');
  const tailMarker = '/* Whale Pod UI enhancements:';
  const tailStart = css.indexOf(tailMarker, proposalLastIndex);
  assert.ok(tailStart > proposalLastIndex, 'enhancement block follows proposal.css');
  assert.equal(css.slice(proposalLastIndex + proposalLastRule.length, tailStart).trim(), '', 'nothing is inserted between proposal.css end and the enhancement block');
  // proposal.css is 18.6 KB of verbatim CSS; confirm the contiguous span from header to last rule is non-truncated.
  assert.ok(proposalLastIndex - proposalStart > 17500, `proposal contiguous span length ${proposalLastIndex - proposalStart}`);

  // Guard-locked legacy rules remain untouched.
  assert.match(css, /\.agy-filterbar\{--agy-control-h:40px;align-items:center\}/);
  assert.match(css, /\.agy-session\.is-side-panel \.agy-session-scroll\{[^}]*padding:10px 12px 16px/);
  assert.match(css, /\.agy-composer-wrap\{[^}]*margin-top:auto[^}]*bottom:0/);
  assert.match(css, /\.agy-kind-chips\{[^}]*position:static[^}]*\}/);
  assert.match(css, /\.agy-kind-chip\[aria-pressed="true"\]/);
});

test('zh 与 en 字典 key 集合、占位符完全一致且非空，新文案与回放本地化文案正确', () => {
  const { zh, en } = internals;
  const zhKeys = Object.keys(zh), enKeys = Object.keys(en);
  assert.deepEqual([...zhKeys].sort(), [...enKeys].sort(), 'zh and en must have the exact same key set');
  assert.ok(zhKeys.length >= 540, `dictionary key count ${zhKeys.length}`);

  const placeholders = value => (String(value).match(/\{[a-zA-Z][a-zA-Z0-9]*\}/g) || []).sort().join(',');
  for (const key of zhKeys) {
    assert.equal(typeof zh[key], 'string', `zh.${key} is string`);
    assert.ok(zh[key].trim().length > 0, `zh.${key} non-empty`);
    assert.equal(typeof en[key], 'string', `en.${key} is string`);
    assert.ok(en[key].trim().length > 0, `en.${key} non-empty`);
    assert.equal(placeholders(zh[key]), placeholders(en[key]), `placeholder parity for ${key}`);
  }

  assert.equal(zh['filter.kindLabel'], '按消息类型筛选');
  assert.equal(en['filter.kindLabel'], 'Filter by post type');
  assert.equal(zh['filter.kindAll'], '全部');
  assert.equal(en['filter.kindAll'], 'All');
  assert.equal(zh['filter.kindReport'], '报告');
  assert.equal(zh['filter.kindPost'], '动态');
  assert.equal(zh['filter.kindReview'], '验收');
  assert.equal(zh['filter.kindNotice'], '通知');

  assert.equal(zh['post.mockBadge'], '模拟验收');
  assert.equal(en['post.mockBadge'], 'Mock preview');
  assert.equal(zh['member.defaultRoute'], '默认线路');
  assert.equal(en['member.defaultRoute'], 'Default route');
  assert.equal(zh['rule.triggerSettings'], '触发与组队规则');
  assert.equal(en['rule.triggerSettings'], 'Triggers & team rules');
  assert.equal(zh['settings.roleRoutes.inherit'], '沿用默认');
  assert.equal(en['settings.roleRoutes.inherit'], 'Inherit');
  assert.equal(zh['composer.counter'], '{value} / {max}');
  assert.equal(en['composer.counter'], '{value} / {max}');
  assert.match(zh['composer.counterHint'], /\{max\}/);

  assert.equal(zh['graph.position'], '{position} / {total}');
  assert.equal(en['graph.position'], '{position} of {total}');
  assert.equal(zh['graph.timing'], '#{no} 于 {time}（+{delta}s）');
  assert.equal(en['graph.timing'], '#{no} at {time} (+{delta}s)');
  assert.equal(zh['graph.position'].replace(/\{[^}]+\}/g, '').includes('of'), false, 'zh graph.position has no English preposition');
  assert.ok(zh['graph.timing'].includes('于') && !/\bat\b/.test(zh['graph.timing']), 'zh graph.timing is Chinese without "at"');
});

test('filterPosts 将 kind 与关键词、成员筛选做 AND 组合且不修改原数组（含 reviewOf 归属）', () => {
  const board = sampleBoard();
  const snapshot = board.posts.map(post => ({ ...post, to: [...post.to] }));
  const nos = posts => posts.map(post => post.no);

  assert.deepEqual(nos(pureApi.filterPosts(board, '', '')), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(nos(pureApi.filterPosts(board, '', '', '')), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(nos(pureApi.filterPosts(board, '', '', 'report')), [3, 6]);
  assert.deepEqual(nos(pureApi.filterPosts(board, '', '', 'post')), [5]);
  assert.deepEqual(nos(pureApi.filterPosts(board, '', '', 'review')), [4]);
  assert.deepEqual(nos(pureApi.filterPosts(board, '', '', 'notice')), [7]);
  assert.deepEqual(nos(pureApi.filterPosts(board, '', '', 'goal')), [1]);
  assert.deepEqual(nos(pureApi.filterPosts(board, 'ui', '', 'report')), [3], 'kind=report + query=ui matches only post #3');
  assert.deepEqual(nos(pureApi.filterPosts(board, '', 'ui-worker', 'report')), [3], 'kind=report + member=ui-worker matches only post #3');
  assert.deepEqual(nos(pureApi.filterPosts(board, '', 'ui-worker', 'review')), [4], 'review workerName membership respected with kind=review');
  assert.deepEqual(nos(pureApi.filterPosts(board, 'layout', 'ui-worker', 'review')), [4], 'three-way AND on review post');
  assert.deepEqual(nos(pureApi.filterPosts(board, 'layout', 'ui-worker', 'report')), [3]);
  assert.deepEqual(nos(pureApi.filterPosts(board, 'backend', 'ui-worker', 'post')), [], 'non-intersecting filters yield empty list');
  assert.deepEqual(nos(pureApi.filterPosts(board, '', '', 'unknown-kind')), [], 'unknown kind yields empty list');
  assert.equal(pureApi.filterPosts(null, '', '', 'report').length, 0);

  assert.deepEqual(board.posts, snapshot, 'filterPosts does not mutate board.posts');
});

test('KindChips 渲染 5 个 aria-pressed 切换按钮，文案走字典且点击回调传出对应 kind', () => {
  const expectedKinds = ['', 'post', 'report', 'review', 'notice'];
  for (const locale of ['zh', 'en']) {
    const ui = createUi({ locale });
    for (const selected of ['', 'report', 'review', 'notice']) {
      const received = [];
      const tree = ui.render(ui.bundle.KindChips, { value: selected, onChange: value => received.push(value) });
      assert.equal(tree.type, 'div');
      assert.equal(tree.props.className, 'agy-kind-chips');
      assert.equal(tree.props.role, 'group');
      assert.equal(tree.props['aria-label'], ui.dict['filter.kindLabel']);
      const buttons = ui.findAll(tree, node => node.type === 'button');
      assert.equal(buttons.length, 5, `${locale}: five kind buttons`);
      const expectedKeys = ['filter.kindAll', 'filter.kindPost', 'filter.kindReport', 'filter.kindReview', 'filter.kindNotice'];
      buttons.forEach((button, index) => {
        assert.equal(button.props['data-kind'], expectedKinds[index]);
        assert.equal(button.props['aria-pressed'], expectedKinds[index] === selected, `aria-pressed boolean for ${expectedKinds[index]}`);
        assert.equal(textOf(button), ui.dict[expectedKeys[index]]);
      });
      buttons[2].props.onClick();
      buttons[0].props.onClick();
      assert.deepEqual(received, ['report', '']);
    }
  }
});

test('KindChips 位于 filterbar 之外的独立兄弟行，未侵入 Filters 第一行搜索契约', () => {
  const filtersStart = source.indexOf('function Filters(');
  assert.ok(filtersStart > 0);
  const filtersEnd = source.indexOf('\n  }\n', filtersStart) + 5;
  const filtersBody = source.slice(filtersStart, filtersEnd);
  assert.doesNotMatch(filtersBody, /KindChips|agy-kind-chips/, 'Filters component does not render KindChips');
  assert.doesNotMatch(filtersBody, /filter\.kind/, 'Filters component keeps its existing filterbar structure');

  assert.match(source, /h\(Filters, \{ board, query, setQuery: updateQuery, member, setMember: updateMember, count: posts\.length \}\),\s*\n\s*h\(KindChips, \{ value: kindFilter, onChange:/);
  assert.match(source, /filterPosts\(board, query, member, kindFilter\)/);
  assert.match(source, /filterPosts\(\{ posts: board\.posts\.slice\(previous\) \}, query, member, kindFilter\)/, 'unread badge also honors kindFilter');
  assert.match(source, /const posts = tab === 'messages' \? filterPosts\(board, query, member, kindFilter\) : \[\]/);
  assert.match(source, /onClick: \(\) => \{ updateQuery\(``\); updateMember\(``\); setKindFilter\(``\) \}/, 'clearFilters resets kindFilter');
  assert.match(source, /changeTab\(`messages`\); setQuery\(``\); setMember\(``\); setKindFilter\(``\)/, 'openPost jump resets kindFilter');
  assert.match(css, /\.agy-kind-chips\{[^}]*position:static/);
});

test('PostCard 仅在 report/review 且 fact.mock===true 时渲染琥珀色「模拟验收」徽章', () => {
  const ui = createUi({ locale: 'zh' });
  const board = sampleBoard();
  const basePost = { no: 30, at: '2027-01-01T09:00:00.000Z', from: 'ui-worker', to: ['coordinator'], text: 'Body text' };

  const cases = [
    { kind: 'report', fact: { mock: true }, expected: true },
    { kind: 'review', fact: { mock: true }, expected: true },
    { kind: 'report', fact: { mock: false }, expected: false },
    { kind: 'review', fact: {}, expected: false },
    { kind: 'report', expected: false },
    { kind: 'post', fact: { mock: true }, expected: false },
    { kind: 'notice', fact: { mock: true }, expected: false },
    { kind: 'review', fact: { mock: 'true' }, expected: false },
  ];
  for (const [index, item] of cases.entries()) {
    const post = { ...basePost, no: 40 + index, kind: item.kind, ...(item.fact ? { fact: item.fact } : {}) };
    const tree = ui.render(ui.bundle.PostCard, { post, board, query: '', highlight: null, names: {} });
    const article = ui.findAll(tree, node => node.props?.className === 'agy-post')[0];
    assert.equal(article.props['data-kind'], item.kind);
    assert.equal(article.props['data-post-no'], post.no);
    const meta = ui.findAll(tree, node => node.props?.className === 'agy-post-meta')[0];
    const mockNodes = byClass(tree, 'agy-post-mock');
    assert.equal(mockNodes.length, item.expected ? 1 : 0, `${item.kind} mock=${JSON.stringify(item.fact?.mock)} badge expectation`);
    if (item.expected) {
      const badgeNode = tree && ui.findAll(tree, node => node.type === ui.bundle.Badge && node.props?.className === 'agy-post-mock')[0];
      assert.ok(badgeNode, 'Badge element rendered for mock badge');
      assert.equal(badgeNode.props.tone, 'warn');
      assert.equal(textOf(badgeNode), '模拟验收');
      // Badge sits inside .agy-post-meta and precedes #post.no
      assert.ok(meta.props.children.some(child => child === badgeNode || (child && child.props?.className === 'agy-post-mock')), 'mock badge is a direct child of .agy-post-meta');
    }
  }

  const uiEn = createUi({ locale: 'en' });
  const enTree = uiEn.render(uiEn.bundle.PostCard, { post: { ...basePost, kind: 'review', fact: { mock: true } }, board, query: '', highlight: null, names: {} });
  const enBadge = uiEn.findAll(enTree, node => node.type === uiEn.bundle.Badge && node.props?.className === 'agy-post-mock')[0];
  assert.equal(textOf(enBadge), 'Mock preview');
});

function workerMember(overrides = {}) {
  return { id: 'm-ui', name: 'ui-worker', role: 'worker', state: 'working', started: true, brief: 'Original assignment brief', report: 0, verdict: 'pending', ...overrides };
}

function memberProps(ui, overrides = {}) {
  const board = overrides.board || sampleBoard({ members: [sampleBoard().members[0], overrides.member || workerMember()] });
  const member = overrides.member || board.members[1];
  return {
    member, board, busyKey: '',
    onRevise: async () => ({ ok: true }),
    onRemove: async () => ({ ok: true }),
    onTell: () => {},
    onOpenPost: () => {},
    ...overrides,
    member, board,
  };
}

test('MemberCard：修改简报成功/失败内联到卡内反馈，成功与 Esc/取消归还焦点且失败保留编辑器', async () => {
  // 1) Failure keeps editor open and renders inline alert inside the card.
  const failUi = createUi({ locale: 'zh' });
  const failMember = workerMember();
  const failBoard = sampleBoard({ members: [sampleBoard().members[0], failMember] });
  const failProps = {
    member: failMember, board: failBoard, busyKey: '',
    onRevise: async () => ({ ok: false, message: '版本冲突：简报已被更新' }),
    onRemove: async () => ({ ok: true }),
  };
  let tree = failUi.render(failUi.bundle.MemberCard, failProps);
  const reviseBtn = failUi.findAll(tree, node => node.type === 'button' && textOf(node) === failUi.t('member.revise'))[0];
  assert.ok(reviseBtn, 'revise button rendered');
  reviseBtn.props.onClick();
  tree = failUi.render(failUi.bundle.MemberCard, failProps);
  const textarea = failUi.findAll(tree, node => node.type === 'textarea')[0];
  assert.ok(textarea, 'editor textarea appears');
  assert.equal(textarea.props.maxLength, LIMITS.brief);
  textarea.props.onChange({ target: { value: 'Updated brief attempt' } });
  tree = failUi.render(failUi.bundle.MemberCard, failProps);
  const saveBtn = failUi.findAll(tree, node => node.type === 'button' && textOf(node) === failUi.t('member.revise.save'))[0];
  await saveBtn.props.onClick();
  tree = failUi.render(failUi.bundle.MemberCard, failProps);
  assert.equal(byClass(tree, 'agy-edit-box').length, 1, 'editor stays open on failed revise');
  const errorBoxes = byClass(tree, 'agy-member-feedback');
  assert.equal(errorBoxes.length, 1);
  assert.match(errorBoxes[0].props.className, /is-error/);
  assert.equal(errorBoxes[0].props.role, 'alert');
  assert.ok(textOf(errorBoxes[0]).includes('版本冲突：简报已被更新'), 'inline error carries server message');
  assert.ok(textOf(tree).includes(failMember.brief) || textarea, 'card still intact');

  // Esc in textarea closes editor and returns focus to the revise trigger button after commit.
  const escTextarea = failUi.findAll(tree, node => node.type === 'textarea')[0];
  const focusBeforeEsc = reviseButtonRefFocusCounter(failUi, tree);
  escTextarea.props.onKeyDown({ key: 'Escape', preventDefault() {} });
  assert.equal(reviseButtonRefFocusCounter(failUi, tree), focusBeforeEsc, 'Esc does not focus the still-disabled revise button synchronously before commit');
  tree = failUi.render(failUi.bundle.MemberCard, failProps);
  assert.equal(byClass(tree, 'agy-edit-box').length, 0, 'Esc closes editor');
  assert.equal(byClass(tree, 'agy-member-feedback').length, 0, 'Esc clears inline feedback');
  assert.equal(reviseButtonRefFocusCounter(failUi, tree), focusBeforeEsc + 1, 'Esc focuses revise trigger button after commit');
  assert.ok(failUi.getLastFocused() !== null && failUi.getLastFocused().className.includes('agy-btn'), 'last focused is the revise button DOM node');

  // Cancel button path after typing dirty text also restores original brief and focus.
  const reopenBtn = failUi.findAll(tree, node => node.type === 'button' && textOf(node) === failUi.t('member.revise'))[0];
  reopenBtn.props.onClick();
  tree = failUi.render(failUi.bundle.MemberCard, failProps);
  failUi.findAll(tree, node => node.type === 'textarea')[0].props.onChange({ target: { value: 'Dirty draft that should be discarded' } });
  tree = failUi.render(failUi.bundle.MemberCard, failProps);
  const cancelBtn = failUi.findAll(tree, node => node.type === 'button' && textOf(node) === failUi.t('action.cancel') && byClass(tree, 'agy-edit-actions').length > 0)[0];
  const focusBeforeCancel = reviseButtonRefFocusCounter(failUi, tree);
  cancelBtn.props.onClick();
  assert.equal(reviseButtonRefFocusCounter(failUi, tree), focusBeforeCancel, 'Cancel does not focus synchronously before commit');
  tree = failUi.render(failUi.bundle.MemberCard, failProps);
  assert.equal(byClass(tree, 'agy-edit-box').length, 0, 'Cancel closes editor');
  assert.equal(reviseButtonRefFocusCounter(failUi, tree), 2, 'Cancel focuses revise trigger button again');

  // 2) Success path closes editor, shows inline status feedback, and focuses trigger.
  const okUi = createUi({ locale: 'en' });
  const okMember = workerMember({ briefNo: 7 });
  const okBoard = sampleBoard({ members: [sampleBoard().members[0], okMember] });
  let receivedArgs = null;
  const okProps = {
    member: okMember, board: okBoard, busyKey: '',
    onRevise: async (name, brief, base) => { receivedArgs = [name, brief, base]; return { ok: true }; },
    onRemove: async () => ({ ok: true }),
  };
  let okTree = okUi.render(okUi.bundle.MemberCard, okProps);
  okUi.findAll(okTree, node => node.type === 'button' && textOf(node) === okUi.t('member.revise'))[0].props.onClick();
  okTree = okUi.render(okUi.bundle.MemberCard, okProps);
  okUi.findAll(okTree, node => node.type === 'textarea')[0].props.onChange({ target: { value: 'Revised task brief' } });
  okTree = okUi.render(okUi.bundle.MemberCard, okProps);
  const focusBeforeSave = reviseButtonRefFocusCounter(okUi, okTree);
  await okUi.findAll(okTree, node => node.type === 'button' && textOf(node) === okUi.t('member.revise.save'))[0].props.onClick();
  assert.equal(reviseButtonRefFocusCounter(okUi, okTree), focusBeforeSave, 'successful save does not focus synchronously before commit');
  okTree = okUi.render(okUi.bundle.MemberCard, okProps);
  assert.deepEqual(receivedArgs, ['ui-worker', 'Revised task brief', 7], 'onRevise called with member name, edited brief and editBase briefVersion');
  assert.equal(byClass(okTree, 'agy-edit-box').length, 0, 'successful save closes editor');
  const successFeedback = byClass(okTree, 'agy-member-feedback');
  assert.equal(successFeedback.length, 1);
  assert.match(successFeedback[0].props.className, /is-success/);
  assert.equal(successFeedback[0].props.role, 'status');
  assert.ok(textOf(successFeedback[0]).includes('Updated task for @ui-worker.'), 'inline success message uses dictionary');
  const article = okUi.findAll(okTree, node => node.props?.className === 'agy-card agy-member-card' || (typeof node.props?.className === 'string' && node.props.className.startsWith('agy-card agy-member-card')))[0];
  assert.ok(article && textOf(article).includes('Updated task for @ui-worker.'), 'feedback is inside the member card root');
  assert.equal(reviseButtonRefFocusCounter(okUi, okTree), 1, 'successful save returns focus to revise trigger');
});

// Helper that locates the rendered revise button's persistent fake DOM ref node.
function reviseButtonRefFocusCounter(ui, tree) {
  const btn = ui.findAll(tree, node => node.type === 'button' && textOf(node) === ui.t('member.revise'))[0];
  return btn && btn.props.ref ? btn.props.ref.current?.focusCount ?? 0 : 0;
}

test('MemberCard：移除确认确认/取消与 ConfirmBar Esc 安全可选调用、卸载归还焦点', async () => {
  const ui = createUi({ locale: 'zh' });
  const member = workerMember();
  const board = sampleBoard({ members: [sampleBoard().members[0], member] });
  const props = {
    member, board, busyKey: '',
    onRevise: async () => ({ ok: true }),
    onRemove: async () => ({ ok: true }),
  };
  let tree = ui.render(ui.bundle.MemberCard, props);
  const removeBtn = ui.findAll(tree, node => node.type === 'button' && textOf(node) === ui.t('member.remove'))[0];
  assert.ok(removeBtn, 'remove button rendered');
  removeBtn.props.onClick();
  tree = ui.render(ui.bundle.MemberCard, props);
  const confirmEls = ui.findAll(tree, node => node.type === ui.bundle.ConfirmBar);
  assert.equal(confirmEls.length, 1, 'ConfirmBar element rendered inside member card');

  const barUi = createUi({ locale: 'zh' });
  const barTree = barUi.render(barUi.bundle.ConfirmBar, confirmEls[0].props);
  assert.equal(byClass(barTree, 'agy-confirm').length, 1);
  let pd = 0, sp = 0;
  barTree.props.onKeyDown({ key: 'Escape', preventDefault() { pd += 1; }, stopPropagation() { sp += 1; } });
  assert.equal(pd, 1);
  assert.equal(sp, 1);
  tree = ui.render(ui.bundle.MemberCard, props);
  assert.equal(ui.findAll(tree, node => node.type === ui.bundle.ConfirmBar).length, 0, 'ConfirmBar Escape cancels confirmation');
  barUi.unmount();
  tree = ui.render(ui.bundle.MemberCard, props);
  assert.ok(removeBtn.props.ref.current && removeBtn.props.ref.current.focusCount >= 1, 'unmounting ConfirmBar restores focus to remove trigger button');

  const bareUi = createUi({ locale: 'zh' });
  let cancelCalls = 0;
  const bareTree = bareUi.render(bareUi.bundle.ConfirmBar, { label: '确认移除？', confirmLabel: '确认', onConfirm: () => {}, onCancel: () => { cancelCalls += 1; } });
  assert.doesNotThrow(() => bareTree.props.onKeyDown({ key: 'Escape' }), 'ConfirmBar must use preventDefault?.() and stopPropagation?.()');
  assert.equal(cancelCalls, 1);
  assert.doesNotThrow(() => bareTree.props.onKeyDown({ key: 'Enter' }));
  assert.equal(cancelCalls, 1, 'non-Escape key does not cancel');
  bareUi.unmount();

  tree = ui.render(ui.bundle.MemberCard, props);
  ui.findAll(tree, node => node.type === 'button' && textOf(node) === ui.t('member.remove'))[0].props.onClick();
  tree = ui.render(ui.bundle.MemberCard, props);
  const confirmEl2 = ui.findAll(tree, node => node.type === ui.bundle.ConfirmBar)[0];
  assert.ok(confirmEl2, 'second ConfirmBar opened');
  const barUi2 = createUi({ locale: 'zh' });
  const barTree2 = barUi2.render(barUi2.bundle.ConfirmBar, confirmEl2.props);
  const confirmYes = barUi2.findAll(barTree2, node => node.type === 'button' && textOf(node) === ui.t('member.remove.yes'))[0];
  assert.ok(confirmYes, 'confirm yes button found');
  await confirmYes.props.onClick();
  tree = ui.render(ui.bundle.MemberCard, props);
  const feedback = byClass(tree, 'agy-member-feedback');
  assert.equal(feedback.length, 1);
  assert.equal(feedback[0].props.role, 'status');
  assert.ok(textOf(feedback[0]).includes('已移除 @ui-worker。'));
  barUi2.unmount();

  const errUi = createUi({ locale: 'en' });
  const errProps = { member, board, busyKey: '', onRevise: async () => ({ ok: true }), onRemove: async () => ({ ok: false, message: 'Member is busy' }) };
  let errTree = errUi.render(errUi.bundle.MemberCard, errProps);
  errUi.findAll(errTree, node => node.type === 'button' && textOf(node) === errUi.t('member.remove'))[0].props.onClick();
  errTree = errUi.render(errUi.bundle.MemberCard, errProps);
  const errConfirmEl = errUi.findAll(errTree, node => node.type === errUi.bundle.ConfirmBar)[0];
  const errBarUi = createUi({ locale: 'en' });
  const errBarTree = errBarUi.render(errBarUi.bundle.ConfirmBar, errConfirmEl.props);
  await errBarUi.findAll(errBarTree, node => node.type === 'button' && textOf(node) === errUi.t('member.remove.yes'))[0].props.onClick();
  errTree = errUi.render(errUi.bundle.MemberCard, errProps);
  const errFeedback = byClass(errTree, 'agy-member-feedback');
  assert.equal(errFeedback.length, 1);
  assert.equal(errFeedback[0].props.role, 'alert');
  assert.ok(textOf(errFeedback[0]).includes('Member is busy'));
  errBarUi.unmount();
});

test('MemberCard：paused 徽章为 warn 琥珀色，空线路回退为默认线路，协调者不重复渲染角色徽章', () => {
  const ui = createUi({ locale: 'zh' });
  const pausedMember = workerMember({ state: 'paused', started: true, route: {} });
  const board = sampleBoard({ members: [sampleBoard().members[0], pausedMember] });
  const tree = ui.render(ui.bundle.MemberCard, { member: pausedMember, board, busyKey: '', onRevise: async () => ({ ok: true }), onRemove: async () => ({ ok: true }) });
  const stateBadges = ui.findAll(tree, node => node.type === ui.bundle.Badge && String(node.props.className || '').includes('agy-member-state'));
  assert.equal(stateBadges.length, 1);
  assert.equal(stateBadges[0].props.tone, 'warn');
  const model = byClass(tree, 'agy-member-model')[0];
  assert.ok(textOf(model).startsWith('默认线路'), `expected 默认线路, got ${textOf(model)}`);
  assert.equal(textOf(model).includes('已启动'), false, 'route label no longer says 已启动');

  const coord = sampleBoard().members[0];
  const coordTree = ui.render(ui.bundle.MemberCard, { member: { ...coord, displayName: '协调者' }, board, busyKey: '' });
  const nameRows = byClass(coordTree, 'agy-member-name-row');
  assert.ok(nameRows.length >= 1);
  const nameBadges = ui.findAll(nameRows[0], node => node.type === ui.bundle.Badge);
  assert.equal(nameBadges.length, 0, 'coordinator name row omits redundant role badge');

});

test('MemberCard 模型行 title 与正文统一使用 member.defaultRoute 兜底且修改简报 >=80% 才显示字数统计', () => {
  const ui = createUi({ locale: 'zh' });
  const notStarted = workerMember({ state: 'waiting', started: false, route: {} });
  const board = sampleBoard({ members: [sampleBoard().members[0], notStarted] });
  let tree = ui.render(ui.bundle.MemberCard, { member: notStarted, board, busyKey: '', onRevise: async () => ({ ok: true }) });
  let model = byClass(tree, 'agy-member-model')[0];
  assert.ok(textOf(model).startsWith('默认线路'), `unstarted empty route also shows 默认线路: ${textOf(model)}`);
  assert.equal(model.props.title, '默认线路', 'tooltip also uses member.defaultRoute rather than member.notStarted');
  assert.equal(textOf(model).includes('未启动'), false, 'model row never duplicates member.notStarted');

  const reviseBtn = ui.findAll(tree, node => node.type === 'button' && textOf(node) === ui.t('member.revise'))[0];
  assert.ok(reviseBtn, 'revise button exists');
  reviseBtn.props.onClick();
  tree = ui.render(ui.bundle.MemberCard, { member: notStarted, board, busyKey: '', onRevise: async () => ({ ok: true }) });
  const max = LIMITS.brief;
  const setBrief = (length) => {
    const textarea = ui.findAll(tree, node => node.type === 'textarea')[0];
    textarea.props.onChange({ target: { value: '简'.repeat(length) } });
    tree = ui.render(ui.bundle.MemberCard, { member: notStarted, board, busyKey: '', onRevise: async () => ({ ok: true }) });
  };
  setBrief(Math.floor(max * 0.8) - 1);
  assert.equal(byClass(tree, 'agy-revise-count').length, 0, 'revise counter hidden below 80% of LIMITS.brief');
  const at = Math.ceil(max * 0.8);
  setBrief(at);
  const counters = byClass(tree, 'agy-revise-count');
  assert.equal(counters.length, 1, 'revise counter appears at 80% of LIMITS.brief');
  assert.equal(textOf(counters[0]), `${at} / ${max}`);
});

test('formatRouteLabel 去掉 provider/model 重复前缀且不改写纯模型名或 CLI 路由', () => {
  const pureStart = source.indexOf('// __AGY_PURE_START__');
  const pureEnd = source.indexOf('// __AGY_PURE_END__');
  const context = vm.createContext({ PACKAGE, SERVICE, URL, crypto: globalThis.crypto });
  vm.runInContext(`${source.slice(pureStart, pureEnd)}\nglobalThis.fn = { formatRouteLabel, formatRoutePrimaryLabel };`, context);
  const { formatRouteLabel, formatRoutePrimaryLabel } = context.fn;
  assert.equal(formatRouteLabel({ provider: 'moma', model: 'moma/kimi-k3', reasoningEffort: 'high' }), 'moma / kimi-k3 · high');
  assert.equal(formatRouteLabel({ provider: 'gateway', model: 'fast', reasoningEffort: 'max' }), 'gateway / fast · max');
  assert.equal(formatRouteLabel({ executor: 'codex' }), 'CLI: codex');
  assert.equal(formatRoutePrimaryLabel({ provider: 'moma', model: 'moma/kimi-k3' }), 'moma/kimi-k3');
  assert.equal(formatRouteLabel({}), '');
});

test('Composer 仅在字数达到 80% 上限后显示 n / max 计数，保留快捷键提示与发送按钮', () => {
  const ui = createUi({ locale: 'zh' });
  const board = sampleBoard();
  function renderComposerWithLength(length) {
    const text = '字'.repeat(length);
    const draftBook = {
      read: () => ({ text, error: '' }),
      subscribe: () => () => {},
      write: () => {},
    };
    return ui.render(ui.bundle.Composer, {
      board, run: async () => ({ ok: true }), busyKey: '', mode: 'public',
      setMode: () => {}, target: '', setTarget: () => {}, focusSignal: 0, draftBook, latestButton: null,
    });
  }

  const max = LIMITS.message;
  const below = renderComposerWithLength(Math.floor(max * 0.8) - 1);
  assert.equal(byClass(below, 'agy-composer-count').length, 0, `below 80% (${Math.floor(max * 0.8) - 1}/${max}) has no count badge`);
  assert.equal(byClass(below, 'agy-composer-foot').length, 1, 'composer foot shortcut bar remains');
  assert.ok(textOf(byClass(below, 'agy-composer-foot')[0]).includes(ui.dict['composer.shortcut']));

  const atThreshold = renderComposerWithLength(Math.ceil(max * 0.8));
  const counters = byClass(atThreshold, 'agy-composer-count');
  assert.equal(counters.length, 1, 'at 80% threshold counter appears');
  assert.equal(textOf(counters[0]), `${Math.ceil(max * 0.8)} / ${max}`);
  assert.ok(counters[0].props.title.includes(String(max)), 'counter tooltip mentions max length');
  const textarea = ui.findAll(atThreshold, node => node.type === 'textarea')[0];
  assert.equal(textarea.props.maxLength, max);
});

test('GraphView 回放状态走 graph.position/graph.timing，节奏与倍速 select 具备可见 label', () => {
  const graphStart = source.indexOf('function GraphView(');
  assert.ok(graphStart > 0);
  const graphEnd = source.indexOf('\n  function ', graphStart + 10);
  const graphBody = source.slice(graphStart, graphEnd);
  assert.match(graphBody, /t\(`graph\.position`, \{ position: status\.position, total: status\.total \}\)/);
  assert.match(graphBody, /t\(`graph\.timing`, status\.current \? \{ no: status\.current\.no, time, delta: status\.deltaSeconds \} : \{ no: 0, time: `—`, delta: 0 \}\)/);
  assert.doesNotMatch(graphBody, /\$\{status\.position\} of \$\{status\.total\}/, 'no hardcoded English "of" in replay status');
  assert.equal((graphBody.match(/className: `agy-replay-option-label`/g) || []).length, 2, 'both cadence and speed labels use visible label class');
  assert.doesNotMatch(graphBody, /agy-sr`, t\(`graph\.(cadence|speed)`\)/, 'cadence/speed labels are no longer screen-reader-only');
  assert.match(css, /\.agy-replay-option-label\{[^}]*font-size:12px[^}]*\}/);
  assert.match(graphBody, /'aria-label': t\(`graph\.position`, \{ position, total: postCount \}\)/, 'replay slider aria-label passes position/total placeholders');
  assert.doesNotMatch(graphBody, /'aria-label': t\(`graph\.position`\)/, 'replay slider aria-label never omits placeholders');
});

test('规则高级设置标题改用 rule.triggerSettings，角色继承文案缩短且成员高级设置保留原名', () => {
  assert.equal((source.match(/t\(`settings\.advanced`\)/g) || []).length, 1, 'only one settings.advanced label remains (worker advanced settings)');
  const ruleStart = source.indexOf('function RuleEditor(');
  assert.ok(ruleStart > 0);
  const ruleEnd = source.indexOf('\n  function ', ruleStart + 10);
  const ruleBody = source.slice(ruleStart, ruleEnd);
  assert.match(ruleBody, /h\(`details`, \{ className: `agy-advanced` \}, h\(`summary`, null, t\(`rule\.triggerSettings`\)\)/);
  assert.doesNotMatch(ruleBody, /t\(`settings\.advanced`\)/, 'RuleEditor no longer reuses generic 高级设置 summary');

  const ui = createUi({ locale: 'zh' });
  assert.equal(ui.t('rule.triggerSettings'), '触发与组队规则');
  assert.equal(ui.t('settings.roleRoutes.inherit'), '沿用默认');
  const uiEn = createUi({ locale: 'en' });
  assert.equal(uiEn.t('rule.triggerSettings'), 'Triggers & team rules');
  assert.equal(uiEn.t('settings.roleRoutes.inherit'), 'Inherit');
});

test('RunningSubagentsDock：文档级 Esc（焦点在 BODY）关闭面板、移除监听并把焦点还给触发按钮', () => {
  const docListeners = new Map();
  const fakeDocument = {
    body: {},
    addEventListener(type, handler, capture) {
      const key = `${type}:${Boolean(capture)}`;
      if (!docListeners.has(key)) docListeners.set(key, new Set());
      docListeners.get(key).add(handler);
    },
    removeEventListener(type, handler, capture) {
      const key = `${type}:${Boolean(capture)}`;
      docListeners.get(key)?.delete(handler);
    },
  };
  const ui = createUi({ locale: 'zh', document: fakeDocument });
  const board = sampleBoard({
    members: [
      { id: 'root', name: 'coordinator', role: 'coordinator', state: 'working', brief: 'Lead' },
      { id: 'c1', name: 'core-engine', role: 'worker', state: 'working', started: true, brief: 'Core work' },
    ],
  });
  const props = { session: { sessionId: 'root-1' }, sessionId: 'root-1', useProjection: () => board };

  let tree = ui.render(ui.bundle.RunningSubagentsDock, props);
  assert.ok(tree, 'dock renders for active child work');
  assert.equal(tree.props['data-expanded'], 'false');
  assert.equal(docListeners.get('keydown:true')?.size || 0, 0, 'document Escape listener only attached while expanded');

  const trigger = byClass(tree, 'agy-running-dock-trigger')[0];
  assert.ok(trigger, 'dock trigger button rendered');
  const triggerFakeNode = trigger.props.ref.current;
  assert.ok(triggerFakeNode, 'trigger ref attached to DOM node handle');
  triggerFakeNode.focusCount = 0;

  trigger.props.onClick();
  tree = ui.render(ui.bundle.RunningSubagentsDock, props);
  assert.equal(tree.props['data-expanded'], 'true');
  assert.equal(docListeners.get('keydown:true')?.size || 0, 1, 'capture-phase document Escape listener attached while expanded');

  // Simulate Escape on document with focus on BODY (outside the dock tree).
  const event = { key: 'Escape', target: fakeDocument.body, preventDefaultCount: 0, stopPropagationCount: 0, preventDefault() { this.preventDefaultCount += 1; }, stopPropagation() { this.stopPropagationCount += 1; } };
  for (const handler of [...(docListeners.get('keydown:true') || [])]) handler(event);
  assert.equal(event.preventDefaultCount, 1);
  assert.equal(event.stopPropagationCount, 1);

  tree = ui.render(ui.bundle.RunningSubagentsDock, props);
  assert.equal(tree.props['data-expanded'], 'false', 'document Escape collapses expanded dock even when focus is on BODY');
  assert.equal(docListeners.get('keydown:true')?.size || 0, 0, 'document Escape listener removed after collapse');
  assert.equal(triggerFakeNode.focusCount, 1, 'trigger DOM node receives focus after document Escape');
  assert.equal(ui.getLastFocused(), triggerFakeNode, 'last focused node is the dock trigger');

  // Root onKeyDown handler still works without throwing on bare event (preventDefault?.()) and focuses trigger.
  trigger.props.onClick();
  tree = ui.render(ui.bundle.RunningSubagentsDock, props);
  assert.equal(tree.props['data-expanded'], 'true');
  triggerFakeNode.focusCount = 0;
  assert.doesNotThrow(() => tree.props.onKeyDown({ key: 'Escape' }));
  tree = ui.render(ui.bundle.RunningSubagentsDock, props);
  assert.equal(tree.props['data-expanded'], 'false', 'root onKeyDown Escape still collapses dock');
  assert.equal(triggerFakeNode.focusCount, 1, 'root Escape handler also returns focus to trigger');
  ui.unmount();
});

test('preview-harness 同步：全屏竞态依次等待全屏元素与退出按钮，回放期望值与 i18n 一致且未减少强断言', () => {
  const harnessSource = readFileSync(new URL('./visual/preview-harness.test.mjs', import.meta.url), 'utf8');
  assert.ok(harnessSource.includes(`await waitUntil(\`document.querySelector('.agy-graph-card.is-fullscreen') || document.fullscreenElement\`);`), 'enter fullscreen waits for fullscreen class or element');
  assert.ok(harnessSource.includes(`await waitUntil(\`Boolean(document.querySelector('[aria-label="退出全屏"]'))\`);`), 'enter fullscreen then waits for exit button');
  assert.ok(harnessSource.includes(`!document.querySelector('.agy-graph-card.is-fullscreen') && !document.fullscreenElement && !document.querySelector('[aria-label="退出全屏"]')`), 'exit fullscreen waits for exit button removal');
  for (const expectation of ['15 \\/ 15', '14 / 15', '14 / 16', '16 / 16']) {
    assert.ok(harnessSource.includes(expectation), `preview-harness contains updated replay expectation ${expectation}`);
  }
  assert.doesNotMatch(harnessSource, /startsWith\('\d+ of \d+'\)/, 'no stale hardcoded replay "of" expectations remain');
  const assertCalls = (harnessSource.match(/\bassert\.(?:equal|deepEqual|match|ok)\s*\(/g) || []).length;
  assert.ok(assertCalls >= 150, `strong assertion count stays healthy (${assertCalls})`);
});
