"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { BACKGROUND_CHECKOUT_RETURN_STORAGE_KEY } from "@/components/backgrounds/BackgroundCheckoutReview"
import { useBackgroundCommerce } from "@/components/backgrounds/BackgroundCommerceProvider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

type StoredCheckoutReturn = {
  returnPath: string
  backgroundIds: string[]
  orderId: string | null
}

const MAX_AUTOMATIC_CHECKS = 6

/**
 * Parses checkout return intent and accepts only same-origin Clock or Chimer
 * paths; malformed or redirect-capable values fail closed.
 */
function readStoredReturn(): StoredCheckoutReturn | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(BACKGROUND_CHECKOUT_RETURN_STORAGE_KEY) ?? "null")
    if (!value || typeof value !== "object" || Array.isArray(value)) return null
    const returnPath = typeof value.returnPath === "string" ? value.returnPath : ""
    const backgroundIds: string[] = Array.isArray(value.backgroundIds)
      ? (value.backgroundIds as unknown[]).filter((id): id is string => typeof id === "string")
      : []
    const parsed = new URL(returnPath, window.location.origin)
    if (
      parsed.origin !== window.location.origin
      || (!parsed.pathname.startsWith("/clock") && !parsed.pathname.startsWith("/chimer"))
    ) {
      return null
    }
    return {
      returnPath: `${parsed.pathname}${parsed.search}`,
      backgroundIds: [...new Set(backgroundIds)],
      orderId: typeof value.orderId === "string" ? value.orderId : null,
    }
  } catch {
    return null
  }
}

function returnUrl(path: string, status: "success" | "cancelled", orderId: string | null) {
  const url = new URL(path, window.location.origin)
  url.searchParams.set("panel", "background")
  url.searchParams.set("backgroundPurchase", status)
  if (orderId) url.searchParams.set("orderId", orderId)
  return `${url.pathname}${url.search}`
}

export function BackgroundCheckoutReturnStatus() {
  const pathname = usePathname() ?? ""
  const router = useRouter()
  const searchParams = useSearchParams()
  const { state, ensureSnapshot, refresh } = useBackgroundCommerce()
  const result = searchParams.get("backgroundPurchase")
  const orderId = searchParams.get("orderId")
  const [storedReturn, setStoredReturn] = useState<StoredCheckoutReturn | null>()
  const [checks, setChecks] = useState(0)
  const [checking, setChecking] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (result !== "success" && result !== "cancelled") return
    setStoredReturn(readStoredReturn())
    void ensureSnapshot()
  }, [ensureSnapshot, result])

  const returnIntent = orderId && storedReturn?.orderId !== orderId ? null : storedReturn
  const expectedIds = returnIntent?.backgroundIds ?? []
  const returnedOrder = orderId
    ? state.snapshot?.recentOrders.find((order) => order.id === orderId)
    : null
  const resolvedReturnPath = storedReturn === undefined
    ? null
    : returnIntent?.returnPath ?? returnedOrder?.returnPath ?? null
  const ownsExpectedBackgrounds = expectedIds.length > 0
    && expectedIds.every((id) => state.snapshot?.ownedBackgroundIds.includes(id))
  // An older acquisition can satisfy the stored IDs while the returned order
  // is still pending. When the return identifies an order, require its paid state.
  const fulfilled = orderId
    ? returnedOrder?.status === "PAID" && (expectedIds.length === 0 || ownsExpectedBackgrounds)
    : ownsExpectedBackgrounds
  const manualReview = returnedOrder?.status === "REVIEW_REQUIRED"
  const stillProcessing = result === "success" && !fulfilled && !manualReview

  const checkAgain = useCallback(async () => {
    setChecking(true)
    try {
      await refresh()
    } catch {
      // The provider exposes refresh failures in shared state; retry timing must
      // still advance so a rejected refresh cannot stall this dialog forever.
    } finally {
      setChecks((value) => value + 1)
      setChecking(false)
    }
  }, [refresh])

  useEffect(() => {
    if (!stillProcessing || checks >= MAX_AUTOMATIC_CHECKS) return
    const timer = window.setTimeout(() => { void checkAgain() }, checks === 0 ? 250 : 2000)
    return () => window.clearTimeout(timer)
  }, [checkAgain, checks, stillProcessing])

  useEffect(() => {
    if (!resolvedReturnPath || pathname !== "/account") return
    if (result === "cancelled") {
      // Restored query contract: backgroundPurchase=cancelled.
      router.replace(returnUrl(resolvedReturnPath, "cancelled", orderId))
      return
    }
    if (result === "success" && fulfilled) {
      if (returnIntent) sessionStorage.removeItem(BACKGROUND_CHECKOUT_RETURN_STORAGE_KEY)
      router.replace(returnUrl(resolvedReturnPath, "success", orderId))
    }
  }, [fulfilled, orderId, pathname, resolvedReturnPath, result, returnIntent, router])

  const exceptionMessage = useMemo(() => {
    const statuses = new Set(state.snapshot?.ownerships.map((ownership) => ownership.status) ?? [])
    if (statuses.has("refund_pending")) return "A background has a refund pending; only that access is paused while it is reviewed."
    if (statuses.has("dispute_suspended")) return "A background is dispute suspended; your account and other access remain available."
    if (statuses.has("retired")) return "A retired background remains in your history and may include a replacement credit."
    return null
  }, [state.snapshot?.ownerships])

  if (result !== "success" && result !== "cancelled") return null
  if (result === "cancelled" && pathname !== "/account") return null

  return (
    <Dialog
      open={!dismissed}
      onOpenChange={(open) => {
        if (!open && (!stillProcessing || checks >= MAX_AUTOMATIC_CHECKS)) setDismissed(true)
      }}
    >
      <DialogContent
        overlayClassName="z-[10040]"
        className="z-[10041]"
        onEscapeKeyDown={(event) => {
          if (stillProcessing && checks < MAX_AUTOMATIC_CHECKS) event.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {result === "cancelled"
              ? "Returning to your cart..."
              : fulfilled
                ? "Purchase confirmed"
                : "Confirming purchase..."}
          </DialogTitle>
          <DialogDescription>
            {result === "cancelled"
              ? "No purchase was completed. Your account cart remains available."
              : fulfilled
                ? "Server-confirmed permanent access is ready."
                : manualReview
                  ? "Payment needs manual review before access can be fulfilled."
                  : "Your payment is still processing. Access appears only after server confirmation."}
          </DialogDescription>
        </DialogHeader>

        {exceptionMessage ? <p className="text-sm text-muted-foreground">{exceptionMessage}</p> : null}
        {stillProcessing && checks >= MAX_AUTOMATIC_CHECKS ? (
          <p className="text-sm text-muted-foreground">
            This is taking longer than expected. Your selected visual has not changed.
          </p>
        ) : null}

        <DialogFooter>
          {stillProcessing ? (
            <Button type="button" variant="outline" disabled={checking} onClick={() => void checkAgain()}>
              {checking ? "Checking..." : "Check again"}
            </Button>
          ) : null}
          {(manualReview || (stillProcessing && checks >= MAX_AUTOMATIC_CHECKS)) ? (
            <Button asChild>
              <Link href="/support?topic=purchase-background-access">Contact support</Link>
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
