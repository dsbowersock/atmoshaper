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
import { reconcileSponsorshipRenewalEnd, requestSponsorshipRenewalEnd } from "../lib/supporter-sponsorship/renewal.ts"
import { advanceScheduledSponsorship } from "../lib/supporter-sponsorship/takeover.ts"
import { advanceSponsorshipRenewals } from "../lib/supporter-sponsorship/worker.ts"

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

test("an exact renewal preserves Supporter during a fixed seven-day recovery window", async () => {
  const boundary = new Date("2024-04-08T18:40:00Z")
  const start = boundary.getTime() / 1000
  const end = start + 30 * 86_400
  const row = {
    ...offer, state: "ACTIVE", practiceId: "practice", beneficiaryUserId: "beneficiary", payerUserId: "payer",
    sponsorshipAcceptedAt: new Date(1710000000000), payerAuthorizedAt: new Date(1710000000000), billingAcceptanceId: "billing-v1",
    stripeSubscriptionId: subscription.id, firstInvoiceId: invoice.id, paidThrough: boundary,
  }
  let recoveryNotice
  const tx = {
    practiceSupporterSponsorship: { findUnique: async () => row, update: async ({ data }) => Object.assign(row, data) },
    supporterFundingClaim: { findUnique: async () => ({ sponsorshipId: row.id }) },
    supporterSponsorshipNotice: { createMany: async ({ data }) => { recoveryNotice = data[0] } },
  }
  const db = { $transaction: async (work) => work(tx) }
  let currentInvoice = {
    ...invoice, id: "in_renewal", billing_reason: "subscription_cycle", status: "open", amount_paid: 0,
    lines: { data: [{ period: { start, end }, amount: 1200, quantity: 1, pricing: { price_details: { price: offer.priceId } },
      parent: { subscription_item_details: { subscription: subscription.id, proration: false } } }] },
  }
  const provider = { invoice: async () => currentInvoice, subscription: async () => ({ ...subscription, status: "past_due" }) }
  assert.equal(await reconcileSupporterSponsorship(db, provider, "invoice.payment_failed", currentInvoice.id, new Date("2024-04-09")), "beneficiary")
  assert.equal(row.recoveryUntil.toISOString(), "2024-04-15T18:40:00.000Z")
  assert.equal(recoveryNotice.recipientUserId, "payer")
  assert.equal(await reconcileSupporterSponsorship(db, provider, "invoice.payment_failed", currentInvoice.id, new Date("2024-04-13")), null)
  assert.equal(row.recoveryUntil.toISOString(), "2024-04-15T18:40:00.000Z")
  currentInvoice = { ...currentInvoice, status: "paid", amount_paid: 1300, status_transitions: { paid_at: start + 300 } }
  provider.subscription = async () => subscription
  assert.equal(await reconcileSupporterSponsorship(db, provider, "invoice.payment_succeeded", currentInvoice.id, new Date("2024-04-13")), "beneficiary")
  assert.equal(row.recoveryUntil, null)
  assert.equal(row.paidThrough.toISOString(), "2024-05-08T18:40:00.000Z")
})

