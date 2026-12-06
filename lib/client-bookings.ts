import "server-only"

import { createHash } from "node:crypto"
import { Prisma } from "@prisma/client"
import { appointmentProgress } from "@/lib/appointment-progress"
import { recordAppointmentProgress } from "@/lib/appointment-progress-write"
import type { AppointmentNoticeChoice } from "@/lib/appointment-notice-preferences"
import type { appointmentSmsReplyScope } from "@/lib/appointment-sms-reply-scope"
import { hasWaitlistSmsDelivery } from "@/lib/booking-waitlist-sms"
import { prisma } from "@/lib/prisma"
import { CALENDAR_APPOINTMENT_IMPORT_ACTION } from "@/lib/calendar-import-notices"
import { readMobileVisitAddress } from "@/lib/mobile-practice-visits"
import { bookedFixedLocation } from "@/lib/fixed-practice-locations"
import { getAuthSecret } from "@/lib/auth-env"
import { captureWaitlistCancellationRelease, queueWaitlistCancellationRelease } from "@/lib/booking-waitlist-openings"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { publicBookingPathForPractice } from "@/lib/public-booking-url"
import { appointmentPilotBookingAccess } from "@/lib/practice-payments/pilot-access"
import { FULL_PREPAYMENT_POLICY } from "@/lib/practice-payments/booking-prepayment.js"
import { CARD_RESERVE_POLICY } from "@/lib/practice-payments/booking-card-reserve"
import { writeCalendarAuditAndNotifications } from "@/app/calendar/actions/audit"
import {
  clientBookingActions, clientBookingTokenId, isClientBookingId, PAST_VISIT_STATUSES, verifyClientBookingToken,
} from "./client-booking-access"

import { recordBookingCreditCancellation } from "@/lib/practice-payments/booking-credit-cancellation-write"
import { bookingCreditReceipt, bookingCreditReceiptSelect, finishGiftCreditReservation } from "@/lib/practice-payments/booking-credits"

const bookingInclude = {
  practice: { select: { id: true, slug: true, name: true, primaryBookingSlug: true, publicBookingSlug: true, publicBookingStateSlug: true,
    bookingPaymentMode: true, bookingPolicy: { select: { enabled: true, approvalMode: true, confirmationDelayMinutes: true, reminderLeadMinutes: true } } } },
  practiceClient: { select: { userId: true, practiceId: true, email: true } },
  serviceType: { select: { name: true } },
  event: { select: { startsAt: true, endsAt: true, timezone: true, status: true, blocksAvailability: true, updatedAt: true, practiceId: true, kind: true, ownerUserId: true,
    resourceBookings: { orderBy: [{ startsAt: "asc" }, { id: "asc" }], select: { id: true, resourceId: true, startsAt: true, endsAt: true } },
  } },
  departures: { where: { state: { notIn: ["RESOLVED", "CANCELLED"] } }, select: { id: true }, take: 1 },
  stripePayment: { select: { paidAt: true, amountCents: true, currency: true, merchantAccountId: true, livemode: true, attempts: {
    where: { state: { in: ["RESERVED", "PENDING"] } }, select: { id: true }, take: 1,
  } } },
  squarePayment: { select: { paidAt: true, orderCanceledAt: true, amountCents: true, currency: true, merchantRef: true, merchantId: true, locationId: true, bookingPrepayment: true } },
  bookingGroup: { select: { practiceId: true, practiceClientId: true, couplesBooking: true, status: true, successiveVisitOptionKey: true, concurrentPackageOptionKey: true, concurrentPackageName: true,
    replacement: { select: { bookingGroupId: true } },
    creditRedemption: { select: bookingCreditReceiptSelect }, prepayment: {
    select: { state: true, policyVersion: true, amountCents: true, itemCount: true, anchorAppointmentId: true,
      paymentProvider: true, merchantRef: true, merchantAccountId: true, sellerIdentityKey: true, squareLocationId: true, livemode: true, cardConsent: { select: { cancelHours: true, feeCents: true } } },
  } } },
} satisfies Prisma.AppointmentInclude

export type ClientBookingCredential = { userId: string; appointmentId: string } | { token: string }
type Row = Prisma.AppointmentGetPayload<{ include: typeof bookingInclude }>
export type ClientBookingRows = [Row, ...Row[]]
type Booking = ClientBookingRows
type Db = Prisma.TransactionClient
type BookingSmsContext = Parameters<typeof appointmentSmsReplyScope>
export type ClientBookingActionGuard = (tx: Db, now: Date, context: BookingSmsContext) => Promise<boolean>

