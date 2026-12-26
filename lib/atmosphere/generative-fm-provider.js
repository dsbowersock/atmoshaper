// @ts-check

const DEFAULT_MAX_PROVIDER_REQUEST_BATCH_SIZE = 12

const DEFAULT_CACHE_BYTES = 256 * 1024 * 1024
const LOW_MEMORY_CACHE_BYTES = 96 * 1024 * 1024
const MAX_CACHE_ENTRIES = 512

/** @typedef {{
 * key: string | symbol, url: string, buffer?: unknown, bytes: number,
 * promise: Promise<unknown>, resolve: (value: unknown) => void, reject: (error: unknown) => void,
 * users: Set<{ isLive: () => boolean, fail: () => void }>, leases: Set<object>
 * }} BufferRecord
 * @typedef {{ records: Map<string | symbol, BufferRecord>, byteBudget: number, evictions: number }} BufferCache
 */

/** @type {WeakMap<object, BufferCache>} */
const audioContextBufferCaches = new WeakMap()
// The upstream provider cannot abort outstanding fetch/decode operations.
// Admission belongs to the physical vendor URL operation, across all providers.
let activeProviderUrls = 0
/** @type {Set<() => boolean>} */
const providerAdmissionQueue = new Set()
let providerAdmissionScheduled = false

/** Coalesce settlement notifications before refilling the available slots. */
function scheduleProviderAdmission() {
  if (providerAdmissionScheduled) return
  providerAdmissionScheduled = true
  queueMicrotask(() => {
    providerAdmissionScheduled = false
    for (const admit of providerAdmissionQueue) {
      if (admit()) providerAdmissionQueue.delete(admit)
    }
  })
}

/** @param {number | undefined} [deviceMemory] */
function decodedCacheBudget(deviceMemory = typeof navigator === "undefined"
  ? undefined
  : /** @type {{ deviceMemory?: number }} */ (navigator).deviceMemory) {
  return deviceMemory && deviceMemory <= 4 ? LOW_MEMORY_CACHE_BYTES : DEFAULT_CACHE_BYTES
}

/** @param {number} byteBudget @returns {BufferCache} */
function createCache(byteBudget) {
  return { records: new Map(), byteBudget, evictions: 0 }
}

/**
 * Lets one opportunistic prewarm consumer stop waiting without cancelling the
 * shared preparation promise that playback or another consumer can still use.
 *
 * @template T
 * @param {Promise<T>} preparation
 * @param {AbortSignal} [signal]
 * @returns {Promise<T>}
 */
export function waitForAbortableGenerativeFmPrewarm(preparation, signal) {
  if (!signal) {
    return preparation
  }

  return new Promise((resolve, reject) => {
    try {
      signal.throwIfAborted()
    } catch (error) {
      // The shared promise may still reject after this caller has departed.
      void preparation.catch(() => {})
      reject(error)
      return
    }

    let settled = false
    const handleAbort = () => {
      try {
        signal.throwIfAborted()
      } catch (error) {
        if (settled) return
        settled = true
        signal.removeEventListener("abort", handleAbort)
        reject(error)
      }
    }

    signal.addEventListener("abort", handleAbort, { once: true })
    preparation.then(
      (value) => {
        if (settled) return
        settled = true
        signal.removeEventListener("abort", handleAbort)
        resolve(value)
      },
      (error) => {
        if (settled) return
        settled = true
        signal.removeEventListener("abort", handleAbort)
        reject(error)
      },
    )
  })
}

/**
 * Checks cancellation before constructing shared Generative.fm preparation,
 * then gives this consumer an abortable wait without cancelling that work.
 *
 * @template T
 * @param {() => Promise<T>} startPreparation
 * @param {AbortSignal} [signal]
 * @returns {Promise<T>}
 */
export async function startAbortableGenerativeFmPrewarm(startPreparation, signal) {
  signal?.throwIfAborted()
  return waitForAbortableGenerativeFmPrewarm(startPreparation(), signal)
}

/**
 * Creates the mutable request-stat object that playback telemetry can read
 * after a Generative.fm package has finished its startup sample requests.
 */
