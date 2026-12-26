import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { createHash } from 'node:crypto'

/** Keep the alternate shell separate from Playwright's bundled browser.
 * Verify the actual browser version before allowing any measurement. */
export async function launchAlternateShell(chromium, driverVersion) {
  if (driverVersion !== '1.60.0') throw Error('Expected Playwright 1.60.0 for the alternate shell.')
  const executablePath = '/home/derrick/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
  const browserVersion = browser.version()
  if (browserVersion !== '159.0.8154.6') {
    await browser.close()
    throw Error('Expected Chromium 159.0.8154.6 for the alternate shell.')
  }
  const profile = { executablePath, browserVersion, browserChannel: 'chromium-headless-shell-1255', browserDriver: `playwright@${driverVersion}` }
  return { browser, profile }
}

/** Parent directories may be shared. The final campaign directory is claimed
 * atomically so a previous or simultaneous run can never mix receipts. */
export async function makeRunDirectory(path) {
  await mkdir(dirname(path), { recursive: true })
  await mkdir(path)
}

/** The App Router embeds its build ID in the escaped initial Flight payload.
 * Require a unique actual identifier, not a substring anywhere in the HTML. */
export function readServedBuildId(html) {
  const ids = new Set([...html.matchAll(/\\"b\\":\\"([A-Za-z0-9_-]+)\\"/g)].map(match => match[1]))
  if (ids.size !== 1) throw new Error('The served Music HTML did not identify one Next build.')
  return [...ids][0]
}

/** The local build ID must match each measured page. A source revision becomes
 * proven only with the same-build receipt from the clean local build wrapper. */
export function bindBuildProof(servedBuildId, localBuildId, proof) {
  if (!localBuildId || servedBuildId !== localBuildId) throw new Error('Serving Next build differs from the expected local build.')
  if (proof && proof.buildId !== servedBuildId) throw new Error('The local source build proof does not match the served build.')
  const provenSourceRevision = proof?.cleanSource && /^[a-f0-9]{40}$/.test(proof.sourceRevision)
    ? proof.sourceRevision : null
  return { servedBuildId, provenSourceRevision }
}

/** Add source provenance to the ordinary Android build proof only after the
 * actual APK bytes match its existing assembly and lint attestation. */
export function nativeMeasurementBuildProof(ordinaryProofBytes, apkSha256, before, after) {
  const ordinary = JSON.parse(ordinaryProofBytes)
  if (ordinary.assembled !== true || ordinary.lintPassed !== true || !/^[a-f0-9]{64}$/.test(apkSha256) || ordinary.sha256 !== apkSha256) {
    throw new Error('APK build proof mismatch')
  }
  return {
    ...ordinary, schemaVersion: 1, ordinaryProofSha256: createHash('sha256').update(ordinaryProofBytes).digest('hex'),
    sourceRevision: before.revision,
    cleanSource: before.clean && after.clean && before.revision === after.revision,
  }
}

/** The page binding must originate from the actual measured top-level page. */
export function verifyPcmSource(source, page, origin) {
  return source.page === page && source.frame === page.mainFrame() &&
    new URL(source.frame.url()).origin === origin
}

/** A host-owned campaign name plus a numeric context ID cannot escape output. */
export function checkedPcmDestination(output, name, contextId) {
  if (!Number.isSafeInteger(contextId) || contextId < 0) throw Error('Invalid PCM context ID.')
  const path = resolve(output, `${name}-context-${contextId}.f32le`)
  if (dirname(path) !== resolve(output)) throw Error('PCM destination outside campaign directory.')
  return path
}

/** Reject requests outside the authorized probe and bounded frame payload. */
export function validatePcmPayload(payload, token) {
  if (!token || payload?.token !== token) throw Error('Unauthorized PCM probe.')
  const { contextId, fileFrameOffset, frames, pcm } = payload
  if (![contextId, fileFrameOffset, frames].every(Number.isSafeInteger) ||
      contextId < 0 || fileFrameOffset < 0 || frames <= 0 || frames > 1_000_000 ||
      !Number.isSafeInteger(fileFrameOffset + frames)) throw Error('Invalid PCM context or frame metadata.')
  if (typeof pcm !== 'string' || pcm.length !== Math.ceil(frames * 8 / 3) * 4) throw Error('PCM byte length mismatch.')
  const bytes = Buffer.from(pcm, 'base64')
  if (bytes.length !== frames * 8) throw Error('PCM byte length mismatch.')
  return bytes
}

/** Bind an opt-in mixer graph to the authorized measurement and keep its
 * independent PCM stream separate from the aggregate context namespace. */
export function validateStationOutputGraph(payload, stationId) {
  const { graphId, contextId, aggregateContextId, stationId: actualId, route, sampleRate } = payload ?? {}
  if (!stationId || actualId !== stationId || route !== 'mixer-station' ||
    !Number.isSafeInteger(graphId) || graphId <= 0 || contextId !== graphId ||
    !Number.isSafeInteger(aggregateContextId) || aggregateContextId < 0 ||
    !Number.isSafeInteger(sampleRate) || sampleRate <= 0) throw Error('Invalid station-output graph identity.')
  return { graphId, contextId, aggregateContextId, stationId, route, sampleRate }
}

export function assertStationOutputPacket(payload, registered) {
  const actual = validateStationOutputGraph({ ...payload.stationGraph, contextId: payload.contextId, sampleRate: payload.sampleRate }, registered?.stationId)
  if (!registered || Object.keys(registered).some(key => registered[key] !== actual[key])) throw Error('Station-output PCM graph identity mismatch.')
}

/** Bind measurement to one verified main-frame document. CDP reports full
 * document navigation separately from history/hash navigation. Never reuse the
 * original build attribution after a replacement document commits. */
export function createMeasurementDocumentGuard() {
  let navigationCount = 0
  let verified = null
  return {
    get navigationCount() { return navigationCount },
    noteNavigation() { navigationCount += 1 },
    verify(documentId, beforeNavigation) {
      if (verified || typeof documentId !== 'string' || !documentId || navigationCount !== beforeNavigation + 1) {
        throw Error('Cannot establish the verified document identity.')
      }
      verified = { documentId, navigationCount }
    },
    assert(documentId) {
      if (!verified || navigationCount !== verified.navigationCount ||
          (arguments.length > 0 && documentId !== verified.documentId)) {
        throw Error('The verified document was replaced or is unavailable.')
      }
    },
  }
}
