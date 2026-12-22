import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { runInNewContext } from "node:vm"
import ts from "typescript"
import * as sampleIndexHelpers from "../lib/atmosphere/generative-fm-sample-index.js"
import * as payloadPrewarmer from "../lib/atmosphere/generative-fm-payload-prewarm.js"
import * as providerHelpers from "../lib/atmosphere/generative-fm-provider.js"

const legacy = "https://media.massagelab.app"
const branded = "https://media.atmoshaper.com"
const { fetchGenerativeFmSampleIndex, resolveGenerativeFmMediaOrigin, resolveGenerativeFmSampleUrl } = sampleIndexHelpers

const sampleIndex = {
  rendered: [legacy + "/samples/C%234.opus?version=one#segment", legacy + "/samples/E4.opus"],
  source: { C4: legacy + "/samples/source-C4.opus" },
  pad: { G3: legacy + "/samples/pad-G3.opus" },
}
const sampleGroups = [["rendered", "source"], "pad"]

test("unset and explicit rollback bindings preserve the original index and literal URLs", async () => {
  for (const mediaOrigin of [undefined, "", legacy]) {
    const requested = []
    const result = await fetchGenerativeFmSampleIndex({
      sampleIndexUrl: legacy + "/index.json",
      sampleGroups, mediaOrigin,
      fetchImpl: async (url) => {
        requested.push(url)
        return { ok: true, json: async () => sampleIndex }
      },
    })
    assert.equal(result, sampleIndex)
    assert.deepEqual(requested, [legacy + "/index.json"])
  }
})

test("opt-in maps the index and every supported collection without mutating metadata or keys", async () => {
  const requested = []
  const input = {
    ...structuredClone(sampleIndex),
    direct: legacy + "/samples/direct.mp3",
    cached: ["relative.wav", "/local/sample.opus", "https://other.example/sample.opus"],
  }
  const original = structuredClone(input)
  const result = await fetchGenerativeFmSampleIndex({
    sampleIndexUrl: legacy + "/catalog/primary%20index.json?revision=old#index",
    sampleGroups, mediaOrigin: branded, cacheMode: "reload",
    fetchImpl: async (url, init) => {
      requested.push({ url, init })
      return { ok: true, json: async () => input }
    },
  })
  assert.deepEqual(input, original)
  assert.deepEqual(Object.keys(result), Object.keys(input))
  assert.deepEqual(Object.keys(result.pad), ["G3"])
  assert.deepEqual(result.rendered, [
    branded + "/samples/C%234.opus?version=one#segment",
    branded + "/samples/E4.opus",
  ])
  assert.equal(result.source.C4, branded + "/samples/source-C4.opus")
  assert.equal(result.pad.G3, branded + "/samples/pad-G3.opus")
  assert.equal(result.direct, branded + "/samples/direct.mp3")
  assert.deepEqual(result.cached, input.cached)
  assert.equal(requested[0].url, branded + "/catalog/primary%20index.json?revision=old#index")
  assert.equal(requested[0].init.cache, "reload")
  assert.equal(requested[0].init.headers.Accept, "application/json")
})

test("origin rebinding is exact, idempotent and preserves compatibility paths", () => {
  for (const url of [
    branded + "/already.opus", "https://media.massagelab.app.evil.example/a",
    "https://media.massagelab.app@other.example/a", "http://media.massagelab.app/a",
    "//media.massagelab.app/a", "cached.wav", "/local/a", "https://other.example/a",
  ]) {
    assert.equal(resolveGenerativeFmSampleUrl(url, branded), url)
  }
  const original = legacy + "/stable//prefix/%2Fname.opus?x=one&x=two#part"
  const rebound = resolveGenerativeFmSampleUrl(original, branded)
  assert.equal(rebound, branded + original.slice(legacy.length))
  assert.equal(resolveGenerativeFmSampleUrl(rebound, branded), rebound)
})

test("misconfigured bindings stop before any index request", async () => {
  let requests = 0
  for (const mediaOrigin of [
    "http://media.atmoshaper.com", branded + "/", branded + "/path",
    branded + "?key=example", branded + "#fragment", "https://user@media.atmoshaper.com",
    "https://other.example", " " + branded, branded + ":443",
  ]) {
    assert.throws(() => resolveGenerativeFmMediaOrigin(mediaOrigin), /media origin/)
    await assert.rejects(fetchGenerativeFmSampleIndex({
      sampleIndexUrl: legacy + "/index.json", sampleGroups, mediaOrigin,
      fetchImpl: async () => { requests += 1; throw new Error("must not fetch") },
    }), /media origin/)
  }
  assert.equal(requests, 0)
})

