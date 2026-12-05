import "server-only"
import type { Prisma } from "@prisma/client"
import type Stripe from "stripe"
import { prisma } from "@/lib/prisma"
import { appointmentPilotReceiptScope, isCurrentStripeAppointmentActor } from "@/lib/practice-payments/pilot-access"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { isCurrentStripeSellerConfirmation } from "./appointment-stripe-service"
import { canDispatchPrepayment } from "./booking-prepayment"
import { lockBookingPrepayment, settleBookingCardReserve } from "./booking-prepayment-service"
import { CARD_RESERVE_POLICY, matchesCardSetupSession, verifiedCardSetup } from "./booking-card-reserve"
import { STRIPE_SAFE_REPLAY_MS, stripeCheckoutId, stripeMerchantId } from "./stripe-appointment-checkout"
import { APPOINTMENT_PAYMENT_PATH, stripeHostedUrl, stripeSellerIdentityKey, verifyStripeMerchant } from "./stripe-appointment-provider"

type Config = { stripe: Stripe; livemode: boolean; origin: string }
type Signal = { groupId: string; sessionId: string; merchantAccountId: string; type?: "checkout.session.completed" | "checkout.session.expired" }

const cardHold = {
  cardConsent: true,
  anchorAppointment: {
    select: { practiceId: true, status: true, originalMerchantPracticeId: true, originalStripeMerchantId: true,
      originalMerchantLabel: true, practice: { select: { timezone: true } } },
  },
} satisfies Prisma.BookingPrepaymentInclude

export async function loadClientCardHold(userId: string, appointmentId: string, db: Prisma.TransactionClient = prisma) {
  return db.bookingPrepayment.findFirst({
    where: { anchorAppointmentId: appointmentId, policyVersion: CARD_RESERVE_POLICY,
      anchorAppointment: appointmentPilotReceiptScope("buyer", userId),
      bookingGroup: { createdById: userId, practiceClient: { userId } } },
    include: cardHold,
  })
}

type CardHold = NonNullable<Awaited<ReturnType<typeof loadClientCardHold>>>
type SellerConsent = { sellerName: string; statementDescriptor: string }

async function currentSeller(hold: CardHold, config: Config, db: Prisma.TransactionClient) {
  const { cardConsent: consent, anchorAppointment: anchor, expiresAt } = hold
  if (!consent || !expiresAt || hold.state !== "AWAITING_PAYMENT" || expiresAt <= new Date()
    || anchor.status !== "REQUESTED" || hold.livemode !== config.livemode
    || (!consent.dispatchStartedAt && !canDispatchPrepayment(expiresAt)) || !anchor.originalMerchantPracticeId) return null
  const merchant = await db.practiceStripeMerchant.findUnique({ where: { id: hold.merchantRef } })
  if (!merchant?.collectionEnabled || merchant.accountId !== hold.merchantAccountId
    || merchant.practiceId !== anchor.originalMerchantPracticeId || merchant.livemode !== hold.livemode
    || (anchor.originalStripeMerchantId && anchor.originalStripeMerchantId !== merchant.id)
    || !await isCurrentStripeSellerConfirmation(db, merchant, hold.sellerIdentityKey)) return null
  const verified = await verifyStripeMerchant(config.stripe, merchant, hold.livemode)
  return verified.state === "READY" && stripeSellerIdentityKey(hold.merchantAccountId, verified.seller) === hold.sellerIdentityKey
    ? verified.seller : null
}

export function confirmedCardReserveSeller(hold: CardHold, config: Config) {
  return currentSeller(hold, config, prisma)
}

function sameSeller(seller: SellerConsent, consent: SellerConsent) {
  return seller.sellerName === consent.sellerName && seller.statementDescriptor === consent.statementDescriptor
}

function retrieveSetup(stripe: Stripe, accountId: string, sessionId: string) {
  return stripe.checkout.sessions.retrieve(sessionId, { expand: ["setup_intent.payment_method"] }, { stripeAccount: accountId })
}

