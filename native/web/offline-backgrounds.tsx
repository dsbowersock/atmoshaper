import { Component, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react"
import { backgroundRegistry, getBackgroundDefinition, userCanUseBackground, type BackgroundAccessSnapshot } from "@/components/backgrounds/backgroundRegistry"
import { resolveBackgroundEffectProps } from "@/components/backgrounds/resolveBackgroundEffectProps"
import { backgroundPaletteRegistry } from "@/components/backgrounds/backgroundPaletteRegistry"
import { resolveBackgroundRoleColors } from "@/lib/background-palette"
import { isMeasuredNote8PrismaticHost } from "@/components/backgrounds/effects/prismatic-burst-demanding-clock"
import { PATTERNED_ACTIVE_RENDERER_IDS } from "@/components/backgrounds/backgroundUnderlayPolicy"
import type { BackgroundEffectProps } from "@/components/backgrounds/effects/css-backgrounds"
import { useAmbientReducedMotion } from "@/components/backgrounds/use-ambient-reduced-motion"
import { useMediaQuery, BACKGROUND_COMPACT_VIEWPORT_QUERY } from "@/components/backgrounds/use-media-query"
import { createOfflineAccessStore, offlineBackgroundSnapshot, randomOfflineAccessId, verifyOfflineAccessReceipt, OFFLINE_ACCESS_REQUEST_TTL } from "@/lib/offline-background-access"
import publicKeys from "@/native/offline-access-public-keys.json"
import { Button } from "@/components/ui/button"
import styles from "./offline-core.module.css"
import { OfflineReducedMotion } from "./offline-moving-background"
import { resolveDnaTwistedCubesBackgroundHostProps } from "@/lib/dna-twisted-cubes-background-host"

const structuredDefaults = resolveDnaTwistedCubesBackgroundHostProps({ settings: {}, category: "clock" })
const installedDescentBounds = { width: 846, height: 412, dpr: 3.5 } as const
const installedDescentViewport = {
  ...installedDescentBounds,
  query: `(width: ${installedDescentBounds.width}px) and (height: ${installedDescentBounds.height}px) and (resolution: ${installedDescentBounds.dpr}dppx)`,
}

const clockRolePaletteIds: ReadonlySet<string> = new Set([
  "massage-lab-3d-globe",
  "massage-lab-aerial-rays",
  "massage-lab-aurora",
  "massage-lab-aurora-bars",
  "massage-lab-background-beams",
  "massage-lab-background-lines",
  "massage-lab-bubble",
  "massage-lab-collision-beams",
  "massage-lab-color-bends",
  "massage-lab-dotted-glow",
  "massage-lab-glowing-stars",
  "massage-lab-lamp-effect",
  "massage-lab-lightfall",
  "massage-lab-meteors",
  "massage-lab-photon-beam",
  "massage-lab-pixel-liquid",
  "massage-lab-retro-grid",
  "massage-lab-reveal-dots",
  "massage-lab-vortex",
  "massage-lab-wave-current",
  "massage-lab-wavy-background",
])

/** Home Clock stores the first two renderer roles, in the order used by
 * projectClockAppearance. Restore the remaining roles from Source. */
function packagedBackgroundPalette(id: string, firstColor: string, secondColor: string, clockRenderer: boolean) {
  const palette = { mode: "custom", primaryColor: firstColor, swatches: [firstColor, secondColor] }
  if (!clockRenderer || !clockRolePaletteIds.has(id)) return { palette }

  const adapter = backgroundPaletteRegistry[id]
  if (!adapter || adapter.status === "unsupported") return { palette }
  const sourcePalette = { mode: "source" }
  const sourceColors = resolveBackgroundRoleColors({ palette: sourcePalette, adapter, mapping: {}, canCustomize: true })
  const roles = adapter.roles.map(role => role.id)
  if (roles.slice(0, palette.swatches.length).every((role, index) => palette.swatches[index].toLowerCase() === sourceColors[role]?.toLowerCase())) {
    return { palette: sourcePalette }
  }

  return {
    palette: { ...palette, swatches: roles.map((role, index) => palette.swatches[index] ?? sourceColors[role]) },
    mapping: Object.fromEntries(roles.map((role, index) => [role, index])),
  }
}


/** A failed effect cannot take the clock/timer with it. A new selection retries. */
class EffectBoundary extends Component<{ children: ReactNode; onFailed?: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onFailed?.() }
  render() { return this.state.failed ? null : this.props.children }
}

