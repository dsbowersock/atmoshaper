import { createRoot } from "react-dom/client"
import publicKeys from "@/native/offline-access-public-keys.json"
import { getBackgroundDefinition, userCanUseBackground } from "@/components/backgrounds/backgroundRegistry"
import { OFFLINE_ACCESS_DB, readProjectedOfflineBackgroundAccess } from "@/lib/offline-background-access"
import { readPackagedRecord } from "@/lib/native-readonly-indexed-db"
import { OfflineBackgroundSurface } from "./offline-backgrounds"

type EffectHost = Window & {
  AtmoShaperClockEffect?: { postMessage: (status: string) => void }
  atmoShowClockEffect?: (id: string, primary: string, secondary: string, motion: boolean, signalCometsFullscreen?: boolean, skybreakFullscreen?: boolean, descentFullscreen?: boolean, prismaticBurstFullscreen?: boolean | null, constellationsFullscreen?: boolean | null, convergenceFullscreen?: boolean | null, firefliesFullRefresh?: boolean, firefliesNote8Stock?: boolean, note8TwentyFourHourPacing?: boolean) => Promise<void>
  atmoSetSignalCometsFullscreen?: (enabled: boolean) => void
  atmoSetSkybreakFullscreen?: (enabled: boolean) => void
  atmoSetDescentFullscreen?: (enabled: boolean) => void
  atmoSetPrismaticBurstFullscreen?: (enabled: boolean, note8TwentyFourHourPacing?: boolean) => void
  atmoSetConstellationsFullscreen?: (enabled: boolean) => void
  atmoSetConvergenceFullscreen?: (enabled: boolean) => void
  atmoSetFirefliesFullRefresh?: (enabled: boolean) => void
  atmoSetFirefliesNote8Stock?: (enabled: boolean) => void
}

const host = window as EffectHost
const channel = host.AtmoShaperClockEffect
const root = document.getElementById("root")
const hexColor = /^#[a-f\d]{6}$/i

