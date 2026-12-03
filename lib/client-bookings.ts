import "server-only"

import { createHash } from "node:crypto"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { CALENDAR_APPOINTMENT_IMPORT_ACTION } from "@/lib/calendar-import-notices"
import { getAuthSecret } from "@/lib/auth-env"
import { captureWaitlistCancellationRelease, queueWaitlistCancellationRelease } from "@/lib/booking-waitlist-openings"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { publicBookingPathForPractice } from "@/lib/public-booking-url"
import { appointmentPilotBookingAccess } from "@/lib/practice-payments/pilot-access"
import { CARD_RESERVE_POLICY } from "@/lib/practice-payments/booking-card-reserve"
import { lockBookingPrepayment } from "@/lib/practice-payments/booking-prepayment-service"
import { writeCalendarAuditAndNotifications } from "@/app/calendar/actions/audit"
import {
  clientBookingActions, clientBookingTokenId, isClientBookingId, verifyClientBookingToken,
} from "./client-booking-access"

const bookingInclude = {
  practice: { select: { id: true, slug: true, name: true, publicBookingSlug: true, publicBookingStateSlug: true,
    bookingPolicy: { select: { enabled: true } } } },
  practiceClient: { select: { userId: true, practiceId: true } },
  serviceType: { select: { name: true } },
  event: { select: { startsAt: true, timezone: true, status: true, blocksAvailability: true, updatedAt: true } },
  departures: { where: { state: { notIn: ["RESOLVED", "CANCELLED"] } }, select: { id: true }, take: 1 },
  stripePayment: { select: { paidAt: true, attempts: {
    where: { state: { in: ["RESERVED", "PENDING"] } }, select: { id: true }, take: 1,
  } } },
  squarePayment: { select: { paidAt: true, orderCanceledAt: true } },
  bookingGroup: { select: { practiceId: true, practiceClientId: true, prepayment: {
    select: { state: true, policyVersion: true, cardConsent: { select: { cancelHours: true, feeCents: true } } },
  } } },
} satisfies Prisma.AppointmentInclude

export type ClientBookingCredential = { userId: string; appointmentId: string } | { token: string }
type Row = Prisma.AppointmentGetPayload<{ include: typeof bookingInclude }>
type Booking = [Row, ...Row[]]
type Db = Prisma.TransactionClient

async function readBooking(db: Db, credential: ClientBookingCredential, now: Date): Promise<Booking | null> {
  const id = "token" in credential ? clientBookingTokenId(credential.token) : credential.appointmentId
  if (!id || !isClientBookingId(id)) return null
  const anchor = await db.appointment.findFirst({
    where: { id, practiceClient: { userId: "token" in credential ? null : credential.userId } },
    include: bookingInclude,
  })
  if (!anchor || anchor.practiceClient.practiceId !== anchor.practiceId) return null
  const userId = "token" in credential ? null : credential.userId
  if ("token" in credential && !verifyClientBookingToken(credential.token, anchor, getAuthSecret() ?? "", now)) return null
  if (await appointmentPilotBookingAccess(db, anchor.practiceId, userId) === "denied") return null
  if (!anchor.bookingGroupId) return [anchor]
  if (anchor.bookingGroup?.practiceClientId !== anchor.practiceClientId || anchor.bookingGroup.practiceId !== anchor.practiceId) return null
  const rows = await db.appointment.findMany({
    where: { bookingGroupId: anchor.bookingGroupId },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    include: bookingInclude,
  })
  if (!rows[0] || !rows.some((row) => row.id === anchor.id) || rows.some((row) =>
    row.practiceId !== anchor.practiceId || row.practiceClientId !== anchor.practiceClientId)) return null
  return [rows[0], ...rows.slice(1)]
}

/** Bind submissions to the appointment and Calendar state shown before the client acted. */
function bookingRevision(rows: Booking) {
  return createHash("sha256").update(JSON.stringify(rows.map((row) => [
    row.id, row.updatedAt, row.event.updatedAt, row.bookingGroup?.prepayment?.state,
  ]))).digest("hex")
}

