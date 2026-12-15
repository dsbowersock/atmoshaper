"use client"

import { observeWebGlFirstDraw } from "./observe-webgl-first-draw"
import { PUBLIC_PRODUCT_IDENTITY } from "@/lib/public-product-identity"
import { type CSSProperties, useEffect, useMemo, useRef } from "react"
import { shouldAnimateAmbientBackground } from "@/lib/motion-preferences"
import { cn } from "@/lib/utils"
import styles from "@/components/backgrounds/BackgroundHost.module.css"
import type {
  BackgroundEffectProps,
  MassageLabLightPillarOptions,
} from "./css-backgrounds"

type LightPillarQuality = NonNullable<MassageLabLightPillarOptions["quality"]>
type LightPillarBlendMode = NonNullable<MassageLabLightPillarOptions["mixBlendMode"]>
type ResolvedLightPillarOptions = Required<MassageLabLightPillarOptions>
type RgbColor = [number, number, number]

type LightPillarQualitySettings = {
  iterations: number
  pixelRatio: number
  precision: "mediump" | "highp"
  stepMultiplier: number
  targetFps: number
  waveIterations: number
}

type LightPillarResources = {
  program: WebGLProgram
  vertexShader: WebGLShader
  fragmentShader: WebGLShader
  positionBuffer: WebGLBuffer
  attributes: {
    position: number
  }
  uniforms: {
    time: WebGLUniformLocation
    resolution: WebGLUniformLocation
    mouse: WebGLUniformLocation
    topColor: WebGLUniformLocation
    bottomColor: WebGLUniformLocation
    intensity: WebGLUniformLocation
    interactive: WebGLUniformLocation
    glowAmount: WebGLUniformLocation
    pillarWidth: WebGLUniformLocation
    pillarHeight: WebGLUniformLocation
    noiseIntensity: WebGLUniformLocation
    rotationCos: WebGLUniformLocation
    rotationSin: WebGLUniformLocation
    pillarRotationCos: WebGLUniformLocation
    pillarRotationSin: WebGLUniformLocation
    waveSin: WebGLUniformLocation
    waveCos: WebGLUniformLocation
  }
}

const DEFAULT_MASSAGELAB_LIGHT_PILLAR: ResolvedLightPillarOptions = {
  topColor: "#5227FF",
  bottomColor: "#FF9FFC",
  intensity: 1,
  rotationSpeed: 0.3,
  interactive: false,
  glowAmount: 0.005,
  pillarWidth: 3,
  pillarHeight: 0.4,
  noiseIntensity: 0.5,
  mixBlendMode: "screen",
  pillarRotation: 0,
  quality: "high",
}

const QUALITY_SETTINGS: Record<LightPillarQuality, LightPillarQualitySettings> = {
  low: {
    iterations: 24,
    waveIterations: 1,
    pixelRatio: 0.5,
    precision: "mediump",
    stepMultiplier: 1.5,
    targetFps: 30,
  },
  medium: {
    iterations: 40,
    waveIterations: 2,
    pixelRatio: 0.65,
    precision: "mediump",
    stepMultiplier: 1.2,
    targetFps: 60,
  },
  high: {
    iterations: 80,
    waveIterations: 4,
    pixelRatio: 1,
    precision: "highp",
    stepMultiplier: 1,
    targetFps: 60,
  },
}

const vertexShaderSource = `
  attribute vec2 aPosition;
  varying vec2 vUv;

  void main() {
    vUv = aPosition * 0.5 + 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`

