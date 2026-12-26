import { getPlayableAtmosphereStations } from "./atmosphere/stations.js"
import { assertGenerativeFmSampleIndex } from "./atmosphere/generative-fm-sample-index.js"
import { validateAtmoShaperProductionCatalog } from "./atmoshaper/production-catalog.js"

export const OFFLINE_MEDIA_ORIGIN = "https://media.atmoshaper.com"
export const OFFLINE_MEDIA_DB = "atmoshaper.android.media.v1"
export const MAX_PACK_BYTES = 512 * 1024 * 1024
const MAX_FILE_BYTES = 96 * 1024 * 1024
const SHA256 = /^[a-f0-9]{64}$/

/** Keep downloads inside existing public audio, without cookies or arbitrary URLs. */
export function mediaUrl(raw) {
  const value = String(raw).replace(/^https:\/\/media\.massagelab\.app\//, OFFLINE_MEDIA_ORIGIN + "/")
  const url = new URL(value)
  if (url.origin !== OFFLINE_MEDIA_ORIGIN || !/^\/atmosphere\/(?:generative-fm|observable-streams-vsco-adaptation|atmoshaper\/v1\/audio)\//.test(url.pathname)
    || url.username || url.password || url.search || url.hash || /%2f|%5c|%2e|\\/i.test(url.pathname)) throw new Error("This audio URL is outside the published catalog.")
  return url.href
}

/** Public catalog only. Original sequence, source-selection and rights stay intact. */
export function offlineAudioCatalog(rawAmbientCatalog) {
  const ambient = validateAtmoShaperProductionCatalog(rawAmbientCatalog)
  return [
    ...getPlayableAtmosphereStations().filter(item => item.runtime.pieceId).map(station => ({
      id: station.id, title: station.title, kind: "station", station,
      description: station.description, attribution: station.attribution,
    })),
    ...ambient.concepts.map(concept => ({ id: concept.id, title: concept.label.replace(/\s*— candidate pool$/i, ""), kind: "ambient", concept,
      // This published pepper source retains an old copied footstep description.
      // Correct only native presentation; keep checked media/sequence IDs intact.
      description: concept.id === "signature-expansion-grinding-pepper-candidate" ? "Pepper-grinder sounds for your atmosphere." : concept.description,
      attribution: { artist: ambient.rights.source, license: ambient.rights.license } })),
  ]
}

/** Byte-limited streaming prevents a dishonest Content-Length from filling storage. */
async function readLimited(response, limit, signal, onBytes) {
  let validationError
  if (!response.ok || response.type === "opaque") validationError = new Error("Audio download failed. Reconnect and retry.")
  else if (Number(response.headers.get("content-length")) > limit) validationError = new Error("The download exceeds its size limit.")
  if (validationError) {
    // Android's intercepted response owns a live connection until its stream
    // closes. Keep read admission until cancellation settles, even if closing
    // fails, and preserve the original validation error.
    try { await response.body?.cancel() } catch { /* Best-effort close. */ }
    throw validationError
  }
  const reader = response.body?.getReader()
  if (!reader) throw new Error("This device cannot safely download audio.")
  const chunks = []; let size = 0
  let cancellation
  // Cancel an already blocked body read immediately. Keep its admission
  // until the actual reader cancellation settles, including on supersession.
  const cancel = () => { cancellation ??= Promise.resolve().then(() => reader.cancel(signal?.reason)).catch(() => undefined) }
  signal?.addEventListener("abort", cancel, { once: true })
  try {
    for (;;) {
      signal?.throwIfAborted()
      const { done, value } = await reader.read()
      signal?.throwIfAborted()
      if (done) break
      size += value.byteLength
      if (size > limit) throw new Error("The download exceeds its size limit.")
      chunks.push(value)
      onBytes?.(size)
    }
  } catch (error) {
    cancel()
    await cancellation
    throw error
  } finally {
    signal?.removeEventListener("abort", cancel)
  }
  const result = new Uint8Array(size); let offset = 0
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength }
  return result.buffer
}

async function downloadBytes(url, limit, signal, fetchImpl, onBytes = undefined) {
  return readLimited(await fetchImpl(mediaUrl(url), { credentials: "omit", redirect: "error", cache: "no-store", signal }), limit, signal, onBytes)
}

