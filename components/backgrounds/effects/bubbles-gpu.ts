import styles from "@/components/backgrounds/BackgroundHost.module.css"

type BubbleGpuOptions = {
  readonly downsampleWideBlur?: boolean
  readonly viewportTile?: boolean
  readonly colors: readonly string[]
  readonly blur: number
  readonly blendStrength: number
  readonly intensity: number
}

type Surface = {
  readonly width: number
  readonly height: number
  readonly fb: WebGLFramebuffer | null
}

type TextureSurface = Surface & { readonly texture: WebGLTexture }

type Kernel = {
  readonly weights: number[]
  readonly offsets: number[]
}

type Uniform = (name: string) => WebGLUniformLocation | null
type BubblesFallback = "failed" | "outside-viewport"

const tileWidth = 846
const tileHeight = 412
const tileDpr = 3.5
const legacyBackingLimit = 4096

type BubblesDeviceHints = {
  readonly platform: string
  readonly mobile: boolean
  getHighEntropyValues(hints: string[]): Promise<{
    model?: string
    fullVersionList?: readonly { brand: string; version: string }[]
  }>
}

/** The compositor tile registration was measured only on this browser and model. */
async function hasMeasuredBubblesBrowser() {
  const hints = (navigator as Navigator & { userAgentData?: BubblesDeviceHints }).userAgentData
  if (!hints?.mobile || hints.platform !== "Android") return false
  try {
    const { model, fullVersionList } = await hints.getHighEntropyValues(["model", "fullVersionList"])
    return model === "SM-N950U1" && fullVersionList?.some(
      ({ brand, version }) => brand === "Google Chrome" && version === "119.0.6045.67",
    ) === true
  } catch {
    return false
  }
}

/** Check the unzoomed, unshifted website fullscreen viewport used for registration. */
function matchesBubblesTileViewport(effect: HTMLElement, rect: DOMRectReadOnly) {
  const viewport = window.visualViewport
  return document.fullscreenElement?.contains(effect) === true
    && innerWidth === tileWidth && innerHeight === tileHeight && devicePixelRatio === tileDpr
    && viewport?.scale === 1 && viewport.offsetLeft === 0 && viewport.offsetTop === 0
    && Math.abs(rect.width - tileWidth) < 0.1 && Math.abs(rect.height - tileHeight) < 0.1
    && Math.abs(rect.left) < 0.1 && Math.abs(rect.top) < 0.1
}

/** Project the viewport's Gaussian input support into one orb backing axis. */
function writeTileAxis(
  axis: Float32Array,
  x: number,
  y: number,
  centerX: number,
  centerY: number,
  halfSize: number,
  pad: number,
) {
  const left = x * (-pad - centerX)
  const right = x * (tileWidth + pad - centerX)
  const top = y * (-pad - centerY)
  const bottom = y * (tileHeight + pad - centerY)
  const min = Math.max(-halfSize, Math.min(left, right) + Math.min(top, bottom))
  const max = Math.min(halfSize, Math.max(left, right) + Math.max(top, bottom), min + legacyBackingLimit / tileDpr)
  axis[0] = x * tileDpr
  axis[1] = y * tileDpr
  axis[2] = (-x * centerX - y * centerY - min) * tileDpr
  axis[3] = Math.max(0, (max - min) * tileDpr)
}

/**
 * WebGL renderer for the authored Bubbles layers. The transparent canvas holds only the
 * five colored orbs, goo, and final blur. The source background and vignette
 * stay in CSS. Use RGBA8 targets to exercise the older WebGL 1 feature set.
 */
