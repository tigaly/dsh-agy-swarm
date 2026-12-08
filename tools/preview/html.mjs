import { createHash } from 'node:crypto';

export function instrumentClient(source) {
  const marker = /return module\.exports;\r?\n\}\}\);/;
  if (!marker.test(source)) {
    throw new Error('Cannot instrument lib/client.js: factory return marker not found.');
  }
  const instrumented = source.replace(
    marker,
    'window.__swarmPreview = { createComponents, zh, en };\n    return module.exports;\n}});',
  );
  return {
    source: instrumented,
    sha256: createHash('sha256').update(source).digest('hex'),
  };
}

const themeCss = String.raw`
:root {
  color-scheme: light;
  --dsw-alias-font-family: "Segoe UI", "Microsoft YaHei", sans-serif;
  --dsw-alias-font-size: 14px;
  --dsw-alias-line-height: 22px;
  --dsw-alias-label-primary: #1f2329;
  --dsw-alias-label-secondary: #51565e;
  --dsw-alias-label-tertiary: #7b8088;
  --dsw-alias-label-on-color: #fff;
  --dsw-alias-label-primary-bluish: #1769e0;
  --dsw-alias-border-l1: #d7dbe2;
  --dsw-alias-border-l2: #c3c9d2;
  --dsw-alias-border-l3: #aeb5c0;
  --dsw-alias-bg-base: #f5f7fa;
  --dsw-alias-bg-module-platform: #fff;
  --dsw-alias-state-business-primary: #3478f6;
  --dsw-alias-state-success-primary: #34865f;
  --dsw-alias-state-error-primary: #d93843;
  --dsw-alias-interactive-bg-hover: #edf3fc;
  --dsw-alias-interactive-hover-solid: #e5ebf3;
  --dsw-alias-interactive-bg-hover-solid: #e5ebf3;
  --dsw-radius-md: 8px;
  --dsw-radius-lg: 12px;
  --dsw-alias-border-radius-lg: 12px;
  --dsw-alias-border-radius-md: 8px;
  --dsw-alias-border-radius-sm: 6px;
}
* { box-sizing: border-box; }
html, body { margin: 0; min-width: 0; background: var(--dsw-alias-bg-base); }
body { font-family: var(--dsw-alias-font-family); font-size: var(--dsw-alias-font-size); line-height: var(--dsw-alias-line-height); }
button, input, textarea, select { font: inherit; }
#app { min-height: 100vh; }
`;

const constrainedSessionCss = `
/* 会话 slot 在 DSH 中占固定高度；默认预览同样约束高度，page 布局则验证页面滚动回退。 */
body.preview-session { height: 100vh; overflow: hidden; }
body.preview-session #app { height: 100%; min-height: 0; }
body.preview-session #app > .dsw-plugin-shell { height: 100%; min-height: 0; }
`;

