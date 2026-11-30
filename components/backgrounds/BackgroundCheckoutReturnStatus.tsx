"use client"

import { useEffect, useState } from "react"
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
  orderId: string | null
}

type CheckoutReturn = {
  returnPath: string | null
  status: string
  accessReady: boolean
  accessIssue: string | null
}

const MAX_AUTOMATIC_CHECKS = 6

/** Accepts only a same-origin Clock or Chimer destination. */
function safeReturnPath(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null
  try {
    const url = new URL(value, window.location.origin)
    if (url.origin !== window.location.origin || !/^\/(clock|chimer)(\/|$)/.test(url.pathname)) return null
    return `${url.pathname}${url.search}`
  } catch {
    return null
  }
}

function readStoredReturn(): StoredCheckoutReturn | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(BACKGROUND_CHECKOUT_RETURN_STORAGE_KEY) ?? "null")
    if (!value || typeof value !== "object" || Array.isArray(value)) return null
    const returnPath = safeReturnPath(value.returnPath)
    if (!returnPath) return null
    return {
      returnPath,
      orderId: typeof value.orderId === "string" ? value.orderId : null,
    }
  } catch {
    return null
  }
}

/** Only the verified owner’s exact order can attest a purchase return. */
async function readCheckoutReturn(orderId: string, signal: AbortSignal): Promise<CheckoutReturn | null> {
  const query = new URLSearchParams({ returnOrderId: orderId })
  const response = await fetch(`/api/background-commerce/state?${query}`, {
    credentials: "same-origin", cache: "no-store", signal, headers: { Accept: "application/json" },
  })
  if (!response.ok) return null
  const value = await response.json()
  if (typeof value?.status !== "string") return null
  return {
    status: value.status,
    returnPath: safeReturnPath(value.returnPath),
    accessReady: value.status === "PAID" && value.accessReady === true,
    accessIssue: typeof value.accessIssue === "string" ? value.accessIssue : null,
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
  const searchParams = useSearchParams()
  const result = searchParams.get("backgroundPurchase")
  const orderId = searchParams.get("orderId")
  if (result !== "success" && result !== "cancelled") return null
  if (result === "cancelled" && pathname !== "/account") return null
  // The app shell outlives navigation. Retry, dismissal and verified order
  // state all belong to a single callback and must be reset together.
  return <CheckoutReturnDialog key={JSON.stringify([result, orderId])} {...{ result, orderId, pathname }} />
}

function CheckoutReturnDialog({ result, orderId, pathname }: {
  result: "success" | "cancelled"
  orderId: string | null
  pathname: string
}) {
  const router = useRouter()
  const { ensureSnapshot, refresh } = useBackgroundCommerce()
  const [storedReturn, setStoredReturn] = useState<StoredCheckoutReturn | null>(null)
  const [returnedOrder, setReturnedOrder] = useState<CheckoutReturn | null>(null)
  const [checks, setChecks] = useState(0)
  const [checking, setChecking] = useState(Boolean(orderId))
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    setStoredReturn(readStoredReturn())
    if (!orderId) void ensureSnapshot()
  }, [ensureSnapshot, orderId])

  useEffect(() => {
    if (!orderId && checks === 0) return
    const controller = new AbortController()
    async function read() {
      try {
        if (orderId) {
          const order = await readCheckoutReturn(orderId, controller.signal)
          if (!controller.signal.aborted) setReturnedOrder(order)
        } else {
          await refresh()
        }
      } catch {
        if (!controller.signal.aborted) setReturnedOrder(null)
      } finally {
        if (!controller.signal.aborted) setChecking(false)
      }
    }
    void read()
    return () => controller.abort()
  }, [checks, orderId, refresh])

  const returnIntent = storedReturn?.orderId === orderId ? storedReturn : null
  const serverPath = returnedOrder?.returnPath
  const storedPath = returnIntent?.returnPath
  // The marker can restore rich panel options for the verified return path.
  // Its pre-checkout cart contents cannot attest what the server sold.
  const matchingStoredPath = serverPath && storedPath?.split("?")[0] === serverPath.split("?")[0] ? storedPath : null
  const resolvedReturnPath = orderId ? matchingStoredPath ?? serverPath : storedPath
  const fulfilled = returnedOrder?.accessReady === true
  const manualReview = returnedOrder?.status === "REVIEW_REQUIRED"
  const accessUnavailable = (returnedOrder?.status === "PAID" && !fulfilled)
    || returnedOrder?.status === "REFUNDED" || returnedOrder?.status === "PARTIALLY_REFUNDED"
  const stillProcessing = result === "success" && !fulfilled && !manualReview && !accessUnavailable

  function checkAgain() {
    setChecking(true)
    setChecks((value) => value + 1)
  }

  useEffect(() => {
    if (!stillProcessing || checking || checks >= MAX_AUTOMATIC_CHECKS) return
    const timer = window.setTimeout(checkAgain, checks === 0 ? 250 : 2000)
    return () => window.clearTimeout(timer)
  }, [checking, checks, stillProcessing])

  useEffect(() => {
    // Refresh the ordinary picker state on an already-open tool surface.
    if (fulfilled && pathname !== "/account") void refresh().catch(() => undefined)
  }, [fulfilled, pathname, refresh])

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

  const exceptionMessage = returnedOrder?.accessIssue === "REFUND_PENDING"
    ? "A background in this order has a refund pending."
    : returnedOrder?.accessIssue === "DISPUTE_SUSPENDED"
      ? "A background in this order is dispute suspended."
      : returnedOrder?.accessIssue === "RETIRED"
        ? "A retired background remains in your history and may include a replacement credit."
        : null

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
                : accessUnavailable ? "Purchase access unavailable"
                : "Confirming purchase..."}
          </DialogTitle>
          <DialogDescription>
            {result === "cancelled"
              ? "No purchase was completed. Your account cart remains available."
              : fulfilled
                ? "Server-confirmed permanent access is ready."
                : manualReview
                  ? "Payment needs manual review before access can be fulfilled."
                  : accessUnavailable ? "Permanent access is unavailable for at least one background in this order."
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
            <Button type="button" variant="outline" disabled={checking} onClick={checkAgain}>
              {checking ? "Checking..." : "Check again"}
            </Button>
          ) : null}
          {(manualReview || accessUnavailable || (stillProcessing && checks >= MAX_AUTOMATIC_CHECKS)) ? (
            <Button asChild>
              <Link href="/support?topic=purchase-background-access">Contact support</Link>
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