export async function readBooking(db: Db, credential: ClientBookingCredential, now: Date): Promise<Booking | null> {
  const id = "token" in credential ? clientBookingTokenId(credential.token) : credential.appointmentId
  if (!id || !isClientBookingId(id)) return null
  const anchor = await db.appointment.findFirst({
    where: { id, practiceClient: { userId: "token" in credential ? null : credential.userId } },
    include: bookingInclude,
  })
  if (!anchor || anchor.practiceClient.practiceId !== anchor.practiceId) return null
  const userId = "token" in credential ? null : credential.userId
  if ("token" in credential && !verifyClientBookingToken(credential.token, anchor, getAuthSecret() ?? "", now, anchor.practiceClient.email)) return null
  if (await appointmentPilotBookingAccess(db, anchor.practiceId, userId) === "denied") return null
  return readBookingBundle(db, anchor)
}

async function readBookingBundle(db: Db, anchor: Row): Promise<Booking | null> {
  if (!anchor.bookingGroupId) return [anchor]
  if (anchor.bookingGroup?.practiceClientId !== anchor.practiceClientId || anchor.bookingGroup.practiceId !== anchor.practiceId) return null
  const rows = await db.appointment.findMany({
    where: { bookingGroupId: anchor.bookingGroupId },
    orderBy: [{ startsAt: "asc" }, { bookingGroupOrder: "asc" }, { id: "asc" }],
    include: bookingInclude,
  })
  if (!rows[0] || !rows.some((row) => row.id === anchor.id) || rows.some((row) =>
    row.practiceId !== anchor.practiceId || row.practiceClientId !== anchor.practiceClientId)) return null
  return [rows[0], ...rows.slice(1)]
}

/** Paid or authorized source appointments need staff handling to preserve refund and fee decisions. */
function canReplaceBooking(rows: Booking, now: Date) {
  return rows[0].practice.bookingPolicy?.enabled === true && rows.every((row) =>
    !row.attendeeKind && !row.bookingGroup?.couplesBooking && !row.bookingGroup?.successiveVisitOptionKey && !row.bookingGroup?.concurrentPackageOptionKey && row.status === "CONFIRMED" && row.event.status === "CONFIRMED" && row.event.blocksAvailability
    && row.event.startsAt > now && row.departures.length === 0 && !row.bookingGroup?.prepayment && !row.bookingGroup?.creditRedemption
    && !row.stripePayment && !row.squarePayment && !row.cardReserveOriginalStart && !row.mobileVisitAddress)
}

/**
 * Keep the accepted checkout on its existing anchor. Only a verified, settled
 * full prepayment can be reused, with the same item amount and currency.
 */
export function clientItineraryPayment(rows: Booking) {
  const first = rows[0]
  const hold = first.bookingGroup?.prepayment
  const mode = first.practice.bookingPaymentMode
  if (rows.some((row) => row.cardReserveOriginalStart || row.cardReserveCancelledAt)) return null
  if (!hold && !rows.some((row) => row.stripePayment || row.squarePayment)) {
    return mode === null || mode === "PAY_AT_APPOINTMENT" ? "PAY_AT_APPOINTMENT" as const : null
  }

  if (mode !== "FULL_PREPAYMENT" || hold?.state !== "CONFIRMED" || hold.policyVersion !== FULL_PREPAYMENT_POLICY
    || hold.cardConsent || hold.itemCount !== rows.length) return null
  const anchor = rows.find(({ id }) => id === hold.anchorAppointmentId)
  if (!anchor || rows.some((row) => row !== anchor && (row.stripePayment || row.squarePayment))) return null
  const stripe = anchor.stripePayment
  const square = anchor.squarePayment
  const paid = hold.paymentProvider === "STRIPE" && !square && stripe?.paidAt
    && !stripe.attempts.length && stripe.merchantAccountId === hold.merchantAccountId && stripe.livemode === hold.livemode
    ? stripe : hold.paymentProvider === "SQUARE" && !stripe && square?.paidAt && !square.orderCanceledAt && square.bookingPrepayment
      && square.merchantRef === hold.merchantRef && square.merchantId === hold.merchantAccountId
      && square.locationId === hold.squareLocationId ? square : null
  const total = rows.reduce((sum, { servicePriceCents }) => sum + (servicePriceCents ?? 0), 0)
  return paid && total === paid.amountCents && total === hold.amountCents && rows.every((row) =>
    row.servicePriceCents !== null && row.serviceCurrency?.toUpperCase() === paid.currency.toUpperCase()
    && (hold.paymentProvider === "STRIPE" ? row.originalStripeMerchantId : row.originalSquareMerchantId) === hold.merchantRef)
    ? "FULL_PREPAYMENT" as const : null
}

/** An edit starts with an intact future successive visit owned by the signed-in client. */
export function canChangeClientItinerary(rows: Booking, now: Date) {
  const first = rows[0]
  return rows.length > 1 && rows.length <= 4 && first.bookingGroup?.successiveVisitOptionKey
    && first.bookingGroup.status === "CONFIRMED" && !first.bookingGroup.couplesBooking
    && first.practice.bookingPolicy?.enabled && first.practice.bookingPolicy.approvalMode === "AUTO_CONFIRM"
    && clientItineraryPayment(rows) && rows.every((row, index) =>
      row.bookingGroupOrder === index && row.status === "CONFIRMED" && row.event.status === "CONFIRMED"
      && row.event.blocksAvailability && row.event.kind === "APPOINTMENT" && row.event.ownerUserId === row.therapistId
      && row.event.practiceId === first.practiceId && row.event.startsAt > now && row.fixedLocationId === first.fixedLocationId
      && !row.mobileVisitAddress && !row.attendeeKind && !row.checkedInAt && !row.serviceStartedAt
      && row.departures.length === 0 && Boolean(row.serviceVariantId))
}