export function OfflineBackgroundSurface({ selectedId, access, mainColor, orbColor, motion, clockRenderer = false, installedSignalCometsFullscreen = false, installedSkybreakFullscreen = false, installedDescentFullscreen = false, installedPrismaticBurstFullscreen, note8TwentyFourHourPacing = false, installedConstellationsFullscreen, installedConvergenceFullscreen = false, installedFirefliesFullRefresh = false, installedFirefliesNote8Stock = false, onFailed, onReady }: {
  selectedId: string; access: BackgroundAccessSnapshot; mainColor: string; orbColor: string; motion: boolean
  clockRenderer?: boolean; installedSignalCometsFullscreen?: boolean; installedSkybreakFullscreen?: boolean; installedDescentFullscreen?: boolean; installedPrismaticBurstFullscreen?: boolean
  note8TwentyFourHourPacing?: boolean
  installedConstellationsFullscreen?: boolean
  installedConvergenceFullscreen?: boolean
  installedFirefliesFullRefresh?: boolean
  installedFirefliesNote8Stock?: boolean
  onFailed?: () => void; onReady?: () => void
}) {
  const selected = getBackgroundDefinition(selectedId)
  const entry = userCanUseBackground(selected, access) ? selected : getBackgroundDefinition("massage-lab-moving-gradient")
  const [loaded, setLoaded] = useState<{ id: string; component: ComponentType<BackgroundEffectProps> } | null>(null)
  const reduce = useAmbientReducedMotion(motion ? "system" : "reduced")
  const compactViewport = useMediaQuery(BACKGROUND_COMPACT_VIEWPORT_QUERY)
  // The Note 8 instanced path is calibrated for this installed landscape
  // viewport and the two measured saved color pairs.
  const descentCompositorViewport = clockRenderer && entry.id === "massage-lab-hole" ? installedDescentViewport : undefined
  const descentViewport = useMediaQuery(descentCompositorViewport?.query ?? null)
  const descentColors = `${mainColor.toUpperCase()}:${orbColor.toUpperCase()}`
  const descentClockCompositor = clockRenderer && installedDescentFullscreen && motion && !reduce
    && entry.id === "massage-lab-hole" && descentViewport
    && /Version\/4\.0 Chrome\/119\.0\.6045\.67(?:\s|$)/.test(navigator.userAgent)
    && (descentColors === "#737373:#FFFFFF" || descentColors === "#F083B7:#79E5FA")
    ? "instanced" : undefined
  const installedPrismaticBurstClock = clockRenderer && entry.id === "massage-lab-prismatic-burst"
  const prismaticBurstInstalledProfile = installedPrismaticBurstFullscreen !== undefined && installedPrismaticBurstClock && motion && !reduce
    && (/Version\/4\.0 Chrome\/158\.0\.8127\.92(?:\s|$)/.test(navigator.userAgent)
      || isMeasuredNote8PrismaticHost(window.location, navigator.userAgent))
    && mainColor.toLowerCase() === "#8a5cf6" && orbColor.toLowerCase() === "#ec4899"
  // Keep false distinct from an unverified device so a fullscreen or motion
  // change redraws the existing installed canvas rather than restarting it.
  const installedConstellationsStock = installedConstellationsFullscreen !== undefined
    && clockRenderer && entry.id === "massage-lab-galaxy"
    && mainColor.toLowerCase() === "#00ff55" && orbColor.toLowerCase() === "#00ff55"
  const note8Constellations = installedConstellationsStock && /\bSM-N950U1\b/.test(navigator.userAgent)
    && /Version\/4\.0 Chrome\/119\.0\.6045\.67(?:\s|$)/.test(navigator.userAgent)
  const constellationsInstalledProfile = note8Constellations || (installedConstellationsStock
    && /Version\/4\.0 Chrome\/158\.0\.8127\.92(?:\s|$)/.test(navigator.userAgent))
  const starlightClockWebGL = clockRenderer && entry.id === "massage-lab-light-speed"
  const dottedGlowClockWebGL = clockRenderer && entry.id === "massage-lab-dotted-glow"
  const installedConstellationsClock = clockRenderer && entry.id === "massage-lab-galaxy"
  const requiresFirstDraw = Boolean(onReady && (installedConstellationsClock || starlightClockWebGL
    || dottedGlowClockWebGL || installedPrismaticBurstClock || PATTERNED_ACTIVE_RENDERER_IDS.has(entry.id)))
  const onRenderReadyChange = useCallback((ready: boolean) => {
    if (ready) onReady?.()
  }, [onReady])
  useEffect(() => {
    let current = true
    void entry.component?.().then(module => { if (current) setLoaded({ id: entry.id, component: module.default }) }).catch(() => {
      if (current) { setLoaded(null); onFailed?.() }
    })
    return () => { current = false }
  }, [entry, onFailed])
  const effectProps = useMemo(() => {
    const resolved = resolveBackgroundEffectProps({
      selectedId: entry.id, canCustomize: true,
      ...packagedBackgroundPalette(entry.id, mainColor, orbColor, clockRenderer),
      effectProps: { ...structuredDefaults, mainColor, orbColor, solidColor: mainColor, reduceMotion: reduce, compactViewport,
        staticGradient: { type: "linear", angle: 145, colorCount: 2, colors: [mainColor, orbColor], stopPositions: [0, 100] } },
    })
    if (!clockRenderer) return resolved
    const adapter = backgroundPaletteRegistry[entry.id]
    const sourceBackdrop = adapter && adapter.status !== "unsupported"
      ? adapter.roles.find(role => role.id === "background")?.sourceColor
      : undefined
    // The saved backdrop color represents an authored gradient in these
    // effects. Preserve that gradient independently of foreground edits.
    if (mainColor.toLowerCase() !== sourceBackdrop?.toLowerCase()) return resolved
    const paletteMode = "source" as const
    switch (entry.id) {
      case "massage-lab-meteors":
        return { ...resolved, massageLabMeteors: { ...resolved.massageLabMeteors, paletteMode } }
      case "massage-lab-bubble":
        return { ...resolved, massageLabBubble: { ...resolved.massageLabBubble, paletteMode } }
      case "massage-lab-background-beams":
        return { ...resolved, massageLabBackgroundBeams: { ...resolved.massageLabBackgroundBeams, paletteMode } }
      case "massage-lab-background-lines":
        return { ...resolved, backgroundLines: { ...resolved.backgroundLines, sourceBackdrop: true } }
      case "massage-lab-collision-beams":
        return { ...resolved, massageLabCollisionBeams: { ...resolved.massageLabCollisionBeams, paletteMode } }
      case "massage-lab-glowing-stars":
        return { ...resolved, massageLabGlowingStars: { ...resolved.massageLabGlowingStars, paletteMode } }
      default:
        return resolved
    }
  }, [entry.id, mainColor, orbColor, reduce, compactViewport, clockRenderer])
  const Effect = loaded?.id === entry.id ? loaded.component : null
  useEffect(() => {
    if (!Effect || !onReady || requiresFirstDraw) return
    const frame = window.requestAnimationFrame(onReady)
    return () => window.cancelAnimationFrame(frame)
  }, [Effect, onReady, requiresFirstDraw])
  return <div className={styles.background} data-offline-background={entry.id} style={entry.fallbackStyle}>
    {Effect && <OfflineReducedMotion.Provider value={reduce}><EffectBoundary key={entry.id} onFailed={onFailed}><Effect {...effectProps} className={styles.surface} enableRoamingSweepCanvas={clockRenderer && entry.id === "massage-lab-background-beams"} equalizerClockCanvas={clockRenderer && entry.id === "massage-lab-aurora-bars"} starlightClockWebGL={starlightClockWebGL}
      onStarlightClockFailure={starlightClockWebGL ? onFailed : undefined}
      descentClockCompositor={descentClockCompositor}
      descentClockCompositorViewport={descentCompositorViewport}
      onDescentClockFailure={descentCompositorViewport ? onFailed : undefined}
      skybreakClockRaster={clockRenderer && installedSkybreakFullscreen && entry.id === "massage-lab-aerial-rays"}
      installedPrismaticBurstFullscreen={prismaticBurstInstalledProfile ? installedPrismaticBurstFullscreen : undefined}
      onInstalledPrismaticBurstFailure={installedPrismaticBurstClock ? onFailed : undefined}
      note8TwentyFourHourPacing={prismaticBurstInstalledProfile && note8TwentyFourHourPacing
        && isMeasuredNote8PrismaticHost(window.location, navigator.userAgent)}
      installedConstellationsFullscreen={constellationsInstalledProfile ? installedConstellationsFullscreen && motion && !reduce : undefined}
      installedConstellationsScatter={note8Constellations}
      installedConvergenceFullscreen={clockRenderer && entry.id === "massage-lab-photon-beam"
        && installedConvergenceFullscreen && motion && !reduce
        && /\bSM-N950U1\b/.test(navigator.userAgent)
        && /Version\/4\.0 Chrome\/119\.0\.6045\.67(?:\s|$)/.test(navigator.userAgent)}
      installedFirefliesFullRefresh={clockRenderer && entry.id === "massage-lab-sparkles"
        && installedFirefliesFullRefresh && motion && !reduce
        && mainColor.toLowerCase() === "#eaf6ff" && orbColor.toLowerCase() === "#eaf6ff"
        && window.location.href === "https://appassets.androidplatform.net/assets/core/clock-effect.html"}
      installedFirefliesNote8Stock={clockRenderer && installedFirefliesNote8Stock && entry.id === "massage-lab-sparkles" && motion && !reduce
        && mainColor.toLowerCase() === "#eaf6ff" && orbColor.toLowerCase() === "#eaf6ff"
        && /\bAndroid 9; SM-N950U1\b/.test(navigator.userAgent)
        && /Version\/4\.0 Chrome\/119\.0\.6045\.67(?:\s|$)/.test(navigator.userAgent)
        && window.location.href === "https://appassets.androidplatform.net/assets/core/clock-effect.html"}
      signalCometsClockWebGL={clockRenderer && installedSignalCometsFullscreen && entry.id === "massage-lab-background-lines" ? "installed-s22" : undefined}
      installedConstellationsClock={installedConstellationsClock}
      onInstalledConstellationsFailure={installedConstellationsClock ? onFailed : undefined}
      simulationClockCellPass={clockRenderer && entry.id === "massage-lab-pixel-liquid"}
      dottedGlowClockWebGL={dottedGlowClockWebGL}
      onDottedGlowClockFailure={dottedGlowClockWebGL ? onFailed : undefined}
      onRenderReadyChange={requiresFirstDraw ? onRenderReadyChange : undefined} /></EffectBoundary></OfflineReducedMotion.Provider>}
  </div>
}

