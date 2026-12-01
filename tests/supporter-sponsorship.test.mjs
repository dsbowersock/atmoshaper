import test from "node:test"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { legalDocumentAcceptanceId, requiredLegalDocumentsForEvent } from "../lib/legal-documents.js"
import { buildCurrentSupporterPriceMetadata, buildCurrentSupporterProductMetadata } from "../lib/stripe-provider-identity.js"
import { openSponsorshipCheckout, sponsorshipInvoiceUrl } from "../lib/supporter-sponsorship/checkout.ts"
import { getUserEntitlementState, FEATURE_KEYS, supporterPriceEnvironmentKey } from "../lib/membership.js"
import { acceptPracticeInvitation } from "../lib/practice-invitations.ts"
import { claimSelfFundedCheckout } from "../lib/supporter-sponsorship/funding.ts"
import { acceptSupporterSponsorship } from "../lib/supporter-sponsorship/offers.ts"
import { reconcileSupporterSponsorship } from "../lib/supporter-sponsorship/settlement.ts"
import { sponsorshipInvoiceOutcome } from "../lib/supporter-sponsorship/payment.ts"

const offer = { id: "sponsorship", priceId: "price_business", amountCents: 1200, stripeCustomerId: "cus_practice" }
const metadata = { purpose: "supporter_sponsorship", sponsorshipId: offer.id }
const item = {
  price: { id: offer.priceId, currency: "usd", unit_amount: 1200 },
  quantity: 1, current_period_start: 1710000000, current_period_end: 1712592000,
}
const subscription = {
  id: "sub_practice", customer: offer.stripeCustomerId, metadata,
  status: "active", items: { data: [item] },
}
const invoice = {
  id: "in_first", customer: offer.stripeCustomerId, currency: "usd", subtotal: 1200,
  amount_due: 1300, amount_paid: 1300, status: "paid", attempted: true,
  collection_method: "charge_automatically", billing_reason: "subscription_create",
  parent: { subscription_details: { subscription: subscription.id } },
  status_transitions: { paid_at: 1710000040 },
}

test("verified Stripe first payment requires the payer, consented price and original subscription invoice", () => {
  const decide = (overrides = {}, subscriptionOverrides = {}, type = "invoice.payment_succeeded") =>
    sponsorshipInvoiceOutcome(type, offer, { ...invoice, ...overrides }, { ...subscription, ...subscriptionOverrides })
  assert.deepEqual(decide(), {
    kind: "paid", invoiceId: "in_first", subscriptionId: "sub_practice",
    startsAt: new Date(1710000000000), paidThrough: new Date(1712592000000),
    paidAt: new Date(1710000040000),
  })
  assert.equal(decide({ customer: "cus_personal" }), null)
  assert.equal(decide({ billing_reason: "subscription_cycle" }), null)
  assert.equal(decide({ amount_paid: 0 }), null)
  assert.equal(decide({}, { metadata: { ...metadata, sponsorshipId: "different" } }), null)
  assert.equal(decide({}, {}, "invoice.payment_failed"), null)
  assert.deepEqual(decide({ status: "open", amount_paid: 0 }, { status: "incomplete" }, "invoice.payment_failed"),
    { kind: "failed", invoiceId: "in_first", subscriptionId: "sub_practice" })
})