/** Bind submissions to the appointment and Calendar state shown before the client acted. */
export function bookingRevision(rows: Booking) {
  return createHash("sha256").update(JSON.stringify(rows.map((row) => [
    row.id, row.updatedAt, row.event.updatedAt, row.bookingGroup?.prepayment?.state,
  ]))).digest("hex")
}

/** Consent follows the booking's original anchor even when Calendar reorders its items. */
function bookingNoticeAnchor(rows: readonly Row[]) {
  const first = rows[0]
  return first?.bookingGroupId ? rows.find(({ bookingGroupOrder }) => bookingGroupOrder === 0) : first
}

/** Check-in applies to one active reservation within the already authorized booking. */
function clientAppointmentProgress(row: Row, now: Date) {
  if (row.event.practiceId !== row.practiceId || row.event.kind !== "APPOINTMENT") return null
  const progress = appointmentProgress(row, now)
  return progress && { state: progress.state, canCheckIn: !row.attendeeKind && progress.canCheckIn }
}

/** Staff review ordinary unpaid appointments independently; linked visits and payment receipts stay together. */
function independentlyManagedClientBooking(rows: Booking) {
  const group = rows[0].bookingGroup
  return Boolean(group && (group.status === "REQUESTED" || group.status === "CONFIRMED")
    && !group.replacement && !group.couplesBooking && !group.successiveVisitOptionKey && !group.concurrentPackageOptionKey
    && !group.prepayment && !group.creditRedemption && rows.every((row) =>
      !row.stripePayment && !row.squarePayment && !row.cardReserveOriginalStart && !row.cardReserveCancelledAt))
}

/** Keep the approved remainder of ordinary bookings actionable after a separate item was declined. */
function rowsForClientCancellation(rows: Booking, independentlyManaged: boolean): Booking {
  if (!independentlyManaged) return rows
  const remaining = rows.filter((row) => row.status !== "CANCELLED" || row.event.status !== "CANCELLED")
  return remaining[0] && remaining.length !== rows.length ? [remaining[0], ...remaining.slice(1)] : rows
}

/** Export only appointments backed by a confirmed reservation and settled booking state. */
function canExportClientAppointment(row: Row, independentlyManaged: boolean) {
  return row.status === "CONFIRMED" && row.event.status === "CONFIRMED" && row.event.blocksAvailability
    && row.event.kind === "APPOINTMENT" && row.event.practiceId === row.practiceId
    && (!row.bookingGroupId || independentlyManaged || row.bookingGroup?.status === "CONFIRMED")
    && (!row.bookingGroup?.prepayment || row.bookingGroup.prepayment.state === "CONFIRMED")
    && row.departures.length === 0 && row.startsAt < row.endsAt
}

