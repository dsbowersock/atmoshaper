"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { getClockTrialBackground, type BackgroundDefinition } from "@/components/backgrounds/backgroundRegistry"
import { CLOCK_TRIAL_DIALOG_CLASS, useClockBackgroundTrial } from "@/components/backgrounds/use-clock-background-trial"
import { ClockBackgroundPurchaseNotice } from "@/components/backgrounds/ClockBackgroundCompatibility"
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
  const acquisitionOpen = open && !confirmingCredit
  const creditOpen = open && confirmingCredit
  const { background: activeTrial, attachDialog, end: endTrial, start: startTrial } = useClockBackgroundTrial(acquisitionOpen, onClockTrialEnd)
  const purchasesAvailable = backgroundPurchasesAvailable === true
  const snapshot = state.snapshot
  const creditBalance = snapshot?.creditBalance
  const canUseCredit = signedIn && typeof creditBalance === "number" && creditBalance > 0
  const owned = Boolean(background && snapshot?.ownerships.some((ownership) => (
    ownership.backgroundId === background.id && ownership.status === "active"
  )))
  const inCart = Boolean(background && snapshot?.cart.items.some((item) => (
    item.productKey === background.id
  )))

  const endCreditTrial = useCallback(() => {
    if (!owned) return
    // Ownership arrived during a temporary preview. Return to the Clock
    // without selecting the acquired background or offering to spend a credit.
    setConfirmingCredit(false)
    onOpenChange(false)
    onClockTrialEnd?.()
  }, [onClockTrialEnd, onOpenChange, owned])
  const creditTrial = useClockBackgroundTrial(creditOpen, endCreditTrial)

  useEffect(() => {
    if (open) setErrorMessage("")
  }, [background, open])

  useEffect(() => {
    if (activeTrial || creditTrial.background) return
    if (!open || !owned || !background) return
    setConfirmingCredit(false)
    onOpenChange(false)
    onAcquired(background)
  }, [background, onAcquired, onOpenChange, open, owned, activeTrial, creditTrial.background])

  if (!background) return null
  const adding = state.pendingAction?.action === "add-to-cart"
  const trialOption = onClockTrialEnd && clockTrialEligible && pathname === "/clock" && mode === "locked" && !owned
    ? getClockTrialBackground(background.id)
    : undefined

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
      <Dialog open={acquisitionOpen} onOpenChange={activeTrial ? endTrial : onOpenChange}>
        <DialogContent
          ref={attachDialog}
          reserveMusicRail={!activeTrial}
          overlayClassName="z-[10040]"
          className={activeTrial ? CLOCK_TRIAL_DIALOG_CLASS : "z-[10041] max-h-[min(88dvh,48rem)] overflow-y-auto"}
        >
          {activeTrial ? <ClockBackgroundTrialScene background={activeTrial} onEnd={endTrial} /> : (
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
              <ClockBackgroundPurchaseNotice
                backgrounds={[background]}
                canTry={Boolean(trialOption)}
                continuation={mode === "locked" || purchasesAvailable || canUseCredit
                  ? "You can still unlock this background for another device."
                  : undefined}
              />
              <div className="grid gap-3">
                {trialOption ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={adding}
                    onClick={(event) => startTrial(trialOption, event)}
                  >
                    Try fullscreen preview
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canUseCredit}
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
        open={creditOpen}
        clockTrialBackground={trialOption}
        trial={creditTrial}
        onOpenChange={setConfirmingCredit}
        onAcquired={onAcquired}
      />
    </>
  )
}
