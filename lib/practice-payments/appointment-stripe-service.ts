import "server-only"
import type { Prisma } from "@prisma/client"
import type Stripe from "stripe"
import { prisma } from "@/lib/prisma"
import {
  appointmentCheckoutAttemptId, appointmentCheckoutState, buildAppointmentCheckout, stripeCheckoutId,
} from "./stripe-appointment-checkout"
import {
  APPOINTMENT_PAYMENT_PATH, stripeHostedUrl, stripeSellerIdentityKey, verifyStripeMerchant, type StripeSeller,
} from "./stripe-appointment-provider"

const SAME_KEY_RETRY_MS = 23 * 60 * 60 * 1000

const paymentAppointment = {
  id: true, startsAt: true, practiceId: true, status: true, serviceName: true,
  practiceClient: { select: { displayName: true } },
  originalMerchantPracticeId: true, originalMerchantLabel: true, originalStripeMerchantId: true,
  servicePriceCents: true, serviceCurrency: true,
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

type ReceptionScope = { practiceId: string }
type AppointmentRow = Prisma.AppointmentGetPayload<{ select: typeof paymentAppointment }>
type Merchant = NonNullable<AppointmentRow["practice"]["stripeMerchant"]>

function checkoutAppointmentWhere(userId: string, appointmentId: string, reception?: ReceptionScope) {
  return { id: appointmentId, ...(reception ? { practiceId: reception.practiceId } : { practiceClient: { userId } }) }
}

/** Resolve only the frozen connection for a different business, even if unavailable. */
async function recordedAppointmentMerchant(db: Prisma.TransactionClient, appointment: AppointmentRow) {
  const { originalMerchantPracticeId, originalStripeMerchantId, practice, practiceId } = appointment
  if (!originalMerchantPracticeId) return null
  if (originalMerchantPracticeId === practiceId) {
    return !originalStripeMerchantId || practice.stripeMerchant?.id === originalStripeMerchantId ? practice.stripeMerchant : null
  }
  if (!originalStripeMerchantId) return null
  const merchant = await db.practiceStripeMerchant.findUnique({ where: { practiceId: originalMerchantPracticeId } })
  return merchant?.id === originalStripeMerchantId ? merchant : null
}

export async function loadPaymentAppointment(
  userId: string, appointmentId: string, db: Prisma.TransactionClient = prisma, reception?: ReceptionScope,
) {
  const appointment = await db.appointment.findFirst({ where: checkoutAppointmentWhere(userId, appointmentId, reception), select: paymentAppointment })
  if (!appointment) return null
  const merchant = await recordedAppointmentMerchant(db, appointment)
  if (reception && !(await canCollectAtReception(db, userId, appointment, merchant))) return null
  return { ...appointment, merchant }
}

/** Each current reception membership needs separate authority for each charging business. */
async function canCollectAtReception(db: Prisma.TransactionClient, userId: string, appointment: AppointmentRow, merchant: Merchant | null) {
  const member = await db.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId: appointment.practiceId, userId } },
    select: { id: true, role: true },
  })
  if (member?.role === "OWNER" && appointment.originalMerchantPracticeId === appointment.practiceId) return true
  if (!merchant || (member?.role !== "STAFF" && member?.role !== "OWNER")) return false
  return Boolean(await db.practiceStripeReceptionGrant.findUnique({
    where: { membershipId_merchantId: { membershipId: member.id, merchantId: merchant.id } },
    select: { merchantId: true },
  }))
}

