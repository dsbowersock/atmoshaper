"use client"

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import Particles, { ParticlesProvider, useParticlesProvider } from "@tsparticles/react"
import { tsParticles, type Container, type Engine, type ISourceOptions } from "@tsparticles/engine"
import { loadSlim } from "@tsparticles/slim"
import { cn } from "@/lib/utils"
import type { BackgroundEffectProps, SparklesBackgroundOptions } from "./css-backgrounds"
import styles from "@/components/backgrounds/BackgroundHost.module.css"
import { attachMeasuredFirefliesCap, stockFirefliesFpsLimit } from "./fireflies-clock-cap"
import { attachStockFirefliesPainter } from "./fireflies-stock-painter"
import { observeFirefliesTrialFrame } from "./observe-fireflies-trial-frame"

const DEFAULT_SPARKLES: Required<SparklesBackgroundOptions> = {
  maxSize: 2.8,
  minSize: 1,
  particleColor: "#EAF6FF",
  particleDensity: 84,
  speed: 2.2,
}

const initSparklesParticles = async (engine: Engine) => {
  await loadSlim(engine)
}

// AtmoShaper Sparkles by Manu Arora, adapted as an internal AtmoShaper premium visual effect.
export default function MassageLabSparklesBackground({
  className,
  onRenderReadyChange,
  reduceMotion = false,
  sparkles,
  installedFirefliesFullRefresh = false,
  installedFirefliesNote8Stock = false,
}: BackgroundEffectProps) {
  const generatedId = useId()
  const [container, setContainer] = useState<Container>()
  const sparklesMaxSize = sparkles?.maxSize
  const sparklesMinSize = sparkles?.minSize
  const sparklesParticleColor = sparkles?.particleColor
  const sparklesParticleDensity = sparkles?.particleDensity
  const sparklesSpeed = sparkles?.speed
  const resolved = useMemo(() => resolveSparklesOptions({
    maxSize: sparklesMaxSize,
    minSize: sparklesMinSize,
    particleColor: sparklesParticleColor,
    particleDensity: sparklesParticleDensity,
    speed: sparklesSpeed,
  }), [
    sparklesMaxSize,
    sparklesMinSize,
    sparklesParticleColor,
    sparklesParticleDensity,
    sparklesSpeed,
  ])
  const particleId = `ml-sparkles-${generatedId.replace(/[^a-zA-Z0-9_-]/g, "")}`
  const trialUsesCustomColor = Boolean(onRenderReadyChange)
    && resolved.particleColor.toUpperCase() !== DEFAULT_SPARKLES.particleColor
  const options = useMemo<ISourceOptions>(() => ({
    autoPlay: !reduceMotion,
    background: {
      color: {
        value: "transparent",
      },
    },
    detectRetina: true,
    fpsLimit: stockFirefliesFpsLimit,
    fullScreen: {
      enable: false,
      zIndex: 0,
    },
    interactivity: {
      detectsOn: "canvas",
      events: {
        onClick: {
          enable: false,
        },
        onHover: {
          enable: false,
        },
        resize: {
          delay: 0.35,
          enable: true,
        },
      },
    },
    particles: {
      // The engine defaults to white. Keep the measured stock paint while
      // giving a trial's temporary Theme color to the active Paint updater.
      paint: trialUsesCustomColor ? { color: { value: resolved.particleColor } } : undefined,
      links: {
        enable: false,
      },
      move: {
        direction: "none",
        enable: !reduceMotion,
        outModes: {
          default: "out",
        },
        random: false,
        speed: {
          min: 0.1,
          max: resolved.speed,
        },
        straight: false,
      },
      number: {
        density: {
          enable: true,
          height: 400,
          width: 400,
        },
        limit: {
          mode: "delete",
          value: 0,
        },
        value: resolved.particleDensity,
      },
      opacity: {
        animation: {
          count: 0,
          decay: 0,
          delay: 0,
          destroy: "none",
          enable: !reduceMotion,
          mode: "auto",
          speed: resolved.speed,
          startValue: "random",
          sync: false,
        },
        value: {
          min: 0.1,
          max: 1,
        },
      },
      shape: {
        type: "circle",
      },
      size: {
        animation: {
          enable: false,
        },
        value: {
          min: resolved.minSize,
          max: resolved.maxSize,
        },
      },
    },
    pauseOnBlur: true,
    // The intersection plugin otherwise calls play after initialization.
    pauseOnOutsideViewport: !reduceMotion,
  }), [reduceMotion, resolved, trialUsesCustomColor])

  const handleParticlesLoaded = useCallback(async (container?: Container) => {
    setContainer(container)
    if (container) watchParticleFieldCommit(container, reduceMotion)
  }, [reduceMotion])

  useEffect(() => {
    if (!(installedFirefliesFullRefresh || installedFirefliesNote8Stock) || onRenderReadyChange || reduceMotion || !container
      || resolved.maxSize !== DEFAULT_SPARKLES.maxSize || resolved.minSize !== DEFAULT_SPARKLES.minSize
      || resolved.particleDensity !== DEFAULT_SPARKLES.particleDensity || resolved.speed !== DEFAULT_SPARKLES.speed
      || resolved.particleColor.toUpperCase() !== DEFAULT_SPARKLES.particleColor) return
    return installedFirefliesNote8Stock
      ? attachStockFirefliesPainter(container)
      : attachMeasuredFirefliesCap(container)
  }, [container, installedFirefliesFullRefresh, installedFirefliesNote8Stock, onRenderReadyChange, reduceMotion, resolved])

  return (
    <div
      className={cn(styles.effectLayer, styles.massageLabSparklesLayer, container && styles.massageLabSparklesLoaded, className)}
      aria-hidden="true"
    >
      <ParticlesProvider init={initSparklesParticles}>
        {onRenderReadyChange ? (
          <TrialParticles
            id={particleId}
            options={options}
            onLoaded={handleParticlesLoaded}
            onReady={onRenderReadyChange}
          />
        ) : (
          <Particles
            id={particleId}
            className={styles.massageLabSparklesCanvas}
            options={options}
            particlesLoaded={handleParticlesLoaded}
          />
        )}
      </ParticlesProvider>
    </div>
  )
}

