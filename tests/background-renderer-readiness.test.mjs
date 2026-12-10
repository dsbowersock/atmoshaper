import assert from "node:assert/strict"
import { getEventListeners } from "node:events"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { observeWebGLTrialFrame } from "../components/backgrounds/effects/observe-webgl-trial-frame.ts"
import { observeWebGlFirstDraw } from "../components/backgrounds/effects/observe-webgl-first-draw.ts"

const rendererPaths = [
  "massage-lab-ripple-grid-background.tsx",
  "massage-lab-dot-field-background.tsx",
  "massage-lab-dot-grid-background.tsx",
  "massage-lab-shape-grid-background.tsx",
]

describe("patterned renderer readiness handshake", () => {
  it("keeps Host import state separate from first-frame readiness", () => {
    const hostSource = readFileSync(
      new URL("../components/backgrounds/BackgroundHost.tsx", import.meta.url),
      "utf8",
    )
    const propsSource = readFileSync(
      new URL("../components/backgrounds/effects/css-backgrounds.tsx", import.meta.url),
      "utf8",
    )

    assert.match(propsSource, /interface BackgroundRendererLifecycleProps/)
    assert.match(propsSource, /onRenderReadyChange\?: \(ready: boolean\) => void/)
    assert.match(hostSource, /data-background-effect-mounted=/)
    assert.match(hostSource, /data-background-effect-ready=/)
    assert.match(hostSource, /reduceBackgroundRendererReadiness/)
    assert.match(hostSource, /requiresRendererReadiness[\s\S]*onRenderReadyChange: handleRenderReadyChange/)
    assert.doesNotMatch(hostSource, /effectMounted: Boolean\(BackgroundComponent\)/)
  })

  it("has every affected renderer report failure/reset and its first completed frame", () => {
    for (const rendererPath of rendererPaths) {
      const source = readFileSync(
        new URL(`../components/backgrounds/effects/${rendererPath}`, import.meta.url),
        "utf8",
      )
      assert.match(source, /onRenderReadyChange/)
      assert.match(source, /reportRenderReadiness\(false\)/)
      assert.match(source, /reportRenderReadiness\(true\)/)
      assert.match(source, /forceContextFailureForReview/)
      assert.match(source, /process\.env\.NODE_ENV !== "production"/)
    }
  })

  it("restores Ripple Grid readiness only after rebuilding a lost WebGL context", () => {
    const source = readFileSync(
      new URL(
        "../components/backgrounds/effects/massage-lab-ripple-grid-background.tsx",
        import.meta.url,
      ),
      "utf8",
    )

    assert.match(source, /webglcontextlost/)
    assert.match(source, /webglcontextrestored/)
    assert.match(source, /event\.preventDefault\(\)/)
    assert.match(source, /handleContextLost[\s\S]*reportRenderReadiness\(false\)/)
    assert.match(source, /handleContextRestored[\s\S]*initializeResources\(\)/)
  })
})

it("distinguishes an unavailable bitmap reader from an empty frame and releases the bitmap", async t => {
  const handlers = {}
  const replies = []
  let closed = false
  const globals = {
    addEventListener: (type, handler) => { handlers[type] = handler },
    postMessage: value => { replies.push(value) },
    OffscreenCanvas: class {
      getContext() { return null }
    },
  }
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else delete globalThis[key]
    })
  }

  await import("../components/backgrounds/effects/observe-webgl-first-draw.worker.ts")
  const data = {
    bitmap: { width: 2, height: 2, close() { closed = true } },
    minimumChannel: 1,
    minimumAlpha: 1,
    minimumPixels: 1,
  }

  assert.throws(() => handlers.message({ data }), /Bitmap reader is unavailable/)
  assert.equal(closed, true)
  assert.deepEqual(replies, [])
})

