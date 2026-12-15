const WIDTH = 732
const HEIGHT = 412
const DPR = 3.5
const STRIDE = 22
const STOCK_TRACK_COUNT = 26
const POINTS_PER_DASH = 8
const MATCH_TOLERANCE = 0.15
const S22_WIDTH = 384
const S22_HEIGHT = 823
const S22_DPR = 3.75
const S22_BACKING_WIDTH = 1440
const S22_BACKING_HEIGHT = 3088

export type SignalCometsClockProfile = "fullscreen" | "installed-s22"

type Brand = { brand: string; version: string }
type DeviceHints = {
  mobile: boolean
  platform: string
  getHighEntropyValues(hints: string[]): Promise<{ model?: string; fullVersionList?: Brand[] }>
}
type Track = {
  geometry: { length: number; count: number; points: Float32Array }
  color: [number, number, number]
  duration: number
  delay: number
}
type Batch = {
  canvas: HTMLCanvasElement
  context: WebGLRenderingContext
  show: () => void
  draw: (seconds: number) => boolean
  dispose: () => void
}

async function isCalibratedBrowser(profile: SignalCometsClockProfile) {
  if (profile === "installed-s22") {
    const host = window as Window & { AtmoShaperClockEffect?: { postMessage: (status: string) => void } }
    return location.href === "https://appassets.androidplatform.net/assets/core/clock-effect.html"
      && typeof host.AtmoShaperClockEffect?.postMessage === "function"
      && /Version\/4\.0 Chrome\/158\.0\.8127\.92(?:\s|$)/.test(navigator.userAgent)
  }
  const hints = (navigator as Navigator & { userAgentData?: DeviceHints }).userAgentData
  if (!hints?.mobile || hints.platform !== "Android") return false
  try {
    const { model, fullVersionList } = await hints.getHighEntropyValues(["model", "fullVersionList"])
    // The physical raster registration is measured for this Android profile only.
    return model === "XT1575" && Boolean(fullVersionList?.some(
      ({ brand, version }) => brand === "Google Chrome" && version === "119.0.6045.193",
    ))
  } catch {
    return false
  }
}

function matchesViewport(root: HTMLDivElement, svg: SVGSVGElement, profile: SignalCometsClockProfile) {
  const viewport = window.visualViewport
  if (!root.isConnected || document.hidden || viewport?.scale !== 1
    || viewport.offsetLeft !== 0 || viewport.offsetTop !== 0) return false

  const outer = root.getBoundingClientRect()
  const source = svg.getBoundingClientRect()
  if (profile === "installed-s22") {
    // The native fullscreen bridge owns mode eligibility. The actual WebView
    // rectangle has a fractional CSS height, despite its integer innerHeight.
    if (root.parentElement?.dataset.offlineBackground !== "massage-lab-background-lines"
      || document.getElementById("root")?.contains(root) !== true
      || window.innerWidth !== S22_WIDTH || Math.abs(window.innerHeight - S22_HEIGHT) > 1
      || window.devicePixelRatio !== S22_DPR
      || Math.abs(viewport.width - outer.width) >= .55 || Math.abs(viewport.height - outer.height) >= 1
      || Math.round(outer.width * S22_DPR) !== S22_BACKING_WIDTH
      || Math.round(outer.height * S22_DPR) !== S22_BACKING_HEIGHT) return false
  } else if (!document.fullscreenElement?.contains(root)
    || window.innerWidth !== WIDTH || window.innerHeight !== HEIGHT || window.devicePixelRatio !== DPR
    || window.screen.width !== WIDTH || window.screen.height !== HEIGHT
    || viewport.width !== WIDTH || viewport.height !== HEIGHT
    || Math.abs(outer.width - WIDTH) >= MATCH_TOLERANCE
    || Math.abs(outer.height - HEIGHT) >= MATCH_TOLERANCE) return false

  const width = profile === "installed-s22" ? outer.width : WIDTH
  const height = profile === "installed-s22" ? outer.height : HEIGHT
  return Math.abs(outer.x) < MATCH_TOLERANCE && Math.abs(outer.y) < MATCH_TOLERANCE
    && Math.abs(source.x + width * 0.04) < MATCH_TOLERANCE
    && Math.abs(source.y + height * 0.04) < MATCH_TOLERANCE
    && Math.abs(source.width - width * 1.08) < MATCH_TOLERANCE
    && Math.abs(source.height - height * 1.08) < MATCH_TOLERANCE
}

