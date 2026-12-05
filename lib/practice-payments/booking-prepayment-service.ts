import "server-only"

import { createHash } from "node:crypto"
import { Prisma, type BookingPrepayment } from "@prisma/client"
import { appointmentPilotReceiptPractice } from "@/lib/practice-payments/pilot-access"
import { prisma } from "@/lib/prisma"
import { confirmClientBookingReplacement } from "@/lib/client-bookings"
import { writeCalendarAuditAndNotifications } from "@/app/calendar/actions/audit"
import { closeConfirmedBookingWaitlistEntries } from "@/lib/booking-waitlist-resolution"
import {
  BOOKING_DEPOSIT_POLICY, bookingDepositPolicy, bookingPrepaymentOutcome,
  elapsedBookingPrepaymentWhere, FULL_PREPAYMENT_POLICY, prepaymentDeadline,
} from "./booking-prepayment"
import { externalBusyBlocksWhere } from "@/lib/calendar-sync-conflicts"
import { finishGiftCreditReservation } from "./booking-credits"
import { CARD_RESERVE_POLICY } from "./booking-card-reserve"
import { squareConfig } from "./square-appointment-provider"
import { appointmentStripeCreationConfig } from "./stripe-appointment-provider"

type Db = Prisma.TransactionClient
const MERCHANT_REVIEW_PAGE_SIZE = 30

type MerchantReviewReceipt = { paymentIntentId: string; paidAt: Date; amountCents: number }

/** Independent owners can reconcile their own late receipts without access to the source booking. */
export async function listIndependentMerchantReviewReceipts(userId: string, practiceId: string, livemode: boolean, page = 1, db: Db = prisma) {
  const { practiceId: privatePractice, ownerId: privateOwner } = appointmentPilotReceiptPractice("owner", userId)
  const pilotScope = privatePractice ? Prisma.sql`AND (anchor."practiceId" <> ${privatePractice} OR EXISTS (
    SELECT 1 FROM "PracticeMembership" pilot_owner WHERE pilot_owner."practiceId" = anchor."practiceId"
      AND pilot_owner."userId" = ${privateOwner ?? null} AND pilot_owner.role = 'OWNER'
  ))` : Prisma.empty
  // Match live ownership and the complete frozen merchant scope in one query.
  const rows = await db.$queryRaw<MerchantReviewReceipt[]>`
    SELECT payment."paymentIntentId", payment."paidAt", payment."amountCents"
    FROM "Practice" merchant_practice
    JOIN "PracticeMembership" owner ON owner."practiceId" = merchant_practice.id
      AND owner."userId" = ${userId} AND owner.role = 'OWNER'
    JOIN "PracticeStripeMerchant" merchant ON merchant."practiceId" = merchant_practice.id
    JOIN "BookingPrepayment" hold ON hold."merchantRef" = merchant.id
      AND hold."merchantAccountId" = merchant."accountId" AND hold.livemode = merchant.livemode
    JOIN "Appointment" anchor ON anchor.id = hold."anchorAppointmentId"
      AND anchor."practiceId" <> merchant_practice.id
      AND anchor."originalMerchantPracticeId" = merchant_practice.id
      AND anchor."originalStripeMerchantId" = merchant.id
    JOIN "AppointmentStripePayment" payment ON payment."appointmentId" = anchor.id
      AND payment."merchantAccountId" = hold."merchantAccountId" AND payment.livemode = hold.livemode
      AND payment."amountCents" = hold."amountCents" AND payment.currency = 'usd'
    WHERE merchant_practice.id = ${practiceId} AND merchant_practice."independentOwnerId" = ${userId}
      ${pilotScope}
      AND merchant.livemode = ${livemode} AND hold.state = 'PAID_REVIEW'
      AND payment."paidAt" IS NOT NULL AND payment."paymentIntentId" IS NOT NULL
    ORDER BY payment."paidAt" DESC, payment."paymentIntentId" DESC
    OFFSET ${(page - 1) * MERCHANT_REVIEW_PAGE_SIZE} LIMIT ${MERCHANT_REVIEW_PAGE_SIZE + 1}
  `
  return { receipts: rows.slice(0, MERCHANT_REVIEW_PAGE_SIZE), hasOlder: rows.length > MERCHANT_REVIEW_PAGE_SIZE }
}

export { prepaymentDeadline }

