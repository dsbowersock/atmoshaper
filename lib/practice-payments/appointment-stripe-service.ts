import "server-only"

import { after } from "next/server"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { randomUUID } from "node:crypto"
import type { Prisma } from "@prisma/client"
import type Stripe from "stripe"
import { calendarAccessForMember, calendarRequestLocationWhere } from "@/lib/calendar-location-permissions"
import { prisma } from "@/lib/prisma"
import { appointmentPilotReceiptScope, canAccessAppointmentPilotRecord, canStartAppointmentPilotPayment, canStartPublicStripeAppointmentPayment, isCurrentAppointmentPilotActor } from "@/lib/practice-payments/pilot-access"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { canDispatchPrepayment } from "./booking-prepayment"
import { bookingCreditPaymentSelect, bookingCreditReceiptSelect, giftCreditPaymentRemainder, stripeBookingCreditMerchantKey } from "./booking-credits"
import { CARD_RESERVE_POLICY } from "./booking-card-reserve"
import { lockBookingPrepayment, settleBookingPrepayment } from "./booking-prepayment-service"
import {
  STRIPE_SAFE_REPLAY_MS, appointmentCheckoutAttemptId, appointmentCheckoutState, buildAppointmentCheckout, stripeCheckoutId,
} from "./stripe-appointment-checkout"
import {
  APPOINTMENT_PAYMENT_PATH, stripeHostedUrl, stripeSellerIdentityKey, verifyStripeMerchant, type StripeSeller,
} from "./stripe-appointment-provider"

const FIRST_DISPATCH_LEASE_MS = 30_000

const paymentAppointment = {
  fixedLocationId: true, bookingLocation: true, bookingTimezone: true, bookingLocationAddress: true, bookingLocationHours: true,
  id: true, startsAt: true, practiceId: true, status: true, serviceName: true,
  practiceClient: { select: { displayName: true, userId: true } },
  originalMerchantPracticeId: true, originalMerchantLabel: true, originalStripeMerchantId: true, originalSquareMerchantId: true,
  servicePriceCents: true, serviceCurrency: true,
  bookingGroupId: true, bookingGroup: { select: { prepayment: true, creditRedemption: { select: { ...bookingCreditReceiptSelect, ...bookingCreditPaymentSelect } } } },
  serviceItems: { select: { servicePriceCents: true, serviceCurrency: true } },
  departures: {
    where: { state: { notIn: ["RESOLVED", "CANCELLED"] } },
    select: { state: true, proposedMerchantPracticeId: true, proposedMerchantLabel: true },
  },
  practice: { select: { name: true, timezone: true, stripeMerchant: true } },
  stripePayment: {
    include: { attempts: { orderBy: { sequence: "desc" }, take: 1 } },
  },
} satisfies Prisma.AppointmentSelect

type ReceptionScope = { practiceId: string; receiptMode?: boolean }
type AppointmentRow = Prisma.AppointmentGetPayload<{ select: typeof paymentAppointment }>

function checkoutAppointmentWhere(userId: string, appointmentId: string, reception?: ReceptionScope) {
  return { id: appointmentId, ...(reception ? { practiceId: reception.practiceId } : { practiceClient: { userId } }) }
}

/** Resolve the frozen connection, using recorded Stripe evidence for older appointments. */
async function recordedAppointmentMerchant(db: Prisma.TransactionClient, appointment: AppointmentRow) {
  const { originalMerchantPracticeId, originalStripeMerchantId, practice, practiceId } = appointment
  if (!originalMerchantPracticeId || appointment.originalSquareMerchantId) return null
  if (originalMerchantPracticeId === practiceId) {
    const merchant = practice.stripeMerchant
    if (!merchant) return null
    if (originalStripeMerchantId) return merchant.id === originalStripeMerchantId ? merchant : null
    // Early practice Stripe bookings had a business snapshot and no connection
    // ID. Only a saved payment or hold proves which account was linked then.
    const payment = appointment.stripePayment
    if (payment) return payment.merchantAccountId === merchant.accountId && payment.livemode === merchant.livemode ? merchant : null
    const hold = appointment.bookingGroup?.prepayment
    if (hold) return hold.paymentProvider === "STRIPE" && hold.merchantRef === merchant.id
      && hold.merchantAccountId === merchant.accountId && hold.livemode === merchant.livemode ? merchant : null
    return null
  }
  if (!originalStripeMerchantId) return null
  const merchant = await db.practiceStripeMerchant.findUnique({ where: { practiceId: originalMerchantPracticeId } })
  return merchant?.id === originalStripeMerchantId ? merchant : null
}

