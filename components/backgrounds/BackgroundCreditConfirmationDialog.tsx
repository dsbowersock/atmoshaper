"use client"

import { useEffect, useRef, useState } from "react"
import type { BackgroundDefinition } from "@/components/backgrounds/backgroundRegistry"
import { BackgroundCommerceClientError, useBackgroundCommerce } from "@/components/backgrounds/BackgroundCommerceProvider"
import { CLOCK_TRIAL_DIALOG_CLASS, type useClockBackgroundTrial } from "@/components/backgrounds/use-clock-background-trial"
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

function isExhaustedCreditError(error: Error | null) {
  return error instanceof BackgroundCommerceClientError && error.code === "NO_CREDITS_REMAINING"
}

/**
 * Requires explicit consent before spending a credit because the resulting
 * background ownership is permanent and cannot be swapped.
 */
export function BackgroundCreditConfirmationDialog({
  background,
  open,
  onOpenChange,
  onAcquired,
  clockTrialBackground,
  trial,
}: {
  background: BackgroundDefinition | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onAcquired: (background: BackgroundDefinition) => void
  clockTrialBackground?: BackgroundDefinition
  trial: ReturnType<typeof useClockBackgroundTrial>
}) {
  const { state, signedIn, redeemCredit } = useBackgroundCommerce()
  const [confirmed, setConfirmed] = useState(false)
  const [redemptionError, setRedemptionError] = useState<Error | null>(null)
  const idempotencyKey = useRef("")
  const { background: activeTrial, attachDialog, end: endTrial, start: startTrial } = trial

  useEffect(() => {
    if (!open || !background) return
    setConfirmed(false)
    setRedemptionError(null)
    idempotencyKey.current = crypto.randomUUID()
  }, [background, open])

  const creditBalance = state.snapshot?.creditBalance
  const canUseCredit = signedIn && typeof creditBalance === "number" && creditBalance > 0
  const errorMessage = canUseCredit && isExhaustedCreditError(redemptionError) ? undefined : redemptionError?.message

  useEffect(() => {
    // A successful account refresh can restore eligibility without closing the dialog.
    if (canUseCredit) setRedemptionError(error => isExhaustedCreditError(error) ? null : error)
  }, [canUseCredit])

  if (!background) return null
  const pending = state.pendingAction?.action === "redeem-credit"

  const submit = async () => {
    if (!confirmed || !canUseCredit || pending || !idempotencyKey.current) return
    setRedemptionError(null)
    try {
      await redeemCredit(background.id, idempotencyKey.current)
      onOpenChange(false)
      onAcquired(background)
    } catch (error) {
      setRedemptionError(error instanceof Error ? error : new Error("Credit redemption failed. Try again."))
    }
  }

  return (
    <Dialog open={open} onOpenChange={activeTrial ? endTrial : onOpenChange}>
      <DialogContent
        ref={attachDialog}
        reserveMusicRail={!activeTrial}
        overlayClassName="z-[10040]"
        className={activeTrial ? CLOCK_TRIAL_DIALOG_CLASS : "z-[10041] max-h-[min(88dvh,48rem)] overflow-y-auto"}
      >
        {activeTrial ? <ClockBackgroundTrialScene background={activeTrial} onEnd={endTrial} /> : <>
        <DialogHeader>
          <DialogTitle>Keep {background.label} permanently</DialogTitle>
          <DialogDescription>
            <span className="mb-2 block text-foreground">{background.visualDescriptor}</span>
            {background.label} becomes permanently owned, one free credit is spent,
            and this choice cannot be swapped for another background.
          </DialogDescription>
        </DialogHeader>
        <ClockBackgroundPurchaseNotice
          backgrounds={[background]}
          canTry={Boolean(clockTrialBackground)}
          continuation={canUseCredit ? "You can still use a credit for another device." : undefined}
        />
        {clockTrialBackground && (
          <Button type="button" variant="outline" disabled={pending}
            data-clock-trial-start={clockTrialBackground.id}
            onClick={(event) => startTrial(clockTrialBackground, event)}
          >Try fullscreen preview</Button>
        )}
        <label className="flex items-start gap-3 rounded-md border border-border/70 p-3 text-sm">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={!canUseCredit || pending}
            onChange={(event) => setConfirmed(event.target.checked)}
            className="mt-0.5 size-4"
          />
          <span>I understand this permanent, non-swappable credit choice.</span>
        </label>
        {errorMessage ? (
          <p role="alert" className="text-sm text-destructive">{errorMessage}</p>
        ) : creditBalance === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">No purchase credits remain.</p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Go back
          </Button>
          <Button
            type="button"
            disabled={!confirmed || !canUseCredit || pending}
            onClick={() => void submit()}
          >
            {pending ? "Using credit..." : "Use credit"}
          </Button>
        </DialogFooter>
        </>}
      </DialogContent>
    </Dialog>
  )
}
