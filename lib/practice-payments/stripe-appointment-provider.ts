import "server-only"
import { createHash } from "node:crypto"
import Stripe from "stripe"
import type { PracticeStripeOnboardingKind, Prisma } from "@prisma/client"
import { stripeAppointmentCollectionEnabled, stripeAppointmentSetupOnly } from "@/lib/practice-payments/pilot-access"
import { stripeMerchantConfiguration } from "./provider-contracts"
import { stripeMerchantId } from "./stripe-appointment-checkout"

export const APPOINTMENT_PAYMENT_PATH = "/calendar/appointment-payments"
export const PRACTICE_STRIPE_PATH = "/calendar/stripe-payments"
export const PRACTICE_RECEPTION_PAYMENT_PATH = "/calendar/reception-payments"

type StripeConnection = { accountId: string | null; livemode: boolean; kind: PracticeStripeOnboardingKind }
export type StripeSeller = { sellerName: string; statementDescriptor: string }
type MerchantVerification = { state: "READY"; seller: StripeSeller } | { state: "SETUP_REQUIRED" | "INCOMPATIBLE" }

/** Binds confirmation to the exact account and public terms without returning its ID to a browser. */
export function stripeSellerIdentityKey(accountId: string, seller: StripeSeller) {
  return createHash("sha256").update(JSON.stringify([accountId, seller.sellerName, seller.statementDescriptor])).digest("hex")
}

function publicSeller(account: Stripe.Account, accountId: string): MerchantVerification {
  if (account.id !== accountId) return { state: "INCOMPATIBLE" }
  const sellerName = account.business_profile?.name?.trim()
  const statementDescriptor = account.settings?.payments?.statement_descriptor?.trim()
  // Checkout sends no dynamic card descriptor. Use Stripe's public static value.
  if (!sellerName || sellerName.length > 200 || !statementDescriptor || statementDescriptor.length > 22) {
    return { state: "SETUP_REQUIRED" }
  }
  return { state: "READY", seller: { sellerName, statementDescriptor } }
}

function appointmentStripeApiConfig(key: string, kind: "sk" | "rk") {
  const mode = process.env.ATMO_APPOINTMENT_STRIPE_MODE
  if (mode !== "test" && mode !== "live") return null
  const prefix = `${kind}_${mode}_`
  if (!key.startsWith(prefix) || key.length === prefix.length) return null
  const stripe = new Stripe(key, { timeout: 8_000, maxNetworkRetries: 0 })
  return { stripe, livemode: mode === "live", restricted: kind === "rk" }
}

/** Direct charges and signed settlement share one credential, separate from hosted setup and platform billing. */
export function appointmentStripeConfig() {
  const webhookSecret = process.env.ATMO_APPOINTMENT_STRIPE_WEBHOOK_SECRET || ""
  const key = process.env.ATMO_APPOINTMENT_STRIPE_SECRET_KEY || ""
  if (!webhookSecret.startsWith("whsec_") || key === process.env.ATMO_APPOINTMENT_STRIPE_SETUP_KEY) return null
  const config = appointmentStripeApiConfig(key, key.startsWith("rk_") ? "rk" : "sk")
  return config && { ...config, webhookSecret }
}

function appointmentStripeOrigin() {
  const value = process.env.ATMO_APPOINTMENT_STRIPE_ORIGIN || ""
  const origin = URL.canParse(value) ? new URL(value) : null
  if (!origin || origin.protocol !== "https:" || (value !== origin.origin && value !== origin.origin + "/")) return null
  return origin.origin
}

/** New payments need collection enabled, signing configuration, and an approved HTTPS origin. */
export function appointmentStripeCreationConfig() {
  if (!stripeAppointmentCollectionEnabled()) return null
  const config = appointmentStripeConfig()
  const origin = appointmentStripeOrigin()
  if (!config || !origin) return null
  const oauthClientId = process.env.ATMO_APPOINTMENT_STRIPE_CONNECT_CLIENT_ID || ""
  return { ...config, origin, oauthClientId: !config.restricted && /^ca_[a-zA-Z0-9]+$/.test(oauthClientId) ? oauthClientId : "" }
}

/** A restricted collection client may verify existing sellers; enrollment uses the separate setup mode. */
export function appointmentStripeEnrollmentConfig() {
  if (!stripeAppointmentSetupOnly()) {
    const config = appointmentStripeCreationConfig()
    return config && { ...config, setupOnly: false, hostedEnrollmentEnabled: !config.restricted }
  }
  const config = appointmentStripeApiConfig(process.env.ATMO_APPOINTMENT_STRIPE_SETUP_KEY || "", "rk")
  const origin = appointmentStripeOrigin()
  return config && origin ? { ...config, origin, oauthClientId: "", setupOnly: true, hostedEnrollmentEnabled: true } : null
}

/** Restricts redirects to Stripe's canonical hosted surfaces. */
export function stripeHostedUrl(value: string | null, host: string) {
  const url = value && URL.canParse(value) ? new URL(value) : null
  if (!url || url.origin !== "https://" + host || url.username || url.password) {
    throw new Error("Stripe did not return a supported hosted page.")
  }
  return url.href
}