function readTracks(svg: SVGSVGElement): Track[] {
  const geometries = new Map<string, Track["geometry"]>()
  return Array.from(svg.querySelectorAll("path"), (path) => {
    const source = path.getAttribute("d")
    const color = path.style.getPropertyValue("--ml-background-line-color")
    const duration = parseFloat(path.style.getPropertyValue("--ml-background-line-cycle"))
    const delay = parseFloat(path.style.getPropertyValue("--ml-background-line-delay"))
    if (!source || !/^#[a-f\d]{6}$/i.test(color) || !Number.isFinite(duration) || duration <= 0
      || !Number.isFinite(delay) || delay < 0) throw new Error("Invalid authored Signal Comets track")
    let geometry = geometries.get(source)
    if (!geometry) {
      const length = path.getTotalLength()
      const count = Math.ceil(length)
      if (!Number.isFinite(length) || count < 1 || count > 3_000) throw new Error("Unsupported Signal Comets path length")
      const points = new Float32Array((count + 1) * 2)
      for (let index = 0; index <= count; index++) {
        const point = path.getPointAtLength(index * length / count)
        points[index * 2] = point.x
        points[index * 2 + 1] = point.y
      }
      geometry = { length, count, points }
      geometries.set(source, geometry)
    }
    const rgb = parseInt(color.slice(1), 16)
    const normalized: [number, number, number] = [
      (rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255,
    ]
    return { geometry, color: normalized, duration, delay }
  })
}
const vertexSource = [
  "attribute vec2 aPosition;attribute vec4 aColor,aA,aB,aC,aD;",
  "uniform vec2 uViewport;varying vec4 vColor,vA,vB,vC,vD;",
  "void main(){gl_Position=vec4(2.0*aPosition.x/uViewport.x-1.0,1.0-2.0*aPosition.y/uViewport.y,0.0,1.0);",
  "vColor=aColor;vA=aA;vB=aB;vC=aC;vD=aD;}",
].join("\n")
const fragmentSource = [
  "precision highp float;uniform vec2 uViewport;uniform float uRadius,uSigma;",
  "varying vec4 vColor,vA,vB,vC,vD;",
  "void segment(vec2 p,vec2 a,vec2 b,inout float nearest,inout float shadowMass){",
  "vec2 d=b-a,q=p-a;float lengthSquared=dot(d,d);if(lengthSquared==0.0)return;",
  "vec2 closest=q-d*clamp(dot(q,d)/lengthSquared,0.0,1.0);nearest=min(nearest,dot(closest,closest));",
  "if(uSigma>0.0){vec2 m=q-d*0.5;float sigma2=uSigma*uSigma;",
  "shadowMass+=sqrt(lengthSquared)*exp(-dot(m,m)/(2.0*sigma2));}}",
  "void main(){vec2 p=vec2(gl_FragCoord.x,uViewport.y-gl_FragCoord.y);float nearest=1e10, mass=0.0;",
  "segment(p,vA.xy,vA.zw,nearest,mass);segment(p,vA.zw,vB.xy,nearest,mass);",
  "segment(p,vB.xy,vB.zw,nearest,mass);segment(p,vB.zw,vC.xy,nearest,mass);",
  "segment(p,vC.xy,vC.zw,nearest,mass);segment(p,vC.zw,vD.xy,nearest,mass);",
  "segment(p,vD.xy,vD.zw,nearest,mass);",
  "float core=clamp(uRadius+0.5-sqrt(nearest),0.0,1.0);float halo=0.0;",
  "if(uSigma>0.0){float sigma2=uSigma*uSigma;vec2 first=p-vA.xy,last=p-vD.zw;",
  "float cap=(exp(-dot(first,first)/(2.0*sigma2))+exp(-dot(last,last)/(2.0*sigma2)))*uRadius*uRadius/(4.0*sigma2);",
  "halo=0.45*min(1.0,mass*uRadius/(3.14159265359*sigma2)+cap);}",
  "float alpha=vColor.a*(core+(1.0-core)*halo);gl_FragColor=vec4(vColor.rgb*alpha,alpha);}",
].join("\n")

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) throw new Error("Signal Comets shader allocation failed")
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader
  gl.deleteShader(shader)
  throw new Error("Signal Comets shader compilation failed")
}

