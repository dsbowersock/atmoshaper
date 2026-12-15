"use client"

import { canObserveWebGlBitmap, observeWebGlFirstDraw } from "./observe-webgl-first-draw"
import { hasVisibleWebGLTrialPixels, observeWebGLTrialFrame } from "./observe-webgl-trial-frame"
import { isMeasuredS22UltraClockBrowser, matchesS22UltraClockFullscreen } from "./s22-ultra-clock-profile"
import {
  createDemandingPrismaticPacer,
  createNote8TwentyFourHourPrismaticPacer,
  isMeasuredDemandingPrismaticOptions,
  isMeasuredNote8PrismaticHost,
  isMeasuredNote8PrismaticScreenOptions,
  isMeasuredNote8PreviousToolsHost,
  isMeasuredPackagedPrismaticHost,
  matchesDemandingPrismaticFullscreen,
  matchesNote8PrismaticViewport,
} from "./prismatic-burst-demanding-clock"
import { createNote8PrismaticBurstRenderer, type Note8PrismaticBurstRenderer } from "./prismatic-burst-note8-r8"
import {
  createNote8ScreenResolve, note8ScreenHeight, note8ScreenWidth,
  note8ScreenOutputHeight, note8ScreenOutputWidth,
} from "./prismatic-burst-note8-screen"
import { PUBLIC_PRODUCT_IDENTITY } from "@/lib/public-product-identity"
import { useEffect, useMemo, useRef } from "react"
import { shouldAnimateAmbientBackground } from "@/lib/motion-preferences"
import { cn } from "@/lib/utils"
import styles from "@/components/backgrounds/BackgroundHost.module.css"
import type { BackgroundEffectProps, MassageLabPrismaticBurstOptions } from "./css-backgrounds"

type ResolvedPrismaticBurstOptions = Required<Omit<MassageLabPrismaticBurstOptions, "colors">> & {
  colors: string[]
}

type PrismaticBurstResources = {
  program: WebGLProgram
  vertexShader: WebGLShader
  fragmentShader: WebGLShader
  vertexBuffer: WebGLBuffer
  gradientTexture: WebGLTexture
  attributePosition: number
  uniforms: {
    renderToFull: WebGLUniformLocation | null
    resolution: WebGLUniformLocation
    time: WebGLUniformLocation
    intensity: WebGLUniformLocation | null
    speed: WebGLUniformLocation | null
    animationType: WebGLUniformLocation | null
    mouse: WebGLUniformLocation | null
    colorCount: WebGLUniformLocation | null
    distort: WebGLUniformLocation | null
    offset: WebGLUniformLocation
    gradient: WebGLUniformLocation | null
    noiseAmount: WebGLUniformLocation | null
    rayCount: WebGLUniformLocation | null
  }
}

const DEFAULT_MASSAGELAB_PRISMATIC_BURST: ResolvedPrismaticBurstOptions = {
  intensity: 2,
  speed: 0.5,
  animationType: "rotate3d",
  colors: [],
  distort: 0,
  offsetX: 0,
  offsetY: 0,
  hoverDampness: 0,
  rayCount: 0,
  mixBlendMode: "lighten",
}

const vertexShaderSource = `#version 300 es
  in vec2 position;

  void main() {
    gl_Position = vec4(position, 0.0, 1.0);
  }
`

type PrismaticShader = "authored" | "stock" | "installedGradient" | "installedDemanding" | "note8Screen"

const rayColorSource = (stock: boolean) => `      vec3 spectralDefault = 1.0 + vec3(
        cos(marchT * 3.0 + 0.0),
        cos(marchT * 3.0 + 1.0),
        cos(marchT * 3.0 + 2.0)
      );
      ${stock ? "vec3 spectral = spectralDefault;" : `float saw = fract(marchT * 0.25);
      float tRay = saw * saw * (3.0 - 2.0 * saw);
      vec3 userGradient = 2.0 * sampleGradient(tRay);
      vec3 spectral = (uColorCount > 0) ? userGradient : spectralDefault;`}
      vec3 base = (0.05 / (0.4 + stepLen)) * smoothstep(5.0, 0.0, rad) * spectral;
      col += base * rayPattern;`

