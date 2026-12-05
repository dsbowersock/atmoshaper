import "server-only"

import type { AppointmentNoShowFee, Prisma } from "@prisma/client"
import { allowsCalendarLocation } from "@/lib/calendar-location-permissions"
import { prisma } from "@/lib/prisma"
import { canStartAppointmentPilotPayment, isCurrentAppointmentPilotActor } from "@/lib/practice-payments/pilot-access"
import { buildSavedCardCharge } from "./provider-contracts"
import { feeAudit } from "./no-show-fee-stripe"
import {
  cardReserveScope, feeCalendarRole, findFeeAppointment, hasOriginalFeeContext, lockFeeAppointment, reviewedAppointmentFee,
  type FeeAppointment,
} from "./no-show-fee-review"
import { authorizedSquareSeller, verifySquareCollection } from "./square-appointment-merchant"
import { squareFeePaymentOutcome, squareProviderId } from "./square-appointment-contract"
import { SquareFeeDeclinedError, squareRequest, type SquareConfig } from "./square-appointment-provider"
import { originalSquareBookingLocation, squareBookingRouteReady } from "./square-booking-policy"

type Db = Prisma.TransactionClient
type Sale = { id?: string; location_id?: string; customer_id?: string; reference_id?: string; status?: string;
  amount_money?: { amount?: number; currency?: string }; total_money?: { amount?: number; currency?: string } }

function originalSquareFee(appointment: FeeAppointment) {
  const scope = cardReserveScope(appointment)
  return scope?.hold.paymentProvider === "SQUARE" && scope.consent.squareCardId && scope.consent.customerId
    ? { ...scope, customerId: scope.consent.customerId, cardId: scope.consent.squareCardId } : null
}

export async function squareFeeMerchantAccess(appointment: FeeAppointment, userId: string, db: Db = prisma) {
  const scope = originalSquareFee(appointment)
  if (!scope || !hasOriginalFeeContext(appointment)) return null
  const member = await feeCalendarRole(userId, appointment.practiceId, db)
  if (!member || !allowsCalendarLocation(member.access.view, appointment.fixedLocationId ?? null)
    || (member.role === "THERAPIST" && appointment.therapistId !== userId)) return null
  const merchant = await db.practiceSquareMerchant.findFirst({
    where: { id: scope.hold.merchantRef, practiceId: scope.merchantPracticeId, merchantId: scope.hold.merchantAccountId,
      mode: scope.hold.livemode ? "production" : "sandbox" },
    include: { practice: { select: { independentOwnerId: true, memberships: {
      where: { userId, role: "OWNER" }, select: { id: true },
    } } } },
  })
  const locationId = merchant && originalSquareBookingLocation(scope.hold, merchant)
  if (!merchant || !locationId) return null
  const ownsSeller = merchant.practice.memberships.length > 0
    && (merchant.practiceId === appointment.practiceId || merchant.practice.independentOwnerId === userId)
  const grant = member.role !== "THERAPIST" && await db.practiceSquareNoShowGrant.findUnique({
    where: { membershipId_merchantId: { membershipId: member.id, merchantId: merchant.id } }, select: { membershipId: true },
  })
  return ownsSeller || grant ? { ...scope, merchant, locationId } : null
}

export function mayWaiveSquareFee(operation: AppointmentNoShowFee | null | false) {
  return !operation || operation.state === "RECOVERY_READY" || (operation.state === "RESERVED" && !operation.dispatchStartedAt)
}

