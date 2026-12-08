const MAX_SAMPLE_EDGE = 64
const SAMPLE_INTERVAL_MS = 180
const MAX_SAMPLES = 4
const SAMPLE_WINDOW_MS = 11_000

/** Only previews request readiness. Capture inside the draw while WebGL's
 * framebuffer is valid, then inspect the small bitmap off the UI thread.
 */
export function observeWebGlFirstDraw(
  context: WebGLRenderingContext,
  onReady: (ready: boolean) => void,
) {
  const deadline = performance.now() + SAMPLE_WINDOW_MS
  let nextSampleAt = 0
  let samples = 0
  let pending = false
  let stopped = false
  let ready = false
  let reader: Worker | undefined
  let timeout: number | undefined

  function stop() {
    if (stopped) return
    stopped = true
    reader?.terminate()
    reader = undefined
    if (timeout !== undefined) window.clearTimeout(timeout)
  }

  return {
    drawn() {
      if (stopped || pending) return
      const now = performance.now()
      if (samples >= MAX_SAMPLES || now >= deadline) {
        stop()
        return
      }
      if (now < nextSampleAt || document.visibilityState !== "visible") return

      const { drawingBufferWidth, drawingBufferHeight } = context
      if (drawingBufferWidth < 2 || drawingBufferHeight < 2) return
      if (typeof createImageBitmap !== "function" || typeof Worker !== "function" || typeof OffscreenCanvas !== "function"
        || context.isContextLost() || context.getError() !== context.NO_ERROR) {
        stop()
        return
      }

      const width = Math.min(drawingBufferWidth, MAX_SAMPLE_EDGE)
      const height = Math.min(drawingBufferHeight, MAX_SAMPLE_EDGE)
      const isCurrent = () => !stopped && performance.now() < deadline && document.visibilityState === "visible"
        && !context.isContextLost() && drawingBufferWidth === context.drawingBufferWidth
        && drawingBufferHeight === context.drawingBufferHeight
      nextSampleAt = now + SAMPLE_INTERVAL_MS
      samples += 1
      pending = true

      try {
        if (!reader) {
          reader = new Worker(new URL("./observe-webgl-first-draw.worker.ts", import.meta.url), { type: "module" })
          reader.onerror = event => {
            event.preventDefault()
            stop()
          }
          timeout = window.setTimeout(stop, deadline - now)
        }
        reader.onmessage = (event: MessageEvent<boolean>) => {
          pending = false
          if (event.data === true && isCurrent()) {
            stop()
            ready = true
            onReady(true)
          } else if (samples >= MAX_SAMPLES) {
            stop()
          }
        }

        void createImageBitmap(context.canvas, { resizeWidth: width, resizeHeight: height, resizeQuality: "low" })
          .then(bitmap => {
            try {
              if (reader && isCurrent() && bitmap.width === width && bitmap.height === height) {
                reader.postMessage(bitmap, [bitmap])
                return
              }
            } catch {
              stop()
            }
            pending = false
            bitmap.close()
          }, stop)
      } catch {
        stop()
      }
    },
    release() {
      stop()
      if (!ready) return
      ready = false
      onReady(false)
    },
  }
}
