import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { metricsExpression, resolveScrollerSource } from './html.mjs';

export function findReactUmd(explicitRoot) {
  const roots = [
    explicitRoot,
    process.env.SWARM_PREVIEW_DEPS,
    resolve('node_modules'),
    process.env.DSH_HOME && join(process.env.DSH_HOME, 'profiles', 'desktop', 'node_modules'),
    'D:\\DSH_HOME\\profiles\\desktop\\node_modules',
    'N:\\pi-tmp\\swarm-preview-deps',
  ].filter(Boolean);
  for (const root of roots) {
    for (const base of [root, join(root, 'node_modules')]) {
      const react = join(base, 'react', 'umd', 'react.production.min.js');
      const reactDom = join(base, 'react-dom', 'umd', 'react-dom.production.min.js');
      if (existsSync(react) && existsSync(reactDom)) return { root: base, react, reactDom };
    }
  }
  throw new Error([
    'React UMD files were not found.',
    'Install them outside the repository with:',
    'npm install --prefix N:\\pi-tmp\\swarm-preview-deps --save-exact react@18.3.1 react-dom@18.3.1',
    'Or pass --deps <directory containing node_modules>.',
  ].join('\n'));
}

export function findEdge(explicitPath) {
  const candidates = [
    explicitPath,
    process.env.EDGE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  const edge = candidates.find((candidate) => existsSync(candidate));
  if (!edge) throw new Error('Microsoft Edge was not found. Pass --edge <msedge.exe path>.');
  return edge;
}

class CdpConnection {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 0;
    this.pending = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (!message.id || !this.pending.has(message.id)) return;
      const { resolve: resolvePending, reject, timer } = this.pending.get(message.id);
      this.pending.delete(message.id);
      clearTimeout(timer);
      if (message.error) reject(new Error(`${message.error.message} (${message.error.code})`));
      else resolvePending(message.result || {});
    });
    socket.addEventListener('close', () => {
      for (const { reject, timer } of this.pending.values()) {
        clearTimeout(timer);
        reject(new Error('Edge DevTools connection closed.'));
      }
      this.pending.clear();
    });
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolveOpen, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out connecting to Edge DevTools.')), 10000);
      socket.addEventListener('open', () => { clearTimeout(timer); resolveOpen(); }, { once: true });
      socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Could not connect to Edge DevTools.')); }, { once: true });
    });
    return new CdpConnection(socket);
  }

  send(method, params = {}, sessionId) {
    const id = ++this.nextId;
    const message = { id, method, params };
    if (sessionId) message.sessionId = sessionId;
    return new Promise((resolveSend, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`DevTools command timed out: ${method}`));
      }, 30000);
      this.pending.set(id, { resolve: resolveSend, reject, timer });
      this.socket.send(JSON.stringify(message));
    });
  }

  close() {
    this.socket.close();
  }
}

async function waitForDevTools(child, portFile) {
  let childError = '';
  child.once('error', (error) => { childError = error.message; });
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (childError) throw new Error(`Could not start Edge: ${childError}`);
    if (child.exitCode !== null) throw new Error(`Edge exited before DevTools was ready (code ${child.exitCode}).`);
    try {
      const [port, path] = (await readFile(portFile, 'utf8')).trim().split(/\r?\n/);
      if (port && path) return `ws://127.0.0.1:${port}${path}`;
    } catch (error) {
      if (!['ENOENT', 'EBUSY', 'EPERM'].includes(error.code)) throw error;
    }
    await sleep(50);
  }
  throw new Error('Timed out waiting for Edge DevToolsActivePort.');
}

async function evaluate(cdp, sessionId, expression, awaitPromise = false) {
  const response = await cdp.send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise, userGesture: true,
  }, sessionId);
  if (response.exceptionDetails) {
    const detail = response.exceptionDetails.exception?.description || response.exceptionDetails.text;
    throw new Error(`Preview browser evaluation failed: ${detail}`);
  }
  return response.result?.value;
}

async function waitUntil(cdp, sessionId, expression, timeoutMs, description) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await evaluate(cdp, sessionId, `(() => {
      if (window.__previewError) return { fatal: window.__previewError };
      return { ready: Boolean(${expression}) };
    })()`);
    if (state?.fatal) throw new Error(`Preview render failed: ${state.fatal}`);
    if (state?.ready) return;
    await sleep(50);
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