/** Persist consent and an exact dispatch key before either Stripe request. Network errors keep that claim. */
export async function startBookingCardSetup(
  userId: string, appointmentId: string, submitted: SellerConsent, config: Config,
) {
  const initial = await loadClientCardHold(userId, appointmentId)
  const sellerPractice = initial?.anchorAppointment.originalMerchantPracticeId
  if (!initial || !sellerPractice) throw new Error("Card setup is unavailable.")
  const claim = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Practice" WHERE id IN (${initial.anchorAppointment.practiceId}, ${sellerPractice}) ORDER BY id FOR NO KEY UPDATE`
    await lockBookingPrepayment(tx, initial.bookingGroupId)
    const hold = await loadClientCardHold(userId, appointmentId, tx)
    const consent = hold?.cardConsent
    if (!hold || !consent || !hold.expiresAt || hold.bookingGroupId !== initial.bookingGroupId
      || hold.anchorAppointment.originalMerchantPracticeId !== sellerPractice) throw new Error("Card setup is unavailable.")
    if (!await isCurrentStripeAppointmentActor(tx, "buyer", userId, hold.anchorAppointment.practiceId, sellerPractice)) {
      throw new Error("Card setup is unavailable.")
    }
    const seller = await currentSeller(hold, config, tx)
    if (!seller || !sameSeller(seller, submitted)) throw new Error("Review the collecting business before saving a card.")
    const now = new Date()
    if (hold.expiresAt <= now || (!consent.dispatchStartedAt && !canDispatchPrepayment(hold.expiresAt, now))) {
      throw new Error("This card setup window has ended.")
    }
    if (!consent.dispatchStartedAt) {
      // Force a Serializable scheduler with a stale consent snapshot to retry.
      await tx.bookingPrepayment.update({ where: { bookingGroupId: hold.bookingGroupId }, data: { state: hold.state } })
    }
    const saved = consent.dispatchStartedAt ? consent : await tx.bookingCardConsent.update({
      where: { bookingGroupId: hold.bookingGroupId },
      data: { ...seller, authorizedAt: now, dispatchStartedAt: now, returnOrigin: config.origin },
    })
    return { hold, consent: saved, expiresAt: hold.expiresAt }
  }, { timeout: 20_000 })

  const { hold, consent, expiresAt } = claim
  const { bookingGroupId: groupId, merchantAccountId: accountId } = hold
  if (!consent.returnOrigin || !consent.dispatchStartedAt) throw new Error("Card setup has no dispatch claim.")
  let sessionId = consent.sessionId
  if (!sessionId) {
    // A replay after the application's exact-key window must reconcile rather than create new provider objects.
    if (Date.now() - consent.dispatchStartedAt.getTime() >= STRIPE_SAFE_REPLAY_MS) {
      throw new Error("Card setup needs verification before retry.")
    }
    let customerId = consent.customerId
    if (!customerId) {
      const customer = await config.stripe.customers.create({ metadata: { card_reserve_ref: groupId } },
        { stripeAccount: accountId, idempotencyKey: "card_reserve_customer_" + groupId })
      if (!/^cus_[A-Za-z0-9]{1,150}$/.test(customer.id) || customer.livemode !== hold.livemode) throw new Error("Stripe returned an invalid customer.")
      const saved = await prisma.bookingCardConsent.updateMany({
        where: { bookingGroupId: groupId, OR: [{ customerId: null }, { customerId: customer.id }] },
        data: { customerId: customer.id },
      })
      if (!saved.count) throw new Error("Stripe returned a different customer.")
      customerId = customer.id
    }
    const params: Stripe.Checkout.SessionCreateParams = {
      mode: "setup", currency: "usd", customer: customerId, payment_method_types: ["card"],
      expires_at: Math.floor(expiresAt.getTime() / 1000),
      client_reference_id: appointmentId, metadata: { card_reserve_ref: groupId },
      setup_intent_data: { metadata: { card_reserve_ref: groupId } },
      success_url: consent.returnOrigin + APPOINTMENT_PAYMENT_PATH + "?appointment=" + encodeURIComponent(appointmentId) + "&card_session={CHECKOUT_SESSION_ID}",
      cancel_url: consent.returnOrigin + APPOINTMENT_PAYMENT_PATH + "?appointment=" + encodeURIComponent(appointmentId),
    }
    const session = await config.stripe.checkout.sessions.create(params,
      { stripeAccount: accountId, idempotencyKey: "card_reserve_setup_" + groupId })
    if (!stripeCheckoutId(session.id)) throw new Error("Stripe returned an invalid Checkout Session.")
    sessionId = session.id
  }
  const session = await reconcileBookingCardSetup(config.stripe, config.livemode, { groupId, sessionId, merchantAccountId: accountId })
  return session?.status === "open" && expiresAt > new Date() ? stripeHostedUrl(session.url, "checkout.stripe.com") : null
}