export async function sha256(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(value => value.toString(16).padStart(2, "0")).join("")
}

/** @typedef {(phase: string) => (bytes?: number) => void} PreparationObserver */

/** Record bytes delivered to JavaScript, including partial valid reads, when
 * the native preparation observer is present. HTTP wire bytes are distinct. */
async function observedDownload(url, limit, signal, fetchImpl, observe, phase, onBytes) {
  if (!observe) return downloadBytes(url, limit, signal, fetchImpl, onBytes)
  const finish = observe(phase)
  let received = 0
  try {
    return await downloadBytes(url, limit, signal, fetchImpl, bytes => {
      received = bytes
      onBytes?.(bytes)
    })
  } finally { finish(received) }
}

/** An opt-in successor is published in the bundled station catalog only after
 * its immutable Opus index, manifest and asset checksums have been staged and
 * reviewed. A catalog rollback never invalidates a saved successor. */
export function optimizedOfflineMedia(item) {
  const release = item.kind === "station" && item.station.runtime.optimizedOfflineMedia
  if (!release || !Number.isSafeInteger(release.revision) || release.revision < 1) return undefined
  const normalized = optimizedMediaReferences(release)
  if (!normalized) return undefined
  const runtime = item.station.runtime
  // Pin successor metadata at new URLs so an old app's normal source stays
  // independently resolvable. Individual identical audio assets can be reused.
  if (normalized.sampleIndex.url === mediaUrl(runtime.hostedSampleIndexFormatUrls.opus) ||
      normalized.manifest.url === mediaUrl(runtime.hostedManifestFormatUrls.opus)) return undefined
  return { revision: release.revision, ...normalized }
}

// Match the Android native HTTP interception boundary for pinned references.
function nativeMediaPath(url, suffix) {
  const path = new URL(url).pathname
  return path.endsWith(suffix) && !path.includes("..")
}

function optimizedMediaReferences(release) {
  const normalized = {}
  if (!release) return undefined
  for (const name of ["sampleIndex", "manifest"]) {
    const reference = release[name]
    if (typeof reference?.url !== "string" || !SHA256.test(reference.sha256)) return undefined
    try {
      const url = mediaUrl(reference.url)
      if (!nativeMediaPath(url, ".json")) return undefined
      normalized[name] = { url, sha256: reference.sha256 }
    } catch { return undefined }
  }
  return normalized
}

/** Explicit downloads own an independent UI lane. Abort sibling metadata work
 * and release that lane promptly, while playback retains its stricter shared
 * preparation admission until both physical metadata reads have settled. */
async function readPackMetadata(read, signal, independentDownload) {
  if (!independentDownload) {
    const reads = read(signal)
    try { return await Promise.all(reads) }
    catch (error) { await Promise.allSettled(reads); throw error }
  }
  signal?.throwIfAborted()
  const controller = new AbortController()
  let abort
  const cancellation = new Promise((_, reject) => {
    abort = () => { controller.abort(signal.reason); reject(signal.reason) }
    signal?.addEventListener("abort", abort, { once: true })
  })
  try { return await Promise.race([Promise.all(read(controller.signal)), cancellation]) }
  catch (error) { controller.abort(error); throw error }
  finally { signal?.removeEventListener("abort", abort) }
}

/** Close the complete index dependency graph before on-demand sample reads.
 * @param {any} item
 * @param {{signal?: AbortSignal, fetchImpl?: typeof fetch, observe?: PreparationObserver, optimized?: boolean, independentDownload?: boolean}} [options]
 */