/** An explicit reviewed fee can cross the dispatch fence only once. */
export async function decideSquareAppointmentFee(userId: string, practiceId: string, appointmentId: string,
  decision: "charge" | "waive", amountCents: number, config: SquareConfig | null) {
  if (!canStartAppointmentPilotPayment("owner", userId, practiceId)) throw new Error("Fee review unavailable.")
  const initial = await findFeeAppointment({ id: appointmentId, practiceId })
  if (!initial || !await squareFeeMerchantAccess(initial, userId)) throw new Error("Fee review unavailable.")
  const claim = await prisma.$transaction(async (tx) => {
    const current = await lockFeeAppointment(tx, initial)
    const scope = current && await squareFeeMerchantAccess(current, userId, tx)
    if (!current || !scope || (current.status !== "NO_SHOW" && current.status !== "CANCELLED")) throw new Error("Fee review unavailable.")
    if (!await isCurrentAppointmentPilotActor(tx, "owner", userId, current.practiceId, scope.merchantPracticeId,
      decision === "charge" ? current.practiceClient : undefined)) {
      throw new Error("Fee review unavailable.")
    }
    const operation = current.noShowFee
    if (operation?.state === "WAIVED" || operation?.state === "PAID") return null
    const review = reviewedAppointmentFee(current)
    if (decision === "waive" ? !(operation ? operation.amountCents === amountCents : review?.eligible && review.additionalChargeCents === amountCents)
      : !review?.eligible || review.additionalChargeCents !== amountCents || amountCents < 50) {
      throw new Error("Review the original fee and current payment history.")
    }
    if (decision === "waive") {
      if (!mayWaiveSquareFee(operation)) throw new Error("Square has yet to verify the existing charge.")
      await tx.appointmentNoShowFee.upsert({
        where: { appointmentId },
        create: { appointmentId, actorUserId: userId, state: "WAIVED", outcome: current.status, amountCents },
        update: { state: "WAIVED" },
      })
      await feeAudit(tx, current, userId, "waived")
      return null
    }
    if (!config || scope.merchant.locationId !== scope.locationId || !squareBookingRouteReady(scope.merchant, config, true)) {
      throw new Error("Square fee collection unavailable.")
    }
    if (operation && (operation.state !== "RESERVED" || operation.amountCents !== amountCents
      || operation.outcome !== current.status || operation.dispatchStartedAt)) return null
    const token = await verifySquareCollection(tx, scope.merchant, config)
    const dispatchStartedAt = new Date()
    const claimed = await tx.appointmentNoShowFee.upsert({
      where: { appointmentId },
      create: { appointmentId, actorUserId: userId, state: "RESERVED", outcome: current.status, amountCents, dispatchStartedAt },
      update: { dispatchStartedAt, actorUserId: userId },
    })
    if (!operation) await feeAudit(tx, current, userId, "charge_authorized")
    return { operationId: claimed.operationId, token, dispatchStartedAt, grantAt: scope.merchant.authorizedAt?.getTime(),
      sellerName: scope.merchant.sellerName, locationName: scope.merchant.locationName }
  }, { timeout: 25_000 })
  if (!claim || !config) return
  await prisma.$transaction(async (tx) => {
    const current = await lockFeeAppointment(tx, initial)
    const operation = current?.noShowFee
    if (!current || !operation || operation.operationId !== claim.operationId || operation.state !== "RESERVED"
      || operation.dispatchStartedAt?.getTime() !== claim.dispatchStartedAt.getTime()) return
    const scope = await squareFeeMerchantAccess(current, userId, tx)
    const review = reviewedAppointmentFee(current)
    if (!scope || !await isCurrentAppointmentPilotActor(tx, "owner", userId, current.practiceId, scope.merchantPracticeId, current.practiceClient)
      || scope.merchant.locationId !== scope.locationId || !squareBookingRouteReady(scope.merchant, config, true)
      || scope.merchant.sellerName !== claim.sellerName || scope.merchant.locationName !== claim.locationName
      || scope.merchant.authorizedAt?.getTime() !== claim.grantAt || current.status !== operation.outcome
      || !review?.eligible || review.additionalChargeCents !== operation.amountCents) {
      await tx.appointmentNoShowFee.update({ where: { appointmentId }, data: { dispatchStartedAt: null } })
      return
    }
    try {
      const merchantRef = scope.hold.merchantAccountId
      const connectionRef = scope.hold.merchantRef
      const clientRef = current.practiceClientId
      const environment = scope.hold.livemode ? "live" : "sandbox"
      const request = buildSavedCardCharge({
        connection: { provider: "square", status: "READY", capabilityVerified: true, practiceId: scope.merchantPracticeId,
          id: connectionRef, merchantRef, locationRef: scope.locationId, environment },
        operation: { id: operation.operationId, clientRef, practiceId: scope.merchantPracticeId, connectionRef, merchantRef,
          provider: "square", environment, currency: "USD", amountCents: operation.amountCents, purpose: "NO_SHOW",
          reviewConfirmed: true, reviewRef: operation.operationId, dispatchState: "RESERVED" },
        source: { practiceId: scope.merchantPracticeId, merchantRef, provider: "square", clientRef, active: true, revokedAt: null,
          paymentMethodRef: scope.cardId, customerRef: scope.customerId, authorizesFee: true, usage: "off_session" },
      })
      const { payment } = await squareRequest<{ payment?: Sale }>(config, request.path, claim.token, request.body)
      if (!payment?.id || !squareProviderId(payment.id) || payment.reference_id !== operation.operationId
        || payment.customer_id !== scope.customerId || payment.location_id !== scope.locationId) {
        throw new Error("Square has yet to verify the original fee.")
      }
      await readSquareFeeOutcome(tx, current, operation, scope, scope.locationId, config, claim.token, payment.id)
    } catch (error) {
      if (!(error instanceof SquareFeeDeclinedError)) throw error
      await writeSquareFeeOutcome(tx, current, operation, "RECOVERY_READY")
    }
  }, { timeout: 25_000 })
}