/** List ordinary balances and receipts for only the actor's current reception merchants. */
export async function listReceptionAppointments(userId: string, practiceId: string, page = 1) {
  const member = await prisma.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId, userId } },
    select: { role: true, receptionGrants: { select: { merchantId: true, merchant: { select: { practiceId: true } } } } },
  })
  if (member?.role !== "OWNER" && member?.role !== "STAFF") return null
  const merchantScopes = member.receptionGrants.map(({ merchantId, merchant }) => ({
    originalMerchantPracticeId: merchant.practiceId,
    ...(merchant.practiceId !== practiceId ? { originalStripeMerchantId: merchantId } : {}),
  }))
  if (member.role === "OWNER") merchantScopes.push({ originalMerchantPracticeId: practiceId })
  const pageSize = 30
  const rows = await prisma.appointment.findMany({
    where: { practiceId, AND: [
      { OR: merchantScopes },
      { OR: [
        { status: { in: ["CONFIRMED", "COMPLETED"] }, departures: { none: { state: "TRANSFERRED" } } },
        { stripePayment: { paidAt: { not: null } } },
      ] },
    ] },
    select: { id: true, startsAt: true, originalMerchantLabel: true, serviceName: true,
      practiceClient: { select: { displayName: true } }, stripePayment: { select: { paidAt: true } } },
    orderBy: [{ startsAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize + 1,
  })
  return { appointments: rows.slice(0, pageSize), hasOlder: rows.length > pageSize }
}

type PaymentAppointment = NonNullable<Awaited<ReturnType<typeof loadPaymentAppointment>>>

function activeCheckout(attempt: { state: string } | null | undefined) {
  return attempt?.state === "RESERVED" || attempt?.state === "PENDING"
}

/** Use the complete, recorded USD service amount, including the bundle's line items. */
export function appointmentStripeAmount(appointment: PaymentAppointment) {
  const items = appointment.serviceItems.length ? appointment.serviceItems : [appointment]
  if (items.some((item) => item.servicePriceCents == null || item.servicePriceCents < 0 || item.serviceCurrency?.toLowerCase() !== "usd")) return null
  const amountCents = items.reduce((total, item) => total + (item.servicePriceCents ?? 0), 0)
  return amountCents >= 50 && amountCents <= 99_999_999 ? amountCents : null
}

/** Offer ordinary payment only for the appointment's own charging business and current terms. */
export function appointmentStripeQuote(appointment: PaymentAppointment, reception = false) {
  const { merchant, originalMerchantPracticeId, originalMerchantLabel, stripePayment } = appointment
  const current = stripePayment?.attempts[0]
  // A proposal freezes new checkout, but a dispatch claim can still recover
  // its original key while that appointment and charging business remain current.
  const recovering = activeCheckout(current) && Boolean(current?.dispatchStartedAt)
  if ((appointment.status !== "CONFIRMED" && !(reception && appointment.status === "COMPLETED"))
    || !originalMerchantLabel || merchant?.practiceId !== originalMerchantPracticeId
    || !merchant?.accountId || merchant.collectionEnabled === false || stripePayment?.paidAt
    || (reception && appointment.departures.some((departure) => departure.state === "TRANSFERRED"))
    || appointment.departures.some((departure) => (!recovering || departure.state === "TRANSFERRED")
      && ((departure.proposedMerchantPracticeId && departure.proposedMerchantPracticeId !== originalMerchantPracticeId)
      || (departure.proposedMerchantLabel && departure.proposedMerchantLabel !== originalMerchantLabel)))) return null

  const amountCents = appointmentStripeAmount(appointment)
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
    where: checkoutAppointmentWhere(userId, appointmentId, reception), select: { practiceId: true, originalMerchantPracticeId: true },
  })
  if (!scope) return null
  const merchantPracticeId = scope.originalMerchantPracticeId ?? scope.practiceId
  await tx.$queryRaw`SELECT id FROM "Practice" WHERE id IN (${scope.practiceId}, ${merchantPracticeId}) ORDER BY id FOR NO KEY UPDATE`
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
  return { ...attempt.payment, id: attempt.id, sessionId: attempt.sessionId }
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
    return
  }
  if (result.state === "PAID") {
    await tx.appointmentStripePayment.update({
      where: { appointmentId: attempt.appointmentId },
      data: { paymentIntentId: result.paymentIntentId, paidAt: new Date(),
        sellerName: attempt.sellerName, statementDescriptor: attempt.statementDescriptor },
    })
  }
  // A delayed snapshot cannot reopen an expired or definitively failed attempt.
  if ((attempt.state === "EXPIRED" || attempt.state === "FAILED") && result.state !== "PAID") return
  await tx.appointmentStripeCheckoutAttempt.update({
    where: { id: attempt.id }, data: { state: result.state, sessionId: session.id },
  })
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
    const quote = await assertCheckoutConsent(tx, appointment, consent, config.livemode, Boolean(reception))
    const current = appointment?.stripePayment?.attempts[0]
    const previousActive = current && activeCheckout(current) ? current : null
    if (previousActive && matchesSeller(previousActive, consent)) return previousActive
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
      data: { appointmentId, returnUrl: config.origin + APPOINTMENT_PAYMENT_PATH, sequence: (current?.sequence ?? 0) + 1, ...seller },
    })
  }, { timeout: 21_000 })

  const claimed = await prisma.$transaction(async (tx) => {
    const appointment = await lockAppointmentCheckout(tx, userId, appointmentId, reception)
    const attempt = appointment?.stripePayment?.attempts[0]
    if (!attempt || attempt.id !== prepared.id || !activeCheckout(attempt)) return false
    const quote = await assertCheckoutConsent(tx, appointment, consent, config.livemode, Boolean(reception))
    if (attempt.returnUrl !== config.origin + APPOINTMENT_PAYMENT_PATH || !matchesSeller(attempt, consent)) {
      throw new Error("The original payment return is unavailable.")
    }
    await verifyCheckoutSeller(quote, consent, config)
    if (!attempt.dispatchStartedAt) {
      await tx.appointmentStripeCheckoutAttempt.update({
        where: { id: attempt.id }, data: { dispatchStartedAt: new Date() },
      })
    }
    return true
  }, { timeout: 21_000 })
  if (!claimed) return null

  return prisma.$transaction(async (tx) => {
    // Recheck current appointment, merchant and grants after the durable claim and
    // hold both practice locks through the provider call. Revocation can win this race.
    const appointment = await lockAppointmentCheckout(tx, userId, appointmentId, reception)
    if (appointment?.stripePayment?.paidAt) return null
    const quote = await assertCheckoutConsent(tx, appointment, consent, config.livemode, Boolean(reception))
    await verifyCheckoutSeller(quote, consent, config)
    const attempt = await tx.appointmentStripeCheckoutAttempt.findUniqueOrThrow({
      where: { id: prepared.id }, include: { payment: true },
    })
    if (!attempt.dispatchStartedAt || !activeCheckout(attempt) || attempt.payment.paidAt) return null

    let sessionId = attempt.sessionId
    if (!sessionId) {
      if (Date.now() - attempt.dispatchStartedAt.getTime() >= SAME_KEY_RETRY_MS) throw new Error("The original Checkout requires reconciliation.")
      const { params, options } = buildAppointmentCheckout(attemptScope(attempt), attempt.returnUrl)
      const created = await config.stripe.checkout.sessions.create({ ...params, expand: ["payment_intent"] }, options)
      if (!stripeCheckoutId(created.id)) throw new Error("Stripe did not create a valid Checkout Session.")
      sessionId = created.id
    }
    // Stripe can replay an originally open response. Read the exact Session's current state before offering its URL.
    const session = await retrieveStripeSession(config.stripe, attempt.payment.merchantAccountId, sessionId)
    if (session.id !== sessionId) throw new Error("Stripe did not return the requested Checkout Session.")
    await persistStripeSession(tx, attempt, session)
    return session.status === "open" ? stripeHostedUrl(session.url, "checkout.stripe.com") : null
  }, { timeout: 29_000 })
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

  await prisma.$transaction(async (tx) => {
    await lockPaymentReceipt(tx, attempt.appointmentId)
    const current = await tx.appointmentStripeCheckoutAttempt.findUniqueOrThrow({ where: { id: attempt.id }, include: { payment: true } })
    await persistStripeSession(tx, current, session, signal.type)
  })
}