/** One ordered batch of round strokes and their per-path shadows. */
function createBatch(root: HTMLDivElement, svg: SVGSVGElement, profile: SignalCometsClockProfile): Batch {
  const installed = profile === "installed-s22"
  const tracks = readTracks(svg)
  const projection = svg.getScreenCTM()
  if (tracks.length !== STOCK_TRACK_COUNT || !projection
    || projection.b !== 0 || projection.c !== 0 || projection.a <= 0 || projection.d <= 0) {
    throw new Error("Signal Comets geometry is unavailable")
  }
  const rootRect = root.getBoundingClientRect()
  const sourceRect = svg.getBoundingClientRect()
  const wrapper = document.createElement("div")
  wrapper.className = svg.className.baseVal
  wrapper.style.visibility = "hidden"
  const canvas = document.createElement("canvas")
  // Native Clock treats context errors on an attached canvas as a failed view.
  // Create optional native WebGL detached, and advertise its synchronous CSS recovery.
  if (installed) canvas.dataset.webglContextFallback = "css"
  else wrapper.append(canvas)
  svg.after(wrapper)

  let gl: WebGLRenderingContext | null = null
  let program: WebGLProgram | null = null
  let verticesBuffer: WebGLBuffer | null = null
  let vertexShader: WebGLShader | null = null
  let fragmentShader: WebGLShader | null = null
  const dispose = () => {
    if (verticesBuffer) gl?.deleteBuffer(verticesBuffer)
    if (program) gl?.deleteProgram(program)
    if (vertexShader) gl?.deleteShader(vertexShader)
    if (fragmentShader) gl?.deleteShader(fragmentShader)
    wrapper.remove()
  }
  try {
    const mask = wrapper.getBoundingClientRect()
    Object.assign(canvas.style, {
      position: "absolute",
      left: (rootRect.x - mask.x) + "px",
      top: (rootRect.y - mask.y) + "px",
      width: rootRect.width + "px",
      height: rootRect.height + "px",
    })
    const initialRect = installed ? rootRect : canvas.getBoundingClientRect()
    const dpr = installed ? S22_DPR : DPR
    canvas.width = Math.round(initialRect.width * dpr)
    canvas.height = Math.round(initialRect.height * dpr)
    const context = canvas.getContext("webgl", {
      alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: false,
    })
    gl = context
    if (!context || !context.getShaderPrecisionFormat(context.FRAGMENT_SHADER, context.HIGH_FLOAT)?.precision
      || context.getContextAttributes()?.preserveDrawingBuffer !== false
      || canvas.width !== (installed ? S22_BACKING_WIDTH : 2562)
      || canvas.height !== (installed ? S22_BACKING_HEIGHT : 1442)) {
      throw new Error("Signal Comets context unavailable")
    }
    if (installed) wrapper.append(canvas)
    const rect = installed ? canvas.getBoundingClientRect() : initialRect
    if (installed && (Math.abs(rect.x - rootRect.x) > MATCH_TOLERANCE
      || Math.abs(rect.y - rootRect.y) > MATCH_TOLERANCE
      || Math.abs(rect.width - rootRect.width) > MATCH_TOLERANCE
      || Math.abs(rect.height - rootRect.height) > MATCH_TOLERANCE
      || context.drawingBufferWidth !== canvas.width || context.drawingBufferHeight !== canvas.height)) {
      throw new Error("Signal Comets compositor canvas did not match the installed surface")
    }
    vertexShader = compile(context, context.VERTEX_SHADER, vertexSource)
    fragmentShader = compile(context, context.FRAGMENT_SHADER, fragmentSource)
    program = context.createProgram()
    verticesBuffer = context.createBuffer()
    if (!program || !verticesBuffer) throw new Error("Signal Comets program allocation failed")
    context.attachShader(program, vertexShader)
    context.attachShader(program, fragmentShader)
    context.linkProgram(program)
    if (!context.getProgramParameter(program, context.LINK_STATUS)) throw new Error("Signal Comets link failed")
    context.useProgram(program)
    context.bindBuffer(context.ARRAY_BUFFER, verticesBuffer)
    const attributes = [["aPosition",2,0],["aColor",4,2],["aA",4,6],["aB",4,10],["aC",4,14],["aD",4,18]] as const
    for (const [name, count, offset] of attributes) {
      const index = context.getAttribLocation(program, name)
      if (index < 0) throw new Error("Missing Signal Comets vertex attribute")
      context.enableVertexAttribArray(index)
      context.vertexAttribPointer(index, count, context.FLOAT, false, STRIDE * 4, offset * 4)
    }

    const style = getComputedStyle(root)
    const radius = parseFloat(style.getPropertyValue("--ml-background-line-width")) / 2
    const sigma = parseFloat(style.getPropertyValue("--ml-background-line-glow"))
    const densityX = canvas.width / rect.width
    const densityY = canvas.height / rect.height
    const scaleX = projection.a * densityX
    const scaleY = projection.d * densityY
    // Both profiles use the rounded CSS origin. The independently measured
    // residuals are in the physical pixels of their respective backings.
    const offsetX = (projection.e - rect.left + Math.round(sourceRect.left) - sourceRect.left) * densityX
      - (installed ? 1.6875 : 0.5 * canvas.width / 2560)
    const offsetY = (projection.f - rect.top + Math.round(sourceRect.top) - sourceRect.top) * densityY
      - (installed ? 0.21875 : 2 * canvas.height / 1440)
    const radiusPx = radius * (scaleX + scaleY) * 0.5
    const sigmaPx = sigma * (scaleX + scaleY) * 0.5
    const padding = radiusPx + sigmaPx * 3.5 + 1
    context.viewport(0, 0, canvas.width, canvas.height)
    context.uniform2f(context.getUniformLocation(program, "uViewport"), canvas.width, canvas.height)
    context.uniform1f(context.getUniformLocation(program, "uRadius"), radiusPx)
    context.uniform1f(context.getUniformLocation(program, "uSigma"), sigmaPx)
    context.enable(context.BLEND)
    context.blendFunc(context.ONE, context.ONE_MINUS_SRC_ALPHA)
    if (context.getError() !== context.NO_ERROR) throw new Error("Signal Comets setup failed")

    const vertices = new Float32Array(tracks.length * 4 * 6 * STRIDE)
    const points = new Float32Array(POINTS_PER_DASH * 2)
    const emit = (vertex: number, x: number, y: number, color: Track["color"], opacity: number) => {
      const offset = vertex * STRIDE
      vertices[offset] = x
      vertices[offset + 1] = y
      vertices.set(color, offset + 2)
      vertices[offset + 5] = opacity
      vertices.set(points, offset + 6)
    }

    const draw = (seconds: number) => {
      let vertexCount = 0
      for (const track of tracks) {
        if (seconds < track.delay) continue
        const phase = ((seconds - track.delay) % track.duration) / track.duration
        if (phase === 0 || phase >= 0.78) continue
        const opacity = 0.78 * (phase < 0.12 ? phase / 0.12 : phase <= 0.62 ? 1 : (0.78 - phase) / 0.16)
        const fraction = Math.min(1, phase / 0.62)
        const dash = 50 - 30 * fraction
        const offset = 800 * (1 - fraction)
        const geometry = track.geometry
        const rate = geometry.count / geometry.length
        for (let start = -offset; start <= geometry.length; start += dash + 800) {
          const first = Math.max(0, start)
          const end = Math.min(geometry.length, start + dash)
          if (first >= end) continue
          let left = Infinity
          let top = Infinity
          let right = -Infinity
          let bottom = -Infinity
          for (let point = 0; point < POINTS_PER_DASH; point++) {
            const index = Math.min(geometry.count, (first + (end - first) * point / (POINTS_PER_DASH - 1)) * rate)
            const lower = Math.floor(index)
            const weight = index - lower
            const current = lower * 2
            const next = Math.min(current + 2, geometry.points.length - 2)
            const x = (geometry.points[current] + (geometry.points[next] - geometry.points[current]) * weight) * scaleX + offsetX
            const y = (geometry.points[current + 1] + (geometry.points[next + 1] - geometry.points[current + 1]) * weight) * scaleY + offsetY
            points[point * 2] = x
            points[point * 2 + 1] = y
            left = Math.min(left, x)
            right = Math.max(right, x)
            top = Math.min(top, y)
            bottom = Math.max(bottom, y)
          }
          left = Math.max(0, left - padding)
          top = Math.max(0, top - padding)
          right = Math.min(canvas.width, right + padding)
          bottom = Math.min(canvas.height, bottom + padding)
          if (right <= left || bottom <= top) continue
          if ((vertexCount + 6) * STRIDE > vertices.length) throw new Error("Signal Comets batch limit reached")
          emit(vertexCount++, left, top, track.color, opacity)
          emit(vertexCount++, right, top, track.color, opacity)
          emit(vertexCount++, left, bottom, track.color, opacity)
          emit(vertexCount++, left, bottom, track.color, opacity)
          emit(vertexCount++, right, top, track.color, opacity)
          emit(vertexCount++, right, bottom, track.color, opacity)
        }
      }
      context.clear(context.COLOR_BUFFER_BIT)
      if (vertexCount === 0) return false
      context.bufferData(context.ARRAY_BUFFER, vertices.subarray(0, vertexCount * STRIDE), context.DYNAMIC_DRAW)
      context.drawArrays(context.TRIANGLES, 0, vertexCount)
      return true
    }

    return { draw, canvas, context, dispose, show: () => { wrapper.style.removeProperty("visibility") } }
  } catch (error) {
    dispose()
    throw error
  }
}