test("a branded HTTP or invalid instrument response fails without retrying the old host", async () => {
  const requested = []
  await assert.rejects(fetchGenerativeFmSampleIndex({
    sampleIndexUrl: legacy + "/index.json", sampleGroups, mediaOrigin: branded,
    fetchImpl: async (url) => {
      requested.push(url)
      return { ok: false, status: 404 }
    },
  }), /HTTP 404 for https:\/\/media\.atmoshaper\.com\/index\.json/)
  await assert.rejects(fetchGenerativeFmSampleIndex({
    sampleIndexUrl: legacy + "/index.json", sampleGroups, mediaOrigin: branded,
    fetchImpl: async (url) => {
      requested.push(url)
      return { ok: true, json: async () => ({ rendered: [] }) }
    },
  }), /missing required instruments/)
  assert.deepEqual(requested, [branded + "/index.json", branded + "/index.json"])
})

test("mapped metadata reaches bounded playback provider requests in the same fallback order", async () => {
  const mapped = await fetchGenerativeFmSampleIndex({
    sampleIndexUrl: legacy + "/index.json", sampleGroups, mediaOrigin: branded,
    fetchImpl: async () => ({ ok: true, json: async () => structuredClone(sampleIndex) }),
  })
  const urls = sampleIndexHelpers.selectGenerativeFmSampleWarmupUrls({ sampleIndex: mapped, sampleGroups })
  const batches = []
  const provider = providerHelpers.createBoundedGenerativeFmWebProvider({
    maxBatchSize: 2,
    provider: { request: async (_context, batch) => {
      batches.push([...batch])
      return batch.map((url) => ({ url }))
    } },
  })
  const context = {}
  const buffers = await provider.request(context, urls)
  assert.deepEqual(batches, [
    [branded + "/samples/C%234.opus?version=one#segment"],
    [branded + "/samples/E4.opus"],
    [branded + "/samples/pad-G3.opus"],
  ])
  assert.deepEqual(buffers.map((buffer) => buffer.url), urls)
  await provider.request(context, urls)
  assert.equal(batches.length, 3)
})

/**
 * Runs the actual TypeScript runtime with only audio modules, piece loading and
 * network dependencies replaced. No Tone graph, application, server or provider
 * starts. Origin changes share the same runtime instance to exercise both caches.
 */
function loadRuntime({ origin, indexUrl = legacy + "/index.opus.json", formats = true, fetchStatus = 200, sampleIndexOverride = sampleIndex, playback } = {}) {
  const requests = []
  const env = { NEXT_PUBLIC_GENERATIVE_FM_MEDIA_ORIGIN: origin }
  const fakeFetch = async (url, init) => {
    requests.push({ url, init })
    return { ok: fetchStatus === 200, status: fetchStatus,
      json: async () => structuredClone(sampleIndexOverride), arrayBuffer: async () => new ArrayBuffer(0) }
  }
  const exports = {}
  const require = (name) => {
    if (name === "./generative-fm-sample-index") return {
      ...sampleIndexHelpers,
      fetchGenerativeFmSampleIndex: (args) => fetchGenerativeFmSampleIndex({ ...args, fetchImpl: fakeFetch }),
    }
    if (name === "./generative-fm-provider") return providerHelpers
    if (name === "./generative-fm-payload-prewarm.js") return payloadPrewarmer
    if (name === "./generative-fm-piece-loader") return {
      loadGenerativeFmPieceModule: async () => playback?.piece ?? (() => {}),
      prepareGenerativeFmPlayback: async ({ prepareRuntime }) => {
        await playback?.preparation
        const prepared = await prepareRuntime()
        return { prepared, preparedAt: performance.now(), toneStartedAt: performance.now() }
      },
    }
    if (name === "./station-output") return { createStationOutput: playback?.createOutput, STATION_FADE_SECONDS: 1.2 }
    if (name === "./generative-fm-transport-owner.js" || name === "tone") return {}
    if (name === "@generative-music/web-provider") return { default: () => ({ request: async () => [] }) }
    if (name === "@generative-music/web-library") return { default: () => ({}) }
    throw new Error("Unexpected dependency: " + name)
  }
  const source = readFileSync(new URL("../lib/atmosphere/generative-fm-runtime.ts", import.meta.url), "utf8")
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  runInNewContext(compiled, {
    exports, require, process: { env }, window: { dispatchEvent() {} }, CustomEvent,
    document: { createElement: () => ({ canPlayType: () => formats ? "probably" : "" }) },
    fetch: fakeFetch, performance, console,
  })
  const station = { id: "invented", runtime: {
    pieceId: "invented-piece", sampleNameGroups: sampleGroups,
    hostedSampleIndexUrl: indexUrl.replace(".opus.json", ".wav.json"),
    hostedSampleIndexFormatUrls: { opus: indexUrl },
  } }
  return { runtime: exports, env, station, requests }
}

