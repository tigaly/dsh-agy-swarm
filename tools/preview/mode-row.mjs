#!/usr/bin/env node
// 「启用鲸群协作」ModeRow 与 DSH 内置「启用智能体团队协作」行的逐像素对照预览。
//
// 左卡片 = 内置行：CSS 原样粘贴自 web bundle（TeamModeToggle.module.css 的 _64OBAq_*、
// primitives Switch 的 _switch_1ik0f_5/_thumb_1ik0f_33、Button 的 _button_1ulci_2/_sm/_ghost），
// DOM 结构照抄内置 TeamModeToggle 的编译产物。
// 右卡片 = 我们的 ModeRow：由 lib/client.js 真实组件渲染（含它自己注入的 CSS）。
// 主题变量取 ui-theme 的 design-platform.css 浅色值，保证颜色可比。
//
//   node tools/preview/mode-row.mjs
//   node tools/preview/mode-row.mjs --out .artifacts/preview/mode-row-800x200.png --metrics .artifacts/preview/mode-row.json
//
// 浏览器只用本机 Edge headless（tools/preview/edge.mjs），不引入 puppeteer/playwright。

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { capturePreview, findReactUmd } from './edge.mjs'
import { instrumentClient } from './html.mjs'

// ui-theme design-platform.css 的浅色 token 实值（线上主题的唯一来源），此处只是把它们摆进预览页。
const THEME_CSS = String.raw`
:root {
  --dsw-alias-font-family: "Segoe UI", "Microsoft YaHei", sans-serif;
  --dsw-alias-label-primary: rgb(15, 17, 21);
  --dsw-alias-label-secondary: rgb(97, 102, 107);
  --dsw-alias-label-tertiary: rgb(151, 157, 166);
  --dsw-alias-label-caption: rgb(173, 178, 184);
  --dsw-alias-label-primary-foreground: rgb(249, 250, 251);
  --dsw-alias-label-on-color: #fff;
  --dsw-alias-border-l1: rgba(0, 0, 0, 0.06);
  --dsw-alias-border-l2: rgba(0, 0, 0, 0.09);
  --dsw-alias-border-l3: rgba(0, 0, 0, 0.12);
  --dsw-alias-brand-primary: rgb(15, 17, 21);
  --dsw-alias-switch-thumb: rgb(249, 250, 251);
  --dsw-alias-bg-base: rgb(255, 255, 255);
  --dsw-alias-bg-module-platform: rgb(245, 246, 247);
  --dsw-alias-interactive-bg-hover: rgba(38, 49, 72, 0.06);
  --dsw-alias-interactive-bg-active: rgba(38, 49, 72, 0.1);
  --dsw-alias-state-business-primary: rgb(52, 120, 246);
  --dsw-radius-sm: 8px;
  --dsw-radius-md: 12px;
  --dsw-radius-lg: 16px;
  --dsw-focus-ring-width: 2px;
  --dsw-menu-surface-fill: rgba(252, 253, 254, 0.92);
}
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--dsw-alias-bg-module-platform); }
body { font-family: var(--dsw-alias-font-family); color: var(--dsw-alias-label-primary); }
#app { padding: 12px 16px; }
.preview-shell { display: flex; align-items: flex-start; gap: 20px; }
.preview-card { border-radius: var(--dsw-radius-lg); background: var(--dsw-menu-surface-fill); box-shadow: 0 0 0 1px var(--dsw-alias-border-l1), 0 8px 24px rgba(0, 0, 0, .08); padding: 4px; display: flex; flex-direction: column; flex: 0 0 340px; width: 340px; }
.preview-card [data-slot] { display: contents; }
.preview-title { font-size: 11px; line-height: 16px; letter-spacing: .02em; color: var(--dsw-alias-label-tertiary); padding: 4px 8px 2px; }
`

