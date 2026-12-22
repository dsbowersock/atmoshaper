// @ts-check

/**
 * @typedef {object} AtmosphereRuntimeStation
 * @property {string} id
 * @property {{ adapterId?: string, defaultOptions?: Record<string, number>, [key: string]: unknown }} [runtime]
 * @typedef {(() => void | Promise<void>) & { dispose?: (seconds?: number) => void | Promise<void>, activate?: () => void, fadeIn?: () => void, waitForSignal?: (signal: AbortSignal) => Promise<void> }} AtmosphereRuntimeCleanup
 * @typedef {(payload: { station: AtmosphereRuntimeStation, isCurrent: () => boolean, signal: AbortSignal }) => Promise<void | AtmosphereRuntimeCleanup> | void | AtmosphereRuntimeCleanup} AtmosphereRuntimeAdapter
 * @typedef {Record<string, AtmosphereRuntimeAdapter>} AtmosphereRuntimeAdapters
 * @typedef {{ station: AtmosphereRuntimeStation, cleanup: null | AtmosphereRuntimeCleanup }} ActiveStation
 * @typedef {{ onTransition?: (phase: "sequential" | "restoring" | undefined) => void }} StartOptions
 */

/** @param {{ adapters: AtmosphereRuntimeAdapters, retainIncumbent?: boolean, shouldOverlap?: (incumbent: AtmosphereRuntimeStation, candidate: AtmosphereRuntimeStation) => boolean }} params */
export function createAtmosphereRuntimeController({ adapters, retainIncumbent = false, shouldOverlap = () => true }) {
  let latestRequestId = 0
  /** @type {AbortController | null} */
  let pendingController = null
  /** @type {AbortController | null} */
  let recoveryController = null
  /** @type {ActiveStation | null} */
  let active = null
  /** @type {Set<Promise<{ status: "active" | "stale", requestId: number }>>} */
  const pendingStarts = new Set()
  /** @type {Map<AtmosphereRuntimeCleanup, Promise<unknown>>} */
  const retiring = new Map()
  let transition = Promise.resolve()

  /** Stop obsolete preparation without invalidating the active graph's lease. */
  function abortPending() {
    pendingController?.abort()
    pendingController = null
  }

  /** @param {AtmosphereRuntimeCleanup} cleanup @param {number} [seconds] */
  function retire(cleanup, seconds) {
    const existing = retiring.get(cleanup)
    if (existing) {
      if (seconds !== undefined) cleanup.dispose?.(seconds)
      return existing
    }
    let completed
    try {
      completed = Promise.resolve(cleanup.dispose ? cleanup.dispose(seconds) : cleanup())
    } catch (error) {
      completed = Promise.reject(error)
    }
    retiring.set(cleanup, completed)
    void completed.then(() => retiring.delete(cleanup), () => retiring.delete(cleanup))
    return completed
  }

  /** @param {boolean} [terminal] */
  function detachActive(terminal = false) {
    const current = active
    active = null
    if (current?.cleanup) {
      if (terminal || retainIncumbent) return retire(current.cleanup, 0.15)
      current.cleanup()
    }
  }

  /** @param {AtmosphereRuntimeStation} station */
  function resolveAdapter(station) {
    const adapterId = station?.runtime?.adapterId
    const adapter = typeof adapterId === "string" ? adapters[adapterId] : undefined
    if (typeof adapter !== "function") throw new Error(`No Atmosphere runtime adapter registered: ${adapterId}`)
    return adapter
  }

  function stop() {
    const requestId = ++latestRequestId
    abortPending()
    recoveryController?.abort()
    for (const cleanup of retiring.keys()) void retire(cleanup, 0.15)
    detachActive()
    return { requestId }
  }

  async function stopAndWait() {
    const requestId = ++latestRequestId
    abortPending()
    recoveryController?.abort()
    const startsToRetire = [...pendingStarts]
    for (const cleanup of retiring.keys()) void retire(cleanup, 0.15)
    const activeDisposal = detachActive(true)
    await Promise.allSettled([activeDisposal, ...startsToRetire, ...retiring.values()])
    return { requestId }
  }

  /**
   * Rebuild an exclusive-path incumbent from its existing adapter and sample
   * caches if its replacement fails after terminal disposal. Recovery belongs
   * to the retained active slot, not to any superseding pending candidate.
   * @param {ActiveStation} incumbent
   */
  async function restoreIncumbent(incumbent) {
    const controller = new AbortController()
    recoveryController = controller
    const isCurrent = () => active === incumbent && !controller.signal.aborted
    /** @type {AtmosphereRuntimeCleanup | null} */
    let handle = null
    try {
      const prepared = await resolveAdapter(incumbent.station)({ station: incumbent.station, isCurrent, signal: controller.signal })
      handle = typeof prepared === "function" ? prepared : null
      if (!isCurrent()) {
        if (handle) await retire(handle, 0)
        return
      }
      if (!handle?.activate) throw new Error("The previous station could not be restored.")
      handle.activate()
      if (!isCurrent()) {
        await retire(handle, 0)
        return
      }
      incumbent.cleanup = handle
      handle.fadeIn?.()
    } catch (error) {
      if (handle) await Promise.allSettled([retire(handle, 0)])
      if (isCurrent()) {
        active = null
        throw new Error("The previous station could not be restored.", { cause: error })
      }
    } finally {
      if (recoveryController === controller) recoveryController = null
    }
  }

  /**
   * Serialize audible activation, allowing a newer preparation to abort the
   * older request without disturbing the active source lease. Limit live
   * schedules to the incumbent and one candidate, including rapid switches.
   * @param {AtmosphereRuntimeStation} station
   * @param {AtmosphereRuntimeCleanup} prepared
   * @param {AbortController} preparation
   * @param {StartOptions} options
   */
  async function activatePrepared(station, prepared, preparation, { onTransition }) {
    const signal = preparation.signal
    const previous = transition
    /** @type {() => void} */
    let release = () => {}
    transition = new Promise((resolve) => { release = resolve })
    await previous
    let incumbent = active
    let exclusive = false
    try {
      await Promise.allSettled([...retiring.values()])
      signal.throwIfAborted()
      incumbent = active
      onTransition?.(undefined)
      if (incumbent?.cleanup && !shouldOverlap(incumbent.station, station)) {
        exclusive = true
        onTransition?.("sequential")
        const cleanup = incumbent.cleanup
        incumbent.cleanup = null
        // Clear callbacks and every live source by terminal graph disposal.
        // The replacement is already prepared and need only schedule afterward.
        await retire(cleanup)
        signal.throwIfAborted()
      }
      prepared.activate?.()
      if (incumbent && !exclusive) await prepared.waitForSignal?.(signal)
      signal.throwIfAborted()
      prepared.fadeIn?.()
      signal.throwIfAborted()
      active = { station, cleanup: prepared }
      if (pendingController === preparation) pendingController = null
      if (incumbent?.cleanup) void retire(incumbent.cleanup)
    } catch (error) {
      await Promise.allSettled([retire(prepared, 0)])
      if (exclusive && incumbent && incumbent === active) {
        onTransition?.("restoring")
        await restoreIncumbent(incumbent)
      }
      throw error
    } finally {
      release()
    }
  }

  /**
   * @param {AtmosphereRuntimeStation} station
   * @param {StartOptions} [options]
   * @returns {Promise<{ status: "active" | "stale", requestId: number }>}
   */
  async function startRequest(station, options = {}) {
    const requestId = ++latestRequestId
    abortPending()
    if (!retainIncumbent) detachActive()
    const isCurrent = () => requestId === latestRequestId
    const preparation = new AbortController()
    pendingController = preparation
    try {
      const prepared = await resolveAdapter(station)({ station, isCurrent, signal: preparation.signal })
      const nextCleanup = typeof prepared === "function" ? prepared : null
      if (!isCurrent()) {
        if (nextCleanup) await retire(nextCleanup, 0)
        return { status: "stale", requestId }
      }
      if (retainIncumbent && nextCleanup?.activate) {
        await activatePrepared(station, nextCleanup, preparation, options)
      } else {
        if (retainIncumbent && active?.cleanup) void retire(active.cleanup)
        active = { station, cleanup: nextCleanup }
      }
    } catch (error) {
      if (preparation.signal.aborted && error === preparation.signal.reason) return { status: "stale", requestId }
      throw error
    } finally {
      if (pendingController === preparation) pendingController = null
    }
    return { status: "active", requestId }
  }

  return {
    /** @param {AtmosphereRuntimeStation} station @param {StartOptions} [options] */
    start(station, options) {
      const starting = startRequest(station, options)
      pendingStarts.add(starting)
      void starting.then(() => pendingStarts.delete(starting), () => pendingStarts.delete(starting))
      return starting
    },
    stop,
    stopAndWait,
    cancelPending() {
      ++latestRequestId
      abortPending()
      return transition
    },
    waitForTransition() {
      return transition
    },
    hasActiveGraph() {
      return active?.cleanup !== null && active?.cleanup !== undefined
    },
    getActiveStationId() {
      return active?.station.id ?? null
    },
  }
}