test("billing-only cancellation queues the stop, preserves paid time and reserves funding until Stripe is terminal", async () => {
  const now = new Date("2024-03-10")
  const row = { ...offer, state: "ACTIVE", practiceId: "practice", beneficiaryUserId: "beneficiary", paidThrough: new Date("2024-04-08") }
  const membership = { role: "THERAPIST" }
  const notices = []
  const tx = {
    practiceMembership: { findUnique: async ({ where }) => where.practiceId_userId.userId === "payer" ? { role: "OWNER" } : membership },
    practiceSupporterSponsorship: { findUnique: async () => row, updateMany: async ({ data }) => { Object.assign(row, data); return { count: 1 } } },
    supporterSponsorshipNotice: { createMany: async ({ data }) => notices.push(...data) },
    supporterFundingClaim: { findUnique: async () => ({ sponsorshipId: row.id }) },
  }
  assert.equal(await requestSponsorshipRenewalEnd(tx, { practiceId: row.practiceId, actorId: "stranger", sponsorshipId: row.id }, now), "denied")
  assert.equal(await requestSponsorshipRenewalEnd(tx, { practiceId: row.practiceId, actorId: "payer", sponsorshipId: row.id }, now), "renewal-ending")
  assert.equal(await requestSponsorshipRenewalEnd(tx, { practiceId: row.practiceId, actorId: "payer", sponsorshipId: row.id }, now), "renewal-ending")
  assert.deepEqual(membership, { role: "THERAPIST" })
  assert.equal(row.paidThrough.toISOString(), "2024-04-08T00:00:00.000Z")
  assert.equal(await claimSelfFundedCheckout({ $transaction: async (work) => work(tx) }, "beneficiary", now), false)
  assert.deepEqual(notices.map(({ kind, recipientUserId }) => ({ kind, recipientUserId })), [{ kind: "RENEWAL_ENDING", recipientUserId: "beneficiary" }])
})

test("an unresolved sponsored lapse releases self-payment only after the previous invoice can no longer collect", async () => {
  const now = new Date("2024-04-16")
  const row = { ...offer, state: "ACTIVE", practiceId: "practice", beneficiaryUserId: "beneficiary",
    stripeSubscriptionId: subscription.id, firstInvoiceId: invoice.id, paidThrough: new Date("2024-04-08"),
    renewalInvoiceId: "in_recovery", recoveryUntil: new Date("2024-04-15") }
  let claim = { sponsorshipId: row.id }
  const db = {
    practiceSupporterSponsorship: { updateMany: async ({ data }) => { Object.assign(row, data); return { count: 1 } } },
    supporterFundingClaim: {
      findUnique: async () => claim,
      deleteMany: async () => { claim = null },
      upsert: async ({ create }) => { claim = create },
    },
  }
  db.$transaction = async (work) => work(db)
  const open = { ...invoice, id: row.renewalInvoiceId, status: "open", amount_paid: 0 }
  let canVoid = false
  const stripe = {
    subscriptions: { retrieve: async () => ({ ...subscription, status: "canceled" }) },
    invoices: { list: async () => ({ has_more: false, data: [open] }),
      voidInvoice: async () => ({ ...open, status: canVoid ? "void" : "open" }) },
  }
  assert.equal(await reconcileSponsorshipRenewalEnd(db, stripe, row, now), null)
  assert.equal(await claimSelfFundedCheckout(db, row.beneficiaryUserId, now), false)
  canVoid = true
  assert.equal(await reconcileSponsorshipRenewalEnd(db, stripe, row, now), "beneficiary")
  assert.equal(await claimSelfFundedCheckout(db, row.beneficiaryUserId, now), true)
  assert.equal(row.paidThrough.toISOString(), "2024-04-08T00:00:00.000Z")
})

test("a self-paying practitioner and practice must agree to the exact next renewal before the takeover is reserved", async () => {
  const now = new Date("2024-03-10")
  const nextRenewal = new Date("2024-04-08")
  const row = { ...offer, state: "OFFERED", practiceId: "practice", beneficiaryUserId: "beneficiary",
    beneficiary: { emailVerified: true, email: "beneficiary@example.invalid" }, invitation: null }
  let claim = null
  const tx = {
    practiceSupporterSponsorship: { findUnique: async () => row, update: async ({ data }) => Object.assign(row, data) },
    practiceMembership: { findUnique: async () => ({ role: "THERAPIST" }) },
    membershipSubscription: { findMany: async () => [{ status: "active", membershipLevel: "SUPPORTER", currentPeriodEnd: nextRenewal,
      stripeSubscriptionId: "sub_personal", stripeCustomerId: "cus_personal", stripePriceId: "price_personal" }] },
    supporterFundingClaim: { findUnique: async () => claim, upsert: async ({ create }) => { claim = create } },
  }
  const input = { actorId: "beneficiary", sponsorshipId: row.id }
  assert.equal(await acceptSupporterSponsorship(tx, input, now), "funding-in-use")
  assert.equal(await acceptSupporterSponsorship(tx, { ...input, expectedRenewal: "2024-04-09T00:00:00.000Z" }, now), "funding-in-use")
  assert.equal(await acceptSupporterSponsorship(tx, { ...input, expectedRenewal: nextRenewal.toISOString() }, now), "takeover-accepted")
  assert.equal(row.scheduledStartAt.toISOString(), "2024-04-08T00:00:00.000Z")
  assert.equal(await claimSelfFundedCheckout({ $transaction: async (work) => work(tx) }, "beneficiary", now), false)
})

