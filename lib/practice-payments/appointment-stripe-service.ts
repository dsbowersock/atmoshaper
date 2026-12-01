import "server-only"
import type { Prisma } from "@prisma/client"
import type Stripe from "stripe"
import { prisma } from "@/lib/prisma"
import {
  appointmentCheckoutAttemptId, appointmentCheckoutState, buildAppointmentCheckout, stripeCheckoutId,
} from "./stripe-appointment-checkout"
import { APPOINTMENT_PAYMENT_PATH, stripeHostedUrl, verifyStripeMerchant } from "./stripe-appointment-provider"

const SAME_KEY_RETRY_MS = 23 * 60 * 60 * 1000

const paymentAppointment = {
  id: true, startsAt: true, practiceId: true, status: true,
  originalMerchantPracticeId: true, originalMerchantLabel: true,
  servicePriceCents: true, serviceCurrency: true,
  serviceItems: { select: { servicePriceCents: true, serviceCurrency: true } },
  departures: {
    where: { state: { notIn: ["RESOLVED", "CANCELLED"] } },
    select: { proposedMerchantPracticeId: true, proposedMerchantLabel: true },
  },
  practice: { select: { name: true, timezone: true, stripeMerchant: true } },
  stripePayment: {
    include: { attempts: { orderBy: { sequence: "desc" }, take: 1 } },
  },
} satisfies Prisma.AppointmentSelect

export function loadPaymentAppointment(userId: string, appointmentId: string, db: Prisma.TransactionClient = prisma) {
  return db.appointment.findFirst({
    where: { id: appointmentId, practiceClient: { userId } }, select: paymentAppointment,
  })
}

type PaymentAppointment = NonNullable<Awaited<ReturnType<typeof loadPaymentAppointment>>>

/** Eligible for this appointment's recorded practice merchant, with a completely priced USD snapshot. */
export function appointmentStripeQuote(appointment: PaymentAppointment) {
  const { practice, originalMerchantPracticeId, originalMerchantLabel, stripePayment } = appointment
  const merchant = practice.stripeMerchant
  if (appointment.status !== "CONFIRMED" || originalMerchantPracticeId !== appointment.practiceId || !originalMerchantLabel
    || !merchant?.accountId || stripePayment?.paidAt
    || appointment.departures.some((departure) =>
      (departure.proposedMerchantPracticeId && departure.proposedMerchantPracticeId !== originalMerchantPracticeId)
      || (departure.proposedMerchantLabel && departure.proposedMerchantLabel !== originalMerchantLabel))) return null

  const items = appointment.serviceItems.length ? appointment.serviceItems : [appointment]
  if (items.some((item) => item.servicePriceCents == null || item.servicePriceCents < 0 || item.serviceCurrency?.toLowerCase() !== "usd")) return null
  const amountCents = items.reduce((total, item) => total + (item.servicePriceCents ?? 0), 0)
  if (amountCents < 50 || amountCents > 99_999_999
    || (stripePayment && (stripePayment.merchantAccountId !== merchant.accountId
      || stripePayment.livemode !== merchant.livemode || stripePayment.amountCents !== amountCents
      || stripePayment.currency !== "usd"))) return null
  return { amountCents, merchant, merchantLabel: originalMerchantLabel }
}

type CheckoutConsent = { merchantRef: string; merchantLabel: string; amountCents: number }
type CheckoutConfig = { stripe: Stripe; livemode: boolean; origin: string }

function assertCheckoutConsent(appointment: PaymentAppointment | null, consent: CheckoutConsent, livemode: boolean) {
  const quote = appointment && appointmentStripeQuote(appointment)
  if (!quote?.merchant.accountId || quote.merchant.livemode !== livemode
    || quote.merchant.id !== consent.merchantRef || quote.amountCents !== consent.amountCents
    || quote.merchantLabel !== consent.merchantLabel) throw new Error("This appointment payment is unavailable.")
  return { ...quote, accountId: quote.merchant.accountId }
}

/** Match practice ownership locking order used by departure, booking and scheduling operations. */
async function lockAppointmentCheckout(tx: Prisma.TransactionClient, userId: string, appointmentId: string) {
  const appointment = await tx.appointment.findFirst({ where: { id: appointmentId, practiceClient: { userId } }, select: { practiceId: true } })
  if (!appointment) return null
  await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${appointment.practiceId} FOR NO KEY UPDATE`
  await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${appointmentId} FOR UPDATE`
  await lockPaymentReceipt(tx, appointmentId)
  return loadPaymentAppointment(userId, appointmentId, tx)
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
      data: { paymentIntentId: result.paymentIntentId, paidAt: new Date() },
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

/** Reserve the immutable receipt and attempt before the provider call so a lost reply can reuse its exact key. */
export async function startAppointmentCheckout(
  userId: string, appointmentId: string, consent: CheckoutConsent, config: CheckoutConfig,
) {
  const reservation = await prisma.$transaction(async (tx) => {
    const appointment = await lockAppointmentCheckout(tx, userId, appointmentId)
    const quote = assertCheckoutConsent(appointment, consent, config.livemode)
    if (!appointment?.stripePayment) {
      await tx.appointmentStripePayment.create({
        data: { appointmentId, merchantAccountId: quote.accountId, livemode: config.livemode, amountCents: quote.amountCents, currency: "usd" },
      })
    }
    const current = appointment?.stripePayment?.attempts[0]
    if (current && (current.state === "RESERVED" || current.state === "PENDING")) return current
    return tx.appointmentStripeCheckoutAttempt.create({
      data: { appointmentId, returnUrl: config.origin + APPOINTMENT_PAYMENT_PATH, sequence: (current?.sequence ?? 0) + 1 },
    })
  })

  return prisma.$transaction(async (tx) => {
    const appointment = await lockAppointmentCheckout(tx, userId, appointmentId)
    const quote = assertCheckoutConsent(appointment, consent, config.livemode)
    if (await verifyStripeMerchant(config.stripe, quote.merchant, config.livemode) !== "READY") {
      throw new Error("The original Stripe merchant is unavailable.")
    }
    const attempt = await tx.appointmentStripeCheckoutAttempt.findUniqueOrThrow({
      where: { id: reservation.id }, include: { payment: true },
    })
    if (attempt.state !== "RESERVED" && attempt.state !== "PENDING") return null
    if (attempt.returnUrl !== config.origin + APPOINTMENT_PAYMENT_PATH) throw new Error("The original payment return is unavailable.")

    let sessionId = attempt.sessionId
    if (!sessionId) {
      if (Date.now() - attempt.createdAt.getTime() >= SAME_KEY_RETRY_MS) throw new Error("The original Checkout requires reconciliation.")
      const { params, options } = buildAppointmentCheckout(attemptScope(attempt), attempt.returnUrl)
      const created = await config.stripe.checkout.sessions.create({ ...params, expand: ["payment_intent"] }, options)
      if (!stripeCheckoutId(created.id)) throw new Error("Stripe did not create a valid Checkout Session.")
      sessionId = created.id
    }
    // Stripe can replay an originally open response. Read the exact Session's current state before offering its URL.
    const session = await retrieveStripeSession(config.stripe, quote.accountId, sessionId)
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
  if (!attempt || attempt.payment.livemode !== livemode || attempt.payment.merchantAccountId !== signal.merchantAccountId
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
    where: { id: attemptId, sessionId, payment: { livemode, appointment: { practiceClient: { userId } } } },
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