export async function waitForScrollStable(cdp, sessionId, { atBottom = false, timeoutMs = 5000, stableFrames = 4 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let previousTop = null;
  let stable = 0;
  let lastState = null;
  while (Date.now() < deadline) {
    const state = await evaluate(cdp, sessionId, `new Promise((resolve) => requestAnimationFrame(() => {
      const element = ${resolveScrollerSource};
      if (!element) return resolve(null);
      const top = Math.round(element.scrollTop);
      const scrollHeight = Math.round(element.scrollHeight);
      const clientHeight = Math.round(element.clientHeight);
      resolve({
        selector: element === document.scrollingElement ? 'document' : '.' + String(element.className).split(/\\s+/).filter(Boolean)[0],
        top, scrollHeight, clientHeight,
        remaining: Math.max(0, scrollHeight - clientHeight - top),
        atBottom: scrollHeight - clientHeight - top <= 2,
      });
    }))`, true);
    if (!state) throw new Error('Cannot wait for scroll stability: no scrollable Host or document element was found.');
    lastState = state;
    if (state.top === previousTop && (!atBottom || state.atBottom)) stable += 1;
    else stable = 0;
    if (stable >= stableFrames) return state;
    previousTop = state.top;
  }
  throw new Error(`Timed out waiting for ${atBottom ? 'the latest scroll position' : 'scroll stability'} after ${stable} stable frames. Last state: ${JSON.stringify(lastState)}`);
}

async function keyboardFocus(cdp, sessionId, selector) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }, sessionId);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }, sessionId);
  const found = await evaluate(cdp, sessionId, `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element || element.disabled) return false;
    element.focus();
    return document.activeElement === element;
  })()`);
  if (!found) throw new Error(`Could not focus preview element: ${selector}`);
}

// CLI users get one short-lived process. Browser suites can share the process
// while every capture gets its own incognito context, storage and page.
export async function capturePreview(options) {
  const browser = await openPreviewBrowser(options.edgePath);
  try { return await browser.capture(options); }
  finally { await browser.close(); }
}

