import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  createBoundedGenerativeFmWebProvider,
  createGenerativeFmProviderRequestStats,
  startAbortableGenerativeFmPrewarm,
  waitForAbortableGenerativeFmPrewarm,
} from "../lib/atmosphere/generative-fm-provider.js"

describe("Generative.fm provider wrapper", () => {
  it("aborts a pending lazy runtime consumer without starting stale station preparation", async () => {
    let resolveRuntime
    let runtimeLoadCount = 0
    let stationPreparationCount = 0
    const escapedRejections = []
    const recordEscapedRejection = (reason) => escapedRejections.push(reason)
    const sharedRuntime = {
      prewarmStation: async () => {
        stationPreparationCount += 1
      },
    }
    const sharedRuntimeLoad = new Promise((resolve) => {
      resolveRuntime = resolve
    })
    const loadRuntime = () => {
      runtimeLoadCount += 1
      return sharedRuntimeLoad
    }
    const prewarmStation = async (signal) => {
      const runtime = await startAbortableGenerativeFmPrewarm(loadRuntime, signal)
      signal?.throwIfAborted()
      await runtime.prewarmStation()
    }
    const controller = new AbortController()

    process.on("unhandledRejection", recordEscapedRejection)
    try {
      const stalePrewarm = prewarmStation(controller.signal)
      controller.abort(new DOMException("Category changed", "AbortError"))
      const staleOutcome = await Promise.race([
        stalePrewarm.then(
          () => "resolved",
          (error) => error?.name === "AbortError" ? "aborted" : "rejected",
        ),
        new Promise((resolve) => setTimeout(() => resolve("still-pending"), 25)),
      ])

      assert.equal(staleOutcome, "aborted")
      resolveRuntime(sharedRuntime)
      await sharedRuntimeLoad
      await new Promise((resolve) => setImmediate(resolve))
      assert.equal(stationPreparationCount, 0)
      assert.deepEqual(escapedRejections, [])

      await prewarmStation()
      assert.equal(runtimeLoadCount, 2)
      assert.equal(stationPreparationCount, 1)
    } finally {
      process.removeListener("unhandledRejection", recordEscapedRejection)
    }
  })

  it("does not construct preparation for an already-aborted consumer", async () => {
    const controller = new AbortController()
    let preparationStartCount = 0
    controller.abort(new DOMException("Unmounted", "AbortError"))

    await assert.rejects(
      startAbortableGenerativeFmPrewarm(() => {
        preparationStartCount += 1
        return Promise.reject(new Error("stale preparation escaped"))
      }, controller.signal),
      (error) => error?.name === "AbortError",
    )
    assert.equal(preparationStartCount, 0)
  })

  it("returns a rejected promise for an already-aborted shared wait", async () => {
    const controller = new AbortController()
    controller.abort(new DOMException("Unmounted", "AbortError"))

    const wait = waitForAbortableGenerativeFmPrewarm(
      Promise.resolve("unused"),
      controller.signal,
    )

    assert.ok(wait instanceof Promise)
    await assert.rejects(wait, (error) => error?.name === "AbortError")
  })

  it("aborts one prewarm wait without poisoning shared runtime preparation", async () => {
    let resolvePreparation
    const preparedRuntime = { pieceId: "shared-piece" }
    const sharedPreparation = new Promise((resolve) => {
      resolvePreparation = resolve
    })
    const controller = new AbortController()
    let payloadEscalationCount = 0
    const labPrewarm = (async () => {
      await waitForAbortableGenerativeFmPrewarm(sharedPreparation, controller.signal)
      controller.signal.throwIfAborted()
      payloadEscalationCount += 1
    })()

    controller.abort(new DOMException("Category changed", "AbortError"))
    await assert.rejects(labPrewarm, (error) => error?.name === "AbortError")
    resolvePreparation(preparedRuntime)

    assert.equal(await sharedPreparation, preparedRuntime)
    assert.equal(payloadEscalationCount, 0)
    assert.equal(
      await waitForAbortableGenerativeFmPrewarm(sharedPreparation),
      preparedRuntime,
    )
  })

  it("requests uncached sample URLs in bounded batches and preserves caller order", async () => {
    const requests = []
    const fakeBuffers = new Map()
    const stats = createGenerativeFmProviderRequestStats()
    const provider = createBoundedGenerativeFmWebProvider({
      maxBatchSize: 2,
      provider: {
        request: async (_audioContext, urls) => {
          requests.push([...urls])
          return urls.map((url) => {
            const buffer = { url }
            fakeBuffers.set(url, buffer)
            return buffer
          })
        },
      },
      stats,
    })

    const buffers = await provider.request({}, ["a.opus", "b.opus", "c.opus", "b.opus"])

    assert.deepEqual(requests, [["a.opus", "b.opus"], ["c.opus"]])
    assert.deepEqual(buffers, [
      fakeBuffers.get("a.opus"),
      fakeBuffers.get("b.opus"),
      fakeBuffers.get("c.opus"),
      fakeBuffers.get("b.opus"),
    ])
    assert.equal(stats.requestCount, 1)
    assert.equal(stats.requestedUrlCount, 4)
    assert.equal(stats.uniqueUrlCount, 3)
    assert.equal(stats.batchCount, 2)
    assert.equal(stats.maxBatchSize, 2)
  })

  it("reuses decoded buffers for the same audio context", async () => {
    let requestCount = 0
    const audioContext = {}
    const stats = createGenerativeFmProviderRequestStats()
    const provider = createBoundedGenerativeFmWebProvider({
      provider: {
        request: async (_audioContext, urls) => {
          requestCount += 1
          return urls.map((url) => ({ url }))
        },
      },
      stats,
    })

    const firstBuffers = await provider.request(audioContext, ["shared.opus"])
    const secondBuffers = await provider.request(audioContext, ["shared.opus"])

    assert.equal(requestCount, 1)
    assert.equal(secondBuffers[0], firstBuffers[0])
    assert.equal(stats.memoryHitUrlCount, 1)
  })

  it("reports sample progress as batches complete", async () => {
    const progressEvents = []
    const provider = createBoundedGenerativeFmWebProvider({
      maxBatchSize: 2,
      onSampleProgress: (progress) => progressEvents.push(progress),
      provider: {
        request: async (_audioContext, urls) => urls.map((url) => ({ url })),
      },
    })

    await provider.request({}, ["one.opus", "two.opus", "three.opus"])

    assert.deepEqual(progressEvents, [
      { loadedUniqueUrlCount: 0, totalUniqueUrlCount: 3, memoryHitUrlCount: 0 },
      { loadedUniqueUrlCount: 2, totalUniqueUrlCount: 3, memoryHitUrlCount: 0 },
      { loadedUniqueUrlCount: 3, totalUniqueUrlCount: 3, memoryHitUrlCount: 0 },
    ])
  })

  it("passes through provider request failures", async () => {
    const provider = createBoundedGenerativeFmWebProvider({
      provider: {
        request: async () => {
          throw new Error("decode failed")
        },
      },
    })

    await assert.rejects(
      () => provider.request({}, ["bad.opus"]),
      /decode failed/,
    )
  })

  it("rejects provider responses that cannot be mapped back to requested URLs", async () => {
    const shortResponseProvider = createBoundedGenerativeFmWebProvider({
      provider: {
        request: async () => [],
      },
    })
    const invalidBufferProvider = createBoundedGenerativeFmWebProvider({
      provider: {
        request: async () => [undefined],
      },
    })

    await assert.rejects(
      () => shortResponseProvider.request({}, ["missing.opus"]),
      /Provider returned 0 buffers but expected 1/,
    )
    await assert.rejects(
      () => invalidBufferProvider.request({}, ["invalid.opus"]),
      /Provider returned an invalid buffer at index 0 for invalid\.opus/,
    )
  })
})

