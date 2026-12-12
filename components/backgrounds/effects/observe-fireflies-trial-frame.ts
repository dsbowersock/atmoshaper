import type { Container, IContainerPlugin } from "@tsparticles/engine"

const SAMPLE_SIZE = 128
const SAMPLE_INTERVAL_MS = 150

/** Checks the trial's final composited pixels without changing engine registration.
 * The render manager caches hooks, so rebuild its list after removing this hook. */
export function observeFirefliesTrialFrame(
  container: Container,
  layer: HTMLElement,
  onReady: (ready: boolean) => void,
) {
  const sample = document.createElement("canvas")
  sample.width = SAMPLE_SIZE
  sample.height = SAMPLE_SIZE
  const sampleContext = sample.getContext("2d", { willReadFrequently: true })
  if (!sampleContext) return () => {}

  let nextSampleAt = 0
  let waiting = true
  let cancelled = false
  let ready = false
  const detach = () => {
    const index = container.plugins.indexOf(plugin)
    if (index < 0) return
    container.plugins.splice(index, 1)
    if (!container.destroyed) container.canvas.render.initPlugins()
  }
  const settle = (visible: boolean) => {
    waiting = false
    // Let the engine finish iterating its current draw layer before changing it.
    queueMicrotask(() => {
      detach()
      if (visible && !cancelled && !container.destroyed) {
        ready = true
        onReady(true)
      }
    })
  }
  const plugin: IContainerPlugin = {
    drawSettingsCleanup(context) {
      if (!waiting) return
      const now = performance.now()
      if (now < nextSampleAt) return
      // The trial owns the startup deadline. Limit readback while it waits for
      // the normal Fireflies fade and the first nontransparent particle pixels.
      nextSampleAt = now + SAMPLE_INTERVAL_MS
      if (!layer.isConnected || Number(getComputedStyle(layer).opacity) <= 0) return
      const source = context.canvas
      if (!source.width || !source.height) return
      try {
        sampleContext.clearRect(0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
        sampleContext.drawImage(source, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
        const { data } = sampleContext.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
        if (data.some((value, index) => index % 4 === 3 && value > 0)) settle(true)
      } catch {
        settle(false)
      }
    },
  }

  container.plugins.push(plugin)
  container.canvas.render.initPlugins()
  const renderCanvas = container.canvas.renderCanvas
  const release = () => {
    cancelled = true
    waiting = false
    detach()
    renderCanvas?.removeEventListener("contextlost", release)
    if (ready) {
      ready = false
      onReady(false)
    }
  }
  renderCanvas?.addEventListener("contextlost", release)
  return release
}
