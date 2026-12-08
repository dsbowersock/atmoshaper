const SAMPLE_INTERVAL_MS = 180
const SAMPLE_TIMEOUT_MS = 3_500
const TRIAL_PROBE_LIFETIME_MS = 11_000
const MAX_ATTEMPTS = 9
const STRIP_WIDTH = 192
const STRIP_HEIGHT = 5
const STRIP_OFFSETS = [0.27, 0.5, 0.73]
const HORIZONTAL_POSITIONS = [0.5, 0.25, 0.75, 0, 1]

type SampleFocus = { x: number; y: number }

type TrialSample = {
  buffer: WebGLBuffer
  sync: WebGLSync
  byteLength: number
  deadline: number
}

/** Reports visible color on black or meaningful alpha in a sampled final frame. */
export function hasVisibleWebGLTrialPixels(
  pixels: Uint8Array,
  { minimumAlpha = 1, minimumChannel = 0, minimumPixels = 3 } = {},
) {
  let visible = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3]
    const peak = Math.max(pixels[i], pixels[i + 1], pixels[i + 2])
    if (alpha >= minimumAlpha && peak * alpha >= minimumChannel * 255 && ++visible >= minimumPixels) return true
  }
  return false
}

/**
 * Call sample after drawing to the default framebuffer. A single pixel pack
 * buffer holds bounded regions until its GPU fence completes. Reading only
 * after a zero-timeout poll succeeds keeps shader work off the main thread.
 * A normalized horizontal range spreads strips across a renderer's visible area.
 * Static renderers can supply a redraw callback for a bounded retry after a
 * completed sample misses. Continuous renderers sample on their own cadence.
 */