test("station preparation and deferred fade read the current top-level volume, including mute", async () => {
  const preparation = Promise.withResolvers()
  const pieceReady = Promise.withResolvers()
  const allocated = Promise.withResolvers()
  const events = []
  let volume = 0.75
  const { runtime, station } = loadRuntime({ playback: {
    preparation: preparation.promise,
    piece: async () => {
      await pieceReady.promise
      return [() => {}, () => {}]
    },
    createOutput: (_stationId, initialVolume) => {
      events.push(["initial", initialVolume])
      allocated.resolve()
      return {
        source: {},
        setVolume: (value, seconds) => events.push(["volume", value, seconds]),
        fadeTo: (value, seconds) => events.push(["fade", value, seconds]),
        dispose() {},
      }
    },
  } })
  const starting = runtime.startGenerativeFmPiece({
    station, deferActivation: true, volume, readVolume: () => volume,
  })
  volume = 0.25
  preparation.resolve()
  await allocated.promise
  assert.deepEqual(events, [["initial", 0.25]])
  volume = 0.5
  pieceReady.resolve()
  const handle = await starting
  // This models either a prepared replacement or a restored incumbent whose
  // mute changed after the adapter read volume but before it became audible.
  volume = 0
  handle.fadeIn()
  assert.deepEqual(events, [["initial", 0.25], ["volume", 0, 0], ["fade", 1, 1.2]])
  await handle.dispose(0)

  events.length = 0
  const mixerHandle = await runtime.startGenerativeFmPiece({
    station, deferActivation: true, volume: 0.4, destination: {},
  })
  mixerHandle.setVolume(0.2)
  mixerHandle.fadeIn()
  assert.deepEqual(events, [["initial", 0.4], ["volume", 0.2, 0.08], ["fade", 1, 1.2]])
  await mixerHandle.dispose(0)
})

test("actual compressed prewarm maps all requests and keeps default, opt-in and rollback caches separate", async () => {
  const { runtime, env, station, requests } = loadRuntime()
  await runtime.prewarmGenerativeFmPiece({ station, includeSamplePayloads: true })
  assert.deepEqual(requests.map(({ url }) => url), [
    legacy + "/index.opus.json", ...sampleIndex.rendered, sampleIndex.pad.G3,
  ])
  env.NEXT_PUBLIC_GENERATIVE_FM_MEDIA_ORIGIN = branded
  await runtime.prewarmGenerativeFmPiece({ station, includeSamplePayloads: true })
  assert.deepEqual(requests.slice(4).map(({ url }) => url), [
    branded + "/index.opus.json",
    branded + "/samples/C%234.opus?version=one#segment",
    branded + "/samples/E4.opus", branded + "/samples/pad-G3.opus",
  ])
  assert.equal(requests[5].init.credentials, "omit")
  assert.equal(requests[5].init.mode, "cors")
  assert.equal(requests[5].init.cache, "force-cache")
  await runtime.prewarmGenerativeFmPiece({ station, includeSamplePayloads: true })
  env.NEXT_PUBLIC_GENERATIVE_FM_MEDIA_ORIGIN = ""
  await runtime.prewarmGenerativeFmPiece({ station, includeSamplePayloads: true })
  assert.equal(requests.length, 8)
})

