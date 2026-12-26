import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Record only allowlisted diagnostics. A crashed target cannot be queried
 * after the fact, so retain the latest host-validated packet for each context
 * and snapshot the timeline immediately on the first crash notification. */
export async function traceRenderer(page, context, browserCdp, output) {
  const events = []
  const packets = new Map()
  let crashReceipt
  const now = () => new Date().toISOString()
  function record(kind, data = {}) {
    events.push({ at: now(), kind, ...data })
  }
  function save(name) {
    const json = JSON.stringify({ events, packets: [...packets.values()] }, null, 2)
    return writeFile(join(output, name), json, { flag: 'wx' })
  }
  function crash(kind, data) {
    record(kind, data)
    crashReceipt ??= save('renderer-first-crash.json').catch(() => record('crash-receipt-write-failed'))
  }
  function route(url) {
    const path = new URL(url).pathname
    return ['/music', '/clock'].includes(path) ? path : 'other'
  }
  page.on('crash', () => crash('page.crash'))
  page.on('pageerror', error => record('pageerror', {
    type: ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'DOMException'].includes(error.name) ? error.name : 'other',
  }))
  page.on('console', message => {
    const type = message.type()
    if (['warning', 'error', 'assert'].includes(type)) {
      const category = message.text().match(/WebGL|AudioWorklet|AudioContext|GPU|WebAudio|WebAssembly/i)?.[0] ?? 'other'
      record('console', { type, category })
    }
  })
  page.on('framenavigated', frame => {
    if (frame === page.mainFrame()) record('navigation', { route: route(frame.url()) })
  })
  page.on('close', () => record('page.close'))
  const cdp = await context.newCDPSession(page)
  cdp.on('Inspector.targetCrashed', () => crash('Inspector.targetCrashed'))
  cdp.on('Page.lifecycleEvent', ({ name }) => record('lifecycle', { name }))
  await cdp.send('Inspector.enable')
  await cdp.send('Page.enable')
  await cdp.send('Page.setLifecycleEventsEnabled', { enabled: true })
  const { targetInfo } = await cdp.send('Target.getTargetInfo')
  browserCdp.on('Target.targetCrashed', ({ targetId, status, errorCode }) => {
    if (targetId === targetInfo.targetId) crash('Target.targetCrashed', { status, errorCode })
  })
  await browserCdp.send('Target.setDiscoverTargets', { discover: true })
  record('monitoring')
  return {
    cdp,
    phase: phase => record('phase', { phase }),
    failure: error => record('failure', {
      category: error.match(/Target crashed|Timeout|timed out|closed|element\(s\) not found/i)?.[0] ?? 'other',
    }),
    packet(branch, contextId, { ordinal, frameOffset }) {
      const stream = branch ? 'station' : 'aggregate'
      packets.set(`${stream}:${contextId}`, { stream, contextId, at: now(), ordinal, frameOffset })
    },
    async finish() {
      await crashReceipt
      await save('renderer-final.json')
    },
  }
}
