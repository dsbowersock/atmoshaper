import test from "node:test"
import assert from "node:assert/strict"
import { prepareNativeStationSamples } from "../lib/native-station-sample-source.js"
import { downloadOfflinePack, readOfflineMediaAsset, sha256 } from "../lib/offline-media.js"

test("station Play requests metadata first, then only the samples used by the generator", async () => {
  const base = "https://media.atmoshaper.com/atmosphere/generative-fm/test/"
  const first = base + "one.ogg"
  const second = base + "two.ogg"
  const bytes = "OggS test"
  const calls = []
  const phases = []
  let failedOnce = false
  const source = await prepareNativeStationSamples({
    id: "station", kind: "station", station: { runtime: {
      hostedSampleIndexFormatUrls: { opus: base + "sample-index.opus.json" },
      hostedManifestFormatUrls: { opus: base + "manifest.opus.json" },
      sampleNameGroups: ["piano"],
    } },
  }, { get: async () => undefined }, {
    isOnline: true,
    observe(phase) { return bytes => phases.push({ phase, bytes }) },
    fetchImpl: async url => {
      calls.push(url)
      if (url.endsWith("sample-index.opus.json")) return Response.json({ piano: { C4: first, D4: second } })
      if (url.endsWith("manifest.opus.json")) {
        return Response.json({ assets: [first, second].map(publicUrl => ({ publicUrl, sizeBytes: bytes.length })) })
      }
      if (url === second && !failedOnce) {
        failedOnce = true
        return new Response("OggS")
      }
      return new Response(bytes)
    },
  })
  assert.deepEqual(calls, [base + "sample-index.opus.json", base + "manifest.opus.json"])
  assert.equal(source.cacheIdentity(first), undefined, "connected reuse requires freshly hashed bytes")
  const [a, b] = await Promise.all([source.read(first), source.read(first)])
  assert.equal(new TextDecoder().decode(a), bytes)
  assert.deepEqual(a, b)
  assert.match(source.cacheIdentity(first), new RegExp(await sha256(a)))
  assert.deepEqual(calls, [base + "sample-index.opus.json", base + "manifest.opus.json", first])
  assert.deepEqual(phases.map(entry => entry.phase).sort(), ["index", "manifest", "pack-store", "sample-fetch", "sample-hash"])
  assert.equal(phases.find(entry => entry.phase === "sample-fetch").bytes, bytes.length)
  await assert.rejects(source.read(second), /incomplete/)
  assert.equal(source.cacheIdentity(second), undefined, "failed bytes cannot authorize reuse")
  assert.equal(new TextDecoder().decode(await source.read(second)), bytes)
  assert.equal(calls.filter(url => url === second).length, 2)
})

test("Play coalesces the same sample, bounds concurrent reads and aborts only admitted work", async () => {
  const base = "https://media.atmoshaper.com/atmosphere/generative-fm/test/"
  const urls = ["one", "two", "three"].map(name => base + name + ".ogg")
  const bytes = "OggS test"
  const controller = new AbortController()
  const admitted = Promise.withResolvers()
  const response = Promise.withResolvers()
  const samples = []
  const source = await prepareNativeStationSamples({
    id: "station", kind: "station", station: { runtime: {
      hostedSampleIndexFormatUrls: { opus: base + "sample-index.opus.json" },
      hostedManifestFormatUrls: { opus: base + "manifest.opus.json" },
      sampleNameGroups: ["piano"],
    } },
  }, { get: async () => undefined }, {
    isOnline: true,
    signal: controller.signal,
    fetchImpl: async url => {
      if (url.endsWith("sample-index.opus.json")) return Response.json({ piano: { C4: urls[0], D4: urls[1], E4: urls[2] } })
      if (url.endsWith("manifest.opus.json")) {
        return Response.json({ assets: urls.map(publicUrl => ({ publicUrl, sizeBytes: bytes.length })) })
      }
      samples.push(url)
      if (samples.length === 2) admitted.resolve()
      return response.promise.then(() => new Response(bytes))
    },
  })
  const results = [source.read(urls[0]), source.read(urls[0]), source.read(urls[1]), source.read(urls[2])]
    .map(read => assert.rejects(read, { name: "AbortError" }))
  // Fail promptly if the implementation is still serial.
  const deadline = setTimeout(() => admitted.reject(new Error("Two payloads were never admitted")), 2000)
  try {
    await admitted.promise
    assert.deepEqual(samples, urls.slice(0, 2))
    controller.abort()
    await results[3]
    assert.deepEqual(samples, urls.slice(0, 2))
  } finally {
    clearTimeout(deadline)
    controller.abort()
    response.resolve()
    await Promise.all(results)
  }
  assert.deepEqual(samples, urls.slice(0, 2))
})

