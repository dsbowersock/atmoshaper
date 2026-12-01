import "server-only"

import { createHash } from "node:crypto"
import { Prisma, type BookingPrepayment } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { writeCalendarAuditAndNotifications } from "@/app/calendar/actions/audit"
import { bookingPrepaymentDeadline, bookingPrepaymentOutcome, FULL_PREPAYMENT_POLICY } from "./booking-prepayment"

type Db = Prisma.TransactionClient
const deadlineEnv = () => process.env.ATMO_BOOKING_PREPAYMENT_HOLD_MINUTES

export function prepaymentDeadline(startsAt: Date, now = new Date()): Date | null {
  return bookingPrepaymentDeadline(deadlineEnv(), startsAt, now)
}

/** Hold a shared lock so a policy edit cannot race a new client booking. */
export async function practiceRequiresFullPrepayment(tx: Db, practiceId: string) {
  const [current] = await tx.$queryRaw<Array<{ mode: string | null }>>`
    SELECT "bookingPaymentMode"::text AS mode FROM "Practice" WHERE id = ${practiceId} FOR SHARE
  `
  return current?.mode === "FULL_PREPAYMENT"
}

/** A practitioner accepts the exact assigned merchant and payment policy version. */
export function practitionerPrepaymentKey(merchant: { id: string; accountId: string | null }) {
  return merchant.accountId && createHash("sha256").update(JSON.stringify([
    FULL_PREPAYMENT_POLICY, merchant.id, merchant.accountId,
  ])).digest("hex")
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
      id: true, eventId: true, status: true, practiceId: true, therapistId: true, startsAt: true, serviceName: true,
      practiceClient: { select: { userId: true } },
      event: { select: { status: true, blocksAvailability: true } },
      departures: { where: { state: { notIn: ["RESOLVED", "CANCELLED"] } }, select: { id: true } },
    },
  })
}

async function lockPrepaymentRows(tx: Db, groupId: string) {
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

/** Timeouts preserve booking and processor history while removing every outstanding reservation. */
async function finishHold(tx: Db, hold: BookingPrepayment, rows: GroupRows, state: "CONFIRMED" | "RELEASED" | "PAID_REVIEW") {
  await tx.bookingPrepayment.update({ where: { bookingGroupId: hold.bookingGroupId }, data: { state } })
  const confirm = state === "CONFIRMED"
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
  if (confirm || state === "PAID_REVIEW" || heldRows.length > 0) {
    for (const row of confirm ? heldRows : rows.filter((item) => item.id === hold.anchorAppointmentId)) {
      const action = confirm ? "APPOINTMENT_CONFIRMED"
        : state === "PAID_REVIEW" ? "APPOINTMENT_PREPAYMENT_REVIEW" : "APPOINTMENT_PREPAYMENT_RELEASED"
      const ownerRecipients = state === "PAID_REVIEW" ? await tx.practiceMembership.findMany({
        where: { role: "OWNER", OR: [{ practiceId: row.practiceId }, { practice: { stripeMerchant: { id: hold.merchantRef } } }] },
        select: { userId: true },
      }) : []
      await writeCalendarAuditAndNotifications(tx, {
        practiceId: row.practiceId, eventId: row.eventId, actorUserId: null,
        action: confirm ? "calendar.booking_prepayment.confirm"
          : state === "PAID_REVIEW" ? "calendar.booking_prepayment.review" : "calendar.booking_prepayment.release",
        recipientUserIds: [...new Set([row.practiceClient.userId, row.therapistId, ...ownerRecipients.map(({ userId }) => userId)]
          .filter((id): id is string => Boolean(id)))],
        payload: { action, appointmentId: row.id, title: row.serviceName || "Appointment" },
      })
    }
  }
  return confirm ? heldRows.map((row) => row.eventId) : []
}

/** Apply an already verified Connect outcome in the same transaction as its receipt. */
export async function settleBookingPrepayment(tx: Db, hold: BookingPrepayment, receipt: "PAID" | "FAILED" | "EXPIRED" | "PENDING") {
  const outcome = bookingPrepaymentOutcome(hold.state, hold.expiresAt, receipt)
  if (outcome === hold.state) return []
  const rows = await lockPrepaymentRows(tx, hold.bookingGroupId)
  if (outcome === "CONFIRMED") {
    const final = intactGroup(hold, rows) && hold.expiresAt && hold.expiresAt > new Date()
      && rows.every((row) => row.startsAt > new Date()) ? "CONFIRMED" : "PAID_REVIEW"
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
  const expired = await db.bookingPrepayment.findMany({
    where: { AND: [scope, { state: "AWAITING_PAYMENT", expiresAt: { lte: now } }] },
    orderBy: { bookingGroupId: "asc" }, select: { bookingGroupId: true },
  })
  const release = async (tx: Db, groupId: string) => {
    const hold = await lockBookingPrepayment(tx, groupId)
    if (hold?.state === "AWAITING_PAYMENT" && hold.expiresAt && hold.expiresAt <= now) {
      await settleBookingPrepayment(tx, hold, "PENDING")
    }
  }
  for (const { bookingGroupId } of expired) {
    if (db === prisma) await prisma.$transaction((tx) => release(tx, bookingGroupId))
    else await release(db, bookingGroupId)
  }
}

export async function reviewBookingPrepayment(
  tx: Db, groupId: string, practiceId: string, userId: string, role: string, approve: boolean,
) {
  const hold = await lockBookingPrepayment(tx, groupId)
  if (!hold || (hold.state !== "AWAITING_APPROVAL" && !(hold.state === "AWAITING_PAYMENT" && !approve))) {
    throw new Error("This booking request is no longer available for review.")
  }
  const rows = await lockPrepaymentRows(tx, groupId)
  if (!intactGroup(hold, rows) || rows[0]?.practiceId !== practiceId
    || (role === "THERAPIST" && rows.some((row) => row.therapistId !== userId))) {
    throw new Error("This booking request is no longer available for review.")
  }
  if (!approve) {
    await finishHold(tx, hold, rows, "RELEASED")
    return
  }
  const expiresAt = prepaymentDeadline(new Date(Math.min(...rows.map((row) => row.startsAt.getTime()))))
  if (!expiresAt) throw new Error("This booking cannot open a complete payment window.")
  await tx.bookingPrepayment.update({ where: { bookingGroupId: groupId }, data: { state: "AWAITING_PAYMENT", expiresAt } })
  const anchor = rows.find((row) => row.id === hold.anchorAppointmentId)!
  await writeCalendarAuditAndNotifications(tx, {
    practiceId, eventId: anchor.eventId, actorUserId: userId,
    action: "calendar.booking_prepayment.approve",
    recipientUserIds: anchor.practiceClient.userId ? [anchor.practiceClient.userId] : [],
    payload: { action: "APPOINTMENT_PREPAYMENT_REQUIRED", appointmentId: anchor.id, title: anchor.serviceName || "Appointment" },
  })
}