/** Recover one missed transferred-canvas commit after the visible layout settles. */
function watchParticleFieldCommit(container: Container, paused: boolean) {
  let pendingRecovery: number | undefined
  let recovered = false
  let waitingForVisibility = false

  const stopWaitingForVisibility = () => {
    if (!waitingForVisibility) return
    document.removeEventListener("visibilitychange", resumeRecovery)
    waitingForVisibility = false
  }
  const resumeRecovery = () => {
    if (document.hidden) return
    stopWaitingForVisibility()
    scheduleRecovery()
  }
  const recover = () => {
    pendingRecovery = undefined
    if (container.destroyed || recovered) return
    if (document.hidden) {
      if (!waitingForVisibility) document.addEventListener("visibilitychange", resumeRecovery)
      waitingForVisibility = true
      return
    }
    stopWaitingForVisibility()
    if (!paused && !container.animationStatus) return
    const { domElement, renderCanvas } = container.canvas
    if (!domElement?.isConnected || !renderCanvas) return
    const { width, height } = renderCanvas
    const ratio = container.retina.pixelRatio
    if (width < 2 || height < 2 ||
        width !== Math.trunc(domElement.offsetWidth * ratio) ||
        height !== Math.trunc(domElement.offsetHeight * ratio)) return
    if (domElement.width === width && domElement.height === height) return

    // Keep the backing size and particle state. A running engine will commit
    // on its next natural frame. A paused field needs a single explicit draw.
    recovered = true
    renderCanvas.width = width
    if (paused) container.draw(true)
  }
  const scheduleRecovery = () => {
    if (recovered) return
    // Let the entrance fade and any initial layout resize settle before
    // reallocating an unpresented backing on older WebViews.
    if (pendingRecovery !== undefined) clearTimeout(pendingRecovery)
    pendingRecovery = window.setTimeout(recover, 1_000)
  }
  const afterLayout = () => {
    if (paused) container.draw(true)
    scheduleRecovery()
  }
  container.plugins.push({
    resize: afterLayout,
    destroy: () => {
      if (pendingRecovery !== undefined) clearTimeout(pendingRecovery)
      stopWaitingForVisibility()
    },
  })
  container.canvas.initPlugins()
  afterLayout()
}

let trialAttempt = 0

/** Use the same loaded engine and options while owning the trial's startup and
 * cleanup independently of the ordinary Particles component. */
function TrialParticles({ id, options, onLoaded, onReady }: {
  id: string
  options: ISourceOptions
  onLoaded: (container: Container) => void
  onReady: (ready: boolean) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const { loaded } = useParticlesProvider()

  useEffect(() => {
    const anchor = host.current
    const layer = anchor?.parentElement
    if (!loaded || !anchor || !layer) return

    // A load reuses its host's first canvas. Give each attempt its own host so
    // a slower, cancelled load cannot remove the current attempt's canvas.
    const element = anchor.ownerDocument.createElement("div")
    element.className = styles.massageLabSparklesCanvas
    anchor.append(element)
    const attemptId = `${id}-trial-${++trialAttempt}`
    let removed = false
    let current: Container | undefined
    let stopObserving: (() => void) | undefined

    void tsParticles.load({ id: attemptId, element, options }).then((container) => {
      if (!container) {
        element.remove()
        return
      }
      if (removed || !element.isConnected) {
        container.destroy()
        return
      }

      current = container
      onLoaded(container)
      stopObserving = observeFirefliesTrialFrame(container, layer, onReady)
    }).catch(() => {
      // A rejected transfer can leave its just-created container in the engine.
      tsParticles.items.find((item) => item.id.description === attemptId)?.destroy()
      element.remove()
    })

    return () => {
      removed = true
      stopObserving?.()
      current?.destroy()
      element.remove()
    }
  }, [id, loaded, onLoaded, onReady, options])

  return <div ref={host} className={styles.massageLabSparklesCanvas} />
}

function resolveSparklesOptions(
  sparkles: SparklesBackgroundOptions | undefined,
): Required<SparklesBackgroundOptions> {
  const speed = clamp(Number(sparkles?.speed ?? DEFAULT_SPARKLES.speed), 0.4, 8)
  const density = clamp(Number(sparkles?.particleDensity ?? DEFAULT_SPARKLES.particleDensity), 20, 220)
  const maxSize = clamp(Number(sparkles?.maxSize ?? DEFAULT_SPARKLES.maxSize), 1, 6)
  const minSize = clamp(Number(sparkles?.minSize ?? DEFAULT_SPARKLES.minSize), 0.5, Math.max(0.75, maxSize))

  return {
    maxSize,
    minSize,
    particleColor: normalizeColor(sparkles?.particleColor, DEFAULT_SPARKLES.particleColor),
    particleDensity: Math.round(density),
    speed,
  }
}

function normalizeColor(value: string | undefined, fallback: string) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min))
}