// Keep all 44 samples and their order. Only the measured profiles skip a zero contribution.
function createFragmentShaderSource(shader: PrismaticShader) {
  const stock = shader === "stock"
  const installedGradient = shader === "installedGradient"
  const compact = shader === "note8Screen"
  const demanding = shader === "installedDemanding" || compact
  const rayColor = rayColorSource(stock)

  return `#version 300 es
  precision highp float;
  precision highp int;

  out vec4 fragColor;

  uniform vec2 uResolution;
  ${compact ? "uniform vec2 uRenderToFull;" : ""}
  uniform float uTime;
  ${demanding ? "const float uIntensity = 5.0;" : "uniform float uIntensity;"}
  ${demanding ? "const float uSpeed = 0.5;" : "uniform float uSpeed;"}
  ${demanding ? "const int uAnimType = 1;" : "uniform int uAnimType;"}
  uniform vec2 uMouse;
  ${stock ? "const int uColorCount = 0;" : demanding ? "const int uColorCount = 4;" : "uniform int uColorCount;"}
  ${stock ? "const float uDistort = 0.0;" : demanding ? "const float uDistort = 50.0;" : "uniform float uDistort;"}
  uniform vec2 uOffset;
  uniform sampler2D uGradient;
  ${demanding ? "const float uNoiseAmount = 0.8;" : "uniform float uNoiseAmount;"}
  ${stock ? "const int uRayCount = 0;" : demanding ? "const int uRayCount = 64;" : "uniform int uRayCount;"}

  float hash21(vec2 p) {
    p = floor(p);
    float f = 52.9829189 * fract(dot(p, vec2(0.065, 0.005)));
    return fract(f);
  }

  mat2 rot30() {
    return mat2(0.8, -0.5, 0.5, 0.8);
  }

  float layeredNoise(vec2 fragPx) {
    vec2 p = mod(fragPx + vec2(uTime * 30.0, -uTime * 21.0), 1024.0);
    vec2 q = rot30() * p;
    float n = 0.0;
    n += 0.40 * hash21(q);
    n += 0.25 * hash21(q * 2.0 + 17.0);
    n += 0.20 * hash21(q * 4.0 + 47.0);
    n += 0.10 * hash21(q * 8.0 + 113.0);
    n += 0.05 * hash21(q * 16.0 + 191.0);
    return n;
  }

  vec3 rayDir(vec2 frag, vec2 res, vec2 offset, float dist) {
    float focal = res.y * max(dist, 1e-3);
    return normalize(vec3(2.0 * (frag - offset) - res, focal));
  }

  float edgeFade(vec2 frag, vec2 res, vec2 offset) {
    vec2 toC = frag - 0.5 * res - offset;
    float r = length(toC) / (0.5 * min(res.x, res.y));
    float x = clamp(r, 0.0, 1.0);
    float q = x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
    float s = q * 0.5;
    s = pow(s, 1.5);
    float tail = 1.0 - pow(1.0 - s, 2.0);
    s = mix(s, tail, 0.2);
    float dn = (layeredNoise(frag * 0.15) - 0.5) * 0.0015 * s;
    return clamp(s + dn, 0.0, 1.0);
  }

  mat3 rotX(float a) {
    float c = cos(a), s = sin(a);
    return mat3(1.0,0.0,0.0, 0.0,c,-s, 0.0,s,c);
  }

  mat3 rotY(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c,0.0,s, 0.0,1.0,0.0, -s,0.0,c);
  }

  mat3 rotZ(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c,-s,0.0, s,c,0.0, 0.0,0.0,1.0);
  }

  vec3 sampleGradient(float t) {
    t = clamp(t, 0.0, 1.0);
    return texture(uGradient, vec2(t, 0.5)).rgb;
  }

  vec2 rot2(vec2 v, float a) {
    float s = sin(a), c = cos(a);
    return mat2(c, -s, s, c) * v;
  }

  float bendAngle(vec3 q, float t) {
    float a = 0.8 * sin(q.x * 0.55 + t * 0.6)
      + 0.7 * sin(q.y * 0.50 - t * 0.5)
      + 0.6 * sin(q.z * 0.60 + t * 0.7);
    return a;
  }

  void main() {${installedGradient ? "\n    if (uDistort != 0.0 || uRayCount != 0) discard;" : ""}
    vec2 frag = gl_FragCoord.xy${compact ? " * uRenderToFull" : ""};
    float t = uTime * uSpeed;
    float jitterAmp = 0.1 * clamp(uNoiseAmount, 0.0, 1.0);
    vec3 dir = rayDir(frag, uResolution, uOffset, 1.0);
    float marchT = 0.0;
    vec3 col = vec3(0.0);
    float n = layeredNoise(frag);
    vec4 c = cos(t * 0.2 + vec4(0.0, 33.0, 11.0, 0.0));
    mat2 M2 = mat2(c.x, c.y, c.z, c.w);
${installedGradient ? "" : `${stock ? "" : "    float amp = clamp(uDistort, 0.0, 50.0) * 0.15;"}\n`}    mat3 rot3dMat = mat3(1.0);
    if (uAnimType == 1) {
      vec3 ang = vec3(t * 0.31, t * 0.21, t * 0.17);
      rot3dMat = rotZ(ang.z) * rotY(ang.y) * rotX(ang.x);
    }
    mat3 hoverMat = mat3(1.0);
    if (uAnimType == 2) {
      vec2 m = uMouse * 2.0 - 1.0;
      vec3 ang = vec3(m.y * 0.6, m.x * 0.6, 0.0);
      hoverMat = rotY(ang.y) * rotX(ang.x);
    }

    for (int i = 0; i < 44; ++i) {
      vec3 P = marchT * dir;
      P.z -= 2.0;
      float rad = length(P);
      vec3 Pl = P * (10.0 / max(rad, 1e-6));
      if (uAnimType == 0) {
        Pl.xz *= M2;
      } else if (uAnimType == 1) {
        Pl = rot3dMat * Pl;
      } else {
        Pl = hoverMat * Pl;
      }
      float stepLen = min(rad - 0.3, n * jitterAmp) + 0.1;
      ${stock || installedGradient ? "vec3 Pb = Pl;" : `float grow = smoothstep(0.35, 3.0, marchT);
      float a1 = amp * grow * bendAngle(Pl * 0.6, t);
      float a2 = 0.5 * amp * grow * bendAngle(Pl.zyx * 0.5 + 3.1, t * 0.9);
      vec3 Pb = Pl;
      Pb.xz = rot2(Pb.xz, a1);
      Pb.xy = rot2(Pb.xy, a2);`}
${installedGradient ? `      float firstFactor = sin(Pb.x + cos(Pb.y) * cos(Pb.z));
      vec3 contribution = vec3(0.0);
      float secondFactor = sin(Pb.z + sin(Pb.y) * cos(Pb.x + t));
      float product = firstFactor * secondFactor;
      if (product > 0.5) {
        float rayPattern = smoothstep(0.5, 0.7, product);
        vec3 spectralDefault = 1.0 + vec3(
          cos(marchT * 3.0 + 0.0),
          cos(marchT * 3.0 + 1.0),
          cos(marchT * 3.0 + 2.0)
        );
        float saw = fract(marchT * 0.25);
        float tRay = saw * saw * (3.0 - 2.0 * saw);
        vec3 userGradient = 2.0 * sampleGradient(tRay);
        vec3 spectral = (uColorCount > 0) ? userGradient : spectralDefault;
        vec3 base = (0.05 / (0.4 + stepLen)) * smoothstep(5.0, 0.0, rad) * spectral;
        contribution = base * rayPattern;
      }
      col += contribution;` : `      float rayPattern = smoothstep(
        0.5,
        0.7,
        sin(Pb.x + cos(Pb.y) * cos(Pb.z)) * sin(Pb.z + sin(Pb.y) * cos(Pb.x + t))
      );
${stock ? "" : `      if (uRayCount > 0) {
        ${demanding ? `float angularCos;
        vec2 squaredXY = Pb.xy * Pb.xy;
        float radialXY = squaredXY.x + squaredXY.y;
        if (uRayCount == 64 && radialXY > 1e-8) {
          // Start at cos(2θ) and double five times to reach cos(64θ).
          angularCos = (squaredXY.x - squaredXY.y) / radialXY;
          for (int doubling = 0; doubling < 5; ++doubling) {
            angularCos = 2.0 * angularCos * angularCos - 1.0;
          }
        } else {
          float ang = atan(Pb.y, Pb.x);
          angularCos = cos(float(uRayCount) * ang);
        }
        float comb = 0.5 + 0.5 * angularCos;` : `float ang = atan(Pb.y, Pb.x);
        float comb = 0.5 + 0.5 * cos(float(uRayCount) * ang);`}
        comb = pow(comb, 3.0);
        rayPattern *= smoothstep(0.15, 0.95, comb);
      }`}
${demanding ? `      if (rayPattern != 0.0) {
  ${rayColor.replaceAll("\n", "\n  ")}
      }` : rayColor}`}
      marchT += stepLen;
    }

    col *= edgeFade(frag, uResolution, uOffset);
    col *= uIntensity;
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`
}

