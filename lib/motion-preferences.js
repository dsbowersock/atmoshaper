// @ts-check

export const AMBIENT_MOTION_MODES = Object.freeze(["system", "reduced"])

/**
 * Chimer visual backgrounds are an explicit route-level opt-in: users turn on a
 * background for an active treatment-room view or for preview generation. The
 * app-level reduced motion setting still wins, but this prevents the browser or
 * OS signal from silently replacing every selected background with a static
 * fallback.
 */
function isRouteOwnedAmbientMotionActive() {
  if (typeof document === "undefined" || !document.body?.classList) {
    return false
  }

  return document.body.classList.contains("chimer-running")
    || document.body.classList.contains("chimer-alerting")
    || document.body.classList.contains("chimer-preview-capture")
}

/**
 * @param {unknown} value
 */
export function normalizeAmbientMotionMode(value) {
  return value === "reduced" ? "reduced" : "system"
}

/**
 * @param {{
 *   prefersReducedMotion: boolean
 *   ambientMotionMode?: unknown
 *   forceMotion?: boolean
 *   respectSystemReducedMotion?: boolean
 * }} input
 * @returns {boolean} Whether motion should be reduced. The app's reduced mode
 * wins first; an explicit system-motion opt-in then overrides forced and
 * route-owned motion.
 */
export function shouldReduceAmbientMotion({
  prefersReducedMotion,
  ambientMotionMode = "system",
  forceMotion = false,
  respectSystemReducedMotion = false,
}) {
  // The dedicated one-effect Android Clock document records the saved switch
  // before it mounts any renderer. This is independent of system motion.
  const nativeClockMotionOff = typeof document !== "undefined"
    && document.documentElement?.hasAttribute("data-packaged-clock-motion-off")
  if (nativeClockMotionOff || normalizeAmbientMotionMode(ambientMotionMode) === "reduced") {
    return true
  }

  // A renderer that opts into respecting the system signal cannot be forced
  // back on by route ownership or the explicit forceMotion escape hatch.
  if (prefersReducedMotion && respectSystemReducedMotion) {
    return true
  }

  return prefersReducedMotion && !forceMotion && !isRouteOwnedAmbientMotionActive()
}

/**
 * @param {{
 *   prefersReducedMotion: boolean
 *   compactViewport: boolean
 *   documentHidden: boolean
 *   allowCompactViewport?: boolean
 *   ambientMotionMode?: unknown
 *   forceMotion?: boolean
 *   respectSystemReducedMotion?: boolean
 * }} input
 * @returns {boolean} Whether the ambient background may animate after the same
 * strict reduced-motion precedence and viewport visibility gates are applied.
 */
export function shouldAnimateAmbientBackground({
  prefersReducedMotion,
  compactViewport,
  documentHidden,
  allowCompactViewport = false,
  ambientMotionMode = "system",
  forceMotion = false,
  respectSystemReducedMotion = false,
}) {
  return !shouldReduceAmbientMotion({
    prefersReducedMotion,
    ambientMotionMode,
    forceMotion,
    respectSystemReducedMotion,
  })
    && (!compactViewport || allowCompactViewport)
    && !documentHidden
}
