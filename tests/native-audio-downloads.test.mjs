import test from "node:test"
import assert from "node:assert/strict"
import { createNativeAudioDownloads, readOfflinePackForUpdate } from "../lib/native-audio-downloads.js"
import { readVerifiedOfflinePack, sha256 } from "../lib/offline-media.js"
import { prepareNativeStationSamples } from "../lib/native-station-sample-source.js"

const bytes = new TextEncoder().encode("OggS selected recording")
const url = "https://media.atmoshaper.com/atmosphere/atmoshaper/v1/audio/fixture/opus.ogg"
const item = {
  id: "fixture", title: "Fixture", kind: "ambient",
  concept: { sources: [{ formats: [{
    id: "opus", publicUrl: url, byteSize: bytes.byteLength,
    sha256: await sha256(bytes), contentType: "audio/ogg",
  }] }] },
}

test("Previous Tools rejects a verified incumbent with a matching saved decode failure", async () => {
  let saved, failure
  const store = {
    get: async () => saved,
    put: async pack => { saved = pack },
    getWithDecodeFailure: async () => ({ pack: saved, failure }),
  }
  const downloads = createNativeAudioDownloads({ items: [item], store, report() {}, fetchImpl: async () => new Response(bytes) })
  await downloads.download(item.id, 1)
  assert.equal(await readOfflinePackForUpdate(item.id, store), saved)

  failure = { revision: saved.revision, url: saved.files[0].url, sha256: saved.files[0].sha256 }
  await assert.rejects(readOfflinePackForUpdate(item.id, store), /damaged/)
  failure = { ...failure, revision: "0".repeat(64) }
  assert.equal(await readOfflinePackForUpdate(item.id, store), saved)
  failure = { ...failure, revision: saved.revision, sha256: "0".repeat(64) }
  assert.equal(await readOfflinePackForUpdate(item.id, store), saved)
  failure = { ...failure, url: "https://media.atmoshaper.com/other.ogg", sha256: saved.files[0].sha256 }
  assert.equal(await readOfflinePackForUpdate(item.id, store), saved)
})

test("only explicit download publishes a ready pack, and status detects damage without fetching", async () => {
  let saved, requests = 0
  const store = { get: async () => saved, put: async pack => { saved = pack } }
  const options = { store, items: [item], fetchImpl: async () => { requests++; return new Response(bytes) } }
  const events = []
  const downloads = createNativeAudioDownloads({ ...options, report: event => events.push(event) })
  await downloads.status(item.id, 1)
  assert.equal(events.at(-1).state, "missing")
  assert.equal(requests, 0)
  await downloads.download(item.id, 2)
  assert.equal(events.at(-1).state, "ready")
  assert.equal(requests, 1)
  assert.ok(events.some(event => event.state === "saving" && event.loaded === bytes.byteLength))
  const restarted = createNativeAudioDownloads({ ...options, report: event => events.push(event) })
  await restarted.status(item.id, 3)
  assert.equal(events.at(-1).state, "ready")
  new Uint8Array(saved.files[0].data)[4] ^= 1
  await restarted.status(item.id, 4)
  assert.equal(events.at(-1).state, "damaged")
  assert.equal(requests, 1)
})

test("verified readiness rejects truncated pack metadata even if retained files still match their hashes", async () => {
  let saved
  const secondUrl = url.replace("opus.ogg", "another.opus.ogg")
  const group = { ...item, concept: { sources: [...item.concept.sources, {
    formats: [{ ...item.concept.sources[0].formats[0], publicUrl: secondUrl }],
  }] } }
  const store = { get: async () => saved, put: async pack => { saved = pack } }
  const events = []
  const downloads = createNativeAudioDownloads({
    items: [group], store, report: event => events.push(event), fetchImpl: async () => new Response(bytes),
  })
  await downloads.download(item.id, 1)
  assert.equal(events.at(-1).state, "ready")
  saved.files.pop()
  saved.bytes = bytes.byteLength
  await downloads.status(item.id, 2)
  assert.equal(events.at(-1).state, "damaged")
  await assert.rejects(readVerifiedOfflinePack(item.id, store), /damaged/)
})

