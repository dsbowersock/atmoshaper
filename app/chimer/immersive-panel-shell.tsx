"use client"

import * as DialogPrimitive from "@radix-ui/react-dialog"
import { Clock3, ImageIcon, Palette, X } from "lucide-react"
import { createPortal } from "react-dom"
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { BackgroundCommerceCart } from "@/components/backgrounds/BackgroundCommerceCart"
import { CHIMER_CONTROL_PORTAL_SELECTOR } from "@/components/chimer-controls/GlobalColorPicker"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { triggerHapticFeedback } from "@/lib/haptics"

import { calculateDockPlacement, toVisualViewportBounds } from "./immersive-panel-layout.js"
import { observeSecondaryDisplayLayout } from "./secondary-display-layout.js"
import styles from "./immersive-panel-shell.module.css"

export type ImmersivePanelId = "clock" | "visual" | "background" | null

interface ImmersivePanelShellProps {
  activePanel: ImmersivePanelId
  onActivePanelChange: (panel: ImmersivePanelId) => void
  onRequestActivePanelChange?: (panel: ImmersivePanelId) => boolean
  /**
   * Temporarily yields document-level nonmodal dismissal to a child modal
   * while its owner resolves a protected Visual draft action.
   */
  modalInterlockActive?: boolean
  protectedDisplayRef: RefObject<HTMLElement | null>
  clockContent: ReactNode
  visualContent: ReactNode
  backgroundContent: ReactNode
  backgroundHeaderContent?: ReactNode
  backgroundCompatibility?: ReactNode
  clockHeaderAction?: ReactNode
  clockHeaderCenterAction?: ReactNode
  visualHeaderAction?: ReactNode
  visualHeaderCenterAction?: ReactNode
  visualHeaderTitle?: string
  backgroundUnavailableMessage?: string | null
  visualHintMessage?: string | null
  hapticsEnabled: boolean
  chromeVisibility: "visible" | "faded" | "hidden"
  toolbarButtonClassName: string
  toolbarButtonActiveClassName: string
}

type DockPlacement = ReturnType<typeof calculateDockPlacement>

type VisualViewportFrame = {
  top: number
  left: number
  right: number
  bottom: number
  width: number
  height: number
  centerY: number
}

type PanelKey = Exclude<ImmersivePanelId, null>

const DEFAULT_PLACEMENT: DockPlacement = {
  edge: "bottom",
  reservedPx: 0,
  maxPanelPx: 0,
}

const SIDE_SHEET_MIN_ASPECT_RATIO = 16 / 9
const SIDE_SHEET_STAGE_GAP_PX = 16

const PANEL_CONTROLS = [
  { id: "clock", label: "Clock", icon: Clock3 },
  { id: "visual", label: "Visual", icon: Palette },
  { id: "background", label: "Background", icon: ImageIcon },
] as const

/** Reads a document-space layout offset without incorporating transforms. */
function getStableOffsetTop(element: HTMLElement) {
  let top = 0
  let current: HTMLElement | null = element

  while (current) {
    top += current.offsetTop
    current = current.offsetParent instanceof HTMLElement ? current.offsetParent : null
  }

  return top
}

/**
 * Keeps inner effect rotation out of panel placement while honoring the outer
 * primary display's intentional visual translation.
 */
function getStableVerticalBounds(element: HTMLElement) {
  const top = getStableOffsetTop(element)
  const primaryDisplay = element.closest<HTMLElement>("[data-immersive-primary-display]")
  const primaryTranslationY = primaryDisplay
    ? primaryDisplay.getBoundingClientRect().top + window.scrollY - getStableOffsetTop(primaryDisplay)
    : 0

  return {
    top: top + primaryTranslationY,
    bottom: top + primaryTranslationY + element.offsetHeight,
  }
}

const restoreToolbarFocus = (
  toolbarButtonRefs: RefObject<Partial<Record<PanelKey, HTMLButtonElement | null>>>,
  panelToRestore: PanelKey,
) => {
  window.requestAnimationFrame(() => {
    toolbarButtonRefs.current[panelToRestore]?.focus()
  })
}