describe("Generative.fm coordinated sample delivery", () => {
  it("coalesces overlapping hosted source work across providers, with one bounded batch in flight", async () => {
    const context = {}
    const source = "https://media.example/"
    const batches = []
    let releaseFirst
    const upstream = {
      request: async (_, urls) => {
        batches.push(urls)
        if (batches.length === 1) await new Promise((resolve) => { releaseFirst = resolve })
        return urls.map((url) => ({ url, length: 1024, numberOfChannels: 1 }))
      },
    }
    const first = createBoundedGenerativeFmWebProvider({ provider: upstream, maxBatchSize: 2 })
    const second = createBoundedGenerativeFmWebProvider({ provider: upstream, maxBatchSize: 2 })
    const a = first.request(context, [source + "a", source + "b"])
    await new Promise((resolve) => setImmediate(resolve))
    const b = second.request(context, [source + "b", source + "c"])
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(batches, [[source + "a", source + "b"]])
    releaseFirst()
    const [firstBuffers, secondBuffers] = await Promise.all([a, b])
    assert.deepEqual(batches, [[source + "a", source + "b"], [source + "c"]])
    assert.strictEqual(secondBuffers[0], firstBuffers[1])
  })
})

it("retires unneeded queued work after cancellation while a shared live consumer succeeds", async () => {
  const context = {}
  const batches = []
  let releaseFirst
  const canceled = new AbortController()
  const upstream = {
    request: async (_, urls) => {
      batches.push(urls)
      if (batches.length === 1) await new Promise((resolve) => { releaseFirst = resolve })
      return urls.map((url) => ({ url, length: 8, numberOfChannels: 1 }))
    },
  }
  const first = createBoundedGenerativeFmWebProvider({ provider: upstream, maxBatchSize: 1, signal: canceled.signal })
  const second = createBoundedGenerativeFmWebProvider({ provider: upstream })
  const prefix = "https://media.example/"
  const stale = first.request(context, [prefix + "shared", prefix + "obsolete"])
  await new Promise((resolve) => setImmediate(resolve))
  const current = second.request(context, [prefix + "shared", prefix + "wanted"])
  canceled.abort()
  await assert.rejects(stale, { name: "AbortError" })
  releaseFirst()
  assert.deepEqual((await current).map(({ url }) => url), [prefix + "shared", prefix + "wanted"])
  assert.deepEqual(batches, [[prefix + "shared"], [prefix + "wanted"]])
})