/** Read the locked current mode before admitting any booking requiring online setup. */
export async function lockedBookingPaymentMode(tx: Db, practiceId: string) {
  const [current] = await tx.$queryRaw<Array<{ mode: string | null }>>`
    SELECT "bookingPaymentMode"::text AS mode FROM "Practice" WHERE id = ${practiceId} FOR SHARE
  `
  return current?.mode
}

/** A practitioner accepts the exact assigned merchant and payment policy version. */
export function practitionerPrepaymentKey(
  merchant: { id: string; accountId: string | null }, deposit?: NonNullable<ReturnType<typeof bookingDepositPolicy>>,
) {
  return merchant.accountId && createHash("sha256").update(JSON.stringify([
    deposit ? BOOKING_DEPOSIT_POLICY : FULL_PREPAYMENT_POLICY,
    merchant.id, merchant.accountId, ...(deposit ? [deposit.kind, deposit.value] : []),
  ])).digest("hex")
}

const stripeDepositMerchant = {
  select: { practiceId: true, accountId: true, collectionEnabled: true, livemode: true, sellerIdentityKey: true, sellerConfirmedById: true,
    practice: { select: { memberships: { where: { role: "OWNER" }, select: { userId: true } } } },
  },
} satisfies Prisma.PracticeStripeMerchantDefaultArgs

/** Public payment policies cover the whole practice and require a single collecting business. */
export async function stripeBookingDepositAvailable(db: Db, practiceId: string, livemode: boolean, ownMerchantOnly = false) {
  const practice = await db.practice.findUnique({
    where: { id: practiceId },
    select: {
      stripeMerchant: stripeDepositMerchant,
      squareMerchant: { select: { useForNewAppointments: true } },
      memberships: {
        where: { role: { in: ["OWNER", "THERAPIST"] } },
        select: { practitionerSquareMerchantId: true, practitionerMerchant: stripeDepositMerchant },
      },
    },
  })
  if (!practice) return false
  const squareDefault = practice.squareMerchant?.useForNewAppointments
  if (ownMerchantOnly && (squareDefault || practice.memberships.some(({ practitionerSquareMerchantId, practitionerMerchant }) =>
    practitionerSquareMerchantId || (practitionerMerchant && practitionerMerchant.practiceId !== practiceId)))) return false
  return practice.memberships.some(({ practitionerSquareMerchantId, practitionerMerchant }) => {
    if (practitionerSquareMerchantId || (!practitionerMerchant && squareDefault)) return false
    const merchant = practitionerMerchant ?? practice.stripeMerchant
    return Boolean(merchant?.accountId && merchant.collectionEnabled && merchant.livemode === livemode
      && merchant.sellerIdentityKey && merchant.practice.memberships.some(({ userId }) => userId === merchant.sellerConfirmedById))
  })
}

/** Keep payment settlement and timeout/decline mutually exclusive for every row in a booking. */
export async function lockBookingPrepayment(tx: Db, groupId: string) {
  await tx.$queryRaw`SELECT "bookingGroupId" FROM "BookingPrepayment" WHERE "bookingGroupId" = ${groupId} FOR UPDATE`
  return tx.bookingPrepayment.findUnique({ where: { bookingGroupId: groupId } })
}

async function prepaymentRows(tx: Db, groupId: string) {
  return tx.appointment.findMany({
    where: { bookingGroupId: groupId },
    orderBy: { eventId: "asc" },
    select: {
      id: true, eventId: true, status: true, practiceId: true, therapistId: true, fixedLocationId: true, startsAt: true, endsAt: true, serviceName: true,
      practiceClient: { select: { userId: true } },
      event: { select: { status: true, blocksAvailability: true, startsAt: true, endsAt: true } },
      departures: { where: { state: { notIn: ["RESOLVED", "CANCELLED"] } }, select: { id: true } },
    },
  })
}

async function lockPrepaymentRows(tx: Db, groupId: string, checkBusySources = false) {
  if (checkBusySources) {
    // Calendar sync takes this same lock before modifying locally selected busy blocks.
    await tx.$queryRaw`
      SELECT c.id FROM "CalendarConnection" c
      WHERE c."userId" IN (SELECT a."therapistId" FROM "Appointment" a WHERE a."bookingGroupId" = ${groupId})
        AND c.status = 'ACTIVE'
      ORDER BY c.id FOR UPDATE OF c
    `
  }
  await tx.$queryRaw`
    SELECT e.id FROM "CalendarEvent" e
    JOIN "Appointment" a ON a."eventId" = e.id
    WHERE a."bookingGroupId" = ${groupId}
    ORDER BY e.id FOR UPDATE OF e
  `
  await tx.$queryRaw`SELECT id FROM "Appointment" WHERE "bookingGroupId" = ${groupId} ORDER BY id FOR UPDATE`
  return prepaymentRows(tx, groupId)
}