export async function describeOfflinePack(item, { signal, fetchImpl = fetch, observe, optimized = false, independentDownload = false } = {}) {
  if (item.kind === "ambient") {
    const files = [...new Map(item.concept.sources.map(source => {
      const format = source.formats.find(value => value.id === "opus")
      if (!format) throw new Error("This sound has no supported offline format.")
      return [mediaUrl(format.publicUrl), { url: mediaUrl(format.publicUrl), bytes: format.byteSize, sha256: format.sha256, type: format.contentType }]
    })).values()]
    return { id: item.id, kind: item.kind, files, sampleIndex: null }
  }
  const runtime = item.station.runtime
  const release = optimized ? optimizedOfflineMedia(item) : undefined
  if (optimized && !release) throw new Error("The optimized station revision is unavailable.")
  const [indexBytes, manifestBytes] = await readPackMetadata(metadataSignal => [
    observedDownload(release?.sampleIndex.url ?? runtime.hostedSampleIndexFormatUrls.opus, 2 * 1024 * 1024, metadataSignal, fetchImpl, observe, "index"),
    observedDownload(release?.manifest.url ?? runtime.hostedManifestFormatUrls.opus, 4 * 1024 * 1024, metadataSignal, fetchImpl, observe, "manifest"),
  ], signal, independentDownload)
  if (release && (await sha256(indexBytes) !== release.sampleIndex.sha256 ||
      await sha256(manifestBytes) !== release.manifest.sha256)) throw new Error("The optimized station metadata checksum did not match.")
  signal?.throwIfAborted()
  const sampleIndex = assertGenerativeFmSampleIndex(JSON.parse(new TextDecoder().decode(indexBytes)), runtime.sampleNameGroups)
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes))
  if (!Array.isArray(manifest.assets) || manifest.assets.length > 4096) throw new Error("Invalid station download manifest.")
  const assets = new Map()
  for (const asset of manifest.assets) {
    const url = mediaUrl(asset.publicUrl)
    if (release && assets.has(url)) throw new Error("The optimized station manifest duplicates a sample URL.")
    assets.set(url, asset)
  }
  const rebind = value => typeof value === "string" ? mediaUrl(value) : Array.isArray(value) ? value.map(rebind) : Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, rebind(nested)]))
  const index = rebind(sampleIndex)
  const urls = new Set(Object.values(index).flatMap(value => typeof value === "string" ? [value] : Array.isArray(value) ? value : Object.values(value)))
  const files = [...urls].map(url => {
    const asset = assets.get(url)
    if (!asset || !Number.isSafeInteger(asset.sizeBytes) || asset.sizeBytes <= 0 || asset.sizeBytes > MAX_FILE_BYTES) throw new Error("Station samples do not match their complete manifest.")
    if (release && !nativeMediaPath(url, ".ogg")) throw new Error("The optimized station sample has an unsupported URL.")
    if (release && !SHA256.test(asset.sha256)) throw new Error("An optimized station sample is missing its checksum.")
    return { url, bytes: asset.sizeBytes, type: "audio/ogg; codecs=opus", ...(release && { sha256: asset.sha256 }) }
  })
  return { id: item.id, kind: item.kind, files, sampleIndex: index, ...(release && {
    mediaRevision: release.revision, optimizedMedia: { sampleIndex: release.sampleIndex, manifest: release.manifest },
  }) }
}

/** Snapshot the incumbent's commit identity. Pre-token APKs can rewrite a
 * legacy descriptor without changing its revision, but their stored per-file
 * hashes bind the updated bytes. Compare those hashes inside the transaction. */
export function offlinePackExpectation(pack) {
  return {
    present: pack !== undefined,
    revision: pack?.revision,
    optimizedRevision: pack?.optimizedRevision,
    commitToken: pack?.commitToken,
    legacyContent: pack?.commitToken === undefined && Array.isArray(pack?.files)
      ? JSON.stringify(pack.files.map(file => [file?.url, file?.bytes, file?.sha256])) : undefined,
  }
}

/** One strict transaction exposes a complete pack. Interrupted downloads never
 * publish readiness; replacement failures preserve the previously committed pack. */