async function writeSquareFeeOutcome(tx: Db, appointment: FeeAppointment, operation: AppointmentNoShowFee,
  state: "PAID" | "RECOVERY_READY", paymentId?: string) {
  if (operation.state === "PAID" || operation.state === "WAIVED" || operation.state === state) return
  await tx.appointmentNoShowFee.update({ where: { appointmentId: appointment.id }, data: {
    state, squarePaymentId: paymentId, ...(state === "PAID" && { paidAt: new Date() }),
  } })
  await feeAudit(tx, appointment, null, state === "PAID" ? "paid" : "payment_needed")
}

async function readSquareFeeOutcome(tx: Db, appointment: FeeAppointment, operation: AppointmentNoShowFee,
  scope: NonNullable<ReturnType<typeof originalSquareFee>>, locationId: string, config: SquareConfig, token: string, paymentId: string) {
  const { payment } = await squareRequest<{ payment?: Sale }>(config, "/v2/payments/" + encodeURIComponent(paymentId), token)
  const state = squareFeePaymentOutcome({ ...operation, customerId: scope.customerId, locationId }, payment, paymentId)
  if (!state) {
    if (payment?.id === paymentId && payment.reference_id === operation.operationId && payment.customer_id === scope.customerId
      && payment.location_id === locationId && (payment.status === "PENDING" || payment.status === "APPROVED")) {
      await tx.appointmentNoShowFee.update({ where: { appointmentId: appointment.id }, data: { squarePaymentId: paymentId } })
      return
    }
    throw new Error("Square has yet to verify the original fee.")
  }
  await writeSquareFeeOutcome(tx, appointment, operation, state, paymentId)
}

/** Find the single original payment in the frozen dispatch window, including later pages. */
async function findSquareFeePayment(config: SquareConfig, token: string,
  fee: AppointmentNoShowFee & { dispatchStartedAt: Date }, locationId: string, customerId: string) {
  const params = new URLSearchParams({ location_id: locationId, total: String(fee.amountCents), sort_order: "ASC", limit: "100",
    begin_time: new Date(fee.dispatchStartedAt.getTime() - 60_000).toISOString(),
    end_time: new Date(fee.dispatchStartedAt.getTime() + 15 * 60_000).toISOString() })
  let found: string | undefined
  const seen = new Set<string>()
  for (;;) {
    const { payments, cursor } = await squareRequest<{ payments?: Sale[]; cursor?: string }>(
      config, "/v2/payments?" + params, token,
    )
    for (const payment of Array.isArray(payments) ? payments : []) {
      if (payment.reference_id !== fee.operationId || payment.customer_id !== customerId || payment.location_id !== locationId) continue
      if (!squareProviderId(payment.id) || (found && found !== payment.id)) return
      found = payment.id
    }
    if (!cursor) return found
    if (seen.has(cursor)) return
    seen.add(cursor)
    params.set("cursor", cursor)
  }
}