test("verified saved cache identity is available only after the full pack verifies, including when online", async () => {
  const base = "https://media.atmoshaper.com/atmosphere/generative-fm/test/"
  const url = base + "one.ogg"
  const bytes = "OggS verified"
  const item = { id: "station", kind: "station", station: { runtime: {
    hostedSampleIndexFormatUrls: { opus: base + "sample-index.opus.json" },
    hostedManifestFormatUrls: { opus: base + "manifest.opus.json" },
    sampleNameGroups: ["piano"],
  } } }
  let saved
  const store = { get: async () => saved, put: async pack => { saved = pack } }
  const fetchImpl = async request => {
    if (request.endsWith("sample-index.opus.json")) return Response.json({ piano: { C4: url } })
    if (request.endsWith("manifest.opus.json")) return Response.json({ assets: [{ publicUrl: url, sizeBytes: bytes.length }] })
    return new Response(bytes)
  }
  await downloadOfflinePack(item, store, { fetchImpl })
  const offline = await prepareNativeStationSamples(item, store, { isOnline: false })
  const online = await prepareNativeStationSamples(item, store, { isOnline: true,
    fetchImpl() { assert.fail("A verified saved pack has priority") } })
  const key = offline.cacheIdentity(url)
  assert.equal(online.cacheIdentity(url), key)
  assert.ok(key.includes(saved.revision) && key.includes(saved.files[0].sha256))
  const failure = { revision: saved.revision, url, sha256: saved.files[0].sha256 }
  const flagged = await prepareNativeStationSamples(item, { ...store,
    getWithDecodeFailure: async () => ({ pack: saved, failure }) }, { isOnline: false })
  assert.equal(flagged.cacheIdentity(url), undefined, "a matching unreadable marker requires an actual decode retry")
  const repaired = await prepareNativeStationSamples(item, { ...store,
    getWithDecodeFailure: async () => ({ pack: saved, failure: { ...failure, sha256: "obsolete" } }) }, { isOnline: false })
  assert.equal(repaired.cacheIdentity(url), key, "a marker for old bytes cannot invalidate a replacement")
  new Uint8Array(saved.files[0].data)[4] ^= 1
  await assert.rejects(prepareNativeStationSamples(item, store, { isOnline: true,
    fetchImpl() { assert.fail("Damaged saved data must never fall back to the network") } }), /damaged/)
})

test("preparation byte admission lets an exceptional large sample finish alone", async () => {
  const { createNativePreparationQueue } = await import("../lib/native-station-preparation.js")
  const queue = createNativePreparationQueue(2, 10)
  const gate = Promise.withResolvers()
  const started = []
  const large = queue.run(async () => { started.push("large"); await gate.promise }, 11)
  const next = queue.run(async () => { started.push("small") }, 1)
  assert.deepEqual(started, ["large"])
  gate.resolve()
  await Promise.all([large, next])
  assert.deepEqual(started, ["large", "small"])
  assert.deepEqual(queue.snapshot(), { active: 0, activeBytes: 0, peakActive: 1, peakBytes: 11, pending: 0 })
})

test("retained source PCM has bounded entries, bytes, and context lifetime", async () => {
  const { createNativeDecodedSampleCache } = await import("../lib/native-station-preparation.js")
  function buffer(value, length = 4) {
    const channel = new Float32Array(length).fill(value)
    return {
      length, numberOfChannels: 1, sampleRate: 48_000,
      getChannelData: () => channel,
      copyToChannel: data => channel.set(data),
    }
  }
  const raw = { createBuffer: (_channels, length) => buffer(0, length) }
  const cache = createNativeDecodedSampleCache(16, 2)
  cache.put(raw, "first", "station-a", buffer(1))
  cache.put(raw, "second", "station-a", buffer(2))
  assert.equal(cache.get(raw, "second", "station-a"), undefined, "a large same-station scan has bounded retention")
  const first = cache.get(raw, "first", "station-a")
  first.getChannelData(0)[0] = 99
  assert.equal(cache.get(raw, "first", "station-a").getChannelData(0)[0], 1)
  cache.put(raw, "other", "station-b", buffer(3))
  assert.equal(cache.get(raw, "first", "station-b"), undefined)
  assert.deepEqual(cache.snapshot(), { retainedBytes: 16, peakBytes: 16, entries: 1, maxBytes: 16 })
  assert.equal(cache.get({ ...raw }, "other", "station-b"), undefined)
  assert.equal(cache.snapshot().retainedBytes, 0)
})

