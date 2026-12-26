import { downloadOfflinePack, offlinePackExpectation, OfflinePackVerificationError, optimizedOfflineMedia, readVerifiedOfflinePack } from "./offline-media.js"

class DownloadStorageError extends Error {}
class DownloadDecodeError extends Error {}

/** A marker belongs only to the exact revision and sample bytes that failed. */
function matchingDecodeFailure(pack, failure) {
  return failure?.revision === pack.revision && pack.files.some(file => file.url === failure.url && file.sha256 === failure.sha256)
}

/** Verify the incumbent and its decode-failure marker from one storage read
 * before Previous Tools permits an optional replacement.
 * @param {string} id
 * @param {ReturnType<typeof import("./offline-media.js").createOfflineMediaStore>} store
 * @param {AbortSignal} [signal]
 */
export async function readOfflinePackForUpdate(id, store, signal) {
  const { pack, failure, metadata } = await store.getWithDecodeFailure(id)
  const verified = await readVerifiedOfflinePack(id, { get: async () => pack }, { signal, metadata })
  if (matchingDecodeFailure(verified, failure)) {
    throw new OfflinePackVerificationError("The saved download is damaged. Download it again.")
  }
  return verified
}

/** AudioContext decoding cannot be interrupted. Let Cancel release its caller
 * immediately, but keep one decoder admission until the real work settles.
 * @param {(data: ArrayBuffer) => Promise<unknown>} [decodeReplacement]
 */
export function createDownloadDecoder(decodeReplacement) {
  let pending
  function untilCancelled(operation, signal) {
    signal?.throwIfAborted()
    let abort
    const cancellation = new Promise((_, reject) => {
      abort = () => reject(signal.reason)
      signal?.addEventListener("abort", abort, { once: true })
    })
    return Promise.race([operation, cancellation]).finally(() => signal?.removeEventListener("abort", abort))
  }
  /** @param {ArrayBuffer} data @param {AbortSignal} [signal] */
  return async (data, signal) => {
    // Wait on settlement, including rejected work from an earlier cancelled
    // download. Only the current caller retains its candidate buffer.
    while (pending) await untilCancelled(pending, signal)
    signal?.throwIfAborted()
    const decode = Promise.resolve().then(() => decodeReplacement(data))
    pending = decode.then(() => undefined, () => undefined).finally(() => { pending = undefined })
    await untilCancelled(decode, signal)
  }
}

/** One explicit save owns the download lane. Reading status only reads the
 * existing pack, so online connectivity cannot hide invalid local bytes.
 * @param {{items: any[], store: ReturnType<typeof import("./offline-media.js").createOfflineMediaStore>, report: (event: {id:string, request:number, state:string, loaded?:number, total?:number, savedReady?:boolean, updateAvailable?:boolean})=>void, fetchImpl?: typeof fetch, decodeReplacement?: (data: ArrayBuffer) => Promise<unknown>}} options
 */
export function createNativeAudioDownloads({ items, store, report, fetchImpl = globalThis.fetch, decodeReplacement }) {
  const catalog = new Map(items.map(item => [item.id, item]))
  let active
  const decode = createDownloadDecoder(decodeReplacement)

  async function readiness(id, signal) {
    let saved
    try {
      const result = store.getWithDecodeFailure
        ? await store.getWithDecodeFailure(id)
        : { pack: await store.get(id), failure: undefined }
      saved = result.pack
      const failure = result.failure
      signal?.throwIfAborted()
      if (saved === undefined) return { state: result.metadata ? "damaged" : "missing", expected: offlinePackExpectation(saved) }
      const expected = offlinePackExpectation(saved)
      await readVerifiedOfflinePack(id, { get: async () => saved }, { signal, metadata: result.metadata })
      if (matchingDecodeFailure(saved, failure)) {
        return { state: "damaged", failedUrl: failure.url, expected, mediaRevision: saved.mediaRevision }
      }
      return { state: "ready", expected, updateAvailable: (optimizedOfflineMedia(catalog.get(id))?.revision ?? 0) > (saved.mediaRevision ?? 0) }
    } catch (error) {
      signal?.throwIfAborted()
      return { state: error instanceof OfflinePackVerificationError ? "damaged" : "storage-error",
        expected: offlinePackExpectation(saved), mediaRevision: saved?.mediaRevision }
    }
  }

  const availability = current => ({ savedReady: current.state === "ready", updateAvailable: current.updateAvailable === true })

  async function save(id, request, update) {
    const item = catalog.get(id)
    if (!item || active) return
    const controller = new AbortController()
    active = controller
    const send = (state, progress) => report({ id, request, state, ...progress })
    send("preparing")
    try {
      const current = await readiness(id, controller.signal)
      controller.signal.throwIfAborted()
      if (current.state === "storage-error" || (update ? !current.updateAvailable : current.state === "ready")) {
        send(current.state, availability(current))
        return
      }
      const release = optimizedOfflineMedia(item)
      // Ordinary Save/legacy repair stays on the legacy source. Repair an
      // existing optimized revision with its matching bundled release.
      const optimized = update || (release !== undefined && current.mediaRevision === release.revision)
      void globalThis.navigator?.storage?.persist?.().catch(() => false)
      async function validateDecode(data) {
        try {
          if (!decodeReplacement) throw new Error("Audio decoder unavailable.")
          await decode(data, controller.signal)
        } catch (error) {
          throw new DownloadDecodeError("The replacement audio could not be decoded.", { cause: error })
        }
      }
      await downloadOfflinePack(item, {
        async put(pack, signal) {
          // A repair of a legacy pack re-decodes the previously failed sample.
          // Optimized packs have already passed decode for every sample.
          const replacement = !optimized && current.failedUrl && pack.files.find(file => file.url === current.failedUrl)
          if (replacement) await validateDecode(replacement.data)
          signal?.throwIfAborted()
          send("committing", availability(current))
          try {
            if (store.replace) await store.replace(pack, current.expected, signal)
            else if (update) throw new Error("Conditional replacement is unavailable.")
            else await store.put(pack, signal)
          } catch (error) { throw new DownloadStorageError("Could not save audio.", { cause: error }) }
        },
      }, {
        signal: controller.signal, fetchImpl, optimized,
        validateAsset: optimized ? file => validateDecode(file.data) : undefined,
        onProgress: progress => send("saving", { ...availability(current), ...progress }),
      })
      // A completed strict transaction is durable even if Cancel raced it.
      const committed = await readiness(id)
      send(committed.state, availability(committed))
    } catch (error) {
      const current = await readiness(id)
      send(controller.signal.aborted ? "cancelled" :
        error instanceof DownloadStorageError ? "storage-error" :
          error instanceof DownloadDecodeError && current.state === "damaged" ? "damaged" : "download-error", availability(current))
    } finally {
      active = undefined
    }
  }

  return {
    async status(id, request) {
      if (!catalog.has(id)) return
      const current = await readiness(id)
      report({ id, request, state: current.state, ...availability(current) })
    },
    download: (id, request) => save(id, request, false),
    update: (id, request) => save(id, request, true),
    cancel() { active?.abort() },
  }
}