// 内置行：与 app.asar 里 @deepseek-ai/dsh-client-ui-agent-team/lib/client.js 的 css$2 逐字节一致。
const NATIVE_ROW_CSS = String.raw`
._64OBAq_row{border-radius:var(--dsw-radius-md);min-height:34px;color:var(--dsw-alias-label-primary);justify-content:space-between;align-items:center;gap:16px;padding:0 8px;font-size:13px;line-height:20px;display:flex;position:relative}._64OBAq_label{align-items:center;gap:4px;min-width:0;display:inline-flex}._64OBAq_infoButton{z-index:1;width:20px;height:20px;color:var(--dsw-alias-label-caption);flex:none;padding:0;position:relative}._64OBAq_row ._64OBAq_toggle{position:static}._64OBAq_toggle:after{content:"";border-radius:var(--dsw-radius-md);position:absolute;inset:0}._64OBAq_row:has(._64OBAq_toggle:focus-visible){background:var(--dsw-alias-interactive-bg-hover)}@media (hover:hover){._64OBAq_row:has(._64OBAq_toggle:not(:disabled)):hover{background:var(--dsw-alias-interactive-bg-hover)}}`

// primitives Switch 与 Button：与 web bundle index-CSAdOBx6.css 的 _switch_1ik0f_5 / _thumb_1ik0f_33 /
// _button_1ulci_2 / _sm_1ulci_28 / _ghost_1ulci_46 逐字节一致。
const NATIVE_PRIMITIVES_CSS = String.raw`
._switch_1ik0f_5{box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px;padding:2px;border:0;border-radius:999px;corner-shape:round;background:var(--dsw-alias-border-l3);cursor:pointer}._switch_1ik0f_5[aria-checked=true]{background:var(--dsw-alias-brand-primary)}._switch_1ik0f_5:disabled{cursor:default;opacity:.5}._switch_1ik0f_5:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));outline-offset:2px}._thumb_1ik0f_33{display:block;width:16px;height:16px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-label-primary-foreground);transition:transform .12s ease}._switch_1ik0f_5[aria-checked=false] ._thumb_1ik0f_33{background:var(--dsw-alias-switch-thumb)}._switch_1ik0f_5[aria-checked=true] ._thumb_1ik0f_33{transform:translate(16px)}
._button_1ulci_2{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;border:none;border-radius:var(--dsw-radius-md);cursor:pointer;font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary);background:transparent;padding:0 14px}._button_1ulci_2:disabled{cursor:not-allowed;opacity:.4}._sm_1ulci_28{height:28px;font-size:12px;line-height:18px;padding:0 10px;border-radius:var(--dsw-radius-sm)}._ghost_1ulci_46:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}._ghost_1ulci_46:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}`

// primitives IconInfoOutlineRegular：icon symbol "info-outline"（viewBox 0 0 14 14，填充路径）。
// 照抄内置 TeamModeToggle 的编译产物结构（Button ghost/sm + IconInfo size 11、Switch）。
// 函数整体以源码字符串注入页面，因此必须自包含（不能引用模块作用域的值）。
function nativeRowHtml(label, checked) {
  const paths = [
    'M12.5757 7.00012C12.5757 3.92085 10.0794 1.42463 7.00012 1.42456C3.9208 1.42456 1.42456 3.9208 1.42456 7.00012C1.42463 10.0794 3.92085 12.5757 7.00012 12.5757C10.0793 12.5756 12.5756 10.0793 12.5757 7.00012ZM13.8002 7.00012C13.8001 10.7559 10.7559 13.8001 7.00012 13.8002C3.2443 13.8002 0.199291 10.7559 0.199219 7.00012C0.199219 3.24426 3.24426 0.199219 7.00012 0.199219C10.7559 0.199291 13.8002 3.2443 13.8002 7.00012Z',
    'M7.6127 3.18921V4.55986H6.38735V3.18921H7.6127Z',
    'M7.6127 5.68921V10.8109H6.38735V5.68921H7.6127Z',
  ].map(d => `<path d="${d}" fill="currentColor"></path>`).join('')
  const icon = `<svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true" focusable="false">${paths}</svg>`
  return `<div class="_64OBAq_row">`
    + `<span class="_64OBAq_label"><span>${label}</span>`
    + `<button type="button" class="_button_1ulci_2 _ghost_1ulci_46 _sm_1ulci_28 _64OBAq_infoButton" aria-label="关于${label.slice(2)}">${icon}</button></span>`
    + `<button type="button" role="switch" aria-checked="${checked}" aria-label="${label}" class="_switch_1ik0f_5 _64OBAq_toggle"><span class="_thumb_1ik0f_33"></span></button>`
    + '</div>'
}