let nextAccessMutation = 0

function notifyNativeAccessChange(status: "replacing" | "replaced" | "replace-failed" | "removing" | "removed" | "remove-failed", mutation: number) {
  const { AtmoShaperBackgroundAccessChanged: port, atmoNativeAccessDocument: documentId } = window as Window & {
    AtmoShaperBackgroundAccessChanged?: { postMessage: (value: string) => void }
    atmoNativeAccessDocument?: string
  }
  try { if (documentId) port?.postMessage(`${documentId}:${status}:${mutation}`) } catch { /* A detached native observer cannot block a durable receipt update. */ }
}

/** Receipt acceptance is one serialized compare-and-replace, bound to the most
 * recent user-requested challenge. Out-of-order browser returns never restore
 * an older account's purchases. No session token enters this origin. */
export function useOfflineBackgroundAccess() {
  const [store] = useState(() => createOfflineAccessStore())
  const [record, setRecord] = useState<any>(null)
  const [claims, setClaims] = useState<any>(null)
  const [loaded, setLoaded] = useState(false)
  const [message, setMessage] = useState("")
  const [removalPending, setRemovalPending] = useState(false)
  const [now, setNow] = useState(Date.now)
  const recordRef = useRef<any>(null)
  // Forget invalidates all older work. Refresh changes only the pending nonce;
  // rejected/duplicate replies must not invalidate an already committed receipt.
  const epoch = useRef(0)
  useEffect(() => {
    let current = true
    const startedAtEpoch = epoch.current
    void store.update(value => ({ ...value, lastSeen: Math.max(value.lastSeen, Date.now()) })).then(async value => {
      if (!current || epoch.current !== startedAtEpoch) return
      recordRef.current = value; setRecord(value)
      try {
        const verified = value.receipt ? await verifyOfflineAccessReceipt(value.receipt, value.device, publicKeys) : null
        if (current && epoch.current === startedAtEpoch && recordRef.current?.device === value.device && recordRef.current?.receipt === value.receipt) setClaims(verified)
      } catch { if (current && epoch.current === startedAtEpoch) setMessage("Saved access could not be verified. Refresh account access; free backgrounds remain available.") }
    }).catch(() => { if (current && epoch.current === startedAtEpoch) setMessage("Offline account access could not be loaded. Free backgrounds are available.") })
      // Readiness belongs to this mount; Forget invalidates entitlement work,
      // but must not leave free tools waiting on a superseded startup epoch.
      .finally(() => { if (current) setLoaded(true) })
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    const remember = window.setInterval(() => {
      const operationEpoch = epoch.current
      void store.update(value => ({ ...value, lastSeen: Math.max(value.lastSeen, Date.now()) })).then(value => {
        if (current && operationEpoch === epoch.current) { recordRef.current = value; setRecord(value) }
      }).catch(() => undefined)
    }, 30000)
    return () => { current = false; window.clearInterval(tick); window.clearInterval(remember) }
  }, [store])
  useEffect(() => {
    const receive = (event: Event) => {
      const operationEpoch = epoch.current
      delete (window as Window & { atmoOfflineReceipt?: string }).atmoOfflineReceipt
      const receipt = (event as CustomEvent).detail
      let mutation: number | undefined
      void store.update(async value => {
        const verified = await verifyOfflineAccessReceipt(receipt, value.device, publicKeys)
        if (!value.pending || verified.challenge !== value.pending.challenge || Date.now() > value.pending.at + OFFLINE_ACCESS_REQUEST_TTL
          || verified.issuedAt < value.pending.at - 60000 || verified.issuedAt > Date.now() + 60000 || verified.issuedAt <= value.lastIssuedAt) throw new Error("This approval expired or was replaced. Verify access again from this app.")
        if (operationEpoch === epoch.current) {
          mutation = ++nextAccessMutation
          // Invalidate an overlapping native read before a verified
          // replacement can commit. Rejected approvals never enter this state.
          notifyNativeAccessChange("replacing", mutation)
        }
        // A fresh challenge-bound server timestamp can recover a legitimately
        // corrected device clock; an offline cache cannot reset this floor.
        return { ...value, receipt, pending: null, lastIssuedAt: verified.issuedAt, lastSeen: Math.max(verified.issuedAt, Date.now()) }
      }).then(async value => {
        if (operationEpoch !== epoch.current) return
        recordRef.current = value; setRecord(value)
        // A committed replacement can revoke the old capability. Hide it
        // while the replacement is checked for the still-mounted web view.
        setClaims(null)
        if (mutation !== undefined) notifyNativeAccessChange("replaced", mutation)
        mutation = undefined
        const verified = await verifyOfflineAccessReceipt(value.receipt, value.device, publicKeys)
        if (operationEpoch !== epoch.current || recordRef.current?.device !== value.device || recordRef.current?.receipt !== value.receipt) return
        setClaims(verified); setMessage("Background access saved for offline use.")
      }).catch(error => {
        if (operationEpoch !== epoch.current) return
        if (mutation !== undefined) notifyNativeAccessChange("replace-failed", mutation)
        setMessage(error instanceof Error ? error.message : "Offline access could not be saved.")
      })
    }
    window.addEventListener("atmoshaper:offline-access", receive)
    // Native launch returns can precede React's effect registration.
    const pending = (window as Window & { atmoOfflineReceipt?: string }).atmoOfflineReceipt
    if (pending) { delete (window as Window & { atmoOfflineReceipt?: string }).atmoOfflineReceipt; receive(new CustomEvent("atmoshaper:offline-access", { detail: pending })) }
    return () => window.removeEventListener("atmoshaper:offline-access", receive)
  }, [store])
  async function refresh() {
    const operationEpoch = epoch.current
    try {
      const value = await store.update(previous => ({ ...previous, pending: { challenge: randomOfflineAccessId(), at: Date.now() } }))
      if (operationEpoch !== epoch.current) return
      recordRef.current = value; setRecord(value)
      window.location.href = `https://www.atmoshaper.com/account/offline-access?device=${value.device}&challenge=${value.pending.challenge}`
    } catch { setMessage("The app could not save a verification request. Retry when local storage is available.") }
  }
  async function forget() {
    const operationEpoch = ++epoch.current
    const mutation = ++nextAccessMutation
    notifyNativeAccessChange("removing", mutation)
    recordRef.current = null
    setClaims(null); setRemovalPending(true)
    try {
      const value = await store.update(() => ({ device: randomOfflineAccessId(), receipt: null, pending: null, lastIssuedAt: 0, lastSeen: Date.now() }))
      if (operationEpoch !== epoch.current) return
      recordRef.current = value; setRecord(value); setClaims(null); setRemovalPending(false); setMessage("Account access removed from this app. Downloads and free tools are unchanged.")
      notifyNativeAccessChange("removed", mutation)
    } catch {
      if (operationEpoch !== epoch.current) return
      notifyNativeAccessChange("remove-failed", mutation)
      setMessage("Account access could not be removed. Check local storage and retry.")
    }
  }
  return { access: claims ? offlineBackgroundSnapshot(claims, now, record?.lastSeen) : { featureKeys: [], ownedBackgroundIds: [] },
    claims, loaded, canForget: Boolean(record?.receipt) || removalPending, message, refresh, forget, ready: publicKeys.length > 0 && record !== null }
}

