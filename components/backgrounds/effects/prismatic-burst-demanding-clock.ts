export { isMeasuredS22PreviousToolsHost as isMeasuredPackagedPrismaticHost } from "./s22-ultra-clock-profile.ts"

const measuredPalette = ["#ff8c2a", "#4169e1", "#fb7185", "#0f172a"]
const periodMs = 32
const toleranceMs = 0.5

type DemandingPrismaticOptions = {
  readonly intensity: number
  readonly speed: number
  readonly animationType: string
  readonly colors: readonly string[]
  readonly distort: number
  readonly offsetX: number
  readonly offsetY: number
  readonly hoverDampness: number
  readonly rayCount: number
  readonly mixBlendMode: string
}

/** Check resolved controls and gradient texels after the host's normal access and palette decisions. */
function matchesMeasuredDemandingControls(options: DemandingPrismaticOptions): boolean {
  return options.intensity === 5 && options.speed === 0.5 && options.animationType === "rotate3d"
    && options.distort === 50 && options.rayCount === 64 && options.offsetX === 0 && options.offsetY === 0
    && options.hoverDampness === 0
    && options.colors.length === measuredPalette.length
    && options.colors.every((color, index) => color.toLowerCase() === measuredPalette[index])
}

export function isMeasuredDemandingPrismaticOptions(options: DemandingPrismaticOptions): boolean {
  return options.mixBlendMode === "lighten" && matchesMeasuredDemandingControls(options)
}

export function isMeasuredNote8PrismaticScreenOptions(options: DemandingPrismaticOptions): boolean {
  return options.mixBlendMode === "screen" && matchesMeasuredDemandingControls(options)
}

/** The Previous Tools marker comes from MainActivity's model, SDK and installed WebView package. */
export function isMeasuredNote8PreviousToolsHost(location: Pick<Location, "origin" | "pathname" | "search">, userAgent: string): boolean {
  return location.origin === "https://appassets.androidplatform.net" && location.pathname === "/assets/core/index.html"
    && location.search === "" && /\bAndroid 9; SM-N950U1\b/.test(userAgent)
    && /Version\/4\.0 Chrome\/119\.0\.6045\.67(?:\s|$)/.test(userAgent)
    && userAgent.endsWith(" AtmoShaperNote8Kaleidoscope/1 AtmoShaperNativeTimer/1")
}

/** The installed Clock additionally admits this exact device and WebView package in native code. */
export function isMeasuredNote8PrismaticHost(location: Pick<Location, "origin" | "pathname">, userAgent: string): boolean {
  return location.origin === "https://appassets.androidplatform.net" && location.pathname === "/assets/core/clock-effect.html"
    && /\bAndroid 9; SM-N950U1\b/.test(userAgent)
    && /Version\/4\.0 Chrome\/119\.0\.6045\.67(?:\s|$)/.test(userAgent)
}

/** Keep the measured drawing buffer without resizing or reading geometry per frame. */
export function matchesDemandingPrismaticFullscreen(
  canvas: HTMLCanvasElement, bounds: DOMRectReadOnly, width: number, height: number,
): boolean {
  return document.fullscreenElement?.contains(canvas) === true
    && window.innerWidth === 796 && window.innerHeight === 384 && window.devicePixelRatio === 3.75
    && Math.floor(bounds.width) === 796 && Math.floor(bounds.height) === 384
    && width === 1592 && height === 768
}

/** Only the installed Note 8 landscape backing was measured for the paired R8 renderer. */
export function matchesNote8PrismaticViewport(bounds: Pick<DOMRectReadOnly, "width" | "height">, width: number, height: number): boolean {
  return window.innerWidth === 846 && window.innerHeight === 412 && window.devicePixelRatio === 3.5
    && Math.floor(bounds.width) === 846 && Math.floor(bounds.height) === 412
    && width === 1692 && height === 824
}

/** Admit at most one native callback per anchored slot and skip missed slots. */
export function createDemandingPrismaticPacer() {
  let origin: number | undefined
  let nextSlot = 1
  return {
    shouldDraw(timestamp: number): boolean {
      if (origin === undefined) {
        origin = timestamp
        return true
      }
      const age = timestamp - origin + toleranceMs
      if (age < nextSlot * periodMs) return false
      nextSlot = Math.floor(age / periodMs) + 1
      return true
    },
    reset() {
      origin = undefined
      nextSlot = 1
    },
  }
}

/** Leave headroom for measured native digit updates without changing shader time. */
export function createNote8TwentyFourHourPrismaticPacer() {
  const period = 30.5
  let nextDeadline: number | undefined
  return {
    shouldDraw(timestamp: number): boolean {
      if (nextDeadline !== undefined && timestamp + toleranceMs < nextDeadline) return false
      nextDeadline = nextDeadline === undefined ? timestamp + period : Math.max(nextDeadline + period, timestamp)
      return true
    },
    reset() {
      nextDeadline = undefined
    },
  }
}
