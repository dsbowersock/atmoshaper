import "server-only"

import Stripe from "stripe"
import type { AppointmentNoShowFee, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { canStartStripeAppointmentPayment, isCurrentStripeAppointmentActor } from "@/lib/practice-payments/pilot-access"
import { writeCalendarAuditAndNotifications } from "@/app/calendar/actions/audit"
import { stripeObjectId, verifiedFeeIntentOutcome } from "./booking-card-reserve"
import { buildSavedCardCharge } from "./provider-contracts"
import { isCurrentStripeSellerConfirmation } from "./appointment-stripe-service"
import { stripeSellerIdentityKey, verifyStripeMerchant } from "./stripe-appointment-provider"
import { STRIPE_SAFE_REPLAY_MS, appointmentCheckoutAttemptId, stripeMerchantId } from "./stripe-appointment-checkout"
import {
  cardReserveScope, feeMerchantAccess, findFeeAppointment, hasOriginalFeeContext, lockFeeAppointment, reviewedAppointmentFee, type FeeAppointment,
} from "./no-show-fee-review"

type Db = Prisma.TransactionClient
export type FeeStripeConfig = { stripe: Stripe; livemode: boolean; origin: string }
type FeeProcessor = Pick<FeeStripeConfig, "stripe" | "livemode">

/** The merchant may waive before buyer recovery claims a Checkout dispatch. */
export function mayWaiveFeeOperation(operation: AppointmentNoShowFee | null, canReconcile: boolean) {
  return !operation || (!operation.recoveryStartedAt && (operation.state === "RECOVERY_READY"
    || (operation.state === "RECOVERY_REQUIRED" && Boolean(operation.paymentIntentId) && canReconcile)))
}

/** Verify the currently usable connection against the seller who received the client's consent. */
export async function verifyFeeSeller(config: FeeProcessor, appointment: FeeAppointment, db: Db) {
  const scope = cardReserveScope(appointment)
  if (!scope || scope.hold.paymentProvider === "SQUARE" || !hasOriginalFeeContext(appointment) || scope.hold.livemode !== config.livemode) return false
  const merchant = await db.practiceStripeMerchant.findUnique({ where: { id: scope.hold.merchantRef } })
  if (!merchant?.collectionEnabled || merchant.accountId !== scope.hold.merchantAccountId
    || merchant.practiceId !== scope.merchantPracticeId || merchant.livemode !== config.livemode
    || !await isCurrentStripeSellerConfirmation(db, merchant, scope.hold.sellerIdentityKey)) return false
  const result = await verifyStripeMerchant(config.stripe, merchant, config.livemode)
  return result.state === "READY" && stripeSellerIdentityKey(scope.hold.merchantAccountId, result.seller) === scope.hold.sellerIdentityKey
}

/** Lock scheduling, existing collections and merchant authority before recording a deliberate decision. */
export async function decideAppointmentFee(
  userId: string, practiceId: string, appointmentId: string, decision: "charge" | "waive", displayedCents: number,
  config: FeeProcessor | null,
) {
  if (!canStartStripeAppointmentPayment("owner", userId, practiceId)) throw new Error("Fee review is unavailable.")
  const initial = await findFeeAppointment({ id: appointmentId, practiceId })
  if (!initial || !await feeMerchantAccess(initial, userId)) throw new Error("Fee review is unavailable.")
  const claim = await prisma.$transaction(async (tx) => {
    const appointment = await lockFeeAppointment(tx, initial)
    const scope = appointment && await feeMerchantAccess(appointment, userId, tx)
    if (!appointment || !scope) throw new Error("Fee review is unavailable.")
    const existing = appointment.noShowFee
    if (!await isCurrentStripeAppointmentActor(tx, "owner", userId, appointment.practiceId, scope.merchantPracticeId,
      decision === "charge" && !existing?.paymentIntentId ? appointment.practiceClient : undefined)) {
      throw new Error("Fee review is unavailable.")
    }
    const review = reviewedAppointmentFee(appointment)
    const reviewedAmountMatches = decision === "waive" && existing
      ? displayedCents === existing.amountCents
      : review?.eligible && displayedCents === review.additionalChargeCents
    if (!reviewedAmountMatches) {
      throw new Error("Review the current fee and payment history before continuing.")
    }
    if (existing?.state === "PAID" || existing?.state === "WAIVED") return null
    if (appointment.status !== "NO_SHOW" && appointment.status !== "CANCELLED") throw new Error("A fee outcome is required.")
    if (decision === "waive") {
      if (!mayWaiveFeeOperation(existing, config?.livemode === scope.hold.livemode)) {
        throw new Error("Verify the existing operation before waiving the fee.")
      }
      if (existing?.state === "RECOVERY_REQUIRED" && config) {
        // Hold the recovery claim lock through processor reconciliation and the waiver write.
        const intent = await cancelUncollectedFeeIntent(config, scope, existing)
        const state = verifiedFeeIntentOutcome({ ...existing, customerId: scope.consent.customerId, livemode: config.livemode }, intent)
        if (state === "PAID") {
          await writeFeeIntentOutcome(tx, appointment, existing, intent.id, state)
          return null
        }
        if (state !== "RECOVERY_READY") throw new Error("Stripe has yet to verify cancellation of the original fee.")
      }
      await tx.appointmentNoShowFee.upsert({
        where: { appointmentId },
        create: { appointmentId, actorUserId: userId, state: "WAIVED", outcome: appointment.status, amountCents: displayedCents },
        update: { state: "WAIVED" },
      })
      await feeAudit(tx, appointment, userId, "waived")
      return null
    }
    if (!config || displayedCents < 50 || !scope.merchant.collectionEnabled || scope.hold.livemode !== config.livemode) {
      throw new Error("This fee is unavailable for online collection.")
    }
    if (existing && (existing.state !== "RESERVED" || existing.amountCents !== displayedCents
      || existing.outcome !== appointment.status || !existing.dispatchStartedAt)) return null
    if (existing?.paymentIntentId) return { appointment, operation: existing }
    if (existing?.dispatchStartedAt && Date.now() - existing.dispatchStartedAt.getTime() >= STRIPE_SAFE_REPLAY_MS) {
      throw new Error("The original fee requires processor reconciliation.")
    }
    if (!await verifyFeeSeller(config, appointment, tx)) throw new Error("The original collecting business is unavailable.")
    const operation = existing ?? await tx.appointmentNoShowFee.create({
      data: { appointmentId, actorUserId: userId, outcome: appointment.status, amountCents: displayedCents,
        state: "RESERVED", dispatchStartedAt: new Date() },
    })
    if (!existing) await feeAudit(tx, appointment, userId, "charge_authorized")
    return { appointment, operation }
  }, { timeout: decision === "waive" ? 30_000 : 20_000 })
  if (claim && config) await dispatchFee(config, claim.appointment, claim.operation)
}

export async function feeAudit(tx: Db, appointment: FeeAppointment, actorUserId: string | null, outcome: string) {
  await writeCalendarAuditAndNotifications(tx, {
    practiceId: appointment.practiceId, eventId: appointment.eventId, actorUserId,
    action: "calendar.no_show_fee." + outcome,
    recipientUserIds: appointment.practiceClient.userId && ["payment_needed", "paid", "waived"].includes(outcome)
      ? [appointment.practiceClient.userId] : [],
    payload: { action: "APPOINTMENT_FEE_" + outcome.toUpperCase(), appointmentId: appointment.id },
  })
}

async function dispatchFee(config: FeeProcessor, appointment: FeeAppointment, operation: AppointmentNoShowFee) {
  const scope = cardReserveScope(appointment)
  if (!scope) return
  const { hold, consent } = scope
  const stripeAccount = hold.merchantAccountId
  let intentId = operation.paymentIntentId
  if (!intentId) {
    // The pure processor contract fixes customer, account, amount and operation identity before I/O.
    const request = buildSavedCardCharge({
      connection: { id: hold.merchantRef, practiceId: appointment.practiceId, merchantRef: stripeAccount, provider: "stripe",
        environment: hold.livemode ? "live" : "sandbox", status: "READY", capabilityVerified: true },
      operation: { id: operation.operationId, clientRef: appointment.practiceClientId, practiceId: appointment.practiceId,
        connectionRef: hold.merchantRef, merchantRef: stripeAccount, provider: "stripe",
        environment: hold.livemode ? "live" : "sandbox", currency: "USD", amountCents: operation.amountCents,
        purpose: "NO_SHOW", reviewConfirmed: true, reviewRef: operation.operationId, dispatchState: "RESERVED" },
      source: { paymentMethodRef: consent.paymentMethodId, customerRef: consent.customerId, practiceId: appointment.practiceId,
        merchantRef: stripeAccount, provider: "stripe", clientRef: appointment.practiceClientId, active: true,
        usage: "off_session", authorizesFee: true },
    })
    try {
      const intent = await config.stripe.paymentIntents.create(request.body as Stripe.PaymentIntentCreateParams,
        { stripeAccount, idempotencyKey: operation.operationId })
      intentId = intent.id
    } catch (error) {
      if (!(error instanceof Stripe.errors.StripeCardError)) throw error
      intentId = stripeObjectId(error.payment_intent) ?? null
      if (!intentId) throw error
    }
  }
  if (!/^pi_[A-Za-z0-9]{1,150}$/.test(intentId)) throw new Error("Stripe returned an invalid fee intent.")
  const intent = await config.stripe.paymentIntents.retrieve(intentId, {}, { stripeAccount })
  if (intent.id !== intentId) throw new Error("Stripe did not return the requested fee intent.")
  await persistFeeIntent(appointment, operation, intent)
}

/** Only a verified, collectible decline is canceled, using the operation's one cancellation key. */
export async function cancelUncollectedFeeIntent(
  config: FeeProcessor, scope: NonNullable<ReturnType<typeof cardReserveScope>>, operation: AppointmentNoShowFee,
) {
  if (!operation.paymentIntentId || scope.hold.livemode !== config.livemode) throw new Error("The original fee is unavailable.")
  const stripeAccount = scope.hold.merchantAccountId
  const id = operation.paymentIntentId
  const expected = { ...operation, customerId: scope.consent.customerId, livemode: config.livemode }
  const retrieve = async () => {
    const intent = await config.stripe.paymentIntents.retrieve(id, {}, { stripeAccount })
    const state = verifiedFeeIntentOutcome(expected, intent)
    if (!state) throw new Error("The original fee could not be verified.")
    return { intent, state }
  }
  const { intent, state } = await retrieve()
  if (state !== "RECOVERY_REQUIRED") return intent
  try {
    await config.stripe.paymentIntents.cancel(id, {}, { stripeAccount, idempotencyKey: "cancel_fee_" + operation.operationId })
  } catch (error) {
    // A completion or cancellation can win the race before Stripe receives this request.
    const current = await retrieve()
    if (current.state === "PAID" || current.state === "RECOVERY_READY") return current.intent
    throw error
  }
  return (await retrieve()).intent
}

async function writeFeeIntentOutcome(
  tx: Db, appointment: FeeAppointment, operation: AppointmentNoShowFee, intentId: string,
  state: NonNullable<ReturnType<typeof verifiedFeeIntentOutcome>>,
) {
  await tx.appointmentNoShowFee.update({
    where: { appointmentId: appointment.id },
    data: { state, paymentIntentId: intentId, ...(state === "PAID" && { paidAt: new Date() }) },
  })
  if (state !== operation.state && state === "PAID") await feeAudit(tx, appointment, null, "paid")
  if (state !== operation.state && (state === "RECOVERY_REQUIRED" || state === "RECOVERY_READY")
    && operation.state === "RESERVED") await feeAudit(tx, appointment, null, "payment_needed")
}

/** Authoritative retrieval can advance a fee but cannot replace its original intent or regress a terminal result. */
export async function persistFeeIntent(initial: FeeAppointment, original: AppointmentNoShowFee, intent: Stripe.PaymentIntent) {
  return prisma.$transaction(async (tx) => {
    const appointment = await lockFeeAppointment(tx, initial)
    const operation = appointment?.noShowFee
    const scope = appointment && cardReserveScope(appointment)
    if (!appointment || !operation || !scope || operation.operationId !== original.operationId) return null
    const state = verifiedFeeIntentOutcome({ ...operation, customerId: scope.consent.customerId, livemode: scope.hold.livemode }, intent)
    if (!state) throw new Error("Stripe does not match the authorized fee operation.")
    if (operation.state === "PAID" || operation.state === "WAIVED") return operation.state
    if (operation.state === "RECOVERY_READY" && state !== "RECOVERY_READY") return operation.state
    if (operation.state === "RECOVERY_REQUIRED" && state === "RESERVED") return operation.state
    await writeFeeIntentOutcome(tx, appointment, operation, intent.id, state)
    return state
  })
}

const feeIntentEvents = new Set(["payment_intent.succeeded", "payment_intent.payment_failed",
  "payment_intent.requires_action", "payment_intent.processing", "payment_intent.canceled"])

/** This consumes only a verified Connect signal and reads the original intent from the frozen account. */
export async function reconcileFeeIntentEvent(stripe: Stripe, livemode: boolean, event: Stripe.Event) {
  if (!feeIntentEvents.has(event.type) || event.livemode !== livemode || !stripeMerchantId(event.account)) return
  const signal = event.data.object as Stripe.PaymentIntent
  const operationId = signal.metadata?.operation_ref
  if (!appointmentCheckoutAttemptId(operationId) || signal.livemode !== livemode || !/^pi_[A-Za-z0-9]{1,150}$/.test(signal.id)) return
  const operation = await prisma.appointmentNoShowFee.findUnique({ where: { operationId } })
  if (!operation?.dispatchStartedAt || (operation.paymentIntentId && operation.paymentIntentId !== signal.id)) return
  const appointment = await findFeeAppointment({ id: operation.appointmentId })
  const scope = appointment && cardReserveScope(appointment)
  if (!appointment || !scope || scope.hold.merchantAccountId !== event.account || scope.hold.livemode !== livemode) return
  const intent = await stripe.paymentIntents.retrieve(signal.id, {}, { stripeAccount: event.account })
  if (intent.id !== signal.id) throw new Error("Stripe did not return the requested fee intent.")
  await persistFeeIntent(appointment, operation, intent)
}