// AtmoShaper Prismatic Burst is a WebGL2/OGL shader. AtmoShaper keeps the
// shader math and gradient texture model while owning WebGL lifecycle cleanup.
export default function MassageLabPrismaticBurstBackground({
  className,
  onRenderReadyChange,
  onInstalledPrismaticBurstFailure,
  reduceMotion = false,
  prismaticBurstClockStockShader = false,
  prismaticBurstClockDemandingShader = false,
  prismaticBurstNote8Screen = false,
  note8ClockGlyphsReady = false,
  onNote8ClockGlyphPreparation,
  installedPrismaticBurstFullscreen,
  note8TwentyFourHourPacing = false,
  massageLabPrismaticBurst,
}: BackgroundEffectProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const pointerTargetRef = useRef<[number, number]>([0.5, 0.5])
  const pointerSmoothRef = useRef<[number, number]>([0.5, 0.5])
  const contextRecovery = useRef<{
    status: "healthy" | "lost" | "restoring"
    active?: { lost: () => void; restored: () => void }
  }>({ status: "healthy" })
  const options = useMemo(
    () => resolvePrismaticBurstOptions(massageLabPrismaticBurst),
    [massageLabPrismaticBurst],
  )

  const installedFullscreen = useRef(installedPrismaticBurstFullscreen)
  const paceTwentyFourHour = useRef(note8TwentyFourHourPacing)
  const refreshInstalled = useRef<(() => void) | null>(null)
  const refreshNote8Screen = useRef<(() => void) | null>(null)
  const preparedClockGlyphs = useRef(note8ClockGlyphsReady)

  useEffect(() => {
    preparedClockGlyphs.current = note8ClockGlyphsReady
    refreshNote8Screen.current?.()
  }, [note8ClockGlyphsReady])
  const mayUseInstalled = installedPrismaticBurstFullscreen !== undefined
  useEffect(() => {
    installedFullscreen.current = installedPrismaticBurstFullscreen
    paceTwentyFourHour.current = note8TwentyFourHourPacing
    refreshInstalled.current?.()
  }, [installedPrismaticBurstFullscreen, note8TwentyFourHourPacing])

  // The same canvas can outlive an options effect while its context is lost.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const recovery = contextRecovery.current
    const lost = (event: Event) => {
      event.preventDefault()
      recovery.status = "lost"
      recovery.active?.lost()
    }
    const restored = () => {
      if (recovery.status !== "lost") return
      recovery.status = "restoring"
      recovery.active?.restored()
    }
    canvas.addEventListener("webglcontextlost", lost)
    canvas.addEventListener("webglcontextrestored", restored)
    return () => {
      canvas.removeEventListener("webglcontextlost", lost)
      canvas.removeEventListener("webglcontextrestored", restored)
    }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    const gl = canvas?.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: "high-performance",
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      stencil: false,
    })

    if (!canvas || !gl) {
      onInstalledPrismaticBurstFailure?.()
      return undefined
    }

    const recovery = contextRecovery.current
    if (gl.isContextLost()) recovery.status = "lost"
    let authored = recovery.status === "healthy" ? createPrismaticBurstResources(gl, options.colors, "authored") : null
    // Initial shader allocation can itself lose the context. Keep the canvas
    // subscribed so the subsequent restore event can rebuild the resources.
    if (gl.isContextLost()) {
      authored = null
      recovery.status = "lost"
    }
    if (!authored && recovery.status === "healthy") {
      onInstalledPrismaticBurstFailure?.()
      return undefined
    }
    let resources = authored
    let stock: PrismaticBurstResources | null | undefined
    let installedGradient: PrismaticBurstResources | null | undefined
    let demanding: PrismaticBurstResources | null | undefined
    let note8: Note8PrismaticBurstRenderer | null | undefined
    let note8Active = false
    let compactScreen: { material: PrismaticBurstResources; resolve: NonNullable<ReturnType<typeof createNote8ScreenResolve>> } | null = null
    let compactScreenFailed = false
    let compactScreenActive = false
    let compactScreenWarmed = false
    const disposeCompactScreen = () => {
      compactScreenActive = false
      compactScreenWarmed = false
      if (!compactScreen) return
      compactScreen.resolve.dispose()
      disposePrismaticBurstResources(gl, compactScreen.material)
      compactScreen = null
    }
    let checkedInstalledDraw = false
    let checkedDemandingDraw = false
    const measuredPacer = createDemandingPrismaticPacer()
    const twentyFourHourPacer = createNote8TwentyFourHourPrismaticPacer()
    let activePacer = measuredPacer
    const pacer = {
      shouldDraw(timestamp: number) {
        const next = note8Active && paceTwentyFourHour.current ? twentyFourHourPacer : measuredPacer
        if (next !== activePacer) {
          next.reset()
          activePacer = next
        }
        return activePacer.shouldDraw(timestamp)
      },
      reset() {
        measuredPacer.reset()
        twentyFourHourPacer.reset()
      },
    }
    let measuredBrowser = false
    const maySpecialize = prismaticBurstClockStockShader && isMeasuredStockOptions(options)
    const maySpecializeInstalled = mayUseInstalled && isMeasuredInstalledOptions(options)
    const mayUseNote8 = maySpecializeInstalled && isMeasuredNote8PrismaticHost(window.location, navigator.userAgent)
    const maySpecializeDemanding = prismaticBurstClockDemandingShader && isMeasuredDemandingPrismaticOptions(options)
      && isMeasuredPackagedPrismaticHost(window.location, navigator.userAgent)
    const mayUseCompactScreen = prismaticBurstNote8Screen && Boolean(onNote8ClockGlyphPreparation)
      && isMeasuredNote8PrismaticScreenOptions(options)
      && isMeasuredNote8PreviousToolsHost(window.location, navigator.userAgent)
    const visualViewport = maySpecialize ? window.visualViewport : null
    let rendererReady = false
    let awaitingResizedFrame = false
    const reportReady = (ready: boolean) => {
      rendererReady = ready
      if (ready) awaitingResizedFrame = false
      onRenderReadyChange?.(ready)
    }
    // Trials additionally prove visible pixels. Installed Clock only needs
    // the first accepted draw and does not sample its measured animation.
    const verifyTrialFrame = onRenderReadyChange && !onInstalledPrismaticBurstFailure
    const createGpuReadiness = () => verifyTrialFrame
      ? observeWebGLTrialFrame(gl, pixels => hasVisibleWebGLTrialPixels(pixels, { minimumChannel: 1 }), reportReady)
      : undefined
    let gpuReadiness: ReturnType<typeof createGpuReadiness>
    let fallbackFrame = 0
    const createBitmapReadiness = () => verifyTrialFrame && canObserveWebGlBitmap()
      ? observeWebGlFirstDraw(gl, reportReady, {
        fallbackOnResize: true,
        fallbackOnDrawError: true,
        onBitmapFailure: () => {
          // Prismatic Burst already owns a WebGL 2 context. Verify the next
          // frame on that context, including a redraw when motion is paused.
          gpuReadiness = createGpuReadiness()
          fallbackFrame = window.requestAnimationFrame(render)
        },
      })
      : undefined
    let readiness = authored ? createBitmapReadiness() : undefined
    if (authored && !readiness) gpuReadiness = createGpuReadiness()

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
    const compactViewportQuery = window.matchMedia("(max-width: 360px), (max-height: 360px)")
    const startTime = performance.now()
    let lastFrameTime = startTime
    let elapsedTime = 0
    let frame = 0
    let recoveryTimer = 0
    let disposed = false
    let width = 1
    let height = 1

    const shouldAnimate = (documentHidden = document.visibilityState !== "visible") => shouldAnimateAmbientBackground({
      prefersReducedMotion: reducedMotionQuery.matches,
      ambientMotionMode: reduceMotion ? "reduced" : "system",
      compactViewport: compactViewportQuery.matches,
      documentHidden,
    })
    const willContinue = (animate: boolean) => animate && (options.speed > 1e-6 || options.animationType === "hover")

    const resizeBacking = (backingWidth: number, backingHeight: number) => {
      if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
        pacer.reset()
        // A verified frame cannot establish readiness for a different backing,
        // including when the animation keeps running through the resize.
        const verifyReplacement = rendererReady || awaitingResizedFrame
        // Keep ordinary in-flight captures on their revision checks, but give a
        // new backing its own bounded samples when the old verifier has stopped.
        const replaceBitmapSample = verifyReplacement
          || (readiness !== undefined && (mayUseCompactScreen || readiness.isStopped()))
        // A stopped fence cannot accept the new backing even when the
        // old backing never became ready and no longer has a pending sample.
        const replaceGpuSample = gpuReadiness !== undefined
        if (verifyReplacement) awaitingResizedFrame = true
        if (replaceBitmapSample) readiness?.release()
        if (replaceGpuSample) gpuReadiness?.dispose()
        canvas.width = backingWidth
        canvas.height = backingHeight
        if (replaceGpuSample) gpuReadiness = createGpuReadiness()
        if (replaceBitmapSample) {
          readiness = gpuReadiness ? undefined : createBitmapReadiness()
          if (!readiness && !gpuReadiness) gpuReadiness = createGpuReadiness()
        }
      }

      gl.viewport(0, 0, backingWidth, backingHeight)
    }

    const originalCanvasOpacity = canvas.style.opacity
    const originalCanvasWillChange = canvas.style.willChange
    let preparingClock = false
    let startupTimer = 0
    let stableResolveCount = 0
    let lastResolveAt: number | undefined

    /** Keep one compositor surface through the reveal so the first visible frame can reuse it. */
    const stopClockPreparation = () => {
      if (!preparingClock) return
      window.clearTimeout(startupTimer)
      startupTimer = 0
      stableResolveCount = 0
      lastResolveAt = undefined
      preparingClock = false
      canvas.style.opacity = originalCanvasOpacity
      canvas.style.willChange = originalCanvasWillChange
      onNote8ClockGlyphPreparation?.(false)
    }

    const beginClockPreparation = () => {
      if (preparingClock) return
      preparingClock = true
      // Preserve the cold startup paint drain. A retained renderer can keep
      // showing the authored layer while the glyphs prepare on reentry.
      if (!compactScreenWarmed) canvas.style.opacity = "0.001"
      canvas.style.willChange = "opacity"
      onNote8ClockGlyphPreparation?.(true)
      // Allocation failure or slow preparation must leave the Clock on its authored path.
      startupTimer = window.setTimeout(() => {
        compactScreenFailed = true
        stopClockPreparation()
        render()
      }, 5500)
    }

    const observeClockStartup = () => {
      if (!startupTimer) return
      // The measured Note 8 reveal used 16 consecutive resolve intervals of
      // at most 42 ms to let the initial raster and compositor work drain.
      const at = performance.now()
      stableResolveCount = lastResolveAt !== undefined && at - lastResolveAt <= 42
        ? stableResolveCount + 1
        : 0
      lastResolveAt = at
      if (stableResolveCount < 16) return
      window.clearTimeout(startupTimer)
      startupTimer = 0
      compactScreenWarmed = true
      canvas.style.opacity = originalCanvasOpacity
    }

    const resize = () => {
      if (!authored) return
      // Only an ordinary, visible Previous Tools Clock in DOM fullscreen can
      // change its backing. Its existing Screen composition and settings stay put.
      const fullscreen = document.fullscreenElement
      const ownsFullscreen = fullscreen?.contains(canvas) === true
      const compactClockScope = mayUseCompactScreen && !compactScreenFailed && shouldAnimate(false)
        && (window.location.hash === "#/clock" || window.location.hash === "#/clock?panel=background")
        && canvas.closest("[data-native-shared-clock]:not([hidden])") !== null
      const canRetainCompactClock = compactClockScope && (!fullscreen || ownsFullscreen)
      if (mayUseCompactScreen && document.visibilityState !== "visible") {
        // Android can report intermediate viewport sizes while covering the
        // WebView. Defer geometry and drawing until it becomes visible again.
        if (!canRetainCompactClock || startupTimer) {
          if (!canRetainCompactClock || !compactScreenWarmed) disposeCompactScreen()
          stopClockPreparation()
        }
        return false
      }
      const previousResources = resources
      const previousNote8Active = note8Active
      const bounds = canvas.getBoundingClientRect()
      const cssWidth = Math.max(1, Math.floor(bounds.width))
      const cssHeight = Math.max(1, Math.floor(bounds.height))
      const dpr = Math.min(window.devicePixelRatio || 1, compactViewportQuery.matches ? 1 : 2)
      width = Math.max(1, Math.floor(cssWidth * dpr))
      height = Math.max(1, Math.floor(cssHeight * dpr))
      const compactEligible = compactClockScope && ownsFullscreen
        && Math.abs(bounds.width - 846) < 0.1 && Math.abs(bounds.height - 412) < 0.1
        && matchesNote8PrismaticViewport(bounds, width, height)
      if (compactEligible) {
        beginClockPreparation()
        if (!preparedClockGlyphs.current && !compactScreenWarmed) return false
      }
      const compactReady = compactEligible && preparedClockGlyphs.current
      if (compactReady && !compactScreen) {
        let material: PrismaticBurstResources | null = null
        try {
          material = createPrismaticBurstResources(gl, options.colors, "note8Screen")
          const resolve = material && createNote8ScreenResolve(gl, material.vertexShader, material.attributePosition, width, height)
          if (material && resolve) compactScreen = { material, resolve }
        } catch {
          // The optional program can fail independently of the existing authored shader.
        }
        if (!compactScreen) {
          if (material) disposePrismaticBurstResources(gl, material)
          if (!gl.isContextLost()) gl.getError()
          compactScreenFailed = true
          stopClockPreparation()
        }
      } else if (!compactEligible) {
        // Android can report fullscreen before the final viewport arrives.
        // Draw authored artwork until it matches, keeping the warmed program.
        if (!canRetainCompactClock || !compactScreenWarmed) disposeCompactScreen()
        stopClockPreparation()
      }
      if (compactEligible && gl.isContextLost()) return false
      compactScreenActive = compactReady && compactScreen !== null
      resizeBacking(compactScreenActive ? note8ScreenOutputWidth : width, compactScreenActive ? note8ScreenOutputHeight : height)
      // Profile checks run on resize/fullscreen notifications. Switching programs
      // leaves the component and its continuous elapsed-time clock in place.
      note8Active = false
      if (mayUseNote8 && installedFullscreen.current && shouldAnimate() && matchesNote8PrismaticViewport(bounds, width, height)) {
        if (note8 === undefined) note8 = createNote8PrismaticBurstRenderer(gl)
        note8Active = note8 !== null
        resources = authored
      } else if (maySpecializeDemanding && shouldAnimate() && matchesDemandingPrismaticFullscreen(canvas, bounds, width, height)) {
        if (demanding === undefined) {
          try {
            demanding = createPrismaticBurstResources(gl, options.colors, "installedDemanding")
          } catch {
            demanding = null
          }
        }
        resources = demanding ?? authored
      } else if (measuredBrowser && matchesS22UltraClockFullscreen(canvas, bounds, visualViewport, width, height)) {
        if (stock === undefined) stock = createPrismaticBurstResources(gl, options.colors, "stock")
        resources = stock ?? authored
      } else if (maySpecializeInstalled && installedFullscreen.current && shouldAnimate()
        && matchesInstalledPrismaticBurstViewport(bounds, width, height)) {
        if (installedGradient === undefined) installedGradient = createPrismaticBurstResources(gl, options.colors, "installedGradient")
        resources = installedGradient ?? authored
      } else {
        resources = authored
      }
      if (resources !== previousResources || note8Active !== previousNote8Active) pacer.reset()
      return true
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (options.animationType !== "hover") {
        return
      }

      const bounds = canvas.getBoundingClientRect()
      const x = (event.clientX - bounds.left) / Math.max(bounds.width, 1)
      const y = (event.clientY - bounds.top) / Math.max(bounds.height, 1)
      pointerTargetRef.current = [
        Math.min(1, Math.max(0, x)),
        Math.min(1, Math.max(0, y)),
      ]
    }

    const draw = (timestamp: number, scheduled = false) => {
      if (disposed || !authored || !resources) {
        return
      }

      // Resize draws use performance.now(), which can be ahead of the next
      // animation callback's timestamp. Keep the shader and pointer clocks monotonic.
      const frameTime = Math.max(timestamp, lastFrameTime)
      const dt = (frameTime - lastFrameTime) / 1000
      lastFrameTime = frameTime
      const animate = shouldAnimate()
      if (animate) {
        elapsedTime = (frameTime - startTime) / 1000
      }

      const tau = 0.02 + options.hoverDampness * 0.5
      const alpha = tau > 0 ? 1 - Math.exp(-dt / tau) : 1
      const target = pointerTargetRef.current
      const smooth = pointerSmoothRef.current
      smooth[0] += (target[0] - smooth[0]) * alpha
      smooth[1] += (target[1] - smooth[1]) * alpha

      const time = animate ? elapsedTime : 0
      if (compactScreenActive && compactScreen) {
        const { material, resolve } = compactScreen
        try {
          resolve.draw(time, () => renderPrismaticBurst(gl, material, width, height, time, smooth, options))
          if (scheduled) observeClockStartup()
        } catch {
          disposeCompactScreen()
          compactScreenFailed = true
          stopClockPreparation()
          if (gl.isContextLost()) return
          resizeBacking(width, height)
          renderPrismaticBurst(gl, authored, width, height, time, smooth, options)
        }
      } else if (note8Active && note8) {
        try {
          note8.draw(time)
        } catch {
          note8.dispose()
          note8 = null
          note8Active = false
          pacer.reset()
          if (gl.isContextLost()) return
          renderPrismaticBurst(gl, authored, width, height, time, smooth, options)
        }
      } else if (demanding && resources === demanding) {
        let failed = false
        try {
          renderPrismaticBurst(gl, demanding, width, height, time, smooth, options)
          if (!checkedDemandingDraw) {
            checkedDemandingDraw = true
            failed = gl.getError() !== gl.NO_ERROR
          }
        } catch {
          failed = true
        }
        if (failed) {
          disposePrismaticBurstResources(gl, demanding)
          demanding = null
          resources = authored
          pacer.reset()
          renderPrismaticBurst(gl, authored, width, height, time, smooth, options)
        }
      } else {
        renderPrismaticBurst(gl, resources, width, height, time, smooth, options)
      }
      if (installedGradient && resources === installedGradient && !checkedInstalledDraw) {
        checkedInstalledDraw = true
        if (gl.getError() !== gl.NO_ERROR) {
          disposePrismaticBurstResources(gl, installedGradient)
          installedGradient = null
          resources = authored
          renderPrismaticBurst(gl, authored, width, height, time, smooth, options)
        }
      }
      if (onInstalledPrismaticBurstFailure && !rendererReady && !gl.isContextLost() && gl.getError() === gl.NO_ERROR) {
        reportReady(true)
      }
      const shouldContinue = willContinue(animate)
      // Bitmap verification can install the GPU observer after a failed draw.
      // The new observer must wait for a separate frame.
      const redrawStill = shouldContinue || document.hidden ? undefined : render
      gpuReadiness?.sample(undefined, redrawStill)
      readiness?.drawn(redrawStill)

      if (shouldContinue) {
        frame = window.requestAnimationFrame(drawScheduled)
      }
    }

    const drawScheduled = (timestamp: number) => {
      if (disposed || !resources) return
      // Pace only a measured moving renderer. Resize and still draws are immediate.
      if ((note8Active || (demanding && resources === demanding)) && !pacer.shouldDraw(timestamp)) {
        frame = window.requestAnimationFrame(drawScheduled)
        return
      }
      draw(timestamp, true)
    }

    const render = () => {
      window.cancelAnimationFrame(frame)
      if (disposed || !resources) return
      if (!resize()) return
      lastFrameTime = performance.now()
      draw(lastFrameTime)
    }

    const clearRecoveryTimer = () => {
      window.clearTimeout(recoveryTimer)
      recoveryTimer = 0
    }

    // Each settings generation has a bounded retry budget. A later control
    // change can give a healthy context another opportunity to allocate.
    let recoveryAttempts = 0
    const onContextLost = () => {
      stopClockPreparation()
      clearRecoveryTimer()
      recoveryAttempts = 0
      pacer.reset()
      window.cancelAnimationFrame(frame)
      window.cancelAnimationFrame(fallbackFrame)
      readiness?.release()
      gpuReadiness?.dispose()
      readiness = undefined
      gpuReadiness = undefined
      // All GL handles belong to the lost context.
      authored = resources = null
      compactScreen = null
      compactScreenActive = false
      compactScreenWarmed = false
      compactScreenFailed = true
      demanding = stock = installedGradient = undefined
      note8 = null
      note8Active = false
      reportReady(false)
    }

    const retryDelays = [100, 250, 500]
    const restore = () => {
      recoveryTimer = 0
      if (disposed || recovery.status !== "restoring" || gl.isContextLost() || recoveryAttempts > retryDelays.length) return
      const retryDelay = retryDelays[recoveryAttempts++]
      let restored
      try {
        while (!gl.isContextLost() && gl.getError() !== gl.NO_ERROR) {
          // An earlier partial allocation must not fail this attempt's upload check.
        }
        if (gl.isContextLost()) return
        restored = createPrismaticBurstResources(gl, options.colors, "authored", { verifyGradientUpload: true })
      } catch {
        restored = null
      }
      if (gl.isContextLost()) return
      if (!restored) {
        if (retryDelay !== undefined) recoveryTimer = window.setTimeout(restore, retryDelay)
        return
      }

      // Retain the existing effect clock. Paced variants remain disabled for this
      // restored renderer, as in the immediate authored fallback.
      authored = restored
      resources = restored
      demanding = null
      note8 = null
      note8Active = false
      stock = undefined
      installedGradient = undefined
      checkedInstalledDraw = false
      checkedDemandingDraw = false
      recovery.status = "healthy"
      readiness = createBitmapReadiness()
      if (!readiness) gpuReadiness = createGpuReadiness()
      render()
    }
    recovery.active = { lost: onContextLost, restored: restore }

    const resizeObserver = new ResizeObserver(render)
    resizeObserver.observe(canvas)
    window.addEventListener("resize", render, { passive: true })
    window.addEventListener("pointermove", handlePointerMove, { passive: true })
    document.addEventListener("visibilitychange", render)
    reducedMotionQuery.addEventListener("change", render)
    compactViewportQuery.addEventListener("change", render)
    if (maySpecializeInstalled) refreshInstalled.current = render
    if (mayUseCompactScreen) refreshNote8Screen.current = render
    if (maySpecialize || maySpecializeDemanding || mayUseCompactScreen) document.addEventListener("fullscreenchange", render)
    const note8RouteEvents = ["hashchange", "popstate", "atmoshaper:native-route"]
    let currentNote8Route = window.location.hash
    const refreshNote8Route = () => {
      const nextRoute = window.location.hash
      if (nextRoute === currentNote8Route) return
      currentNote8Route = nextRoute
      render()
    }
    if (mayUseCompactScreen) {
      // Previous Tools uses history state and its own event as well as ordinary hash navigation.
      for (const event of note8RouteEvents) window.addEventListener(event, refreshNote8Route)
    }
    if (maySpecialize) {
      visualViewport?.addEventListener("resize", render)
      visualViewport?.addEventListener("scroll", render, { passive: true })
      void isMeasuredS22UltraClockBrowser().then((matches) => {
        if (!disposed && matches) {
          measuredBrowser = true
          render()
        }
      })
    }
    if (recovery.status === "restoring") restore()
    else render()

    return () => {
      recovery.active = undefined
      clearRecoveryTimer()
      readiness?.release()
      gpuReadiness?.dispose()
      disposed = true
      window.cancelAnimationFrame(frame)
      window.cancelAnimationFrame(fallbackFrame)
      resizeObserver.disconnect()
      window.removeEventListener("resize", render)
      window.removeEventListener("pointermove", handlePointerMove)
      document.removeEventListener("visibilitychange", render)
      reducedMotionQuery.removeEventListener("change", render)
      compactViewportQuery.removeEventListener("change", render)
      if (maySpecialize || maySpecializeDemanding || mayUseCompactScreen) document.removeEventListener("fullscreenchange", render)
      if (mayUseCompactScreen) {
        for (const event of note8RouteEvents) window.removeEventListener(event, refreshNote8Route)
        refreshNote8Screen.current = null
      }
      stopClockPreparation()
      disposeCompactScreen()
      if (maySpecialize) {
        visualViewport?.removeEventListener("resize", render)
        visualViewport?.removeEventListener("scroll", render)
      }
      if (maySpecializeInstalled) refreshInstalled.current = null
      if (installedGradient) disposePrismaticBurstResources(gl, installedGradient)
      if (demanding) disposePrismaticBurstResources(gl, demanding)
      note8?.dispose()
      if (stock) disposePrismaticBurstResources(gl, stock)
      if (authored) disposePrismaticBurstResources(gl, authored)
      canvas.width = 1
      canvas.height = 1
    }
  }, [mayUseInstalled, onInstalledPrismaticBurstFailure, onNote8ClockGlyphPreparation, onRenderReadyChange, options, prismaticBurstClockDemandingShader, prismaticBurstClockStockShader, prismaticBurstNote8Screen, reduceMotion])

  const mixBlendMode = options.mixBlendMode === "none" ? undefined : options.mixBlendMode

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn(styles.massageLabPrismaticBurstCanvas, className)}
      style={{ mixBlendMode }}
    />
  )
}