export function bookingModel(rows: Booking, now: Date) {
  const [first] = rows
  const noticeAnchor = bookingNoticeAnchor(rows)
  const hold = first.bookingGroup?.prepayment
  const cardTerms = hold?.policyVersion === CARD_RESERVE_POLICY ? hold.cardConsent : null
  const cancelHours = cardTerms && rows.some((row) => !row.cardReserveFeeRevokedAt)
    ? cardTerms.cancelHours : null
  const toActionSlot = (row: Row) => ({
    startsAt: row.startsAt, occupiedFrom: row.event.startsAt, status: row.status, clientConfirmed: Boolean(row.clientConfirmedAt),
    cardNoticeApplies: !row.cardReserveFeeRevokedAt,
  })
  const action = clientBookingActions([toActionSlot(first), ...rows.slice(1).map(toActionSlot)], { now, cancelHours })
  const independentlyManaged = independentlyManagedClientBooking(rows)
  const cancellationRows = rowsForClientCancellation(rows, independentlyManaged)
  const cancellationAction = cancellationRows === rows ? action : clientBookingActions(
    [toActionSlot(cancellationRows[0]), ...cancellationRows.slice(1).map(toActionSlot)], { now, cancelHours },
  )
  const requiresPractice = rows.some((row) => row.departures.length > 0
    || row.event.status !== row.status || (["CONFIRMED", "REQUESTED"].includes(row.status) && !row.event.blocksAvailability))
  const pendingPayment = hold?.state === "AWAITING_APPROVAL" || hold?.state === "AWAITING_PAYMENT"
  const unresolvedPayment = hold?.state === "PAID_REVIEW" || (!pendingPayment && rows.some((row) =>
    (row.stripePayment && !row.stripePayment.paidAt && row.stripePayment.attempts.length > 0)
      || (row.squarePayment && !row.squarePayment.paidAt && !row.squarePayment.orderCanceledAt)))
  const creditRedemption = first.bookingGroup?.creditRedemption
  const hasPayment = rows.some((row) => row.stripePayment?.paidAt || row.squarePayment?.paidAt)
  const isPastVisit = rows.every((row) => row.endsAt <= now && PAST_VISIT_STATUSES.some((status) => status === row.status))
  const canChangeItinerary = Boolean(first.practiceClient.userId && canChangeClientItinerary(rows, now))
  const publicPath = first.practice.bookingPolicy?.enabled === true
    ? publicBookingPathForPractice(first.practice) : ""
  return {
    revision: bookingRevision(rows),
    practiceName: first.practice.name,
    couplesBooking: first.bookingGroup?.couplesBooking === true,
    successiveVisit: Boolean(first.bookingGroup?.successiveVisitOptionKey),
    concurrentPackage: first.bookingGroup?.concurrentPackageName ?? null,
    canChangeItinerary,
    attendeeName: first.attendeeName ?? null,
    credit: creditRedemption ? bookingCreditReceipt(creditRedemption) : undefined,
    contactForMove: first.startsAt > now && Boolean(
      ((creditRedemption || first.attendeeKind || first.bookingGroup?.couplesBooking || first.bookingGroup?.concurrentPackageOptionKey || (first.bookingGroup?.successiveVisitOptionKey && !canChangeItinerary)) && first.status === "CONFIRMED")
      || (first.mobileVisitAddress && (first.status === "CONFIRMED" || first.status === "REQUESTED")),
    ),
    reschedulePath: publicPath && canReplaceBooking(rows, now) ? publicPath : null,
    initialService: first.serviceVariantId,
    timeZone: first.bookingTimezone ?? first.event.timezone,
    fixedLocation: bookedFixedLocation(first),
    mobileVisitAddress: readMobileVisitAddress(first.mobileVisitAddress),
    location: first.bookingLocation,
    appointments: rows.map((row) => ({
      id: row.id, progress: clientAppointmentProgress(row, now),
      canAddToCalendar: canExportClientAppointment(row, independentlyManaged),
      attendeeName: row.attendeeName,
      couplesUpdated: Boolean(row.couplesChangedAt),
      name: row.serviceName ?? row.serviceType.name, variant: row.serviceVariantName,
      startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), status: row.status,
      cancellationPolicy: row.serviceCancellationPolicy,
      priceCents: row.servicePriceCents, currency: row.serviceCurrency,
    })),
    confirmed: rows.every((row) => Boolean(row.clientConfirmedAt) && row.status === "CONFIRMED"),
    canConfirm: action.canConfirm && !requiresPractice && !pendingPayment,
    canCancel: cancellationAction.canCancel && !requiresPractice && !unresolvedPayment,
    confirmBy: action.confirmBy.toISOString(),
    cancelBy: cancellationAction.cancelBy.toISOString(),
    cardNoticeHours: cancelHours,
    hasPayment,
    contactPractice: requiresPractice || unresolvedPayment,
    appointmentNotices: noticeAnchor && (noticeAnchor.attendeeKind !== "GUEST" || noticeAnchor.bookingGroup?.couplesBooking)
      && rows.some(({ status, startsAt }) => (status === "CONFIRMED" || status === "REQUESTED") && startsAt > now)
      && (noticeAnchor.noticeChannel || first.practice.bookingPolicy?.confirmationDelayMinutes != null
        || first.practice.bookingPolicy?.reminderLeadMinutes != null)
      ? { choice: { channel: noticeAnchor.noticeChannel, phone: noticeAnchor.noticeSmsPhone }, smsEnabled: hasWaitlistSmsDelivery() } : null,
    rebookHref: isPastVisit && publicPath && !first.attendeeKind ? first.serviceVariantId
      ? `${publicPath}?service=${encodeURIComponent(first.serviceVariantId)}`
      : publicPath : null,
  }
}

export type ClientBookingModel = ReturnType<typeof bookingModel>

/** Select the requested appointment only within the current account or guest management scope. */
export async function readClientBookingCalendarAppointment(db: Db, credential: ClientBookingCredential, appointmentId: string) {
  const rows = await readBooking(db, credential, new Date())
  const row = rows?.find((item) => item.id === appointmentId)
  return rows && row && canExportClientAppointment(row, independentlyManagedClientBooking(rows))
    ? { id: row.id, startsAt: row.startsAt, endsAt: row.endsAt, updatedAt: row.updatedAt }
    : null
}

export async function getClientBooking(credential: ClientBookingCredential, guard?: ClientBookingActionGuard) {
  if (guard) return prisma.$transaction(async (tx) => {
    const initial = await readBooking(tx, credential, new Date())
    const current = initial && await readLockedClientBooking(tx, credential, initial, guard)
    return current ? bookingModel(current.rows, current.now) : null
  })
  const now = new Date()
  const rows = await readBooking(prisma, credential, now)
  return rows ? bookingModel(rows, now) : null
}

