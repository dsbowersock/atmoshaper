import "server-only"

import Stripe from "stripe"
import type { AppointmentNoShowFee, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { writeCalendarAuditAndNotifications } from "@/app/calendar/actions/audit"
import { STRIPE_SAFE_REPLAY_MS } from "./booking-card-stripe"
import { stripeObjectId, verifiedFeeIntentOutcome } from "./booking-card-reserve"
import { buildSavedCardCharge } from "./provider-contracts"
import { isCurrentStripeSellerConfirmation } from "./appointment-stripe-service"
import { stripeSellerIdentityKey, verifyStripeMerchant } from "./stripe-appointment-provider"
import { appointmentCheckoutAttemptId, stripeMerchantId } from "./stripe-appointment-checkout"
import {
  cardReserveScope, feeMerchantAccess, findFeeAppointment, hasOriginalFeeContext, lockFeeAppointment, reviewedAppointmentFee, type FeeAppointment,
} from "./no-show-fee-review"

type Db = Prisma.TransactionClient
export type FeeStripeConfig = { stripe: Stripe; livemode: boolean; origin: string }

/** Verify the currently usable connection against the seller who received the client's consent. */
export async function verifyFeeSeller(config: FeeStripeConfig, appointment: FeeAppointment, db: Db) {
  const scope = cardReserveScope(appointment)
  if (!scope || !hasOriginalFeeContext(appointment) || scope.hold.livemode !== config.livemode) return false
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
  config: FeeStripeConfig | null,
) {
  const initial = await findFeeAppointment({ id: appointmentId, practiceId })
  if (!initial || !await feeMerchantAccess(initial, userId)) throw new Error("Fee review is unavailable.")
  const claim = await prisma.$transaction(async (tx) => {
    const appointment = await lockFeeAppointment(tx, initial)
    const scope = appointment && await feeMerchantAccess(appointment, userId, tx)
    const review = appointment && reviewedAppointmentFee(appointment)
    if (!appointment || !scope || !review?.eligible || displayedCents !== review.additionalChargeCents) {
      throw new Error("Review the current fee and payment history before continuing.")
    }
    const existing = appointment.noShowFee
    if (existing?.state === "PAID" || existing?.state === "WAIVED") return null
    if (appointment.status !== "NO_SHOW" && appointment.status !== "CANCELLED") throw new Error("A fee outcome is required.")
    if (decision === "waive") {
      if (existing && (existing.state !== "RECOVERY_READY" || existing.recoveryStartedAt)) {
        throw new Error("Verify the existing operation before waiving the fee.")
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
  }, { timeout: 20_000 })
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

async function dispatchFee(config: FeeStripeConfig, appointment: FeeAppointment, operation: AppointmentNoShowFee) {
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
    await tx.appointmentNoShowFee.update({
      where: { appointmentId: appointment.id },
      data: { state, paymentIntentId: intent.id, ...(state === "PAID" && { paidAt: new Date() }) },
    })
    if (state !== operation.state && state === "PAID") await feeAudit(tx, appointment, null, "paid")
    if (state !== operation.state && (state === "RECOVERY_REQUIRED" || state === "RECOVERY_READY")
      && operation.state === "RESERVED") await feeAudit(tx, appointment, null, "payment_needed")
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