function serialize(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

export function buildPreviewHtml({ clientSource, reactSource, reactDomSource, data, page, locale, mode, timeoutMs, constrainSession = true }) {
  return `<!doctype html>
<html lang="${locale === 'en' ? 'en' : 'zh-CN'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Whale Pod preview: ${page} / ${mode}</title>
<style>${themeCss}${constrainSession ? constrainedSessionCss : ''}</style>
</head>
<body class="${page === 'session' ? 'preview-session' : 'preview-settings'}">
<div id="app"></div>
<script>
window.__previewError = '';
window.__remoteEvents = [];
function recordPreviewError(error) {
  window.__previewError = String(error && (error.stack || error.message) || error);
  document.body.dataset.previewError = 'true';
}
window.addEventListener('error', (event) => recordPreviewError(event.error || event.message));
window.addEventListener('unhandledrejection', (event) => recordPreviewError(event.reason));
window.__ModuleLoader__ = {
  load(definition) {
    if (definition && definition.id === 'dsh-agy-swarm') definition.factory(() => window.React);
    else throw new Error('Unexpected preview module: ' + (definition && definition.id));
  },
};
</script>
<script>${reactSource}</script>
<script>${reactDomSource}</script>
<script>${clientSource}</script>
<script>
(() => {
  'use strict';
  const data = ${serialize(data)};
  const page = ${serialize(page)};
  const locale = ${serialize(locale)};
  const mode = ${serialize(mode)};
  const timeoutMs = ${serialize(timeoutMs)};
  const React = window.React;
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function remoteCall(name, payload) {
    window.__remoteEvents.push({ name, type: 'call', at: Date.now() });
    if (name === 'config' || name === 'options') {
      if (mode === 'unsupported') {
        const error = new Error('404 Method not found: ' + name);
        error.code = 'METHOD_NOT_FOUND';
        window.__remoteEvents.push({ name, type: 'unsupported', at: Date.now() });
        throw error;
      }
      if (mode === 'timeout' && name === 'options') return new Promise(() => {});
      await delay(40);
    }
    let result;
    if (name === 'config') result = { config: copy(data.config) };
    else if (name === 'options') result = copy(data.options);
    else if (name === 'models') result = copy(data.options.providerModels[payload.provider] || { provider: payload.provider, models: [] });
    else if (name === 'modelInfo') result = { efforts: (data.options.reasoningEfforts || []).map((id) => ({ id, name: id, description: id })), defaultEffort: data.options.currentSettings.reasoningEffort };
    else if (name === 'saveConfig') result = { config: copy(payload.config) };
    else if (name === 'getBoard' || name === 'post') result = copy(data.board);
    else if (name === 'comment' || name === 'startBoard' || name === 'assign') result = copy(data.board);
    else throw new Error('Unknown fake remote method: ' + name);
    window.__remoteEvents.push({ name, type: 'resolved', at: Date.now() });
    return result;
  }

  const dictionary = window.__swarmPreview[locale] || window.__swarmPreview.zh;
  const t = (key, params = {}) => String(dictionary[key] || key).replace(/\\{([a-zA-Z]+)\\}/g, (_, name) => String(params[name] ?? ''));
  const components = window.__swarmPreview.createComponents(React, t, remoteCall);
  const slots = { current: { sessionId: 'session-preview' } };
  let updatePreviewBoard = null;
  const useProjection = () => {
    const [board, setBoard] = React.useState(() => copy(data.board));
    updatePreviewBoard = setBoard;
    return board;
  };
  window.__previewAppendPost = (text = '预览新消息：自动跟随最新。') => {
    const last = data.board.posts.at(-1);
    const at = new Date(Date.parse(last.at) + 60000).toISOString();
    data.board = { ...data.board, posts: data.board.posts.concat({ no: last.no + 1, from: 'coordinator', to: ['ui-designer'], kind: 'message', text, at }) };
    window.ReactDOM.flushSync(() => updatePreviewBoard(copy(data.board)));
    return data.board.posts.length;
  };
  const App = page === 'settings' ? components.SettingsPage : components.SessionPage;
  const rootClass = page === 'settings' ? 'dsw-plugin-shell agy-settings-shell' : 'dsw-plugin-shell';
  const props = page === 'settings' ? {} : { sessionId: slots.current.sessionId, useProjection };
  class PreviewBoundary extends React.Component {
    constructor(props) { super(props); this.state = { failed: false }; }
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch(error) { recordPreviewError(error); }
    render() { return this.state.failed ? null : this.props.children; }
  }
  window.__previewDebug = { page, appType: typeof App, appName: App && App.name, reactVersion: React.version };
  const root = window.ReactDOM.createRoot(document.getElementById('app'), {
    onCaughtError: recordPreviewError,
    onUncaughtError: recordPreviewError,
  });
  const renderedAt = Date.now();
  window.ReactDOM.flushSync(() => root.render(React.createElement('div', { className: rootClass }, React.createElement(PreviewBoundary, null, React.createElement(App, props)))));

  function ready() {
    if (page === 'settings') {
      if (mode === 'timeout') {
        const configReady = Boolean(document.querySelector('.agy-settings-stack'));
        const optionsSettledOrLoading = Boolean(document.querySelector('.agy-settings-inline-status, .agy-alert'));
        return configReady && optionsSettledOrLoading && Date.now() - renderedAt >= timeoutMs + 30;
      }
      return Boolean(document.querySelector('.agy-settings-stack, .agy-alert'));
    }
    return Boolean(document.querySelector('.agy-swarm'));
  }

  function pollUntilReady() {
    if (window.__previewError) return;
    if (!ready()) return setTimeout(pollUntilReady, 25);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.body.dataset.previewReady = 'true';
    }));
  }
  pollUntilReady();
})();
</script>
</body>
</html>`;
}

export const metricsExpression = String.raw`(() => {
  const rect = (element) => {
    if (!element) return null;
    const box = element.getBoundingClientRect();
    return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
  };
  const all = [...document.querySelectorAll('*')];
  const visible = (element) => {
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    return style.display !== 'none' && style.visibility !== 'hidden' && box.width > 0 && box.height > 0;
  };
  const active = document.activeElement;
  const activeStyle = active ? getComputedStyle(active) : null;
  const remoteEvents = window.__remoteEvents;
  const remoteNames = [...new Set(remoteEvents.map((event) => event.name))];
  const pendingRemoteCalls = remoteNames.filter((name) => {
    const events = remoteEvents.filter((event) => event.name === name);
    return events.filter((event) => event.type === 'call').length > events.filter((event) => event.type === 'resolved' || event.type === 'unsupported').length;
  });
  const firstRemoteCall = remoteEvents.find((event) => event.type === 'call');
  const graph = document.querySelector('.agy-graph-scroll');
  const sessionScroll = document.querySelector('.agy-session-scroll');
  const pageScroll = document.scrollingElement;
  const postElements = [...document.querySelectorAll('.agy-post')];
  const graphSvg = document.querySelector('.agy-honeycomb');
  const latestButton = document.querySelector('.agy-latest-button');
  const settings = document.querySelector('.agy-settings');
  const form = document.querySelector('.agy-settings-stack');
  const savebar = document.querySelector('.agy-savebar');
  const builder = document.querySelector('.agy-builder');
  const firstRule = document.querySelector('.agy-rule');
  return {
    probe: window.__previewProbe || null,
    viewport: { width: innerWidth, height: innerHeight },
    document: {
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      clientHeight: document.documentElement.clientHeight,
      scrollHeight: document.documentElement.scrollHeight,
      horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    },
    bodyText: document.body.innerText.slice(0, 1600),
    settings: {
      form: rect(form),
      settingsPaddingBottom: settings ? getComputedStyle(settings).paddingBottom : null,
      formPaddingRight: form ? getComputedStyle(form).paddingRight : null,
      formPaddingBottom: form ? getComputedStyle(form).paddingBottom : null,
      savebar: rect(savebar),
      savebarPosition: savebar ? getComputedStyle(savebar).position : null,
      savebarBottom: savebar ? getComputedStyle(savebar).bottom : null,
      builder: rect(builder),
      firstRule: rect(firstRule),
      headerActions: document.querySelectorAll('.agy-settings-head .agy-settings-actions').length,
      savebarActions: document.querySelectorAll('.agy-savebar .agy-settings-actions').length,
      optionsLoading: Boolean(document.querySelector('.agy-settings-inline-status')),
      optionsRetry: [...document.querySelectorAll('.agy-alert button')].some((button) => /重试|Retry/.test(button.textContent)),
      configControls: [...document.querySelectorAll('.agy-general button, .agy-general input, .agy-general select, .agy-general textarea')].map((control) => ({ tag: control.tagName, disabled: Boolean(control.disabled) })),
      saveButtons: [...document.querySelectorAll('.agy-savebar .agy-settings-actions .agy-btn')].map((button) => ({ text: button.textContent, disabled: button.disabled, rect: rect(button) })),
      choices: [...document.querySelectorAll('.agy-choice-card')].map((element) => ({ text: element.textContent.trim(), rect: rect(element) })),
      alerts: [...document.querySelectorAll('.agy-alert')].map((element) => element.textContent.trim()),
    },
    session: {
      tabs: [...document.querySelectorAll('.agy-session-toolbar .agy-tabs [role="tab"]')].map((element) => ({ text: element.textContent, selected: element.getAttribute('aria-selected'), tabIndex: element.tabIndex })),
      memberCards: document.querySelectorAll('.agy-member-card').length,
      posts: document.querySelectorAll('.agy-post').length,
      graphNodes: document.querySelectorAll('.agy-graph-node').length,
      avatars: document.querySelectorAll('.agy-avatar-svg').length,
      latestButton: Boolean(latestButton),
      latestSeen: Boolean(window.__previewLatestSeen),
      unread: latestButton?.querySelector('.agy-unread-badge')?.textContent || '0',
      scroll: sessionScroll ? { top: Math.round(sessionScroll.scrollTop), height: sessionScroll.scrollHeight, clientHeight: sessionScroll.clientHeight, atBottom: sessionScroll.scrollHeight - sessionScroll.clientHeight - sessionScroll.scrollTop < 24 } : null,
      pageScroll: pageScroll ? { top: Math.round(pageScroll.scrollTop), height: pageScroll.scrollHeight, clientHeight: pageScroll.clientHeight, atBottom: pageScroll.scrollHeight - pageScroll.clientHeight - pageScroll.scrollTop < 24 } : null,
      visiblePosts: postElements.filter(element => { const box = element.getBoundingClientRect(); return box.bottom > 0 && box.top < innerHeight; }).map(element => Number(element.id.split('-').at(-1))),
      replayControls: [...document.querySelectorAll('.agy-replay-buttons button')].map(button => ({ label: button.getAttribute('aria-label'), disabled: button.disabled })),
      graphModes: [...document.querySelectorAll('.agy-graph-modes button')].map(button => ({ text: button.textContent, pressed: button.getAttribute('aria-pressed'), disabled: button.disabled })),
      graphEdges: document.querySelectorAll('.agy-graph-edge').length,
      graphTransform: graphSvg?.style.width || null,
      replayStatus: document.querySelector('.agy-replay-status')?.textContent || null,
      graphControls: [...document.querySelectorAll('.agy-graph-tools button')].map(button => ({ label: button.getAttribute('aria-label'), disabled: button.disabled })),
      graphNodeRects: [...document.querySelectorAll('.agy-hex-shape')].map(element => rect(element)),
      graph: graph ? { rect: rect(graph), clientWidth: graph.clientWidth, scrollWidth: graph.scrollWidth, overflowX: getComputedStyle(graph).overflowX } : null,
      layout: ['.agy-session-toolbar', '.agy-session-content', '.agy-member-directory', '.agy-member-searchbar', '.agy-member-card', '.agy-member-head', '.agy-member-identity', '.agy-member-name', '.agy-member-summary', '.agy-member-side'].map(selector => { const element = document.querySelector(selector); return element ? { selector, parent: element.parentElement?.className, rect: rect(element), display: getComputedStyle(element).display, position: getComputedStyle(element).position, margin: getComputedStyle(element).margin, padding: getComputedStyle(element).padding } : { selector }; }),
    },
    focus: active ? {
      tag: active.tagName,
      className: String(active.className),
      text: (active.textContent || '').trim().slice(0, 120),
      focusVisible: active.matches(':focus-visible'),
      outline: activeStyle.outline,
      outlineWidth: activeStyle.outlineWidth,
      outlineStyle: activeStyle.outlineStyle,
      outlineColor: activeStyle.outlineColor,
      rect: rect(active),
    } : null,
    overflowingElements: all.filter((element) => visible(element) && element.scrollWidth > element.clientWidth + 1).slice(0, 20).map((element) => ({
      tag: element.tagName,
      className: String(element.className),
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      overflowX: getComputedStyle(element).overflowX,
      rect: rect(element),
    })),
    remoteEvents,
    observedAt: Date.now(),
    elapsedFromFirstRemoteCallMs: firstRemoteCall ? Date.now() - firstRemoteCall.at : 0,
    pendingRemoteCalls,
    previewError: window.__previewError,
  };
})()`;
