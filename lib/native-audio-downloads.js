import { downloadOfflinePack, OfflinePackVerificationError, optimizedOfflineMedia, readVerifiedOfflinePack } from "./offline-media.js"

class DownloadStorageError extends Error {}
class DownloadDecodeError extends Error {}

/** One explicit save owns the download lane. Reading status only reads the
 * existing pack, so online connectivity cannot hide invalid local bytes.
 * @param {{items: any[], store: ReturnType<typeof import("./offline-media.js").createOfflineMediaStore>, report: (event: {id:string, request:number, state:string, loaded?:number, total?:number, savedReady?:boolean, updateAvailable?:boolean})=>void, fetchImpl?: typeof fetch, decodeReplacement?: (data: ArrayBuffer) => Promise<unknown>}} options
 */
export function createNativeAudioDownloads({ items, store, report, fetchImpl = globalThis.fetch, decodeReplacement }) {
  const catalog = new Map(items.map(item => [item.id, item]))
  let active

  async function readiness(id, signal) {
    let saved
    try {
      const result = store.getWithDecodeFailure
        ? await store.getWithDecodeFailure(id)
        : { pack: await store.get(id), failure: undefined }
      saved = result.pack
      const failure = result.failure
      signal?.throwIfAborted()
      if (saved === undefined) return { state: result.metadata ? "damaged" : "missing", expected: { present: false } }
      const expected = { present: true, revision: saved?.revision, optimizedRevision: saved?.optimizedRevision }
      await readVerifiedOfflinePack(id, { get: async () => saved }, { signal, metadata: result.metadata })
      if (failure?.revision === saved.revision &&
          saved.files.some(file => file.url === failure.url && file.sha256 === failure.sha256)) {
        return { state: "damaged", failedUrl: failure.url, expected }
      }
      return { state: "ready", expected, updateAvailable: (optimizedOfflineMedia(catalog.get(id))?.revision ?? 0) > (saved.mediaRevision ?? 0) }
    } catch (error) {
      signal?.throwIfAborted()
      return { state: error instanceof OfflinePackVerificationError ? "damaged" : "storage-error",
        expected: { present: saved !== undefined, revision: saved?.revision, optimizedRevision: saved?.optimizedRevision } }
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
      const optimized = !!optimizedOfflineMedia(item)
      void globalThis.navigator?.storage?.persist?.().catch(() => false)
      async function validateDecode(data) {
        try {
          if (!decodeReplacement) throw new Error("Audio decoder unavailable.")
          await decodeReplacement(data)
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