// 在页面里跑：把两行内置行写成静态 DOM，把两行 ModeRow 交给真实组件渲染。
function boot() {
  const data = window.__previewData
  const record = error => {
    window.__previewError = String((error && (error.stack || error.message)) || error)
    document.body.dataset.previewError = 'true'
  }
  window.addEventListener('error', event => record(event.error || event.message))
  const shell = document.getElementById('app')
  shell.innerHTML = `<div class="preview-shell">${data.cards.map(card => `<div class="preview-card" data-card="${card.id}">`
    + `<div class="preview-title">${card.title}</div>`
    + card.slots.map(slot => slot.kind === 'native'
      ? data.nativeRow(slot.label, slot.checked)
      : `<div data-slot="${slot.id}"></div>`).join('')
    + '</div>').join('')}</div>`

  const dictionary = window.__swarmPreview.zh
  const t = (key, params = {}) => String(dictionary[key] || key).replace(/\{([a-zA-Z]+)\}/g, (_, name) => String(params[name] ?? ''))
  const components = window.__swarmPreview.createComponents(window.React, t, () => { throw new Error('preview: no remote') })
  for (const slot of data.ourSlots) {
    const host = document.querySelector(`[data-slot="${slot.id}"]`)
    const root = window.ReactDOM.createRoot(host, { onCaughtError: record, onUncaughtError: record })
    const enabled = slot.checked
    window.ReactDOM.flushSync(() => root.render(window.React.createElement(components.ModeRow, {
      sessionId: 'session-preview',
      t,
      useProjection: () => ({ enabled }),
      useSession: selector => selector({ subagent: null }),
      useSessions: selector => selector({ byId: {} }),
      locked: false,
      dismiss: () => {},
      reportFailure: () => {},
      setAutoMode: () => {},
    })))
  }

  function ready() {
    return document.querySelectorAll('.agy-mode-row').length === data.ourSlots.length
      && document.querySelectorAll('._64OBAq_row').length === data.nativeSlots
  }
  function poll() {
    if (window.__previewError) return
    if (!ready()) return setTimeout(poll, 25)
    requestAnimationFrame(() => requestAnimationFrame(() => { document.body.dataset.previewReady = 'true' }))
  }
  poll()
}

// 量两边的行高、开关/滑块/信息按钮尺寸、颜色、字号与行间距。
function measure() {
  const box = element => {
    if (!element) return null
    const rect = element.getBoundingClientRect()
    return { width: Math.round(rect.width * 100) / 100, height: Math.round(rect.height * 100) / 100, top: Math.round(rect.top * 100) / 100, bottom: Math.round(rect.bottom * 100) / 100 }
  }
  const style = (element, ...properties) => {
    if (!element) return null
    const computed = getComputedStyle(element)
    const picked = {}
    for (const property of properties) picked[property] = computed.getPropertyValue(property)
    return picked
  }
  const describe = row => {
    const toggle = row.querySelector('[role="switch"]')
    const thumb = toggle && toggle.querySelector('span')
    const info = row.querySelector('button[aria-label^="关于"]')
    const icon = info && info.querySelector('svg')
    const label = row.children[0]
    const text = label && label.children[0]
    return {
      row: box(row),
      rowStyle: style(row, 'min-height', 'padding', 'gap', 'font-size', 'line-height', 'border-radius', 'background-color'),
      switch: box(toggle),
      switchStyle: style(toggle, 'width', 'height', 'padding', 'border-radius', 'background-color', 'opacity'),
      thumb: box(thumb),
      thumbStyle: style(thumb, 'width', 'height', 'border-radius', 'background-color', 'transform'),
      infoButton: box(info),
      infoButtonStyle: style(info, 'width', 'height', 'padding', 'border-radius', 'color', 'background-color'),
      icon: box(icon),
      text: box(text),
      textStyle: style(text, 'font-size', 'line-height', 'font-weight'),
      labelGap: style(label, 'gap'),
    }
  }
  const card = id => document.querySelector(`[data-card="${id}"]`)
  const rowsOf = id => [...card(id).querySelectorAll(id === 'native' ? '._64OBAq_row' : '.agy-mode-row')]
  const collect = id => {
    const rows = rowsOf(id)
    return {
      cardWidth: Math.round(card(id).getBoundingClientRect().width * 100) / 100,
      rows: rows.map(describe),
      rowGapPx: rows.length > 1 ? Math.round((rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().bottom) * 100) / 100 : null,
    }
  }
  return {
    native: collect('native'),
    ours: collect('ours'),
    previewError: window.__previewError || null,
  }
}

