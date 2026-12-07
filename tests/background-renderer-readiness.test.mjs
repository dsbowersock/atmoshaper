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
  function captureFirstTrialSample(focus, horizontalRange) {
    const reads = []
    const allocations = []
    let fences = 0
    const document = new EventTarget()
    document.visibilityState = "visible"
    Object.assign(globalThis, {
      document,
      requestAnimationFrame: () => 1,
      cancelAnimationFrame: () => {},
    })
    const gl = {
      canvas: new EventTarget(),
      drawingBufferWidth: 1600,
      drawingBufferHeight: 800,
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
      observer.sample(focus)
      return { reads, allocations, fences }
    } finally {
      observer.dispose()
      delete globalThis.document
      delete globalThis.requestAnimationFrame
      delete globalThis.cancelAnimationFrame
    }
  }

  it("spreads Lightning strips horizontally inside the clipped search range using one pixel buffer and fence", () => {
    const { reads, allocations, fences } = captureFirstTrialSample(undefined, [-0.1, 0.625])
    assert.deepEqual(reads, [
      [404, 214, 192, 5],
      [154, 397, 192, 5],
      [654, 580, 192, 5],
    ])
    assert.deepEqual(allocations, [11_520])
    assert.equal(fences, 1)
  })

  it("keeps all Fluid strips centered on its fixed horizontal focus", () => {
    const { reads } = captureFirstTrialSample({ x: 0.7, y: 0.55 })
    assert.deepEqual(reads, [
      [1024, 253, 192, 5],
      [1024, 437, 192, 5],
      [1024, 621, 192, 5],
    ])
  })
})