type GroupRows = Awaited<ReturnType<typeof prepaymentRows>>

function intactGroup(hold: BookingPrepayment, rows: GroupRows) {
  return rows.length === hold.itemCount && rows.every((row) => row.status === "REQUESTED"
    && row.event.status === "REQUESTED" && row.event.blocksAvailability && row.departures.length === 0
    && row.practiceId === rows[0].practiceId && row.practiceClient.userId === rows[0].practiceClient.userId)
}

/** Use only locally synced busy blocks when a held appointment becomes bookable. */
async function hasExternalCalendarConflict(tx: Db, rows: GroupRows) {
  return Boolean(await tx.externalCalendarBusyBlock.findFirst({
    where: { OR: rows.map(({ therapistId, event }) =>
      externalBusyBlocksWhere({ ownerUserId: therapistId, startsAt: event.startsAt, endsAt: event.endsAt })) },
    select: { id: true },
  }))
}

/** The locked payment hold and the reserved event starts bound confirmation. */
function prepaymentConfirmationDeadline(hold: BookingPrepayment, rows: GroupRows) {
  return rows.reduce((deadline, { event }) => Math.min(deadline, +event.startsAt), hold.expiresAt?.getTime() ?? 0)
}

/** Timeouts preserve booking and processor history while removing every outstanding reservation. */
async function finishHold(tx: Db, hold: BookingPrepayment, rows: GroupRows, state: "CONFIRMED" | "RELEASED" | "PAID_REVIEW") {
  const card = hold.policyVersion === CARD_RESERVE_POLICY
  const releasedOriginalEvents = state === "CONFIRMED" ? await confirmClientBookingReplacement(tx, hold.bookingGroupId, {
    confirmBefore: prepaymentConfirmationDeadline(hold, rows),
  }) : []
  // A paid replacement that can no longer settle uses the existing receipt-review flow.
  if (!releasedOriginalEvents) state = card ? "RELEASED" : "PAID_REVIEW"
  await tx.bookingPrepayment.update({ where: { bookingGroupId: hold.bookingGroupId }, data: { state } })
  const confirm = state === "CONFIRMED"
  // A late processor payment can require refund review after the gift reservation is released.
  if (hold.policyVersion === FULL_PREPAYMENT_POLICY) await finishGiftCreditReservation(tx, hold.bookingGroupId, confirm)
  // Keep any historical departure/independent resolution untouched.
  const heldRows = rows.filter((row) => row.event.status === "REQUESTED" && row.status === "REQUESTED")
  if (heldRows.length) {
    const status = confirm ? "CONFIRMED" : "CANCELLED"
    const eventIds = heldRows.map((row) => row.eventId)
    await tx.calendarEvent.updateMany({ where: { id: { in: eventIds } }, data: { status } })
    await tx.appointment.updateMany({ where: { id: { in: heldRows.map((row) => row.id) } }, data: { status } })
    if (!confirm) await tx.calendarResourceBooking.deleteMany({ where: { eventId: { in: eventIds } } })
  }
  await tx.bookingGroup.update({
    where: { id: hold.bookingGroupId }, data: { status: confirm ? "CONFIRMED" : "CANCELLED" },
  })
  if (confirm) await closeConfirmedBookingWaitlistEntries(tx, hold.anchorAppointmentId)
  if (confirm || state === "PAID_REVIEW" || heldRows.length > 0) {
    for (const row of confirm ? heldRows : rows.filter((item) => item.id === hold.anchorAppointmentId)) {
      const action = confirm ? "APPOINTMENT_CONFIRMED"
        : state === "PAID_REVIEW" ? "APPOINTMENT_PREPAYMENT_REVIEW"
          : card ? "APPOINTMENT_CARD_RESERVE_RELEASED" : "APPOINTMENT_PREPAYMENT_RELEASED"
      const ownerRecipients = state === "PAID_REVIEW" ? await tx.practiceMembership.findMany({
        where: { role: "OWNER", practiceId: row.practiceId },
        select: { userId: true },
      }) : []
      const independentStripeMerchant = state === "PAID_REVIEW" && hold.paymentProvider === "STRIPE" && await tx.practiceStripeMerchant.findFirst({
        where: { id: hold.merchantRef, accountId: hold.merchantAccountId, livemode: hold.livemode,
          practiceId: { not: row.practiceId } },
        select: { practice: { select: { independentOwnerId: true, memberships: {
          where: { role: "OWNER" }, select: { userId: true },
        } } } },
      })
      const independentSquareMerchant = state === "PAID_REVIEW" && hold.paymentProvider === "SQUARE" && await tx.practiceSquareMerchant.findFirst({
        where: { id: hold.merchantRef, merchantId: hold.merchantAccountId, mode: hold.livemode ? "production" : "sandbox",
          practiceId: { not: row.practiceId } },
        select: { practice: { select: { independentOwnerId: true, memberships: {
          where: { role: "OWNER" }, select: { userId: true },
        } } } },
      })
      const independentMerchant = independentSquareMerchant || independentStripeMerchant
      const independentOwner = independentMerchant && independentMerchant.practice.memberships
        .find(({ userId }) => userId === independentMerchant.practice.independentOwnerId)?.userId
      await writeCalendarAuditAndNotifications(tx, {
        practiceId: row.practiceId, eventId: row.eventId, actorUserId: null,
        action: confirm ? "calendar.booking_prepayment.confirm"
          : state === "PAID_REVIEW" ? "calendar.booking_prepayment.review" : "calendar.booking_prepayment.release",
        recipientUserIds: [...new Set([row.practiceClient.userId, row.therapistId, independentOwner, ...ownerRecipients.map(({ userId }) => userId)]
          .filter((id): id is string => Boolean(id)))],
        payload: state === "PAID_REVIEW" ? { action, title: "Prepayment receipt needs review" }
          : { action, appointmentId: row.id, title: row.serviceName || "Appointment" },
      })
    }
  }
  return confirm ? [...heldRows.map((row) => row.eventId), ...releasedOriginalEvents ?? []] : []
}

