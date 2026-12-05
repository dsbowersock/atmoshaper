import "server-only"

import { after } from "next/server"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { captureWaitlistCancellationRelease, queueWaitlistCancellationRelease } from "@/lib/booking-waitlist-openings"
import type { Prisma } from "@prisma/client"
import { allowsCalendarLocation, calendarAccessForMember, calendarLocationWhere, canChangeCalendarLocation } from "@/lib/calendar-location-permissions"
import { prisma } from "@/lib/prisma"
import { appointmentPilotReceiptScope, canAccessAppointmentPilotRecord, isAppointmentPilotPractice } from "@/lib/practice-payments/pilot-access"
import { writeCalendarAuditAndNotifications } from "@/app/calendar/actions/audit"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { CARD_RESERVE_POLICY, cardReservePolicy, noShowGraceEndsAt, verifiedCancellationTime } from "./booking-card-reserve"
import { paymentPolicyKey, reviewNoShowFee } from "./domain"
import { lockBookingPrepayment } from "./booking-prepayment-service"

type Db = Prisma.TransactionClient
export const NO_SHOW_FEE_PATH = "/calendar/no-show-fees"
export const NO_SHOW_FEE_PAYMENT_PATH = NO_SHOW_FEE_PATH + "/payment"

const feeAppointment = {
  practice: { select: { timezone: true, name: true } },
  practiceClient: { select: { userId: true, displayName: true } },
  bookingGroup: { include: { prepayment: { include: { cardConsent: true } }, waitlistOpeningClaim: { select: { id: true } } } },
  noShowFee: true,
  squarePayment: true,
  departures: { where: { state: { not: "CANCELLED" } }, take: 1, select: { id: true } },
  stripePayment: { include: { attempts: { select: { state: true, dispatchStartedAt: true } } } },
} satisfies Prisma.AppointmentInclude
export type FeeAppointment = Prisma.AppointmentGetPayload<{ include: typeof feeAppointment }>

const reserveWhere: Prisma.AppointmentWhereInput = {
  bookingGroup: { prepayment: { policyVersion: CARD_RESERVE_POLICY, state: "CONFIRMED",
    cardConsent: { verifiedAt: { not: null } } } },
}

export function findFeeAppointment(where: Prisma.AppointmentWhereInput, db: Db = prisma) {
  return db.appointment.findFirst({ where: { AND: [where, reserveWhere] }, include: feeAppointment })
}

/** Only the original signed-in booking owner can view or recover this fee. */
export function findBuyerFeeAppointment(userId: string, appointmentId: string) {
  return findFeeAppointment({ ...appointmentPilotReceiptScope("buyer", userId), id: appointmentId,
    practiceClient: { userId }, bookingGroup: { createdById: userId } })
}

export async function feeCalendarRole(userId: string, practiceId: string, db: Db = prisma) {
  if (!canAccessAppointmentPilotRecord("owner", userId, practiceId)) return null
  const member = await db.practiceMembership.findUnique({ where: { practiceId_userId: { practiceId, userId } },
    select: { id: true, role: true, calendarAccessOverride: true, practice: { select: { calendarRoleDefaults: true } } } })
  if (isAppointmentPilotPractice(practiceId) && member?.role !== "OWNER") return null
  return member && (member.role === "OWNER" || member.role === "STAFF" || member.role === "THERAPIST")
    ? { ...member, access: calendarAccessForMember(member) } : null
}

export function listFeeAppointments(userId: string, practiceId: string, role: string, page = 1,
  view?: ReturnType<typeof calendarAccessForMember>["view"],
) {
  return prisma.appointment.findMany({
    where: { ...reserveWhere, practiceId, ...(view && calendarLocationWhere(view)), ...(role === "THERAPIST" && { therapistId: userId }),
      status: { in: ["CONFIRMED", "NO_SHOW", "CANCELLED"] }, departures: { none: { state: { not: "CANCELLED" } } } },
    select: { id: true, startsAt: true, serviceName: true, status: true, practice: { select: { timezone: true } } },
    orderBy: [{ startsAt: "desc" }, { id: "desc" }], skip: (page - 1) * 30, take: 31,
  })
}