/** Keep both physical shader proofs limited to the observed stock controls. */
function hasMeasuredPrismaticBurstControls(options: ResolvedPrismaticBurstOptions) {
  const defaults = DEFAULT_MASSAGELAB_PRISMATIC_BURST
  return options.intensity === defaults.intensity && options.speed === defaults.speed
    && options.animationType === defaults.animationType && options.distort === defaults.distort
    && options.rayCount === defaults.rayCount && options.offsetX === defaults.offsetX
    && options.offsetY === defaults.offsetY && options.mixBlendMode === defaults.mixBlendMode
}

function isMeasuredStockOptions(options: ResolvedPrismaticBurstOptions) {
  return options.colors.length === 0 && hasMeasuredPrismaticBurstControls(options)
}

const measuredInstalledGradient = ["#8a5cf6", "#ec4899", "#fb7185", "#0f172a"]

/** Match the actual four uploaded gradient texels and the stock controls. */
function isMeasuredInstalledOptions(options: ResolvedPrismaticBurstOptions) {
  return options.colors.length === measuredInstalledGradient.length
    && options.colors.every((color, index) => color.toLowerCase() === measuredInstalledGradient[index])
    && options.hoverDampness === DEFAULT_MASSAGELAB_PRISMATIC_BURST.hoverDampness
    && hasMeasuredPrismaticBurstControls(options)
}