/** Match the frozen seller against a current Owner role or current merchant-specific grant. */
async function receptionAppointmentScopes(db: Prisma.TransactionClient, userId: string, practiceId: string) {
  if (!canAccessAppointmentPilotRecord("owner", userId, practiceId)) return null
  const member = await db.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId, userId } },
    select: { role: true, calendarAccessOverride: true, practice: { select: { calendarRoleDefaults: true } }, receptionGrants: { select: { merchantId: true, merchant: { select: { practiceId: true } } } } },
  })
  if (member?.role !== "OWNER" && member?.role !== "STAFF") return null
  // The membership read supplies candidate seller IDs. Each sensitive query must
  // recheck the corresponding current role and grant in its own WHERE clause.
  const scopes: Prisma.AppointmentWhereInput[] = member.receptionGrants.map(({ merchantId, merchant }) => ({
    originalMerchantPracticeId: merchant.practiceId,
    ...(merchant.practiceId === practiceId
      ? { OR: [{ originalStripeMerchantId: null }, { originalStripeMerchantId: merchantId }] }
      : { originalStripeMerchantId: merchantId }),
    practice: { memberships: { some: {
      userId, role: { in: ["OWNER", "STAFF"] },
      receptionGrants: { some: { merchantId } },
    } } },
  }))
  if (member.role === "OWNER") scopes.push({
    originalMerchantPracticeId: practiceId,
    practice: { memberships: { some: { userId, role: "OWNER" } } },
  })
  const visibility = calendarRequestLocationWhere(calendarAccessForMember(member).view)
  return scopes.map((scope) => ({ ...scope, ...visibility }))
}

export async function loadPaymentAppointment(
  userId: string, appointmentId: string, db: Prisma.TransactionClient = prisma, reception?: ReceptionScope,
) {
  const where: Prisma.AppointmentWhereInput = {
    ...appointmentPilotReceiptScope(reception ? "owner" : "buyer", userId),
    ...checkoutAppointmentWhere(userId, appointmentId, reception),
  }
  if (reception) {
    const scopes = await receptionAppointmentScopes(db, userId, reception.practiceId)
    if (!scopes?.length) return null
    where.OR = scopes
    if (reception.receiptMode !== undefined) where.stripePayment = { livemode: reception.receiptMode }
  }
  const appointment = await db.appointment.findFirst({ where, select: paymentAppointment })
  if (!appointment) return null
  const merchant = await recordedAppointmentMerchant(db, appointment)
  return { ...appointment, merchant }
}

