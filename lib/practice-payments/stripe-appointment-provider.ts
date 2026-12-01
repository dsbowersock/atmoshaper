import "server-only"
import Stripe from "stripe"
import type { PracticeStripeOnboardingKind } from "@prisma/client"
import { stripeMerchantConfiguration } from "./provider-contracts"
import { stripeMerchantId } from "./stripe-appointment-checkout"

export const APPOINTMENT_PAYMENT_PATH = "/calendar/appointment-payments"
export const PRACTICE_STRIPE_PATH = "/calendar/stripe-payments"

type StripeConnection = { accountId: string | null; livemode: boolean; kind: PracticeStripeOnboardingKind }

/** Separate keys, mode, and ingress for direct charges. The platform billing lane is independent. */
export function appointmentStripeConfig() {
  const key = process.env.ATMO_APPOINTMENT_STRIPE_SECRET_KEY || ""
  const mode = process.env.ATMO_APPOINTMENT_STRIPE_MODE
  const webhookSecret = process.env.ATMO_APPOINTMENT_STRIPE_WEBHOOK_SECRET || ""
  const prefix = mode === "test" ? "sk_test_" : mode === "live" ? "sk_live_" : ""
  if (!prefix || !key.startsWith(prefix) || !webhookSecret.startsWith("whsec_")) return null
  const stripe = new Stripe(key, { timeout: 8_000, maxNetworkRetries: 0 })
  return { stripe, livemode: mode === "live", webhookSecret }
}

/** New charges and enrollment require explicit activation and an approved HTTPS app origin. */
export function appointmentStripeCreationConfig() {
  if (process.env.ATMO_APPOINTMENT_STRIPE_ENABLED !== "1") return null
  const config = appointmentStripeConfig()
  const value = process.env.ATMO_APPOINTMENT_STRIPE_ORIGIN || ""
  const origin = URL.canParse(value) ? new URL(value) : null
  if (!config || !origin || origin.protocol !== "https:" || (value !== origin.origin && value !== origin.origin + "/")) return null
  const oauthClientId = process.env.ATMO_APPOINTMENT_STRIPE_CONNECT_CLIENT_ID || ""
  return { ...config, origin: origin.origin, oauthClientId: /^ca_[a-zA-Z0-9]+$/.test(oauthClientId) ? oauthClientId : "" }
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
): Promise<"READY" | "SETUP_REQUIRED" | "INCOMPATIBLE"> {
  const { accountId } = connection
  if (!accountId || !stripeMerchantId(accountId) || connection.livemode !== livemode) return "INCOMPATIBLE"
  if (connection.kind === "HOSTED_V2") {
    const account = await stripe.v2.core.accounts.retrieve(accountId, {
      include: ["configuration.merchant", "defaults"],
    })
    if (account.id !== accountId || account.livemode !== livemode || account.closed
      || account.dashboard !== "full" || !account.applied_configurations.includes("merchant")
      || account.defaults?.responsibilities.fees_collector !== "stripe"
      || account.defaults?.responsibilities.losses_collector !== "stripe") return "INCOMPATIBLE"
    const capabilities = account.configuration?.merchant?.capabilities
    return capabilities?.card_payments?.status === "active" && capabilities.stripe_balance?.payouts?.status === "active"
      ? "READY" : "SETUP_REQUIRED"
  }

  // Existing accounts arrive through Stripe's supported Standard OAuth. Platform-key
  // retrieval proves the connection still exists and controller values prove compatibility.
  const account = await stripe.accounts.retrieve(accountId)
  const controller = account.controller
  if (account.id !== accountId || account.type !== "standard" || account.country !== "US"
    || controller?.stripe_dashboard?.type !== "full" || controller.requirement_collection !== "stripe"
    || controller.losses?.payments !== "stripe" || controller.fees?.payer !== "account") return "INCOMPATIBLE"
  return account.capabilities?.card_payments === "active" && account.charges_enabled && account.payouts_enabled
    && !account.requirements?.disabled_reason ? "READY" : "SETUP_REQUIRED"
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
  return stripeHostedUrl(link.url, "accounts.stripe.com")
}
