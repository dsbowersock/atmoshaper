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
 */
export function observeWebGLTrialFrame(
  gl: WebGL2RenderingContext,
  isVisible: (pixels: Uint8Array) => boolean,
  onReadyChange: (ready: boolean) => void,
  horizontalRange?: readonly [number, number],
) {
  const rangeStart = Math.max(0, Math.min(1, horizontalRange?.[0] ?? 0))
  const rangeEnd = Math.max(0, Math.min(1, horizontalRange?.[1] ?? 1))
  let pending: TrialSample | null = null
  let frame = 0
  let attempts = 0
  let nextSampleAt = 0
  const start = performance.now()
  let deadline = start + TRIAL_PROBE_LIFETIME_MS
  let hiddenSince = document.visibilityState === "visible" ? undefined : start
  let stopped = false
  let ready = false
  let retryTimer: number | undefined
  let redrawStill: (() => void) | undefined

  function cancelStillRetry() {
    if (retryTimer === undefined) return
    window.clearTimeout(retryTimer)
    retryTimer = undefined
  }

  function scheduleStillRetry(now: number) {
    if (!redrawStill || retryTimer !== undefined || attempts >= MAX_ATTEMPTS || Math.max(now, nextSampleAt) >= deadline) return
    // The still has no animation callback to replenish a blank sample.
    retryTimer = window.setTimeout(() => {
      retryTimer = undefined
      const deliveredAt = performance.now()
      if (deliveredAt < deadline && updateVisibility(deliveredAt) && !gl.isContextLost()) redrawStill?.()
    }, Math.ceil(Math.max(0, nextSampleAt - now)))
  }

  function releaseSample() {
    if (!pending) return
    gl.deleteSync(pending.sync)
    gl.deleteBuffer(pending.buffer)
    pending = null
  }

  function stop() {
    stopped = true
    cancelStillRetry()
    cancelAnimationFrame(frame)
    releaseSample()
  }

  function updateVisibility(now: number) {
    if (document.visibilityState !== "visible") {
      hiddenSince ??= now
      cancelStillRetry()
      if (pending) {
        cancelAnimationFrame(frame)
        releaseSample()
        // A still renderer may only redraw once on resume. Make that redraw
        // eligible after the abandoned fence without refunding its attempt.
        nextSampleAt = Math.min(nextSampleAt, now)
      }
      return false
    }
    if (hiddenSince !== undefined) {
      // Spending the visible budget resumes even if a redraw runs before the
      // document's visibility listener. An abandoned fence still used a slot.
      const hiddenDuration = now - hiddenSince
      deadline += hiddenDuration
      nextSampleAt += hiddenDuration
      hiddenSince = undefined
    }
    return true
  }

  function handleVisibilityChange() {
    if (!stopped) updateVisibility(performance.now())
  }

  function dispose() {
    stop()
    gl.canvas.removeEventListener("webglcontextlost", dispose)
    document.removeEventListener("visibilitychange", handleVisibilityChange)
    if (ready) {
      ready = false
      onReadyChange(false)
    }
  }

  function poll() {
    if (!pending || stopped) return
    const now = performance.now()
    if (!updateVisibility(now)) return
    if (now >= pending.deadline || gl.isContextLost()) {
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

    const sampleDeadline = pending.deadline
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
    const visible = isVisible(pixels)
    // Readback and classification can finish after the fence's deadline.
    if (performance.now() >= sampleDeadline) {
      stop()
      return
    }
    if (visible) {
      stop()
      ready = true
      onReadyChange(true)
    } else {
      scheduleStillRetry(performance.now())
    }
  }

  /** Optional focus is in normalized bottom-left framebuffer coordinates. */
  function sample(focus?: SampleFocus, redraw?: () => void) {
    if (stopped) return
    redrawStill = redraw
    if (!redraw) cancelStillRetry()
    const now = performance.now()
    if (!updateVisibility(now) || pending || gl.isContextLost()) return
    if (now >= deadline || attempts >= MAX_ATTEMPTS) {
      stop()
      return
    }
    if (now < nextSampleAt) {
      scheduleStillRetry(now)
      return
    }
    cancelStillRetry()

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

  gl.canvas.addEventListener("webglcontextlost", dispose)
  document.addEventListener("visibilitychange", handleVisibilityChange)
  return {
    sample,
    dispose,
    // Heavy trial startup renderers can avoid queuing more GPU work behind the sample fence.
    isPending: () => pending !== null,
  }
}