/** Saved-card success shares the booking hold fence, with no payment receipt on late setup. */
export async function settleBookingCardReserve(tx: Db, hold: BookingPrepayment, receipt: "SAVED" | "EXPIRED") {
  if (hold.policyVersion !== CARD_RESERVE_POLICY || hold.state !== "AWAITING_PAYMENT") return []
  const rows = await lockPrepaymentRows(tx, hold.bookingGroupId, receipt === "SAVED")
  const available = receipt === "SAVED" && intactGroup(hold, rows) && !(await hasExternalCalendarConflict(tx, rows))
  const canConfirm = available && Date.now() < prepaymentConfirmationDeadline(hold, rows)
  return finishHold(tx, hold, rows, canConfirm ? "CONFIRMED" : "RELEASED")
}

/** Apply an already verified Connect outcome in the same transaction as its receipt. */
export async function settleBookingPrepayment(tx: Db, hold: BookingPrepayment, receipt: "PAID" | "FAILED" | "EXPIRED" | "PENDING") {
  const outcome = bookingPrepaymentOutcome(hold.state, hold.expiresAt, receipt)
  if (outcome === hold.state) return []
  const rows = await lockPrepaymentRows(tx, hold.bookingGroupId, outcome === "CONFIRMED")
  if (outcome === "CONFIRMED") {
    const available = intactGroup(hold, rows) && !(await hasExternalCalendarConflict(tx, rows))
    // The busy lookup can span the hold deadline or the appointment start.
    const final = available && Date.now() < prepaymentConfirmationDeadline(hold, rows) ? "CONFIRMED" : "PAID_REVIEW"
    return finishHold(tx, hold, rows, final)
  }
  if (outcome === "RELEASED" || outcome === "PAID_REVIEW") return finishHold(tx, hold, rows, outcome)
  return []
}

/** Removing a booked practitioner releases unconfirmed terms the buyer originally reviewed. */
export async function releasePractitionerPrepaymentHolds(tx: Db, practiceId: string, practitionerId: string) {
  const groups = await tx.bookingPrepayment.findMany({
    where: { state: { in: ["AWAITING_APPROVAL", "AWAITING_PAYMENT"] },
      bookingGroup: { practiceId, appointments: { some: { therapistId: practitionerId } } } },
    orderBy: { bookingGroupId: "asc" }, select: { bookingGroupId: true },
  })
  for (const { bookingGroupId } of groups) {
    const hold = await lockBookingPrepayment(tx, bookingGroupId)
    if (hold?.state === "AWAITING_APPROVAL" || hold?.state === "AWAITING_PAYMENT") {
      await finishHold(tx, hold, await lockPrepaymentRows(tx, bookingGroupId), "RELEASED")
    }
  }
}

