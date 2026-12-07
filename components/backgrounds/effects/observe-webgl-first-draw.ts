/** Tracks readiness for a single WebGL resource lifetime. Only previews request
 * this check. The continuous draw loop performs no further GPU queries after
 * checking the first submission. The Clock host handles later context loss.
 */
export function observeWebGlFirstDraw(
  context: WebGLRenderingContext,
  onReady: (ready: boolean) => void,
) {
  let checked = false
  let ready = false

  return {
    drawn() {
      if (checked) return
      checked = true
      if (context.isContextLost() || context.getError() !== context.NO_ERROR) return
      ready = true
      onReady(true)
    },
    release() {
      checked = true
      if (!ready) return
      ready = false
      onReady(false)
    },
  }
}