it("retains active source buffers until release and evicts unused buffers within the decoded byte budget", async () => {
  const context = {}
  const prefix = "https://media.example/"
  const fetched = []
  const upstream = {
    request: async (_, urls) => {
      fetched.push(...urls)
      return urls.map((url) => ({ url, length: 10, numberOfChannels: 1 }))
    },
  }
  const options = { provider: upstream, cacheByteBudget: 64, retainUntilRelease: true }
  const first = createBoundedGenerativeFmWebProvider(options)
  const second = createBoundedGenerativeFmWebProvider(options)
  const [a] = await first.request(context, [prefix + "a"])
  await second.request(context, [prefix + "b"])
  assert.equal(first.getCacheStats().leasedBytes, 80)
  assert.strictEqual((await first.request(context, [prefix + "a"]))[0], a)
  first.release()
  assert.equal(second.getCacheStats().retainedBytes, 40)
  const third = createBoundedGenerativeFmWebProvider(options)
  const [newA] = await third.request(context, [prefix + "a"])
  assert.notStrictEqual(a, newA)
  assert.deepEqual(fetched, [prefix + "a", prefix + "b", prefix + "a"])
  second.release()
  third.release()
  assert.ok(third.getCacheStats().retainedBytes <= 64)
})

it("keeps generated sample identities private and retries a shared failed URL", async () => {
  const context = {}
  let failed = false
  const fetched = []
  const provider = async (_, urls) => {
    fetched.push(...urls)
    if (!failed && urls.includes("https://media.example/fail")) {
      failed = true
      throw new Error("decode failed")
    }
    return urls.map((url) => ({ url }))
  }
  const first = createBoundedGenerativeFmWebProvider({ provider: { request: provider } })
  const second = createBoundedGenerativeFmWebProvider({ provider: { request: provider } })
  await assert.rejects(first.request(context, ["https://media.example/fail"]), /decode failed/)
  assert.equal((await second.request(context, ["https://media.example/fail"]))[0].url, "https://media.example/fail")
  const [one] = await first.request(context, ["effect/C4"])
  const [two] = await second.request(context, ["effect/C4"])
  assert.notStrictEqual(one, two)
  assert.equal(fetched.filter((url) => url === "effect/C4").length, 2)
})

it("keeps mutable hosted source collections owned by each graph", async () => {
  const context = {}
  const url = "https://media.example/reversed.opus"
  const immutable = "https://media.example/ordinary.opus"
  const upstream = {
    request: async (_, urls) => urls.map((value) => ({ url: value, frames: [1, 2] })),
  }
  const options = { provider: upstream, privateSourceUrls: new Set([url]), retainUntilRelease: true }
  const first = createBoundedGenerativeFmWebProvider(options)
  const second = createBoundedGenerativeFmWebProvider(options)
  const [mutableA, sharedA] = await first.request(context, [url, immutable])
  mutableA.frames.reverse()
  const [mutableB, sharedB] = await second.request(context, [url, immutable])
  assert.deepEqual(mutableB.frames, [1, 2])
  assert.strictEqual(sharedA, sharedB)
  first.release()
  second.release()
  assert.equal(second.getCacheStats().cacheEntries, 1)
})

it("provider release retires all its pending requests even without a caller cancellation signal", async () => {
  const context = {}
  let resolve
  const requests = []
  const provider = createBoundedGenerativeFmWebProvider({
    maxBatchSize: 1,
    retainUntilRelease: true,
    provider: {
      request: async (_, urls) => {
        requests.push(urls)
        await new Promise((done) => { resolve = done })
        return urls.map((url) => ({ url }))
      },
    },
  })
  const pending = provider.request(context, ["one", "two"])
  await new Promise((done) => setImmediate(done))
  provider.release()
  await assert.rejects(pending, { name: "AbortError" })
  resolve()
  await new Promise((done) => setImmediate(done))
  assert.deepEqual(requests, [["one"]])
})