test("actual runtime partitions nested delivery changes even when the index has a different origin", async () => {
  const { runtime, env, station, requests } = loadRuntime({ indexUrl: "https://other.example/index.opus.json" })
  await runtime.prewarmGenerativeFmPiece({ station, includeSamplePayloads: true })
  env.NEXT_PUBLIC_GENERATIVE_FM_MEDIA_ORIGIN = branded
  await runtime.prewarmGenerativeFmPiece({ station, includeSamplePayloads: true })
  assert.equal(requests[0].url, requests[4].url)
  assert.equal(requests[5].url, branded + "/samples/C%234.opus?version=one#segment")
  assert.equal(requests.length, 8)
})

test("actual WAV fallback remains metadata-only and invalid configuration has zero requests", async () => {
  const wav = loadRuntime({ origin: branded, formats: false })
  await wav.runtime.prewarmGenerativeFmPiece({ station: wav.station, includeSamplePayloads: true })
  assert.deepEqual(wav.requests.map(({ url }) => url), [branded + "/index.wav.json"])
  const invalid = loadRuntime({ origin: "https://unexpected.example" })
  await assert.rejects(invalid.runtime.prewarmGenerativeFmPiece({ station: invalid.station }), /media origin/)
  assert.equal(invalid.requests.length, 0)
})

test("payload policy leaves capped and data-saving connections metadata-only", async () => {
  const { canWarmGenerativeFmPayloads } = await import("../lib/atmosphere/generative-fm-payload-prewarm.js")
  assert.equal(canWarmGenerativeFmPayloads({ effectiveType: "4g", downlink: 10 }), true)
  for (const connection of [
    { saveData: true }, { effectiveType: "3g" }, { effectiveType: "2g" },
    { effectiveType: "slow-2g" }, { effectiveType: "4g", downlink: 1 },
    { effectiveType: "4g", downlink: 5 },
  ]) assert.equal(canWarmGenerativeFmPayloads(connection), false)
})

test("hover payload work globally coalesces, retires lost interest, and aborts for Play", async () => {
  const {
    createGenerativeFmPayloadPrewarmer,
    cancelGenerativeFmPrewarm,
    openGenerativeFmPrewarm,
  } = await import("../lib/atmosphere/generative-fm-payload-prewarm.js")
  const started = []
  const aborted = []
  const releases = new Map()
  const warmer = createGenerativeFmPayloadPrewarmer({
    canWarm: () => true,
    fetchImpl: (url, { signal }) => {
      started.push(url)
      return new Promise((resolve, reject) => {
        releases.set(url, () => resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) }))
        signal.addEventListener("abort", () => {
          aborted.push(url)
          reject(signal.reason)
        }, { once: true })
      })
    },
  })
  const old = new AbortController()
  const prior = warmer.warm(["shared", "old-active", "obsolete"], old.signal)
  const opportunity = openGenerativeFmPrewarm()
  const current = warmer.warm(["shared", "wanted"], opportunity.signal)
  assert.deepEqual(started, ["shared", "old-active"])
  old.abort()
  await assert.rejects(prior, { name: "AbortError" })
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(started, ["shared", "old-active", "wanted"])
  assert.deepEqual(aborted, ["old-active"])
  releases.get("shared")()
  await new Promise((resolve) => setImmediate(resolve))
  cancelGenerativeFmPrewarm()
  await assert.rejects(current, { name: "AbortError" })
  assert.ok(aborted.includes("wanted"))
  assert.ok(!started.includes("obsolete"))
  opportunity.close()
})

test("hover prewarm stops downloading a payload above its opportunistic byte limit and retries failures", async () => {
  const { createGenerativeFmPayloadPrewarmer } = payloadPrewarmer
  let calls = 0
  let cancellations = 0
  const warmup = createGenerativeFmPayloadPrewarmer({
    canWarm: () => true,
    fetchImpl: async () => {
      calls += 1
      if (calls === 1) {
        return {
          ok: true,
          headers: { get: () => String(3 * 1024 * 1024) },
          body: { cancel: async () => { cancellations += 1 } },
          arrayBuffer: async () => { throw new Error("must not buffer oversized media") },
        }
      }
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) }
    },
  })
  assert.deepEqual(await warmup.warm(["sample"]), { sampleUrlCount: 1, failedUrlCount: 1 })
  assert.equal(cancellations, 1)
  assert.deepEqual(await warmup.warm(["sample"]), { sampleUrlCount: 1, failedUrlCount: 0 })
  assert.equal(calls, 2)
})