export function createGenerativeFmProviderRequestStats() {
  return {
    requestCount: 0,
    requestedUrlCount: 0,
    uniqueUrlCount: 0,
    memoryHitUrlCount: 0,
    batchCount: 0,
    failedRequestCount: 0,
    maxBatchSize: 0,
    coalescedUrlCount: 0,
    dispatchedUrlCount: 0,
    skippedUrlCount: 0,
    retiredDispatchedUrlCount: 0,
    cancelledRequestCount: 0,
  }
}

/**
 * Coordinates hosted sample identity and batch admissions across compatible
 * providers. Generated keys remain private to the creating provider. Active
 * graphs may lease their working set beyond the idle retention budget.
 *
 * @param {{
 *   provider: {
 *     has?: (urls: string[]) => Promise<boolean>,
 *     request: (audioContext: any, urls: string[]) => Promise<unknown[]>,
 *     save?: (entries: Array<[string, any]>) => Promise<unknown>,
 *   },
 *   maxBatchSize?: number,
 *   cacheByteBudget?: number,
 *   retainUntilRelease?: boolean,
 *   privateSourceUrls?: Set<string>,
 *   isCurrent?: () => boolean,
 *   signal?: AbortSignal,
 *   onSampleProgress?: (progress: {
 *     loadedUniqueUrlCount: number,
 *     totalUniqueUrlCount: number,
 *     memoryHitUrlCount: number,
 *   }) => void,
 *   stats?: ReturnType<typeof createGenerativeFmProviderRequestStats>,
 *   onSampleDelivery?: (detail: { phase: string, stats: ReturnType<typeof createGenerativeFmProviderRequestStats> }) => void,
 * }} params
 */
