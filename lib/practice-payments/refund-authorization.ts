import "server-only"

import { createHash } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { getCalendarLocationAccess } from "@/app/calendar/actions/access"
import { allowsCalendarLocation } from "@/lib/calendar-location-permissions"
import { prisma } from "@/lib/prisma"
import { loadPaymentAppointment } from "./appointment-stripe-service"
import { lockBookingPrepayment } from "./booking-prepayment-service"
import { lockSquarePractices } from "./square-appointment-merchant"
import { squareConfig } from "./square-appointment-provider"
import { loadSquareAppointment } from "./square-appointment-service"
import { appointmentStripeConfig } from "./stripe-appointment-provider"

export type RefundProvider = "stripe" | "square"
type RefundScope = { userId: string; practiceId: string; appointmentId: string; provider: RefundProvider }
type RefundReceipt = {
  merchant: string
  merchantRef: string
  merchantAccount: string
  location: string | null
  mode: string
  paymentRef: string
  paidAt: Date
  amountCents: number
  currency: string
}

const REFUND_ACTION = "APPOINTMENT_REFUND_AUTHORIZED"

function stripeRefundReceipt(current: Awaited<ReturnType<typeof loadPaymentAppointment>>, livemode: boolean): RefundReceipt | null {
  const payment = current?.stripePayment
  const merchant = current?.merchant
  const seller = payment?.sellerName || current?.originalMerchantLabel
  if (!payment?.paidAt || !payment.paymentIntentId || !seller || !merchant?.accountId
    || merchant.accountId !== payment.merchantAccountId || merchant.livemode !== payment.livemode || payment.livemode !== livemode) return null
  return {
    merchant: seller, merchantRef: merchant.id, merchantAccount: payment.merchantAccountId, location: null,
    mode: livemode ? "live" : "test", paymentRef: payment.paymentIntentId,
    paidAt: payment.paidAt, amountCents: payment.amountCents, currency: payment.currency.toUpperCase(),
  }
}

function squareRefundReceipt(current: Awaited<ReturnType<typeof loadSquareAppointment>>): RefundReceipt | null {
  const payment = current?.appointment.squarePayment
  const merchant = current?.merchant
  if (!payment?.paidAt || !payment.paymentId || !payment.locationId || !payment.sellerName || payment.orderCanceledAt
    || current?.appointment.stripePayment || !merchant || merchant.id !== payment.merchantRef
    || merchant.merchantId !== payment.merchantId || merchant.mode !== payment.mode) return null
  return {
    merchant: payment.sellerName, merchantRef: merchant.id, merchantAccount: payment.merchantId, location: payment.locationId,
    mode: payment.mode, paymentRef: payment.paymentId, paidAt: payment.paidAt,
    amountCents: payment.amountCents, currency: payment.currency.toUpperCase(),
  }
}

async function originalReceipt(db: Prisma.TransactionClient, scope: RefundScope) {
  const { provider, userId, appointmentId, practiceId } = scope
  if (provider === "square") {
    const config = squareConfig()
    return config && squareRefundReceipt(await loadSquareAppointment({ userId, practiceId }, appointmentId, config, db))
  }
  const config = appointmentStripeConfig()
  return config && stripeRefundReceipt(await loadPaymentAppointment(userId, appointmentId, db, {
    practiceId, receiptMode: config.livemode,
  }), config.livemode)
}

/** A grouped receipt requires visibility and refund authority for every location included in that payment. */
async function refundHandoff(db: Prisma.TransactionClient, scope: RefundScope) {
  const { userId, practiceId, appointmentId, provider } = scope
  const target = await db.appointment.findFirst({
    where: { id: appointmentId, practiceId },
    select: { eventId: true, fixedLocationId: true, bookingGroupId: true, originalMerchantPracticeId: true },
  })
  if (!target?.originalMerchantPracticeId) return null
  const access = await getCalendarLocationAccess(db, practiceId, userId)
  if (access.role !== "OWNER" && access.role !== "STAFF") return null
  const locations = target.bookingGroupId ? [target, ...await db.appointment.findMany({
    where: { bookingGroupId: target.bookingGroupId, practiceId },
    select: { fixedLocationId: true },
  })] : [target]
  if (!locations.every(({ fixedLocationId }) => allowsCalendarLocation(access.view, fixedLocationId)
    && allowsCalendarLocation(access.refund, fixedLocationId))) return null

  const receipt = await originalReceipt(db, scope)
  if (!receipt || receipt.amountCents <= 0 || receipt.currency !== "USD") return null
  const receiptKey = createHash("sha256").update(JSON.stringify([provider, appointmentId, receipt])).digest("hex")
  const audit = await db.calendarAuditLog.findFirst({
    where: { practiceId, eventId: target.eventId, action: REFUND_ACTION },
    select: { id: true, metadata: true },
  })
  return { target, receipt, receiptKey, audit }
}

/** Reveal the payment reference only for a matching authorized handoff. */
export async function loadAppointmentRefundHandoff(scope: RefundScope) {
  const result = await refundHandoff(prisma, scope)
  if (!result) return null
  const { receipt, receiptKey, audit } = result
  const metadata = audit?.metadata as { receiptKey?: unknown; amountCents?: unknown } | null
  const approved = audit && metadata?.receiptKey === receiptKey && typeof metadata.amountCents === "number"
    ? { reference: audit.id, paymentRef: receipt.paymentRef, amountCents: metadata.amountCents } : null
  if (audit && !approved) return null
  return { merchant: receipt.merchant, amountCents: receipt.amountCents, receiptKey, approved }
}

/** Commit one authorization for the exact settled receipt. The original merchant executes the refund separately. */
export async function authorizeAppointmentRefund(scope: RefundScope, displayedReceipt: string, amountCents: number) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 1) return false
  const { appointmentId, practiceId, provider, userId } = scope
  return prisma.$transaction(async (tx) => {
    const before = await tx.appointment.findFirst({ where: { id: appointmentId, practiceId },
      select: { originalMerchantPracticeId: true, bookingGroupId: true } })
    if (!before?.originalMerchantPracticeId) return false
    await lockSquarePractices(tx, practiceId, before.originalMerchantPracticeId)
    if (before.bookingGroupId) await lockBookingPrepayment(tx, before.bookingGroupId)
    await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${appointmentId} FOR UPDATE`
    if (provider === "square") {
      await tx.$queryRaw`SELECT "appointmentId" FROM "AppointmentSquarePayment" WHERE "appointmentId" = ${appointmentId} FOR UPDATE`
    } else {
      await tx.$queryRaw`SELECT "appointmentId" FROM "AppointmentStripePayment" WHERE "appointmentId" = ${appointmentId} FOR UPDATE`
    }

    const current = await refundHandoff(tx, scope)
    if (!current || current.target.originalMerchantPracticeId !== before.originalMerchantPracticeId
      || current.target.bookingGroupId !== before.bookingGroupId || current.receiptKey !== displayedReceipt
      || amountCents > current.receipt.amountCents) return false

    if (current.audit) {
      const saved = current.audit.metadata as { receiptKey?: unknown; amountCents?: unknown } | null
      return saved?.receiptKey === displayedReceipt && saved.amountCents === amountCents
    }
    await tx.calendarAuditLog.create({ data: {
      practiceId, eventId: current.target.eventId, actorUserId: userId, action: REFUND_ACTION,
      metadata: { provider, receiptKey: current.receiptKey, amountCents, currency: current.receipt.currency,
        paidAmountCents: current.receipt.amountCents, mode: current.receipt.mode, merchantRef: current.receipt.merchantRef },
    } })
    return true
  })
}