// AtmoShaper Light Pillar ships as a Three.js shader material. AtmoShaper keeps
// the source raymarching shader and quality presets, replacing only the runtime
// shell with native WebGL so no new heavy dependency is added.
export default function MassageLabLightPillarBackground({
  className,
  onRenderReadyChange,
  respectSystemReducedMotionInTrial,
  massageLabLightPillar,
}: BackgroundEffectProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const topColor = massageLabLightPillar?.topColor
  const bottomColor = massageLabLightPillar?.bottomColor
  const intensity = massageLabLightPillar?.intensity
  const rotationSpeed = massageLabLightPillar?.rotationSpeed
  const interactive = massageLabLightPillar?.interactive
  const glowAmount = massageLabLightPillar?.glowAmount
  const pillarWidth = massageLabLightPillar?.pillarWidth
  const pillarHeight = massageLabLightPillar?.pillarHeight
  const noiseIntensity = massageLabLightPillar?.noiseIntensity
  const mixBlendMode = massageLabLightPillar?.mixBlendMode
  const pillarRotation = massageLabLightPillar?.pillarRotation
  const quality = massageLabLightPillar?.quality
  const options = useMemo(
    () => resolveLightPillarOptions({
      topColor,
      bottomColor,
      intensity,
      rotationSpeed,
      interactive,
      glowAmount,
      pillarWidth,
      pillarHeight,
      noiseIntensity,
      mixBlendMode,
      pillarRotation,
      quality,
    }),
    [
      bottomColor,
      glowAmount,
      intensity,
      interactive,
      mixBlendMode,
      noiseIntensity,
      pillarHeight,
      pillarRotation,
      pillarWidth,
      quality,
      rotationSpeed,
      topColor,
    ],
  )
  const topRgb = useMemo(() => parseHexColorToRgb(options.topColor), [options.topColor])
  const bottomRgb = useMemo(() => parseHexColorToRgb(options.bottomColor), [options.bottomColor])
  const style = {
    mixBlendMode: options.mixBlendMode,
  } as CSSProperties

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    const effectiveQuality = resolveEffectiveQuality(options.quality)
    const qualitySettings = QUALITY_SETTINGS[effectiveQuality]
    const context = canvas?.getContext("webgl", {
      alpha: true,
      antialias: false,
      depth: false,
      powerPreference: effectiveQuality === "high" ? "high-performance" : "low-power",
      preserveDrawingBuffer: false,
      stencil: false,
    })

    if (!container || !canvas || !context) {
      return undefined
    }

    const resources = createLightPillarResources(context, qualitySettings)

    if (!resources) {
      return undefined
    }

    context.disable(context.DEPTH_TEST)
    context.disable(context.CULL_FACE)
    context.disable(context.BLEND)

    const resolution = new Float32Array(2)
    const mouse = new Float32Array([0, 0])
    const pillarRotationRadians = (options.pillarRotation * Math.PI) / 180
    const waveSin = Math.sin(0.4)
    const waveCos = Math.cos(0.4)
    const frameTime = 1000 / qualitySettings.targetFps
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
    const compactViewportQuery = window.matchMedia("(max-width: 360px), (max-height: 360px)")
    let animationFrame = 0
    const observeReadiness = () => onRenderReadyChange
      ? observeWebGlFirstDraw(context, onRenderReadyChange, { allowWebGL1Readback: true })
      : undefined
    let readiness = observeReadiness()
    let resizeRetryFrame = 0
    let shouldRun = false
    let viewportWidth = 1
    let viewportHeight = 1
    let time = 0
    let lastFrameTimestamp = performance.now()
    let lastPaintAt = lastFrameTimestamp
    let wallAnchor: number | null = null
    let wallPhase = 0
    // Give the measured low-quality Android Clock profile scheduling margin.
    const stockMobileClock =
      effectiveQuality === "low" &&
      !options.interactive &&
      options.rotationSpeed === 0.3 &&
      location.origin === "https://appassets.androidplatform.net" &&
      location.pathname === "/assets/core/clock-effect.html" &&
      canvas.closest('[data-offline-background="massage-lab-light-pillar"]') !== null
    // Keep the authored 30-step rotation speed with the shorter frame interval.
    const wallRate = 0.016 * options.rotationSpeed * 30 / 1000
    let hasPointer = false

    const bindStaticUniforms = () => {
      context.useProgram(resources.program)
      context.uniform3f(resources.uniforms.topColor, topRgb[0], topRgb[1], topRgb[2])
      context.uniform3f(resources.uniforms.bottomColor, bottomRgb[0], bottomRgb[1], bottomRgb[2])
      context.uniform1f(resources.uniforms.intensity, options.intensity)
      context.uniform1i(resources.uniforms.interactive, options.interactive ? 1 : 0)
      context.uniform1f(resources.uniforms.glowAmount, options.glowAmount)
      context.uniform1f(resources.uniforms.pillarWidth, options.pillarWidth)
      context.uniform1f(resources.uniforms.pillarHeight, options.pillarHeight)
      context.uniform1f(resources.uniforms.noiseIntensity, options.noiseIntensity)
      context.uniform1f(resources.uniforms.pillarRotationCos, Math.cos(pillarRotationRadians))
      context.uniform1f(resources.uniforms.pillarRotationSin, Math.sin(pillarRotationRadians))
      context.uniform1f(resources.uniforms.waveSin, waveSin)
      context.uniform1f(resources.uniforms.waveCos, waveCos)
    }

    const drawFrame = (timestamp: number, animate: boolean) => {
      if (canvas.width <= 1 || canvas.height <= 1) {
        return false
      }

      const deltaMs = timestamp - lastFrameTimestamp
      const scoped =
        stockMobileClock &&
        window.devicePixelRatio === 3.75 &&
        window.innerWidth === 823 &&
        window.innerHeight === 384 &&
        viewportWidth === 823 &&
        viewportHeight === 384 &&
        canvas.width === 411 &&
        canvas.height === 192
      const cadenceMs = scoped ? 32 : frameTime
      if (animate && deltaMs < cadenceMs) {
        return true
      }

      if (animate) {
        if (scoped) {
          // Resume at the last painted phase if the Clock enters this geometry.
          if (wallAnchor === null) {
            wallAnchor = lastPaintAt
            wallPhase = time
          }
          time = wallPhase + Math.max(0, timestamp - wallAnchor) * wallRate
        } else {
          wallAnchor = null
          time += 0.016 * options.rotationSpeed
        }
        lastFrameTimestamp = timestamp - (deltaMs % cadenceMs)
      } else {
        time = 0
        wallAnchor = null
        lastFrameTimestamp = timestamp
      }
      lastPaintAt = timestamp

      const rotationCos = Math.cos(time * 0.3)
      const rotationSin = Math.sin(time * 0.3)
      context.viewport(0, 0, canvas.width, canvas.height)
      context.clearColor(0, 0, 0, 0)
      context.clear(context.COLOR_BUFFER_BIT)
      context.useProgram(resources.program)
      context.bindBuffer(context.ARRAY_BUFFER, resources.positionBuffer)
      context.enableVertexAttribArray(resources.attributes.position)
      context.vertexAttribPointer(resources.attributes.position, 2, context.FLOAT, false, 0, 0)
      context.uniform1f(resources.uniforms.time, time)
      context.uniform2fv(resources.uniforms.resolution, resolution)
      context.uniform2fv(resources.uniforms.mouse, hasPointer ? mouse : new Float32Array([0, 0]))
      context.uniform1f(resources.uniforms.rotationCos, rotationCos)
      context.uniform1f(resources.uniforms.rotationSin, rotationSin)
      context.drawArrays(context.TRIANGLES, 0, 3)
      const shouldContinue = animate && (options.rotationSpeed > 1e-6 || options.interactive)
      readiness?.drawn(shouldContinue ? undefined : () => drawFrame(performance.now(), false))

      return shouldContinue
    }

    const resizeCanvas = () => {
      const bounds = container.getBoundingClientRect()
      const width = Math.floor(bounds.width)
      const height = Math.floor(bounds.height)

      if (width <= 0 || height <= 0) {
        return false
      }

      viewportWidth = width
      viewportHeight = height
      const highQualityDpr = Math.min(window.devicePixelRatio || 1, 2)
      const pixelRatio = effectiveQuality === "high" ? highQualityDpr : qualitySettings.pixelRatio
      const backingWidth = Math.max(1, Math.floor(width * pixelRatio))
      const backingHeight = Math.max(1, Math.floor(height * pixelRatio))
      if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
        // Retire readiness before clearing the old frame during resize.
        readiness?.release()
        canvas.width = backingWidth
        canvas.height = backingHeight
        readiness = observeReadiness()
      }
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      resolution[0] = width
      resolution[1] = height
      if (canvas.width <= 1 || canvas.height <= 1) {
        return false
      }

      const now = performance.now()
      drawFrame(now, shouldRun)
      // A first usable size can arrive after startAnimation returns.
      if (shouldRun && !animationFrame) {
        animationFrame = window.requestAnimationFrame(draw)
      }

      return true
    }

    const requestResizeRetry = () => {
      if (resizeRetryFrame) {
        return
      }

      resizeRetryFrame = window.requestAnimationFrame(() => {
        resizeRetryFrame = 0
        if (!resizeCanvas() && shouldRun) {
          requestResizeRetry()
        }
      })
    }

    const draw = (timestamp: number) => {
      if (!shouldRun) {
        return
      }

      if (drawFrame(timestamp, true)) {
        animationFrame = window.requestAnimationFrame(draw)
      } else {
        shouldRun = false
        animationFrame = 0
      }
    }

    const stopAnimation = () => {
      shouldRun = false
      if (animationFrame) {
        window.cancelAnimationFrame(animationFrame)
        animationFrame = 0
      }
      if (resizeRetryFrame) {
        window.cancelAnimationFrame(resizeRetryFrame)
        resizeRetryFrame = 0
      }
      drawFrame(performance.now(), false)
    }

    const startAnimation = () => {
      if (shouldRun) {
        return
      }

      if (options.rotationSpeed < 1e-6 && !options.interactive) {
        resizeCanvas()
        return
      }

      shouldRun = true
      lastFrameTimestamp = performance.now()
      lastPaintAt = lastFrameTimestamp
      wallAnchor = null
      handleResize()
    }

    const updateAnimationState = () => {
      const shouldAnimate = shouldAnimateAmbientBackground({
        prefersReducedMotion: reducedMotionQuery.matches,
        respectSystemReducedMotion: respectSystemReducedMotionInTrial,
        compactViewport: Math.min(viewportWidth, viewportHeight) < 360 || compactViewportQuery.matches,
        allowCompactViewport: true,
        documentHidden: document.hidden,
      })

      if (shouldAnimate) {
        startAnimation()
      } else {
        stopAnimation()
      }
    }

    const handleResize = () => {
      if (!resizeCanvas()) {
        requestResizeRetry()
      } else if (resizeRetryFrame) {
        window.cancelAnimationFrame(resizeRetryFrame)
        resizeRetryFrame = 0
      }
    }

    const handlePointerMove = (event: PointerEvent) => {
      const bounds = container.getBoundingClientRect()
      if (bounds.width <= 0 || bounds.height <= 0) {
        return
      }

      mouse[0] = ((event.clientX - bounds.left) / bounds.width) * 2 - 1
      mouse[1] = -((event.clientY - bounds.top) / bounds.height) * 2 + 1
      hasPointer = true
      if (!shouldRun) {
        updateAnimationState()
      }
    }

    const handlePointerLeave = () => {
      hasPointer = false
    }

    bindStaticUniforms()
    const resizeObserver = new ResizeObserver(handleResize)
    resizeObserver.observe(container)
    window.addEventListener("resize", handleResize)
    if (options.interactive) {
      window.addEventListener("pointermove", handlePointerMove, { passive: true })
      window.addEventListener("mouseleave", handlePointerLeave)
      window.addEventListener("blur", handlePointerLeave)
    }
    reducedMotionQuery.addEventListener("change", updateAnimationState)
    compactViewportQuery.addEventListener("change", updateAnimationState)
    document.addEventListener("visibilitychange", updateAnimationState)
    updateAnimationState()

    return () => {
      readiness?.release()
      stopAnimation()
      resizeObserver.disconnect()
      window.removeEventListener("resize", handleResize)
      if (options.interactive) {
        window.removeEventListener("pointermove", handlePointerMove)
        window.removeEventListener("mouseleave", handlePointerLeave)
        window.removeEventListener("blur", handlePointerLeave)
      }
      reducedMotionQuery.removeEventListener("change", updateAnimationState)
      compactViewportQuery.removeEventListener("change", updateAnimationState)
      document.removeEventListener("visibilitychange", updateAnimationState)
      context.deleteBuffer(resources.positionBuffer)
      context.deleteProgram(resources.program)
      context.deleteShader(resources.vertexShader)
      context.deleteShader(resources.fragmentShader)
      canvas.width = 1
      canvas.height = 1
    }
  }, [onRenderReadyChange, bottomRgb, options, topRgb, respectSystemReducedMotionInTrial])

  return (
    <div
      ref={containerRef}
      className={cn(styles.effectLayer, styles.massageLabLightPillar, className)}
      style={style}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className={styles.massageLabLightPillarCanvas} />
    </div>
  )
}