test("cancel interrupted file transfer after visible partial byte progress, then retry", async () => {
  let saved, blockTransfer = true
  const received = Promise.withResolvers()
  const release = Promise.withResolvers()
  const store = { get: async () => saved, put: async pack => { saved = pack } }
  const events = []
  const downloads = createNativeAudioDownloads({
    items: [item], store, report: event => events.push(event),
    fetchImpl: async () => !blockTransfer ? new Response(bytes) : new Response(new ReadableStream({
      async start(controller) {
        controller.enqueue(bytes.slice(0, 4))
        received.resolve()
        await release.promise
        controller.enqueue(bytes.slice(4))
        controller.close()
      },
    })),
  })
  const pending = downloads.download(item.id, 1)
  await received.promise
  await new Promise(resolve => setImmediate(resolve))
  const partial = events.some(event => event.state === "saving" && event.loaded === 4 && event.total === bytes.byteLength)
  downloads.cancel()
  release.resolve()
  await pending
  assert.equal(partial, true)
  assert.equal(events.at(-1).state, "cancelled")
  assert.equal(saved, undefined)
  blockTransfer = false
  await downloads.download(item.id, 2)
  assert.equal(events.at(-1).state, "ready")
})

test("a checksum-valid undecodable station can be repaired without publishing another bad replacement", async () => {
  const url = "https://media.atmoshaper.com/atmosphere/generative-fm/fixture/sample.ogg"
  const indexUrl = url.replace("sample.ogg", "sample-index.opus.json")
  const manifestUrl = url.replace("sample.ogg", "manifest.opus.json")
  const station = { id: "station-fixture", kind: "station", station: { runtime: {
    hostedSampleIndexFormatUrls: { opus: indexUrl },
    hostedManifestFormatUrls: { opus: manifestUrl },
    sampleNameGroups: ["instrument"],
  } } }
  const rejected = new TextEncoder().encode("OggS malformed fixture")
  const repaired = new TextEncoder().encode("OggS repaired! fixture")
  assert.equal(rejected.length, repaired.length)
  let pack, failure, incoming = rejected
  const store = {
    get: async () => pack,
    getWithDecodeFailure: async () => ({ pack, failure }),
    put: async value => { pack = value; failure = undefined },
  }
  const events = []
  const decodeReplacement = async data => {
    if (new Uint8Array(data)[5] === rejected[5]) throw new DOMException("Malformed fixture", "EncodingError")
  }
  const downloads = createNativeAudioDownloads({
    items: [station], store, report: event => events.push(event), decodeReplacement,
    fetchImpl: async request => {
      if (request === indexUrl) return Response.json({ instrument: { C4: url } })
      if (request === manifestUrl) return Response.json({ assets: [{ publicUrl: url, sizeBytes: rejected.length }] })
      assert.equal(request, url)
      return new Response(incoming)
    },
  })
  await downloads.download(station.id, 1)
  assert.equal(events.at(-1).state, "ready")
  const original = await readVerifiedOfflinePack(station.id, store)
  const source = await prepareNativeStationSamples(station, store, { isOnline: false })
  failure = source.savedSample(url)
  assert.deepEqual(failure, { url, revision: original.revision, sha256: await sha256(rejected) })
  await downloads.status(station.id, 2)
  assert.equal(events.at(-1).state, "damaged")
  await downloads.download(station.id, 3)
  assert.equal(events.at(-1).state, "damaged")
  assert.equal(pack, original)

  incoming = repaired
  await downloads.download(station.id, 4)
  assert.equal(events.at(-1).state, "ready")
  const fixed = await readVerifiedOfflinePack(station.id, store)
  assert.equal(fixed.revision, original.revision)
  assert.equal(fixed.files[0].sha256, await sha256(repaired))
  failure = source.savedSample(url)
  await downloads.status(station.id, 5)
  assert.equal(events.at(-1).state, "ready", "a late failure for old bytes must not block a corrected pack")
})