/** An authorized status check can resolve an ambiguous send without initiating another charge. */
export async function checkSquareFeeStatus(config: SquareConfig, userId: string, practiceId: string, appointmentId: string) {
  const initial = await findFeeAppointment({ id: appointmentId, practiceId })
  if (!initial || !await squareFeeMerchantAccess(initial, userId)) throw new Error("Fee review unavailable.")
  const search = await prisma.$transaction(async (tx) => {
    const current = await lockFeeAppointment(tx, initial)
    const fee = current?.noShowFee
    const scope = current && await squareFeeMerchantAccess(current, userId, tx)
    if (!scope || !fee?.dispatchStartedAt || fee.state !== "RESERVED") return
    const token = fee.squarePaymentId ? null : await authorizedSquareSeller(tx, scope.merchant, config)
    return { fee: { ...fee, dispatchStartedAt: fee.dispatchStartedAt }, scope, token }
  }, { timeout: 25_000 })
  if (!search) return
  const { fee: originalFee, scope: originalScope, token } = search
  // A high-volume provider search can span many requests. Release the locks while reading pages.
  const paymentId = originalFee.squarePaymentId
    ?? (token && await findSquareFeePayment(config, token, originalFee, originalScope.locationId, originalScope.customerId))
  if (!paymentId) return

  await prisma.$transaction(async (tx) => {
    const current = await lockFeeAppointment(tx, initial)
    const fee = current?.noShowFee
    const scope = current && await squareFeeMerchantAccess(current, userId, tx)
    if (!current || !scope || !fee?.dispatchStartedAt || fee.state !== "RESERVED"
      || fee.operationId !== originalFee.operationId || fee.amountCents !== originalFee.amountCents
      || fee.dispatchStartedAt.getTime() !== originalFee.dispatchStartedAt.getTime()
      || scope.merchant.id !== originalScope.merchant.id || scope.locationId !== originalScope.locationId
      || scope.customerId !== originalScope.customerId || (fee.squarePaymentId && fee.squarePaymentId !== paymentId)) return
    const currentToken = await authorizedSquareSeller(tx, scope.merchant, config)
    await readSquareFeeOutcome(tx, current, fee, scope, scope.locationId, config, currentToken, paymentId)
  }, { timeout: 25_000 })
}

/** Authenticate and reread the original processor payment before accepting a reordered or duplicate event. */
export async function reconcileSquareFeeEvent(config: SquareConfig, signal: {
  merchantId: string; referenceId?: string; paymentId: string | null; type: string; locationId: string | null;
}) {
  const { referenceId, paymentId } = signal
  if (!paymentId || (signal.type !== "payment.created" && signal.type !== "payment.updated")) return false
  const operation = await prisma.appointmentNoShowFee.findUnique({
    where: referenceId && /^[a-f0-9-]{36}$/.test(referenceId) ? { operationId: referenceId } : { squarePaymentId: paymentId },
    select: { appointmentId: true, operationId: true },
  })
  if (!operation) return false
  const initial = await findFeeAppointment({ id: operation.appointmentId })
  const scope = initial && originalSquareFee(initial)
  if (!initial || !scope) return false
  if (scope.hold.merchantAccountId !== signal.merchantId || scope.hold.livemode !== (config.mode === "production")) return true
  await prisma.$transaction(async (tx) => {
    const current = await lockFeeAppointment(tx, initial)
    const fee = current?.noShowFee
    const original = current && originalSquareFee(current)
    if (!current || !fee?.dispatchStartedAt || !original || fee.operationId !== operation.operationId
      || fee.state === "WAIVED" || (fee.squarePaymentId && fee.squarePaymentId !== paymentId)) return
    if (fee.state === "PAID") return
    const merchant = await tx.practiceSquareMerchant.findUnique({ where: { id: original.hold.merchantRef } })
    const locationId = merchant && originalSquareBookingLocation(original.hold, merchant)
    if (!merchant || !locationId || merchant.practiceId !== original.merchantPracticeId || merchant.merchantId !== signal.merchantId
      || (signal.locationId && locationId !== signal.locationId)) return
    const token = await authorizedSquareSeller(tx, merchant, config)
    await readSquareFeeOutcome(tx, current, fee, original, locationId, config, token, paymentId)
  }, { timeout: 25_000 })
  return true
}
