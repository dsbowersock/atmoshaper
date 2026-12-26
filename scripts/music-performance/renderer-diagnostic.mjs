import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Keep a fixed category even when the browser includes a locator, URL,
 * filesystem path, or arbitrary page text in its exception. */
export function diagnosticFailure(error) {
  const message = String(error)
  if (message === 'Error: Playback failed before readiness.') return 'playback failed'
  if (/Target crashed/i.test(message)) return 'Target crashed'
  if (/Timeout|timed out/i.test(message)) return 'Timeout'
  if (/closed/i.test(message)) return 'closed'
  if (/element\(s\) not found/i.test(message)) return 'element(s) not found'
  if (/AudioWorklet|AudioContext|WebAudio/i.test(message)) return 'audio'
  if (/PCM|witness|graph identity/i.test(message)) return 'capture'
  return 'other'
}

/** Keep network timing and media attribution without recording an origin
 * or arbitrary URL path from a browser request. */
export function diagnosticPath(url, media) {
  if (media) return 'media'
  if (url.pathname.startsWith('/_next/')) return 'next-asset'
  return ['/music', '/clock'].includes(url.pathname) ? url.pathname : 'other'
}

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
    return diagnosticPath(new URL(url), false)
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
  cdp.on('Page.lifecycleEvent', ({ name }) => record('lifecycle', {
    name: ['init', 'DOMContentLoaded', 'load', 'firstPaint', 'firstContentfulPaint', 'networkIdle', 'networkAlmostIdle'].includes(name) ? name : 'other',
  }))
  await cdp.send('Inspector.enable')
  await cdp.send('Page.enable')
  await cdp.send('Page.setLifecycleEventsEnabled', { enabled: true })
  const { targetInfo } = await cdp.send('Target.getTargetInfo')
  browserCdp.on('Target.targetCrashed', ({ targetId, status, errorCode }) => {
    if (targetId === targetInfo.targetId) crash('Target.targetCrashed', {
      status: ['crashed', 'killed', 'abnormal', 'oom', 'normal', 'launch-failed'].includes(status) ? status : 'other',
      errorCode: Number.isSafeInteger(errorCode) ? errorCode : null,
    })
  })
  await browserCdp.send('Target.setDiscoverTargets', { discover: true })
  record('monitoring')
  return {
    cdp,
    phase: phase => record('phase', { phase }),
    failure: error => record('failure', { category: diagnosticFailure(error) }),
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