export function createOfflineMediaStore(indexedDb = globalThis.indexedDB) {
  let opened
  function database() {
    if (opened) return opened
    const attempt = new Promise((resolve, reject) => {
    const request = indexedDb.open(OFFLINE_MEDIA_DB, 2)
    let abandoned = false
    request.onupgradeneeded = event => {
      const db = request.result
      if (event.oldVersion < 1) db.createObjectStore("packs", { keyPath: "id" })
      const metadata = db.createObjectStore("metadata", { keyPath: "id" })
      // Upgrade existing local downloads one at a time. Normal listing never
      // deserializes their potentially large audio buffers after migration.
      const cursor = request.transaction.objectStore("packs").openCursor()
      cursor.onsuccess = () => {
        const entry = cursor.result
        if (!entry) return
        metadata.put(packMetadata(entry.value)); entry.continue()
      }
    }
    request.onsuccess = () => {
      if (abandoned) { request.result.close(); return }
      const db = request.result
      // An older connection's delayed close must not discard a newer attempt.
      const release = () => { if (opened === retryable) opened = undefined }
      db.onclose = release
      db.onversionchange = () => { release(); db.close() }
      resolve(db)
    }
    request.onerror = () => { abandoned = true; reject(request.error) }
    // A blocked open may still succeed after its caller has retried. Close that
    // abandoned connection, and let the next operation acquire a fresh one.
    request.onblocked = () => { abandoned = true; reject(new Error("Close another app window and retry storage.")) }
    })
    const retryable = attempt.catch(error => { if (opened === retryable) opened = undefined; throw error })
    opened = retryable
    return opened
  }
  /** @returns {Promise<any>} */
  async function operation(mode, action, signal) {
    const db = await database()
    signal?.throwIfAborted()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["packs", "metadata"], mode, { durability: "strict" })
      if (mode === "readwrite" && tx.durability !== "strict") { tx.abort(); reject(new Error("Durable downloads are unavailable.")); return }
      const abort = () => { try { tx.abort() } catch { /* Already committed transactions cannot be undone by a late cancel. */ } }
      const cleanup = () => signal?.removeEventListener("abort", abort)
      signal?.addEventListener("abort", abort, { once: true })
      let request
      tx.oncomplete = () => { cleanup(); resolve(request.result) }
      tx.onabort = tx.onerror = () => { cleanup(); reject(signal?.aborted ? signal.reason : tx.error ?? new Error("Local audio storage failed.")) }
      try { request = action(tx) } catch (error) { abort(); cleanup(); reject(error) }
    })
  }
  /** Read the pack, summary and optional failed sample in one transaction. */
  function getWithDecodeFailure(id) { return operation("readonly", tx => {
    const pack = tx.objectStore("packs").get(id)
    const metadata = tx.objectStore("metadata").get(id)
    return { get result() { return { pack: pack.result, failure: metadata.result?.failedSample, metadata: metadata.result } } }
  }) }
  return {
    list() { return operation("readonly", tx => tx.objectStore("metadata").getAll())
      .then(rows => rows.map(packMetadata)) },
    async get(id) {
      const { pack, metadata } = await getWithDecodeFailure(id)
      assertSavedPackMetadata(pack, metadata)
      return pack
    },
    getWithDecodeFailure,
    /** Save bounded playback evidence beside the corresponding pack, never
     * mutate its bytes. The next complete pack publication clears the mark. */
    async markDecodeFailure(id, { revision, url, sha256 }) {
      const hash = /^[a-f0-9]{64}$/
      if (!hash.test(revision) || !hash.test(sha256) || typeof url !== "string" || url.length > 2048) return
      return operation("readwrite", tx => {
        const metadata = tx.objectStore("metadata")
        const request = metadata.get(id)
        request.onsuccess = () => {
          if (request.result?.revision === revision) metadata.put({
            ...request.result, failedSample: { revision, url, sha256 },
          })
        }
        return request
      })
    },
    put(pack, signal) {
      const committed = { ...pack, commitToken: crypto.randomUUID() }
      return operation("readwrite", tx => {
        tx.objectStore("packs").put(committed)
        return tx.objectStore("metadata").put(packMetadata(committed))
      }, signal)
    },
    /** Compare the incumbent inside the same strict transaction that publishes
     * both new rows. A removal or competing save wins over a stale update. */
    async replace(pack, expected, signal) {
      const replacement = { ...pack, commitToken: crypto.randomUUID() }
      const committed = await operation("readwrite", tx => {
        const packs = tx.objectStore("packs"), metadata = tx.objectStore("metadata")
        const prior = packs.get(pack.id)
        let matched = false
        prior.onsuccess = () => {
          const actual = offlinePackExpectation(prior.result)
          if (actual.present !== expected.present || actual.revision !== expected.revision ||
              actual.optimizedRevision !== expected.optimizedRevision || actual.commitToken !== expected.commitToken ||
              actual.legacyContent !== expected.legacyContent) return
          try {
            packs.put(replacement)
            metadata.put(packMetadata(replacement))
            matched = true
          } catch {
            // Synchronous failures must also roll back both queued writes.
            try { tx.abort() } catch { /* Already aborted. */ }
          }
        }
        return { get result() { return matched } }
      }, signal)
      if (!committed) throw new Error("The saved download changed. Check it again and retry.")
    },
    remove(id) { return operation("readwrite", tx => { tx.objectStore("metadata").delete(id); return tx.objectStore("packs").delete(id) }) },
  }
}