function parseArgs(argv) {
  const options = { out: '.artifacts/preview/mode-row-800x200.png', metrics: '.artifacts/preview/mode-row-800x200.json', edge: undefined, deps: undefined }
  for (let index = 0; index < argv.length; index += 1) {
    const [flag, inline] = argv[index].split(/=(.*)/s, 2)
    const value = () => (inline !== undefined ? inline : argv[++index])
    if (flag === '--out') options.out = value()
    else if (flag === '--metrics') options.metrics = value()
    else if (flag === '--edge') options.edge = value()
    else if (flag === '--deps') options.deps = value()
    else throw new Error(`未知参数: ${argv[index]}`)
  }
  return options
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv)
  const client = await readFile(resolve('lib/client.js'), 'utf8')
  const deps = findReactUmd(options.deps)
  const [reactSource, reactDomSource] = await Promise.all([readFile(deps.react, 'utf8'), readFile(deps.reactDom, 'utf8')])
  const instrumented = instrumentClient(client)
  const nativeLabel = '启用智能体团队协作'
  const cards = [
    { id: 'native', title: '内置 TeamModeToggle（原生规格：36×20 开关 + ⓘ）', slots: [
      { kind: 'native', label: nativeLabel, checked: true },
      { kind: 'native', label: nativeLabel, checked: false },
    ] },
    { id: 'ours', title: 'agy-swarm ModeRow（复刻后）', slots: [
      { kind: 'ours', id: 'our-checked', checked: true },
      { kind: 'ours', id: 'our-unchecked', checked: false },
    ] },
  ]
  const previewData = {
    cards,
    ourSlots: [{ id: 'our-checked', checked: true }, { id: 'our-unchecked', checked: false }],
    nativeSlots: 2,
  }
  const html = `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>ModeRow vs built-in</title>
<style>${THEME_CSS}${NATIVE_PRIMITIVES_CSS}${NATIVE_ROW_CSS}</style>
</head>
<body>
<div id="app"></div>
<script>${reactSource}</script>
<script>${reactDomSource}</script>
<script>window.__ModuleLoader__ = {
  load(definition) {
    if (definition && definition.id === '@tigaly/dsh-whale-pod') definition.factory(() => window.React);
    else throw new Error('Unexpected preview module: ' + (definition && definition.id));
  },
};</script>
<script>window.__previewError = ''; window.__remoteEvents = []; window.__previewData = ${JSON.stringify(previewData).replaceAll('<', '\\u003c')};
window.__previewData.nativeRow = (${nativeRowHtml.toString()});</script>
<script>${instrumented.source}</script>
<script>(${boot.toString()})()</script>
</body>
</html>`

  let measurements = null
  const result = await capturePreview({
    html,
    viewport: { width: 800, height: 200 },
    page: 'settings',
    edgePath: options.edge,
    probe: async ({ evaluate }) => {
      measurements = await evaluate(`(${measure.toString()})()`)
      if (measurements?.previewError) throw new Error(`ModeRow 预览渲染失败: ${measurements.previewError}`)
    },
  })
  const out = resolve(options.out)
  await mkdir(dirname(out), { recursive: true })
  await writeFile(out, result.png)
  const metricsPath = resolve(options.metrics)
  await mkdir(dirname(metricsPath), { recursive: true })
  const payload = {
    generatedAt: new Date().toISOString(),
    out,
    metricsPath,
    viewport: { width: 800, height: 200 },
    clientSha256: instrumented.sha256,
    measurements,
  }
  await writeFile(metricsPath, `${JSON.stringify(payload, null, 2)}\n`)
  return payload
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().then(payload => {
    const { native, ours } = payload.measurements
    for (const row of native.rows) console.log(`native ${JSON.stringify(row)}`)
    for (const row of ours.rows) console.log(`ours   ${JSON.stringify(row)}`)
    console.log(`row gap native=${native.rowGapPx}px ours=${ours.rowGapPx}px`)
    console.log(`card width native=${native.cardWidth}px ours=${ours.cardWidth}px`)
    console.log(`out: ${payload.out}`)
  }).catch(error => {
    process.stderr.write(`${error.stack || error.message || error}\n`)
    process.exitCode = 1
  })
}
