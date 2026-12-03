import type Stripe from "stripe"
import { classifySupporterPriceMetadata, classifySupporterProductMetadata } from "../stripe-provider-identity.js"
import { recurringPriceSemanticsMatch, SUPPORTER_MEMBERSHIP_PRICE_CONTRACT, SUPPORTER_RECURRING_TAX_BEHAVIOR } from "../stripe-price-contract.js"
import { getConfiguredMembershipOptions, SUPPORTER_AMOUNT_CHOICES } from "../membership.js"
import { getSupporterRecurringTaxReadiness } from "../stripe-readiness.js"

export const sponsorshipRenewalEnabled = (env = process.env) => env.ATMOSHAPER_SUPPORTER_SPONSORSHIP_RENEWAL_ENABLED === "1"
  && (env.ATMOSHAPER_SUPPORTER_SPONSORSHIP_RENEWAL_SECRET?.length ?? 0) >= 32

/** Avoid opening a new funding relationship until the renewal path is configured. */
export const sponsorshipEnabled = (env = process.env) => env.ATMOSHAPER_SUPPORTER_SPONSORSHIP_ENABLED === "1"
  && sponsorshipRenewalEnabled(env)

/** A new practice purchase can use only the opted-in business Supporter catalog. */
export function sponsorshipTerms(amountChoiceId: string, interval: string, env = process.env) {
  if (!sponsorshipEnabled(env) || (interval !== "month" && interval !== "year")
    || !getSupporterRecurringTaxReadiness(env).ready) return null
  const amountChoice = SUPPORTER_AMOUNT_CHOICES.find(({ id }) => id === amountChoiceId)
  const configured = getConfiguredMembershipOptions(env)
  const option = configured.find((entry) =>
    entry.membershipLevel === "SUPPORTER" && entry.supporterAmountChoiceId === amountChoiceId
    && entry.interval === interval && entry.supporterUse === "business",
  )
  const amountCents = interval === "month" ? amountChoice?.monthAmountCents : amountChoice?.yearAmountCents
  if (!option || !amountCents || configured.filter(({ priceId }) => priceId === option.priceId).length !== 1) return null
  return { amountChoiceId, interval, amountCents, priceId: option.priceId }
}

export type SponsorshipTerms = NonNullable<ReturnType<typeof sponsorshipTerms>>

/** Verifies the actual recurring charge, catalog identity and tax before new Stripe Checkout. */
export async function confirmSponsorshipPrice(stripe: Stripe, terms: SponsorshipTerms) {
  const expected = SUPPORTER_MEMBERSHIP_PRICE_CONTRACT.find((entry) => entry.supporterUse === "business"
    && entry.amountChoiceId === terms.amountChoiceId && entry.interval === terms.interval)
  if (!expected) return false
  const price = await stripe.prices.retrieve(terms.priceId, { expand: ["product", "currency_options"] })
  const product = price.product
  return price.id === terms.priceId && price.active
    && recurringPriceSemanticsMatch(price, { ...expected, taxBehavior: SUPPORTER_RECURRING_TAX_BEHAVIOR })
    && classifySupporterPriceMetadata(price.metadata)?.priceKey === expected.key
    && typeof product !== "string" && !product.deleted && product.active && product.tax_code === expected.taxCode
    && classifySupporterProductMetadata(product.metadata)?.amountChoiceId === expected.productKey
}
