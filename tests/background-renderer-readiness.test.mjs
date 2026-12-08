import assert from "node:assert/strict"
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

describe("preview WebGL draw readiness", () => {
  const NO_ERROR = 0

  it("checks a submitted draw once and resets readiness when the resources are released", () => {
    const reports = []
    let errorChecks = 0
    const context = {
      NO_ERROR,
      isContextLost: () => false,
      getError: () => {
        errorChecks++
        return NO_ERROR
      },
    }
    const observer = observeWebGlFirstDraw(context, (ready) => reports.push(ready))

    observer.drawn()
    observer.drawn()
    observer.release()
    observer.release()

    assert.equal(errorChecks, 1)
    assert.deepEqual(reports, [true, false])
  })

  it("ignores failed draws and updates from resources that are already gone", () => {
    const reports = []
    const context = {
      NO_ERROR,
      isContextLost: () => false,
      getError: () => 0x0502,
    }
    const failed = observeWebGlFirstDraw(context, (ready) => reports.push(ready))
    failed.drawn()
    context.getError = () => NO_ERROR
    failed.drawn()
    failed.release()

    const released = observeWebGlFirstDraw(context, (ready) => reports.push(ready))
    released.release()
    released.drawn()

    assert.deepEqual(reports, [])
  })
})

describe("WebGL trial pixel sampling", () => {
  function captureTrialSamples(focus, horizontalRange, { width = 1600, attempts = 1 } = {}) {
    const reads = []
    const allocations = []
    let fences = 0
    let nextFrame
    let now = 0
    const originalPerformance = globalThis.performance
    const document = new EventTarget()
    document.visibilityState = "visible"
    Object.assign(globalThis, {
      document,
      performance: { now: () => now },
      requestAnimationFrame: (callback) => {
        nextFrame = callback
        return 1
      },
      cancelAnimationFrame: () => {},
    })
    const gl = {
      canvas: new EventTarget(),
      drawingBufferWidth: width,
      drawingBufferHeight: 800,
      NO_ERROR: 0,
      ALREADY_SIGNALED: 0x911A,
      clientWaitSync: () => 0x911A,
      getBufferSubData: () => {},
      getError: () => 0,
      isContextLost: () => false,
      createBuffer: () => ({}),
      getParameter: () => null,
      bindBuffer: () => {},
      bufferData: (_target, bytes) => allocations.push(bytes),
      readPixels: (...args) => reads.push(args.slice(0, 4)),
      fenceSync: () => {
        fences++
        return {}
      },
      flush: () => {},
      deleteSync: () => {},
      deleteBuffer: () => {},
    }

    const observer = observeWebGLTrialFrame(gl, () => false, () => {}, horizontalRange)
    try {
      for (let attempt = 0; attempt < attempts; attempt++) {
        observer.sample(focus)
        nextFrame()
        now += 200
      }
      return { reads, allocations, fences }
    } finally {
      observer.dispose()
      delete globalThis.document
      delete globalThis.requestAnimationFrame
      delete globalThis.cancelAnimationFrame
      globalThis.performance = originalPerformance
    }
  }

  it("spreads Lightning strips horizontally inside the clipped search range using one pixel buffer and fence", () => {
    const { reads, allocations, fences } = captureTrialSamples(undefined, [-0.1, 0.625])
    assert.deepEqual(reads, [
      [452, 214, 192, 5],
      [226, 397, 192, 5],
      [678, 580, 192, 5],
    ])
    assert.deepEqual(allocations, [11_520])
    assert.equal(fences, 1)
  })

  it("samples the whole visible width across repeated clipped Lightning attempts", () => {
    const { reads, allocations, fences } = captureTrialSamples(undefined, [-0.4, 1.2], { width: 960, attempts: 5 })
    assert.deepEqual([...new Set(reads.map(([x]) => x))].sort((a, b) => a - b), [0, 192, 384, 576, 768])
    assert.equal(reads.length, 15)
    assert.deepEqual(allocations, Array(5).fill(11_520))
    assert.equal(fences, 5)
  })

  function verifyStaticRetry(run) {
    let now = 0
    let animationFrame
    let timer
    let attempts = 0
    let visible = false
    let releasedFences = 0
    const reports = []
    const originalPerformance = globalThis.performance
    const document = Object.assign(new EventTarget(), { visibilityState: "visible" })
    Object.assign(globalThis, {
      document,
      performance: { now: () => now },
      requestAnimationFrame(callback) {
        animationFrame = callback
        return 1
      },
      cancelAnimationFrame() { animationFrame = undefined },
      window: {
        setTimeout(callback, delay) {
          assert.equal(timer, undefined)
          timer = { callback, at: now + delay }
          return 1
        },
        clearTimeout() { timer = undefined },
      },
    })
    const gl = {
      canvas: new EventTarget(),
      drawingBufferWidth: 340,
      drawingBufferHeight: 700,
      NO_ERROR: 0,
      ALREADY_SIGNALED: 0x911A,
      clientWaitSync: () => 0x911A,
      getBufferSubData: () => {},
      getError: () => 0,
      isContextLost: () => false,
      createBuffer: () => ({}),
      getParameter: () => null,
      bindBuffer: () => {},
      bufferData: () => {},
      readPixels: () => {},
      fenceSync: () => { attempts++; return {} },
      flush: () => {},
      deleteSync: () => { releasedFences++ },
      deleteBuffer: () => {},
    }
    const observer = observeWebGLTrialFrame(gl, () => visible, (ready) => reports.push(ready),
      [0, 1], () => observer.sample())
    function advance(to) {
      now = to
      if (timer && to >= timer.at) {
        const { callback } = timer
        timer = undefined
        callback()
      }
    }
    function poll(at) {
      now = at
      const callback = animationFrame
      animationFrame = undefined
      callback()
    }
    try {
      observer.sample()
      run({
        advance, poll, observer, gl, document, reports,
        showNext: () => { visible = true },
        inspect: () => ({ attempts, retryAt: timer?.at, releasedFences }),
      })
    } finally {
      observer.dispose()
      delete globalThis.window
      delete globalThis.document
      delete globalThis.requestAnimationFrame
      delete globalThis.cancelAnimationFrame
      globalThis.performance = originalPerformance
    }
  }

  it("retries a missed still after the existing interval, only after the fence clears", () => {
    verifyStaticRetry(({ advance, poll, observer, reports, showNext, inspect }) => {
      advance(100)
      assert.equal(inspect().attempts, 1)
      poll(110)
      assert.deepEqual(inspect(), { attempts: 1, retryAt: 180, releasedFences: 1 })
      assert.equal(observer.isPending(), true)
      observer.sample()
      advance(179)
      assert.equal(inspect().attempts, 1)
      advance(180)
      assert.deepEqual(inspect(), { attempts: 2, retryAt: undefined, releasedFences: 1 })
      showNext()
      poll(190)
      assert.deepEqual(reports, [true])
      assert.equal(observer.isPending(), false)
    })
  })

  it("stops missed still retries on budget expiry or invalidation", () => {
    verifyStaticRetry(({ advance, poll, inspect }) => {
      for (let index = 0; index < 9; index++) {
        advance(index * 180)
        poll(index * 180 + 10)
      }
      assert.deepEqual(inspect(), { attempts: 9, retryAt: undefined, releasedFences: 9 })
    })
    verifyStaticRetry(({ advance, poll, inspect }) => {
      poll(10)
      advance(11_000)
      assert.deepEqual(inspect(), { attempts: 1, retryAt: undefined, releasedFences: 1 })
    })
    for (const invalidate of [
      ({ observer }) => observer.dispose(),
      ({ gl }) => gl.canvas.dispatchEvent(new Event("webglcontextlost")),
      ({ document }) => {
        document.visibilityState = "hidden"
        document.dispatchEvent(new Event("visibilitychange"))
      },
    ]) {
      verifyStaticRetry(fixture => {
        fixture.poll(10)
        assert.equal(fixture.inspect().retryAt, 180)
        invalidate(fixture)
        assert.equal(fixture.inspect().retryAt, undefined)
        fixture.advance(500)
        assert.deepEqual(fixture.inspect(), { attempts: 1, retryAt: undefined, releasedFences: 1 })
      })
    }
  })

  it("keeps all Fluid strips centered on its fixed horizontal focus", () => {
    const { reads } = captureTrialSamples({ x: 0.7, y: 0.55 })
    assert.deepEqual(reads, [
      [1024, 253, 192, 5],
      [1024, 437, 192, 5],
      [1024, 621, 192, 5],
    ])
  })
})