// A staged successor keeps the same generator identity and Opus delivery but
// pins the complete metadata and sample hashes before any replacement begins.
async function stationUpdateFixture() {
  const base = "https://media.atmoshaper.com/atmosphere/generative-fm/fixture/"
  const original = new TextEncoder().encode("OggS earlier station")
  const updated = new TextEncoder().encode("OggS optimized station")
  const legacyUrl = base + "legacy.ogg", updatedUrl = base + "v2/optimized.ogg"
  const legacyIndex = JSON.stringify({ instrument: { C4: legacyUrl } })
  const legacyManifest = JSON.stringify({ assets: [{ publicUrl: legacyUrl, sizeBytes: original.length }] })
  const index = JSON.stringify({ instrument: { C4: updatedUrl } })
  const manifest = JSON.stringify({ assets: [{ publicUrl: updatedUrl, sizeBytes: updated.length, sha256: await sha256(updated) }] })
  const legacy = { id: "same-station", kind: "station", station: { runtime: {
    hostedSampleIndexFormatUrls: { opus: base + "index.json" },
    hostedManifestFormatUrls: { opus: base + "manifest.json" },
    sampleNameGroups: ["instrument"],
  } } }
  const successor = { ...legacy, station: { runtime: { ...legacy.station.runtime, optimizedOfflineMedia: {
    revision: 2,
    sampleIndex: { url: base + "v2/index.json", sha256: await sha256(new TextEncoder().encode(index)) },
    manifest: { url: base + "v2/manifest.json", sha256: await sha256(new TextEncoder().encode(manifest)) },
  } } } }
  const media = new Map([[base + "index.json", legacyIndex], [base + "manifest.json", legacyManifest], [legacyUrl, original],
    [base + "v2/index.json", index], [base + "v2/manifest.json", manifest], [updatedUrl, updated]])
  return { legacy, successor, media, legacyUrl, updatedUrl, original, updated }
}

test("a saved station offers an explicit optimized update and switches only after verified commit", async () => {
  const fixture = await stationUpdateFixture()
  let saved, requests = 0
  const events = []
  const store = { get: async () => saved, put: async pack => { saved = pack },
    replace: async (pack, expected) => { assert.equal(saved !== undefined, expected.present); assert.equal(saved?.revision, expected.revision); saved = pack } }
  const create = item => createNativeAudioDownloads({ items: [item], store, report: event => events.push(event),
    decodeReplacement: async () => {}, fetchImpl: async url => { requests++; return new Response(fixture.media.get(url)) } })
  await create(fixture.legacy).download(fixture.legacy.id, 1)
  const prior = await readVerifiedOfflinePack(fixture.legacy.id, store)
  assert.equal(prior.version, 1)
  const downloads = create(fixture.successor)
  await downloads.status(fixture.successor.id, 2)
  assert.equal(events.at(-1).state, "ready")
  assert.equal(events.at(-1).updateAvailable, true)
  assert.equal(requests, 3, "checking an installed station never fetches or modifies its media")
  await downloads.download(fixture.successor.id, 3)
  assert.equal(saved, prior, "a normal save cannot replace verified station bytes")
  const oldSource = await prepareNativeStationSamples(fixture.successor, store, { isOnline: false })
  assert.deepEqual(new Uint8Array(await oldSource.read(fixture.legacyUrl)), fixture.original)
  await downloads.update(fixture.successor.id, 4)
  assert.equal(events.at(-1).state, "ready")
  assert.equal(events.at(-1).updateAvailable, false)
  assert.notEqual(saved.revision, prior.revision)
  assert.equal(saved.version, 1, "the previous APK can still read the legacy container and digest")
  assert.match(saved.optimizedRevision, /^[a-f0-9]{64}$/)
  assert.equal(saved.mediaRevision, 2)
  const restarted = create(fixture.successor)
  await restarted.status(fixture.successor.id, 5)
  assert.equal(events.at(-1).state, "ready")
  const replacement = await prepareNativeStationSamples(fixture.successor, store, { isOnline: false })
  assert.deepEqual(new Uint8Array(await replacement.read(fixture.updatedUrl)), fixture.updated)
  assert.equal(replacement.has(fixture.legacyUrl), false)
  await create(fixture.legacy).status(fixture.successor.id, 6)
  assert.equal(events.at(-1).state, "ready", "catalog rollback retains an already committed optimized pack")
  assert.equal(events.at(-1).updateAvailable, false)
  fixture.successor.station.runtime.optimizedOfflineMedia.revision = 1
  const downgraded = create(fixture.successor)
  await downgraded.status(fixture.successor.id, 7)
  assert.equal(events.at(-1).updateAvailable, false, "an older release may not replace a newer verified pack")
  await downgraded.update(fixture.successor.id, 8)
  assert.equal(events.at(-1).state, "ready")
})