export function cardReserveScope(appointment: FeeAppointment) {
  const hold = appointment.bookingGroup?.prepayment
  const consent = hold?.cardConsent
  if (!hold || hold.policyVersion !== CARD_RESERVE_POLICY || hold.state !== "CONFIRMED"
    || !consent?.verifiedAt || !consent.authorizedAt || !consent.customerId || !consent.sellerName || !appointment.originalMerchantPracticeId
    || (hold.paymentProvider === "SQUARE"
      ? !consent.squareCardId || !consent.squareSetupRef || appointment.originalSquareMerchantId !== hold.merchantRef
      : !consent.paymentMethodId || !consent.setupIntentId || !consent.statementDescriptor || Boolean(appointment.originalSquareMerchantId)
        || Boolean(appointment.originalStripeMerchantId && appointment.originalStripeMerchantId !== hold.merchantRef))
    || appointment.servicePriceCents == null || appointment.serviceCurrency?.toLowerCase() !== "usd") return null
  const policy = cardReservePolicy(consent)
  return policy ? { hold, consent, policy, priceCents: appointment.servicePriceCents,
    merchantPracticeId: appointment.originalMerchantPracticeId } : null
}

/** Changed appointments require fresh terms before any new fee or recovery dispatch. */
export function hasOriginalFeeContext(appointment: FeeAppointment) {
  return !appointment.cardReserveFeeRevokedAt && appointment.departures.length === 0
    && appointment.startsAt.getTime() === appointment.cardReserveOriginalStart?.getTime()
}

/** Shared outcome controls and the locked write use the same accepted grace and checkout gate. */
export function cardReserveOutcomeWindow(appointment: FeeAppointment) {
  const policy = cardReservePolicy(appointment.bookingGroup?.prepayment?.cardConsent)
  return {
    graceEndsAt: policy ? noShowGraceEndsAt(appointment.startsAt, policy.graceMinutes) : null,
    hasUnresolvedCheckout: Boolean(appointment.stripePayment?.attempts.some((attempt) =>
      attempt.state === "PENDING" || (attempt.state === "RESERVED" && attempt.dispatchStartedAt)))
      || Boolean(appointment.squarePayment?.dispatchStartedAt && !appointment.squarePayment.paidAt && !appointment.squarePayment.orderCanceledAt),
  }
}

/** Owning or being granted a reception account does not authorize fees on another seller's account. */
export async function feeMerchantAccess(appointment: FeeAppointment, userId: string, db: Db = prisma) {
  const scope = cardReserveScope(appointment)
  if (!scope || scope.hold.paymentProvider === "SQUARE" || !hasOriginalFeeContext(appointment)) return null
  const member = await feeCalendarRole(userId, appointment.practiceId, db)
  if (!member || !allowsCalendarLocation(member.access.view, appointment.fixedLocationId ?? null)
    || (member.role === "THERAPIST" && appointment.therapistId !== userId)) return null
  const merchant = await db.practiceStripeMerchant.findFirst({
    where: { id: scope.hold.merchantRef, practiceId: scope.merchantPracticeId,
      accountId: scope.hold.merchantAccountId, livemode: scope.hold.livemode },
    include: { practice: { select: { independentOwnerId: true, memberships: {
      where: { userId, role: "OWNER" }, select: { id: true },
    } } } },
  })
  if (!merchant) return null
  const ownsSeller = merchant.practice.memberships.length > 0
    && (merchant.practiceId === appointment.practiceId || merchant.practice.independentOwnerId === userId)
  const granted = member.role !== "THERAPIST" && await db.practiceStripeNoShowGrant.findUnique({
    where: { membershipId_merchantId: { membershipId: member.id, merchantId: merchant.id } },
    select: { membershipId: true },
  })
  return ownsSeller || granted ? { ...scope, merchant } : null
}

