"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ShoppingCart, Trash2 } from "lucide-react"
import { usePathname, useSearchParams } from "next/navigation"
import { BackgroundCheckoutReview } from "@/components/backgrounds/BackgroundCheckoutReview"
import { useBackgroundCommerce } from "@/components/backgrounds/BackgroundCommerceProvider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  BACKGROUND_CART_AUTH_RETURN_PARAM,
  buildBackgroundCartAuthReturnPath,
  formatCommerceAmount,
} from "@/lib/background-commerce-client.js"
import { PUBLIC_PRODUCT_IDENTITY } from "@/lib/public-product-identity"
import type { BackgroundCollectionOffer } from "@/lib/commerce/background-collection"
import { cn } from "@/lib/utils"

const NOTICE_COPY: Record<string, string> = {
  OWNED_ITEM_REMOVED: "An item you now own was removed automatically.",
  FREE_ITEM_REMOVED: "A background that became free was removed automatically.",
  RETIRED_ITEM_REMOVED: "A retired background was removed automatically.",
  UNAVAILABLE_ITEM_REMOVED: "An unavailable background was removed automatically.",
}

function CartContents({
  compact,
  onReviewCheckout,
  pathname,
  search,
  signedIn,
}: {
  compact: boolean
  onReviewCheckout?: (collectionOffer?: BackgroundCollectionOffer) => void
  pathname: string
  search: string
  signedIn: boolean
}) {
  const { state, removeFromCart, cancelReservation, startCheckout, backgroundPurchasesAvailable } = useBackgroundCommerce()
  const [localError, setLocalError] = useState("")
  const purchasesAvailable = backgroundPurchasesAvailable === true
  const cart = state.snapshot?.cart

  // Preserve the picker route and query through authentication. The compact
  // cart is already visible there; only dialog mode needs the one-shot reopen marker.
  const authReturnPath = buildBackgroundCartAuthReturnPath(pathname, search, !compact)
  if (!cart) {
    return <p role="status" className="text-sm text-muted-foreground">Loading cart...</p>
  }

  const reservedOrder = cart.reservedOrder
  const collectionOffer = signedIn && purchasesAvailable ? state.snapshot?.collectionOffer : undefined
  if (compact && cart.items.length === 0 && !reservedOrder && cart.notices.length === 0 && !collectionOffer) {
    return null
  }
  const mutationPending = state.status === "mutating" || state.status === "redirecting"
  const remove = async (backgroundId: string) => {
    setLocalError("")
    try {
      await removeFromCart(backgroundId)
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "The item could not be removed.")
    }
  }
  const cancel = async () => {
    if (!reservedOrder) return
    setLocalError("")
    try {
      await cancelReservation(reservedOrder.orderId)
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "The reservation could not be canceled.")
    }
  }

  const resumeCollection = async (orderId: string) => {
    setLocalError("")
    try {
      await startCheckout({ resumeCollectionOrderId: orderId })
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Checkout could not be reopened.")
    }
  }

  return (
    <section
      aria-label={signedIn ? "Account cart" : `${PUBLIC_PRODUCT_IDENTITY.name} cart`}
      className={cn("grid gap-3", compact && "rounded-xl border border-border/70 bg-background/80 p-3")}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShoppingCart className="size-4" aria-hidden="true" />
          <span className="font-semibold">
            {cart.items.length} {cart.items.length === 1 ? "background" : "backgrounds"}
          </span>
        </div>
        <span className="font-semibold">{formatCommerceAmount(cart.subtotalAmount, cart.currency)}</span>
      </div>

      {cart.items.length > 0 ? (
        <ul className="grid gap-2">
          {cart.items.map((item) => (
            <li
              key={`${item.productType}:${item.productKey}`}
              className="flex items-center justify-between gap-3 rounded-md border border-border/60 p-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{item.displayName}</p>
                <p className="text-xs text-muted-foreground">
                  {formatCommerceAmount(item.unitAmount, item.currency)}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={Boolean(reservedOrder) || mutationPending}
                onClick={() => void remove(item.productKey)}
                aria-label={`Remove ${item.displayName} from ${signedIn ? "account" : PUBLIC_PRODUCT_IDENTITY.name} cart`}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Your {signedIn ? "account" : PUBLIC_PRODUCT_IDENTITY.name} cart is empty.</p>
      )}

      {cart.notices.length > 0 ? (
        <div className="grid gap-1" role="status" aria-live="polite">
          {cart.notices.map((notice) => (
            <p key={`${notice.code}:${notice.productKey}`} className="text-xs text-muted-foreground">
              {NOTICE_COPY[notice.code] ?? "Your cart was updated from the current catalog."}
            </p>
          ))}
        </div>
      ) : null}

      {reservedOrder ? (
        <div className="grid gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <p>
            Checkout is reserved until{" "}
            <time dateTime={reservedOrder.expiresAt}>
              {new Date(reservedOrder.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
            </time>.
          </p>
          {reservedOrder.collectionOfferRevision ? (
            <p>Return to the collection you reviewed with its reserved price and backgrounds.</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={!purchasesAvailable || mutationPending}
              className={!purchasesAvailable ? "disabled:pointer-events-auto disabled:cursor-not-allowed" : undefined}
              onClick={() => {
                if (reservedOrder.collectionOfferRevision) void resumeCollection(reservedOrder.orderId)
                else onReviewCheckout?.()
              }}
            >
              Return to checkout
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={mutationPending}
              onClick={() => void cancel()}
            >
              Cancel reservation
            </Button>
          </div>
        </div>
      ) : null}

      <div className="grid gap-1 text-xs text-muted-foreground">
        <p>Applicable tax is calculated from your billing address at Stripe Checkout.</p>
        <p>Purchased backgrounds stay available to your account permanently.</p>
        {!signedIn ? <p>This cart is saved in this browser until you sign in.</p> : null}
      </div>

      {!reservedOrder && cart.items.length > 0 && signedIn ? (
        <Button
          type="button"
          disabled={!purchasesAvailable}
          className={!purchasesAvailable ? "disabled:pointer-events-auto disabled:cursor-not-allowed" : undefined}
          onClick={() => onReviewCheckout?.()}
        >
          Review checkout
        </Button>
      ) : null}
      {collectionOffer && !reservedOrder ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <div className="text-sm">
            <p className="font-medium">Permanent background collection</p>
            <p className="text-muted-foreground">
              {collectionOffer.backgrounds.length} backgrounds · {formatCommerceAmount(collectionOffer.unitAmount)}
            </p>
          </div>
          <Button type="button" variant="outline" disabled={mutationPending} onClick={() => onReviewCheckout?.(collectionOffer)}>
            Review collection
          </Button>
        </div>
      ) : null}
      {!purchasesAvailable ? <p role="status" className="text-sm text-muted-foreground">Background purchases are temporarily unavailable.</p> : null}
      {!reservedOrder && cart.items.length > 0 && !signedIn ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {purchasesAvailable ? (
            <>
              <Button asChild>
                <Link href={`/login?callbackUrl=${encodeURIComponent(authReturnPath)}`}>Sign in to checkout</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={`/register?callbackUrl=${encodeURIComponent(authReturnPath)}`}>Create account</Link>
              </Button>
            </>
          ) : (
            <>
              <Button type="button" disabled className="disabled:pointer-events-auto disabled:cursor-not-allowed">Sign in to checkout</Button>
              <Button type="button" disabled variant="outline" className="disabled:pointer-events-auto disabled:cursor-not-allowed">Create account</Button>
            </>
          )}
        </div>
      ) : null}
      {localError ? <p role="alert" className="text-sm text-destructive">{localError}</p> : null}
    </section>
  )
}

export function BackgroundCommerceCart({
  variant,
  onReviewCheckout,
}: {
  variant: "compact" | "dialog"
  onReviewCheckout?: () => void
}) {
  const { cartOpen, closeCart, openCart, signedIn, backgroundPurchasesAvailable } = useBackgroundCommerce()
  const [reviewOpen, setReviewOpen] = useState(false)
  const [reviewedCollection, setReviewedCollection] = useState<BackgroundCollectionOffer>()
  const pathname = usePathname() ?? "/"
  const searchParams = useSearchParams()
  const search = searchParams.toString()
  const isCalendarRoute = pathname === "/calendar" || pathname.startsWith("/calendar/")
  const beginReview = (collectionOffer?: BackgroundCollectionOffer) => {
    if (backgroundPurchasesAvailable !== true) return
    onReviewCheckout?.()
    if (variant === "dialog") closeCart()
    setReviewedCollection(collectionOffer)
    setReviewOpen(true)
  }

  useEffect(() => {
    if (variant === "dialog" && isCalendarRoute && cartOpen) closeCart()
  }, [cartOpen, closeCart, isCalendarRoute, variant])

  useEffect(() => {
    // Authentication writes commerceCart=open into the return URL; only the
    // dialog cart consumes it, then removes it so later navigation cannot
    // repeatedly reopen a cart the user already dismissed.
    if (variant !== "dialog" || !signedIn) return
    const params = new URLSearchParams(search)
    if (params.get(BACKGROUND_CART_AUTH_RETURN_PARAM) !== "open") return

    if (!isCalendarRoute) openCart()
    params.delete(BACKGROUND_CART_AUTH_RETURN_PARAM)
    const nextSearch = params.toString()
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`
    window.history.replaceState(window.history.state, "", nextUrl)
  }, [isCalendarRoute, openCart, pathname, search, signedIn, variant])

  if (isCalendarRoute) return null

  if (variant === "compact") {
    return (
      <>
        <CartContents
          compact
          onReviewCheckout={beginReview}
          pathname={pathname}
          search={search}
          signedIn={signedIn}
        />
        <BackgroundCheckoutReview open={reviewOpen} onOpenChange={setReviewOpen} collectionOffer={reviewedCollection} />
      </>
    )
  }

  return (
    <>
      <Dialog open={cartOpen} onOpenChange={(open) => { if (!open) closeCart() }}>
        <DialogContent
          overlayClassName="z-[10040]"
          className="z-[10041] max-h-[min(80dvh,44rem)] overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>{signedIn ? "Account cart" : `${PUBLIC_PRODUCT_IDENTITY.name} cart`}</DialogTitle>
            <DialogDescription>
              Permanent {PUBLIC_PRODUCT_IDENTITY.name} background purchases. Provider services and Calendar sales are separate.
            </DialogDescription>
          </DialogHeader>
          <CartContents
            compact={false}
            onReviewCheckout={beginReview}
            pathname={pathname}
            search={search}
            signedIn={signedIn}
          />
        </DialogContent>
      </Dialog>
      <BackgroundCheckoutReview open={reviewOpen} onOpenChange={setReviewOpen} collectionOffer={reviewedCollection} />
    </>
  )
}