/** Installed fullscreen is supplied by Compose and does not use DOM fullscreen. */
function matchesInstalledPrismaticBurstViewport(bounds: DOMRectReadOnly, width: number, height: number) {
  return window.innerWidth === 823 && window.innerHeight === 384 && window.devicePixelRatio === 3.75
    && Math.floor(bounds.width) === 823 && Math.floor(bounds.height) === 384
    && width === 1646 && height === 768
}

function createPrismaticBurstResources(
  gl: WebGL2RenderingContext,
  colors: string[],
  shader: PrismaticShader,
  { verifyGradientUpload = false }: { verifyGradientUpload?: boolean } = {},
): PrismaticBurstResources | null {
  const stock = shader === "stock"
  const demanding = shader === "installedDemanding" || shader === "note8Screen"
  const specialized = shader !== "authored"
  const installed = shader === "installedGradient" || demanding
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexShaderSource)
  if (!vertexShader) return null
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, createFragmentShaderSource(shader))
  if (!fragmentShader) {
    gl.deleteShader(vertexShader)
    return null
  }

  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vertexShader)
    gl.deleteShader(fragmentShader)
    return null
  }

  gl.attachShader(program, vertexShader)
  gl.attachShader(program, fragmentShader)
  gl.linkProgram(program)

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    gl.deleteShader(vertexShader)
    gl.deleteShader(fragmentShader)
    return null
  }

  const vertices = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1])
  const vertexBuffer = gl.createBuffer()
  const gradientTexture = gl.createTexture()
  if (!vertexBuffer || !gradientTexture) {
    gl.deleteBuffer(vertexBuffer)
    gl.deleteTexture(gradientTexture)
    gl.deleteProgram(program)
    gl.deleteShader(vertexShader)
    gl.deleteShader(fragmentShader)
    return null
  }

  const handles = {
    program,
    vertexShader,
    fragmentShader,
    vertexBuffer,
    gradientTexture,
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer)
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
  // A new buffer handle can exist without storage. Verify it before any
  // renderer, including an authored context recovery, reports readiness.
  if (gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE) !== vertices.byteLength) {
    disposePrismaticBurstResources(gl, handles)
    return null
  }
  try {
    updateGradientTexture(gl, gradientTexture, colors)
    // A restored texture handle does not guarantee its image storage exists.
    if ((installed || verifyGradientUpload) && gl.getError() !== gl.NO_ERROR) {
      disposePrismaticBurstResources(gl, handles)
      return null
    }
    const attributePosition = gl.getAttribLocation(program, "position")
    if (specialized && attributePosition < 0) {
      disposePrismaticBurstResources(gl, handles)
      return null
    }
    return {
      ...handles,
      attributePosition,
      uniforms: {
        renderToFull: shader === "note8Screen" ? getUniformLocation(gl, program, "uRenderToFull") : null,
        resolution: getUniformLocation(gl, program, "uResolution"),
        time: getUniformLocation(gl, program, "uTime"),
        intensity: demanding ? null : getUniformLocation(gl, program, "uIntensity"),
        speed: demanding ? null : getUniformLocation(gl, program, "uSpeed"),
        animationType: demanding ? null : getUniformLocation(gl, program, "uAnimType"),
        mouse: demanding ? null : getUniformLocation(gl, program, "uMouse"),
        colorCount: stock || demanding ? null : getUniformLocation(gl, program, "uColorCount"),
        distort: stock || demanding ? null : getUniformLocation(gl, program, "uDistort"),
        offset: getUniformLocation(gl, program, "uOffset"),
        gradient: stock ? null : getUniformLocation(gl, program, "uGradient"),
        noiseAmount: demanding ? null : getUniformLocation(gl, program, "uNoiseAmount"),
        rayCount: stock || demanding ? null : getUniformLocation(gl, program, "uRayCount"),
      },
    }
  } catch (error) {
    disposePrismaticBurstResources(gl, handles)
    if (specialized) return null
    throw error
  }
}

