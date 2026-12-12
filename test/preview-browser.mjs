import { after, before } from 'node:test'
import { openPreviewBrowser } from '../tools/preview/edge.mjs'

// Node isolates test files. Share just the process within a file. Each render
// uses a fresh browser context, so tabs, cookies and local storage cannot leak.
let browser
const timing = process.env.SWARM_PREVIEW_TIMING === '1'

before(async () => {
  if (process.env.SWARM_PREVIEW_BROWSER_TEST !== '1') return
  browser = await openPreviewBrowser()
  if (timing) console.log('Edge process ready in ' + browser.launchMs + ' ms')
})

after(async () => { await browser?.close() })

export async function capturePreview(options) {
  const started = performance.now()
  const result = await browser.capture(options)
  if (timing) {
    const elapsed = Math.round(performance.now() - started)
    console.log('Preview ' + options.page + '/' + (options.mode ?? 'normal') + ' ' + elapsed +
      ' ms, after first Remote call ' + result.metrics.elapsedFromFirstRemoteCallMs + ' ms')
  }
  return result
}
