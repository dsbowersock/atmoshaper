import type { Container } from "@tsparticles/engine"

const SAMPLE_SIZE = 128
const SAMPLE_INTERVAL_MS = 150

/** Verify the owned trial canvas after the transferred backing reaches the
 * visible element. The presentation placeholder cannot be read with drawImage. */
export function observeFirefliesTrialFrame(
  container: Container,
  layer: HTMLElement,
  onReady: (ready: boolean) => void,
) {
  const { domElement, renderCanvas } = container.canvas
  if (!domElement || !renderCanvas) return () => {}
  const sample = layer.ownerDocument.createElement("canvas")
  sample.width = SAMPLE_SIZE
  sample.height = SAMPLE_SIZE
  const sampleContext = sample.getContext("2d", { willReadFrequently: true })
  if (!sampleContext) return () => {}

  let ready = false
  let timer = 0
  let frame = 0

  const scheduleSample = (delay: number) => {
    timer = window.setTimeout(() => {
      frame = window.requestAnimationFrame(checkPresentation)
    }, delay)
  }

  const checkPresentation = () => {
    if (container.destroyed || !layer.contains(domElement)) return
    if (document.hidden || !domElement.isConnected || Number(getComputedStyle(layer).opacity) <= 0
      || !renderCanvas.width || !renderCanvas.height
      || domElement.width !== renderCanvas.width || domElement.height !== renderCanvas.height) {
      scheduleSample(SAMPLE_INTERVAL_MS)
      return
    }

    // A static field may have drawn before the layer faded in. Sample the
    // current render backing without asking the particle engine to draw again.
    sampleContext.clearRect(0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
    try {
      sampleContext.drawImage(renderCanvas, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
      const { data } = sampleContext.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
      if (data.some((value, index) => index % 4 === 3 && value > 0)) {
        ready = true
        onReady(true)
        return
      }
    } catch {
      // The trial owns the deadline when the browser refuses readback.
      return
    }
    scheduleSample(SAMPLE_INTERVAL_MS)
  }

  const release = () => {
    window.clearTimeout(timer)
    window.cancelAnimationFrame(frame)
    renderCanvas.removeEventListener("contextlost", release)
    if (ready) {
      ready = false
      onReady(false)
    }
  }
  renderCanvas.addEventListener("contextlost", release)
  scheduleSample(0)
  return release
}
