type AndroidDeviceHints = {
  platform: string
  mobile: boolean
  getHighEntropyValues(hints: string[]): Promise<{
    model?: string
    fullVersionList?: readonly { brand: string; version: string }[]
  }>
}

/** Reduced Chrome user-agent strings cannot certify the measured model or build. */
export async function isMeasuredS22UltraClockBrowser() {
  const hints = (navigator as Navigator & { userAgentData?: AndroidDeviceHints }).userAgentData
  if (!hints?.mobile || hints.platform !== "Android") return false
  try {
    const { model, fullVersionList } = await hints.getHighEntropyValues(["model", "fullVersionList"])
    return model === "SM-S908U1" && fullVersionList?.some(
      ({ brand, version }) => brand === "Google Chrome" && version === "158.0.8127.107",
    ) === true
  } catch {
    return false
  }
}

/** Match the floored CSS bounds that produced the measured device backing. */
export function matchesS22UltraClockFullscreen(
  canvas: HTMLCanvasElement, bounds: DOMRectReadOnly, viewport: VisualViewport | null, width: number, height: number,
) {
  return document.fullscreenElement?.contains(canvas) === true
    && innerWidth === 796 && innerHeight === 384 && devicePixelRatio === 3.75
    && viewport?.scale === 1 && viewport.offsetLeft === 0 && viewport.offsetTop === 0
    && Math.floor(bounds.width) === 796 && Math.floor(bounds.height) === 384
    && Math.abs(bounds.left) < 0.1 && Math.abs(bounds.top) < 0.1 && width === 1592 && height === 768
}