export function OfflineBackgroundChoices({ selectedId, onSelect, account }: {
  selectedId: string; onSelect(id: string): void; account: ReturnType<typeof useOfflineBackgroundAccess>
}) {
  const [search, setSearch] = useState("")
  return <>
    <div className={styles.downloadNotice}>
      <p>All backgrounds are included on your device. Free backgrounds work immediately. Connect once to verify a subscription or individual purchase.</p>
      <p>{account.claims?.premiumUntil ? `Premium background access verified through ${new Date(account.claims.premiumUntil).toLocaleString()}.` : "Purchased backgrounds have no scheduled expiry."} Refresh access after renewal or account changes.</p>
      <Button variant="glow" disabled={!account.ready} onClick={() => void account.refresh()}>Verify or refresh account access</Button>
      {account.canForget && <Button variant="glow" onClick={() => void account.forget()}>Forget account access</Button>}
      {!account.ready && <p>Account verification is not available in this preview yet. Free backgrounds are ready to use.</p>}
      <p role="status">{account.message}</p>
    </div>
    <label>Find a background<input className={styles.search} value={search} onChange={event => setSearch(event.target.value)} type="search" /></label>
    <div className={styles.backgroundChoices}>{backgroundRegistry.filter(entry => entry.enabled && entry.label.toLowerCase().includes(search.toLowerCase())).map(entry => {
      const allowed = userCanUseBackground(entry, account.access)
      return <Button key={entry.id} variant={selectedId === entry.id && allowed ? "success" : "glow"} aria-pressed={selectedId === entry.id && allowed} disabled={!allowed} onClick={() => onSelect(entry.id)}>{entry.label}{!allowed ? " · Verify access online" : account.access.ownedBackgroundIds.includes(entry.id) ? " · Owned" : ""}</Button>
    })}</div>
  </>
}