describe("preview WebGL draw readiness", () => {
  const NO_ERROR = 0

  function useFrameCapture(t) {
    const originals = Object.fromEntries(
      ["document", "window", "createImageBitmap", "Worker", "OffscreenCanvas", "performance", "HTMLCanvasElement", "MutationObserver"]
        .map(key => [key, globalThis[key]]),
    )
    const receipts = []
    const disposed = []
    let resolution
    let rejection
    let now = 100
    let visible = false
    let holdReplies = false
    let workerReply
    let reportWorkerFailure
    let reportBackingChanges
    let nextTimer = 0
    const timers = new Map()
    const attributeRecords = []
    class TestCanvas extends EventTarget {}
    const document = Object.assign(new EventTarget(), { visibilityState: "visible" })
    Object.assign(globalThis, {
      document,
      window: {
        setTimeout(callback, wait) {
          timers.set(++nextTimer, { callback, at: now + wait })
          return nextTimer
        },
        clearTimeout: timer => timers.delete(timer),
      },
      performance: { now: () => now },
      Worker: class {
        constructor() { reportWorkerFailure = () => this.onerror({ preventDefault() {} }) }
        postMessage({ bitmap, minimumChannel, minimumPixels }, transfer) {
          assert.ok(minimumChannel >= 1 && minimumPixels >= 1)
          assert.deepEqual(transfer, [bitmap])
          bitmap.close()
          const reply = () => this.onmessage({ data: bitmap.painted })
          if (holdReplies) workerReply = reply
          else reply()
        }
        terminate() {}
      },
      OffscreenCanvas: class {},
      HTMLCanvasElement: TestCanvas,
      MutationObserver: class {
        constructor(callback) { reportBackingChanges = callback }
        observe(target, options) {
          assert.ok(target instanceof TestCanvas)
          assert.deepEqual(options.attributeFilter, ["width", "height"])
        }
        takeRecords() { return attributeRecords.splice(0) }
        disconnect() {}
      },
      createImageBitmap(source, options) {
        const painted = visible
        receipts.push({ source, options })
        return new Promise((resolve, reject) => {
          rejection = reject
          resolution = () => resolve({ width: 64, height: 64, painted, close() { disposed.push(true) } })
        })
      },
    })
    t.after(() => Object.assign(globalThis, originals))
    return {
      receipts,
      disposed,
      setVisibility(state) {
        document.visibilityState = state
        document.dispatchEvent(new Event("visibilitychange"))
      },
      failRead() { reportWorkerFailure() },
      elapseWithoutTimers(ms) { now += ms },
      runEarliestTimer() {
        const [[id, timer]] = [...timers].sort(([, first], [, second]) => first.at - second.at)
        assert.ok(timer.at <= now)
        timers.delete(id)
        timer.callback()
      },
      advance(ms) {
        now += ms
        for (const [id, timer] of timers) {
          if (timer.at > now) continue
          timers.delete(id)
          timer.callback()
        }
      },
      holdReplies() { holdReplies = true },
      releaseReply() {
        holdReplies = false
        workerReply()
      },
      bitmapCompletion() { return { resolve: resolution, reject: rejection } },
      async resolve() {
        resolution()
        await Promise.resolve()
      },
      paintVisiblePixels() { visible = true },
      recordBackingReset() { attributeRecords.push({ attributeName: "width" }) },
      deliverBackingRecords() {
        const records = attributeRecords.splice(0)
        assert.equal(records.length, 2)
        reportBackingChanges(records)
      },
      context: {
        canvas: new TestCanvas(),
        drawingBufferWidth: 900,
        drawingBufferHeight: 600,
        NO_ERROR,
        isContextLost: () => false,
        getError: () => NO_ERROR,
      },
    }
  }

  it("samples the first visible draw even if mounted hidden past the sampling deadline", async t => {
    const frame = useFrameCapture(t)
    frame.setVisibility("hidden")
    const reports = []
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready))
    observer.drawn()
    frame.advance(12_000)
    observer.drawn()
    assert.equal(frame.receipts.length, 0)

    frame.setVisibility("visible")
    frame.paintVisiblePixels()
    observer.drawn()
    assert.equal(frame.receipts.length, 1)
    await frame.resolve()
    assert.deepEqual(reports, [true])
    observer.release()
  })

  it("pauses a pending deadline while hidden and verifies a fresh still after resume", async t => {
    const frame = useFrameCapture(t)
    const reports = []
    let failures = 0
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready), {
      onBitmapFailure: () => { failures++ },
    })
    const redraw = () => observer.drawn(redraw)
    frame.holdReplies()
    frame.paintVisiblePixels()
    redraw()
    await frame.resolve()
    frame.advance(300)
    frame.setVisibility("hidden")
    observer.drawn()
    frame.advance(12_000)
    assert.equal(failures, 0)
    assert.deepEqual(reports, [])

    frame.setVisibility("visible")
    redraw()
    assert.equal(frame.receipts.length, 2)
    frame.releaseReply()
    assert.deepEqual(reports, [])
    assert.equal(observer.isPending(), true)
    await frame.resolve()
    assert.deepEqual(reports, [true])
    assert.equal(failures, 0)
    observer.release()
  })

  for (const outcome of ["resolve", "reject"]) {
    it(`ignores a hidden bitmap that ${outcome}s after a replacement draw`, async t => {
      const frame = useFrameCapture(t)
      const reports = []
      let failures = 0
      const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready), {
        onBitmapFailure: () => { failures++ },
      })
      frame.paintVisiblePixels()
      observer.drawn()
      const stale = frame.bitmapCompletion()
      frame.setVisibility("hidden")
      frame.advance(300)
      frame.setVisibility("visible")
      observer.drawn()
      assert.equal(frame.receipts.length, 2)

      stale[outcome](new Error("Previous bitmap lost"))
      await Promise.resolve()
      assert.equal(observer.isPending(), true)
      assert.equal(failures, 0)
      assert.deepEqual(reports, [])
      if (outcome === "resolve") assert.equal(frame.disposed.length, 1)
      await frame.resolve()
      assert.deepEqual(reports, [true])
      observer.release()
    })
  }

  it("enforces the remaining visible deadline after a hidden interval", async t => {
    const frame = useFrameCapture(t)
    let failures = 0
    const observer = observeWebGlFirstDraw(frame.context, () => assert.fail("Unexpected readiness"), {
      onBitmapFailure: () => { failures++ },
    })
    observer.drawn()
    frame.advance(6_000)
    frame.setVisibility("hidden")
    frame.advance(7_000)
    assert.equal(failures, 0)
    frame.setVisibility("visible")
    frame.advance(4_999)
    assert.equal(failures, 0)
    frame.advance(1)
    assert.equal(failures, 1)
    assert.equal(observer.isPending(), false)
    observer.release()
  })

  it("keeps a successful blank draw unready and verifies visible pixels on a later frame", async t => {
    const frame = useFrameCapture(t)
    const reports = []
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready))

    observer.drawn()
    assert.deepEqual(reports, [])
    observer.drawn()
    assert.equal(frame.receipts.length, 1)
    await frame.resolve()
    assert.deepEqual(reports, [])

    observer.drawn()
    assert.equal(frame.receipts.length, 1)
    frame.advance(180)
    frame.paintVisiblePixels()
    observer.drawn()
    await frame.resolve()
    assert.deepEqual(reports, [true])
    assert.deepEqual(frame.disposed, [true, true])
    observer.drawn()
    observer.release()
    observer.release()
    assert.deepEqual(reports, [true, false])
    assert.equal(frame.receipts.length, 2)
    assert.equal(frame.receipts[0].options.resizeWidth, 64)
    assert.equal(frame.receipts[0].options.resizeHeight, 64)
  })

  it("does not promote a blank capture when pixels change before the bitmap or worker reply arrives", async t => {
    const frame = useFrameCapture(t)
    const reports = []
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready))

    frame.holdReplies()
    observer.drawn()
    frame.paintVisiblePixels()
    await frame.resolve()
    frame.releaseReply()
    assert.deepEqual(reports, [])

    frame.advance(180)
    observer.drawn()
    await frame.resolve()
    assert.deepEqual(reports, [true])
    observer.release()
  })

  it("closes a bitmap that resolves after release", async t => {
    const frame = useFrameCapture(t)
    const reports = []
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready))
    observer.drawn()
    await frame.resolve()
    assert.deepEqual(reports, [])
    frame.advance(180)
    observer.drawn()
    observer.release()
    frame.paintVisiblePixels()
    await frame.resolve()
    assert.deepEqual(reports, [])
    assert.deepEqual(frame.disposed, [true, true])
  })

  it("ignores a visible worker result delivered after release", async t => {
    const frame = useFrameCapture(t)
    frame.holdReplies()
    frame.paintVisiblePixels()
    const reports = []
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready))
    observer.drawn()
    await frame.resolve()
    assert.deepEqual(frame.disposed, [true])
    observer.release()
    frame.releaseReply()
    assert.deepEqual(reports, [])
  })

  it("resamples the final compact frame after a worker result from the opening size", async t => {
    const frame = useFrameCapture(t)
    const reports = []
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready))
    const redraw = () => observer.drawn(redraw)
    frame.context.drawingBufferWidth = 290
    frame.context.drawingBufferHeight = 650
    frame.holdReplies()
    frame.paintVisiblePixels()
    observer.drawn(redraw)
    await frame.resolve()

    // The static renderer draws its final size with the first sample pending.
    frame.context.drawingBufferWidth = 340
    frame.context.drawingBufferHeight = 700
    observer.drawn(redraw)
    assert.equal(frame.receipts.length, 1)
    frame.releaseReply()
    assert.deepEqual(reports, [])
    frame.advance(179)
    assert.equal(frame.receipts.length, 1)
    frame.advance(1)
    assert.equal(frame.receipts.length, 2)
    await frame.resolve()
    assert.deepEqual(reports, [true])
    observer.release()
    frame.advance(11_000)
    assert.deepEqual(reports, [true, false])
    assert.equal(frame.receipts.length, 2)
  })

  for (const geometrySource of ["draw submissions", "queued canvas attributes", "delivered canvas attributes"]) {
    it(`rejects a stale frame after equal-size resize return through ${geometrySource}`, async t => {
      const frame = useFrameCapture(t)
      frame.context.drawingBufferWidth = 300
      frame.holdReplies()
      frame.paintVisiblePixels()
      const reports = []
      const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready))
      const redraw = () => observer.drawn(redraw)
      observer.drawn(redraw)
      await frame.resolve()

      for (const width of [330, 300]) {
        frame.context.drawingBufferWidth = width
        if (geometrySource === "draw submissions") observer.drawn(redraw)
        else frame.recordBackingReset()
      }
      if (geometrySource === "delivered canvas attributes") frame.deliverBackingRecords()
      assert.equal(frame.receipts.length, 1)
      frame.releaseReply()
      assert.deepEqual(reports, [])

      frame.advance(180)
      assert.equal(frame.receipts.length, 2)
      await frame.resolve()
      assert.deepEqual(reports, [true])
      observer.release()
    })
  }

  it("queues a final still drawn during an earlier moving sample's cooldown", async t => {
    const frame = useFrameCapture(t)
    const reports = []
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready))
    const redraw = () => observer.drawn(redraw)

    observer.drawn()
    await frame.resolve()
    frame.advance(50)
    observer.drawn(redraw)
    assert.equal(frame.receipts.length, 1)
    frame.advance(129)
    assert.equal(frame.receipts.length, 1)
    frame.paintVisiblePixels()
    frame.advance(1)
    assert.equal(frame.receipts.length, 2)
    await frame.resolve()
    assert.deepEqual(reports, [true])
    observer.release()
  })

  it("cancels a queued still retry when a moving draw takes over", async t => {
    const frame = useFrameCapture(t)
    const observer = observeWebGlFirstDraw(frame.context, () => {})
    let stillRedraws = 0

    observer.drawn()
    await frame.resolve()
    frame.advance(50)
    observer.drawn(() => { stillRedraws += 1 })
    observer.drawn()
    frame.advance(130)
    assert.equal(stillRedraws, 0)
    assert.equal(frame.receipts.length, 1)

    observer.drawn()
    assert.equal(frame.receipts.length, 2)
    observer.release()
    await frame.resolve()
  })

  it("keeps a blank static preview unready after the four-sample budget", async t => {
    const frame = useFrameCapture(t)
    const reports = []
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready))
    const redraw = () => observer.drawn(redraw)
    observer.drawn(redraw)
    await frame.resolve()
    for (let attempt = 1; attempt < 4; attempt++) {
      frame.advance(180)
      assert.equal(frame.receipts.length, attempt + 1)
      await frame.resolve()
    }
    // The sample budget must stop a retry even while the deadline is open.
    frame.advance(180)
    assert.equal(frame.receipts.length, 4)
    frame.advance(11_000)
    assert.equal(frame.receipts.length, 4)
    assert.deepEqual(reports, [])
    observer.release()
  })

  it("keeps a sample for the visible still when the last attempt crossed a hidden interval", async t => {
    const frame = useFrameCapture(t)
    const reports = []
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready))
    const redraw = () => observer.drawn(redraw)

    redraw()
    for (let completed = 0; completed < 3; completed++) {
      await frame.resolve()
      frame.advance(180)
    }
    assert.equal(frame.receipts.length, 4)
    frame.holdReplies()
    await frame.resolve()
    frame.setVisibility("hidden")
    frame.releaseReply()
    assert.deepEqual(reports, [])

    frame.advance(12_000)
    frame.setVisibility("visible")
    frame.paintVisiblePixels()
    redraw()
    frame.advance(180)
    assert.equal(frame.receipts.length, 5)
    await frame.resolve()
    assert.deepEqual(reports, [true])
    observer.release()
  })

  it("verifies the final compact draw after four earlier backing sizes were invalidated", async t => {
    const frame = useFrameCapture(t)
    const reports = []
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready))
    const redraw = () => observer.drawn(redraw)
    frame.paintVisiblePixels()
    frame.context.drawingBufferWidth = 300

    redraw()
    for (let attempt = 0; attempt < 4; attempt++) {
      frame.holdReplies()
      await frame.resolve()
      frame.context.drawingBufferWidth += 4
      redraw()
      frame.releaseReply()
      assert.deepEqual(reports, [])
      frame.advance(180)
    }
    assert.equal(frame.receipts.length, 5)
    await frame.resolve()
    assert.deepEqual(reports, [true])
    observer.release()
  })

  for (const stage of ["bitmap creation", "worker response"]) {
    it(`reports one bitmap failure when a late ${stage} runs before the deadline timer`, async t => {
      const frame = useFrameCapture(t)
      let failures = 0
      const observer = observeWebGlFirstDraw(frame.context, () => assert.fail("Late frame must stay unready"), {
        onBitmapFailure: () => { failures++ },
      })
      frame.paintVisiblePixels()
      observer.drawn()
      if (stage === "worker response") {
        frame.holdReplies()
        await frame.resolve()
      }

      frame.elapseWithoutTimers(11_001)
      if (stage === "worker response") frame.releaseReply()
      else await frame.resolve()
      assert.equal(failures, 1)
      assert.equal(observer.isPending(), false)
      frame.advance(0)
      assert.equal(failures, 1)
      observer.release()
    })
  }

  it("hands off once when all four bitmap samples are invalidated by resize", async t => {
    const frame = useFrameCapture(t)
    const reports = []
    let fallbacks = 0
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready), {
      fallbackOnResize: true,
      onBitmapFailure: () => { fallbacks++ },
    })
    const redraw = () => observer.drawn(redraw)
    frame.paintVisiblePixels()
    for (let attempt = 0; attempt < 4; attempt++) {
      frame.holdReplies()
      if (attempt === 0) redraw()
      else frame.advance(180)
      await frame.resolve()
      frame.context.drawingBufferWidth += 4
      frame.releaseReply()
    }
    assert.equal(fallbacks, 1)
    frame.advance(180)
    assert.equal(frame.receipts.length, 4)
    frame.advance(11_000)
    assert.equal(fallbacks, 1)
    assert.deepEqual(reports, [])
    observer.release()
  })

  for (const still of [false, true]) {
    it(`hands off a settled resized bitmap when the ${still ? "still retry" : "deadline"} runs late`, async t => {
      const frame = useFrameCapture(t)
      let fallbacks = 0
      const observer = observeWebGlFirstDraw(frame.context, () => assert.fail("Invalidated frame must stay unready"), {
        fallbackOnResize: true,
        onBitmapFailure: () => { fallbacks++ },
      })
      frame.paintVisiblePixels()
      frame.holdReplies()
      observer.drawn(still ? () => assert.fail("The expired still must not redraw") : undefined)
      await frame.resolve()
      frame.context.drawingBufferWidth += 4
      frame.releaseReply()
      assert.equal(observer.isPending(), false)
      assert.equal(fallbacks, 0)

      frame.elapseWithoutTimers(11_001)
      frame.runEarliestTimer()
      frame.advance(0)
      assert.equal(fallbacks, 1)
      assert.equal(frame.receipts.length, 1)
      observer.release()
    })
  }

  it("reports a bitmap worker failure once and leaves readiness to the replacement canvas", async t => {
    const frame = useFrameCapture(t)
    const reports = []
    let failures = 0
    const observer = observeWebGlFirstDraw(frame.context, ready => reports.push(ready), {
      onBitmapFailure: () => { failures++ },
    })
    observer.drawn()
    frame.failRead()
    frame.failRead()
    assert.equal(failures, 1)
    assert.deepEqual(reports, [])
    assert.equal(observer.isPending(), false)
    await frame.resolve()
    observer.release()
    frame.failRead()
    assert.equal(failures, 1)
  })

  it("hands an isolated draw error off without sampling the failed frame or a lost context", t => {
    const frame = useFrameCapture(t)
    const reports = []
    let fallbacks = 0
    frame.paintVisiblePixels()
    frame.context.getError = () => 0x0502
    const observe = () => observeWebGlFirstDraw(frame.context, ready => reports.push(ready), {
      fallbackOnDrawError: true,
      onBitmapFailure: () => { fallbacks++ },
    })
    const failedDraw = observe()
    failedDraw.drawn()
    frame.context.getError = () => NO_ERROR
    failedDraw.drawn()
    failedDraw.release()
    assert.equal(fallbacks, 1)

    frame.context.isContextLost = () => true
    const lostContext = observe()
    lostContext.drawn()
    lostContext.release()
    assert.equal(fallbacks, 1)
    assert.equal(frame.receipts.length, 0)
    assert.deepEqual(reports, [])
  })

  it("ignores failed draws and updates from resources that are already gone", t => {
    const frame = useFrameCapture(t)
    const reports = []
    const context = { ...frame.context, getError: () => 0x0502 }
    const failed = observeWebGlFirstDraw(context, (ready) => reports.push(ready))
    failed.drawn()
    context.getError = () => NO_ERROR
    failed.drawn()
    failed.release()

    const released = observeWebGlFirstDraw(context, (ready) => reports.push(ready))
    released.release()
    released.drawn()

    assert.deepEqual(reports, [])
    assert.equal(frame.receipts.length, 0)
  })
})

