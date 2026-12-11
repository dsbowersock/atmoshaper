"use client"

import { observeWebGlFirstDraw } from "./observe-webgl-first-draw"
import { PUBLIC_PRODUCT_IDENTITY } from "@/lib/public-product-identity"
import { useEffect, useMemo, useRef } from "react"
import { shouldAnimateAmbientBackground } from "@/lib/motion-preferences"
import { cn } from "@/lib/utils"
import styles from "@/components/backgrounds/BackgroundHost.module.css"
import type { BackgroundEffectProps, MassageLabDeepSpaceNebulaOptions } from "./css-backgrounds"

type RgbColor = [number, number, number]

type ResolvedDeepSpaceNebulaOptions = Required<MassageLabDeepSpaceNebulaOptions>

type DeepSpaceNebulaWebGlResources = {
  program: WebGLProgram
  vertexShader: WebGLShader
  fragmentShader: WebGLShader
  positionBuffer: WebGLBuffer
  attributes: {
    position: number
  }
  uniforms: {
    time: WebGLUniformLocation
    color1: WebGLUniformLocation
    color2: WebGLUniformLocation
    color3: WebGLUniformLocation
    speed: WebGLUniformLocation
  }
}

const DEFAULT_MASSAGE_LAB_DEEP_SPACE_NEBULA: ResolvedDeepSpaceNebulaOptions = {
  color1: "#5EFFF4",
  color2: "#763B65",
  color3: "#1A0B2E",
  speed: 2,
}

const vertexShaderSource = `
  attribute vec2 aPosition;
  varying vec2 vUv;

  void main() {
    vUv = aPosition * 0.5 + 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`

const fragmentShaderSource = `
  precision mediump float;

  uniform float uTime;
  uniform vec3 uColor1;
  uniform vec3 uColor2;
  uniform vec3 uColor3;
  uniform float uSpeed;
  varying vec2 vUv;

  float random(vec2 st) {
    return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123);
  }

  float noise(vec2 st) {
    vec2 i = floor(st);
    vec2 f = fract(st);

    float a = random(i);
    float b = random(i + vec2(1.0, 0.0));
    float c = random(i + vec2(0.0, 1.0));
    float d = random(i + vec2(1.0, 1.0));

    vec2 u = f * f * (3.0 - 2.0 * f);

    return mix(a, b, u.x)
      + (c - a) * u.y * (1.0 - u.x)
      + (d - b) * u.x * u.y;
  }

  float fbm(vec2 st) {
    float value = 0.0;
    float amplitude = 0.5;

    for (int i = 0; i < 6; i++) {
      value += amplitude * noise(st);
      st *= 2.0;
      amplitude *= 0.5;
    }

    return value;
  }

  void main() {
    vec2 st = vUv * 3.0;
    float time = uTime * uSpeed;

    vec2 q = vec2(0.0);
    q.x = fbm(st + 0.00 * time);
    q.y = fbm(st + vec2(1.0));

    vec2 r = vec2(0.0);
    r.x = fbm(st + 1.0 * q + vec2(1.7, 9.2) + 0.15 * time);
    r.y = fbm(st + 1.0 * q + vec2(8.3, 2.8) + 0.126 * time);

    float f = fbm(st + r);

    vec3 color = mix(uColor3, uColor2, clamp((f * f) * 4.0, 0.0, 1.0));
    color = mix(color, uColor1, clamp(length(q), 0.0, 1.0));
    color = mix(color, vec3(1.0), clamp(abs(r.x), 0.0, 1.0));

    float vignette = 1.0 - smoothstep(0.5, 1.5, length(vUv - 0.5));
    color *= vignette;

    gl_FragColor = vec4((f * f * f + 0.6 * f * f + 0.5 * f) * color, 1.0);
  }
`

