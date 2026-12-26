// @ts-check

import { waitForAbortableGenerativeFmPrewarm } from "./generative-fm-provider.js"

const MAX_ACTIVE_PAYLOADS = 2
const MAX_PREWARM_PAYLOAD_BYTES = 2 * 1024 * 1024
const MAX_RECENT_URLS = 64
const CENTER_PAYLOAD_DWELL_MS = 650
const POINTER_PAYLOAD_DWELL_MS = 250
let opportunisticPreparation = new AbortController()

/** A deliberate Play invalidates pending opportunistic metadata and payload waiters. */
export function cancelGenerativeFmPrewarm() {
  opportunisticPreparation.abort()
  opportunisticPreparation = new AbortController()
}

/** @returns {AbortSignal} */
export function currentGenerativeFmPrewarmSignal() {
  return opportunisticPreparation.signal
}

/**
 * Gives two independent interests one cancellation signal without aborting
 * either owner. Dispose the forwarding listeners after the consumer settles.
 * @param {AbortSignal} primary
 * @param {AbortSignal} [secondary]
 */
export function linkGenerativeFmPrewarmSignals(primary, secondary) {
  if (!secondary) return { signal: primary, close() {} }
  const combined = new AbortController()
  const abort = () => combined.abort(secondary.aborted ? secondary.reason : primary.reason)
  if (secondary.aborted || primary.aborted) abort()
  else {
    secondary.addEventListener("abort", abort, { once: true })
    primary.addEventListener("abort", abort, { once: true })
  }
  return {
    signal: combined.signal,
    close() {
      secondary.removeEventListener("abort", abort)
      primary.removeEventListener("abort", abort)
    },
  }
}

/**
 * Includes both the caller's interest and the current opportunity for idle or
 * hover work. Remove the listeners when the caller's own wait is complete.
 * @param {{ signal?: AbortSignal }} [options]
 */
export function openGenerativeFmPrewarm({ signal } = {}) {
  return linkGenerativeFmPrewarmSignals(currentGenerativeFmPrewarmSignal(), signal)
}

/** @typedef {{ effectiveType?: string, downlink?: number, saveData?: boolean }} ConnectionInfo */

function browserConnection() {
  return typeof navigator === "undefined"
    ? undefined
    : /** @type {{ connection?: ConnectionInfo }} */ (navigator).connection
}

/**
 * Keep compressed hover prewarm off connections that report constrained
 * bandwidth or data savings. Missing Network Information API remains eligible.
 * @param {ConnectionInfo} [connection]
 */