/** Merchant readiness is queried from Stripe immediately before offering and dispatching Checkout. */
export async function verifyStripeMerchant(
  stripe: Stripe, connection: StripeConnection, livemode: boolean,
): Promise<MerchantVerification> {
  const { accountId } = connection
  if (!accountId || !stripeMerchantId(accountId) || connection.livemode !== livemode) return { state: "INCOMPATIBLE" }
  if (connection.kind === "HOSTED_V2") {
    const account = await stripe.v2.core.accounts.retrieve(accountId, {
      include: ["configuration.merchant", "defaults"],
    })
    if (account.id !== accountId || account.livemode !== livemode || account.closed
      || account.dashboard !== "full" || !account.applied_configurations.includes("merchant")
      || account.defaults?.responsibilities.fees_collector !== "stripe"
      || account.defaults?.responsibilities.losses_collector !== "stripe") return { state: "INCOMPATIBLE" }
    const capabilities = account.configuration?.merchant?.capabilities
    if (capabilities?.card_payments?.status !== "active" || capabilities.stripe_balance?.payouts?.status !== "active") {
      return { state: "SETUP_REQUIRED" }
    }
    // Stripe documents the v1 projection of the same v2 ID. Read only its public identity.
    return publicSeller(await stripe.accounts.retrieve(accountId), accountId)
  }

  // Existing accounts arrive through Stripe's supported Standard OAuth. Platform-key
  // retrieval proves the connection still exists and controller values prove compatibility.
  const account = await stripe.accounts.retrieve(accountId)
  const controller = account.controller
  if (account.id !== accountId || account.type !== "standard" || account.country !== "US"
    || controller?.stripe_dashboard?.type !== "full" || controller.requirement_collection !== "stripe"
    || controller.losses?.payments !== "stripe" || controller.fees?.payer !== "account") return { state: "INCOMPATIBLE" }
  return account.capabilities?.card_payments === "active" && account.charges_enabled && account.payouts_enabled
    && !account.requirements?.disabled_reason ? publicSeller(account, accountId) : { state: "SETUP_REQUIRED" }
}

/** Public policy selection needs the practice's own active, currently confirmed live seller. */
export async function publicStripeBookingReady(
  db: Pick<Prisma.TransactionClient, "practiceStripeMerchant">, practiceId: string,
  config: NonNullable<ReturnType<typeof appointmentStripeCreationConfig>>,
) {
  const merchant = await db.practiceStripeMerchant.findUnique({
    where: { practiceId },
    select: {
      accountId: true, kind: true, livemode: true, collectionEnabled: true, sellerConfirmedById: true, sellerIdentityKey: true,
      practice: { select: { memberships: { where: { role: "OWNER" }, select: { userId: true } } } },
    },
  })
  if (!config.livemode || !merchant?.livemode || !merchant.accountId || !merchant.collectionEnabled || !merchant.sellerIdentityKey
    || !merchant.practice.memberships.some(({ userId }) => userId === merchant.sellerConfirmedById)) return false
  const verification = await verifyStripeMerchant(config.stripe, merchant, true).catch(() => null)
  return verification?.state === "READY"
    && stripeSellerIdentityKey(merchant.accountId, verification.seller) === merchant.sellerIdentityKey
}

/** Stripe collects identity information in the merchant's full Dashboard flow. */
export async function createHostedMerchant(stripe: Stripe, reservationId: string, livemode: boolean) {
  const contract = stripeMerchantConfiguration()
  const account = await stripe.v2.core.accounts.create({
    dashboard: contract.dashboard as "full",
    defaults: { responsibilities: {
      fees_collector: contract.defaults.responsibilities.fees_collector as "stripe",
      losses_collector: contract.defaults.responsibilities.losses_collector as "stripe",
    } },
    configuration: contract.configuration,
    identity: { country: "US" },
  }, { idempotencyKey: "appointment_merchant_" + reservationId })
  if (!stripeMerchantId(account.id) || account.livemode !== livemode) throw new Error("Invalid Stripe merchant response.")
  return account.id
}

/** A Stripe-hosted refresh returns the owner to an explicit, authenticated link renewal. */
export async function createHostedMerchantLink(stripe: Stripe, accountId: string, ownerPage: string, livemode: boolean) {
  const link = await stripe.v2.core.accountLinks.create({
    account: accountId,
    use_case: {
      type: "account_onboarding",
      account_onboarding: { configurations: ["merchant"], return_url: ownerPage, refresh_url: ownerPage },
    },
  })
  if (link.account !== accountId || link.livemode !== livemode) throw new Error("Invalid Stripe onboarding response.")
  // Accounts v2 also returns its hosted onboarding links under Connect's setup path.
  const hosted = URL.canParse(link.url) ? new URL(link.url) : null
  if (hosted?.hostname === "connect.stripe.com" && hosted.pathname.startsWith("/setup/")) {
    return stripeHostedUrl(link.url, "connect.stripe.com")
  }
  return stripeHostedUrl(link.url, "accounts.stripe.com")
}