function renderPrismaticBurst(
  gl: WebGL2RenderingContext,
  resources: PrismaticBurstResources,
  width: number,
  height: number,
  time: number,
  mouse: [number, number],
  options: ResolvedPrismaticBurstOptions,
) {
  gl.disable(gl.DEPTH_TEST)
  gl.disable(gl.CULL_FACE)
  gl.useProgram(resources.program)
  gl.bindBuffer(gl.ARRAY_BUFFER, resources.vertexBuffer)
  gl.enableVertexAttribArray(resources.attributePosition)
  gl.vertexAttribPointer(resources.attributePosition, 2, gl.FLOAT, false, 0, 0)
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, resources.gradientTexture)
  gl.uniform2f(resources.uniforms.resolution, width, height)
  if (resources.uniforms.renderToFull !== null) {
    gl.uniform2f(resources.uniforms.renderToFull, width / note8ScreenWidth, height / note8ScreenHeight)
  }
  gl.uniform1f(resources.uniforms.time, time)
  gl.uniform1f(resources.uniforms.intensity, options.intensity)
  gl.uniform1f(resources.uniforms.speed, options.speed)
  gl.uniform1i(resources.uniforms.animationType, getAnimationTypeIndex(options.animationType))
  gl.uniform2f(resources.uniforms.mouse, mouse[0], mouse[1])
  gl.uniform1i(resources.uniforms.colorCount, options.colors.length)
  gl.uniform1f(resources.uniforms.distort, options.distort)
  gl.uniform2f(resources.uniforms.offset, options.offsetX, options.offsetY)
  gl.uniform1i(resources.uniforms.gradient, 0)
  gl.uniform1f(resources.uniforms.noiseAmount, 0.8)
  gl.uniform1i(resources.uniforms.rayCount, options.rayCount)
  gl.drawArrays(gl.TRIANGLES, 0, 6)
}