/** Keeps nested portaled controls in charge of their own Escape dismissal. */
const shouldIgnoreNonmodalEscape = (target: EventTarget | null) => (
  target instanceof Element && Boolean(target.closest(CHIMER_CONTROL_PORTAL_SELECTOR))
)

/** Keeps layout measurements synchronized with both layout and visual viewport changes. */
function subscribeToViewportChanges(listener: () => void) {
  const visualViewport = window.visualViewport

  window.addEventListener("resize", listener)
  window.addEventListener("orientationchange", listener)
  visualViewport?.addEventListener("resize", listener)
  visualViewport?.addEventListener("scroll", listener)

  return () => {
    window.removeEventListener("resize", listener)
    window.removeEventListener("orientationchange", listener)
    visualViewport?.removeEventListener("resize", listener)
    visualViewport?.removeEventListener("scroll", listener)
  }
}

const PLAYER_RIGHT_SAFE_RESERVATION = "var(--ml-player-right-safe, 0px)"

/** Keeps panel-owned right space additive with the live global player exclusion. */
function composeStageRightReservation(panelReservedPx = 0) {
  return panelReservedPx > 0
    ? `calc(${panelReservedPx}px + ${PLAYER_RIGHT_SAFE_RESERVATION})`
    : PLAYER_RIGHT_SAFE_RESERVATION
}

/** Clears panel reservations while retaining any active global player exclusion. */
function resetStageReservations(stage: HTMLElement) {
  stage.style.setProperty("--immersive-reserved-top", "0px")
  stage.style.setProperty("--immersive-reserved-right", composeStageRightReservation())
  stage.style.setProperty("--immersive-reserved-bottom", "0px")
  stage.style.setProperty("--immersive-reserved-left", "0px")
}

