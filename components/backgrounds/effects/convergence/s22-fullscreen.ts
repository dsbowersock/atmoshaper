import type { MassageLabPhotonBeamOptions } from "../css-backgrounds"

type ConvergenceOptions = Required<MassageLabPhotonBeamOptions>

const measuredLimits = { lineCount: 12, signalCount: 8, bloomStrength: 1, bloomRadius: 0.35 }
const measuredGeometry = {
  spreadHeight: 50, spreadDepth: 0, curveLength: 50, straightLength: 100,
  curvePower: 0.8265, waveSpeed: 2.48, waveHeight: 0.145, lineOpacity: 0.557,
  speedGlobal: 0.345, trailLength: 3,
} satisfies Partial<ConvergenceOptions>

export const convergenceDisplayChange = "atmoshaper-convergence-display-change"

/** Keep saved options intact and admit only combinations that resolve to the measured painter. */
export function resolveS22ConvergenceLimits(options: ConvergenceOptions): ConvergenceOptions | undefined {
  if (options.colorBg !== "#080808" || options.colorLine !== "#005F6F" || options.colorSignal !== "#00D9FF"
    || options.useColor2 || options.useColor3) return
  for (const key of Object.keys(measuredGeometry) as Array<keyof typeof measuredGeometry>) {
    if (options[key] !== measuredGeometry[key]) return
  }
  for (const key of Object.keys(measuredLimits) as Array<keyof typeof measuredLimits>) {
    if (options[key] < measuredLimits[key]) return
  }
  return { ...options, ...measuredLimits }
}

/** Match the fullscreen CSS size, DPR, and backing from the sustained WebView trace. */
export function matchesS22ConvergenceFullscreen(
  canvas: HTMLCanvasElement, bounds: Pick<DOMRectReadOnly, "width" | "height">, backingWidth: number, backingHeight: number,
) {
  return document.documentElement.dataset.atmoshaperConvergenceDisplay === "60"
    && document.fullscreenElement?.contains(canvas) === true
    && window.innerWidth === 796 && window.innerHeight === 384 && window.devicePixelRatio === 3.75
    && Math.floor(bounds.width) === 796 && Math.floor(bounds.height) === 384
    && backingWidth === 1592 && backingHeight === 768
}

/** Advance anchored 32 ms slots without replaying work or replacing the real RAF timestamp. */
export function createS22ConvergencePacer() {
  const period = 32
  const tolerance = 1e-7
  let deadline: number | undefined
  return {
    shouldDraw(timestamp: number, previousDraw: number) {
      deadline ??= previousDraw > 0 ? previousDraw + period : timestamp
      if (timestamp + tolerance < deadline) return false
      deadline += (Math.floor((timestamp - deadline + tolerance) / period) + 1) * period
      return true
    },
    reset() {
      deadline = undefined
    },
  }
}
