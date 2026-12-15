import { hasVisibleWebGLTrialPixels } from "./observe-webgl-trial-frame.ts"

const MAX_SAMPLE_EDGE = 64
const WEBGL1_SAMPLE_POSITIONS = [.25, .5, .75]
const SAMPLE_INTERVAL_MS = 180
const MAX_SAMPLES = 4
const SAMPLE_WINDOW_MS = 11_000

/** Returns whether the browser can inspect an owned bitmap off the UI thread. */
export function canObserveWebGlBitmap() {
  return typeof createImageBitmap === "function" && typeof Worker === "function" && typeof OffscreenCanvas === "function"
}

/** Only previews request readiness. Capture inside the draw while WebGL's
 * framebuffer is valid, then inspect the small bitmap off the UI thread.
 */
export function observeWebGlFirstDraw(
  context: WebGLRenderingContext,
  onReady: (ready: boolean) => void,
  { minimumChannel = 1, minimumAlpha = 1, minimumPixels = 1, onBitmapFailure, fallbackOnResize = false, fallbackOnDrawError = false, allowWebGL1Readback = false }: {
    minimumChannel?: number
    minimumAlpha?: number
    minimumPixels?: number
    onBitmapFailure?: () => void
    fallbackOnResize?: boolean
    /** Allow the renderer to sample a fresh frame after an isolated draw error. */
    fallbackOnDrawError?: boolean
    /** Opt in only for trials whose WebGL 1 renderer has no alternate verification path. */
    allowWebGL1Readback?: boolean
  } = {},
) {
  const start = performance.now()
  let deadline = start + SAMPLE_WINDOW_MS
  let hiddenSince = document.visibilityState === "visible" ? undefined : start
  let nextSampleAt = 0
  let samples = 0
  let pending = false
  let useReadback = false
  let awaitingVisibleSample = false
  let stopped = false
  let ready = false
  let reader: Worker | undefined
  let timeout: number | undefined
  let retryTimeout: number | undefined
  let redrawStill: (() => void) | undefined
  let measuredWidth = context.drawingBufferWidth
  let measuredHeight = context.drawingBufferHeight
  let framebufferRevision = 0
  let sampleInvalidated = false
  const canvas = context.canvas
  let canvasAttributes: MutationObserver | undefined
  if (typeof HTMLCanvasElement !== "undefined" && typeof MutationObserver === "function" && canvas instanceof HTMLCanvasElement) {
    // Assigning width or height resets the framebuffer, even at the same size.
    canvasAttributes = new MutationObserver(() => { framebufferRevision += 1 })
    canvasAttributes.observe(canvas, { attributes: true, attributeFilter: ["width", "height"] })
  }

  function observeFramebuffer() {
    const { drawingBufferWidth, drawingBufferHeight } = context
    const attributesChanged = (canvasAttributes?.takeRecords().length ?? 0) > 0
    if (attributesChanged || drawingBufferWidth !== measuredWidth || drawingBufferHeight !== measuredHeight) {
      measuredWidth = drawingBufferWidth
      measuredHeight = drawingBufferHeight
      framebufferRevision += 1
    }
    return framebufferRevision
  }

  function stop() {
    if (stopped) return
    stopped = true
    document.removeEventListener("visibilitychange", handleVisibilityChange)
    canvasAttributes?.disconnect()
    reader?.terminate()
    reader = undefined
    if (timeout !== undefined) window.clearTimeout(timeout)
    if (retryTimeout !== undefined) window.clearTimeout(retryTimeout)
  }

  function failBitmap() {
    if (stopped) return
    if (allowWebGL1Readback && !useReadback && !context.isContextLost() && performance.now() < deadline) {
      // The bitmap can fail after the draw. Read pixels only on a fresh draw
      // while its default framebuffer is valid.
      useReadback = true
      if (pending) samples -= 1
      pending = false
      awaitingVisibleSample = false
      reader?.terminate()
      reader = undefined
      scheduleStillRetry(performance.now())
      return
    }
    stop()
    if (!context.isContextLost()) onBitmapFailure?.()
  }

  function release() {
    stop()
    canvas.removeEventListener("webglcontextlost", release)
    if (ready) {
      ready = false
      onReady(false)
    }
  }

  function scheduleDeadline() {
    if (timeout !== undefined) return
    timeout = window.setTimeout(() => {
      timeout = undefined
      if (document.visibilityState !== "visible") return
      if (pending || awaitingVisibleSample) failBitmap()
      else finishExhaustedSamples()
    }, Math.max(0, deadline - performance.now()))
  }

  function handleVisibilityChange() {
    const now = performance.now()
    if (document.visibilityState !== "visible") {
      if (hiddenSince === undefined) {
        hiddenSince = now
        if (pending) {
          // Refund this invisible attempt and retire its worker. A late reply
          // cannot block or settle the capture from the resumed still frame.
          pending = false
          awaitingVisibleSample = true
          samples -= 1
          nextSampleAt = now
          reader?.terminate()
          reader = undefined
        }
      }
      if (timeout !== undefined) window.clearTimeout(timeout)
      if (retryTimeout !== undefined) window.clearTimeout(retryTimeout)
      timeout = retryTimeout = undefined
    } else if (hiddenSince !== undefined) {
      // The renderer's visibility redraw can spend only the visible budget.
      const hiddenDuration = now - hiddenSince
      deadline += hiddenDuration
      nextSampleAt += hiddenDuration
      hiddenSince = undefined
      if (reader || awaitingVisibleSample) scheduleDeadline()
    }
  }

  canvas.addEventListener("webglcontextlost", release)
  document.addEventListener("visibilitychange", handleVisibilityChange)

  function finishExhaustedSamples() {
    // A resize can invalidate every sample without proving that the new
    // framebuffer is blank. Opt-in renderers can verify a fresh draw.
    if (fallbackOnResize && sampleInvalidated) failBitmap()
    else stop()
  }

  function scheduleStillRetry(now: number) {
    if (stopped || document.visibilityState !== "visible") return
    if (samples >= MAX_SAMPLES || Math.max(now, nextSampleAt) >= deadline) {
      finishExhaustedSamples()
      return
    }
    if (!redrawStill) return

    // A static renderer may have drawn its final resized frame while the
    // previous sample was pending. Reproduce the current framebuffer.
    retryTimeout = window.setTimeout(() => {
      retryTimeout = undefined
      if (document.visibilityState !== "visible") return
      if (context.isContextLost()) stop()
      else if (performance.now() >= deadline) finishExhaustedSamples()
      else redrawStill?.()
    }, Math.ceil(Math.max(0, nextSampleAt - now)))
  }

  function sampleMissed(revision: number) {
    if (stopped) return
    const now = performance.now()
    // A pending capture timed out even when its reply beats the timer callback.
    if (document.visibilityState === "visible" && now >= deadline) {
      failBitmap()
      return
    }
    // A capture invalidated by visibility or resize cannot prove a blank frame.
    // Retry with the existing cadence and visible deadline.
    if (document.visibilityState !== "visible") samples -= 1
    else if (observeFramebuffer() !== revision) {
      if (fallbackOnResize) sampleInvalidated = true
      else samples -= 1
    }
    pending = false
    scheduleStillRetry(now)
  }

  function readWebGL1Sample(width: number, height: number) {
    // Small strips from nine regions cover both the central subject and
    // peripheral artwork without reading a full framebuffer on WebGL 1.
    const stripHeight = Math.min(3, height)
    const pixels = new Uint8Array(width * stripHeight * 4 * WEBGL1_SAMPLE_POSITIONS.length ** 2)
    let byteOffset = 0
    const { drawingBufferWidth, drawingBufferHeight } = context
    for (const row of WEBGL1_SAMPLE_POSITIONS) {
      for (const column of WEBGL1_SAMPLE_POSITIONS) {
        const x = Math.floor((drawingBufferWidth - width) * column)
        const y = Math.floor((drawingBufferHeight - stripHeight) * row)
        const nextOffset = byteOffset + width * stripHeight * 4
        context.readPixels(x, y, width, stripHeight, context.RGBA, context.UNSIGNED_BYTE, pixels.subarray(byteOffset, nextOffset))
        byteOffset = nextOffset
      }
    }
    return context.getError() === context.NO_ERROR
      && hasVisibleWebGLTrialPixels(pixels, { minimumAlpha, minimumChannel, minimumPixels })
      && pixels.some((channel, index) => channel !== pixels[index % 4])
  }

  return {
    drawn(redraw?: () => void) {
      if (stopped) return
      // A visibility redraw can run before the observer's listener.
      if (hiddenSince !== undefined || document.visibilityState !== "visible") handleVisibilityChange()
      const revision = observeFramebuffer()
      redrawStill = redraw
      if (retryTimeout !== undefined && !redraw) {
        window.clearTimeout(retryTimeout)
        retryTimeout = undefined
      }
      if (pending || retryTimeout !== undefined || document.visibilityState !== "visible") return
      const now = performance.now()
      if (samples >= MAX_SAMPLES || now >= deadline) {
        finishExhaustedSamples()
        return
      }
      if (now < nextSampleAt) {
        if (redraw) scheduleStillRetry(now)
        return
      }

      const { drawingBufferWidth, drawingBufferHeight } = context
      if (drawingBufferWidth < 2 || drawingBufferHeight < 2) return
      if (!useReadback && !canObserveWebGlBitmap()) {
        if (!allowWebGL1Readback) {
          failBitmap()
          return
        }
        useReadback = true
      }
      if (context.isContextLost()) {
        stop()
        return
      }
      if (context.getError() !== context.NO_ERROR) {
        if (fallbackOnDrawError) failBitmap()
        else stop()
        return
      }

      const width = Math.min(drawingBufferWidth, MAX_SAMPLE_EDGE)
      const height = Math.min(drawingBufferHeight, MAX_SAMPLE_EDGE)
      const isCurrent = () => performance.now() < deadline && document.visibilityState === "visible"
        && !context.isContextLost() && observeFramebuffer() === revision
      nextSampleAt = now + SAMPLE_INTERVAL_MS
      samples += 1
      if (useReadback) {
        if (readWebGL1Sample(width, height) && isCurrent()) {
          stop()
          ready = true
          onReady(true)
        } else {
          scheduleStillRetry(performance.now())
        }
        return
      }

      pending = true
      awaitingVisibleSample = false

      try {
        if (!reader) {
          reader = new Worker(new URL("./observe-webgl-first-draw.worker.ts", import.meta.url), { type: "module" })
          scheduleDeadline()
        }
        const captureReader = reader
        const ownsCapture = () => !stopped && reader === captureReader
        captureReader.onerror = event => {
          event.preventDefault()
          if (ownsCapture()) failBitmap()
        }
        captureReader.onmessage = (event: MessageEvent<boolean>) => {
          if (!ownsCapture()) return
          pending = false
          if (event.data === true && isCurrent()) {
            stop()
            ready = true
            onReady(true)
          } else {
            sampleMissed(revision)
          }
        }

        void createImageBitmap(context.canvas, { resizeWidth: width, resizeHeight: height, resizeQuality: "low" })
          .then(bitmap => {
            if (!ownsCapture()) {
              bitmap.close()
              return
            }
            if (!isCurrent()) {
              bitmap.close()
              sampleMissed(revision)
              return
            }
            try {
              if (bitmap.width === width && bitmap.height === height) {
                captureReader.postMessage({ bitmap, minimumChannel, minimumAlpha, minimumPixels }, [bitmap])
                return
              }
            } catch {
              // A blocked transfer cannot provide a sample on this canvas.
            }
            bitmap.close()
            failBitmap()
          }, () => { if (ownsCapture()) failBitmap() })
      } catch {
        failBitmap()
      }
    },
    isPending() { return pending && !stopped },
    isStopped() { return stopped },
    release,
  }
}