export function ImmersivePanelShell({
  activePanel,
  onActivePanelChange,
  onRequestActivePanelChange,
  modalInterlockActive = false,
  protectedDisplayRef,
  clockContent,
  visualContent,
  backgroundContent,
  backgroundHeaderContent,
  backgroundCompatibility,
  clockHeaderAction,
  clockHeaderCenterAction,
  visualHeaderAction,
  visualHeaderCenterAction,
  visualHeaderTitle,
  backgroundUnavailableMessage,
  visualHintMessage,
  hapticsEnabled,
  chromeVisibility,
  toolbarButtonClassName,
  toolbarButtonActiveClassName,
}: ImmersivePanelShellProps) {
  const visualHintId = useId()
  const dockRef = useRef<HTMLDivElement | null>(null)
  const dockInsetProbeRef = useRef<HTMLSpanElement | null>(null)
  const toolbarRef = useRef<HTMLDivElement | null>(null)
  const secondaryInsetProbeRef = useRef<HTMLSpanElement | null>(null)
  const toolbarButtonRefs = useRef<Partial<Record<PanelKey, HTMLButtonElement | null>>>({})
  const [placement, setPlacement] = useState<DockPlacement>(DEFAULT_PLACEMENT)
  const [visualViewportFrame, setVisualViewportFrame] = useState<VisualViewportFrame | null>(null)
  const [toolbarFitsVisualViewport, setToolbarFitsVisualViewport] = useState(false)
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null)
  const nonmodalPanel = activePanel === "clock" || activePanel === "visual" ? activePanel : null
  const activePanelLabel = nonmodalPanel === "clock" ? "Clock" : "Visual"
  const activeHeaderTitle = nonmodalPanel === "clock" ? "Clock" : (visualHeaderTitle ?? "Visual")
  const activeHeaderAction = nonmodalPanel === "clock" ? clockHeaderAction : visualHeaderAction
  const activeHeaderCenterAction = nonmodalPanel === "clock" ? clockHeaderCenterAction : visualHeaderCenterAction
  const nonmodalPanelUsesSideSheet = Boolean(
    nonmodalPanel
    && visualViewportFrame
    && visualViewportFrame.height > 0
    && (visualViewportFrame.width / visualViewportFrame.height) >= SIDE_SHEET_MIN_ASPECT_RATIO,
  )

  useLayoutEffect(() => {
    setPortalTarget(document.body)
  }, [])

  useLayoutEffect(() => {
    const stage = protectedDisplayRef.current?.closest<HTMLElement>("[data-immersive-stage]")
      ?? document.querySelector<HTMLElement>("[data-immersive-stage]")
    const toolbar = toolbarRef.current
    const insetProbe = secondaryInsetProbeRef.current
    if (!stage || !toolbar || !insetProbe) return
    return observeSecondaryDisplayLayout({ stage, toolbar, insetProbe })
  }, [portalTarget, protectedDisplayRef])

  useLayoutEffect(() => {
    // The toolbar remains active after a nonmodal panel closes, so visual
    // viewport tracking must not share the panel-placement effect's lifecycle.
    const measureVisualViewportFrame = () => {
      const visualViewport = window.visualViewport
      const viewportTop = visualViewport?.offsetTop ?? 0
      const viewportLeft = visualViewport?.offsetLeft ?? 0
      const viewportWidth = visualViewport?.width ?? window.innerWidth
      const viewportHeight = visualViewport?.height ?? window.innerHeight
      const nextVisualViewportFrame = {
        top: viewportTop,
        left: viewportLeft,
        right: Math.max(0, window.innerWidth - viewportLeft - viewportWidth),
        bottom: Math.max(0, window.innerHeight - viewportTop - viewportHeight),
        width: viewportWidth,
        height: viewportHeight,
        centerY: viewportTop + (viewportHeight / 2),
      }
      setVisualViewportFrame((current) => (
        current
        && Object.entries(nextVisualViewportFrame).every(
          ([key, value]) => Math.abs(current[key as keyof VisualViewportFrame] - value) < 1,
        )
          ? current
          : nextVisualViewportFrame
      ))
    }

    measureVisualViewportFrame()
    return subscribeToViewportChanges(measureVisualViewportFrame)
  }, [])

  useLayoutEffect(() => {
    const toolbar = toolbarRef.current
    if (!toolbar) return

    // CSS exposes control glows only when every item fits. The one-pixel
    // tolerance absorbs rounding; observers follow size and content changes.
    const measureToolbarFit = () => {
      setToolbarFitsVisualViewport(toolbar.scrollWidth <= toolbar.clientWidth + 1)
    }
    measureToolbarFit()

    const resizeObserver = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(measureToolbarFit)
    const mutationObserver = typeof MutationObserver === "undefined"
      ? null
      : new MutationObserver(measureToolbarFit)
    resizeObserver?.observe(toolbar)
    mutationObserver?.observe(toolbar, {
      attributes: true,
      attributeFilter: ["class", "style"],
      childList: true,
      characterData: true,
      subtree: true,
    })
    document.fonts?.addEventListener("loadingdone", measureToolbarFit)
    return () => {
      resizeObserver?.disconnect()
      mutationObserver?.disconnect()
      document.fonts?.removeEventListener("loadingdone", measureToolbarFit)
    }
  }, [portalTarget, visualHintMessage, visualViewportFrame?.width])

  // Consult the veto only when leaving the active Visual panel. False blocks
  // both the transition and the caller's subsequent focus restoration.
  const requestActivePanelChange = useCallback((nextPanel: ImmersivePanelId) => {
    if (
      activePanel === "visual"
      && nextPanel !== "visual"
      && onRequestActivePanelChange?.(nextPanel) === false
    ) {
      return false
    }
    onActivePanelChange(nextPanel)
    return true
  }, [activePanel, onActivePanelChange, onRequestActivePanelChange])

  const closeNonmodalPanel = useCallback((restoreFocus: boolean) => {
    if (!nonmodalPanel) {
      return
    }

    const panelToRestore = nonmodalPanel
    if (requestActivePanelChange(null) && restoreFocus) {
      restoreToolbarFocus(toolbarButtonRefs, panelToRestore)
    }
  }, [nonmodalPanel, requestActivePanelChange])

  useLayoutEffect(() => {
    const protectedDisplay = protectedDisplayRef.current
    const dock = dockRef.current
    const dockInsetProbe = dockInsetProbeRef.current
    // The body portal cannot discover the timer stage through DOM ancestry,
    // and Music visualizer may intentionally render without a protected clock.
    const stage = protectedDisplay?.closest<HTMLElement>("[data-immersive-stage]")
      ?? document.querySelector<HTMLElement>("[data-immersive-stage]")

    if (!dock || !dockInsetProbe || !stage || !nonmodalPanel) {
      setPlacement(DEFAULT_PLACEMENT)
      if (stage) {
        resetStageReservations(stage)
      }
      stage?.style.removeProperty("--immersive-panel-max-height")
      return
    }

    // Genuinely wide Clock and Visual layouts share one side-sheet contract.
    // Reserving that exact side recenters and refits the protected display in
    // the remaining stage instead of allowing the panel to cover the clock.
    if (nonmodalPanelUsesSideSheet) {
      let animationFrame = 0
      const measureSideSheet = () => {
        window.cancelAnimationFrame(animationFrame)
        animationFrame = window.requestAnimationFrame(() => {
          const visualViewport = window.visualViewport
          const viewportLeft = visualViewport?.offsetLeft ?? 0
          const viewportWidth = visualViewport?.width ?? window.innerWidth
          const viewportRight = viewportLeft + viewportWidth
          const dockBounds = dock.getBoundingClientRect()
          const sidebarIsRight = document.documentElement.dataset.sidebarPosition === "right"
          const playerRightSafe = Number.parseFloat(getComputedStyle(dockInsetProbe).paddingRight) || 0
          // The dock already consumes the player-safe inset. Remove it from the
          // measured edge and let composeStageRightReservation restore it once,
          // so the timer stage never reserves the player rail twice.
          const edgeInset = sidebarIsRight
            ? Math.max(0, dockBounds.left - viewportLeft)
            : Math.max(0, viewportRight - dockBounds.right - playerRightSafe)
          const reservedPx = Math.min(
            viewportWidth,
            dockBounds.width + edgeInset + SIDE_SHEET_STAGE_GAP_PX,
          )

          setPlacement(DEFAULT_PLACEMENT)
          stage.style.setProperty("--immersive-reserved-top", "0px")
          stage.style.setProperty(
            "--immersive-reserved-right",
            composeStageRightReservation(sidebarIsRight ? 0 : reservedPx),
          )
          stage.style.setProperty("--immersive-reserved-bottom", "0px")
          stage.style.setProperty("--immersive-reserved-left", sidebarIsRight ? `${reservedPx}px` : "0px")
          stage.style.removeProperty("--immersive-panel-max-height")
        })
      }

      measureSideSheet()
      const resizeObserver = typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measureSideSheet)
      resizeObserver?.observe(dock)
      const sidebarObserver = typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(measureSideSheet)
      sidebarObserver?.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-sidebar-position"],
      })
      const unsubscribeFromViewportChanges = subscribeToViewportChanges(measureSideSheet)

      return () => {
        window.cancelAnimationFrame(animationFrame)
        resizeObserver?.disconnect()
        sidebarObserver?.disconnect()
        unsubscribeFromViewportChanges()
        resetStageReservations(stage)
        stage.style.removeProperty("--immersive-panel-max-height")
      }
    }

    resetStageReservations(stage)
    stage.style.removeProperty("--immersive-panel-max-height")

    let animationFrame = 0
    let observedProtectedDisplay = protectedDisplay
    let resizeObserver: ResizeObserver | null = null
    const measure = () => {
      window.cancelAnimationFrame(animationFrame)
      animationFrame = window.requestAnimationFrame(() => {
        const currentProtectedDisplay = protectedDisplayRef.current
        if (currentProtectedDisplay !== observedProtectedDisplay) {
          if (observedProtectedDisplay) {
            resizeObserver?.unobserve(observedProtectedDisplay)
          }
          if (currentProtectedDisplay) {
            resizeObserver?.observe(currentProtectedDisplay)
          }
          observedProtectedDisplay = currentProtectedDisplay
        }

        const insetStyles = window.getComputedStyle(dockInsetProbe)
        const dockInsets = {
          top: Number.parseFloat(insetStyles.paddingTop) || 0,
          bottom: Number.parseFloat(insetStyles.paddingBottom) || 0,
        }
        const visualViewport = window.visualViewport
        const viewportTop = visualViewport?.offsetTop ?? 0
        const viewportHeight = visualViewport?.height ?? window.innerHeight
        // Without a visible clock, protect the toolbar itself. A zero-height
        // region lets a full-height bottom dock rise underneath the toolbar,
        // making header controls visible but impossible to click on phones.
        const toolbarBottom = toolbarRef.current
          ? toolbarRef.current.getBoundingClientRect().bottom - viewportTop
          : dockInsets.top
        const displayBounds = currentProtectedDisplay
          ? (() => {
              // Layout offsets remain stable when an inner glow or rotation layer transforms visually.
              const stableDisplayBounds = getStableVerticalBounds(currentProtectedDisplay)
              return toVisualViewportBounds({
                layoutTop: stableDisplayBounds.top,
                layoutBottom: stableDisplayBounds.bottom,
                windowScrollY: window.scrollY,
                visualViewportOffsetTop: visualViewport?.offsetTop ?? 0,
              })
            })()
          : {
              top: dockInsets.top,
              bottom: Math.max(dockInsets.top, toolbarBottom),
            }
        const nextPlacement = calculateDockPlacement({
          viewportHeight,
          displayTop: displayBounds.top,
          displayBottom: displayBounds.bottom,
          // Visual is a scrollable bottom sheet, so its full content height
          // must not influence protected-display placement. A zero request is
          // normalized by the shared helper to the same stable minimum
          // reservation Clock reaches once its dock settles.
          panelHeight: nonmodalPanel === "visual"
            ? 0
            : dock.scrollHeight,
          topInset: dockInsets.top,
          bottomInset: dockInsets.bottom,
        })

        setPlacement((current) => (
          current.edge === nextPlacement.edge
          && Math.abs(current.reservedPx - nextPlacement.reservedPx) < 1
          && Math.abs(current.maxPanelPx - nextPlacement.maxPanelPx) < 1
            ? current
            : nextPlacement
        ))
        stage.style.setProperty(
          "--immersive-reserved-top",
          nextPlacement.edge === "top" ? `${nextPlacement.reservedPx}px` : "0px",
        )
        stage.style.setProperty(
          "--immersive-reserved-bottom",
          nextPlacement.edge === "bottom" ? `${nextPlacement.reservedPx}px` : "0px",
        )
        stage.style.setProperty("--immersive-reserved-right", composeStageRightReservation())
        stage.style.setProperty("--immersive-reserved-left", "0px")
        stage.style.setProperty("--immersive-panel-max-height", `${nextPlacement.maxPanelPx}px`)
      })
    }

    measure()
    resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure)
    if (protectedDisplay) {
      resizeObserver?.observe(protectedDisplay)
    }
    resizeObserver?.observe(dock)
    const unsubscribeFromViewportChanges = subscribeToViewportChanges(measure)

    return () => {
      window.cancelAnimationFrame(animationFrame)
      resizeObserver?.disconnect()
      unsubscribeFromViewportChanges()
      resetStageReservations(stage)
      stage.style.removeProperty("--immersive-panel-max-height")
    }
  }, [nonmodalPanel, nonmodalPanelUsesSideSheet, protectedDisplayRef])

  useLayoutEffect(() => {
    if (!nonmodalPanel || modalInterlockActive) {
      return
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) {
        return
      }

      if (dockRef.current?.contains(target) || toolbarRef.current?.contains(target)) {
        return
      }

      if (target instanceof Element && target.closest(CHIMER_CONTROL_PORTAL_SELECTOR)) {
        return
      }

      closeNonmodalPanel(false)
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || shouldIgnoreNonmodalEscape(event.target)) {
        return
      }

      event.preventDefault()
      closeNonmodalPanel(true)
    }

    document.addEventListener("pointerdown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [closeNonmodalPanel, modalInterlockActive, nonmodalPanel])

  const handleBackgroundCloseAutoFocus = (event: Event) => {
    event.preventDefault()
    restoreToolbarFocus(toolbarButtonRefs, "background")
  }

  const rootStyle = {
    "--immersive-reserved-top": placement.edge === "top" ? `${placement.reservedPx}px` : "0px",
    "--immersive-reserved-right": "0px",
    "--immersive-reserved-bottom": placement.edge === "bottom" ? `${placement.reservedPx}px` : "0px",
    "--immersive-reserved-left": "0px",
    "--immersive-panel-max-height": `${placement.maxPanelPx}px`,
    ...(visualViewportFrame ? {
      "--immersive-visual-viewport-top": `${visualViewportFrame.top}px`,
      "--immersive-visual-viewport-left": `${visualViewportFrame.left}px`,
      "--immersive-visual-viewport-right": `${visualViewportFrame.right}px`,
      "--immersive-visual-viewport-bottom": `${visualViewportFrame.bottom}px`,
      "--immersive-visual-viewport-width": `${visualViewportFrame.width}px`,
      "--immersive-visual-viewport-height": `${visualViewportFrame.height}px`,
      "--immersive-visual-viewport-half-width": `${visualViewportFrame.width / 2}px`,
      "--immersive-visual-viewport-half-height": `${visualViewportFrame.height / 2}px`,
      "--immersive-visual-viewport-center-y": `${visualViewportFrame.centerY}px`,
    } : {}),
  } as CSSProperties

  const dockHeaderCloseControl = (
    <div className={styles.dockHeaderClose}>
      <Button
        type="button"
        variant="destructive"
        size="icon"
        hapticsEnabled={hapticsEnabled}
        aria-label={`Close ${activePanelLabel} panel`}
        onClick={() => closeNonmodalPanel(true)}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  )
  // Match focus order to the Clock side sheet's visual rows without changing
  // the approved header layout for bottom docks or the Visual panel.
  const closeClockSideSheetBeforeCenterControls =
    nonmodalPanel === "clock" && nonmodalPanelUsesSideSheet

  if (!portalTarget) {
    return null
  }

  return createPortal((
    <div
      className={[
        styles.root,
        chromeVisibility === "faded" ? styles.rootFaded : "",
        chromeVisibility === "hidden" ? styles.rootHidden : "",
      ].filter(Boolean).join(" ")}
      style={rootStyle}
      data-chimer-control="true"
      data-immersive-shell
    >
      <span ref={secondaryInsetProbeRef} className={styles.secondaryInsetProbe} aria-hidden="true" />
      <span
        ref={dockInsetProbeRef}
        className={styles.dockInsetProbe}
        aria-hidden="true"
        data-immersive-inset-probe
      />
      <TooltipProvider delayDuration={180}>
        <div
          ref={toolbarRef}
          className={styles.toolbar}
          role="group"
          aria-label="Immersive display controls"
          data-toolbar-fits-visual-viewport={toolbarFitsVisualViewport}
        >
          {PANEL_CONTROLS.map(({ id, label, icon: Icon }) => {
            const isActive = activePanel === id
            const panelId = `immersive-${id}-panel`
            return (
              <Tooltip key={id}>
                <TooltipTrigger asChild>
                  <button
                    ref={(node) => {
                      toolbarButtonRefs.current[id] = node
                    }}
                    type="button"
                    className={[
                      styles.toolbarButton,
                      toolbarButtonClassName,
                      isActive ? toolbarButtonActiveClassName : "",
                      id === "visual" && visualHintMessage ? styles.visualHintActive : "",
                    ].filter(Boolean).join(" ")}
                    aria-label={label}
                    aria-expanded={isActive}
                    aria-controls={panelId}
                    aria-describedby={id === "visual" && visualHintMessage ? visualHintId : undefined}
                    onFocus={(event) => {
                      // At high zoom the toolbar is horizontally scrollable; expose the
                      // complete focus outline instead of leaving a partly clipped button.
                      event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })
                    }}
                    onClick={() => {
                      triggerHapticFeedback(hapticsEnabled)
                      requestActivePanelChange(isActive ? null : id)
                    }}
                  >
                    <Icon className={styles.toolbarIcon} aria-hidden="true" />
                    <span className={styles.toolbarLabel}>{label}</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">{label}</TooltipContent>
              </Tooltip>
            )
          })}
          {visualHintMessage ? (
            <div
              id={visualHintId}
              className={styles.visualHint}
              role="status"
              aria-label={visualHintMessage}
              data-visual-hint
            >
              {visualHintMessage}
            </div>
          ) : null}
        </div>
      </TooltipProvider>

      {nonmodalPanel ? (
        <div
          ref={dockRef}
          id={`immersive-${nonmodalPanel}-panel`}
          className={styles.dock}
          role="dialog"
          aria-modal="false"
          aria-label={`${activePanelLabel} controls`}
          data-immersive-panel={nonmodalPanel}
          data-immersive-dock={placement.edge}
          data-immersive-layout={nonmodalPanelUsesSideSheet ? "side" : "dock"}
        >
          <div className={styles.dockHeader} data-immersive-dock-header>
            <h2>{activeHeaderTitle}</h2>
            {activeHeaderAction ? (
              <div className={styles.dockHeaderAction}>{activeHeaderAction}</div>
            ) : null}
            {closeClockSideSheetBeforeCenterControls ? dockHeaderCloseControl : null}
            {activeHeaderCenterAction ? (
              <div className={styles.dockHeaderCenterAction}>{activeHeaderCenterAction}</div>
            ) : null}
            {!closeClockSideSheetBeforeCenterControls ? dockHeaderCloseControl : null}
          </div>
          <div className={styles.dockScroller} data-immersive-dock-scroller>
            {nonmodalPanel === "clock" ? clockContent : visualContent}
          </div>
        </div>
      ) : null}

      <DialogPrimitive.Root
        open={activePanel === "background"}
        onOpenChange={(open) => {
          if (!open) {
            onActivePanelChange(null)
          }
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className={styles.backgroundOverlay} />
          <DialogPrimitive.Content
            id="immersive-background-panel"
            className={styles.backgroundPanel}
            aria-describedby={undefined}
            data-immersive-panel="background"
            onCloseAutoFocus={handleBackgroundCloseAutoFocus}
          >
            <div className={styles.backgroundHeader}>
              <DialogPrimitive.Title className={styles.backgroundHeaderTitle}>Background</DialogPrimitive.Title>
              <div className={styles.backgroundHeaderFilters}>{backgroundHeaderContent}</div>
              <DialogPrimitive.Close asChild>
                <Button
                  type="button"
                  variant="destructive"
                  size="icon"
                  hapticsEnabled={hapticsEnabled}
                  aria-label="Close Background panel"
                  title="Close Background panel"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </DialogPrimitive.Close>
            </div>
            {backgroundUnavailableMessage ? (
              <p className={styles.unavailableMessage} role="status">{backgroundUnavailableMessage}</p>
            ) : null}
            {backgroundCompatibility}
            <BackgroundCommerceCart variant="compact" />
            <div className={styles.backgroundScroller} data-background-scroller>{backgroundContent}</div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  ), portalTarget)
}