test("a failed metadata request cannot release preparation before the concurrent sibling settles", async () => {
  const base = "https://media.atmoshaper.com/atmosphere/generative-fm/test/"
  const heldIndex = Promise.withResolvers()
  const queue = (await import("../lib/native-station-preparation.js")).createNativePreparationQueue(1)
  const item = { id: "station", kind: "station", station: { runtime: {
    hostedSampleIndexFormatUrls: { opus: base + "sample-index.opus.json" },
    hostedManifestFormatUrls: { opus: base + "manifest.opus.json" },
    sampleNameGroups: ["piano"],
  } } }
  let started = 0
  const failure = new Error("Manifest unavailable")
  const prepare = () => queue.run(() => prepareNativeStationSamples(item, { get: async () => undefined }, {
    isOnline: true,
    fetchImpl: async url => {
      if (url.endsWith("sample-index.opus.json")) {
        started++
        await heldIndex.promise
        return Response.json({ piano: { C4: base + "one.ogg" } })
      }
      throw failure
    },
  }), 0)
  const attempts = [prepare(), prepare(), prepare()].map(value => assert.rejects(value, error => error === failure))
  try {
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(started, 1, "failed paired requests must keep shared metadata admission until their sibling settles")
    assert.equal(queue.snapshot().active, 1)
  } finally {
    heldIndex.resolve()
    await Promise.all(attempts)
  }
  assert.equal(started, 3)
  assert.equal(queue.snapshot().peakActive, 1)
})

test("an early media rejection closes its streaming response before releasing admission", async () => {
  const { createNativePreparationQueue } = await import("../lib/native-station-preparation.js")
  const queue = createNativePreparationQueue(1)
  const closed = Promise.withResolvers()
  let canceled = false, followingStarted = false
  const file = { url: "https://media.atmoshaper.com/atmosphere/generative-fm/test/sample.ogg", bytes: 4 }
  const response = new Response(new ReadableStream({
    async cancel() { canceled = true; await closed.promise },
  }), { headers: { "Content-Length": "5" } })
  const rejected = assert.rejects(queue.run(() => readOfflineMediaAsset(file, {
    fetchImpl: async () => response,
  }), file.bytes), /exceeds its size limit/)
  const following = queue.run(async () => { followingStarted = true }, 1)
  try {
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(canceled, true, "an intercepted live stream must be closed on early rejection")
    assert.equal(followingStarted, false, "admission remains held until body cancellation settles")
  } finally {
    closed.resolve()
    await Promise.all([rejected, following])
  }
  assert.equal(followingStarted, true)
  let failedCancellation = false
  const failedResponse = new Response(new ReadableStream({
    cancel() { failedCancellation = true; throw new Error("close failed") },
  }), { status: 503 })
  await assert.rejects(readOfflineMediaAsset(file, { fetchImpl: async () => failedResponse }), /Audio download failed/)
  assert.equal(failedCancellation, true, "the original HTTP failure survives a failed close")
})

test("abort cancels a blocked media body and retains its permit until cancellation settles", async () => {
  const { createNativePreparationQueue } = await import("../lib/native-station-preparation.js")
  const queue = createNativePreparationQueue(1)
  const controller = new AbortController()
  const entered = Promise.withResolvers(), canceled = Promise.withResolvers(), closed = Promise.withResolvers()
  let followingStarted = false
  const file = { url: "https://media.atmoshaper.com/atmosphere/generative-fm/fixture/sample.ogg", bytes: 4 }
  const response = new Response(new ReadableStream({
    pull() { entered.resolve() },
    async cancel() { canceled.resolve(); await closed.promise },
  }))
  const rejected = assert.rejects(queue.run(() => readOfflineMediaAsset(file, {
    signal: controller.signal, fetchImpl: async () => response,
  }), file.bytes, controller.signal), { name: "AbortError" })
  const following = queue.run(async () => { followingStarted = true }, 1)
  try {
    await entered.promise
    controller.abort()
    await canceled.promise
    assert.equal(queue.snapshot().active, 1)
    assert.equal(followingStarted, false)
  } finally {
    closed.resolve()
    await Promise.all([rejected, following])
  }
  assert.equal(followingStarted, true)
})