export function canWarmGenerativeFmPayloads(connection = browserConnection()) {
  return !connection?.saveData
    && !["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "")
    && !(typeof connection?.downlink === "number" && connection.downlink <= 5)
}

/**
 * A sustained carousel center permits payload warmup only with a reported
 * connection above 5 Mbps. Direct pointer hover retains the shared policy.
 * @param {ConnectionInfo} [connection]
 */
export function canWarmCenteredGenerativeFmPayloads(connection = browserConnection()) {
  return typeof connection?.downlink === "number"
    && Number.isFinite(connection.downlink)
    && connection.downlink > 5
    && canWarmGenerativeFmPayloads(connection)
}

/**
 * Schedule payload work after a likely station remains centered. Moving to a
 * different focus or a deliberate Play retires the timer and its listeners.
 * Returns whether the timer was armed, so a later center notification can
 * retry an ineligible connection without starting work just on bandwidth changes.
 * @param {{
 *   signal: AbortSignal,
 *   prepare: () => void,
 *   canWarm?: () => boolean,
 * }} options
 */
export function scheduleCenteredGenerativeFmPrewarm({
  signal,
  prepare,
  canWarm = canWarmCenteredGenerativeFmPayloads,
}) {
  if (signal.aborted || !canWarm()) return false
  const opportunity = openGenerativeFmPrewarm({ signal })
  const admitted = opportunity.signal
  if (admitted.aborted) {
    opportunity.close()
    return false
  }

  const cleanup = () => {
    clearTimeout(timer)
    admitted.removeEventListener("abort", cleanup)
    opportunity.close()
  }
  const timer = setTimeout(() => {
    cleanup()
    if (!admitted.aborted && canWarm()) prepare()
  }, CENTER_PAYLOAD_DWELL_MS)
  admitted.addEventListener("abort", cleanup, { once: true })
  return true
}

/**
 * Hold optional payload admission briefly after metadata so a pointer merely
 * crossing the Play button cannot dispatch a warmup immediately before Play.
 * @param {AbortSignal} [signal]
 */
export function waitForGenerativeFmPayloadDwell(signal) {
  signal?.throwIfAborted()
  return waitForAbortableGenerativeFmPrewarm(
    new Promise((resolve) => setTimeout(() => resolve(undefined), POINTER_PAYLOAD_DWELL_MS)),
    signal,
  )
}

/** @typedef {{
 * url: string, controller: AbortController, waiters: Set<{signal?: AbortSignal}>,
 * promise: Promise<boolean>, finish: (value: boolean) => void, settled: boolean
 * }} Warmup */

/**
 * Coordinates compressed hover work across stations and consumers. Browser
 * HTTP caching does the encoded reuse; no decoded audio is kept here. A
 * canceled waiter can retire its work without disturbing another live caller.
 * @param {{
 *   fetchImpl?: typeof fetch,
 *   canWarm?: () => boolean,
 * }} [options]
 */
export function createGenerativeFmPayloadPrewarmer({
  fetchImpl = (input, init) => fetch(input, init),
  canWarm = canWarmGenerativeFmPayloads,
} = {}) {
  /** @type {Map<string, Warmup>} */
  const inFlight = new Map()
  /** @type {Map<string, true>} */
  const recent = new Map()
  /** @type {Warmup[]} */
  const queue = []
  let active = 0

  /** @param {Warmup} work */
  function forget(work) {
    if (inFlight.get(work.url) === work) inFlight.delete(work.url)
  }

  /** @param {Warmup} work */
  async function fetchPayload(work) {
    const signal = work.controller.signal
    try {
      if (!canWarm() || signal.aborted) return false
      const response = await fetchImpl(work.url, {
        cache: "force-cache",
        credentials: "omit",
        mode: "cors",
        signal,
      })
      if (!response.ok) return false
      return await consumeWarmupResponse(response) && !signal.aborted
    } catch {
      return false
    }
  }

  /**
   * Opportunistic work has a per-file byte limit even when the CDN omits a
   * content length. Consume and discard streaming chunks rather than holding
   * a second encoded copy in JavaScript memory.
   * @param {Response} response
   */
  async function consumeWarmupResponse(response) {
    if (Number(response.headers?.get("content-length")) > MAX_PREWARM_PAYLOAD_BYTES) {
      await response.body?.cancel()
      return false
    }

    if (!response.body?.getReader) return (await response.arrayBuffer()).byteLength <= MAX_PREWARM_PAYLOAD_BYTES
    const reader = response.body.getReader()
    let bytesRead = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) return true
        bytesRead += value.byteLength
        if (bytesRead > MAX_PREWARM_PAYLOAD_BYTES) {
          await reader.cancel()
          return false
        }
      }
    } finally {
      reader.releaseLock()
    }
  }

  function pump() {
    while (active < MAX_ACTIVE_PAYLOADS && queue.length) {
      const work = queue.shift()
      if (!work) return
      if (work.controller.signal.aborted || ![...work.waiters].some((waiter) => !waiter.signal?.aborted)) {
        forget(work)
        work.settled = true
        work.finish(false)
        continue
      }
      active += 1
      void fetchPayload(work).then((success) => {
        work.settled = true
        if (success && !work.controller.signal.aborted) {
          recent.delete(work.url)
          recent.set(work.url, true)
          if (recent.size > MAX_RECENT_URLS) {
            const oldest = recent.keys().next().value
            if (oldest) recent.delete(oldest)
          }
          work.finish(true)
        } else work.finish(false)
      }).finally(() => {
        forget(work)
        active -= 1
        pump()
      })
    }
  }

  /** @param {string} url @param {AbortSignal} [signal] */
  async function warmUrl(url, signal) {
    signal?.throwIfAborted()
    if (!canWarm()) return false
    if (recent.has(url)) return true
    let work = inFlight.get(url)
    if (!work) {
      /** @type {(value: boolean) => void} */
      let finish = () => {}
      const promise = new Promise((resolve) => { finish = resolve })
      work = { url, promise, finish, waiters: new Set(), settled: false, controller: new AbortController() }
      inFlight.set(url, work)
      queue.push(work)
    }
    const waiter = { signal }
    work.waiters.add(waiter)
    const waiting = waitForAbortableGenerativeFmPrewarm(work.promise, signal)
    pump()
    try {
      return await waiting
    } finally {
      work.waiters.delete(waiter)
      if (!work.waiters.size) {
        forget(work)
        if (!work.settled) {
          work.controller.abort()
          const queuedIndex = queue.indexOf(work)
          if (queuedIndex >= 0) {
            queue.splice(queuedIndex, 1)
            work.settled = true
            work.finish(false)
          }
        }
      }
    }
  }

  return {
    /** @param {string[]} urls @param {AbortSignal} [signal] */
    async warm(urls, signal) {
      const results = await Promise.all(urls.map((url) => warmUrl(url, signal)))
      return { sampleUrlCount: urls.length, failedUrlCount: results.filter((success) => !success).length }
    },
  }
}