function updateGradientTexture(
  gl: WebGL2RenderingContext,
  texture: WebGLTexture,
  colors: string[],
) {
  const palette = colors.length > 0 ? colors.slice(0, 64) : ["#FFFFFF"]
  const data = new Uint8Array(palette.length * 4)

  palette.forEach((color, index) => {
    const [red, green, blue] = hexToRgb255(color)
    const offset = index * 4
    data[offset] = red
    data[offset + 1] = green
    data[offset + 2] = blue
    data[offset + 3] = 255
  })

  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    palette.length,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    data,
  )
}

function disposePrismaticBurstResources(
  gl: WebGL2RenderingContext,
  resources: Omit<PrismaticBurstResources, "attributePosition" | "uniforms">,
) {
  gl.deleteTexture(resources.gradientTexture)
  gl.deleteBuffer(resources.vertexBuffer)
  gl.detachShader(resources.program, resources.vertexShader)
  gl.detachShader(resources.program, resources.fragmentShader)
  gl.deleteShader(resources.vertexShader)
  gl.deleteShader(resources.fragmentShader)
  gl.deleteProgram(resources.program)
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) {
    return null
  }

  gl.shaderSource(shader, source)
  gl.compileShader(shader)

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }

  return shader
}

function getUniformLocation(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  name: string,
): WebGLUniformLocation {
  const location = gl.getUniformLocation(program, name)

  if (!location) {
    throw new Error(`Missing ${PUBLIC_PRODUCT_IDENTITY.name} Prismatic Burst shader uniform: ${name}`)
  }

  return location
}