test("center dwell admits a sustained reliable selection and retires quick passes, Play, slow and data-saving intent", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const { canWarmCenteredGenerativeFmPayloads, scheduleCenteredGenerativeFmPrewarm, cancelGenerativeFmPrewarm } = payloadPrewarmer
  const fast = { effectiveType: "4g", downlink: 10, saveData: false }
  const starts = []
  const schedule = (name, connection, controller = new AbortController()) => {
    scheduleCenteredGenerativeFmPrewarm({
      signal: controller.signal,
      canWarm: () => canWarmCenteredGenerativeFmPayloads(connection),
      prepare: () => starts.push(name),
    })
    return controller
  }

  const quick = schedule("quick pass", fast)
  t.mock.timers.tick(649)
  assert.deepEqual(starts, [])
  quick.abort()
  t.mock.timers.tick(1)
  assert.deepEqual(starts, [])

  schedule("sustained selection", fast)
  t.mock.timers.tick(649)
  assert.deepEqual(starts, [])
  t.mock.timers.tick(1)
  assert.deepEqual(starts, ["sustained selection"])

  schedule("superseded by Play", fast)
  cancelGenerativeFmPrewarm()
  schedule("slow connection", { effectiveType: "4g", downlink: 5 })
  schedule("data saver", { ...fast, saveData: true })
  schedule("unreported bandwidth", {})
  t.mock.timers.tick(650)
  assert.deepEqual(starts, ["sustained selection"])
})

test("a declined centered dwell can be scheduled on a later reliable notification for the same center", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const signal = new AbortController().signal
  let downlink = 5
  let admitted = 0
  const options = {
    signal,
    canWarm: () => payloadPrewarmer.canWarmCenteredGenerativeFmPayloads({ downlink }),
    prepare: () => { admitted += 1 },
  }
  assert.equal(payloadPrewarmer.scheduleCenteredGenerativeFmPrewarm(options), false)
  downlink = 10
  t.mock.timers.tick(650)
  assert.equal(admitted, 0, "a change in bandwidth alone must not start payload warmup")
  assert.equal(payloadPrewarmer.scheduleCenteredGenerativeFmPrewarm(options), true)
  t.mock.timers.tick(649)
  assert.equal(admitted, 0)
  t.mock.timers.tick(1)
  assert.equal(admitted, 1)
})

test("a pointer that reaches Play immediately cannot dispatch optional payload work", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const controller = new AbortController()
  let admitted = false
  const waiting = payloadPrewarmer.waitForGenerativeFmPayloadDwell(controller.signal)
    .then(() => { admitted = true })
  t.mock.timers.tick(249)
  controller.abort()
  await assert.rejects(waiting, { name: "AbortError" })
  t.mock.timers.tick(1)
  assert.equal(admitted, false)
})

test("a likely station warms only its first twelve unique compressed payload URLs", async () => {
  const rendered = Array.from({ length: 15 }, (_, index) => legacy + "/samples/note-" + index + ".opus")
  const { runtime, station, requests } = loadRuntime({ sampleIndexOverride: { ...sampleIndex, rendered } })
  await runtime.prewarmGenerativeFmPiece({ station, includeSamplePayloads: true })
  assert.deepEqual(requests.map(({ url }) => url), [legacy + "/index.opus.json", ...rendered.slice(0, 12)])
})

test("leaving the pointer interest cancels its dwell without canceling a sustained independent center", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const station = new AbortController()
  const hover = new AbortController()
  const linked = payloadPrewarmer.linkGenerativeFmPrewarmSignals(station.signal, hover.signal)
  const admitted = []
  payloadPrewarmer.scheduleCenteredGenerativeFmPrewarm({
    signal: station.signal, canWarm: () => true, prepare: () => admitted.push("center"),
  })
  const pointerDwell = payloadPrewarmer.waitForGenerativeFmPayloadDwell(linked.signal)
    .then(() => admitted.push("hover"))
  t.mock.timers.tick(200)
  hover.abort()
  await assert.rejects(pointerDwell, { name: "AbortError" })
  assert.equal(station.signal.aborted, false)
  linked.close()
  t.mock.timers.tick(450)
  assert.deepEqual(admitted, ["center"])
})