export function createBoundedGenerativeFmWebProvider({
  maxBatchSize = DEFAULT_MAX_PROVIDER_REQUEST_BATCH_SIZE,
  cacheByteBudget = decodedCacheBudget(),
  retainUntilRelease = false,
  privateSourceUrls = new Set(),
  isCurrent = () => true,
  signal,
  onSampleProgress,
  provider,
  stats,
  onSampleDelivery,
}) {
  if (!provider || typeof provider.request !== "function") {
    throw new Error("A Generative.fm web provider with a request method is required.")
  }

  const requestBatchSize = normalizeBatchSize(maxBatchSize)
  const owner = {}
  const fallbackCache = createCache(cacheByteBudget)
  /** @type {Map<string, symbol>} */
  const privateKeys = new Map()
  /** @type {Set<BufferCache>} */
  const usedCaches = new Set()
  /** @type {ReturnType<typeof summarizeCacheStats> | undefined} */
  let releasedCacheStats
  const releaseController = new AbortController()
  const releasedSignal = releaseController.signal
  const isLive = () => !releasedSignal.aborted && !signal?.aborted && isCurrent()
  /** @param {string} phase */
  const reportDelivery = (phase) => {
    if (!stats) return
    try {
      onSampleDelivery?.({ phase, stats: { ...stats } })
    } catch {
      // Measurement is observational and cannot affect sample delivery.
    }
  }

  /** @param {string} url */
  function keyForUrl(url) {
    if (/^https?:\/\//i.test(url) && !privateSourceUrls.has(url)) return url
    let key = privateKeys.get(url)
    if (!key) {
      key = Symbol(url)
      privateKeys.set(url, key)
    }
    return key
  }

  return {
    /** @param {string[]} urls */
    has(urls = []) {
      return typeof provider.has === "function" ? provider.has(urls) : Promise.resolve(true)
    },
    /**
     * @param {any} audioContext
     * @param {string[]} urls
     * @returns {Promise<unknown[]>}
     */
    request: async (audioContext, urls = []) => {
      signal?.throwIfAborted()
      releasedSignal.throwIfAborted()
      if (!isCurrent()) throw new DOMException("Sample preparation superseded", "AbortError")
      const requestedUrls = Array.isArray(urls) ? urls : /** @type {string[]} */ ([])
      if (requestedUrls.length === 0) return []

      const cache = getAudioContextBufferCache(audioContext, fallbackCache, cacheByteBudget)
      usedCaches.add(cache)
      const uniqueUrls = [...new Set(requestedUrls)]
      let requestFailed = false
      const requestOwner = {
        isLive: () => !requestFailed && isLive(),
        fail: () => { requestFailed = true },
      }
      /** @type {Map<string, BufferRecord>} */
      const records = new Map()
      /** @type {BufferRecord[]} */
      const newRecords = []
      let memoryHitUrlCount = 0
      for (const url of uniqueUrls) {
        const key = keyForUrl(url)
        let record = cache.records.get(key)
        if (record) {
          if (record.buffer) memoryHitUrlCount += 1
          else if (stats) stats.coalescedUrlCount += 1
          // Most recently requested entries survive the next idle eviction.
          cache.records.delete(key)
        } else {
          record = createBufferRecord(key, url)
          newRecords.push(record)
        }
        cache.records.set(key, record)
        record.users.add(requestOwner)
        records.set(url, record)
      }

      updateStats(stats, {
        batchCount: 0,
        maxBatchSize: 0,
        memoryHitUrlCount,
        requestedUrlCount: requestedUrls.length,
        uniqueUrlCount: uniqueUrls.length,
      })
      let loadedUniqueUrlCount = memoryHitUrlCount
      reportSampleProgress(onSampleProgress, loadedUniqueUrlCount, uniqueUrls.length, memoryHitUrlCount)

      // Attach every waiter before admission; a later batch failure must never
      // escape as an unhandled rejection while an earlier batch is pending.
      const waiting = []
      const pendingRecords = [...records.values()].filter((record) => !record.buffer)
      for (const chunk of chunkArray(pendingRecords, requestBatchSize)) {
        waiting.push(Promise.all(chunk.map((record) => record.promise)).then(() => {
          loadedUniqueUrlCount += chunk.length
          if (requestOwner.isLive()) {
            reportSampleProgress(onSampleProgress, loadedUniqueUrlCount, uniqueUrls.length, memoryHitUrlCount)
          }
        }))
      }
      if (newRecords.length) {
        enqueueProviderRequest(cache, newRecords, requestBatchSize, provider, audioContext, stats, reportDelivery)
      }
      try {
        await waitForAbortableGenerativeFmPrewarm(
          waitForAbortableGenerativeFmPrewarm(Promise.all(waiting), signal),
          releasedSignal,
        )
        // A caller can abort after the shared wait resolves and before this
        // continuation. Preserve its exact reason for stale controller status.
        signal?.throwIfAborted()
        releasedSignal.throwIfAborted()
        if (!isCurrent()) throw new DOMException("Sample preparation superseded", "AbortError")
        if (retainUntilRelease) {
          for (const record of records.values()) record.leases.add(owner)
        }
        return requestedUrls.map((url) => records.get(url)?.buffer)
      } catch (error) {
        if (stats) {
          stats.failedRequestCount += 1
          if (!isLive()) stats.cancelledRequestCount += 1
        }
        reportDelivery(isLive() ? "request-failed" : "request-cancelled")
        throw error
      } finally {
        for (const record of records.values()) record.users.delete(requestOwner)
        evictUnusedBuffers(cache)
      }
    },
    /** @param {Array<[string, any]>} entries */
    save(entries = []) {
      return typeof provider.save === "function"
        ? Promise.resolve(provider.save(entries)).then(() => undefined)
        : Promise.resolve()
    },
    /** Reports source-buffer references only; graph and effect allocations are separate. */
    getCacheStats() {
      return releasedCacheStats ?? summarizeCacheStats(usedCaches, cacheByteBudget)
    },
    /** Called after deactivation, including failed or superseded activations. */
    release() {
      if (releasedSignal.aborted) return
      releaseController.abort()
      for (const cache of usedCaches) {
        for (const [key, record] of cache.records) {
          record.leases.delete(owner)
          // Release aborts every consumer of this provider. Pending waiters own
          // their record references, and no other graph can share its private key.
          if (typeof key === "symbol" && privateKeys.get(record.url) === key) cache.records.delete(key)
        }
        evictUnusedBuffers(cache)
      }
      releasedCacheStats = summarizeCacheStats(usedCaches, cacheByteBudget)
      usedCaches.clear()
      privateKeys.clear()
    },
  }
}

/** @param {Set<BufferCache>} caches @param {number} cacheByteBudget */
function summarizeCacheStats(caches, cacheByteBudget) {
  let retainedBytes = 0
  let leasedBytes = 0
  let cacheEntries = 0
  let evictions = 0
  for (const cache of caches) {
    evictions += cache.evictions
    for (const record of cache.records.values()) {
      if (!record.buffer) continue
      retainedBytes += record.bytes
      if (record.leases.size) leasedBytes += record.bytes
      cacheEntries += 1
    }
  }
  return { retainedBytes, leasedBytes, cacheEntries, evictions, cacheByteBudget }
}

/** @param {unknown} context @param {BufferCache} fallback @param {number} budget */
function getAudioContextBufferCache(context, fallback, budget) {
  if (!context || (typeof context !== "object" && typeof context !== "function")) return fallback
  const existing = audioContextBufferCaches.get(context)
  if (existing) return existing
  const cache = createCache(budget)
  audioContextBufferCaches.set(context, cache)
  return cache
}

/** @param {string | symbol} key @param {string} url @returns {BufferRecord} */
function createBufferRecord(key, url) {
  /** @type {BufferRecord} */
  const record = {
    key, url, bytes: 0, users: new Set(), leases: new Set(),
    promise: Promise.resolve(), resolve: () => {}, reject: () => {},
  }
  record.promise = new Promise((resolve, reject) => {
    record.resolve = resolve
    record.reject = reject
  })
  return record
}

/** @param {unknown} buffer */
function decodedBytes(buffer) {
  const { length, numberOfChannels } = /** @type {{ length?: number, numberOfChannels?: number }} */ (buffer)
  return Number.isFinite(length) && Number.isFinite(numberOfChannels)
    ? Math.max(0, (length ?? 0) * (numberOfChannels ?? 0) * 4) : 0
}

/** @param {BufferCache} cache */
function evictUnusedBuffers(cache) {
  let retainedBytes = 0
  let retainedCount = 0
  for (const record of cache.records.values()) {
    if (!record.buffer) continue
    retainedBytes += record.bytes
    retainedCount += 1
  }
  for (const [key, record] of cache.records) {
    if (retainedBytes <= cache.byteBudget && retainedCount <= MAX_CACHE_ENTRIES) break
    if (!record.buffer || record.users.size || record.leases.size) continue
    cache.records.delete(key)
    cache.evictions += 1
    retainedBytes -= record.bytes
    retainedCount -= 1
  }
}

/**
 * Keep a request's own concurrency limit while filling free runtime-wide slots.
 * An obsolete queued URL can be discarded immediately. An admitted URL keeps
 * its slot until the individual vendor fetch/decode settles, independently of
 * other URLs and of consumers that may no longer be waiting for it.
 * @param {BufferCache} cache
 * @param {BufferRecord[]} records
 * @param {number} maxBatchSize
 * @param {Parameters<typeof createBoundedGenerativeFmWebProvider>[0]["provider"]} provider
 * @param {any} context
 * @param {ReturnType<typeof createGenerativeFmProviderRequestStats> | undefined} stats
 * @param {(phase: string) => void} reportDelivery
 */
function enqueueProviderRequest(cache, records, maxBatchSize, provider, context, stats, reportDelivery) {
  let queued = records
  let active = 0
  /** @param {BufferRecord} record */
  async function deliver(record) {
    try {
      // Vendor 3.0.0 uses fail-fast Promise.all for cache reads and decodes.
      // Request individual URLs so a rejected sibling cannot release this slot.
      const buffers = await provider.request(context, [record.url])
      assertProviderAudioBuffers(buffers, [record.url])
      record.buffer = buffers[0]
      record.bytes = decodedBytes(record.buffer)
      if (![...record.users].some((user) => user.isLive())) {
        cache.records.delete(record.key)
        if (stats) stats.retiredDispatchedUrlCount += 1
      }
      record.resolve(record.buffer)
      return true
    } catch (error) {
      cache.records.delete(record.key)
      // Retire this consumer's queued URLs at its first failed URL; other
      // consumers of other shared records stay eligible.
      for (const user of record.users) user.fail()
      record.reject(error)
      return false
    } finally {
      active -= 1
      activeProviderUrls -= 1
      evictUnusedBuffers(cache)
      scheduleProviderAdmission()
    }
  }
  providerAdmissionQueue.add(() => {
    const before = queued.length
    queued = queued.filter((record) => {
      if ([...record.users].some((user) => user.isLive())) return true
      cache.records.delete(record.key)
      record.reject(new DOMException("Unused sample request", "AbortError"))
      if (stats) stats.skippedUrlCount += 1
      return false
    })
    if (queued.length < before) reportDelivery("queued-retired")

    const available = Math.min(maxBatchSize - active, DEFAULT_MAX_PROVIDER_REQUEST_BATCH_SIZE - activeProviderUrls)
    const admitted = queued.splice(0, available)
    if (admitted.length) {
      active += admitted.length
      activeProviderUrls += admitted.length
      if (stats) {
        stats.batchCount += 1
        stats.dispatchedUrlCount += admitted.length
        stats.maxBatchSize = Math.max(stats.maxBatchSize, admitted.length)
      }
      reportDelivery("batch-dispatched")
      // Settlement of a group is telemetry only; each URL independently
      // releases its slot in deliver(), allowing queued stations to proceed.
      void Promise.all(admitted.map(deliver)).then((results) => {
        reportDelivery(results.every(Boolean) ? "batch-settled" : "batch-failed")
      })
    }
    return queued.length === 0
  })
  scheduleProviderAdmission()
}

/**
 * Fails fast when the wrapped provider violates the Generative.fm request
 * contract. The browser provider returns AudioBuffer-like objects, but the
 * wrapper only needs to ensure non-empty object/function values so it remains
 * safe across browser realms and Tone wrapper classes.
 *
 * @param {unknown} audioBuffers
 * @param {string[]} requestedUrls
 * @returns {asserts audioBuffers is unknown[]}
 */
function assertProviderAudioBuffers(audioBuffers, requestedUrls) {
  if (!Array.isArray(audioBuffers)) {
    throw new Error(`Provider returned non-array buffers for ${requestedUrls.length} sample URLs.`)
  }

  if (audioBuffers.length !== requestedUrls.length) {
    throw new Error(`Provider returned ${audioBuffers.length} buffers but expected ${requestedUrls.length}.`)
  }

  audioBuffers.forEach((audioBuffer, index) => {
    if (!isProviderAudioBuffer(audioBuffer)) {
      throw new Error(`Provider returned an invalid buffer at index ${index} for ${requestedUrls[index]}.`)
    }
  })
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isProviderAudioBuffer(value) {
  return value !== null && (typeof value === "object" || typeof value === "function")
}

/**
 * @template T
 * @param {T[]} values
 * @param {number} chunkSize
 * @returns {T[][]}
 */
function chunkArray(values, chunkSize) {
  const chunks = []
  for (let index = 0; index < values.length; index += chunkSize) {
    chunks.push(values.slice(index, index + chunkSize))
  }
  return chunks
}

/**
 * @param {number} value
 */
function normalizeBatchSize(value) {
  const size = Math.floor(Number.isFinite(value) ? value : DEFAULT_MAX_PROVIDER_REQUEST_BATCH_SIZE)
  return Math.max(1, Math.min(DEFAULT_MAX_PROVIDER_REQUEST_BATCH_SIZE, size))
}

/**
 * @param {ReturnType<typeof createGenerativeFmProviderRequestStats> | undefined} stats
 * @param {{
 *   batchCount: number,
 *   maxBatchSize: number,
 *   memoryHitUrlCount: number,
 *   requestedUrlCount: number,
 *   uniqueUrlCount: number,
 * }} update
 */
function updateStats(stats, update) {
  if (!stats) {
    return
  }

  stats.requestCount += 1
  stats.requestedUrlCount += update.requestedUrlCount
  stats.uniqueUrlCount += update.uniqueUrlCount
  stats.memoryHitUrlCount += update.memoryHitUrlCount
  stats.batchCount += update.batchCount
  stats.maxBatchSize = Math.max(stats.maxBatchSize, update.maxBatchSize)
}

/**
 * @param {Parameters<typeof createBoundedGenerativeFmWebProvider>[0]["onSampleProgress"]} onSampleProgress
 * @param {number} loadedUniqueUrlCount
 * @param {number} totalUniqueUrlCount
 * @param {number} memoryHitUrlCount
 */
function reportSampleProgress(onSampleProgress, loadedUniqueUrlCount, totalUniqueUrlCount, memoryHitUrlCount) {
  try {
    onSampleProgress?.({
      loadedUniqueUrlCount,
      totalUniqueUrlCount,
      memoryHitUrlCount,
    })
  } catch {
    // Sample progress is best-effort UI feedback and must not block playback.
  }
}