function packMetadata(pack) {
  return { id: pack.id, bytes: pack.bytes, revision: pack.revision, ...(pack.commitToken !== undefined && { commitToken: pack.commitToken }), ...(pack.mediaRevision !== undefined && {
    mediaRevision: pack.mediaRevision, optimizedRevision: pack.optimizedRevision,
  }) }
}

/** Explicit, bounded, cancellation-safe download. Checksums from the ambient
 * release are authoritative; station HTTPS manifests supply exact byte sizes,
 * and persisted local hashes are checked again before offline playback. */
/** @param {any} item @param {any} store
 * @param {{signal?: AbortSignal, onProgress?: (value: {loaded:number,total:number}) => void, fetchImpl?: typeof fetch, optimized?: boolean, validateAsset?: (file: any) => Promise<unknown>, expected?: ReturnType<typeof offlinePackExpectation>}} options */
export async function downloadOfflinePack(item, store, { signal, onProgress = () => {}, fetchImpl = fetch, optimized = false, validateAsset, expected } = {}) {
  const prior = store.replace && !expected ? await store.get(item.id) : undefined
  signal?.throwIfAborted()
  const descriptor = await describeOfflinePack(item, { signal, fetchImpl, optimized, independentDownload: true })
  const total = descriptor.files.reduce((sum, file) => sum + file.bytes, 0)
  if (!total || total > MAX_PACK_BYTES) throw new Error("This pack exceeds the 512 MB download limit.")
  const estimate = await globalThis.navigator?.storage?.estimate?.()
  if (estimate?.quota && estimate.quota - (estimate.usage ?? 0) < total * 1.15) throw new Error("Not enough device storage. Remove a downloaded pack and retry.")
  let loaded = 0
  onProgress({ loaded, total })
  const files = []
  let reportedPercent = 0
  for (const file of descriptor.files) {
    const downloaded = await readOfflineMediaAsset(file, { signal, fetchImpl, onBytes(received) {
      // Keep UI updates bounded even when the stream emits tiny chunks.
      const percent = Math.floor(100 * (loaded + received) / total)
      if (percent > reportedPercent) {
        reportedPercent = percent
        onProgress({ loaded: loaded + received, total })
      }
    } })
    if (validateAsset) await validateAsset(downloaded)
    signal?.throwIfAborted()
    files.push(downloaded)
    loaded += downloaded.data.byteLength
  }
  signal?.throwIfAborted()
  const legacy = legacyPackDescriptor(descriptor, files)
  // Keep the v1 descriptor revision and container readable by the previous APK.
  // A second digest binds the stronger, immutable optimized release proof.
  const revision = await descriptorDigest(legacy)
  const pack = { ...descriptor, version: 1, bytes: total, files, revision,
    ...(optimized && { optimizedRevision: await descriptorDigest(descriptor) }) }
  signal?.throwIfAborted()
  if (store.replace) await store.replace(pack, expected ?? offlinePackExpectation(prior), signal)
  else await store.put(pack, signal)
  return pack
}

/** Shared byte validation for explicit downloads and on-demand station samples.
 * @param {any} file
 * @param {{signal?: AbortSignal, fetchImpl?: typeof fetch, onBytes?: (size:number) => void, observe?: PreparationObserver}} options
 */