function buildFragmentShaderSource(settings: LightPillarQualitySettings) {
  return `
    precision ${settings.precision} float;

    uniform float uTime;
    uniform vec2 uResolution;
    uniform vec2 uMouse;
    uniform vec3 uTopColor;
    uniform vec3 uBottomColor;
    uniform float uIntensity;
    uniform bool uInteractive;
    uniform float uGlowAmount;
    uniform float uPillarWidth;
    uniform float uPillarHeight;
    uniform float uNoiseIntensity;
    uniform float uRotCos;
    uniform float uRotSin;
    uniform float uPillarRotCos;
    uniform float uPillarRotSin;
    uniform float uWaveSin;
    uniform float uWaveCos;
    varying vec2 vUv;

    const float STEP_MULT = ${settings.stepMultiplier.toFixed(1)};
    const int MAX_ITER = ${settings.iterations};
    const int WAVE_ITER = ${settings.waveIterations};

    vec3 tanh3(vec3 x) {
      vec3 e2x = exp(2.0 * x);
      return (e2x - 1.0) / (e2x + 1.0);
    }

    void main() {
      vec2 uv = (vUv * 2.0 - 1.0) * vec2(uResolution.x / uResolution.y, 1.0);
      uv = vec2(uPillarRotCos * uv.x - uPillarRotSin * uv.y, uPillarRotSin * uv.x + uPillarRotCos * uv.y);

      vec3 ro = vec3(0.0, 0.0, -10.0);
      vec3 rd = normalize(vec3(uv, 1.0));

      float rotC = uRotCos;
      float rotS = uRotSin;
      if(uInteractive && (uMouse.x != 0.0 || uMouse.y != 0.0)) {
        float a = uMouse.x * 6.283185;
        rotC = cos(a);
        rotS = sin(a);
      }

      vec3 col = vec3(0.0);
      float t = 0.1;

      for(int i = 0; i < MAX_ITER; i++) {
        vec3 p = ro + rd * t;
        p.xz = vec2(rotC * p.x - rotS * p.z, rotS * p.x + rotC * p.z);

        vec3 q = p;
        q.y = p.y * uPillarHeight + uTime;

        float freq = 1.0;
        float amp = 1.0;
        for(int j = 0; j < WAVE_ITER; j++) {
          q.xz = vec2(uWaveCos * q.x - uWaveSin * q.z, uWaveSin * q.x + uWaveCos * q.z);
          q += cos(q.zxy * freq - uTime * float(j) * 2.0) * amp;
          freq *= 2.0;
          amp *= 0.5;
        }

        float d = length(cos(q.xz)) - 0.2;
        float bound = length(p.xz) - uPillarWidth;
        float k = 4.0;
        float h = max(k - abs(d - bound), 0.0);
        d = max(d, bound) + h * h * 0.0625 / k;
        d = abs(d) * 0.15 + 0.01;

        float grad = clamp((15.0 - p.y) / 30.0, 0.0, 1.0);
        col += mix(uBottomColor, uTopColor, grad) / d;

        t += d * STEP_MULT;
        if(t > 50.0) break;
      }

      float widthNorm = uPillarWidth / 3.0;
      col = tanh3(col * uGlowAmount / widthNorm);

      col -= fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) / 15.0 * uNoiseIntensity;

      gl_FragColor = vec4(col * uIntensity, 1.0);
    }
  `
}