/** Signed notification and buyer return both verify current Stripe state in the frozen account. */
export async function reconcileBookingCardSetup(stripe: Stripe, livemode: boolean, signal: Signal) {
  const { groupId, sessionId, merchantAccountId } = signal
  const consent = await prisma.bookingCardConsent.findUnique({ where: { bookingGroupId: groupId }, include: { hold: true } })
  if (!consent?.authorizedAt || !consent.dispatchStartedAt || !consent.customerId || !consent.hold.expiresAt
    || consent.hold.livemode !== livemode || consent.hold.merchantAccountId !== merchantAccountId
    || (consent.sessionId && consent.sessionId !== sessionId)) return null
  if (consent.verifiedAt || consent.hold.state !== "AWAITING_PAYMENT") return null
  const session = await retrieveSetup(stripe, merchantAccountId, sessionId)
  if (session.id !== sessionId || !matchesCardSetupSession({ ...consent, livemode, anchorAppointmentId: consent.hold.anchorAppointmentId,
    expiresAt: consent.hold.expiresAt }, session)) throw new Error("Stripe Checkout does not match the card setup.")
  const ids = await prisma.$transaction(async (tx) => {
    const hold = await lockBookingPrepayment(tx, groupId)
    const current = await tx.bookingCardConsent.findUnique({ where: { bookingGroupId: groupId } })
    if (!hold?.expiresAt || hold.state !== "AWAITING_PAYMENT" || !current || current.verifiedAt
      || current.customerId !== consent.customerId) return []
    if (current.sessionId && current.sessionId !== session.id) throw new Error("A different Stripe Session is already recorded.")
    const verified = verifiedCardSetup({ ...current, livemode, anchorAppointmentId: hold.anchorAppointmentId, expiresAt: hold.expiresAt }, session)
    if ((signal.type === "checkout.session.completed" && !verified)
      || (signal.type === "checkout.session.expired" && session.status !== "expired")) {
      throw new Error("Stripe card setup has not converged with its terminal event.")
    }
    if (session.status === "complete" && !verified) throw new Error("Stripe has yet to verify this card setup.")
    const confirmed = verified || session.status === "expired" ? await settleBookingCardReserve(tx, hold, verified ? "SAVED" : "EXPIRED") : []
    await tx.bookingCardConsent.update({
      where: { bookingGroupId: groupId }, data: { sessionId: session.id,
        ...(confirmed.length > 0 && verified && { ...verified, verifiedAt: new Date() }) },
    })
    return confirmed
  })
  await Promise.all(ids.map((id) => pushCalendarEventToGoogleBestEffort(id)))
  return session
}

/** Browser query data is only a hint for the signed-in booking's own Setup Session. */
export async function reconcileClientCardSetup(stripe: Stripe, livemode: boolean, userId: string, appointmentId: string, sessionId: string) {
  if (!stripeCheckoutId(sessionId)) return
  const hold = await loadClientCardHold(userId, appointmentId)
  if (!hold?.cardConsent?.sessionId || hold.cardConsent.sessionId !== sessionId) return
  await reconcileBookingCardSetup(stripe, livemode, { groupId: hold.bookingGroupId, sessionId, merchantAccountId: hold.merchantAccountId })
}

/** Call only with a signature-verified Connect Event. */
export function stripeCardSetupSignal(event: Stripe.Event, livemode: boolean): Signal | null {
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.expired") return null
  const session = event.data.object
  const groupId = session.metadata?.card_reserve_ref
  return groupId && groupId.length <= 200
    && session.mode === "setup" && event.livemode === livemode && session.livemode === livemode
    && stripeMerchantId(event.account) && stripeCheckoutId(session.id)
    ? { groupId, sessionId: session.id, merchantAccountId: event.account!, type: event.type } : null
}
