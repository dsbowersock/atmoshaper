import { isBrowserFormRequest, isTrustedCheckoutFormOrigin } from "../trusted-form-origin.js"
import { safeErrorCode } from "../safe-error-code.js"
import { BACKGROUND_SUBSCRIPTION_ACCOUNT_PATH } from "./config.ts"

type PurchaseState = "eligible" | "covered" | "manage"
type CheckoutResult = { kind: "checkout"; url: string } | { kind: "manage" }

type Dependencies = {
  getSiteUrl: () => string
  getVerifiedUserId: (action: "checkout" | "portal") => Promise<string | null>
  checkoutAvailable: () => boolean
  loadPurchaseState: (userId: string) => Promise<PurchaseState>
  recordConsent: (userId: string, request: Request) => Promise<boolean>
  startCheckout: (userId: string, returnUrl: string) => Promise<CheckoutResult>
  openPortal: (userId: string, returnUrl: string) => Promise<string | null>
}

/** Same-origin account actions. Form input cannot choose a payer, product or return URL. */
export function createBackgroundSubscriptionHandlers(dependencies: Dependencies) {
  function accountUrl() {
    return new URL(BACKGROUND_SUBSCRIPTION_ACCOUNT_PATH, dependencies.getSiteUrl())
  }

  function notice(code: string) {
    const url = accountUrl()
    url.searchParams.set("backgroundBilling", code)
    return Response.redirect(url, 303)
  }

  function handler(action: "checkout" | "portal") {
    return async (request: Request) => {
      if (!isBrowserFormRequest(request) || !isTrustedCheckoutFormOrigin(request, dependencies.getSiteUrl())) {
        return notice("invalid")
      }

      try {
        const userId = await dependencies.getVerifiedUserId(action)
        if (!userId) return notice("verify-account")
        const returnUrl = accountUrl().href
        if (action === "portal") {
          const url = await dependencies.openPortal(userId, returnUrl)
          return url ? Response.redirect(url, 303) : notice("portal-unavailable")
        }

        const state = await dependencies.loadPurchaseState(userId)
        if (state !== "eligible") return notice(state)
        if (!dependencies.checkoutAvailable()) return notice("checkout-unavailable")
        if (!await dependencies.recordConsent(userId, request)) return notice("terms-required")
        const checkout = await dependencies.startCheckout(userId, returnUrl)
        return checkout.kind === "checkout" ? Response.redirect(checkout.url, 303) : notice("manage")
      } catch (error) {
        console.error("Background subscription billing failed", { action, code: safeErrorCode(error) })
        return notice(action === "portal" ? "portal-unavailable" : "checkout-unavailable")
      }
    }
  }

  return { checkout: handler("checkout"), portal: handler("portal") }
}