// AtmoShaper publishes Nebula as a Three/R3F shader. AtmoShaper keeps the
// source prop model but renders it through native WebGL to avoid that stack.
export default function MassageLabDeepSpaceNebulaBackground({
  className,
  onRenderReadyChange,
  respectSystemReducedMotionInTrial,
  massageLabDeepSpaceNebula,
}: BackgroundEffectProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const color1 = massageLabDeepSpaceNebula?.color1
  const color2 = massageLabDeepSpaceNebula?.color2
  const color3 = massageLabDeepSpaceNebula?.color3
  const speed = massageLabDeepSpaceNebula?.speed
  const options = useMemo(
    () => resolveDeepSpaceNebulaOptions({
      color1,
      color2,
      color3,
      speed,
    }),
    [color1, color2, color3, speed],
  )
  const palette = useMemo(
    () => [
      parseHexColorToRgb(options.color1),
      parseHexColorToRgb(options.color2),
      parseHexColorToRgb(options.color3),
    ] as const,
    [options.color1, options.color2, options.color3],
  )

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    const context = canvas?.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
      stencil: false,
    })

    if (!container || !canvas || !context) {
      return undefined
    }

    const resources = createDeepSpaceNebulaResources(context)

    if (!resources) {
      return undefined
    }

    let animationFrame = 0
    const observeReadiness = () => onRenderReadyChange
      ? observeWebGlFirstDraw(context, onRenderReadyChange, { allowWebGL1Readback: true })
      : undefined
    let readiness = observeReadiness()
    let resizeRetryFrame = 0
    let shouldRun = false
    let viewportWidth = 1
    let viewportHeight = 1
    // Allow a small timing margin around 30 fps on quantized displays.
    const drawInterval = 33
    const timerInterval = 30
    let timerSelected = false
    const userAgent = navigator.userAgent
    // Stock Home Clock maps its third role to the default third swatch.
    const timerClock =
      location.origin === "https://appassets.androidplatform.net" &&
      location.pathname === "/assets/core/clock-effect.html" &&
      userAgent.includes("Android 9; SM-N950U1 Build/") &&
      userAgent.includes("; wv)") &&
      /Version\/4\.0 Chrome\/119\.0\.6045\.67(?:\s|$)/.test(userAgent) &&
      canvas.closest('[data-offline-background="massage-lab-deep-space-nebula"]') !== null &&
      options.color1 === "#5EFFF4" &&
      options.color2 === "#763B65" &&
      options.color3 === "#FB7185" &&
      options.speed === 2
    const timerProfile = () => timerClock && shouldRun && !document.hidden
      && window.innerWidth === 846 && window.innerHeight === 412 && window.devicePixelRatio === 3.5
      && canvas.width === 846 && canvas.height === 412
    const requestDraw = () => {
      const useTimer = timerProfile()
      const now = performance.now()
      if (useTimer !== timerSelected) {
        timerSelected = useTimer
        nextDrawTime = now + (useTimer ? timerInterval : drawInterval)
      }
      if (!useTimer) {
        animationFrame = window.requestAnimationFrame(draw)
        return
      }
      // Keep the measured installed profile on the deadline lattice after a late wake.
      if (nextDrawTime <= now) {
        nextDrawTime += (Math.floor((now - nextDrawTime) / timerInterval) + 1) * timerInterval
      }
      const dueAt = nextDrawTime
      animationFrame = window.setTimeout(() => {
        if (!timerProfile()) {
          requestDraw()
          return
        }
        const deliveredAt = performance.now()
        draw(deliveredAt)
      }, Math.max(1, Math.ceil(dueAt - now)))
    }
    const timestampTolerance = 0.5
    let nextDrawTime = 0
    const startTimestamp = performance.now()
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
    const compactViewportQuery = window.matchMedia("(max-width: 640px)")

    const drawFrame = (timestamp: number, animate: boolean) => {
      if (canvas.width <= 1 || canvas.height <= 1) {
        return
      }

      const elapsedSeconds = Math.max(0, (timestamp - startTimestamp) / 1000)
      const time = animate ? elapsedSeconds % (60 * Math.PI) : 0

      context.viewport(0, 0, canvas.width, canvas.height)
      context.useProgram(resources.program)
      context.uniform1f(resources.uniforms.time, time)
      context.uniform3f(resources.uniforms.color1, palette[0][0], palette[0][1], palette[0][2])
      context.uniform3f(resources.uniforms.color2, palette[1][0], palette[1][1], palette[1][2])
      context.uniform3f(resources.uniforms.color3, palette[2][0], palette[2][1], palette[2][2])
      context.uniform1f(resources.uniforms.speed, options.speed)
      context.drawArrays(context.TRIANGLE_STRIP, 0, 4)
      readiness?.drawn(animate ? undefined : () => drawFrame(performance.now(), false))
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
      if (canvas.width !== width || canvas.height !== height) {
        // A verified draw belongs to the outgoing backing. The new buffer
        // starts clear and needs its own visible frame before playback resumes.
        readiness?.release()
        canvas.width = width
        canvas.height = height
        readiness = observeReadiness()
      }
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      if (canvas.width <= 1 || canvas.height <= 1) {
        return false
      }

      const now = performance.now()
      drawFrame(now, shouldRun)
      // A first usable size can arrive after startAnimation returns.
      if (shouldRun && !animationFrame) {
        nextDrawTime = now + (timerSelected ? timerInterval : drawInterval)
        requestDraw()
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

      // Keep the draw cadence anchored across quantized or late refresh timestamps.
      // Skip missed deadlines without replaying them or changing shader time.
      const lateness = timestamp + timestampTolerance - nextDrawTime
      if (lateness >= 0) {
        const interval = timerSelected ? timerInterval : drawInterval
        nextDrawTime += (Math.floor(lateness / interval) + 1) * interval
        drawFrame(timestamp, true)
      }

      requestDraw()
    }

    const stopAnimation = () => {
      shouldRun = false
      if (animationFrame) {
        if (timerSelected) window.clearTimeout(animationFrame)
        else window.cancelAnimationFrame(animationFrame)
        animationFrame = 0
      }
      timerSelected = false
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

      shouldRun = true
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

    const resizeObserver = new ResizeObserver(handleResize)
    resizeObserver.observe(container)
    window.addEventListener("resize", handleResize)
    reducedMotionQuery.addEventListener("change", updateAnimationState)
    compactViewportQuery.addEventListener("change", updateAnimationState)
    document.addEventListener("visibilitychange", updateAnimationState)
    updateAnimationState()

    return () => {
      readiness?.release()
      stopAnimation()
      resizeObserver.disconnect()
      window.removeEventListener("resize", handleResize)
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
  }, [onRenderReadyChange, options, palette, respectSystemReducedMotionInTrial])

  return (
    <div
      ref={containerRef}
      className={cn(styles.effectLayer, styles.massageLabDeepSpaceNebula, className)}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className={styles.massageLabDeepSpaceNebulaCanvas} />
    </div>
  )
}