test("a takeover fences departure and recovers the exact old stop and replacement payment after lost responses", async () => {
  const boundary = new Date("2024-04-08T00:00:00Z")
  const consent = new Date("2024-03-30T00:00:00Z")
  const row = { ...offer, amountChoiceId: "support-2", amountCents: 200, interval: "month",
    state: "CHECKOUT_PENDING", practiceId: "practice", payerUserId: "payer", beneficiaryUserId: "beneficiary",
    payerAuthorizedAt: consent, sponsorshipAcceptedAt: consent, billingAcceptanceId: "billing-v1", stripeCheckoutSessionId: "cs_setup",
    scheduledStartAt: boundary, replacesSelfSubscriptionId: "sub_personal", replacesSelfCustomerId: "cus_personal",
    replacesSelfPriceId: "price_personal" }
  const old = { id: "sub_personal", customer: "cus_personal", metadata: {}, status: "active",
    items: { data: [{ price: { id: "price_personal" }, current_period_end: boundary.getTime() / 1000 }] } }
  let beneficiaryRole = "THERAPIST"
  let departDuringRead = true
  let claim = { sponsorshipId: row.id }
  let stopCalls = 0
  let subscriptionListTruncated = false
  let oldInvoiceCollectible = false
  const db = {
    practiceSupporterSponsorship: {
      findMany: async ({ where }) => {
        assert.ok(where.OR[1].OR.some((condition) => condition.state === "CHECKOUT_PENDING"
          && condition.OR?.some((candidate) => candidate.stripeSubscriptionId?.not === null)))
        return row.state === "CHECKOUT_PENDING" ? [{ ...row }] : []
      },
      updateMany: async ({ data }) => {
        Object.assign(row, data)
        return { count: 1 }
      },
      findUnique: async () => row, update: async ({ data }) => Object.assign(row, data),
    },
    practiceMembership: { findUnique: async ({ where }) =>
      where.practiceId_userId.userId === "payer"
        ? { role: beneficiaryRole === "OWNER" ? "THERAPIST" : "OWNER", supporterBillingGrant: { membershipId: "m-payer" } }
        : beneficiaryRole ? { role: beneficiaryRole } : null },
    supporterFundingClaim: { findUnique: async () => claim, deleteMany: async () => { claim = null } },
  }
  db.$transaction = async (work) => work(db)
  const receipts = []
  let replacementInvoice
  const stripe = {
    checkout: { sessions: { list: async () => ({ data: [] }), retrieve: async () => ({
      id: row.stripeCheckoutSessionId, customer: row.stripeCustomerId, mode: "setup", status: "complete", metadata,
      setup_intent: { customer: row.stripeCustomerId, status: "succeeded", usage: "off_session", metadata,
        payment_method: { id: "pm_sponsor", type: "card", customer: row.stripeCustomerId } },
    }) } },
    customers: { retrieve: async (id) => ({ id, metadata, address: { country: "US", postal_code: "00000" } }) },
    subscriptions: {
      retrieve: async (id) => {
        if (id !== old.id) return receipts[0]
        if (departDuringRead) beneficiaryRole = null
        return old
      },
      list: async ({ customer }) => customer === old.customer ? { data: [old] }
        : { data: receipts, has_more: subscriptionListTruncated },
      update: async (_id, changes) => {
        stopCalls++
        assert.equal(row.scheduledSelfStopAuthorizedAt, consent)
        assert.deepEqual(changes, { cancel_at: boundary.getTime() / 1000, proration_behavior: "none" })
        Object.assign(old, changes)
        throw new Error("old stop response lost")
      },
      create: async ({ customer, default_payment_method, items, metadata: fields }) => {
        assert.equal(customer, row.stripeCustomerId)
        assert.equal(default_payment_method, "pm_sponsor")
        assert.deepEqual(items, [{ price: offer.priceId, quantity: 1 }])
        const receipt = { ...subscription, id: "sub_replacement", customer, metadata: fields,
          items: { data: [{ ...item, price: { ...item.price, unit_amount: row.amountCents },
            current_period_start: boundary.getTime() / 1000, current_period_end: boundary.getTime() / 1000 + 86_400 * 30 }] } }
        receipts.push(receipt)
        throw new Error("replacement response lost")
      },
    },
    invoices: {
      list: async ({ subscription: id }) => ({ data: id === old.id
        ? oldInvoiceCollectible ? [{ ...invoice, customer: old.customer,
          parent: { subscription_details: { subscription: old.id } }, status: "open" }] : []
        : replacementInvoice ? [replacementInvoice] : [] }),
      retrieve: async () => replacementInvoice,
    },
    prices: { retrieve: async () => ({ id: offer.priceId, active: true, unit_amount: 200, currency: "usd", currency_options: {},
      billing_scheme: "per_unit", recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
      tax_behavior: "exclusive", metadata: buildCurrentSupporterPriceMetadata({}, "support-2-business-month"),
      product: { active: true, tax_code: "txcd_10103001", metadata: buildCurrentSupporterProductMetadata({}, "support-2-business") },
    }) },
  }
  const env = {
    ATMOSHAPER_SUPPORTER_SPONSORSHIP_ENABLED: "1", ATMOSHAPER_SUPPORTER_SPONSORSHIP_RENEWAL_ENABLED: "1",
    ATMOSHAPER_SUPPORTER_SPONSORSHIP_RENEWAL_SECRET: "synthetic-secret-for-sponsorship-test",
    STRIPE_SUPPORTER_AUTOMATIC_TAX_ENABLED: "true", STRIPE_SUPPORTER_PERSONAL_TAX_PRODUCT_CODE: "txcd_10103000",
    STRIPE_SUPPORTER_BUSINESS_TAX_PRODUCT_CODE: "txcd_10103001", STRIPE_SUPPORTER_TAX_PROVIDER_READY: "true",
    STRIPE_SUPPORTER_TAX_REGISTRATIONS_READY: "true", STRIPE_SUPPORTER_TAX_CLASSIFICATION_CONFIRMED: "true",
    [supporterPriceEnvironmentKey("support-2", "month", "business")]: offer.priceId,
  }
  assert.equal(await advanceScheduledSponsorship(db, stripe, row, consent, env), false)
  assert.equal(stopCalls, 0)
  assert.equal(row.scheduledSelfStopAuthorizedAt, undefined)
  departDuringRead = false
  // The same consenting member can accept administration while a takeover is pending.
  beneficiaryRole = "OWNER"
  await assert.rejects(advanceScheduledSponsorship(db, stripe, row, consent, env), /old stop response lost/)
  assert.equal(row.scheduledCardReadyAt, undefined)
  assert.equal(await advanceScheduledSponsorship(db, stripe, row, boundary, env), false)
  assert.equal(receipts.length, 0)
  old.status = "canceled"
  old.ended_at = boundary.getTime() / 1000 + 5
  await assert.rejects(advanceScheduledSponsorship(db, stripe, row, boundary, env), /replacement response lost/)
  const pendingState = { ...row }
  assert.equal(await advanceScheduledSponsorship(db, stripe, row, boundary, env), true)
  assert.equal(await advanceScheduledSponsorship(db, stripe, row, boundary, env), false)
  assert.equal(receipts.length, 1)
  assert.equal(stopCalls, 1)
  replacementInvoice = { ...invoice, subtotal: row.amountCents, amount_due: row.amountCents, amount_paid: row.amountCents,
    parent: { subscription_details: { subscription: receipts[0].id } }, status_transitions: { paid_at: boundary.getTime() / 1000 + 40 } }
  const sweep = await advanceSponsorshipRenewals(db, stripe, new Date(boundary.getTime() + 60_000), env)
  assert.equal(sweep.failed, 0)
  assert.deepEqual([...sweep.changed], ["beneficiary"])
  assert.equal(row.state, "ACTIVE")
  assert.equal(row.firstInvoiceId, replacementInvoice.id)

  // A complete zero-result lookup may free a timed-out claim. Truncation or
  // a still-collectible previous invoice leaves it fenced.
  Object.assign(row, pendingState, { stripeSubscriptionId: null, firstInvoiceId: null })
  receipts.length = 0
  replacementInvoice = null
  const afterDeadline = new Date(boundary.getTime() + 8 * 86_400_000)
  subscriptionListTruncated = true
  assert.equal(await reconcileSponsorshipRenewalEnd(db, stripe, row, afterDeadline), null)
  subscriptionListTruncated = false
  oldInvoiceCollectible = true
  assert.equal(await reconcileSponsorshipRenewalEnd(db, stripe, row, afterDeadline), null)
  oldInvoiceCollectible = false
  assert.equal(await reconcileSponsorshipRenewalEnd(db, stripe, row, new Date(boundary.getTime() + 21 * 3_600_000)), null)
  assert.equal(await reconcileSponsorshipRenewalEnd(db, stripe, row, afterDeadline), "beneficiary")
  assert.equal(claim, null)
})