/** Use accepted terms and treat pending ordinary payment as unresolved before computing a fee. */
export function reviewedAppointmentFee(appointment: FeeAppointment, now = new Date()) {
  const scope = cardReserveScope(appointment)
  if (!scope || !hasOriginalFeeContext(appointment)) return null
  const { hold, consent, policy, priceCents } = scope
  if (consent.waitlistFeeWaiverOpeningId) return null
  const square = hold.paymentProvider === "SQUARE"
  const stripePayment = appointment.stripePayment
  const squarePayment = appointment.squarePayment
  const { hasUnresolvedCheckout } = cardReserveOutcomeWindow(appointment)
  if (square ? stripePayment || (squarePayment && (squarePayment.merchantRef !== hold.merchantRef
    || squarePayment.merchantId !== hold.merchantAccountId || (squarePayment.mode === "production") !== hold.livemode
    || squarePayment.currency !== "USD" || (squarePayment.paidAt && !squarePayment.paymentId)))
    : squarePayment || (stripePayment && (stripePayment.merchantAccountId !== hold.merchantAccountId
      || stripePayment.livemode !== hold.livemode || stripePayment.currency !== "usd"
      || (stripePayment.paidAt && !stripePayment.paymentIntentId)))) return null
  const payment = square ? squarePayment : stripePayment
  const receiptId = square ? squarePayment?.paymentId : stripePayment?.paymentIntentId
  if (appointment.status === "CANCELLED" && !appointment.cardReserveCancelledAt) return null
  const clientRef = appointment.practiceClientId
  const recordScope = { appointmentId: appointment.id, practiceId: appointment.practiceId, merchantRef: hold.merchantRef, provider: square ? "square" : "stripe" }
  return reviewNoShowFee({
    appointment: { ...recordScope, id: appointment.id, totalCents: priceCents, clientRef,
      startsAt: appointment.startsAt.toISOString(), canceledAt: appointment.cardReserveCancelledAt?.toISOString(),
      status: appointment.status === "CANCELLED" ? "CANCELED" : appointment.status },
    policy,
    consent: { ...recordScope, policyKey: paymentPolicyKey(policy), policyVersion: hold.policyVersion,
      acceptedAt: consent.authorizedAt!.toISOString(), authorizesFee: true, revokedAt: null },
    savedCard: { ...recordScope, clientRef, active: true },
    records: payment && (payment.paidAt || hasUnresolvedCheckout)
      ? [{ ...recordScope, id: receiptId ?? appointment.id, currency: "USD", verified: true,
        amountCents: payment.amountCents, refundedCents: 0, status: payment.paidAt ? "SUCCEEDED" : "UNKNOWN" }]
      : [],
    now: now.toISOString(),
  })
}

