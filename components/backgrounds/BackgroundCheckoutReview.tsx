"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { useBackgroundCommerce } from "@/components/backgrounds/BackgroundCommerceProvider"
import { getClockTrialBackground } from "@/components/backgrounds/backgroundRegistry"
import { CLOCK_TRIAL_DIALOG_CLASS, useClockBackgroundTrial } from "@/components/backgrounds/use-clock-background-trial"
import { useClockBackgroundTrialFaceAvailable } from "@/components/backgrounds/ClockBackgroundTrialFace"
import { ClockBackgroundPurchaseNotice } from "@/components/backgrounds/ClockBackgroundCompatibility"
import { ClockBackgroundTrialScene } from "@/components/backgrounds/ClockBackgroundTrialScene"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { formatCommerceAmount } from "@/lib/background-commerce-client.js"
import { reviewedBackgroundCartScope } from "@/lib/commerce/reviewed-cart-scope"
import type { BackgroundCollectionOffer } from "@/lib/commerce/background-collection"
import {
  legalDocumentAcceptanceId,
  requiredLegalDocumentsForEvent,
} from "@/lib/legal-documents.js"

export const BACKGROUND_CHECKOUT_RETURN_STORAGE_KEY = "massagelab-background-checkout-return-v1"

/**
 * Maps the current visualizer to its checkout return route and accepts Music
 * return targets only when they are root-relative and cannot be protocol-relative.
 */
function currentBackgroundReturnPath(
  pathname: string,
  source: string | null,
  returnTo: string | null,
) {
  if (pathname.startsWith("/clock")) return "/clock?panel=background"
  if (source === "music" || pathname.startsWith("/music")) {
    const safeReturn = returnTo?.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/music"
    return `/chimer?source=music&panel=background&returnTo=${encodeURIComponent(safeReturn)}`
  }
  return "/chimer?panel=background"
}