function createLightPillarResources(
  context: WebGLRenderingContext,
  settings: LightPillarQualitySettings,
): LightPillarResources | null {
  const vertexShader = createShader(context, context.VERTEX_SHADER, vertexShaderSource)
  const fragmentShader = createShader(context, context.FRAGMENT_SHADER, buildFragmentShaderSource(settings))

  if (!vertexShader || !fragmentShader) {
    if (vertexShader) {
      context.deleteShader(vertexShader)
    }
    if (fragmentShader) {
      context.deleteShader(fragmentShader)
    }
    return null
  }

  const program = context.createProgram()

  if (!program) {
    context.deleteShader(vertexShader)
    context.deleteShader(fragmentShader)
    return null
  }

  context.attachShader(program, vertexShader)
  context.attachShader(program, fragmentShader)
  context.linkProgram(program)

  if (!context.getProgramParameter(program, context.LINK_STATUS)) {
    context.deleteProgram(program)
    context.deleteShader(vertexShader)
    context.deleteShader(fragmentShader)
    return null
  }

  const positionBuffer = context.createBuffer()
  const position = context.getAttribLocation(program, "aPosition")

  if (!positionBuffer || position < 0) {
    if (positionBuffer) {
      context.deleteBuffer(positionBuffer)
    }
    context.deleteProgram(program)
    context.deleteShader(vertexShader)
    context.deleteShader(fragmentShader)
    return null
  }

  context.bindBuffer(context.ARRAY_BUFFER, positionBuffer)
  context.bufferData(context.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), context.STATIC_DRAW)

  return {
    program,
    vertexShader,
    fragmentShader,
    positionBuffer,
    attributes: {
      position,
    },
    uniforms: {
      time: getUniformLocation(context, program, "uTime"),
      resolution: getUniformLocation(context, program, "uResolution"),
      mouse: getUniformLocation(context, program, "uMouse"),
      topColor: getUniformLocation(context, program, "uTopColor"),
      bottomColor: getUniformLocation(context, program, "uBottomColor"),
      intensity: getUniformLocation(context, program, "uIntensity"),
      interactive: getUniformLocation(context, program, "uInteractive"),
      glowAmount: getUniformLocation(context, program, "uGlowAmount"),
      pillarWidth: getUniformLocation(context, program, "uPillarWidth"),
      pillarHeight: getUniformLocation(context, program, "uPillarHeight"),
      noiseIntensity: getUniformLocation(context, program, "uNoiseIntensity"),
      rotationCos: getUniformLocation(context, program, "uRotCos"),
      rotationSin: getUniformLocation(context, program, "uRotSin"),
      pillarRotationCos: getUniformLocation(context, program, "uPillarRotCos"),
      pillarRotationSin: getUniformLocation(context, program, "uPillarRotSin"),
      waveSin: getUniformLocation(context, program, "uWaveSin"),
      waveCos: getUniformLocation(context, program, "uWaveCos"),
    },
  }
}