/** Materialize natural expiry before an overlapping write can encounter the calendar constraint. */
export async function sweepExpiredBookingPrepayments(db: Db = prisma, scope: Prisma.BookingPrepaymentWhereInput = {}) {
  const now = new Date()
  const elapsed = elapsedBookingPrepaymentWhere(now)
  const expired = await db.bookingPrepayment.findMany({
    where: { AND: [scope, elapsed] },
    orderBy: { bookingGroupId: "asc" }, select: { bookingGroupId: true },
  })
  const release = async (tx: Db, groupId: string) => {
    const hold = await lockBookingPrepayment(tx, groupId)
    // An approval or Checkout dispatch may have changed eligibility while this sweep waited.
    if ((hold?.state === "AWAITING_APPROVAL" || hold?.state === "AWAITING_PAYMENT") && await tx.bookingPrepayment.findFirst({
      where: { bookingGroupId: groupId, ...elapsed }, select: { bookingGroupId: true },
    })) {
      await finishHold(tx, hold, await lockPrepaymentRows(tx, groupId), "RELEASED")
    }
  }
  for (const { bookingGroupId } of expired) {
    if (db === prisma) await prisma.$transaction((tx) => release(tx, bookingGroupId))
    else await release(db, bookingGroupId)
  }
}

/** Approval uses the locked hold's original provider and mode, regardless of today's practice default. */
function canOpenApprovedPayment(hold: BookingPrepayment) {
  if (hold.paymentProvider === "SQUARE") {
    const config = squareConfig()
    return config?.enabled && (config.mode === "production") === hold.livemode
      && (hold.policyVersion !== CARD_RESERVE_POLICY || config.cardReserveEnabled)
  }
  return appointmentStripeCreationConfig()?.livemode === hold.livemode
}

export async function reviewBookingPrepayment(
  tx: Db, groupId: string, practiceId: string, userId: string, role: string, approve: boolean,
  authorizeLocations?: (locations: (string | null)[]) => Promise<unknown>,
) {
  const hold = await lockBookingPrepayment(tx, groupId)
  if (!hold || (hold.state !== "AWAITING_APPROVAL" && !(hold.state === "AWAITING_PAYMENT" && !approve))) {
    throw new Error("This booking request is no longer available for review.")
  }
  const rows = await lockPrepaymentRows(tx, groupId, approve)
  if (!intactGroup(hold, rows) || rows[0]?.practiceId !== practiceId
    || (role === "THERAPIST" && rows.some((row) => row.therapistId !== userId))) {
    throw new Error("This booking request is no longer available for review.")
  }
  await authorizeLocations?.(rows.map(({ fixedLocationId }) => fixedLocationId))
  if (!approve) {
    await finishHold(tx, hold, rows, "RELEASED")
    return
  }
  if (!canOpenApprovedPayment(hold)) throw new Error("Online payment setup is unavailable.")
  if (await hasExternalCalendarConflict(tx, rows)) {
    throw new Error("That provider is busy on their connected external calendar.")
  }
  const expiresAt = prepaymentDeadline(new Date(Math.min(...rows.map((row) => row.event.startsAt.getTime()))))
  if (!expiresAt) throw new Error("This booking cannot open a complete payment window.")
  await tx.bookingPrepayment.update({ where: { bookingGroupId: groupId }, data: { state: "AWAITING_PAYMENT", expiresAt } })
  const anchor = rows.find((row) => row.id === hold.anchorAppointmentId)!
  await writeCalendarAuditAndNotifications(tx, {
    practiceId, eventId: anchor.eventId, actorUserId: userId,
    action: "calendar.booking_prepayment.approve",
    recipientUserIds: anchor.practiceClient.userId ? [anchor.practiceClient.userId] : [],
    payload: {
      action: hold.policyVersion === CARD_RESERVE_POLICY ? "APPOINTMENT_CARD_SETUP_REQUIRED" : "APPOINTMENT_PREPAYMENT_REQUIRED",
      appointmentId: anchor.id, title: anchor.serviceName || "Appointment",
    },
  })
}