test("cancelled and rejected optimized replacements leave the complete prior station ready and retryable", async () => {
  const fixture = await stationUpdateFixture()
  let saved, mode = "normal", candidateRequests = 0
  const events = []
  const entered = Promise.withResolvers()
  const store = {
    get: async () => saved, put: async pack => { saved = pack },
    async replace(pack, expected) {
      assert.equal(saved !== undefined, expected.present)
      assert.equal(saved?.revision, expected.revision)
      if (mode === "quota") throw new DOMException("fixture write failure", "QuotaExceededError")
      saved = pack
    },
  }
  const fetchImpl = async (url, options) => {
    if (url === fixture.successor.station.runtime.optimizedOfflineMedia.manifest.url && mode === "manifest") {
      return new Response("{}")
    }
    if (url === fixture.updatedUrl) {
      candidateRequests++
      if (mode === "sample") return new Response(fixture.updated.map((byte, index) => index === 5 ? byte ^ 1 : byte))
      if (mode === "interrupted") return new Response("unexpected service failure", { status: 503 })
      if (mode === "cancel") {
        entered.resolve()
        return new Promise((_, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true }))
      }
    }
    return new Response(fixture.media.get(url))
  }
  const create = item => createNativeAudioDownloads({ items: [item], store, report: event => events.push(event), fetchImpl,
    decodeReplacement: async () => { if (mode === "decoder") throw new Error("Unsupported Opus fixture") } })
  await create(fixture.legacy).download(fixture.legacy.id, 1)
  const original = await readVerifiedOfflinePack(fixture.legacy.id, store)
  const downloads = create(fixture.successor)
  for (const failure of ["manifest", "sample", "decoder", "interrupted", "quota", "cancel"]) {
    mode = failure
    const operation = downloads.update(fixture.successor.id, 2)
    if (failure === "cancel") { await entered.promise; downloads.cancel() }
    await operation
    const expectedState = failure === "cancel" ? "cancelled" : failure === "quota" ? "storage-error" : "download-error"
    assert.equal(events.at(-1).state, expectedState, failure)
    assert.equal(events.at(-1).savedReady, true, failure)
    assert.equal(events.at(-1).updateAvailable, true, failure)
    assert.equal(await readVerifiedOfflinePack(fixture.successor.id, store), original, failure)
    const offline = await prepareNativeStationSamples(fixture.successor, store, { isOnline: false })
    assert.deepEqual(new Uint8Array(await offline.read(fixture.legacyUrl)), fixture.original)
  }
  assert.equal(candidateRequests, 5, "a rejected metadata pin never reaches audio transfer")
  mode = "normal"
  await downloads.update(fixture.successor.id, 3)
  assert.equal(events.at(-1).state, "ready")
  assert.equal(events.at(-1).updateAvailable, false)
  // Ordinary repair of an already optimized pack uses its matching release.
  const optimizedProof = saved.optimizedRevision
  new Uint8Array(saved.files[0].data)[5] ^= 1
  await downloads.download(fixture.successor.id, 4)
  assert.equal(events.at(-1).state, "ready")
  assert.equal(saved.optimizedRevision, optimizedProof)
  assert.equal(saved.mediaRevision, 2)
})