export function mountBubblesGpu(
  effect: HTMLElement,
  options: BubbleGpuOptions,
  onFallback?: (reason: BubblesFallback) => void,
): (() => void) | null {
  if (document.hidden) return null
  const layer = effect.querySelector("svg")?.nextElementSibling
  if (!(layer instanceof HTMLElement)) return null
  const hidden = layer
  const orbs = Array.from(hidden.children)
  if (orbs.length !== 5 || options.colors.length !== orbs.length) return null
  const canvas = document.createElement("canvas")
  const context = canvas.getContext("webgl", {
    antialias: false,
    alpha: true,
    premultipliedAlpha: true,
  })
  if (!context) return null
  const gl = context
  const viewportTile = options.viewportTile === true
  canvas.setAttribute("aria-hidden", "true")
  canvas.style.position = "absolute"
  canvas.style.pointerEvents = "none"
  const layout = effect.getBoundingClientRect()
  // Include the offscreen source samples the outer Gaussian can pull into
  // the viewport. Keep the CSS backdrop and vignette at their original size.
  const extentFactor = options.blur > 48 ? 1.8 : 1.488
  const extent = [layout.width * extentFactor, layout.height * extentFactor]
  const origin = [layout.width * (1 - extentFactor) / 2, layout.height * (1 - extentFactor) / 2]
  canvas.style.left = `${origin[0]}px`
  canvas.style.top = `${origin[1]}px`
  canvas.style.width = `${extent[0]}px`
  canvas.style.height = `${extent[1]}px`
  const programs: WebGLProgram[] = []
  const targets: TextureSurface[] = []
  let stopScheduling: (() => void) | undefined
  let disposed = false
  const oldOpacity = hidden.style.opacity
  const oldVisibility = viewportTile ? hidden.style.visibility : null
  const uniformCache = new WeakMap<WebGLProgram, Map<string, WebGLUniformLocation | null>>()
  const buffer = gl.createBuffer()
  if (!buffer) {
    gl.getExtension("WEBGL_lose_context")?.loseContext()
    return null
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const vertex=`
    attribute vec2 a;
    varying vec2 uv;
    void main() {
      uv=(a+1.0)*0.5;
      gl_Position=vec4(a,0.0,1.0);
    }`
  function compile(kind: number, source: string) {
    const shader = gl.createShader(kind)
    if (!shader) throw Error("Could not allocate a Bubbles shader")
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader)
      gl.deleteShader(shader)
      throw Error(message ?? "Could not compile a Bubbles shader")
    }
    return shader
  }
  function program(fragment: string) {
    const result = gl.createProgram()
    if (!result) throw Error("Could not allocate a Bubbles program")
    programs.push(result)
    const vert = compile(gl.VERTEX_SHADER, vertex)
    gl.attachShader(result, vert)
    gl.deleteShader(vert)
    const frag = compile(gl.FRAGMENT_SHADER, "precision highp float;\nvarying vec2 uv;\n" + fragment)
    gl.attachShader(result, frag)
    gl.deleteShader(frag)
    gl.bindAttribLocation(result, 0, "a")
    gl.linkProgram(result)
    if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
      throw Error(gl.getProgramInfoLog(result) ?? "Could not link a Bubbles program")
    }
    return result
  }
  const srgb=`
    vec3 linear(vec3 c){
      return mix(c/12.92,pow((c+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),c));
    }
    vec3 encoded(vec3 c){
      return mix(12.92*c,1.055*pow(c,vec3(1.0/2.4))-0.055,step(vec3(0.0031308),c));
    }`
  try {
    // Keep the stock transfer ordering. The verified legacy filter composition
    // keeps the narrow viewport-tile profile linear through the outer blur.
    const orbProgram = program(`
      uniform vec2 extent, origin;
      uniform vec3 circles[5];
      uniform vec4 colors[5];
      ${viewportTile ? "uniform vec4 tileX, tileY;" : ""}
      ${srgb}
      void main(){
        vec2 p=vec2(uv.x,1.0-uv.y)*extent+origin;
        vec4 layer=vec4(0.0);
        for(int i=0;i<5;i++){
          float alpha=max(1.0-distance(p,circles[i].xy)/circles[i].z,0.0)*colors[i].a;
          ${viewportTile ? `if(i==4){
            vec3 position=vec3(p,1.0);
            vec2 q=vec2(dot(position,tileX.xyz),dot(position,tileY.xyz));
            vec2 inside=step(vec2(0.0),q)*step(q,vec2(tileX.w,tileY.w));
            alpha*=inside.x*inside.y;
          }` : ""}
          vec3 s=colors[i].rgb;
          vec3 d=layer.rgb/max(layer.a,0.000001);
          vec3 hardLight=mix(2.0*s*d,1.0-2.0*(1.0-s)*(1.0-d),step(vec3(0.5),s));
          layer.rgb=layer.rgb*(1.0-alpha)+s*alpha*(1.0-layer.a)+hardLight*alpha*layer.a;
          layer.a=alpha+layer.a*(1.0-alpha);
        }
        if(layer.a>0.0)layer.rgb=linear(layer.rgb/layer.a)*layer.a;
        gl_FragColor=layer;
      }`)
    const goo = program(`
      uniform sampler2D raw, blurred;
      uniform float strength;
      ${srgb}
      void main(){
        vec4 s=texture2D(raw,uv);
        vec4 b=texture2D(blurred,uv);
        float a=clamp(b.a*strength+10.0-strength,0.0,1.0);
        vec3 bRGB=b.a>0.0?b.rgb*a/b.a:vec3(0.0);
        vec4 result=s+vec4(bRGB,a)*(1.0-s.a);
        ${viewportTile ? "" : "if(result.a>0.0)result.rgb=encoded(result.rgb/result.a)*result.a;"}
        gl_FragColor=clamp(result,0.0,1.0);
      }`)
    // Combine adjacent Gaussian weights into one bilinear texture lookup.
    function kernel(sigma: number): Kernel {
      if(sigma<.1)return { weights:[1], offsets:[0] }
      const gaussian=(x: number) => Math.exp(-0.5*(x/sigma)**2)
      const edge = Math.ceil(3*sigma)
      const weights = [gaussian(0)]
      const offsets = [0]
      for(let ix=1;ix<=edge;ix+=2){
        const a = gaussian(ix), b = ix+1<=edge?gaussian(ix+1):0
        weights.push(a+b)
        offsets.push((ix*a+(ix+1)*b)/(a+b))
      }
      const total=2*weights.reduce((sum, w) => sum+w, 0)-weights[0]
      return { weights:weights.map(w=>w/total), offsets }
    }
    function blurPass(n: number, encode = false) {
      return program(`
        ${encode ? srgb : ""}
        uniform sampler2D source;
        uniform vec2 direction;
        uniform float weights[${n}],offsets[${n}];
        vec4 sampleAt(vec2 p){
          vec2 present=step(vec2(0.0),p)*step(p,vec2(1.0));
          return texture2D(source,p)*present.x*present.y;
        }
        void main(){
          vec4 sum=sampleAt(uv)*weights[0];
          for(int i=1;i<${n};i++){
            vec2 offset=offsets[i]*direction;
            sum+=(sampleAt(uv+offset)+sampleAt(uv-offset))*weights[i];
          }
          ${encode ? "if(sum.a>0.0)sum.rgb=encoded(sum.rgb/sum.a)*sum.a;" : ""}
          gl_FragColor=sum;
        }`)
    }
    const copy = program(`
      uniform sampler2D source;
      uniform float intensity;
      void main(){gl_FragColor=texture2D(source,uv)*intensity;}
    `)
    function target(width: number, height: number): TextureSurface {
      const texture = gl.createTexture()
      if (!texture) throw Error("Could not allocate a Bubbles texture")
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      const fb = gl.createFramebuffer()
      if (!fb) {
        gl.deleteTexture(texture)
        throw Error("Could not allocate a Bubbles framebuffer")
      }
      const result = { fb, texture, width, height }
      targets.push(result)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error("Framebuffer incomplete")
      return result
    }
    function bindTexture(index: number, surface: TextureSurface, uniform: WebGLUniformLocation | null) {
      gl.activeTexture(gl.TEXTURE0 + index)
      gl.bindTexture(gl.TEXTURE_2D, surface.texture)
      gl.uniform1i(uniform, index)
    }
    function uniformLocation(program: WebGLProgram, name: string) {
      let locations = uniformCache.get(program)
      if (!locations) {
        locations = new Map()
        uniformCache.set(program, locations)
      }
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name))
      return locations.get(name) ?? null
    }

    function draw(program: WebGLProgram, dest: Surface, uniforms: (uniform: Uniform) => void) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dest.fb)
      gl.viewport(0, 0, dest.width, dest.height)
      gl.useProgram(program)
      uniforms((name) => uniformLocation(program, name))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    // Fix the texture scale to CSS pixels rather than multiplying it by DPR.
    // The wider blur can work at half that resolution without changing radius.
    const raster = 0.32
    const outerScale = options.blur > 48 ? raster / 2 : raster
    const resolution = (scale: number, dimension: number) => Math.ceil(scale * dimension)
    const raw = target(resolution(raster, extent[0]), resolution(raster, extent[1]))
    // The wide outer blur masks subpixel differences from a smaller goo buffer.
    // The sharp orb source and final composite keep their original sample grid.
    const innerScale = options.downsampleWideBlur && options.blur > 48 ? 0.5 : 1
    const gooHorizontal = target(resolution(innerScale, raw.width), resolution(innerScale, raw.height))
    const gooVertical = target(gooHorizontal.width, gooHorizontal.height)
    const merged = target(raw.width, raw.height)
    const outerSource = target(resolution(outerScale, extent[0]), resolution(outerScale, extent[1]))
    const outerHorizontal = target(outerSource.width, outerSource.height)
    canvas.width = outerSource.width
    canvas.height = outerSource.height
    // The browser may allocate a smaller default framebuffer than requested.
    const screen = { fb: null, width: gl.drawingBufferWidth, height: gl.drawingBufferHeight }
    if (!screen.width || !screen.height) throw Error("Bubbles drawing buffer has no visible area")
    const innerDensity = raster * innerScale
    // Account approximately for the variance added by bilinear resampling.
    const resamplingVariance = innerScale === 1 ? 0 : (1 / raster ** 2 + 1 / innerDensity ** 2) / 6
    // The horizontal pass reads the full raw texture while reducing the output.
    // Its paired taps must use raw texels. The vertical pass reads the smaller
    // horizontal result. Keep the original full-density kernel for the control.
    const gooSigma = Math.sqrt(16 ** 2 - resamplingVariance)
    const horizontalGooKernel = kernel(gooSigma * (innerScale === 1 ? raster : raw.width / extent[0]))
    const verticalGooKernel = innerScale === 1
      ? horizontalGooKernel
      : kernel(gooSigma * gooHorizontal.height / extent[1])
    const outerKernel = kernel(options.blur*outerScale)
    const horizontalGooShader = blurPass(horizontalGooKernel.weights.length)
    const verticalGooShader = verticalGooKernel.weights.length === horizontalGooKernel.weights.length
      ? horizontalGooShader
      : blurPass(verticalGooKernel.weights.length)
    const outerShader = blurPass(outerKernel.weights.length)
    const outerOutputShader = viewportTile ? blurPass(outerKernel.weights.length, true) : outerShader
    const colors = new Float32Array(options.colors.flatMap((hex, index) => [
      Number.parseInt(hex.slice(1, 3), 16) / 255,
      Number.parseInt(hex.slice(3, 5), 16) / 255,
      Number.parseInt(hex.slice(5, 7), 16) / 255,
      (index === 3 ? 0.68 : 0.78) * 0.8,
    ]))
    const gpuOrbs = new Float32Array(15)
    const displayScale = Number.parseFloat(getComputedStyle(effect).getPropertyValue("--ml-bubble-display-scale"))
    // The gradient's transparent stop is halfway to the square's farthest corner.
    const orbStyles = orbs.map((orb) => getComputedStyle(orb))
    const sizes = orbStyles.map((style) => Number.parseFloat(style.width) * Math.SQRT2 * displayScale / 4)
    // Reuse the existing fifth center read and live style before issuing any draws.
    const fifthStyle = viewportTile ? orbStyles[4] : undefined
    const tileX = viewportTile ? new Float32Array(4) : undefined
    const tileY = viewportTile ? new Float32Array(4) : undefined
    const inputPad = 3 * (options.blur + 16)
    const halfFifthSize = sizes[4] * Math.SQRT2
    function blur(shader: WebGLProgram, k: Kernel, source: TextureSurface, dest: Surface, horizontal: boolean) {
      draw(shader, dest, u => {
        bindTexture(0, source, u("source"))
        gl.uniform2f(u("direction"), horizontal?1/source.width:0, horizontal?0:1/source.height)
        gl.uniform1fv(u("weights[0]"), k.weights)
        gl.uniform1fv(u("offsets[0]"), k.offsets)
      })
    }
    // Use the CSS transforms as the motion source and read each circular
    // gradient center before issuing the GPU work.
    function frame(): "drawn" | BubblesFallback {
      if (gl.isContextLost()) return "failed"
      // The Clock can move without resizing. Keep the sampled centers in the
      // effect's current coordinate system while leaving WAAPI in charge of phase.
      const currentLayout = effect.getBoundingClientRect()
      if (viewportTile && !matchesBubblesTileViewport(effect, currentLayout)) return "outside-viewport"
      let fifthX = 0
      let fifthY = 0
      for (const [index, orb] of orbs.entries()) {
        const rect = orb.getBoundingClientRect()
        const centerX = rect.x - currentLayout.left + rect.width / 2
        const centerY = rect.y - currentLayout.top + rect.height / 2
        gpuOrbs.set([centerX, centerY, sizes[index]], index * 3)
        if (index === 4) {
          fifthX = centerX + currentLayout.left
          fifthY = centerY + currentLayout.top
        }
      }
      if (fifthStyle && tileX && tileY) {
        const transform = fifthStyle.transform
        // This profile uses a 2D rotation, whose inverse rows are the matrix columns.
        if (!transform.startsWith("matrix(") && !transform.startsWith("matrix3d(")) return "failed"
        const matrix = new DOMMatrixReadOnly(transform)
        if (![matrix.a, matrix.b, matrix.c, matrix.d].every(Number.isFinite)) return "failed"
        writeTileAxis(tileX, matrix.a, matrix.b, fifthX, fifthY, halfFifthSize, inputPad)
        writeTileAxis(tileY, matrix.c, matrix.d, fifthX, fifthY, halfFifthSize, inputPad)
        // The shader samples effect-local positions. Adjust its translation on
        // the same snapshot used for the orbit-center uniforms.
        tileX[2] += tileX[0] * currentLayout.left + tileX[1] * currentLayout.top
        tileY[2] += tileY[0] * currentLayout.left + tileY[1] * currentLayout.top
      }
      draw(orbProgram, raw, u => {
        gl.uniform2fv(u("extent"), extent)
        gl.uniform2fv(u("origin"), origin)
        gl.uniform3fv(u("circles[0]"), gpuOrbs)
        gl.uniform4fv(u("colors[0]"), colors)
        if (tileX && tileY) {
          gl.uniform4fv(u("tileX"), tileX)
          gl.uniform4fv(u("tileY"), tileY)
        }
      })
      blur(horizontalGooShader, horizontalGooKernel, raw, gooHorizontal, true)
      blur(verticalGooShader, verticalGooKernel, gooHorizontal, gooVertical, false)
      draw(goo, merged, u => {
        bindTexture(0, raw, u("raw"))
        bindTexture(1, gooVertical, u("blurred"))
        gl.uniform1f(u("strength"), options.blendStrength)
      })
      draw(copy, outerSource, u => {
        bindTexture(0, merged, u("source"))
        gl.uniform1f(u("intensity"), options.intensity)
      })
      blur(outerShader, outerKernel, outerSource, outerHorizontal, true)
      blur(outerOutputShader, outerKernel, outerHorizontal, screen, false)
      return "drawn"
    }
    effect.insertBefore(canvas, hidden.nextElementSibling)
    canvas.addEventListener("webglcontextlost", onContextLost, { once: true })
    // Paint the attached drawing buffer before replacing the visible CSS.
    const initial = frame()
    if (initial !== "drawn" || gl.getError() !== gl.NO_ERROR) {
      dispose(initial === "outside-viewport" ? initial : "failed")
      return null
    }
    hidden.style.opacity = "0"
    // Keep the authored motion live while excluding the hidden legacy layer from paint.
    if (viewportTile) hidden.style.visibility = "hidden"

    const motionHost = effect.closest<HTMLElement>(`.${styles.host}`)
    let request = 0
    let animations = hidden.getAnimations?.({ subtree: true })
    const sourceIsMoving = () => motionHost?.dataset.backgroundMotion !== "paused"
      && (animations?.some(animation => animation.playState === "running" && animation.playbackRate !== 0) ?? true)

    function renderBubblesFrame() {
      request = 0
      if (!effect.isConnected || gl.isContextLost()) {
        dispose()
        return
      }
      if (document.hidden) return
      const result = frame()
      if (result !== "drawn") {
        dispose(result)
        return
      }
      if (sourceIsMoving()) request = requestAnimationFrame(renderBubblesFrame)
    }

    // CSS pause/resume changes and visibility can wake a static frame without
    // an idle RAF loop. Keep listening for CSS animations starting or ending.
    function refresh() {
      if (document.hidden) {
        cancelAnimationFrame(request)
        request = 0
        return
      }
      animations = hidden.getAnimations?.({ subtree: true })
      if (!request) request = requestAnimationFrame(renderBubblesFrame)
    }

    const motion = new MutationObserver(refresh)
    const animationEvents = ["animationstart", "animationend", "animationcancel"] as const
    stopScheduling = () => {
      cancelAnimationFrame(request)
      motion.disconnect()
      document.removeEventListener("visibilitychange", refresh)
      for (const event of animationEvents) hidden.removeEventListener(event, refresh)
    }
    if (motionHost) motion.observe(motionHost, { attributeFilter: ["data-background-motion"] })
    document.addEventListener("visibilitychange", refresh)
    for (const event of animationEvents) hidden.addEventListener(event, refresh)
    if (sourceIsMoving()) request = requestAnimationFrame(renderBubblesFrame)
    return dispose
  } catch {
    dispose()
    return null
  }

  function onContextLost() {
    dispose()
  }

  function dispose(reason: BubblesFallback = "failed") {
    if (disposed) return
    disposed = true
    stopScheduling?.()
    hidden.style.opacity = oldOpacity
    if (oldVisibility !== null) hidden.style.visibility = oldVisibility
    canvas.removeEventListener("webglcontextlost", onContextLost)
    for (const item of targets) {
      gl.deleteFramebuffer(item.fb)
      gl.deleteTexture(item.texture)
    }
    for (const item of programs) gl.deleteProgram(item)
    gl.deleteBuffer(buffer)
    if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext()
    canvas.remove()
    onFallback?.(reason)
  }
}