test("only the verified practitioner consents and Stripe first payment activates one role and the Supporter bundle", async () => {
  const now = new Date(1710000200000)
  const token = "a".repeat(43)
  const invite = {
    id: "invitation", practiceId: "practice", email: "practitioner@example.invalid", role: "THERAPIST",
    tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(now.getTime() + 60_000),
    revokedAt: null, acceptedAt: null, requiresSupporterSponsorship: true,
  }
  const practitioner = { email: invite.email, emailVerified: now }
  const sponsorship = { ...offer, invitation: invite, beneficiary: practitioner, state: "OFFERED", practiceId: "practice" }
  let claim = null
  let membershipWrites = 0
  let settlements = 0
  let currentInvoice = invoice
  let currentSubscription = subscription
  const tx = {
    user: { findUnique: async ({ where }) => where.id === "practitioner" ? practitioner : { ...practitioner, email: "other@example.invalid" } },
    practiceInvitation: {
      findUnique: async ({ where }) => where.tokenHash === invite.tokenHash ? invite : null,
      update: async ({ data }) => Object.assign(invite, { acceptedAt: data.acceptedAt }),
    },
    practiceMembership: {
      findUnique: async () => null, // No membership exists during the invitation hold.
      upsert: async ({ create }) => {
        assert.equal(create.role, "THERAPIST")
        membershipWrites++
        return { role: "THERAPIST" }
      },
    },
    practiceSupporterSponsorship: {
      findFirst: async ({ where }) => (where.state === "ACTIVE"
        ? sponsorship.state === "ACTIVE" && where.beneficiaryUserId === sponsorship.beneficiaryUserId
        : where.invitationId === invite.id && sponsorship.state !== "CANCELED") ? sponsorship : null,
      findUnique: async ({ where }) => where.id === sponsorship.id &&
        (!where.beneficiaryUserId || where.beneficiaryUserId === sponsorship.beneficiaryUserId) ? sponsorship : null,
      update: async ({ data }) => {
        if (data.state === "ACTIVE") settlements++
        return Object.assign(sponsorship, data)
      },
    },
    supporterFundingClaim: {
      findUnique: async () => claim,
      upsert: async ({ create }) => { claim = create; return claim },
    },
    membershipSubscription: { findMany: async ({ where }) => where.userId === "practitioner"
      ? [{ status: "active", membershipLevel: "BACKGROUNDS", currentPeriodEnd: new Date(now.getTime() + 86_400_000) }] : [] },
    studentAccess: { findUnique: async () => null },
    userRole: { findFirst: async () => null },
    temporaryFeatureGrant: { findMany: async () => [] },
  }
  const transaction = async (work) => work(tx)
  const db = { $transaction: transaction }
  const provider = {
    invoice: async () => currentInvoice,
    subscription: async () => currentSubscription,
  }
  assert.deepEqual(await acceptPracticeInvitation({ actorId: "other", token }, { transaction, now: () => now }), { status: "unavailable" })
  assert.deepEqual(await acceptPracticeInvitation({ actorId: "practitioner", token }, { transaction, now: () => now }), { status: "sponsorship-pending" })
  assert.equal(invite.acceptedAt, null)
  assert.equal(membershipWrites, 0)
  assert.equal(await acceptSupporterSponsorship(tx, { actorId: "other", sponsorshipId: sponsorship.id }, now), "unavailable")
  assert.equal(await acceptSupporterSponsorship(tx, { actorId: "practitioner", sponsorshipId: sponsorship.id }, now), "accepted")
  assert.equal(await claimSelfFundedCheckout(db, "practitioner", now), false)
  assert.equal(await reconcileSupporterSponsorship(db, provider, "invoice.payment_succeeded", "in_first", now), null)
  assert.equal(membershipWrites, 0)
  // The payer's separate Checkout path furnishes the authorization.
  Object.assign(sponsorship, { state: "CHECKOUT_PENDING", payerUserId: "payer", payerAuthorizedAt: now, billingAcceptanceId: "billing-v1" })

  currentInvoice = { ...invoice, status: "open", amount_paid: 0 }
  currentSubscription = { ...subscription, status: "incomplete" }
  await reconcileSupporterSponsorship(db, provider, "invoice.payment_failed", "in_first", now)
  assert.equal(sponsorship.state, "FIRST_PAYMENT_FAILED")
  assert.equal(invite.acceptedAt, null)
  const pending = await getUserEntitlementState(tx, "practitioner", now)
  assert.equal(pending.hasFeature(FEATURE_KEYS.premiumBackgrounds), true)
  assert.equal(pending.hasFeature(FEATURE_KEYS.practiceInvitations), false)

  currentInvoice = invoice
  currentSubscription = subscription
  assert.equal(await reconcileSupporterSponsorship(db, provider, "invoice.payment_succeeded", "in_first", now), "practitioner")
  await reconcileSupporterSponsorship(db, provider, "invoice.payment_succeeded", "in_first", now)
  await reconcileSupporterSponsorship(db, provider, "invoice.payment_failed", "in_first", now)
  assert.equal(membershipWrites, 1)
  assert.equal(settlements, 1)
  assert.equal(invite.acceptedAt, now)
  const covered = await getUserEntitlementState(tx, "practitioner", now)
  const payer = await getUserEntitlementState(tx, "payer", now)
  assert.equal(covered.hasFeature(FEATURE_KEYS.premiumBackgrounds), true)
  assert.equal(covered.hasFeature(FEATURE_KEYS.practiceInvitations), true)
  assert.equal(covered.hasFeature(FEATURE_KEYS.calendarClientScheduling), true)
  assert.equal(payer.hasFeature(FEATURE_KEYS.practiceInvitations), false)
  assert.equal(payer.hasFeature(FEATURE_KEYS.premiumBackgrounds), false)
})