function resolvePrismaticBurstOptions(
  options: MassageLabPrismaticBurstOptions | undefined,
): ResolvedPrismaticBurstOptions {
  const colors = Array.isArray(options?.colors)
    ? options.colors.filter((color): color is string => isHexColor(color)).slice(0, 64)
    : DEFAULT_MASSAGELAB_PRISMATIC_BURST.colors

  return {
    intensity: resolveNumber(options?.intensity, DEFAULT_MASSAGELAB_PRISMATIC_BURST.intensity, 0, 5),
    speed: resolveNumber(options?.speed, DEFAULT_MASSAGELAB_PRISMATIC_BURST.speed, 0, 3),
    animationType: resolveChoice(
      options?.animationType,
      DEFAULT_MASSAGELAB_PRISMATIC_BURST.animationType,
      ["rotate", "rotate3d", "hover"],
    ),
    colors,
    distort: resolveNumber(options?.distort, DEFAULT_MASSAGELAB_PRISMATIC_BURST.distort, 0, 50),
    offsetX: resolveNumber(options?.offsetX, DEFAULT_MASSAGELAB_PRISMATIC_BURST.offsetX, -1000, 1000),
    offsetY: resolveNumber(options?.offsetY, DEFAULT_MASSAGELAB_PRISMATIC_BURST.offsetY, -1000, 1000),
    hoverDampness: resolveNumber(
      options?.hoverDampness,
      DEFAULT_MASSAGELAB_PRISMATIC_BURST.hoverDampness,
      0,
      1,
    ),
    rayCount: Math.trunc(resolveNumber(options?.rayCount, DEFAULT_MASSAGELAB_PRISMATIC_BURST.rayCount, 0, 64)),
    mixBlendMode: resolveChoice(
      options?.mixBlendMode,
      DEFAULT_MASSAGELAB_PRISMATIC_BURST.mixBlendMode,
      ["lighten", "screen", "none"],
    ),
  }
}

function getAnimationTypeIndex(animationType: ResolvedPrismaticBurstOptions["animationType"]) {
  if (animationType === "rotate") {
    return 0
  }
  if (animationType === "hover") {
    return 2
  }
  return 1
}

function resolveNumber(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback
  }

  return Math.min(max, Math.max(min, value))
}

function resolveChoice<T extends string>(
  value: T | undefined,
  fallback: T,
  options: readonly T[],
) {
  return typeof value === "string" && options.includes(value) ? value : fallback
}

function isHexColor(color: string) {
  return /^#[0-9a-f]{6}$/i.test(color)
}

function hexToRgb255(color: string): [number, number, number] {
  const normalized = isHexColor(color) ? color.slice(1) : "FFFFFF"
  const value = Number.parseInt(normalized, 16)
  return [
    (value >> 16) & 255,
    (value >> 8) & 255,
    value & 255,
  ]
}