if (root && channel) {
  let started = false
  let ready = false
  let failed = false
  let installedSignalCometsFullscreen = false
  let installedSkybreakFullscreen = false
  let installedDescentFullscreen = false
  let installedPrismaticBurstFullscreen: boolean | undefined
  let note8TwentyFourHourPacing = false
  let installedConstellationsFullscreen: boolean | undefined
  let installedConvergenceFullscreen: boolean | undefined
  let installedFirefliesFullRefresh = false
  let installedFirefliesNote8Stock = false
  let renderEffect: (() => void) | undefined
  // Native fullscreen can change while receipt verification is still pending.
  host.atmoSetSignalCometsFullscreen = (enabled) => {
    if (typeof enabled !== "boolean" || enabled === installedSignalCometsFullscreen) return
    installedSignalCometsFullscreen = enabled
    renderEffect?.()
  }
  host.atmoSetSkybreakFullscreen = (enabled) => {
    if (typeof enabled !== "boolean" || enabled === installedSkybreakFullscreen) return
    installedSkybreakFullscreen = enabled
    renderEffect?.()
  }
  host.atmoSetDescentFullscreen = (enabled) => {
    if (typeof enabled !== "boolean" || enabled === installedDescentFullscreen) return
    installedDescentFullscreen = enabled
    renderEffect?.()
  }
  host.atmoSetPrismaticBurstFullscreen = (enabled, paceTwentyFourHour) => {
    if (typeof enabled !== "boolean" || installedPrismaticBurstFullscreen === undefined) return
    const paced = enabled && paceTwentyFourHour === true
    if (enabled === installedPrismaticBurstFullscreen && paced === note8TwentyFourHourPacing) return
    installedPrismaticBurstFullscreen = enabled
    note8TwentyFourHourPacing = paced
    renderEffect?.()
  }
  host.atmoSetConstellationsFullscreen = (enabled) => {
    if (typeof enabled !== "boolean" || installedConstellationsFullscreen === undefined
      || enabled === installedConstellationsFullscreen) return
    installedConstellationsFullscreen = enabled
    renderEffect?.()
  }
  host.atmoSetConvergenceFullscreen = (enabled) => {
    if (typeof enabled !== "boolean" || installedConvergenceFullscreen === undefined
      || enabled === installedConvergenceFullscreen) return
    installedConvergenceFullscreen = enabled
    renderEffect?.()
  }
  host.atmoSetFirefliesFullRefresh = (enabled) => {
    if (typeof enabled !== "boolean" || enabled === installedFirefliesFullRefresh) return
    installedFirefliesFullRefresh = enabled
    renderEffect?.()
  }
  host.atmoSetFirefliesNote8Stock = (enabled) => {
    if (typeof enabled !== "boolean" || enabled === installedFirefliesNote8Stock) return
    installedFirefliesNote8Stock = enabled
    renderEffect?.()
  }
  const reportFailure = () => {
    if (failed) return
    failed = true
    channel.postMessage("failed")
  }
  const reportReady = () => {
    if (failed || ready) return
    if (!root.querySelector("[data-offline-background] > *")) return reportFailure()
    // Recovery may repaint the same native effect after startup has already completed.
    ready = true
    channel.postMessage("ready")
  }
  window.addEventListener("webglcontextcreationerror", event => {
    const canvas = event.target
    if (canvas instanceof HTMLCanvasElement && canvas.hasAttribute("data-clock-optional-webgl2")) return
    reportFailure()
  }, true)
  const waitForRendererRecovery = (canvas: HTMLCanvasElement, fallback: string) => {
    const scene = canvas.closest<HTMLElement>("[data-active-renderer]")
    const hasRecovered = () => {
      if (scene?.dataset.activeRenderer === fallback) return true
      const shimmer = canvas.hasAttribute("data-dotted-glow-clock-webgl") || canvas.hasAttribute("data-dotted-glow-clock-canvas")
      if (scene?.dataset.activeRenderer !== "webgl" || !shimmer) return false
      // Shimmer may recover by painting a replacement GPU batch before Canvas can paint.
      const replacement = scene.querySelector("canvas[data-dotted-glow-clock-webgl]")
      return Boolean(replacement?.isConnected && replacement !== canvas)
    }
    const pendingRenderer = fallback === "canvas-2d" || fallback === "webgl" ? `${fallback}-pending` : undefined
    const isPending = () => pendingRenderer !== undefined && scene?.dataset.activeRenderer === pendingRenderer
    // Capture runs before the canvas handler. Galaxy can wait for its shared
    // context to return, while Shimmer only waits for the next Canvas paint.
    const visibleRecoveryMs = fallback === "webgl" ? 3_000 : 750
    window.setTimeout(() => {
      if (hasRecovered()) return
      if (!scene || !isPending()) {
        reportFailure()
        return
      }
      const settle = () => {
        if (isPending()) {
          if (document.hidden) return
          window.clearTimeout(deadline)
          deadline = window.setTimeout(checkVisibleFallback, visibleRecoveryMs)
          return
        }
        cleanup()
        if (!hasRecovered()) reportFailure()
      }
      const checkVisibleFallback = () => {
        if (document.hidden) return
        cleanup()
        if (!hasRecovered()) reportFailure()
      }
      const cleanup = () => {
        observer.disconnect()
        window.clearTimeout(deadline)
        document.removeEventListener("visibilitychange", settle)
      }
      let deadline: number | undefined
      const observer = new MutationObserver(settle)
      observer.observe(scene, { attributes: true, attributeFilter: ["data-active-renderer"] })
      document.addEventListener("visibilitychange", settle)
      settle()
    }, 0)
  }
  window.addEventListener("webglcontextlost", event => {
    const canvas = event.target
    if (!(canvas instanceof HTMLCanvasElement)) return reportFailure()
    const fallback = canvas.dataset.webglContextFallback
    if (!fallback) return reportFailure()
    waitForRendererRecovery(canvas, fallback)
  }, true)
  window.addEventListener("contextlost", event => {
    const canvas = event.target
    if (!(canvas instanceof HTMLCanvasElement) || !canvas.hasAttribute("data-dotted-glow-clock-canvas")) return
    // Only the visible authored Canvas needs recovery. A healthy GPU batch remains visible.
    if (canvas.closest<HTMLElement>("[data-active-renderer]")?.dataset.activeRenderer === "canvas-2d") {
      waitForRendererRecovery(canvas, "canvas-2d")
    }
  }, true)
  host.atmoShowClockEffect = async (id, primary, secondary, motion, signalCometsFullscreen, skybreakFullscreen, descentFullscreen, prismaticBurstFullscreen, constellationsFullscreen, convergenceFullscreen, firefliesFullRefresh, firefliesNote8Stock, paceTwentyFourHour) => {
    if (started) return
    started = true
    installedSignalCometsFullscreen = signalCometsFullscreen === true
    installedSkybreakFullscreen = skybreakFullscreen === true
    installedDescentFullscreen = descentFullscreen === true
    installedFirefliesFullRefresh = firefliesFullRefresh === true
    installedFirefliesNote8Stock = firefliesNote8Stock === true
    if (!/^[a-z0-9-]{1,100}$/.test(id) || !hexColor.test(primary) || !hexColor.test(secondary) || typeof motion !== "boolean") return reportFailure()
    installedPrismaticBurstFullscreen = typeof prismaticBurstFullscreen === "boolean" ? prismaticBurstFullscreen : undefined
    note8TwentyFourHourPacing = installedPrismaticBurstFullscreen === true && paceTwentyFourHour === true
    installedConstellationsFullscreen = typeof constellationsFullscreen === "boolean" ? constellationsFullscreen : undefined
    installedConvergenceFullscreen = typeof convergenceFullscreen === "boolean" ? convergenceFullscreen : undefined
    const selected = getBackgroundDefinition(id)
    if (selected.id !== id || !selected.category.includes("clock") || !selected.component) return reportFailure()
    const read = () => readPackagedRecord(window.indexedDB, OFFLINE_ACCESS_DB, "access", "state")
    const projection = await readProjectedOfflineBackgroundAccess(read, publicKeys, new Set([id]))
    const access = {
      featureKeys: projection.status === "verified" && projection.paidThrough !== null
        && projection.clockValidAfter !== null && Date.now() >= projection.clockValidAfter
        && Date.now() < projection.paidThrough ? ["premium_backgrounds"] : [],
      ownedBackgroundIds: projection.ownedIds,
    }
    if (!userCanUseBackground(selected, access)) return reportFailure()
    document.documentElement.toggleAttribute("data-packaged-clock-motion-off", !motion)
    const clockRoot = createRoot(root)
    renderEffect = () => clockRoot.render(<OfflineBackgroundSurface selectedId={id} access={access}
      mainColor={primary} orbColor={secondary} motion={motion} clockRenderer
      installedSignalCometsFullscreen={installedSignalCometsFullscreen} installedSkybreakFullscreen={installedSkybreakFullscreen}
      installedDescentFullscreen={installedDescentFullscreen}
      installedPrismaticBurstFullscreen={installedPrismaticBurstFullscreen}
      note8TwentyFourHourPacing={note8TwentyFourHourPacing}
      installedConstellationsFullscreen={installedConstellationsFullscreen}
      installedConvergenceFullscreen={installedConvergenceFullscreen}
      installedFirefliesFullRefresh={installedFirefliesFullRefresh}
      installedFirefliesNote8Stock={installedFirefliesNote8Stock}
      onFailed={reportFailure} onReady={reportReady} />)
    renderEffect()
  }
}
