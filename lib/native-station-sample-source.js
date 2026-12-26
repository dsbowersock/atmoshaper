import { describeOfflinePack, MAX_PACK_BYTES, readOfflineMediaAsset, readVerifiedOfflinePack } from "./offline-media.js"
import { createNativePreparationQueue } from "./native-station-preparation.js"

/**
 * Prepare only index metadata on the online path. The generator controls which
 * sample payloads are needed, and one playback owns the in-flight requests.
 * A saved pack takes priority even when its integrity check fails. Cache keys
 * authorize exact bytes in separate verified saved and connected trust domains.
 * @param {any} item
 * @param {Parameters<typeof readVerifiedOfflinePack>[1]} store
 * @param {{isOnline?: boolean, signal?: AbortSignal, fetchImpl?: typeof fetch, observe?: import("./offline-media.js").PreparationObserver}} options
 */
export async function prepareNativeStationSamples(item, store, {
  isOnline = globalThis.navigator?.onLine === true, signal, fetchImpl = globalThis.fetch, observe,
} = {}) {
  const finishStore = observe?.("pack-store")
  let saved, failure, metadata
  try {
    if (store.getWithDecodeFailure) {
      const stored = await store.getWithDecodeFailure(item.id)
      saved = stored.pack
      failure = stored.failure
      metadata = stored.metadata
    } else saved = await store.get(item.id)
  } finally {
    finishStore?.(Array.isArray(saved?.files)
      ? saved.files.reduce((sum, file) => sum + (file?.data instanceof ArrayBuffer ? file.data.byteLength : 0), 0) : 0)
  }
  signal?.throwIfAborted()
  if (saved !== undefined || metadata !== undefined || !isOnline) {
    const finishVerify = observe?.("pack-verify")
    let pack
    try { pack = await readVerifiedOfflinePack(item.id, { get: async () => saved }, { signal, metadata }) }
    finally { finishVerify?.(pack?.bytes ?? 0) }
    const files = new Map(pack.files.map(file => [file.url, file]))
    return {
      sampleIndex: pack.sampleIndex,
      has: url => files.has(url),
      size: url => files.get(url)?.bytes ?? 0,
      cacheIdentity(url) {
        signal?.throwIfAborted()
        const file = files.get(url)
        // A matching unreadable marker must still be resolved by real decode.
        // A late marker for replaced bytes cannot block compatible reuse.
        if (failure?.revision === pack.revision && failure?.url === url && failure?.sha256 === file?.sha256) return undefined
        return file && JSON.stringify(["saved", pack.revision, url, file.sha256])
      },
      savedSample(url) {
        const file = files.get(url)
        return file && { revision: pack.revision, url, sha256: file.sha256 }
      },
      async read(url) {
        signal?.throwIfAborted()
        if (!files.has(url)) throw new Error("A required sample is missing. Download the station again.")
        const finishRead = observe?.("saved-sample")
        const data = files.get(url).data
        finishRead?.(data.byteLength)
        return data
      },
    }
  }

  const descriptor = await describeOfflinePack(item, { signal, fetchImpl, observe })
  signal?.throwIfAborted()
  const total = descriptor.files.reduce((sum, file) => sum + file.bytes, 0)
  if (!total || total > MAX_PACK_BYTES) throw new Error("This station exceeds the playable sample size limit.")
  const files = new Map(descriptor.files.map(file => [file.url, file]))
  const pending = new Map()
  const hashes = new Map()
  const queue = createNativePreparationQueue()
  return {
    sampleIndex: descriptor.sampleIndex,
    has: url => files.has(url),
    size: url => files.get(url)?.bytes ?? 0,
    cacheIdentity(url) {
      // Connected manifests validate size, not content identity. Always read
      // and hash this playback's bytes before using any retained decoded PCM.
      signal?.throwIfAborted()
      const hash = hashes.get(url)
      return hash && JSON.stringify(["connected", url, hash])
    },
    async read(url) {
      signal?.throwIfAborted()
      const file = files.get(url)
      if (!file) throw new Error("A required sample is unlisted.")
      if (pending.has(url)) return pending.get(url)
      const request = queue.run(async () => {
        const asset = await readOfflineMediaAsset(file, { signal, fetchImpl, observe })
        // A reader or checksum may finish after its station lost ownership.
        signal?.throwIfAborted()
        hashes.set(url, asset.sha256)
        return asset.data
      }, file.bytes, signal)
      pending.set(url, request)
      // Decoded buffers belong to the player. Retain raw bytes only while this
      // request is in flight so an online session needn't keep a second cache.
      const clear = () => { pending.delete(url) }
      void request.then(clear, clear)
      return request
    },
  }
}
