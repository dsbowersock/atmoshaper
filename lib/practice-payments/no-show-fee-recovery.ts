import "server-only"

import type Stripe from "stripe"
import { prisma } from "@/lib/prisma"
import { isCurrentStripeAppointmentActor } from "@/lib/practice-payments/pilot-access"
import { stripeObjectId } from "./booking-card-reserve"
import { STRIPE_SAFE_REPLAY_MS, appointmentCheckoutAttemptId, stripeCheckoutId, stripeMerchantId } from "./stripe-appointment-checkout"
import { stripeHostedUrl } from "./stripe-appointment-provider"
import { cancelUncollectedFeeIntent, feeAudit, persistFeeIntent, verifyFeeSeller, type FeeStripeConfig } from "./no-show-fee-stripe"
import { cardReserveScope, findBuyerFeeAppointment, findFeeAppointment, hasOriginalFeeContext, lockFeeAppointment, NO_SHOW_FEE_PAYMENT_PATH } from "./no-show-fee-review"

const RECOVERY_PURPOSE = "no_show_fee_recovery_v1"
type RecoverySignal = {
  operationId: string; sessionId: string; merchantAccountId: string; sequence: number
  type?: "checkout.session.completed" | "checkout.session.expired"
}

export const feeRecoveryPath = (appointmentId: string) => NO_SHOW_FEE_PAYMENT_PATH + "?appointment=" + encodeURIComponent(appointmentId)

function retrieveRecovery(stripe: Stripe, accountId: string, sessionId: string) {
  return stripe.checkout.sessions.retrieve(sessionId, { expand: ["payment_intent"] }, { stripeAccount: accountId })
}

/** Only the original buyer may replace an off-session decline with their own hosted checkout. */
export async function startClientFeeRecovery(userId: string, appointmentId: string, displayedCents: number, config: FeeStripeConfig) {
  const initial = await findBuyerFeeAppointment(userId, appointmentId)
  const original = initial?.noShowFee
  const initialScope = initial && cardReserveScope(initial)
  if (!initial || !initialScope || initialScope.hold.paymentProvider === "SQUARE" || !hasOriginalFeeContext(initial) || !original?.paymentIntentId
    || original.amountCents !== displayedCents
    || config.livemode !== initialScope.hold.livemode || !["RECOVERY_REQUIRED", "RECOVERY_READY"].includes(original.state)) return null
  if (!await isCurrentStripeAppointmentActor(prisma, "buyer", userId, initial.practiceId, initialScope.merchantPracticeId)) return null

  const stripeAccount = initialScope.hold.merchantAccountId
  if (original.state === "RECOVERY_REQUIRED") {
    // A fresh payment can never coexist with a collectible original intent.
    const intent = await cancelUncollectedFeeIntent(config, initialScope, original)
    if (await persistFeeIntent(initial, original, intent) !== "RECOVERY_READY") return null
  }

  const claim = await prisma.$transaction(async (tx) => {
    const appointment = await lockFeeAppointment(tx, initial)
    const operation = appointment?.noShowFee
    const scope = appointment && cardReserveScope(appointment)
    if (!appointment || !operation || !scope || !hasOriginalFeeContext(appointment)
      || appointment.practiceClient.userId !== userId || appointment.bookingGroup?.createdById !== userId
      || operation.operationId !== original.operationId
      || operation.state !== "RECOVERY_READY" || operation.amountCents !== displayedCents
      || !await isCurrentStripeAppointmentActor(tx, "buyer", userId, appointment.practiceId, scope.merchantPracticeId)
      || !await verifyFeeSeller(config, appointment, tx)) return null
    const current = operation.recoveryStartedAt ? operation : await tx.appointmentNoShowFee.update({
      where: { appointmentId }, data: { recoveryStartedAt: new Date(), recoveryOrigin: config.origin },
    })
    return { ...scope, operation: current }
  }, { timeout: 20_000 })
  if (!claim) return null
  const { operation, consent } = claim
  let sessionId = operation.recoverySessionId
  if (!sessionId) {
    if (!operation.recoveryStartedAt || !operation.recoveryOrigin
      || Date.now() - operation.recoveryStartedAt.getTime() >= STRIPE_SAFE_REPLAY_MS) {
      throw new Error("The original fee checkout needs processor reconciliation.")
    }
    const metadata = { purpose: RECOVERY_PURPOSE, fee_ref: operation.operationId, sequence: String(operation.recoverySequence) }
    const returnUrl = operation.recoveryOrigin + feeRecoveryPath(appointmentId)
    const session = await config.stripe.checkout.sessions.create({
      mode: "payment", payment_method_types: ["card"], customer: consent.customerId!,
      metadata, client_reference_id: operation.operationId, payment_intent_data: { metadata },
      line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: operation.amountCents,
        product_data: { name: "Reviewed appointment fee" } } }],
      success_url: returnUrl + "&session_id={CHECKOUT_SESSION_ID}", cancel_url: returnUrl,
    }, { stripeAccount, idempotencyKey: "fee_recovery_" + operation.operationId + "_" + operation.recoverySequence })
    if (!stripeCheckoutId(session.id)) throw new Error("Stripe returned an invalid fee checkout.")
    sessionId = session.id
  }
  const session = await reconcileFeeRecovery(config.stripe, config.livemode, {
    operationId: operation.operationId, sessionId, merchantAccountId: stripeAccount, sequence: operation.recoverySequence,
  })
  return session?.status === "open" ? stripeHostedUrl(session.url, "checkout.stripe.com") : null
}