export async function openPreviewBrowser(edgePath) {
  const started = performance.now();
  const edge = findEdge(edgePath);
  const tempRoot = process.env.SWARM_PREVIEW_TEMP || tmpdir();
  const runDir = await mkdtemp(join(tempRoot, 'swarm-preview-'));
  const profileDir = join(runDir, 'profile');
  let child;
  let cdp;
  let stderr = '';
  let pageId = 0;

  async function close() {
    if (cdp) {
      try { await cdp.send('Browser.close'); } catch { /* process cleanup below */ }
      cdp.close();
    }
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolveExit => child.once('exit', resolveExit));
      await Promise.race([exited, sleep(5000, undefined, { ref: false })]);
      if (child.exitCode === null && child.signalCode === null) {
        child.kill();
        await Promise.race([exited, sleep(5000, undefined, { ref: false })]);
      }
    }
    await rm(runDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }

  try {
    child = spawn(edge, [
      '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profileDir}`,
      '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      '--disable-background-networking', '--disable-component-update', '--disable-sync',
      '--metrics-recording-only', '--mute-audio', `about:blank`,
    ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    child.stderr.on('data', (chunk) => { stderr = (stderr + String(chunk)).slice(-8000); });

    const webSocketUrl = await waitForDevTools(child, join(profileDir, 'DevToolsActivePort'));
    cdp = await CdpConnection.connect(webSocketUrl);
  } catch (error) {
    await close();
    throw error;
  }

  const launchMs = Math.round(performance.now() - started);
  async function capture(options) {
    const htmlPath = join(runDir, 'preview-' + (++pageId) + '.html');
    const { browserContextId } = await cdp.send('Target.createBrowserContext', { disposeOnDetach: true });
    try {
      await writeFile(htmlPath, options.html, 'utf8');
      return await capturePage(cdp, edge, browserContextId, htmlPath, options);
    } catch (error) {
      if (stderr) error.message += `\nEdge stderr (tail):\n${stderr}`;
      throw error;
    } finally {
      try { await cdp.send('Target.disposeBrowserContext', { browserContextId }); }
      finally { await rm(htmlPath, { force: true, maxRetries: 3, retryDelay: 100 }); }
    }
  }
  return { capture, close, launchMs };
}

async function capturePage(cdp, edge, browserContextId, htmlPath, {
  viewport, page, tab = 'overview', focus = 'none', mode = 'normal', timeoutMs = 15000,
  scroll = 'auto', probe = null,
}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Page.bringToFront', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false,
    screenWidth: viewport.width, screenHeight: viewport.height,
  }, sessionId);
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  }, sessionId);
  const navigation = await cdp.send('Page.navigate', { url: pathToFileURL(htmlPath).href }, sessionId);
  if (navigation.errorText) throw new Error(`Could not open preview HTML: ${navigation.errorText}`);

  await waitUntil(cdp, sessionId, `document.body?.dataset.previewReady === 'true' || document.body?.dataset.previewError === 'true'`, Math.max(20000, timeoutMs + 10000), 'rendered content').catch(async (error) => {
    const debug = await evaluate(cdp, sessionId, `JSON.stringify({ previewError: window.__previewError, ready: document.body?.dataset.previewReady, app: document.querySelector('#app')?.innerHTML?.slice(0, 1200), moduleLoaded: Boolean(window.__swarmPreview), react: Boolean(window.React), reactDom: Boolean(window.ReactDOM), detail: window.__previewDebug })`).catch(() => 'debug unavailable');
    throw new Error(`${error.message}\nPreview debug: ${debug}`);
  });

  if (page === 'session' && tab !== 'overview') {
    const tabIndexes = { messages: 1, members: 2, graph: 3 };
    const tabIndex = tabIndexes[tab];
    if (tabIndex === undefined) throw new Error(`Unsupported session tab: ${tab}`);
    await evaluate(cdp, sessionId, `document.querySelectorAll('.agy-session-toolbar .agy-tabs [role="tab"]')[${tabIndex}].click()`);
    const selectors = { messages: '.agy-post', members: '.agy-member-card', graph: '.agy-graph-node' };
    await waitUntil(cdp, sessionId, `document.querySelector(${JSON.stringify(selectors[tab])})`, 5000, `${tab} tab`);
    if (tab === 'messages' && scroll === 'auto') {
      await waitUntil(cdp, sessionId, `(() => { const posts = document.querySelectorAll('.agy-post'); const last = posts[posts.length - 1]; if (!last) return false; const box = last.getBoundingClientRect(); return box.bottom > 0 && box.top < innerHeight; })()`, 5000, 'automatic latest scroll');
      await waitForScrollStable(cdp, sessionId, { atBottom: true });
    }
  }

  if (focus === 'task') {
    if (page !== 'settings' || mode !== 'normal') throw new Error('--focus task requires normal settings page.');
    await keyboardFocus(cdp, sessionId, '.agy-choice-card');
  } else if (focus === 'save') {
    if (page !== 'settings' || mode !== 'normal') throw new Error('--focus save requires normal settings page.');
    await evaluate(cdp, sessionId, `document.querySelector('.agy-switch').click()`);
    await waitUntil(cdp, sessionId, `!document.querySelector('.agy-savebar .agy-btn.primary').disabled`, 3000, 'enabled save button');
    await keyboardFocus(cdp, sessionId, '.agy-savebar .agy-btn.primary');
  } else if (focus !== 'none') {
    throw new Error(`Unsupported focus target: ${focus}`);
  }

  if (scroll === 'latest') {
    await evaluate(cdp, sessionId, `(() => { const scroller = ${resolveScrollerSource}; if (!scroller) return false; if (scroller === document.scrollingElement) window.scrollTo({ top: 0, behavior: 'instant' }); else scroller.scrollTo({ top: 0, behavior: 'instant' }); return true; })()`);
    await waitUntil(cdp, sessionId, `document.querySelector('.agy-latest-button')`, 3000, 'latest button after scrolling up');
    await evaluate(cdp, sessionId, `window.__previewLatestSeen = true; document.querySelector('.agy-latest-button')?.click()`);
    await waitUntil(cdp, sessionId, `!document.querySelector('.agy-latest-button')`, 3000, 'latest button dismissed');
    await waitForScrollStable(cdp, sessionId, { atBottom: true });
  } else if (scroll === 'bottom' || (scroll === 'top' && page === 'session')) {
    const expression = page === 'session'
      ? `(() => { const scroller = ${resolveScrollerSource}; if (!scroller) return false; const top = ${scroll === 'bottom' ? 'scroller.scrollHeight' : '0'}; if (scroller === document.scrollingElement) window.scrollTo({ top, behavior: 'instant' }); else scroller.scrollTo({ top, behavior: 'instant' }); return true; })()`
      : `(() => { window.scrollTo(0, ${scroll === 'bottom' ? 'document.documentElement.scrollHeight' : '0'}); return true; })()`;
    await evaluate(cdp, sessionId, expression);
    await evaluate(cdp, sessionId, 'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))', true);
  }

  if (probe) {
    await probe({
      evaluate: (expression, awaitPromise = false) => evaluate(cdp, sessionId, expression, awaitPromise),
      waitUntil: (expression, timeout = 5000, description = 'preview probe') => waitUntil(cdp, sessionId, expression, timeout, description),
      waitForScroll: (options = {}) => waitForScrollStable(cdp, sessionId, options),
      input: (method, params = {}) => cdp.send(method, params, sessionId),
      wheel: async ({ x, y, deltaY = 0, deltaX = 0 }) => {
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseWheel', x, y, deltaX, deltaY, modifiers: 0, pointerType: 'mouse', button: 'none', clickCount: 0,
        }, sessionId);
      },
    });
  }

  await evaluate(cdp, sessionId, 'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))', true);
  const metrics = await evaluate(cdp, sessionId, metricsExpression);
  if (metrics?.previewError) throw new Error(`Preview render failed: ${metrics.previewError}`);
  const screenshot = await cdp.send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: false,
  }, sessionId);
  return { png: Buffer.from(screenshot.data, 'base64'), metrics, edge };
}