/** Keeps the GPU surface in sync with the visible effect's CSS dimensions. */
export function observeBubblesGpu(
  effect: HTMLElement,
  options: BubbleGpuOptions,
  report: (renderer: "css" | "webgl") => void,
): () => void {
  if (typeof ResizeObserver !== "function") return () => {}
  if (options.viewportTile) return observeBubblesTileViewport(effect, options, report)
  let dispose: (() => void) | null = null
  let width = 0
  let height = 0
  // On visibility restore, resize before the old surface wakes its draw loop.
  const syncSize = () => {
    if (document.hidden || !effect.isConnected) return
    const size = effect.getBoundingClientRect()
    if (size.width === width && size.height === height) return
    width = size.width
    height = size.height
    dispose?.()
    dispose = width && height ? mountBubblesGpu(effect, options, () => report("css")) : null
    report(dispose ? "webgl" : "css")
  }

  const resize = new ResizeObserver(syncSize)
  resize.observe(effect)
  document.addEventListener("visibilitychange", syncSize)
  syncSize()
  return () => {
    resize.disconnect()
    document.removeEventListener("visibilitychange", syncSize)
    dispose?.()
  }
}

/** Keeps the physically measured mode behind exact browser and fullscreen boundaries. */
function observeBubblesTileViewport(
  effect: HTMLElement,
  options: BubbleGpuOptions,
  report: (renderer: "css" | "webgl") => void,
): () => void {
  let dispose: (() => void) | null = null
  let active = true
  let eligible = false
  let checkingBrowser = false
  let measuredBrowser: boolean | undefined
  let originRecovery: MutationObserver | null = null

  function stopOriginRecovery() {
    if (!originRecovery) return
    originRecovery.disconnect()
    originRecovery = null
    document.removeEventListener("transitionend", reconcile, true)
    document.removeEventListener("animationend", reconcile, true)
    document.removeEventListener("scroll", reconcile, true)
  }

  // Origin-only layout changes leave ResizeObserver silent. Listen for the
  // next layout signal only while a known fullscreen browser has left the tile.
  function watchOriginRecovery() {
    const fullscreen = document.fullscreenElement
    if (originRecovery || measuredBrowser !== true || !fullscreen?.contains(effect)) return
    originRecovery = new MutationObserver(reconcile)
    for (let node: Element | null = effect; node; node = node.parentElement) {
      originRecovery.observe(node, { attributes: true, attributeFilter: ["class", "style"] })
    }
    document.addEventListener("transitionend", reconcile, true)
    document.addEventListener("animationend", reconcile, true)
    document.addEventListener("scroll", reconcile, true)
  }

  function reconcile() {
    if (!active || document.hidden || !effect.isConnected) return
    const nextEligible = matchesBubblesTileViewport(effect, effect.getBoundingClientRect())
    if (!nextEligible) {
      eligible = false
      dispose?.()
      dispose = null
      if (document.fullscreenElement?.contains(effect)) watchOriginRecovery()
      else stopOriginRecovery()
      return
    }
    stopOriginRecovery()
    if (eligible || checkingBrowser || measuredBrowser === false) return
    if (measuredBrowser === undefined) {
      checkingBrowser = true
      void hasMeasuredBubblesBrowser().then((matches) => {
        measuredBrowser = matches
        checkingBrowser = false
        reconcile()
      })
      return
    }
    eligible = true
    dispose = mountBubblesGpu(effect, options, reason => {
      dispose = null
      report("css")
      if (reason === "outside-viewport") {
        eligible = false
        watchOriginRecovery()
      }
    })
    report(dispose ? "webgl" : "css")
  }
  const resize = new ResizeObserver(reconcile)
  resize.observe(effect)
  const viewport = window.visualViewport
  viewport?.addEventListener("resize", reconcile)
  viewport?.addEventListener("scroll", reconcile)
  document.addEventListener("fullscreenchange", reconcile)
  document.addEventListener("visibilitychange", reconcile)
  window.addEventListener("resize", reconcile)
  reconcile()
  return () => {
    active = false
    stopOriginRecovery()
    resize.disconnect()
    viewport?.removeEventListener("resize", reconcile)
    viewport?.removeEventListener("scroll", reconcile)
    document.removeEventListener("fullscreenchange", reconcile)
    document.removeEventListener("visibilitychange", reconcile)
    window.removeEventListener("resize", reconcile)
    dispose?.()
  }
}
