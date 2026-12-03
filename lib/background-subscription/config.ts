import { resolveStripePriceMembershipLevel } from "../membership.js"

export const BACKGROUND_SUBSCRIPTION_PURPOSE = "background_subscription"
export const BACKGROUND_SUBSCRIPTION_ACCOUNT_PATH = "/account?tab=orders-invoices"

/** Only a reviewed recurring Price, tax classification, and Portal may open enrollment. */
export function backgroundSubscriptionConfig(env: NodeJS.ProcessEnv = process.env) {
  const priceId = env.BACKGROUND_SUBSCRIPTION_STRIPE_PRICE_ID?.trim()
  const taxCode = env.BACKGROUND_SUBSCRIPTION_STRIPE_TAX_CODE?.trim()
  const portalId = env.BACKGROUND_SUBSCRIPTION_STRIPE_PORTAL_ID?.trim()
  const portal = portalId && /^bpc_[a-zA-Z0-9_]+$/.test(portalId) ? portalId : null
  const checkout = env.BACKGROUND_SUBSCRIPTION_CHECKOUT_ENABLED === "true"
    && env.BACKGROUND_SUBSCRIPTION_TAX_REVIEWED === "true"
    && Boolean(env.STRIPE_SECRET_KEY?.trim())
    && Boolean(env.STRIPE_WEBHOOK_SECRET?.trim())
    && priceId && /^price_[a-zA-Z0-9_]+$/.test(priceId)
    && !resolveStripePriceMembershipLevel({ priceId, env })
    && taxCode && /^txcd_[0-9]+$/.test(taxCode)
    && portal
    ? { priceId, taxCode }
    : null
  return { checkout, portal }
}
