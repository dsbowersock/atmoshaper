import { observeWebGlFirstDraw } from "./observe-webgl-first-draw"
import { hasVisibleWebGLTrialPixels, observeWebGLTrialFrame } from "./observe-webgl-trial-frame"

/** Use the same WebGL 1 renderer as Clock where a bitmap worker is available.
 * Older environments can still verify their WebGL 2 preview with a GPU fence. */
export function observeClockTrialFrame(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  onReady: (ready: boolean) => void,
  onBitmapFailure: () => void,
  { minimumChannel, minimumAlpha = 1, gpuMinimumChannel = minimumChannel, gpuMinimumPixels = 3, horizontalRange }: {
    minimumChannel: number
    minimumAlpha?: number
    gpuMinimumPixels?: number
    gpuMinimumChannel?: number
    horizontalRange?: readonly [number, number]
  },
) {
  if ("fenceSync" in gl) {
    return observeWebGLTrialFrame(gl, pixels => hasVisibleWebGLTrialPixels(pixels, {
      minimumChannel: gpuMinimumChannel, minimumAlpha, minimumPixels: gpuMinimumPixels,
    }), onReady, horizontalRange)
  }

  const worker = observeWebGlFirstDraw(gl, onReady, { minimumChannel, minimumAlpha, minimumPixels: 3, onBitmapFailure })
  return { sample: () => worker.drawn(), dispose: worker.release, isPending: worker.isPending }
}