export function BackgroundCheckoutReview({
  open,
  onOpenChange,
  collectionOffer,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  collectionOffer?: BackgroundCollectionOffer
}) {
  const pathname = usePathname() ?? "/chimer"
  const searchParams = useSearchParams()
  const { state, startCheckout, refresh, backgroundPurchasesAvailable } = useBackgroundCommerce()
  const [acceptedPurchaseScope, setAcceptedPurchaseScope] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const focusedTrialButton = useRef<HTMLButtonElement | null>(null)
  const reviewTitle = useRef<HTMLHeadingElement | null>(null)
  const documents = useMemo(
    () => requiredLegalDocumentsForEvent("digital-purchase"),
    [],
  )
  const purchasesAvailable = backgroundPurchasesAvailable === true
  const source = searchParams.get("source")
  const isClockReview = pathname === "/clock" && source !== "music"
  const liveCart = state.snapshot?.cart
  const reservation = isClockReview && !collectionOffer && !liveCart?.reservedOrder?.collectionOfferRevision
    ? liveCart?.reservedOrder : null
  // A live cart can gain items after a separate browser reserved the frozen order.
  const cart = reservation ? reservation.reviewedCart : liveCart
  const canSubmit = collectionOffer
    ? collectionOffer.revision === state.snapshot?.collectionOffer?.revision
    : Boolean(cart?.items.length)
  // A fullscreen trial can hide the review while the account cart refreshes.
  // Consent applies to the items and subtotal the buyer actually reviewed.
  const cartScope = cart ? reviewedBackgroundCartScope(cart, reservation?.orderId) : null
  const purchaseScope = collectionOffer ? JSON.stringify(["collection", collectionOffer.revision]) : cartScope
  const consentAccepted = purchaseScope !== null && acceptedPurchaseScope === purchaseScope
  const reviewedCartScope = isClockReview && !collectionOffer ? cartScope : null
  const returnPath = currentBackgroundReturnPath(pathname, source, searchParams.get("returnTo"))
  const hasClockFace = useClockBackgroundTrialFaceAvailable(open)
  const clockTrialAvailable = isClockReview && hasClockFace
  const { background: activeTrial, attachDialog, end: endTrial, start: startTrial } =
    useClockBackgroundTrial(open && clockTrialAvailable)

  useEffect(() => {
    setAcceptedPurchaseScope(null)
  }, [open, purchaseScope])

  useEffect(() => {
    if (!open) return
    setSubmitting(false)
    setErrorMessage("")
  }, [open])

  useLayoutEffect(() => {
    const button = focusedTrialButton.current
    if (!open || activeTrial) {
      focusedTrialButton.current = null
    } else if (button && !button.isConnected) {
      // A slower cart refresh may remove the button after trial focus was restored.
      focusedTrialButton.current = null
      if (document.activeElement === document.body) reviewTitle.current?.focus()
    }
  }, [activeTrial, cartScope, open])

  const submit = async () => {
    if (!purchasesAvailable || submitting) return
    if (!consentAccepted || !canSubmit) return
    setSubmitting(true)
    setErrorMessage("")
    try {
      const returnIntent = {
        returnPath,
        backgroundIds: collectionOffer
          ? collectionOffer.backgrounds.map(({ id }) => id)
          : cart?.items.map((item) => item.productKey) ?? [],
      }
      sessionStorage.setItem(BACKGROUND_CHECKOUT_RETURN_STORAGE_KEY, JSON.stringify(returnIntent))
      await startCheckout({
        acceptedLegalDocuments: documents.map(legalDocumentAcceptanceId),
        combinedConsentAccepted: consentAccepted,
        purchaseCountry: "US",
        returnPath,
        ...(collectionOffer ? { collectionOfferRevision: collectionOffer.revision } : {}),
        ...(reviewedCartScope ? { reviewedCartScope } : {}),
      }, (orderId) => {
        try {
          sessionStorage.setItem(BACKGROUND_CHECKOUT_RETURN_STORAGE_KEY, JSON.stringify({ ...returnIntent, orderId }))
        } catch {
          // Checkout can still return using the order's server-stored path.
        }
      })
    } catch (error) {
      setSubmitting(false)
      setErrorMessage(error instanceof Error ? error.message : "Checkout could not be opened. Your account cart is unchanged.")
      const cartChanged = reviewedCartScope && error instanceof Error && "code" in error
        && error.code === "STALE_CONCURRENCY"
      if (cartChanged) setAcceptedPurchaseScope(null)
      if (collectionOffer || cartChanged) void refresh().catch(() => undefined)
    }
  }

  const reviewedBackgrounds = collectionOffer?.backgrounds
    ?? cart?.items.map(({ productKey, displayName }) => ({ id: productKey, label: displayName }))
    ?? []
  const renderTrialButton = (backgroundId: string, label: string) => {
    const background = clockTrialAvailable ? getClockTrialBackground(backgroundId) : undefined
    return background ? (
      <Button type="button" variant="outline" size="sm" disabled={submitting}
        aria-label={`Try ${label} fullscreen preview`}
        data-clock-trial-start={backgroundId}
        onClick={(event) => startTrial(background, event)}
      >Try fullscreen preview</Button>
    ) : null
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => {
      if (activeTrial) endTrial()
      else if (!submitting) onOpenChange(nextOpen)
    }}>
      <DialogContent
        ref={attachDialog}
        reserveMusicRail={!activeTrial}
        onFocusCapture={(event) => {
          const target = event.target
          focusedTrialButton.current = target instanceof HTMLButtonElement
            && target.hasAttribute("data-clock-trial-start") ? target : null
        }}
        overlayClassName="z-[10040]"
        className={activeTrial
          ? CLOCK_TRIAL_DIALOG_CLASS
          : "z-[10041] max-h-[min(88dvh,48rem)] overflow-y-auto"}
      >
        {activeTrial ? <ClockBackgroundTrialScene background={activeTrial} onEnd={endTrial} /> : <>
        <DialogHeader>
          <DialogTitle ref={reviewTitle} tabIndex={-1} data-clock-trial-return>
            {collectionOffer ? "Review permanent background collection" : "Review checkout"}
          </DialogTitle>
          <DialogDescription>
            {collectionOffer
              ? "This one-time U.S. purchase covers the backgrounds listed below."
              : "Permanent digital backgrounds. Purchases are U.S. only in this release."}
          </DialogDescription>
        </DialogHeader>
        <ClockBackgroundPurchaseNotice
          backgrounds={reviewedBackgrounds}
          canTry={clockTrialAvailable && reviewedBackgrounds.some(({ id }) => Boolean(getClockTrialBackground(id)))}
          continuation={purchasesAvailable && canSubmit ? "You can still buy for another device." : undefined}
        />

        <ul className="grid gap-2" aria-label="Backgrounds in checkout">
          {collectionOffer ? collectionOffer.backgrounds.map(({ id, label }) => (
            <li key={id} className={clockTrialAvailable
              ? "flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-sm"
              : "rounded-md border p-3 text-sm"}>
              <span>{label}</span>
              {renderTrialButton(id, label)}
            </li>
          )) : cart?.items.map((item) => (
            <li key={item.productKey} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-sm">
              <span>{item.displayName}</span>
              <span>{formatCommerceAmount(item.unitAmount, item.currency)}</span>
              {renderTrialButton(item.productKey, item.displayName)}
            </li>
          ))}
        </ul>
        <div className="grid gap-1 text-sm">
          <div className="flex justify-between gap-3 font-semibold">
            <span>Subtotal</span>
            <span>{formatCommerceAmount(collectionOffer?.unitAmount ?? cart?.subtotalAmount ?? 0, cart?.currency)}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Applicable tax is calculated from your billing address at Stripe Checkout.
          </p>
        </div>

        <div className="grid gap-2 rounded-md border border-border/70 p-3 text-sm">
          <p className="font-medium">Current purchase documents</p>
          <ul className="list-disc space-y-1 pl-5">
            {documents.map((document) => (
              <li key={document.key}>
                <Link className="underline underline-offset-4" href={document.route} target="_blank">
                  {document.key === "digital-purchases-refunds"
                    ? "Digital Purchases & Refund Policy"
                    : document.shortLabel}
                </Link>
                {" "}<span className="text-muted-foreground">({document.version})</span>
              </li>
            ))}
          </ul>
        </div>

        <label className="flex items-start gap-3 rounded-md border border-primary/40 p-3 text-sm">
          <input
            type="checkbox"
            checked={consentAccepted}
            onChange={(event) => setAcceptedPurchaseScope(event.target.checked ? purchaseScope : null)}
            className="mt-0.5 size-4"
          />
          <span>
            I accept the current Digital Purchases & Refund Policy and final-sale
            terms, expressly request immediate digital delivery, and acknowledge
            that fulfillment begins immediately.
          </span>
        </label>

        <p className="text-xs leading-5 text-muted-foreground">
          Lawful exceptions remain available for duplicate charges, unauthorized
          purchases, non-delivery, and unresolved material defects through the
          policy and support process.
        </p>
        {!purchasesAvailable ? <p role="status" className="text-sm text-muted-foreground">Background purchases are temporarily unavailable.</p> : null}
        {reservation && !cart ? (
          <p role="status" className="text-sm text-muted-foreground">Return to the account cart and refresh it to review this reservation.</p>
        ) : null}
        {collectionOffer && !canSubmit ? (
          <p role="status" className="text-sm text-muted-foreground">The collection offer changed. Reopen the review to see the current offer.</p>
        ) : null}
        {errorMessage ? <p role="alert" className="text-sm text-destructive">{errorMessage}</p> : null}

        <DialogFooter>
          <Button type="button" variant="outline" disabled={submitting} onClick={() => onOpenChange(false)}>
            Back to cart
          </Button>
          <Button
            type="button"
            disabled={!purchasesAvailable || !consentAccepted || submitting || !canSubmit}
            className={!purchasesAvailable ? "disabled:pointer-events-auto disabled:cursor-not-allowed" : undefined}
            onClick={() => void submit()}
          >
            {submitting ? "Opening secure Checkout..." : "Continue to Checkout"}
          </Button>
        </DialogFooter>
        </>}
      </DialogContent>
    </Dialog>
  )
}
