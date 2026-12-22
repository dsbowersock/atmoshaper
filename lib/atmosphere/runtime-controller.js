// @ts-check

/**
 * @typedef {object} AtmosphereRuntimeStation
 * @property {string} id
 * @property {{ adapterId?: string, defaultOptions?: Record<string, number>, [key: string]: unknown }} [runtime]
 * @typedef {(() => void | Promise<void>) & { dispose?: (seconds?: number) => void | Promise<void>, activate?: () => void, fadeIn?: () => void, suspend?: () => Promise<void>, resume?: () => void, waitForSignal?: (signal: AbortSignal) => Promise<void> }} AtmosphereRuntimeCleanup
 * @typedef {(payload: { station: AtmosphereRuntimeStation, isCurrent: () => boolean, signal: AbortSignal }) => Promise<void | AtmosphereRuntimeCleanup> | void | AtmosphereRuntimeCleanup} AtmosphereRuntimeAdapter
 * @typedef {Record<string, AtmosphereRuntimeAdapter>} AtmosphereRuntimeAdapters
 */

/** @param {{ adapters: AtmosphereRuntimeAdapters, retainIncumbent?: boolean, shouldOverlap?: (incumbent: AtmosphereRuntimeStation, candidate: AtmosphereRuntimeStation) => boolean }} params */
export function createAtmosphereRuntimeController({ adapters, retainIncumbent = false, shouldOverlap = () => true }) {
  let latestRequestId = 0
  /** @type {AbortController | null} */
  let pendingController = null
  /** @type {null | { station: AtmosphereRuntimeStation, cleanup: null | AtmosphereRuntimeCleanup }} */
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
    for (const cleanup of retiring.keys()) void retire(cleanup, 0.15)
    detachActive()
    return { requestId }
  }

  async function stopAndWait() {
    const requestId = ++latestRequestId
    abortPending()
    const startsToRetire = [...pendingStarts]
    for (const cleanup of retiring.keys()) void retire(cleanup, 0.15)
    const activeDisposal = detachActive(true)
    await Promise.allSettled([activeDisposal, ...startsToRetire, ...retiring.values()])
    return { requestId }
  }

  /**
   * Serializes only audible activation, allowing a newer preparation to abort
   * the older request without disturbing the active source lease. Limit live
   * schedules to the incumbent and one candidate, including rapid switches.
   * @param {AtmosphereRuntimeStation} station
   * @param {AtmosphereRuntimeCleanup} prepared
   * @param {AbortController} preparation
   */
  async function activatePrepared(station, prepared, preparation) {
    const signal = preparation.signal
    const previous = transition
    /** @type {() => void} */
    let release = () => {}
    transition = new Promise((resolve) => { release = resolve })
    await previous
    let incumbent = active
    let suspended = false
    try {
      await Promise.allSettled([...retiring.values()])
      signal.throwIfAborted()
      incumbent = active
      if (incumbent?.cleanup && !shouldOverlap(incumbent.station, station)) {
        if (!incumbent.cleanup.suspend || !incumbent.cleanup.resume) throw new Error("Station cannot perform a sequential handoff.")
        suspended = true
        await incumbent.cleanup.suspend()
        signal.throwIfAborted()
      }
      prepared.activate?.()
      if (incumbent) await prepared.waitForSignal?.(signal)
      signal.throwIfAborted()
      prepared.fadeIn?.()
      active = { station, cleanup: prepared }
      if (pendingController === preparation) pendingController = null
      if (incumbent?.cleanup) void retire(incumbent.cleanup, suspended ? 0 : undefined)
    } catch (error) {
      await Promise.allSettled([retire(prepared, 0)])
      // Stop removes active synchronously, so a superseded exclusive attempt
      // restores only an incumbent that still owns playback.
      if (suspended && incumbent === active) incumbent?.cleanup?.resume?.()
      throw error
    } finally {
      release()
    }
  }

  /**
   * @param {AtmosphereRuntimeStation} station
   * @returns {Promise<{ status: "active" | "stale", requestId: number }>}
   */
  async function startRequest(station) {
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
        await activatePrepared(station, nextCleanup, preparation)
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
    /** @param {AtmosphereRuntimeStation} station */
    start(station) {
      const starting = startRequest(station)
      pendingStarts.add(starting)
      void starting.then(() => pendingStarts.delete(starting), () => pendingStarts.delete(starting))
      return starting
    },
    stop,
    stopAndWait,
    cancelPending() {
      ++latestRequestId
      abortPending()
    },
    getActiveStationId() {
      return active?.station.id ?? null
    },
  }
}
