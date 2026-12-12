import type { Container } from "@tsparticles/engine"

export const stockFirefliesFpsLimit = 45
const measuredS22FirefliesFpsLimit = 62

/** Apply the measured cap without restarting the engine or changing elapsed particle time. */
export function attachMeasuredFirefliesCap(container: Container): (() => void) | undefined {
  const { domElement } = container.canvas
  if (!domElement || container.destroyed) return

  let changedLimit = false
  const restore = () => {
    if (changedLimit && container.fpsLimit === measuredS22FirefliesFpsLimit) {
      container.fpsLimit = stockFirefliesFpsLimit
    }
    changedLimit = false
  }

  const update = () => {
    const backing = container.canvas.renderCanvas
    const measuredGeometry = domElement.isConnected && !document.hidden
      && window.innerWidth === 823 && window.innerHeight === 384 && window.devicePixelRatio === 3.75
      && domElement.offsetWidth === 823 && domElement.offsetHeight === 384
      && backing?.width === 3086 && backing.height === 1440
    if (container.destroyed || !measuredGeometry) {
      restore()
      return
    }
    if (container.fpsLimit === stockFirefliesFpsLimit) {
      container.fpsLimit = measuredS22FirefliesFpsLimit
      changedLimit = true
    }
  }

  const observer = new ResizeObserver(update)
  observer.observe(domElement)
  window.addEventListener("resize", update)
  document.addEventListener("visibilitychange", update)
  update()
  return () => {
    observer.disconnect()
    window.removeEventListener("resize", update)
    document.removeEventListener("visibilitychange", update)
    restore()
  }
}