/** The delivery claim already holds the practice and anchor locks when capturing this scope. */
export async function getClientBookingSmsContext(db: Db, credential: ClientBookingCredential, now: Date): Promise<BookingSmsContext | null> {
  const rows = await readBooking(db, credential, now)
  return rows && [bookingNoticeAnchor(rows), rows]
}

/** Query only appointment previews belonging to the current account. */
export async function listClientBookings(userId: string) {
  const now = new Date()
  const account = { practiceClient: { userId } }
  const ongoing = { endsAt: { gt: now } }
  const select = { id: true, startsAt: true, status: true, serviceName: true, bookingTimezone: true, attendeeName: true,
    bookingGroup: { select: { couplesBooking: true } },
    serviceType: { select: { name: true } }, event: { select: {
      timezone: true,
      notificationIntents: {
        where: { action: CALENDAR_APPOINTMENT_IMPORT_ACTION, recipientUserId: userId, deliveryStatus: "PENDING" },
        select: { id: true }, take: 1,
      },
    } },
    practice: { select: { id: true, name: true } } } satisfies Prisma.AppointmentSelect
  const [upcoming, recent] = await Promise.all([
    // The first appointment represents a group in both lists, even while later services are still in progress.
    prisma.appointment.findMany({ where: { ...account, OR: [
      { bookingGroupId: null, ...ongoing },
      { bookingGroupOrder: 0, bookingGroup: { appointments: { some: ongoing } } },
    ] }, select, orderBy: { startsAt: "asc" }, take: 100 }),
    prisma.appointment.findMany({ where: { ...account, OR: [
      { bookingGroupId: null, endsAt: { lte: now } },
      { bookingGroupOrder: 0, bookingGroup: { appointments: { none: ongoing } } },
    ] }, select, orderBy: { startsAt: "desc" }, take: 100 }),
  ])
  const access = new Map(await Promise.all([...new Set([...upcoming, ...recent].map(({ practice }) => practice.id))]
    .map(async (id) => [id, await appointmentPilotBookingAccess(prisma, id, userId)] as const)))
  return {
    upcoming: upcoming.filter(({ practice }) => access.get(practice.id) !== "denied"),
    recent: recent.filter(({ practice }) => access.get(practice.id) !== "denied"),
  }
}

/** Show later bookings eligible for self-service only to the verified account on the offer. */
export async function listWaitlistReplacementBookings(scope: {
  practiceId: string; practiceClientId: string; userId: string; startsAt: Date
}) {
  const { practiceId, practiceClientId, userId, startsAt } = scope
  const limit = 20
  const now = new Date()
  const eligible = []
  let cursor: string | undefined
  do {
    const candidates = await prisma.appointment.findMany({
      where: {
        practiceId, practiceClientId, practiceClient: { userId }, startsAt: { gt: startsAt }, status: "CONFIRMED",
        OR: [{ bookingGroupId: null }, { bookingGroupOrder: 0 }],
      },
      include: bookingInclude,
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: limit,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    })
    const bundles = await Promise.all(candidates.map((candidate) => readBookingBundle(prisma, candidate)))
    // Evaluate each whole booking before applying the display limit.
    for (const rows of bundles) {
      if (!rows || rows[0].startsAt <= startsAt || !canReplaceBooking(rows, now)) continue
      const [first] = rows
      eligible.push({ id: first.id, name: first.serviceName ?? first.serviceType.name,
        startsAt: first.startsAt, timeZone: first.event.timezone })
      if (eligible.length === limit) return eligible
    }
    cursor = candidates.length === limit ? candidates.at(-1)?.id : undefined
  } while (cursor)
  return eligible
}