test("a lost setup Checkout receipt can release an expired annual takeover promptly", async () => {
  const now = new Date("2024-04-08")
  const row = { ...offer, state: "CHECKOUT_PENDING", beneficiaryUserId: "beneficiary", scheduledStartAt: new Date("2025-03-31") }
  const original = { id: "cs_original", customer: row.stripeCustomerId, mode: "setup", status: "expired", metadata }
  let claimExists = true
  const db = {
    practiceSupporterSponsorship: { findUnique: async () => row, update: async ({ data }) => Object.assign(row, data) },
    supporterFundingClaim: { deleteMany: async () => { claimExists = false } },
  }
  db.$transaction = async (work) => work(db)
  const stripe = { checkout: { sessions: { list: async () => ({ data: [original] }),
    retrieve: async () => ({ ...original, customer: "cus_unrelated" }) } } }
  assert.equal(await reconcileSponsorshipRenewalEnd(db, stripe, row, now), null)
  assert.equal(claimExists, true)
  stripe.checkout.sessions.retrieve = async (id) => {
    assert.equal(id, original.id)
    return original
  }
  assert.equal(await reconcileSponsorshipRenewalEnd(db, stripe, row, now), "beneficiary")
  assert.equal(claimExists, false)
  assert.equal(row.state, "CANCELED")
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
  const notices = []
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
      findFirst: async ({ where }) => (where.OR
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
    supporterSponsorshipNotice: { createMany: async ({ data }) => notices.push(...data) },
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
  assert.deepEqual(notices.map(({ kind, recipientUserId }) => ({ kind, recipientUserId })), [{
    kind: "FIRST_PAYMENT_RECOVERY", recipientUserId: "payer",
  }])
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
      ATMOSHAPER_SUPPORTER_SPONSORSHIP_RENEWAL_ENABLED: "1",
      ATMOSHAPER_SUPPORTER_SPONSORSHIP_RENEWAL_SECRET: "synthetic-secret-for-sponsorship-test",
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