/** Reuse the Practice → hold → event → appointment → receipt lock order before changing outcome or reserving a fee. */
export async function lockFeeAppointment(tx: Db, initial: FeeAppointment) {
  const sellerPracticeId = initial.originalMerchantPracticeId
  if (!sellerPracticeId || !initial.bookingGroupId) return null
  await tx.$queryRaw`SELECT id FROM "Practice" WHERE id IN (${initial.practiceId}, ${sellerPracticeId}) ORDER BY id FOR NO KEY UPDATE`
  await lockBookingPrepayment(tx, initial.bookingGroupId)
  await tx.$queryRaw`SELECT id FROM "CalendarEvent" WHERE id = ${initial.eventId} FOR UPDATE`
  await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${initial.id} FOR UPDATE`
  if (initial.bookingGroup?.prepayment?.paymentProvider === "SQUARE") {
    await tx.$queryRaw`SELECT "appointmentId" FROM "AppointmentSquarePayment" WHERE "appointmentId" = ${initial.id} FOR UPDATE`
  } else {
    await tx.$queryRaw`SELECT "appointmentId" FROM "AppointmentStripePayment" WHERE "appointmentId" = ${initial.id} FOR UPDATE`
  }
  return findFeeAppointment({ id: initial.id, practiceId: initial.practiceId, originalMerchantPracticeId: sellerPracticeId,
    bookingGroupId: initial.bookingGroupId, eventId: initial.eventId }, tx)
}

/** Record the outcome and any released capacity together. A separate merchant action reserves a charge. */
export async function recordCardReserveOutcome(
  userId: string, practiceId: string, appointmentId: string, outcome: "NO_SHOW" | "CANCELLED",
  reportedCancellationTime = "", now: () => Date = () => new Date(),
) {
  const initial = await findFeeAppointment({ id: appointmentId, practiceId })
  if (!initial || !await feeCalendarRole(userId, practiceId)) throw new Error("Appointment unavailable.")
  const result = await prisma.$transaction(async (tx) => {
    const appointment = await lockFeeAppointment(tx, initial)
    const member = await feeCalendarRole(userId, practiceId, tx)
    if (!appointment || !member || !canChangeCalendarLocation(member.access, appointment.fixedLocationId ?? null)
      || (member.role === "THERAPIST" && appointment.therapistId !== userId)
      || appointment.status !== "CONFIRMED" || appointment.departures.length > 0) throw new Error("Appointment unavailable.")
    const currentTime = now()
    const { graceEndsAt, hasUnresolvedCheckout } = cardReserveOutcomeWindow(appointment)
    // Keep an ordinary checkout's existing key recoverable from the confirmed appointment.
    if (hasUnresolvedCheckout) return { status: "checkout-pending" as const }
    if (outcome === "NO_SHOW" && (!graceEndsAt || currentTime < graceEndsAt)) return { status: "grace-pending" as const }
    const cancellationTime = outcome === "CANCELLED"
      ? appointment.cardReserveCancelledAt ?? verifiedCancellationTime(reportedCancellationTime, appointment.practice.timezone, currentTime)
      : null
    if (outcome === "CANCELLED" && ((reportedCancellationTime && !cancellationTime)
      || (cancellationTime && (cancellationTime < appointment.createdAt || cancellationTime > currentTime)))) {
      return { status: "invalid-cancellation-time" as const }
    }
    const released = outcome === "CANCELLED"
      ? await captureWaitlistCancellationRelease(tx, [appointment.eventId], currentTime) : []
    await tx.calendarEvent.update({ where: { id: appointment.eventId }, data: { status: outcome, blocksAvailability: false } })
    await tx.appointment.update({ where: { id: appointmentId }, data: {
      status: outcome, ...(outcome === "CANCELLED" && { cardReserveCancelledAt: cancellationTime }),
    } })
    await tx.calendarResourceBooking.deleteMany({ where: { eventId: appointment.eventId } })
    await writeCalendarAuditAndNotifications(tx, {
      practiceId, eventId: appointment.eventId, actorUserId: userId, action: "calendar.card_reserve.record_outcome",
      recipientUserIds: appointment.practiceClient.userId ? [appointment.practiceClient.userId] : [],
      payload: { action: outcome === "CANCELLED" ? "APPOINTMENT_CANCELLED" : "APPOINTMENT_NO_SHOW", appointmentId },
    })
    const releaseId = released.length ? await queueWaitlistCancellationRelease(tx, released) : null
    return { status: "outcome-saved" as const, releaseId }
  })
  if (result.releaseId) {
    const releaseId = result.releaseId
    after(() => dispatchWaitlistCancellationReleases([releaseId]))
  }
  if (result.status === "outcome-saved" && outcome === "CANCELLED") await pushCalendarEventToGoogleBestEffort(initial.eventId)
  return result.status
}