/** Follow the same event-before-appointment order as scheduling edits and payment settlement. */
async function lockClientBooking(tx: Db, rows: Booking) {
  await lockPractitionerCalendar(tx, rows.map((row) => row.therapistId))
  const practiceIds = [rows[0].practiceId, ...rows.flatMap((row) => row.originalMerchantPracticeId ?? [])]
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "Practice" WHERE id IN (${Prisma.join(practiceIds)}) ORDER BY id FOR NO KEY UPDATE`)
  if (rows[0].bookingGroupId) {
    await tx.$queryRaw`SELECT "bookingGroupId" FROM "BookingPrepayment" WHERE "bookingGroupId" = ${rows[0].bookingGroupId} FOR UPDATE`
  }
  await lockBookingEvents(tx, rows)
  await tx.$queryRaw`SELECT id FROM "PracticeClient" WHERE id = ${rows[0].practiceClientId} FOR NO KEY UPDATE`
}

/** Verify channel authorization and record inbound replay protection under the booking locks. */
async function readLockedClientBooking(tx: Db, credential: ClientBookingCredential, initial: Booking, guard?: ClientBookingActionGuard) {
  await lockClientBooking(tx, initial)
  const now = new Date()
  const rows = await readBooking(tx, credential, now)
  if (!rows || (guard && !await guard(tx, now, [bookingNoticeAnchor(rows), rows]))) return null
  return { now, rows }
}

async function lockBookingEvents(tx: Db, rows: Booking) {
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "CalendarEvent" WHERE id IN (${Prisma.join(rows.map((row) => row.eventId))}) ORDER BY id FOR UPDATE`)
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "Appointment" WHERE id IN (${Prisma.join(rows.map((row) => row.id))}) ORDER BY id FOR UPDATE`)
}

/** A scoped guest link and an account booking can change the preference for their own booking. */
export async function setClientAppointmentNoticeChoice(credential: ClientBookingCredential, choice: AppointmentNoticeChoice) {
  return prisma.$transaction(async (tx) => {
    const initial = await readBooking(tx, credential, new Date())
    const originalAnchor = initial && bookingNoticeAnchor(initial)
    if (!originalAnchor) return false
    await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${originalAnchor.id} FOR UPDATE`
    // Replacement confirmation also takes the client lock after appointment
    // locks. Choices on the source and replacement share one ordering fence.
    await tx.$queryRaw`SELECT id FROM "PracticeClient" WHERE id = ${originalAnchor.practiceClientId} FOR NO KEY UPDATE`
    const now = new Date()
    const rows = await readBooking(tx, credential, now)
    const anchor = rows && bookingNoticeAnchor(rows)
    if (!rows || anchor?.id !== originalAnchor.id || anchor.practiceClientId !== originalAnchor.practiceClientId
      || anchor.practiceId !== originalAnchor.practiceId || !bookingModel(rows, now).appointmentNotices) return false
    const { _max } = await tx.appointment.aggregate({
      where: { practiceId: anchor.practiceId, practiceClientId: anchor.practiceClientId },
      _max: { noticePreferenceAt: true },
    })
    // Advance consent even within one clock tick across both sides of a move.
    const preferenceAt = new Date(Math.max(+now, Number(_max.noticePreferenceAt) + 1))
    await tx.appointment.update({
      where: { id: anchor.id },
      data: { noticeChannel: choice.channel, noticeSmsPhone: choice.phone, noticePreferenceAt: preferenceAt, updatedAt: anchor.updatedAt },
    })
    return true
  })
}

/** Record arrival using the account or signed guest credential and a current booking revision. */
export async function checkInClientBooking(
  credential: ClientBookingCredential, revision: string, appointmentId: string, guard?: ClientBookingActionGuard,
) {
  if (!isClientBookingId(appointmentId)) return null
  return prisma.$transaction(async (tx) => {
    const initial = await readBooking(tx, credential, new Date())
    if (!initial?.some((row) => row.id === appointmentId)) return null
    const current = await readLockedClientBooking(tx, credential, initial, guard)
    if (!current) return null
    const { rows, now } = current
    const appointment = rows.find((row) => row.id === appointmentId)
    if (!appointment) return null

    const model = bookingModel(rows, now)
    const progress = clientAppointmentProgress(appointment, now)
    if (progress && appointment.checkedInAt) return { model, changed: false, checkedIn: true }
    if (model.revision !== revision || !progress?.canCheckIn) return { model, changed: false, checkedIn: false }

    await recordAppointmentProgress(tx, appointment, "check-in", now, "userId" in credential ? credential.userId : null)
    const updated = await readBooking(tx, credential, now)
    return { model: updated ? bookingModel(updated, now) : null, changed: true, checkedIn: true }
  })
}