test("optimized identity corruption and a missing committed pack fail closed, including online Play", async () => {
  const fixture = await stationUpdateFixture()
  let saved, metadata
  const events = []
  const store = { get: async () => saved, getWithDecodeFailure: async () => ({ pack: saved, metadata }),
    async put(pack) { saved = pack; metadata = { revision: pack.revision, mediaRevision: pack.mediaRevision, optimizedRevision: pack.optimizedRevision } },
    async replace(pack) { await this.put(pack) } }
  const downloads = createNativeAudioDownloads({ items: [fixture.successor], store, report: event => events.push(event),
    decodeReplacement: async () => {}, fetchImpl: async url => new Response(fixture.media.get(url)) })
  await downloads.download(fixture.successor.id, 1)
  await downloads.update(fixture.successor.id, 2)
  assert.equal(events.at(-1).state, "ready")
  assert.equal(saved.mediaRevision, 2)
  const committed = saved
  // Even with byte-perfect files, altered or stripped release proof may never
  // downgrade an optimized pack to ordinary legacy validation.
  for (const change of [
    pack => { pack.mediaRevision++ },
    pack => { pack.optimizedMedia.manifest.sha256 = "0".repeat(64) },
    pack => { delete pack.mediaRevision; delete pack.optimizedMedia; delete pack.optimizedRevision },
    pack => {
      pack.files[0].data = fixture.updated.map((byte, index) => index === 5 ? byte ^ 1 : byte).buffer
      return sha256(pack.files[0].data).then(hash => { pack.files[0].sha256 = hash })
    },
  ]) {
    saved = structuredClone(committed)
    await change(saved)
    await downloads.status(fixture.successor.id, 2)
    assert.equal(events.at(-1).state, "damaged")
    await assert.rejects(prepareNativeStationSamples(fixture.successor, store, { isOnline: true,
      fetchImpl: async () => assert.fail("Damaged local pack triggered network playback") }), /damaged/)
  }
  saved = undefined
  await downloads.status(fixture.successor.id, 3)
  assert.equal(events.at(-1).state, "damaged")
  await assert.rejects(prepareNativeStationSamples(fixture.successor, store, { isOnline: true,
    fetchImpl: async () => assert.fail("Incomplete local storage triggered network playback") }), /damaged/)
})

test("an independent update reports a failed metadata request promptly and aborts its held sibling", async () => {
  const fixture = await stationUpdateFixture()
  let saved, blocked = false, siblingSignal
  const siblingRelease = Promise.withResolvers()
  const events = []
  const store = { get: async () => saved, put: async pack => { saved = pack },
    replace: async (pack, expected) => { assert.equal(saved?.revision, expected.revision); saved = pack } }
  const fetchImpl = async (url, options) => {
    if (blocked && url === fixture.successor.station.runtime.optimizedOfflineMedia.sampleIndex.url) {
      return new Response('missing metadata', { status: 503 })
    }
    if (blocked && url === fixture.successor.station.runtime.optimizedOfflineMedia.manifest.url) {
      siblingSignal = options.signal
      await siblingRelease.promise // A non-cooperative response must not trap the download UI.
    }
    return new Response(fixture.media.get(url))
  }
  const create = item => createNativeAudioDownloads({ items: [item], store, report: event => events.push(event), fetchImpl,
    decodeReplacement: async () => {} })
  await create(fixture.legacy).download(fixture.legacy.id, 1)
  const original = saved
  const downloads = create(fixture.successor)
  blocked = true
  const updating = downloads.update(fixture.successor.id, 2)
  let timeout
  try {
    const completed = await Promise.race([updating.then(() => true), new Promise(resolve => { timeout = setTimeout(() => resolve(false), 1000) })])
    assert.equal(completed, true, 'a failed independent download must release its dialog without waiting for the sibling')
    assert.equal(siblingSignal.aborted, true)
    assert.equal(events.at(-1).state, 'download-error')
    assert.equal(saved, original)
    blocked = false
    await downloads.update(fixture.successor.id, 3)
    assert.equal(events.at(-1).state, 'ready')
  } finally {
    clearTimeout(timeout); siblingRelease.resolve(); await updating
  }
})

test("first Save and legacy repair use the legacy source even when the successor is unavailable", async () => {
  const fixture = await stationUpdateFixture()
  const events = [], requests = []
  let saved
  const store = { get: async () => saved, put: async pack => { saved = pack },
    replace: async pack => { saved = pack } }
  const downloads = createNativeAudioDownloads({
    items: [fixture.successor], store, report: event => events.push(event),
    decodeReplacement: async () => { throw new Error("Successor cannot decode") },
    fetchImpl: async url => { requests.push(url); return url.includes("/v2/") ? new Response("Unavailable", { status: 503 }) : new Response(fixture.media.get(url)) },
  })
  await downloads.download(fixture.successor.id, 1)
  assert.equal(events.at(-1).state, "ready")
  assert.equal(events.at(-1).updateAvailable, true)
  assert.equal(saved.mediaRevision, undefined)
  new Uint8Array(saved.files[0].data)[5] ^= 1
  await downloads.download(fixture.successor.id, 2)
  assert.equal(events.at(-1).state, "ready")
  assert.equal(saved.mediaRevision, undefined)
  assert.equal(requests.length, 6)
  assert.ok(requests.every(url => !url.includes("/v2/")))
})