function bookingModel(rows: Booking, now: Date) {
  const [first] = rows
  const hold = first.bookingGroup?.prepayment
  const cardTerms = hold?.policyVersion === CARD_RESERVE_POLICY ? hold.cardConsent : null
  const cancelHours = cardTerms && rows.some((row) => !row.cardReserveFeeRevokedAt)
    ? cardTerms.cancelHours : null
  const [head, ...tail] = rows.map((row) => ({
    startsAt: row.startsAt, occupiedFrom: row.event.startsAt, status: row.status, clientConfirmed: Boolean(row.clientConfirmedAt),
    cardNoticeApplies: !row.cardReserveFeeRevokedAt,
  }))
  const action = clientBookingActions([head, ...tail], { now, cancelHours })
  const requiresPractice = rows.some((row) => row.departures.length > 0
    || row.event.status !== row.status || (["CONFIRMED", "REQUESTED"].includes(row.status) && !row.event.blocksAvailability))
  const pendingPayment = hold?.state === "AWAITING_APPROVAL" || hold?.state === "AWAITING_PAYMENT"
  const unresolvedPayment = hold?.state === "PAID_REVIEW" || (!pendingPayment && rows.some((row) =>
    (row.stripePayment && !row.stripePayment.paidAt && row.stripePayment.attempts.length > 0)
      || (row.squarePayment && !row.squarePayment.paidAt && !row.squarePayment.orderCanceledAt)))
  const hasPayment = rows.some((row) => row.stripePayment?.paidAt || row.squarePayment?.paidAt)
  const isPastVisit = rows.every((row) => row.endsAt <= now && (row.status === "COMPLETED" || row.status === "CONFIRMED"))
  const publicPath = first.practice.bookingPolicy?.enabled === true
    ? publicBookingPathForPractice(first.practice) : ""
  return {
    revision: bookingRevision(rows),
    practiceName: first.practice.name,
    timeZone: first.event.timezone,
    location: first.bookingLocation,
    appointments: rows.map((row) => ({
      name: row.serviceName ?? row.serviceType.name, variant: row.serviceVariantName,
      startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), status: row.status,
      cancellationPolicy: row.serviceCancellationPolicy,
    })),
    confirmed: rows.every((row) => Boolean(row.clientConfirmedAt) && row.status === "CONFIRMED"),
    canConfirm: action.canConfirm && !requiresPractice && !pendingPayment,
    canCancel: action.canCancel && !requiresPractice && !unresolvedPayment,
    confirmBy: action.confirmBy.toISOString(),
    cancelBy: action.cancelBy.toISOString(),
    cardNoticeHours: cancelHours,
    hasPayment,
    contactPractice: requiresPractice || unresolvedPayment,
    rebookHref: isPastVisit && publicPath ? first.serviceVariantId
      ? `${publicPath}?service=${encodeURIComponent(first.serviceVariantId)}`
      : publicPath : null,
  }
}

export type ClientBookingModel = ReturnType<typeof bookingModel>

export async function getClientBooking(credential: ClientBookingCredential) {
  const now = new Date()
  const rows = await readBooking(prisma, credential, now)
  return rows ? bookingModel(rows, now) : null
}

/** Query only appointment previews belonging to the current account. */
export async function listClientBookings(userId: string) {
  const now = new Date()
  const where = { practiceClient: { userId }, OR: [{ bookingGroupId: null }, { bookingGroupOrder: 0 }] }
  const select = { id: true, startsAt: true, status: true, serviceName: true,
    serviceType: { select: { name: true } }, event: { select: {
      timezone: true,
      notificationIntents: {
        where: { action: CALENDAR_APPOINTMENT_IMPORT_ACTION, recipientUserId: userId, deliveryStatus: "PENDING" },
        select: { id: true }, take: 1,
      },
    } },
    practice: { select: { id: true, name: true } } } satisfies Prisma.AppointmentSelect
  const [upcoming, recent] = await Promise.all([
    prisma.appointment.findMany({ where: { ...where, endsAt: { gt: now } }, select, orderBy: { startsAt: "asc" }, take: 100 }),
    prisma.appointment.findMany({ where: { ...where, endsAt: { lte: now } }, select, orderBy: { startsAt: "desc" }, take: 100 }),
  ])
  const access = new Map(await Promise.all([...new Set([...upcoming, ...recent].map(({ practice }) => practice.id))]
    .map(async (id) => [id, await appointmentPilotBookingAccess(prisma, id, userId)] as const)))
  return {
    upcoming: upcoming.filter(({ practice }) => access.get(practice.id) !== "denied"),
    recent: recent.filter(({ practice }) => access.get(practice.id) !== "denied"),
  }
}