describe("WebGL trial pixel sampling", () => {
  function trialFrame(t, {
    width = 1600, horizontalRange, hidden = false, visiblePixels = false, readbackMs = 0, classificationMs = 0,
  } = {}) {
    const reads = []
    const offsets = []
    const allocations = []
    const buffers = []
    const fences = []
    const releasedBuffers = []
    const releasedFences = []
    const reports = []
    const frames = new Map()
    let now = 0
    let frameId = 0
    let fenceReady = true
    let readbacks = 0
    const document = Object.assign(new EventTarget(), { visibilityState: hidden ? "hidden" : "visible" })
    const services = {
      document,
      performance: { now: () => now },
      requestAnimationFrame(callback) {
        frames.set(++frameId, callback)
        return frameId
      },
      cancelAnimationFrame: id => frames.delete(id),
    }
    const previous = Object.fromEntries(Object.keys(services).map(key => [
      key, Object.getOwnPropertyDescriptor(globalThis, key),
    ]))
    Object.assign(globalThis, services)
    const canvas = new EventTarget()
    const gl = {
      canvas,
      drawingBufferWidth: width,
      drawingBufferHeight: 800,
      NO_ERROR: 0,
      ALREADY_SIGNALED: 0x911A,
      TIMEOUT_EXPIRED: 0x911B,
      clientWaitSync: () => fenceReady ? gl.ALREADY_SIGNALED : gl.TIMEOUT_EXPIRED,
      getBufferSubData: () => { readbacks++; now += readbackMs },
      getError: () => 0,
      isContextLost: () => false,
      createBuffer() {
        const buffer = {}
        buffers.push(buffer)
        return buffer
      },
      getParameter: () => null,
      bindBuffer: () => {},
      bufferData: (_target, bytes) => allocations.push(bytes),
      readPixels: (x, y, width, height, _format, _type, offset) => {
        reads.push([x, y, width, height])
        offsets.push(offset)
      },
      fenceSync() {
        const fence = {}
        fences.push(fence)
        return fence
      },
      flush: () => {},
      deleteSync: fence => releasedFences.push(fence),
      deleteBuffer: buffer => releasedBuffers.push(buffer),
    }

    const observer = observeWebGLTrialFrame(gl, () => {
      now += classificationMs
      return visiblePixels
    }, ready => reports.push(ready), horizontalRange)
    t.after(() => {
      observer.dispose()
      for (const [key, descriptor] of Object.entries(previous)) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor)
        else delete globalThis[key]
      }
    })

    return {
      reads, offsets, allocations, buffers, fences, releasedBuffers, releasedFences,
      document, canvas, frames, reports, observer,
      setTime: time => { now = time },
      setFenceReady: ready => { fenceReady = ready },
      get readbacks() { return readbacks },
      setVisibility(state) {
        document.visibilityState = state
        document.dispatchEvent(new Event("visibilitychange"))
      },
      runFrame() {
        const next = frames.entries().next().value
        assert.ok(next, "expected one pending fence poll")
        const [id, callback] = next
        frames.delete(id)
        callback()
      },
    }
  }

  function captureTrialSamples(t, focus, horizontalRange, { width, attempts = 1 } = {}) {
    const trial = trialFrame(t, { width, horizontalRange })
    for (let attempt = 0; attempt < attempts; attempt++) {
      trial.setTime(attempt * 200)
      trial.observer.sample(focus)
      trial.runFrame()
    }
    return { reads: trial.reads, offsets: trial.offsets, allocations: trial.allocations, fences: trial.fences.length }
  }

  it("spreads Lightning strips horizontally inside the clipped search range using one pixel buffer and fence", (t) => {
    const { reads, offsets, allocations, fences } = captureTrialSamples(t, undefined, [-0.1, 0.625])
    assert.deepEqual(reads, [
      [452, 214, 192, 5],
      [226, 397, 192, 5],
      [678, 580, 192, 5],
    ])
    assert.deepEqual(offsets, [0, 3840, 7680])
    assert.deepEqual(allocations, [11_520])
    assert.equal(fences, 1)
  })

  it("samples the whole visible width across repeated clipped Lightning attempts", (t) => {
    const { reads, allocations, fences } = captureTrialSamples(t, undefined, [-0.4, 1.2], { width: 960, attempts: 5 })
    assert.deepEqual([...new Set(reads.map(([x]) => x))].sort((a, b) => a - b), [0, 192, 384, 576, 768])
    assert.equal(reads.length, 15)
    assert.deepEqual(allocations, Array(5).fill(11_520))
    assert.equal(fences, 5)
  })

  it("keeps all Fluid strips centered on its fixed horizontal focus", (t) => {
    const { reads } = captureTrialSamples(t, { x: 0.7, y: 0.55 })
    assert.deepEqual(reads, [
      [1024, 253, 192, 5],
      [1024, 437, 192, 5],
      [1024, 621, 192, 5],
    ])
  })

  it("gives a hidden mount its full visible budget, including the first visibility redraw", (t) => {
    const trial = trialFrame(t, { hidden: true, visiblePixels: true })
    trial.setTime(20_000)
    trial.observer.sample()
    assert.equal(trial.fences.length, 0)

    // A renderer can redraw before this observer's visibility listener runs.
    trial.document.visibilityState = "visible"
    trial.observer.sample()
    trial.document.dispatchEvent(new Event("visibilitychange"))
    assert.equal(trial.observer.isPending(), true)
    trial.runFrame()
    assert.deepEqual(trial.reports, [true])
  })

  it("replaces a cancelled fence on the only visibility redraw of a still", (t) => {
    const trial = trialFrame(t, { visiblePixels: true })
    trial.setFenceReady(false)
    trial.observer.sample()
    trial.setTime(50)
    trial.runFrame()
    assert.equal(trial.frames.size, 1)
    trial.setVisibility("hidden")
    assert.equal(trial.observer.isPending(), false)
    assert.equal(trial.frames.size, 0)
    assert.deepEqual(trial.releasedFences, trial.fences)
    assert.deepEqual(trial.releasedBuffers, trial.buffers)
    assert.equal(trial.readbacks, 0)

    trial.setTime(20_050)
    trial.setVisibility("visible")
    trial.setFenceReady(true)
    trial.observer.sample()
    assert.equal(trial.fences.length, 2)
    trial.runFrame()
    assert.deepEqual(trial.reports, [true])
    assert.equal(trial.readbacks, 1)

    trial.canvas.dispatchEvent(new Event("webglcontextlost"))
    trial.observer.dispose()
    assert.deepEqual(trial.reports, [true, false])
    assert.deepEqual(trial.releasedBuffers, trial.buffers)
    assert.deepEqual(trial.releasedFences, trial.fences)
    assert.equal(trial.frames.size, 0)
    assert.equal(getEventListeners(trial.document, "visibilitychange").length, 0)
    assert.equal(getEventListeners(trial.canvas, "webglcontextlost").length, 0)
  })

  it("stops when a pending fence reaches 3.5 seconds of visible time", (t) => {
    const trial = trialFrame(t, { visiblePixels: true })
    trial.setFenceReady(false)
    trial.observer.sample()
    trial.setTime(3_499)
    trial.runFrame()
    assert.equal(trial.observer.isPending(), true)

    trial.setTime(3_500)
    trial.setFenceReady(true)
    trial.runFrame()
    assert.equal(trial.observer.isPending(), false)
    assert.deepEqual(trial.reports, [])
    assert.equal(trial.readbacks, 0)
    assert.equal(trial.frames.size, 0)
    assert.deepEqual(trial.releasedBuffers, trial.buffers)
    assert.deepEqual(trial.releasedFences, trial.fences)
    trial.observer.sample()
    assert.equal(trial.fences.length, 1)
  })

  for (const [stage, readbackMs, classificationMs, ready] of [
    ["in time", 2, 2, true],
    ["after slow readback", 6, 0, false],
    ["after slow classification", 0, 6, false],
  ]) {
    it(`reports verified pixels only within the sample deadline (${stage})`, t => {
      const trial = trialFrame(t, { visiblePixels: true, readbackMs, classificationMs })
      trial.observer.sample()
      trial.setTime(3_495)
      trial.runFrame()

      assert.deepEqual(trial.reports, ready ? [true] : [])
      assert.equal(trial.readbacks, 1)
      assert.equal(trial.observer.isPending(), false)
      assert.deepEqual(trial.releasedBuffers, trial.buffers)
      assert.deepEqual(trial.releasedFences, trial.fences)
    })
  }

  it("enforces the lifetime cap after excluding a hidden interval", (t) => {
    const trial = trialFrame(t, { visiblePixels: true })
    trial.setTime(10_950)
    trial.setVisibility("hidden")
    trial.setTime(30_950)
    trial.setVisibility("visible")
    trial.setTime(30_999)
    trial.observer.sample()
    assert.equal(trial.observer.isPending(), true)

    trial.setTime(31_000)
    trial.runFrame()
    assert.equal(trial.observer.isPending(), false)
    assert.equal(trial.readbacks, 0)
    assert.deepEqual(trial.reports, [])
    trial.observer.sample()
    assert.equal(trial.fences.length, 1)
  })

  it("keeps the nine-attempt limit when hiding cancels one fence", (t) => {
    const trial = trialFrame(t)
    trial.observer.sample()
    trial.setVisibility("hidden")
    trial.setTime(20_000)
    trial.setVisibility("visible")
    for (let attempt = 1; attempt <= 8; attempt++) {
      trial.setTime(20_000 + attempt * 180)
      trial.observer.sample()
      trial.runFrame()
    }

    trial.setTime(21_620)
    trial.observer.sample()
    assert.equal(trial.fences.length, 9)
    assert.equal(trial.readbacks, 8)
    assert.equal(trial.frames.size, 0)
  })
})