/** Return query parameters have no authority unless they match the signed-in client's saved Session. */
export async function reconcileAppointmentCheckoutReturn(
  stripe: Stripe, livemode: boolean, userId: string, attemptId: string, sessionId: string,
) {
  if (!appointmentCheckoutAttemptId(attemptId) || !stripeCheckoutId(sessionId)) return null
  const attempt = await prisma.appointmentStripeCheckoutAttempt.findFirst({
    where: { id: attemptId, sessionId, dispatchStartedAt: { not: null }, payment: { livemode, appointment: { practiceClient: { userId } } } },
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

/** Checkout returns can reveal a receipt only to reception currently authorized for this appointment. */
export async function reconcileReceptionCheckoutReturn(
  stripe: Stripe, livemode: boolean, userId: string, attemptId: string, sessionId: string,
) {
  if (!appointmentCheckoutAttemptId(attemptId) || !stripeCheckoutId(sessionId)) return null
  const attempt = await prisma.appointmentStripeCheckoutAttempt.findFirst({
    where: { id: attemptId, sessionId, dispatchStartedAt: { not: null }, payment: { livemode } },
    include: { payment: { include: { appointment: { select: { practiceId: true } } } } },
  })
  if (!attempt) return null
  const { practiceId } = attempt.payment.appointment
  const appointment = await loadPaymentAppointment(userId, attempt.appointmentId, prisma, { practiceId })
  if (!appointment) return null
  if (!attempt.payment.paidAt) {
    await reconcileAppointmentCheckout(stripe, livemode, {
      attemptId, sessionId, merchantAccountId: attempt.payment.merchantAccountId, type: "",
    }).catch(() => undefined)
  }
  return { practiceId, appointmentId: attempt.appointmentId }
}