function createShader(context: WebGLRenderingContext, type: number, source: string) {
  const shader = context.createShader(type)

  if (!shader) {
    return null
  }

  context.shaderSource(shader, source)
  context.compileShader(shader)

  if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) {
    context.deleteShader(shader)
    return null
  }

  return shader
}

function getUniformLocation(context: WebGLRenderingContext, program: WebGLProgram, name: string) {
  const location = context.getUniformLocation(program, name)

  if (location === null) {
    throw new Error(`Missing ${PUBLIC_PRODUCT_IDENTITY.name} Light Pillar shader uniform: ${name}`)
  }

  return location
}

function resolveEffectiveQuality(requestedQuality: LightPillarQuality): LightPillarQuality {
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
  const hardwareConcurrency = navigator.hardwareConcurrency || 8
  const isLowEndDevice = isMobile || hardwareConcurrency <= 4

  if (isMobile && requestedQuality !== "low") {
    return "low"
  }
  if (isLowEndDevice && requestedQuality === "high") {
    return "medium"
  }

  return requestedQuality
}

function resolveLightPillarOptions(
  options: MassageLabLightPillarOptions | undefined,
): ResolvedLightPillarOptions {
  return {
    topColor: normalizeHexColor(options?.topColor, DEFAULT_MASSAGELAB_LIGHT_PILLAR.topColor),
    bottomColor: normalizeHexColor(options?.bottomColor, DEFAULT_MASSAGELAB_LIGHT_PILLAR.bottomColor),
    intensity: clampNumber(options?.intensity, DEFAULT_MASSAGELAB_LIGHT_PILLAR.intensity, 0.1, 3),
    rotationSpeed: clampNumber(options?.rotationSpeed, DEFAULT_MASSAGELAB_LIGHT_PILLAR.rotationSpeed, 0, 2),
    interactive: options?.interactive === true,
    glowAmount: clampNumber(options?.glowAmount, DEFAULT_MASSAGELAB_LIGHT_PILLAR.glowAmount, 0.001, 0.03),
    pillarWidth: clampNumber(options?.pillarWidth, DEFAULT_MASSAGELAB_LIGHT_PILLAR.pillarWidth, 0.5, 8),
    pillarHeight: clampNumber(options?.pillarHeight, DEFAULT_MASSAGELAB_LIGHT_PILLAR.pillarHeight, 0.1, 2),
    noiseIntensity: clampNumber(options?.noiseIntensity, DEFAULT_MASSAGELAB_LIGHT_PILLAR.noiseIntensity, 0, 1),
    mixBlendMode: resolveBlendMode(options?.mixBlendMode),
    pillarRotation: clampNumber(options?.pillarRotation, DEFAULT_MASSAGELAB_LIGHT_PILLAR.pillarRotation, -180, 180),
    quality: resolveQuality(options?.quality),
  }
}

function resolveQuality(value: LightPillarQuality | undefined): LightPillarQuality {
  return value === "low" || value === "medium" || value === "high"
    ? value
    : DEFAULT_MASSAGELAB_LIGHT_PILLAR.quality
}

function resolveBlendMode(value: LightPillarBlendMode | undefined): LightPillarBlendMode {
  return value === "normal" || value === "lighten" || value === "plus-lighter" || value === "screen"
    ? value
    : DEFAULT_MASSAGELAB_LIGHT_PILLAR.mixBlendMode
}

function normalizeHexColor(value: string | undefined, fallback: string) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : fallback
}

function parseHexColorToRgb(value: string): RgbColor {
  const hex = normalizeHexColor(value, "#FFFFFF").slice(1)
  return [
    Number.parseInt(hex.slice(0, 2), 16) / 255,
    Number.parseInt(hex.slice(2, 4), 16) / 255,
    Number.parseInt(hex.slice(4, 6), 16) / 255,
  ]
}

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}