test("only a separate authorized practice payer can dispatch and recover a sponsored Checkout", async () => {
  const now = new Date(1710000200000)
  const row = {
    id: "enrollment", state: "ACCEPTED", practiceId: "practice", beneficiaryUserId: "beneficiary",
    beneficiary: { email: "practitioner@example.invalid", emailVerified: now }, sponsorshipAcceptedAt: now,
    roleAcceptedAt: now, amountChoiceId: "support-2", amountCents: 200, interval: "month", priceId: "price_business",
    invitation: { role: "THERAPIST", email: "practitioner@example.invalid", expiresAt: new Date(now.getTime() + 60_000) },
  }
  const calls = []
  const db = {
    practiceMembership: {
      findUnique: async ({ where: { practiceId_userId: key } }) =>
        key.practiceId === "practice" && key.userId === "payer"
          ? { role: "STAFF", supporterBillingGrant: { membershipId: "billing-grant" } }
          : key.userId === "otherAdmin" ? { role: "OWNER" } : { role: "THERAPIST" },
    },
    user: { findUnique: async () => ({ email: "payer@example.invalid", emailVerified: now }) },
    supporterFundingClaim: { findUnique: async () => ({ sponsorshipId: row.id }) },
    membershipSubscription: { findMany: async () => [] },
    legalAcceptance: { upsert: async () => { calls.push("terms") } },
    practiceSupporterSponsorship: {
      findUnique: async ({ where }) => where.id === row.id && (!where.payerUserId || where.payerUserId === row.payerUserId) ? row : null,
      update: async ({ data }) => Object.assign(row, data),
      updateMany: async ({ data }) => { Object.assign(row, data); return { count: 1 } },
    },
  }
  db.$transaction = async (work) => work(db)
  const stripe = {
    prices: {
      retrieve: async () => ({
        id: "price_business", active: true, unit_amount: 200, currency: "usd", currency_options: {},
        billing_scheme: "per_unit", recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
        tax_behavior: "exclusive", metadata: buildCurrentSupporterPriceMetadata({}, "support-2-business-month"),
        product: { active: true, tax_code: "txcd_10103001", metadata: buildCurrentSupporterProductMetadata({}, "support-2-business") },
      }),
    },
    customers: {
      create: async (params) => {
        calls.push("customer")
        assert.deepEqual(Object.keys(params.metadata).sort(), ["purpose", "sponsorshipId"])
        return { id: "cus_payer" }
      },
    },
    checkout: {
      sessions: {
        create: async (params) => {
          calls.push("session")
          assert.equal(params.customer, "cus_payer")
          assert.equal(params.mode, "subscription")
          assert.equal(params.line_items[0].price, "price_business")
          assert.deepEqual(params.automatic_tax, { enabled: true })
          assert.deepEqual(params.subscription_data.metadata, { purpose: "supporter_sponsorship", sponsorshipId: row.id })
          return { id: "cs_sponsor", customer: params.customer, mode: params.mode, metadata: params.metadata,
            status: "open", url: "https://checkout.stripe.com/c/pay/mock" }
        },
      },
    },
    invoices: {
      retrieve: async (id) => {
        calls.push("invoice")
        return { id, customer: "cus_payer", hosted_invoice_url: "https://invoice.stripe.com/i/mock" }
      },
    },
  }
  const context = {
    now,
    env: {
      ATMOSHAPER_SUPPORTER_SPONSORSHIP_ENABLED: "1",
      STRIPE_SUPPORTER_AUTOMATIC_TAX_ENABLED: "true",
      STRIPE_SUPPORTER_PERSONAL_TAX_PRODUCT_CODE: "txcd_10103000",
      STRIPE_SUPPORTER_BUSINESS_TAX_PRODUCT_CODE: "txcd_10103001",
      STRIPE_SUPPORTER_TAX_PROVIDER_READY: "true",
      STRIPE_SUPPORTER_TAX_REGISTRATIONS_READY: "true",
      STRIPE_SUPPORTER_TAX_CLASSIFICATION_CONFIRMED: "true",
      [supporterPriceEnvironmentKey("support-2", "month", "business")]: "price_business",
    },
  }
  const input = {
    actorId: "payer", practiceId: "practice", sponsorshipId: row.id, authorizationAccepted: true,
    legalAcceptedIds: requiredLegalDocumentsForEvent("checkout").map(legalDocumentAcceptanceId),
    returnUrl: "https://example.invalid/calendar/sponsorship",
  }
  assert.equal((await openSponsorshipCheckout(db, stripe, { ...input, authorizationAccepted: false }, context)).status, "unavailable")
  assert.equal((await openSponsorshipCheckout(db, stripe, { ...input, actorId: "beneficiary" }, context)).status, "unavailable")
  assert.equal((await openSponsorshipCheckout(db, stripe, { ...input, legalAcceptedIds: [] }, context)).status, "unavailable")
  assert.deepEqual(calls, [])
  assert.equal((await openSponsorshipCheckout(db, stripe, input, context)).status, "open")
  assert.equal(row.payerUserId, "payer")
  assert.equal(row.beneficiaryUserId, "beneficiary")
  assert.equal(row.state, "CHECKOUT_PENDING")
  assert.deepEqual(calls, ["terms", "customer", "session"])
  row.firstInvoiceId = "in_sponsor"
  row.state = "FIRST_PAYMENT_FAILED"
  assert.equal(await sponsorshipInvoiceUrl(db, stripe, { ...input, actorId: "beneficiary" }), null)
  assert.equal(await sponsorshipInvoiceUrl(db, stripe, { ...input, actorId: "otherAdmin" }), null)
  assert.equal(await sponsorshipInvoiceUrl(db, stripe, input), "https://invoice.stripe.com/i/mock")
  assert.deepEqual(calls, ["terms", "customer", "session", "invoice"])
})