/** Runs a measured Clock profile and restores the authored SVG on exit or failure. */
export function observeSignalComets(root: HTMLDivElement, svg: SVGSVGElement, profile: SignalCometsClockProfile) {
  const installed = profile === "installed-s22"
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
  const paths = Array.from(svg.querySelectorAll("path"))
  const initialVisibility = svg.style.visibility
  let frame = 0
  let disposed = false
  let pending = false
  let failed = false
  let calibrated: Promise<boolean> | undefined
  let batch: Batch | undefined
  let tracks: Animation[] = []
  let start = 0
  let lastTime = 0
  let showing = false
  const eligible = () => !disposed && !failed && !reduced.matches && matchesViewport(root, svg, profile)

  const stop = () => {
    if (frame) window.cancelAnimationFrame(frame)
    frame = 0
    batch?.canvas.removeEventListener("webglcontextlost", onLoss)
    batch?.dispose()
    batch = undefined
    // The native bridge checks this marker after the canvas loss event.
    if (installed) root.dataset.activeRenderer = "css"
    if (!showing) return
    showing = false
    svg.style.visibility = initialVisibility
    if (!installed) delete root.dataset.activeRenderer
    // Release the inline CSS pause rather than overriding the host's saved
    // Motion Off or the stylesheet's system-reduced-motion behavior with play().
    const paused = reduced.matches || root.closest('[data-background-motion="paused"]') !== null
    const now = document.timeline.currentTime
    const time = paused || typeof now !== "number" ? lastTime : Math.max(0, now - start)
    for (const path of paths) path.style.removeProperty("animation-play-state")
    // Setting currentTime on a CSS animation already canceled by the media
    // query would revive it as an independent animation.
    if (!reduced.matches && root.isConnected) {
      for (const animation of svg.getAnimations({ subtree: true })) {
        if (tracks.includes(animation)) animation.currentTime = time
      }
    }
  }
  function onLoss() {
    failed = true
    stop()
  }
  const draw = (now: number) => {
    if (!batch) return
    try {
      if (batch.context.isContextLost()) {
        onLoss()
        return
      }
      const time = Math.max(0, now - start)
      const painted = batch.draw(time / 1000)
      lastTime = time
      if (painted && !showing) {
        if (batch.context.getError() !== batch.context.NO_ERROR) {
          onLoss()
          return
        }
        showing = true
        for (const path of paths) path.style.animationPlayState = "paused"
        svg.style.visibility = "hidden"
        batch.show()
        root.dataset.activeRenderer = "webgl"
      }
      frame = window.requestAnimationFrame(draw)
    } catch {
      onLoss()
    }
  }
  const reconcile = () => {
    if (!eligible()) {
      stop()
      return
    }
    if (batch || pending) return
    pending = true
    void (async () => {
      try {
        calibrated ??= isCalibratedBrowser(profile)
        if (!await calibrated || !eligible()) return
        const animations = svg.getAnimations({ subtree: true })
        await Promise.all(animations.map((animation) => animation.ready))
        if (!eligible()) return
        const motionStart = animations[0]?.startTime
        if (animations.length !== STOCK_TRACK_COUNT || typeof motionStart !== "number" || !Number.isFinite(motionStart)
          || animations.some((animation) => animation.playState !== "running"
            || typeof animation.startTime !== "number" || Math.abs(animation.startTime - motionStart) > 0.1)) return
        tracks = animations
        start = motionStart
        if (installed) root.dataset.activeRenderer = "css"
        batch = createBatch(root, svg, profile)
        batch.canvas.addEventListener("webglcontextlost", onLoss)
        frame = window.requestAnimationFrame(draw)
      } catch {
        onLoss()
      } finally {
        pending = false
      }
    })()
  }

  const resize = new ResizeObserver(reconcile)
  resize.observe(root)
  resize.observe(svg)
  reduced.addEventListener("change", reconcile)
  document.addEventListener("fullscreenchange", reconcile)
  document.addEventListener("visibilitychange", reconcile)
  window.addEventListener("resize", reconcile)
  window.visualViewport?.addEventListener("resize", reconcile)
  window.visualViewport?.addEventListener("scroll", reconcile)
  reconcile()
  return () => {
    disposed = true
    stop()
    resize.disconnect()
    reduced.removeEventListener("change", reconcile)
    document.removeEventListener("fullscreenchange", reconcile)
    document.removeEventListener("visibilitychange", reconcile)
    window.removeEventListener("resize", reconcile)
    window.visualViewport?.removeEventListener("resize", reconcile)
    window.visualViewport?.removeEventListener("scroll", reconcile)
  }
}