test("unusable successor URLs cannot offer an update or admit an unsupported sample", async () => {
  const fixture = await stationUpdateFixture()
  const events = [], requests = []
  let saved
  const store = { get: async () => saved, put: async pack => { saved = pack },
    replace: async pack => { saved = pack } }
  const downloads = createNativeAudioDownloads({
    items: [fixture.successor], store, report: event => events.push(event),
    decodeReplacement: async () => {},
    fetchImpl: async url => { requests.push(url); return new Response(fixture.media.get(url)) },
  })
  const release = fixture.successor.station.runtime.optimizedOfflineMedia
  const originalIndex = release.sampleIndex.url
  release.sampleIndex.url = originalIndex.replace(".json", ".txt")
  await downloads.download(fixture.successor.id, 1)
  assert.equal(events.at(-1).state, "ready")
  assert.equal(events.at(-1).updateAvailable, false)
  for (const unsupported of [originalIndex.replace(".json", ".ogg"), originalIndex.replace("index", "index..broken")]) {
    release.sampleIndex.url = unsupported
    await downloads.status(fixture.successor.id, 2)
    assert.equal(events.at(-1).updateAvailable, false)
  }
  release.sampleIndex.url = originalIndex
  const unusable = fixture.updatedUrl.replace(".ogg", ".mp3")
  const index = JSON.stringify({ instrument: { C4: unusable } })
  const manifest = JSON.stringify({ assets: [{ publicUrl: unusable, sizeBytes: fixture.updated.length, sha256: await sha256(fixture.updated) }] })
  release.sampleIndex.sha256 = await sha256(new TextEncoder().encode(index))
  release.manifest.sha256 = await sha256(new TextEncoder().encode(manifest))
  fixture.media.set(originalIndex, index)
  fixture.media.set(release.manifest.url, manifest)
  fixture.media.set(unusable, fixture.updated)
  await downloads.update(fixture.successor.id, 3)
  assert.equal(events.at(-1).state, "download-error")
  assert.equal(events.at(-1).savedReady, true)
  assert.ok(!requests.includes(unusable), "descriptor closure rejects unsupported sample before transfer")
})

test("cancel releases the update dialog during a held decode and retries cannot overlap decoder work", async () => {
  const fixture = await stationUpdateFixture()
  const events = [], entered = Promise.withResolvers(), release = Promise.withResolvers()
  let saved, decodes = 0
  const store = { get: async () => saved, put: async pack => { saved = pack },
    replace: async pack => { saved = pack } }
  const downloads = createNativeAudioDownloads({
    items: [fixture.successor], store, report: event => events.push(event),
    decodeReplacement: async () => { if (++decodes === 1) { entered.resolve(); await release.promise } },
    fetchImpl: async url => new Response(fixture.media.get(url)),
  })
  await createNativeAudioDownloads({ items: [fixture.legacy], store, report: event => events.push(event), fetchImpl: async url => new Response(fixture.media.get(url)) }).download(fixture.legacy.id, 1)
  const prior = saved
  const updating = downloads.update(fixture.successor.id, 2)
  await entered.promise
  const promptly = async operation => {
    let timeout
    try {
      assert.equal(await Promise.race([operation.then(() => true), new Promise(resolve => { timeout = setTimeout(() => resolve(false), 500) })]), true)
    } finally { clearTimeout(timeout) }
  }
  try {
    downloads.cancel()
    await promptly(updating)
    assert.equal(events.at(-1).state, "cancelled")
    assert.equal(events.at(-1).savedReady, true)
    assert.equal(saved, prior)
    const retry = downloads.update(fixture.successor.id, 3)
    await new Promise(resolve => setTimeout(resolve, 25))
    assert.equal(decodes, 1)
    downloads.cancel()
    await promptly(retry)
    assert.equal(events.at(-1).state, "cancelled")
    assert.equal(saved, prior)
    const successful = downloads.update(fixture.successor.id, 4)
    release.resolve()
    await successful
    assert.equal(decodes, 2)
    assert.equal(events.at(-1).state, "ready")
    assert.equal(saved.mediaRevision, 2)
  } finally { release.resolve(); await updating }
})
