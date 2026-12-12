import type { Container, IContainerPlugin } from "@tsparticles/engine"

export const stockFirefliesFpsLimit = 45
const measuredS22FirefliesFpsLimit = 62

/** Apply the measured cap without restarting the engine or changing elapsed particle time. */
export function attachMeasuredFirefliesCap(container: Container): (() => void) | undefined {
  const { domElement } = container.canvas
  if (!domElement || container.destroyed) return

  let changedLimit = false
  let stopped = false
  const restore = () => {
    if (changedLimit && container.fpsLimit === measuredS22FirefliesFpsLimit) {
      container.fpsLimit = stockFirefliesFpsLimit
    }
    changedLimit = false
  }

  const update = () => {
    if (stopped) return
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
  const stop = () => {
    if (stopped) return
    stopped = true
    observer.disconnect()
    window.removeEventListener("resize", update)
    document.removeEventListener("visibilitychange", update)
    restore()
  }
  // The engine waits for its resize delay before changing the backing. Its
  // plugin hook runs after that change, even if the CSS box has stopped resizing.
  const resizePlugin: IContainerPlugin = { resize: update, destroy: stop }
  container.plugins.push(resizePlugin)
  container.canvas.initPlugins()
  observer.observe(domElement)
  window.addEventListener("resize", update)
  document.addEventListener("visibilitychange", update)
  update()
  return () => {
    stop()
    const index = container.plugins.indexOf(resizePlugin)
    if (index < 0) return
    container.plugins.splice(index, 1)
    if (!container.destroyed) container.canvas.initPlugins()
  }
}