export async function readOfflineMediaAsset(file, { signal, fetchImpl = fetch, onBytes, observe } = {}) {
  signal?.throwIfAborted()
  const data = await observedDownload(file.url, Math.min(file.bytes, MAX_FILE_BYTES), signal, fetchImpl, observe, "sample-fetch", onBytes)
  if (data.byteLength !== file.bytes || new TextDecoder().decode(data.slice(0, 4)) !== "OggS") throw new Error("An audio file is incomplete or invalid. Retry the download.")
  const finishHash = observe?.("sample-hash")
  let hash
  try { hash = await sha256(data) } finally { finishHash?.(data.byteLength) }
  if (file.sha256 && hash !== file.sha256) throw new Error("An audio checksum did not match. Retry the download.")
  return { ...file, sha256: hash, data }
}

/** No network fallback. Missing or changed bytes invalidate readiness. */
export class OfflinePackVerificationError extends Error {}

function damagedPack() { return new OfflinePackVerificationError("The saved download is damaged. Download it again.") }

function legacyPackDescriptor(pack, files) {
  return { id: pack.id, kind: pack.kind, files: files.map(({ url, bytes, sha256: hash, type }) => pack.kind === "station"
    ? { url, bytes, type } : { url, bytes, sha256: hash, type }), sampleIndex: pack.sampleIndex }
}

function descriptorDigest(descriptor) { return sha256(new TextEncoder().encode(JSON.stringify(descriptor))) }

/** An optimized summary must agree with its pack. Allow absent summaries for
 * older stores, but never reinterpret an optimized row as an earlier pack. */
function assertSavedPackMetadata(pack, metadata) {
  if (metadata && pack === undefined) throw damagedPack()
  if (metadata && (metadata.mediaRevision !== undefined || metadata.optimizedRevision !== undefined ||
      pack?.mediaRevision !== undefined || pack?.optimizedRevision !== undefined) &&
      (metadata.revision !== pack?.revision || metadata.mediaRevision !== pack?.mediaRevision ||
      metadata.optimizedRevision !== pack?.optimizedRevision)) throw damagedPack()
}

/** Verify a committed pack, stopping between files when playback is canceled. */
export async function readVerifiedOfflinePack(id, store, { signal, metadata } = {}) {
  signal?.throwIfAborted()
  const pack = await store.get(id)
  signal?.throwIfAborted()
  assertSavedPackMetadata(pack, metadata)
  if (pack === undefined) throw new OfflinePackVerificationError("Download this sound for offline use first.")
  const optimized = pack?.mediaRevision !== undefined || pack?.optimizedMedia !== undefined || pack?.optimizedRevision !== undefined
  const references = optimized ? optimizedMediaReferences(pack.optimizedMedia) : undefined
  if (!pack || pack.version !== 1 || pack.id !== id || !["ambient", "station"].includes(pack.kind)
    || (optimized && (pack.kind !== "station" || !Number.isSafeInteger(pack.mediaRevision) || pack.mediaRevision < 1 || !references || !SHA256.test(pack.optimizedRevision)))
    || !Array.isArray(pack.files) || !pack.files.length || pack.files.length > 4096
    || !Number.isSafeInteger(pack.bytes) || pack.bytes <= 0 || pack.bytes > MAX_PACK_BYTES) throw damagedPack()
  let bytes = 0
  const files = []
  for (const file of pack.files) {
    const validSize = file?.data instanceof ArrayBuffer && file.data.byteLength === file.bytes
      && file.bytes > 0 && file.bytes <= MAX_FILE_BYTES
    if (!validSize || (bytes += file.bytes) > pack.bytes) throw damagedPack()
    const validChecksum = await sha256(file.data) === file.sha256
    signal?.throwIfAborted()
    if (!validChecksum) throw damagedPack()
    // The legacy station digest binds URLs and sizes. The optimized digest
    // additionally binds all pinned source checksums and release references.
    const { url, type, sha256: hash } = file
    files.push({ url, bytes: file.bytes, type, sha256: hash })
  }
  if (bytes !== pack.bytes || await descriptorDigest(legacyPackDescriptor(pack, files)) !== pack.revision) throw damagedPack()
  if (optimized && await descriptorDigest({ id, kind: pack.kind, files, sampleIndex: pack.sampleIndex,
    mediaRevision: pack.mediaRevision, optimizedMedia: references }) !== pack.optimizedRevision) throw damagedPack()
  signal?.throwIfAborted()
  return pack
}