/** Follow the same event-before-appointment order as scheduling edits and payment settlement. */
async function lockClientBooking(tx: Db, rows: Booking) {
  await lockPractitionerCalendar(tx, rows.map((row) => row.therapistId))
  const practiceIds = [rows[0].practiceId, ...rows.flatMap((row) => row.originalMerchantPracticeId ?? [])]
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "Practice" WHERE id IN (${Prisma.join(practiceIds)}) ORDER BY id FOR NO KEY UPDATE`)
  if (rows[0].bookingGroupId) await lockBookingPrepayment(tx, rows[0].bookingGroupId)
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "CalendarEvent" WHERE id IN (${Prisma.join(rows.map((row) => row.eventId))}) ORDER BY id FOR UPDATE`)
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "Appointment" WHERE id IN (${Prisma.join(rows.map((row) => row.id))}) ORDER BY id FOR UPDATE`)
  await tx.$queryRaw`SELECT id FROM "PracticeClient" WHERE id = ${rows[0].practiceClientId} FOR NO KEY UPDATE`
}

/** Recheck ownership, payment state, cutoffs and the UI revision under the mutation locks. */
export async function updateClientBooking(credential: ClientBookingCredential, revision: string, action: "confirm" | "cancel") {
  return prisma.$transaction(async (tx) => {
    const initial = await readBooking(tx, credential, new Date())
    if (!initial) return null
    const shown = bookingModel(initial, new Date())
    if (shown.revision !== revision || !(action === "confirm" ? shown.canConfirm : shown.canCancel)) {
      return { model: shown, changed: false as const, waitlistReleaseEventId: action === "cancel" && initial.every((row) => row.status === "CANCELLED")
        ? initial.map((row) => row.eventId).sort()[0] : null }
    }
    await lockClientBooking(tx, initial)
    const now = new Date()
    const rows = await readBooking(tx, credential, now)
    if (!rows) return null
    const model = bookingModel(rows, now)
    const allowed = action === "confirm" ? model.canConfirm : model.canCancel
    if (model.revision !== revision || !allowed) {
      return { model, changed: false as const, waitlistReleaseEventId: action === "cancel" && rows.every((row) => row.status === "CANCELLED")
        ? rows.map((row) => row.eventId).sort()[0] : null }
    }
    const [first] = rows
    const isCancel = action === "cancel"
    const eventIds = rows.map((row) => row.eventId)
    const released = isCancel ? await captureWaitlistCancellationRelease(tx, eventIds, now) : []
    if (isCancel) {
      const groupId = first.bookingGroupId
      const hold = first.bookingGroup?.prepayment
      if (groupId && (hold?.state === "AWAITING_APPROVAL" || hold?.state === "AWAITING_PAYMENT")) {
        // A later paid receipt still has its original operation and can enter payment review.
        await tx.bookingPrepayment.update({ where: { bookingGroupId: groupId }, data: { state: "RELEASED" } })
      }
      await tx.calendarEvent.updateMany({ where: { id: { in: eventIds } }, data: { status: "CANCELLED", blocksAvailability: false } })
      await tx.calendarResourceBooking.deleteMany({ where: { eventId: { in: eventIds } } })
      if (groupId) await tx.bookingGroup.update({ where: { id: groupId }, data: { status: "CANCELLED" } })
    }
    const staff = await tx.practiceMembership.findMany({
      where: { practiceId: first.practiceId, role: { in: ["OWNER", "STAFF"] } }, select: { userId: true },
    })
    for (const row of rows) {
      await tx.appointment.update({ where: { id: row.id }, data: isCancel
        ? { status: "CANCELLED", ...(row.cardReserveOriginalStart && { cardReserveCancelledAt: now }) }
        : { clientConfirmedAt: now } })
      await writeCalendarAuditAndNotifications(tx, {
        practiceId: row.practiceId, eventId: row.eventId, actorUserId: "userId" in credential ? credential.userId : null,
        action: isCancel ? "calendar.appointment.client_cancel" : "calendar.appointment.client_confirm",
        recipientUserIds: [row.therapistId, ...staff.map(({ userId }) => userId)],
        payload: { appointmentId: row.id, status: isCancel ? "CANCELLED" : "CONFIRMED" },
      })
    }
    const waitlistReleaseEventId = await queueWaitlistCancellationRelease(tx, released, now)
    const updated = await readBooking(tx, credential, now)
    return { model: updated ? bookingModel(updated, now) : null, changed: true as const,
      cancelledEventIds: isCancel ? eventIds : [], waitlistReleaseEventId, practiceSlug: first.practice.slug }
  })
}