/** Connected-account retrieval validates the complete frozen fee before writing a paid receipt. */
export async function reconcileFeeRecovery(stripe: Stripe, livemode: boolean, signal: RecoverySignal) {
  const operation = await prisma.appointmentNoShowFee.findUnique({ where: { operationId: signal.operationId } })
  if (!operation?.recoveryStartedAt || operation.state !== "RECOVERY_READY" || operation.recoverySequence !== signal.sequence
    || (operation.recoverySessionId && operation.recoverySessionId !== signal.sessionId)) return null
  const initial = await findFeeAppointment({ id: operation.appointmentId })
  const initialScope = initial && cardReserveScope(initial)
  if (!initial || !initialScope || initialScope.hold.paymentProvider === "SQUARE" || initialScope.hold.merchantAccountId !== signal.merchantAccountId || initialScope.hold.livemode !== livemode) return null
  const session = await retrieveRecovery(stripe, signal.merchantAccountId, signal.sessionId)
  if (session.id !== signal.sessionId || session.mode !== "payment" || session.livemode !== livemode || session.currency !== "usd"
    || session.amount_total !== operation.amountCents || session.client_reference_id !== operation.operationId
    || session.metadata?.purpose !== RECOVERY_PURPOSE || session.metadata.fee_ref !== operation.operationId
    || session.metadata.sequence !== String(signal.sequence) || stripeObjectId(session.customer) !== initialScope.consent.customerId) {
    throw new Error("Stripe checkout does not match the original fee.")
  }
  const intent = session.payment_intent
  const expanded = intent && typeof intent !== "string" ? intent : null
  const paid = session.status === "complete" && session.payment_status === "paid"
  if (paid && (!expanded || !/^pi_[A-Za-z0-9]{1,150}$/.test(expanded.id)
    || expanded.status !== "succeeded" || expanded.amount_received !== operation.amountCents || expanded.amount !== operation.amountCents
    || expanded.livemode !== livemode || expanded.currency !== "usd"
    || stripeObjectId(expanded.customer) !== initialScope.consent.customerId
    || expanded.metadata?.fee_ref !== operation.operationId || expanded.metadata?.sequence !== String(signal.sequence))) {
    throw new Error("Stripe has not verified successful fee payment.")
  }
  // A definitively expired and unpaid checkout can be replaced by a new buyer action.
  const expired = session.status === "expired" && session.payment_status === "unpaid"
    && (!intent || (expanded?.status === "canceled" && expanded.amount_received === 0))
  await prisma.$transaction(async (tx) => {
    const appointment = await lockFeeAppointment(tx, initial)
    const current = appointment?.noShowFee
    if (!appointment || !current || current.operationId !== operation.operationId || current.state !== "RECOVERY_READY"
      || current.recoverySequence !== signal.sequence || (current.recoverySessionId && current.recoverySessionId !== session.id)) return
    if ((signal.type === "checkout.session.completed" && !paid) || (signal.type === "checkout.session.expired" && !expired)) {
      throw new Error("Stripe fee checkout has not converged with its terminal event.")
    }
    await tx.appointmentNoShowFee.update({
      where: { appointmentId: operation.appointmentId },
      data: paid ? { state: "PAID", paidAt: new Date(), recoverySessionId: session.id, recoveryPaymentIntentId: expanded!.id }
        : expired ? { recoverySessionId: null, recoveryStartedAt: null, recoveryOrigin: null, recoverySequence: { increment: 1 } }
          : { recoverySessionId: session.id },
    })
    if (paid) await feeAudit(tx, appointment, null, "paid")
  })
  return session
}

/** Signed Connect messages only locate the previously reserved fee recovery. */
export function stripeFeeRecoverySignal(event: Stripe.Event, livemode: boolean): RecoverySignal | null {
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.expired") return null
  const session = event.data.object
  const metadata = session.metadata
  const sequence = Number(metadata?.sequence)
  if (metadata?.purpose !== RECOVERY_PURPOSE || !appointmentCheckoutAttemptId(metadata.fee_ref)
    || !Number.isSafeInteger(sequence) || sequence < 1 || session.client_reference_id !== metadata.fee_ref
    || event.livemode !== livemode || session.livemode !== livemode || !stripeMerchantId(event.account)
    || !stripeCheckoutId(session.id)) return null
  return { operationId: metadata.fee_ref, sessionId: session.id, merchantAccountId: event.account!, sequence, type: event.type }
}

export async function reconcileClientFeeRecovery(stripe: Stripe, mode: boolean, userId: string, appointmentId: string, sessionId: string) {
  if (!stripeCheckoutId(sessionId)) return
  const row = await findBuyerFeeAppointment(userId, appointmentId)
  const fee = row?.noShowFee
  const scope = row && cardReserveScope(row)
  if (!fee || !scope || fee.recoverySessionId !== sessionId) return
  await reconcileFeeRecovery(stripe, mode, { operationId: fee.operationId, sessionId, sequence: fee.recoverySequence,
    merchantAccountId: scope.hold.merchantAccountId })
}