/** Recheck ownership, payment state, cutoffs and the UI revision under the mutation locks. */
export async function updateClientBooking(
  credential: ClientBookingCredential, revision: string, action: "confirm" | "cancel", guard?: ClientBookingActionGuard,
) {
  return prisma.$transaction(async (tx) => {
    const initial = await readBooking(tx, credential, new Date())
    if (!initial) return null
    const shown = bookingModel(initial, new Date())
    if (!guard && (shown.revision !== revision || !(action === "confirm" ? shown.canConfirm : shown.canCancel))) {
      return { model: shown, changed: false as const, waitlistReleaseEventId: action === "cancel" && initial.every((row) => row.status === "CANCELLED")
        ? initial.map((row) => row.eventId).sort()[0] : null }
    }
    const current = await readLockedClientBooking(tx, credential, initial, guard)
    if (!current) return null
    const { rows, now } = current
    const model = bookingModel(rows, now)
    const allowed = action === "confirm" ? model.canConfirm : model.canCancel
    if (model.revision !== revision || !allowed) {
      return { model, changed: false as const, waitlistReleaseEventId: action === "cancel" && rows.every((row) => row.status === "CANCELLED")
        ? rows.map((row) => row.eventId).sort()[0] : null }
    }
    const [first] = rows
    const isCancel = action === "cancel"
    const affectedRows = isCancel ? rowsForClientCancellation(rows, independentlyManagedClientBooking(rows)) : rows
    const eventIds = affectedRows.map((row) => row.eventId)
    const released = isCancel ? await captureWaitlistCancellationRelease(tx, eventIds, now) : []
    if (isCancel) {
      const groupId = first.bookingGroupId
      const hold = first.bookingGroup?.prepayment
      if (groupId && (hold?.state === "AWAITING_APPROVAL" || hold?.state === "AWAITING_PAYMENT")) {
        // A later paid receipt still has its original operation and can enter payment review.
        await tx.bookingPrepayment.update({ where: { bookingGroupId: groupId }, data: { state: "RELEASED" } })
        if (hold.policyVersion === FULL_PREPAYMENT_POLICY) await finishGiftCreditReservation(tx, groupId, false)
      }
      await tx.calendarEvent.updateMany({ where: { id: { in: eventIds } }, data: { status: "CANCELLED", blocksAvailability: false } })
      await tx.calendarResourceBooking.deleteMany({ where: { eventId: { in: eventIds } } })
      if (groupId) await tx.bookingGroup.update({ where: { id: groupId }, data: { status: "CANCELLED" } })
    }
    const staff = await tx.practiceMembership.findMany({
      where: { practiceId: first.practiceId, role: { in: ["OWNER", "STAFF"] } }, select: { userId: true },
    })
    for (const row of affectedRows) {
      await tx.appointment.update({ where: { id: row.id }, data: isCancel
        ? { status: "CANCELLED", ...(row.cardReserveOriginalStart && { cardReserveCancelledAt: now }) }
        : { clientConfirmedAt: now } })
      if (isCancel && row.bookingGroup?.creditRedemption?.cancellationPolicy) {
        await recordBookingCreditCancellation(tx, {
          practiceId: row.practiceId, purchaserUserId: row.practiceClient.userId, startsAt: row.startsAt, recordedAt: now,
          commitment: { appointmentId: row.id, bookingGroupId: row.bookingGroupId }, reason: "cancel",
        })
      }
      await writeCalendarAuditAndNotifications(tx, {
        practiceId: row.practiceId, eventId: row.eventId, actorUserId: "userId" in credential ? credential.userId : null,
        action: isCancel ? "calendar.appointment.client_cancel" : "calendar.appointment.client_confirm",
        recipientUserIds: [row.therapistId, ...staff.map(({ userId }) => userId)],
        payload: { appointmentId: row.id, status: isCancel ? "CANCELLED" : "CONFIRMED" },
      })
    }
    const waitlistReleaseEventId = await queueWaitlistCancellationRelease(tx, released)
    const updated = await readBooking(tx, credential, now)
    return { model: updated ? bookingModel(updated, now) : null, changed: true as const,
      cancelledEventIds: isCancel ? eventIds : [], waitlistReleaseEventId, practiceSlug: first.practice.slug }
  })
}

/** Verify the account or guest capability before exposing the original or admitting a replacement request. */
export async function getBookingReplacementSource(credential: ClientBookingCredential) {
  const now = new Date()
  const rows = await readBooking(prisma, credential, now)
  if (!rows || rows.some(({ attendeeKind }) => attendeeKind)) return null
  const [original] = rows
  return {
    originalAppointmentId: original.id,
    originalStartsAt: original.startsAt.toISOString(),
    practiceId: original.practiceId,
    practiceClientId: original.practiceClientId,
    guestEmail: original.practiceClient.email,
    model: { ...bookingModel(rows, now), revision: replacementRevision(rows) },
  }
}

/** Bind the move to the accepted schedule and terms while allowing attendance acknowledgement. */
function replacementRevision(rows: readonly Row[]) {
  return createHash("sha256").update(JSON.stringify(rows.map((row) => [
    row.id, row.eventId, row.practiceClient.userId, row.therapistId,
    row.startsAt, row.endsAt, row.event.startsAt, row.event.endsAt, row.event.timezone,
    row.serviceTypeId, row.serviceVariantId, row.serviceName, row.serviceVariantName, row.servicePriceCents,
    row.serviceCurrency, row.serviceCancellationPolicy, row.bookingLocation, row.originalMerchantPracticeId,
    row.originalMerchantLabel, row.originalStripeMerchantId, row.originalSquareMerchantId,
  ]))).digest("hex")
}

type ReplacementSource = {
  originalAppointmentId: string | null
  originalRevision: string
  practiceId: string
  practiceClientId: string
}

/** Serialize changes to the source after the replacement's own scheduling locks are in place. */
async function lockReplacementSource(tx: Db, source: ReplacementSource) {
  const { originalAppointmentId, practiceId, practiceClientId } = source
  if (!originalAppointmentId) return null
  const read = async () => {
    const anchor = await tx.appointment.findFirst({
      where: { id: originalAppointmentId, practiceId, practiceClientId },
      include: bookingInclude,
    })
    return anchor ? readBookingBundle(tx, anchor) : null
  }
  const initial = await read()
  if (!initial || !canReplaceBooking(initial, new Date())) return null
  await lockBookingEvents(tx, initial)
  await tx.$queryRaw`SELECT id FROM "PracticeClient" WHERE id = ${practiceClientId} FOR NO KEY UPDATE`
  const rows = await read()
  return rows && rows[0].id === originalAppointmentId && canReplaceBooking(rows, new Date())
    && replacementRevision(rows) === source.originalRevision ? rows : null
}

