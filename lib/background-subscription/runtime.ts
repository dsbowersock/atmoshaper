import { getCurrentSession } from "@/auth"
import { getSiteUrl } from "@/lib/auth-env"
import {
  acceptedDocumentIdsFromInput,
  hasAcceptedCurrentDocuments,
  legalRequestMetadata,
  missingRequiredLegalDocuments,
  recordLegalAcceptances,
} from "@/lib/legal-acceptance"
import { requiredLegalDocumentsForEvent } from "@/lib/legal-documents"
import {
  BACKGROUND_SUBSCRIPTION_LEVEL,
  FEATURE_KEYS,
  getUserEntitlementState,
} from "@/lib/membership"
import { prisma } from "@/lib/prisma"
import { createStripeCustomerPortalSession, getStripeClient } from "@/lib/stripe-billing"
import { BACKGROUND_SUBSCRIPTION_PURPOSE, backgroundSubscriptionConfig } from "./config"
import { createBackgroundSubscriptionHandlers } from "./handlers"
import {
  backgroundIdempotencyKey,
  isTerminalBackgroundSubscription,
  startStripeBackgroundCheckout,
  verifyBackgroundPortal,
} from "./stripe"

function backgroundReturnUrl(returnUrl: string, notice: string) {
  const url = new URL(returnUrl)
  url.searchParams.set("backgroundBilling", notice)
  return url.href
}

/**
 * Give background billing a separate Stripe Customer so its Portal cannot
 * expose or change the account's Supporter, sponsored or one-time purchases.
 * No mutable customer input participates in the stable provisioning key.
 */
async function ensureBackgroundCustomer(stripe: ReturnType<typeof getStripeClient>, userId: string) {
  const where = { userId }
  const existing = await prisma.backgroundSubscriptionCustomer.findUnique({ where })
  if (existing) return existing.stripeCustomerId

  const customer = await stripe.customers.create({
    metadata: { userId, scope: BACKGROUND_SUBSCRIPTION_PURPOSE },
  }, { idempotencyKey: backgroundIdempotencyKey("customer", userId) })
  await prisma.backgroundSubscriptionCustomer.createMany({
    data: { userId, stripeCustomerId: customer.id },
    skipDuplicates: true,
  })
  const winner = await prisma.backgroundSubscriptionCustomer.findUnique({ where })
  if (!winner || winner.stripeCustomerId !== customer.id) {
    throw new Error("Background billing customer ownership could not be verified.")
  }
  return winner.stripeCustomerId
}

export const backgroundSubscriptionHandlers = createBackgroundSubscriptionHandlers({
  getSiteUrl,
  async getVerifiedUserId(action) {
    const session = await getCurrentSession()
    if (!session?.user?.id) return null
    if (action === "checkout") {
      const user = await prisma.user.findUnique({
        where: { id: session.user.id }, select: { emailVerified: true },
      })
      if (!user?.emailVerified) return null
    }
    return session.user.id
  },
  checkoutAvailable: () => Boolean(backgroundSubscriptionConfig().checkout),
  async loadPurchaseState(userId) {
    // A failed renewal still owns the billing relationship and must recover in
    // Portal. Query by product so Supporter history never blocks its own paths.
    const [subscriptions, entitlements] = await Promise.all([
      prisma.membershipSubscription.findMany({
        where: { userId, membershipLevel: BACKGROUND_SUBSCRIPTION_LEVEL },
        select: { status: true },
      }),
      getUserEntitlementState(prisma, userId),
    ])
    if (subscriptions.some(({ status }) => !isTerminalBackgroundSubscription(status))) return "manage"
    return entitlements.hasFeature(FEATURE_KEYS.premiumBackgrounds) ? "covered" : "eligible"
  },
  async recordConsent(userId, request) {
    const documents = requiredLegalDocumentsForEvent("checkout")
    if (await hasAcceptedCurrentDocuments({ prismaClient: prisma, userId, documents })) return true
    const form = await request.formData()
    const acceptedDocumentIds = acceptedDocumentIdsFromInput(
      form.get("billingTermsAccepted") === "true" ? form.getAll("acceptedLegalDocuments") : [],
    )
    if (missingRequiredLegalDocuments({ acceptedDocumentIds, documents }).length) return false
    await recordLegalAcceptances({
      prismaClient: prisma, userId, documents, metadata: legalRequestMetadata(request),
    })
    return true
  },
  async startCheckout(userId, returnUrl) {
    const config = backgroundSubscriptionConfig()
    if (!config.checkout || !config.portal) throw new Error("Background subscription enrollment is unavailable.")
    const stripe = getStripeClient()
    await verifyBackgroundPortal(stripe, config.portal)
    const customerId = await ensureBackgroundCustomer(stripe, userId)
    return startStripeBackgroundCheckout(stripe, {
      userId, customerId, offer: config.checkout,
      successUrl: backgroundReturnUrl(returnUrl, "pending"),
      cancelUrl: backgroundReturnUrl(returnUrl, "cancelled"),
    })
  },
  async openPortal(userId, returnUrl) {
    const { portal } = backgroundSubscriptionConfig()
    if (!portal) return null
    const customer = await prisma.backgroundSubscriptionCustomer.findUnique({ where: { userId } })
    if (!customer) return null
    const stripe = getStripeClient()
    await verifyBackgroundPortal(stripe, portal)
    const session = await createStripeCustomerPortalSession({
      customerId: customer.stripeCustomerId,
      returnUrl: backgroundReturnUrl(returnUrl, "returned"),
      configurationId: portal,
      stripeClient: stripe,
    })
    return session.url || null
  },
})