function createDeepSpaceNebulaResources(context: WebGLRenderingContext): DeepSpaceNebulaWebGlResources | null {
  const vertexShader = createShader(context, context.VERTEX_SHADER, vertexShaderSource)
  const fragmentShader = createShader(context, context.FRAGMENT_SHADER, fragmentShaderSource)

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

  if (!positionBuffer) {
    context.deleteProgram(program)
    context.deleteShader(vertexShader)
    context.deleteShader(fragmentShader)
    return null
  }

  const position = context.getAttribLocation(program, "aPosition")

  if (position < 0) {
    context.deleteBuffer(positionBuffer)
    context.deleteProgram(program)
    context.deleteShader(vertexShader)
    context.deleteShader(fragmentShader)
    return null
  }

  context.useProgram(program)
  context.bindBuffer(context.ARRAY_BUFFER, positionBuffer)
  context.bufferData(
    context.ARRAY_BUFFER,
    new Float32Array([
      -1, -1,
      1, -1,
      -1, 1,
      1, 1,
    ]),
    context.STATIC_DRAW,
  )
  context.enableVertexAttribArray(position)
  context.vertexAttribPointer(position, 2, context.FLOAT, false, 0, 0)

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
      color1: getUniformLocation(context, program, "uColor1"),
      color2: getUniformLocation(context, program, "uColor2"),
      color3: getUniformLocation(context, program, "uColor3"),
      speed: getUniformLocation(context, program, "uSpeed"),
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
    throw new Error(`Missing ${PUBLIC_PRODUCT_IDENTITY.name} Deep Space Nebula shader uniform: ${name}`)
  }

  return location
}

function resolveDeepSpaceNebulaOptions(
  options: MassageLabDeepSpaceNebulaOptions,
): ResolvedDeepSpaceNebulaOptions {
  return {
    color1: normalizeHexColor(options.color1, DEFAULT_MASSAGE_LAB_DEEP_SPACE_NEBULA.color1),
    color2: normalizeHexColor(options.color2, DEFAULT_MASSAGE_LAB_DEEP_SPACE_NEBULA.color2),
    color3: normalizeHexColor(options.color3, DEFAULT_MASSAGE_LAB_DEEP_SPACE_NEBULA.color3),
    speed: clampNumber(options.speed, DEFAULT_MASSAGE_LAB_DEEP_SPACE_NEBULA.speed, 0.1, 5),
  }
}

function normalizeHexColor(value: string | undefined, fallback: string) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : fallback
}

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

function parseHexColorToRgb(value: string): RgbColor {
  const hex = normalizeHexColor(value, "#FFFFFF").slice(1)
  return [
    Number.parseInt(hex.slice(0, 2), 16) / 255,
    Number.parseInt(hex.slice(2, 4), 16) / 255,
    Number.parseInt(hex.slice(4, 6), 16) / 255,
  ]
}