export function observeWebGLTrialFrame(
  gl: WebGL2RenderingContext,
  isVisible: (pixels: Uint8Array) => boolean,
  onReadyChange: (ready: boolean) => void,
  horizontalRange?: readonly [number, number],
  redrawForRetry?: () => void,
) {
  const rangeStart = Math.max(0, Math.min(1, horizontalRange?.[0] ?? 0))
  const rangeEnd = Math.max(0, Math.min(1, horizontalRange?.[1] ?? 1))
  let pending: TrialSample | null = null
  let frame = 0
  let retryTimeout: number | undefined
  let attempts = 0
  let nextSampleAt = 0
  const deadline = performance.now() + TRIAL_PROBE_LIFETIME_MS
  let stopped = false
  let ready = false

  function releaseSample() {
    if (!pending) return
    gl.deleteSync(pending.sync)
    gl.deleteBuffer(pending.buffer)
    pending = null
  }

  function cancelPendingWork() {
    cancelAnimationFrame(frame)
    if (retryTimeout !== undefined) window.clearTimeout(retryTimeout)
    retryTimeout = undefined
    releaseSample()
  }

  function stop() {
    stopped = true
    cancelPendingWork()
  }

  function cancelHiddenSample() {
    if (document.visibilityState === "hidden") cancelPendingWork()
  }

  function dispose() {
    stop()
    gl.canvas.removeEventListener("webglcontextlost", dispose)
    document.removeEventListener("visibilitychange", cancelHiddenSample)
    if (ready) {
      ready = false
      onReadyChange(false)
    }
  }

  function scheduleRetry() {
    if (!redrawForRetry) return
    const now = performance.now()
    if (Math.max(now, nextSampleAt) >= deadline || attempts >= MAX_ATTEMPTS) {
      stop()
      return
    }
    retryTimeout = window.setTimeout(() => {
      retryTimeout = undefined
      if (performance.now() >= deadline || gl.isContextLost()) {
        stop()
      } else if (!stopped && document.visibilityState === "visible") {
        redrawForRetry()
      }
    }, Math.ceil(Math.max(0, nextSampleAt - now)))
  }

  function poll() {
    if (!pending || stopped) return
    if (performance.now() >= pending.deadline || gl.isContextLost()) {
      stop()
      return
    }

    const status = gl.clientWaitSync(pending.sync, 0, 0)
    if (status === gl.TIMEOUT_EXPIRED) {
      frame = requestAnimationFrame(poll)
      return
    }
    if (status !== gl.ALREADY_SIGNALED && status !== gl.CONDITION_SATISFIED) {
      stop()
      return
    }

    const previous = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING) as WebGLBuffer | null
    const pixels = new Uint8Array(pending.byteLength)
    try {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pending.buffer)
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels)
    } catch {
      stop()
      return
    } finally {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, previous)
      releaseSample()
    }
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) {
      stop()
      return
    }
    if (isVisible(pixels)) {
      stop()
      ready = true
      onReadyChange(true)
    } else {
      scheduleRetry()
    }
  }

  /** Optional focus is in normalized bottom-left framebuffer coordinates. */
  function sample(focus?: SampleFocus) {
    if (stopped || isPending() || document.visibilityState === "hidden" || gl.isContextLost()) return
    const now = performance.now()
    if (now >= deadline || attempts >= MAX_ATTEMPTS) {
      stop()
      return
    }
    if (now < nextSampleAt) return

    const width = Math.min(gl.drawingBufferWidth, STRIP_WIDTH)
    const height = Math.min(gl.drawingBufferHeight, STRIP_HEIGHT)
    if (width < 2 || height < 2) return

    const buffer = gl.createBuffer()
    if (!buffer) {
      stop()
      return
    }
    const bytesPerStrip = width * height * 4
    const byteLength = bytesPerStrip * STRIP_OFFSETS.length
    const previous = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING) as WebGLBuffer | null
    const sampleIndex = attempts++
    const position = HORIZONTAL_POSITIONS[sampleIndex % HORIZONTAL_POSITIONS.length] ?? 0.5
    const maxX = gl.drawingBufferWidth - width
    const maxY = gl.drawingBufferHeight - height
    // Span legal strip origins so a clipped range retains coverage at the edges.
    const left = Math.max(0, Math.min(maxX, rangeStart * gl.drawingBufferWidth - width / 2))
    const right = Math.max(0, Math.min(maxX, rangeEnd * gl.drawingBufferWidth - width / 2))
    const fixedX = Math.floor(focus
      ? Math.max(0, Math.min(maxX, focus.x * gl.drawingBufferWidth - width / 2))
      : maxX * position)
    nextSampleAt = now + SAMPLE_INTERVAL_MS
    let sync: WebGLSync | null
    try {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
      gl.bufferData(gl.PIXEL_PACK_BUFFER, byteLength, gl.STREAM_READ)
      for (const [index, offset] of STRIP_OFFSETS.entries()) {
        let x = fixedX
        if (horizontalRange) {
          // Rotate strip positions across attempts to cover different x/y pairs.
          const stripIndex = sampleIndex * STRIP_OFFSETS.length + index
          const fraction = HORIZONTAL_POSITIONS[stripIndex % HORIZONTAL_POSITIONS.length] ?? 0.5
          x = Math.round(left + (right - left) * fraction)
        }
        const y = Math.floor(focus
          ? Math.max(0, Math.min(maxY, (focus.y + offset - 0.5) * gl.drawingBufferHeight - height / 2))
          : maxY * offset)
        gl.readPixels(x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, index * bytesPerStrip)
      }
      sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    } catch {
      gl.deleteBuffer(buffer)
      stop()
      return
    } finally {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, previous)
    }
    if (!sync) {
      gl.deleteBuffer(buffer)
      stop()
      return
    }

    pending = { buffer, sync, byteLength, deadline: Math.min(deadline, now + SAMPLE_TIMEOUT_MS) }
    gl.flush()
    frame = requestAnimationFrame(poll)
  }

  // Keep new draws off the GPU until the fence completes or the retry is due.
  function isPending() {
    return pending !== null || retryTimeout !== undefined
  }

  gl.canvas.addEventListener("webglcontextlost", dispose)
  document.addEventListener("visibilitychange", cancelHiddenSample)
  return {
    sample,
    dispose,
    isPending,
  }
}
