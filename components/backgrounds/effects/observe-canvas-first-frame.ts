/** Reports a frame only when the caller has finished drawing the scene.
 * Ordinary renderer hosts omit the callback and perform no readiness checks.
 */
export function observeCanvasFirstFrame(
  context: CanvasRenderingContext2D,
  onReady: ((ready: boolean) => void) | undefined,
) {
  if (!onReady) return
  const { canvas } = context
  let ready = false

  return {
    painted() {
      if (ready || canvas.clientWidth <= 1 || canvas.clientHeight <= 1 || context.isContextLost?.()) return
      ready = true
      onReady(true)
    },
    reset() {
      if (!ready) return
      ready = false
      onReady(false)
    },
  }
}