/** List ordinary balances and receipts for only the actor's current reception merchants. */
export async function listReceptionAppointments(userId: string, practiceId: string, page = 1, receiptMode?: boolean) {
  const merchantScopes = await receptionAppointmentScopes(prisma, userId, practiceId)
  if (!merchantScopes) return null
  const pageSize = 30
  const rows = await prisma.appointment.findMany({
    where: { practiceId, originalSquareMerchantId: null, ...(receiptMode !== undefined ? { stripePayment: { livemode: receiptMode } } : {}), AND: [
      { OR: merchantScopes },
      appointmentPilotReceiptScope("owner", userId),
      { OR: [
        { status: { in: ["CONFIRMED", "COMPLETED"] }, departures: { none: { state: "TRANSFERRED" } },
          OR: [{ bookingGroupId: null }, { bookingGroup: { prepayment: { is: null }, OR: [{ creditRedemption: { is: null } }, { creditRedemption: { giftState: "APPLIED", serviceAmountCents: { gt: prisma.bookingCreditRedemption.fields.amountCents } } }] } },
            { bookingGroup: { prepayment: { state: "CONFIRMED", policyVersion: CARD_RESERVE_POLICY } } }] },
        { stripePayment: { paidAt: { not: null } } },
      ] },
    ] },
    select: { id: true, startsAt: true, originalMerchantLabel: true, serviceName: true,
      practiceClient: { select: { displayName: true } }, stripePayment: { select: { paidAt: true } },
      bookingPrepaymentAnchor: { select: { depositTotalCents: true } },
    },
    orderBy: [{ startsAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize + 1,
  })
  return { appointments: rows.slice(0, pageSize), hasOlder: rows.length > pageSize }
}

type PaymentAppointment = NonNullable<Awaited<ReturnType<typeof loadPaymentAppointment>>>

function activeCheckout(attempt: { state: string } | null | undefined) {
  return attempt?.state === "RESERVED" || attempt?.state === "PENDING"
}

/** Use the complete, recorded USD service amount, including the bundle's line items. */
export function appointmentStripeAmount(appointment: Pick<PaymentAppointment, "serviceItems" | "servicePriceCents" | "serviceCurrency">) {
  const items = appointment.serviceItems.length ? appointment.serviceItems : [appointment]
  if (items.some((item) => item.servicePriceCents == null || item.servicePriceCents < 0 || item.serviceCurrency?.toLowerCase() !== "usd")) return null
  const amountCents = items.reduce((total, item) => total + (item.servicePriceCents ?? 0), 0)
  return amountCents >= 50 && amountCents <= 99_999_999 ? amountCents : null
}

/** A confirmed card-only reservation permits ordinary payment. Other holds keep their payment gates. */
export function paymentRequiredHold(appointment: PaymentAppointment | null | undefined) {
  const hold = appointment?.bookingGroup?.prepayment
  return hold?.policyVersion === CARD_RESERVE_POLICY && hold.state === "CONFIRMED" ? null : hold
}

/** This public release admits Checkout for a payment-required booking, with ordinary pay-at-visit collection unchanged. */
function usesPublicStripeCheckout(appointment: PaymentAppointment, userId: string) {
  return paymentRequiredHold(appointment)?.paymentProvider === "STRIPE" && canStartPublicStripeAppointmentPayment(
    userId, appointment.practiceId, appointment.originalMerchantPracticeId,
  )
}

export function canStartClientStripeCheckout(appointment: PaymentAppointment, userId: string) {
  return usesPublicStripeCheckout(appointment, userId)
    || canStartAppointmentPilotPayment("buyer", userId, appointment.practiceId, appointment.originalMerchantPracticeId)
}

async function canDispatchAppointmentStripeCheckout(
  tx: Prisma.TransactionClient, appointment: PaymentAppointment, userId: string, reception: boolean, newReceptionCheckout: boolean,
) {
  return (!reception && usesPublicStripeCheckout(appointment, userId)) || await isCurrentAppointmentPilotActor(
    tx, reception ? "owner" : "buyer", userId, appointment.practiceId, appointment.originalMerchantPracticeId,
    newReceptionCheckout ? appointment.practiceClient : undefined,
  )
}

/** Offer ordinary payment only for the appointment's own charging business and current terms. */
export function appointmentStripeQuote(appointment: PaymentAppointment, reception = false) {
  const { merchant, originalMerchantPracticeId, originalMerchantLabel, stripePayment } = appointment
  const current = stripePayment?.attempts[0]
  // A proposal freezes new checkout, but a dispatch claim can still recover
  // its original key while that appointment and charging business remain current.
  const recovering = activeCheckout(current) && Boolean(current?.dispatchStartedAt)
  const hold = paymentRequiredHold(appointment)
  if (hold?.policyVersion === CARD_RESERVE_POLICY) return null
  if (hold && (reception || hold.anchorAppointmentId !== appointment.id || hold.state !== "AWAITING_PAYMENT"
    || !hold.expiresAt || hold.expiresAt <= new Date() || appointment.status !== "REQUESTED"
    || !merchant || hold.merchantRef !== merchant.id || hold.merchantAccountId !== merchant.accountId
    || hold.livemode !== merchant.livemode || hold.sellerIdentityKey !== merchant.sellerIdentityKey
    || (!current?.sessionId && !current?.dispatchStartedAt && !canDispatchPrepayment(hold.expiresAt)))) return null
  if ((!hold && appointment.status !== "CONFIRMED" && !(reception && appointment.status === "COMPLETED"))
    || !originalMerchantLabel || merchant?.practiceId !== originalMerchantPracticeId
    || !merchant?.accountId || merchant.collectionEnabled === false || stripePayment?.paidAt
    || (reception && appointment.departures.some((departure) => departure.state === "TRANSFERRED"))
    || appointment.departures.some((departure) => (!recovering || departure.state === "TRANSFERRED")
      && ((departure.proposedMerchantPracticeId && departure.proposedMerchantPracticeId !== originalMerchantPracticeId)
      || (departure.proposedMerchantLabel && departure.proposedMerchantLabel !== originalMerchantLabel)))) return null

  const credit = appointment.bookingGroup?.creditRedemption
  const serviceAmount = appointmentStripeAmount(appointment)
  const amountCents = credit
    ? giftCreditPaymentRemainder(credit, appointment.id, "STRIPE", merchant, stripeBookingCreditMerchantKey(merchant))
    : hold?.amountCents ?? serviceAmount
  if (credit && (credit.serviceAmountCents !== serviceAmount || (hold && hold.amountCents !== amountCents))) return null
  if (amountCents === null
    || (stripePayment && (stripePayment.merchantAccountId !== merchant.accountId
      || stripePayment.livemode !== merchant.livemode || stripePayment.amountCents !== amountCents
      || stripePayment.currency !== "usd"))) return null
  return { amountCents, merchant, merchantLabel: originalMerchantLabel }
}

type CheckoutConsent = StripeSeller & { merchantRef: string; sellerIdentityKey: string; amountCents: number }
type CheckoutConfig = { stripe: Stripe; livemode: boolean; origin: string }

type CheckoutQuote = NonNullable<ReturnType<typeof appointmentStripeQuote>>

/** A prior attestation loses authority when the confirmer ceases to be a practice Owner. */
export async function isCurrentStripeSellerConfirmation(
  db: Prisma.TransactionClient, merchant: CheckoutQuote["merchant"], sellerIdentityKey: string,
) {
  return merchant.sellerIdentityKey === sellerIdentityKey && Boolean(merchant.sellerConfirmedById
    && await db.practiceMembership.findFirst({
      where: { practiceId: merchant.practiceId, userId: merchant.sellerConfirmedById, role: "OWNER" },
      select: { id: true },
    }))
}

function matchesSeller(attempt: { sellerName: string | null; statementDescriptor: string | null }, seller: StripeSeller) {
  return attempt.sellerName === seller.sellerName && attempt.statementDescriptor === seller.statementDescriptor
}

/** Show only the active account's currently attested Stripe public identity. */
export async function confirmedAppointmentStripeSeller(appointment: PaymentAppointment, quote: CheckoutQuote, config: CheckoutConfig) {
  const accountId = quote.merchant.accountId
  if (!accountId || !quote.merchant.sellerConfirmedById || !quote.merchant.sellerIdentityKey) return null
  const verification = await verifyStripeMerchant(config.stripe, quote.merchant, config.livemode)
  if (verification.state !== "READY") return null
  const { seller } = verification
  const sellerIdentityKey = stripeSellerIdentityKey(accountId, seller)
  if (!await isCurrentStripeSellerConfirmation(prisma, quote.merchant, sellerIdentityKey)) return null
  const current = appointment.stripePayment?.attempts[0]
  if (current && activeCheckout(current) && current.dispatchStartedAt && !matchesSeller(current, seller)) return null
  return { ...seller, sellerIdentityKey }
}

async function assertCheckoutConsent(
  tx: Prisma.TransactionClient, appointment: PaymentAppointment | null, consent: CheckoutConsent, livemode: boolean, reception = false,
) {
  const quote = appointment && appointmentStripeQuote(appointment, reception)
  if (!quote?.merchant.accountId || quote.merchant.livemode !== livemode
    || quote.merchant.id !== consent.merchantRef || quote.amountCents !== consent.amountCents
    || stripeSellerIdentityKey(quote.merchant.accountId, consent) !== consent.sellerIdentityKey
    || !await isCurrentStripeSellerConfirmation(tx, quote.merchant, consent.sellerIdentityKey)) {
    throw new Error("This appointment payment is unavailable.")
  }
  return { ...quote, accountId: quote.merchant.accountId }
}

async function verifyCheckoutSeller(quote: CheckoutQuote, consent: CheckoutConsent, config: CheckoutConfig) {
  const verification = await verifyStripeMerchant(config.stripe, quote.merchant, config.livemode)
  if (verification.state !== "READY" || !matchesSeller(verification.seller, consent)) {
    throw new Error("The original Stripe merchant is unavailable.")
  }
  return verification.seller
}

/** Match practice ownership locking order used by departure, booking and scheduling operations. */
async function lockAppointmentCheckout(tx: Prisma.TransactionClient, userId: string, appointmentId: string, reception?: ReceptionScope) {
  const scope = await tx.appointment.findFirst({
    where: checkoutAppointmentWhere(userId, appointmentId, reception),
    select: { practiceId: true, originalMerchantPracticeId: true, bookingGroupId: true },
  })
  if (!scope) return null
  const merchantPracticeId = scope.originalMerchantPracticeId ?? scope.practiceId
  await tx.$queryRaw`SELECT id FROM "Practice" WHERE id IN (${scope.practiceId}, ${merchantPracticeId}) ORDER BY id FOR NO KEY UPDATE`
  if (scope.bookingGroupId) await lockBookingPrepayment(tx, scope.bookingGroupId)
  await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${appointmentId} FOR UPDATE`
  await lockPaymentReceipt(tx, appointmentId)
  const appointment = await loadPaymentAppointment(userId, appointmentId, tx, reception)
  return appointment?.practiceId === scope.practiceId && appointment.originalMerchantPracticeId === scope.originalMerchantPracticeId ? appointment : null
}

async function lockPaymentReceipt(tx: Prisma.TransactionClient, appointmentId: string) {
  await tx.$queryRaw`SELECT "appointmentId" FROM "AppointmentStripePayment" WHERE "appointmentId" = ${appointmentId} FOR UPDATE`
}

type CheckoutAttempt = Prisma.AppointmentStripeCheckoutAttemptGetPayload<{ include: { payment: true } }>

function attemptScope(attempt: CheckoutAttempt) {
  return { ...attempt.payment, id: attempt.id, sessionId: attempt.sessionId, bookingExpiresAt: attempt.bookingExpiresAt }
}

/** Persist one confirmed receipt. In-flight, delayed and failed deliveries never regress paid state. */
async function persistStripeSession(tx: Prisma.TransactionClient, attempt: CheckoutAttempt, session: Stripe.Checkout.Session, type?: string) {
  const result = appointmentCheckoutState(attemptScope(attempt), session, type)
  if ((type === "checkout.session.async_payment_succeeded" && result.state !== "PAID")
    || (type === "checkout.session.async_payment_failed" && result.state === "PENDING")
    || (type === "checkout.session.expired" && result.state === "PENDING")) {
    throw new Error("Stripe Checkout has not converged with its terminal event.")
  }
  if (attempt.payment.paidAt) {
    if (result.state === "PAID" && attempt.payment.paymentIntentId !== result.paymentIntentId) {
      throw new Error("Stripe returned conflicting payment receipts.")
    }
    return []
  }
  if (result.state === "PAID") {
    await tx.appointmentStripePayment.update({
      where: { appointmentId: attempt.appointmentId },
      data: { paymentIntentId: result.paymentIntentId, paidAt: new Date(),
        sellerName: attempt.sellerName, statementDescriptor: attempt.statementDescriptor },
    })
  }
  // A delayed snapshot cannot reopen an expired or definitively failed attempt.
  if ((attempt.state === "EXPIRED" || attempt.state === "FAILED") && result.state !== "PAID") return []
  await tx.appointmentStripeCheckoutAttempt.update({
    where: { id: attempt.id }, data: { state: result.state, sessionId: session.id, firstDispatchToken: null },
  })
  if (!attempt.bookingExpiresAt) return []
  const hold = await tx.bookingPrepayment.findUnique({ where: { anchorAppointmentId: attempt.appointmentId } })
  if (!hold || hold.expiresAt?.getTime() !== attempt.bookingExpiresAt.getTime()
    || hold.merchantAccountId !== attempt.payment.merchantAccountId || hold.amountCents !== attempt.payment.amountCents
    || hold.livemode !== attempt.payment.livemode) throw new Error("Stripe Checkout does not match the saved booking hold.")
  return settleBookingPrepayment(tx, hold, result.state)
}

function retrieveStripeSession(stripe: Stripe, accountId: string, sessionId: string) {
  return stripe.checkout.sessions.retrieve(sessionId, { expand: ["payment_intent"] }, { stripeAccount: accountId })
}

/** A committed dispatch claim is the only authority to send or recover this exact Checkout key. */
export async function startAppointmentCheckout(
  userId: string, appointmentId: string, consent: CheckoutConsent, config: CheckoutConfig, reception?: ReceptionScope,
) {
  const prepared = await prisma.$transaction(async (tx) => {
    const appointment = await lockAppointmentCheckout(tx, userId, appointmentId, reception)
    const current = appointment?.stripePayment?.attempts[0]
    const previousActive = current && activeCheckout(current) ? current : null
    const resumesCheckout = previousActive && matchesSeller(previousActive, consent) ? previousActive : null
    const canResume = resumesCheckout?.sessionId
    if (!appointment || !await canDispatchAppointmentStripeCheckout(tx, appointment, userId, Boolean(reception),
      Boolean(reception && !canResume))) throw new Error("Online payment is unavailable.")
    const quote = await assertCheckoutConsent(tx, appointment, consent, config.livemode, Boolean(reception))
    if (resumesCheckout) return resumesCheckout
    const hold = paymentRequiredHold(appointment)
    // A void preparation without dispatch proof cannot have collected a deposit.
    const undispatchedVoid = current?.state === "VOIDED" && !current.dispatchStartedAt && !current.sessionId
    if (hold && ((current && !(hold.depositTotalCents && undispatchedVoid))
      || !hold.expiresAt || !canDispatchPrepayment(hold.expiresAt))) {
      throw new Error("The booking payment window is unavailable.")
    }
    if (previousActive?.dispatchStartedAt) throw new Error("The original Checkout requires reconciliation.")
    const seller = await verifyCheckoutSeller(quote, consent, config)
    if (previousActive) {
      // Current seller terms can supersede a preparation that provably never reached Stripe.
      await tx.appointmentStripeCheckoutAttempt.update({ where: { id: previousActive.id }, data: { state: "VOIDED" } })
    }
    if (!appointment?.stripePayment) {
      await tx.appointmentStripePayment.create({
        data: { appointmentId, merchantAccountId: quote.accountId, livemode: config.livemode, amountCents: quote.amountCents, currency: "usd" },
      })
    }
    return tx.appointmentStripeCheckoutAttempt.create({
      data: { appointmentId, returnUrl: config.origin + APPOINTMENT_PAYMENT_PATH, scopedCancelReturn: true,
        sequence: (current?.sequence ?? 0) + 1, bookingExpiresAt: hold?.expiresAt, ...seller },
    })
  }, { timeout: 21_000 })

  const firstDispatchToken = randomUUID()
  const claimed = await prisma.$transaction(async (tx) => {
    const appointment = await lockAppointmentCheckout(tx, userId, appointmentId, reception)
    const attempt = appointment?.stripePayment?.attempts[0]
    if (!appointment || !attempt || attempt.id !== prepared.id || !activeCheckout(attempt)) return false
    if (!await canDispatchAppointmentStripeCheckout(tx, appointment, userId, Boolean(reception),
      Boolean(reception && !attempt.sessionId))) return false
    const quote = await assertCheckoutConsent(tx, appointment, consent, config.livemode, Boolean(reception))
    if (attempt.returnUrl !== config.origin + APPOINTMENT_PAYMENT_PATH || !matchesSeller(attempt, consent)) {
      throw new Error("The original payment return is unavailable.")
    }
    await verifyCheckoutSeller(quote, consent, config)
    if (!attempt.dispatchStartedAt) {
      const hold = paymentRequiredHold(appointment)
      if (hold) {
        if (hold.expiresAt && !canDispatchPrepayment(hold.expiresAt)) return false
        // Publish dispatch evidence through the row used as the scheduler's fence.
        // A Serializable scheduler with a stale attempt snapshot must retry.
        await tx.bookingPrepayment.update({
          where: { bookingGroupId: hold.bookingGroupId }, data: { state: hold.state },
        })
      }
      await tx.appointmentStripeCheckoutAttempt.update({
        where: { id: attempt.id }, data: { dispatchStartedAt: new Date(), firstDispatchToken },
      })
    } else if (attempt.firstDispatchToken && Date.now() - attempt.dispatchStartedAt.getTime() >= FIRST_DISPATCH_LEASE_MS) {
      // Retire a crashed dispatcher's proof before a different request can POST.
      // This write commits separately so a failed recovery cannot revive that proof.
      await tx.appointmentStripeCheckoutAttempt.update({
        where: { id: attempt.id }, data: { firstDispatchToken: null },
      })
    }
    return true
  }, { timeout: 21_000 })
  if (!claimed) return null

  const outcome = await prisma.$transaction(async (tx) => {
    // Use the same locks as merchant disablement, grant changes and appointment handoff.
    const appointment = await lockAppointmentCheckout(tx, userId, appointmentId, reception)
    if (appointment?.stripePayment?.paidAt) return null
    const attempt = await tx.appointmentStripeCheckoutAttempt.findUniqueOrThrow({
      where: { id: prepared.id }, include: { payment: true },
    })
    if (!attempt.dispatchStartedAt || !activeCheckout(attempt) || attempt.payment.paidAt) return null

    const ownsFirstDispatch = attempt.firstDispatchToken === firstDispatchToken
    if (attempt.firstDispatchToken && !ownsFirstDispatch) return null

    try {
      if (!appointment || !await canDispatchAppointmentStripeCheckout(tx, appointment, userId, Boolean(reception),
        Boolean(reception && !attempt.sessionId))) throw new Error("Online payment is unavailable.")
      const quote = await assertCheckoutConsent(tx, appointment, consent, config.livemode, Boolean(reception))
      await verifyCheckoutSeller(quote, consent, config)
    } catch (error) {
      // Only the dispatcher still holding the exclusive token can prove no create was made.
      // Legacy claims and claims with a retired token may have spent the original key.
      if (ownsFirstDispatch && attempt.state === "RESERVED" && !attempt.sessionId) {
        await tx.appointmentStripeCheckoutAttempt.update({
          where: { id: attempt.id }, data: { state: "VOIDED", dispatchStartedAt: null, firstDispatchToken: null },
        })
      }
      return { error }
    }

    let sessionId = attempt.sessionId
    if (!sessionId) {
      if (Date.now() - attempt.dispatchStartedAt.getTime() >= STRIPE_SAFE_REPLAY_MS
        || (attempt.bookingExpiresAt && !canDispatchPrepayment(attempt.bookingExpiresAt))) {
        if (ownsFirstDispatch && attempt.bookingExpiresAt) {
          // The exclusive first dispatcher missed the cutoff before any POST.
          await tx.appointmentStripeCheckoutAttempt.update({
            where: { id: attempt.id }, data: { state: "VOIDED", dispatchStartedAt: null, firstDispatchToken: null },
          })
          return { error: new Error("The booking payment window is unavailable.") }
        }
        throw new Error("The original Checkout requires reconciliation.")
      }
      const scope = { ...attemptScope(attempt), depositTotalCents: paymentRequiredHold(appointment)?.depositTotalCents }
      const { params, options } = buildAppointmentCheckout(scope, attempt.returnUrl, attempt.scopedCancelReturn)
      let createError: { error: unknown } | undefined
      try {
        const created = await config.stripe.checkout.sessions.create({ ...params, expand: ["payment_intent"] }, options)
        if (!stripeCheckoutId(created.id)) throw new Error("Stripe did not create a valid Checkout Session.")
        sessionId = created.id
      } catch (error) {
        createError = { error }
      }
      // An attempted POST consumes proof of non-dispatch even if Stripe timed out.
      // The original marker and request parameters still support same-key recovery.
      if (attempt.firstDispatchToken) {
        await tx.appointmentStripeCheckoutAttempt.update({
          where: { id: attempt.id }, data: { firstDispatchToken: null },
        })
      }
      if (createError) return createError
    }
    if (!sessionId) return null

    let session: Stripe.Checkout.Session
    try {
      // Stripe can replay an originally open response. Check the exact Session before offering its URL.
      session = await retrieveStripeSession(config.stripe, attempt.payment.merchantAccountId, sessionId)
      if (session.id !== sessionId) throw new Error("Stripe did not return the requested Checkout Session.")
    } catch (error) {
      return { error }
    }
    const confirmedEventIds = await persistStripeSession(tx, attempt, session)
    return { confirmedEventIds, url: session.status === "open"
      && (!attempt.bookingExpiresAt || attempt.bookingExpiresAt > new Date())
      ? stripeHostedUrl(session.url, "checkout.stripe.com") : null }
  }, { timeout: 29_000 })
  if (outcome && "error" in outcome) throw outcome.error
  const confirmedEventIds = outcome?.confirmedEventIds ?? []
  await Promise.all(confirmedEventIds.map((id) => pushCalendarEventToGoogleBestEffort(id)))
  if (confirmedEventIds.length) after(() => dispatchWaitlistCancellationReleases(confirmedEventIds))
  return outcome?.url ?? null
}

type ReceiptSignal = { attemptId: string; sessionId: string; merchantAccountId: string; type: string }

/** Resolve Connect events against the exact attempt and retrieve the Session in the recorded account. */
export async function reconcileAppointmentCheckout(stripe: Stripe, livemode: boolean, signal: ReceiptSignal) {
  const attempt = await prisma.appointmentStripeCheckoutAttempt.findUnique({
    where: { id: signal.attemptId }, include: { payment: true },
  })
  if (!attempt?.dispatchStartedAt || attempt.payment.livemode !== livemode || attempt.payment.merchantAccountId !== signal.merchantAccountId
    || (attempt.sessionId && attempt.sessionId !== signal.sessionId)) return
  const session = await retrieveStripeSession(stripe, signal.merchantAccountId, signal.sessionId)
  if (session.id !== signal.sessionId) throw new Error("Stripe did not return the requested Checkout Session.")

  const confirmedEventIds = await prisma.$transaction(async (tx) => {
    if (attempt.bookingExpiresAt) {
      const hold = await tx.bookingPrepayment.findUnique({ where: { anchorAppointmentId: attempt.appointmentId } })
      if (hold) await lockBookingPrepayment(tx, hold.bookingGroupId)
    }
    await lockPaymentReceipt(tx, attempt.appointmentId)
    const current = await tx.appointmentStripeCheckoutAttempt.findUniqueOrThrow({ where: { id: attempt.id }, include: { payment: true } })
    return persistStripeSession(tx, current, session, signal.type)
  })
  await Promise.all(confirmedEventIds.map((id) => pushCalendarEventToGoogleBestEffort(id)))
  if (confirmedEventIds.length) after(() => dispatchWaitlistCancellationReleases(confirmedEventIds))
}

/** Return query parameters have no authority unless they match the signed-in client's saved Session. */
export async function reconcileAppointmentCheckoutReturn(
  stripe: Stripe, livemode: boolean, userId: string, attemptId: string, sessionId: string,
) {
  if (!appointmentCheckoutAttemptId(attemptId) || !stripeCheckoutId(sessionId)) return null
  const attempt = await prisma.appointmentStripeCheckoutAttempt.findFirst({
    where: { id: attemptId, sessionId, dispatchStartedAt: { not: null }, payment: { livemode,
      appointment: { ...appointmentPilotReceiptScope("buyer", userId), practiceClient: { userId } } } },
    include: { payment: true },
  })
  if (!attempt) return null
  // A repeat return reads the local receipt and avoids unnecessary provider calls.
  if (!attempt.payment.paidAt) {
    await reconcileAppointmentCheckout(stripe, livemode, {
      attemptId, sessionId, merchantAccountId: attempt.payment.merchantAccountId, type: "",
    }).catch(() => undefined)
  }
  return attempt.appointmentId
}

/** Resolve a return reference only against a saved Session and current reception access. */
async function findReceptionCheckoutReturn(userId: string, livemode: boolean, attemptId: string, sessionId?: string) {
  if (!appointmentCheckoutAttemptId(attemptId) || (sessionId !== undefined && !stripeCheckoutId(sessionId))) return null
  const target = await prisma.appointmentStripeCheckoutAttempt.findUnique({
    where: { id: attemptId },
    select: { payment: { select: { appointment: { select: { practiceId: true } } } } },
  })
  if (!target) return null
  const { practiceId } = target.payment.appointment
  const scopes = await receptionAppointmentScopes(prisma, userId, practiceId)
  if (!scopes?.length) return null
  const attempt = await prisma.appointmentStripeCheckoutAttempt.findFirst({
    where: {
      id: attemptId, sessionId: sessionId ?? { not: null }, dispatchStartedAt: { not: null },
      payment: { livemode, appointment: { ...appointmentPilotReceiptScope("owner", userId), practiceId, OR: scopes } },
    },
    include: { payment: true },
  })
  return attempt && { practiceId, attempt }
}

/** A buyer cancel redirect can locate the request. Releasing a hold uses the deadline or a verified Stripe outcome. */
export async function locateClientCheckoutReturn(userId: string, livemode: boolean, attemptId: string) {
  if (!appointmentCheckoutAttemptId(attemptId)) return null
  const attempt = await prisma.appointmentStripeCheckoutAttempt.findFirst({
    where: { id: attemptId, bookingExpiresAt: { not: null }, sessionId: { not: null }, payment: { livemode,
      appointment: { ...appointmentPilotReceiptScope("buyer", userId), practiceClient: { userId } } } },
    select: { appointmentId: true },
  })
  return attempt?.appointmentId ?? null
}

/** A cancellation return only locates the authorized appointment and never records a payment outcome. */
export async function locateReceptionCheckoutReturn(userId: string, livemode: boolean, attemptId: string) {
  const found = await findReceptionCheckoutReturn(userId, livemode, attemptId)
  return found && { practiceId: found.practiceId, appointmentId: found.attempt.appointmentId }
}

/** Checkout returns can reveal a receipt only to reception currently authorized for this appointment. */
export async function reconcileReceptionCheckoutReturn(
  stripe: Stripe, livemode: boolean, userId: string, attemptId: string, sessionId: string,
) {
  const found = await findReceptionCheckoutReturn(userId, livemode, attemptId, sessionId)
  if (!found) return null
  const { practiceId, attempt } = found
  if (!attempt.payment.paidAt) {
    await reconcileAppointmentCheckout(stripe, livemode, {
      attemptId, sessionId, merchantAccountId: attempt.payment.merchantAccountId, type: "",
    }).catch(() => undefined)
  }
  return { practiceId, appointmentId: attempt.appointmentId }
}
