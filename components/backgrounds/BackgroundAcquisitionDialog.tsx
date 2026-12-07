"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { getClockTrialBackground, type BackgroundDefinition } from "@/components/backgrounds/backgroundRegistry"
import { ClockBackgroundTrialScene } from "@/components/backgrounds/ClockBackgroundTrialScene"
import { BackgroundCreditConfirmationDialog } from "@/components/backgrounds/BackgroundCreditConfirmationDialog"
import { useBackgroundCommerce } from "@/components/backgrounds/BackgroundCommerceProvider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export type BackgroundAcquisitionMode = "locked" | "keep-permanently"

/** Maps only known first-party visualizer routes, preventing user-controlled redirects. */
function safeReturnPath(pathname: string) {
  if (pathname.startsWith("/clock")) return "/clock?panel=background"
  if (pathname.startsWith("/music")) return "/music?visualizer=background"
  return "/chimer?panel=background"
}

/** Presents credit, purchase, and membership choices for a locked or temporary background. */
export function BackgroundAcquisitionDialog({
  background,
  mode,
  open,
  onOpenChange,
  onAcquired,
  onClockTrialEnd,
  clockTrialEligible = false,
}: {
  background: BackgroundDefinition | null
  mode: BackgroundAcquisitionMode
  open: boolean
  onOpenChange: (open: boolean) => void
  onAcquired: (background: BackgroundDefinition) => void
  onClockTrialEnd?: () => void
  clockTrialEligible?: boolean
}) {
  const pathname = usePathname() ?? "/chimer"
  const { state, addToCart, signedIn, backgroundPurchasesAvailable } = useBackgroundCommerce()
  const [confirmingCredit, setConfirmingCredit] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [trialActive, setTrialActive] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const fullscreenAttempt = useRef<{ element: HTMLDivElement; entered: boolean } | null>(null)
  const purchasesAvailable = backgroundPurchasesAvailable === true
  const snapshot = state.snapshot
  const creditBalance = snapshot?.creditBalance
  const owned = Boolean(background && snapshot?.ownerships.some((ownership) => (
    ownership.backgroundId === background.id && ownership.status === "active"
  )))
  const inCart = Boolean(background && snapshot?.cart.items.some((item) => (
    item.productKey === background.id
  )))

  const releaseTrialFullscreen = useCallback(() => {
    const attempt = fullscreenAttempt.current
    fullscreenAttempt.current = null
    if (attempt && document.fullscreenElement === attempt.element) {
      void document.exitFullscreen().catch(() => {})
    }
  }, [])

  const endTrial = useCallback(() => {
    releaseTrialFullscreen()
    setTrialActive(false)
    onClockTrialEnd?.()
  }, [onClockTrialEnd, releaseTrialFullscreen])

  useEffect(() => {
    if (!onClockTrialEnd) return

    const handleFullscreenChange = () => {
      const attempt = fullscreenAttempt.current
      if (!attempt) return
      if (document.fullscreenElement === attempt.element) {
        attempt.entered = true
      } else if (attempt.entered) {
        endTrial()
      }
    }
    document.addEventListener("fullscreenchange", handleFullscreenChange)
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange)
  }, [endTrial, onClockTrialEnd])

  useEffect(() => releaseTrialFullscreen, [releaseTrialFullscreen])

  useEffect(() => {
    if (open) setErrorMessage("")
  }, [background, open])

  useEffect(() => {
    if (trialActive) return
    if (!open || !owned || !background) return
    setConfirmingCredit(false)
    onOpenChange(false)
    onAcquired(background)
  }, [background, onAcquired, onOpenChange, open, owned, trialActive])

  if (!background) return null
  const adding = state.pendingAction?.action === "add-to-cart"
  const canTry = Boolean(onClockTrialEnd && clockTrialEligible && pathname === "/clock" && mode === "locked" && !owned
    && getClockTrialBackground(background.id))

  const startTrial = () => {
    if (!canTry) return
    setTrialActive(true)
    const element = dialogRef.current
    if (!element?.requestFullscreen) return

    // Request fullscreen in this click's activation. The viewport-filling
    // dialog also works when the browser declines native fullscreen.
    const attempt = { element, entered: false }
    fullscreenAttempt.current = attempt
    void element.requestFullscreen().then(() => {
      if (fullscreenAttempt.current !== attempt && document.fullscreenElement === element) {
        void document.exitFullscreen().catch(() => {})
      }
    }).catch(() => {})
  }

  const buy = async () => {
    if (!purchasesAvailable) return
    setErrorMessage("")
    try {
      if (!inCart) await addToCart(background.id)
      onOpenChange(false)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "This background could not be added. Try again.")
    }
  }

  const returnTo = safeReturnPath(pathname)
  const membershipDestination = `/account?tab=membership&returnTo=${encodeURIComponent(returnTo)}`
  const membershipHref = signedIn
    ? membershipDestination
    : `/login?callbackUrl=${encodeURIComponent(membershipDestination)}`

  // Keep-permanently converts active membership access through a non-swappable
  // credit or fixed $1 purchase; locked mode presents the initial access choices.
  return (
    <>
      <Dialog open={open && !confirmingCredit} onOpenChange={trialActive ? endTrial : onOpenChange}>
        <DialogContent
          ref={dialogRef}
          reserveMusicRail={!trialActive}
          overlayClassName="z-[10040]"
          className={trialActive
            ? "inset-0 z-[10041] h-dvh max-w-none translate-x-0 translate-y-0 border-0 p-0 sm:rounded-none data-[state=open]:animate-none data-[state=closed]:animate-none [&>button:last-child]:hidden"
            : "z-[10041]"}
        >
          {trialActive ? <ClockBackgroundTrialScene background={background} onEnd={endTrial} /> : (
            <>
              <DialogHeader>
                <DialogTitle>{mode === "keep-permanently" ? `Keep ${background.label} permanently` : `Unlock ${background.label}`}</DialogTitle>
                <DialogDescription>
                  <span className="mb-2 block text-foreground">{background.visualDescriptor}</span>
                  {mode === "keep-permanently"
                    ? purchasesAvailable
                      ? "Your membership includes this background while it is active. Buy it for $1 or use a background credit to keep it on your account even if you later cancel."
                      : "Your membership includes this background while it is active. Use a background credit to keep it on your account even if you later cancel."
                    : "Choose how you want to access this premium background."}
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-3">
                {canTry ? (
                  <Button type="button" variant="outline" onClick={startTrial}>Try fullscreen preview</Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  disabled={!signedIn || typeof creditBalance !== "number" || creditBalance === 0}
                  onClick={() => setConfirmingCredit(true)}
                >
                  Use free credit
                </Button>
                {!signedIn ? (
                  <p className="-mt-2 text-xs text-muted-foreground">
                    {purchasesAvailable
                      ? "Sign in at checkout to use account credits. You can still add this background to your cart now."
                      : "Sign in to use account credits."}
                  </p>
                ) : typeof creditBalance !== "number" ? (
                  <p className="-mt-2 text-xs text-muted-foreground" role="status">
                    Checking available credits...
                  </p>
                ) : creditBalance === 0 ? (
                  <p className="-mt-2 text-xs text-muted-foreground">
                    {!purchasesAvailable
                      ? "You have 0 credits."
                      : mode === "keep-permanently"
                        ? "You have 0 credits. Buy this background for $1 to keep it permanently."
                        : "You have 0 credits. Purchase this background or unlock the premium collection."}
                  </p>
                ) : (
                  <p className="-mt-2 text-xs text-muted-foreground">
                    {creditBalance} {creditBalance === 1 ? "credit" : "credits"} available.
                  </p>
                )}
                <Button
                  type="button"
                  disabled={!purchasesAvailable || adding || inCart}
                  className={!purchasesAvailable ? "disabled:pointer-events-auto disabled:cursor-not-allowed" : undefined}
                  onClick={() => void buy()}
                >
                  {mode === "keep-permanently" ? "Buy permanently for $1" : "Buy for $1"}
                </Button>
                {mode === "locked" ? (
                  <Button asChild variant="secondary">
                    <Link href={membershipHref} onClick={() => onOpenChange(false)}>
                      Unlock all
                    </Link>
                  </Button>
                ) : null}
              </div>
              {!purchasesAvailable ? <p role="status" className="text-sm text-muted-foreground">Background purchases are temporarily unavailable.</p> : null}
              {inCart ? (
                <p role="status" className="text-sm text-muted-foreground">
                  This background is already in your account cart.
                </p>
              ) : null}
              {errorMessage ? <p role="alert" className="text-sm text-destructive">{errorMessage}</p> : null}
            </>
          )}
        </DialogContent>
      </Dialog>
      <BackgroundCreditConfirmationDialog
        background={background}
        open={confirmingCredit}
        onOpenChange={setConfirmingCredit}
        onAcquired={onAcquired}
      />
    </>
  )
}