function readProposedReplacement(tx: Db, bookingGroupId: string, scope: Pick<ReplacementSource, "practiceId" | "practiceClientId">) {
  return tx.appointment.findMany({
    where: { bookingGroupId, practiceId: scope.practiceId, practiceClientId: scope.practiceClientId },
    include: bookingInclude,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  })
}

/** Store the pending move without releasing the source, including for checkout or staff approval. */
export async function createClientBookingReplacement(tx: Db, bookingGroupId: string, source: ReplacementSource) {
  const rows = await lockReplacementSource(tx, source)
  if (!rows) return false
  const originalAppointmentId = rows[0].id
  const pending = await tx.bookingReplacement.findFirst({
    where: { originalAppointmentId, bookingGroup: { appointments: { some: { status: "REQUESTED" } } } },
    select: { bookingGroupId: true },
  })
  if (pending) return false
  const proposed = await readProposedReplacement(tx, bookingGroupId, source)
  if (!proposed.length) return false
  await tx.bookingReplacement.create({
    data: { bookingGroupId, originalAppointmentId, originalRevision: source.originalRevision,
      replacementRevision: replacementRevision(proposed) },
  })
  return true
}

/**
 * The caller confirms the replacement in this transaction. Return null if the
 * source changed or its reservation deadline passed while waiting for locks.
 */
export async function confirmClientBookingReplacement(
  tx: Db, bookingGroupId: string,
  { authorizeSource, confirmBefore }: {
    authorizeSource?: (rows: { fixedLocationId: string | null; therapistId: string }[]) => Promise<void>
    confirmBefore?: number
  } = {},
) {
  const canConfirmNow = () => confirmBefore === undefined || Date.now() < confirmBefore
  const move = await tx.bookingReplacement.findUnique({
    where: { bookingGroupId },
    include: { bookingGroup: { select: { practiceId: true, practiceClientId: true, createdById: true } } },
  })
  if (!move) return canConfirmNow() ? [] : null
  // The caller holds the proposal's reservation locks. Staff changes to its
  // accepted schedule or terms require a fresh client request.
  const proposed = await readProposedReplacement(tx, bookingGroupId, move.bookingGroup)
  if (replacementRevision(proposed) !== move.replacementRevision) return null
  const rows = await lockReplacementSource(tx, { ...move, ...move.bookingGroup })
  if (!rows) return null
  await authorizeSource?.(rows)
  const [original] = rows
  const eventIds = rows.map((row) => row.eventId)
  const released = await captureWaitlistCancellationRelease(tx, eventIds)
  if (!canConfirmNow() || !canReplaceBooking(rows, new Date())) return null
  // Use the most recent explicit choice on either booking, including withdrawals made while the move was pending.
  const newAnchor = bookingNoticeAnchor(proposed)
  const sourceAnchor = bookingNoticeAnchor(rows)
  if (newAnchor && sourceAnchor?.noticePreferenceAt
    && (!newAnchor.noticePreferenceAt || sourceAnchor.noticePreferenceAt > newAnchor.noticePreferenceAt)) {
    await tx.appointment.update({
      where: { id: newAnchor.id },
      data: {
        noticeChannel: sourceAnchor.noticeChannel,
        noticeSmsPhone: sourceAnchor.noticeSmsPhone,
        noticePreferenceAt: sourceAnchor.noticePreferenceAt,
      },
    })
  }
  // The original remains reserved until this transaction accepts the move.
  await tx.calendarEvent.updateMany({ where: { id: { in: eventIds } }, data: { status: "CANCELLED", blocksAvailability: false } })
  await tx.calendarResourceBooking.deleteMany({ where: { eventId: { in: eventIds } } })
  await tx.appointment.updateMany({ where: { eventId: { in: eventIds } }, data: { status: "CANCELLED" } })
  if (original.bookingGroupId) {
    await tx.bookingGroup.update({ where: { id: original.bookingGroupId }, data: { status: "CANCELLED" } })
  }
  const staff = await tx.practiceMembership.findMany({
    where: { practiceId: original.practiceId, role: { in: ["OWNER", "STAFF"] } }, select: { userId: true },
  })
  for (const row of rows) {
    await writeCalendarAuditAndNotifications(tx, {
      practiceId: row.practiceId, eventId: row.eventId, actorUserId: move.bookingGroup.createdById,
      action: "calendar.appointment.client_reschedule",
      recipientUserIds: [row.therapistId, ...staff.map(({ userId }) => userId)],
      payload: { appointmentId: row.id, replacementBookingGroupId: bookingGroupId, status: "CANCELLED" },
    })
  }
  await queueWaitlistCancellationRelease(tx, released)
  return eventIds
}
