import "server-only"

import { randomBytes } from "node:crypto"
import { Prisma, type AppointmentNoticeKind } from "@prisma/client"
import { getAuthSecret, getSiteUrl } from "@/lib/auth-env"
import { appointmentNoticeText, sendAppointmentNoticeEmail } from "@/lib/auth-mail"
import { acceptsWaitlistSmsNumber, hasWaitlistSmsDelivery, sendControlledBookingSms } from "@/lib/booking-waitlist-sms"
import { controlledAppointmentSmsReplySecret } from "@/lib/appointment-sms-reply-adapter"
import { appointmentSmsReplyDigest, appointmentSmsReplyScope } from "@/lib/appointment-sms-reply-scope"
import { accountClientBookingHref, createClientBookingToken, guestClientBookingHref } from "@/lib/client-booking-access"
import { bookingAttendanceHref } from "@/lib/booking-attendee"
import { getClientBookingSmsContext } from "@/lib/client-bookings"
import { prisma } from "@/lib/prisma"
import { appointmentPilotBookingAccess } from "@/lib/practice-payments/pilot-access"
import { PUBLIC_PRODUCT_IDENTITY } from "@/lib/public-product-identity.js"

const retryMinutes = 15
const batchSize = 16

type DueNotice = {
  appointmentId: string
  kind: AppointmentNoticeKind
  occurrenceAt: Date
  endsAt: Date
  practiceId: string
  practiceClientId: string
  userId: string | null
  guestEmail: string | null
  attendeeRevision: Date | null
  attendanceOnly: boolean
  forDependent: boolean
  channel: "EMAIL" | "SMS"
  recipient: string
}

/**
 * Find due notices from current Calendar state. A couples update has its own
 * receipt and goes only to the selected appointment's current guest.
 */
function dueNotices(db: Prisma.TransactionClient, now: Date, key?: Pick<DueNotice, "appointmentId" | "kind" | "occurrenceAt">) {
  const exact = key ? Prisma.sql`AND a."id" = ${key.appointmentId} AND n.kind = ${key.kind}::"AppointmentNoticeKind"
      AND n.occurrence = ${key.occurrenceAt}` : Prisma.empty
  return db.$queryRaw<DueNotice[]>`
    SELECT a."id" AS "appointmentId", a."practiceId", a."practiceClientId", c."userId", c."email" AS "guestEmail",
      a."attendeeRevision", contact."attendanceOnly",
      (a."attendeeKind" IS NOT DISTINCT FROM 'DEPENDENT'::"BookingAttendeeKind") AS "forDependent",
      contact.channel, recipient.address AS recipient, n.kind, n.occurrence AS "occurrenceAt",
      COALESCE(bundle."endsAt", a."endsAt") AS "endsAt"
    FROM "Appointment" a
    JOIN "CalendarEvent" e ON e."id" = a."eventId" AND e."practiceId" = a."practiceId"
    JOIN "PracticeClient" c ON c."id" = a."practiceClientId" AND c."practiceId" = a."practiceId"
    JOIN "BookingPolicy" p ON p."practiceId" = a."practiceId"
    LEFT JOIN "User" u ON u."id" = c."userId"
    LEFT JOIN "BookingGroup" g ON g."id" = a."bookingGroupId"
    LEFT JOIN "BookingPrepayment" payment ON payment."bookingGroupId" = g."id"
    LEFT JOIN LATERAL (
      SELECT MIN(sibling."startsAt") AS "startsAt", MAX(sibling."endsAt") AS "endsAt"
      FROM "Appointment" sibling WHERE sibling."bookingGroupId" = g."id"
    ) bundle ON TRUE
    CROSS JOIN LATERAL (VALUES
      ('CONFIRMATION'::"AppointmentNoticeKind",
        COALESCE(a."noticeConfirmedAt", a."noticePreferenceAt"),
        COALESCE(a."noticeConfirmedAt", a."noticePreferenceAt") + p."confirmationDelayMinutes" * INTERVAL '1 minute'),
      ('REMINDER'::"AppointmentNoticeKind",
        CASE WHEN g."couplesBooking" AND a."bookingGroupOrder" = 1 AND a."attendeeKind" = 'GUEST'
          THEN COALESCE(a."attendeeRevision", bundle."startsAt") ELSE COALESCE(bundle."startsAt", a."startsAt") END,
        COALESCE(bundle."startsAt", a."startsAt") - p."reminderLeadMinutes" * INTERVAL '1 minute'),
      ('COUPLES_UPDATE'::"AppointmentNoticeKind", a."couplesChangedAt", a."couplesChangedAt")
    ) n(kind, occurrence, due)
    CROSS JOIN LATERAL (SELECT
      CASE WHEN n.kind = 'COUPLES_UPDATE' OR (n.kind = 'REMINDER' AND g."couplesBooking"
        AND a."bookingGroupOrder" = 1 AND a."attendeeKind" = 'GUEST' AND a."attendeeRevision" IS NOT NULL)
        THEN 'EMAIL'::"AppointmentNoticeChannel" ELSE a."noticeChannel" END AS channel,
      (a."attendeeKind" IS NOT DISTINCT FROM 'GUEST'::"BookingAttendeeKind"
        AND (n.kind = 'COUPLES_UPDATE' OR NOT COALESCE(g."couplesBooking" AND a."bookingGroupOrder" = 0, false))) AS "attendanceOnly"
    ) contact
    CROSS JOIN LATERAL (SELECT CASE contact.channel
      WHEN 'SMS' THEN a."noticeSmsPhone"
      WHEN 'EMAIL' THEN CASE WHEN contact."attendanceOnly" THEN a."attendeeEmail"
        WHEN c."userId" IS NULL THEN c."email" WHEN u."emailVerified" IS NOT NULL THEN u."email" END
    END AS address) recipient
    LEFT JOIN "AppointmentNoticeDelivery" d ON d."appointmentId" = a."id" AND d."kind" = n.kind AND d."occurrenceAt" = n.occurrence
    WHERE a."status" = 'CONFIRMED' AND a."startsAt" > ${now}
      AND e."status" = 'CONFIRMED' AND e."blocksAvailability" AND e."startsAt" > ${now}
      AND (n.kind = 'COUPLES_UPDATE' AND g."couplesBooking" AND contact."attendanceOnly"
        OR n.kind <> 'COUPLES_UPDATE' AND (
          a."noticePreferenceAt" IS NOT NULL
          OR n.kind = 'REMINDER' AND g."couplesBooking" AND a."bookingGroupOrder" = 1 AND a."attendeeRevision" IS NOT NULL
        ) AND (n.kind <> 'CONFIRMATION' OR NOT COALESCE(g."couplesBooking" AND a."bookingGroupOrder" = 1
          AND a."couplesChangedAt" IS NOT NULL, false)))
      AND recipient.address IS NOT NULL
      AND (NOT contact."attendanceOnly" OR (contact.channel = 'EMAIL' AND c."userId" IS NOT NULL))
      AND (contact.channel = 'EMAIL' OR ${hasWaitlistSmsDelivery()})
      AND (a."bookingGroupId" IS NULL OR ((a."bookingGroupOrder" = 0 OR
        (g."couplesBooking" AND a."bookingGroupOrder" = 1 AND a."attendeeKind" = 'GUEST')) AND g."status" = 'CONFIRMED'
        AND g."practiceId" = a."practiceId" AND g."practiceClientId" = a."practiceClientId"
        AND (payment."bookingGroupId" IS NULL OR payment."state" = 'CONFIRMED')
        AND NOT EXISTS (SELECT 1 FROM "Appointment" sibling
          JOIN "CalendarEvent" se ON se."id" = sibling."eventId"
          WHERE sibling."bookingGroupId" = g."id" AND (sibling."status" <> 'CONFIRMED'
            OR sibling."practiceId" <> a."practiceId" OR sibling."practiceClientId" <> a."practiceClientId"
            OR se."status" <> 'CONFIRMED' OR NOT se."blocksAvailability" OR se."startsAt" <= ${now})
        )))
      AND NOT EXISTS (SELECT 1 FROM "PracticeAppointmentDeparture" h
        WHERE h."appointmentId" = a."id" AND h."state" NOT IN ('RESOLVED', 'CANCELLED'))
      AND n.due <= ${now} AND d."attemptedAt" IS NULL
      AND (d."nextAttemptAt" IS NULL OR d."nextAttemptAt" <= ${now})
      ${exact}
    ORDER BY n.due, a."id", n.kind LIMIT ${key ? 1 : batchSize}`
}

/** The appointment lock orders withdrawal and channel changes against the durable attempt fence. */
async function claimAppointmentNotice(key: DueNotice) {
  return prisma.$transaction(async (tx) => {
    // Calendar operators lock practice and event state before changing the appointment.
    await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${key.practiceId} FOR NO KEY UPDATE`
    await tx.$queryRaw`SELECT e."id" FROM "CalendarEvent" e JOIN "Appointment" a ON a."eventId" = e."id"
      WHERE a."id" = ${key.appointmentId} FOR UPDATE OF e`
    await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${key.appointmentId} FOR UPDATE`
    const now = new Date()
    const [notice] = await dueNotices(tx, now, key)
    if (!notice) return null

    const owner = { id: notice.appointmentId, practiceId: notice.practiceId, practiceClientId: notice.practiceClientId }
    const path = notice.attendanceOnly
      ? bookingAttendanceHref({ ...owner, attendeeEmail: notice.recipient, attendeeRevision: notice.attendeeRevision }, notice.endsAt, getAuthSecret())
      : notice.userId ? accountClientBookingHref(owner.id) : guestClientBookingHref(owner, notice.endsAt, getAuthSecret(), notice.guestEmail)
    const where = {
      appointmentId: notice.appointmentId, kind: notice.kind, occurrenceAt: notice.occurrenceAt,
    }
    const access = path && await appointmentPilotBookingAccess(tx, notice.practiceId, notice.userId)
    const canDeliver = access && (notice.attendanceOnly ? access === "public" : access !== "denied")
      && (notice.channel !== "SMS" || acceptsWaitlistSmsNumber(notice.recipient))
    const smsContext = canDeliver && notice.channel === "SMS" && controlledAppointmentSmsReplySecret()
      ? await getClientBookingSmsContext(tx, notice.userId ? { userId: notice.userId, appointmentId: owner.id }
        : { token: createClientBookingToken(owner, notice.endsAt, getAuthSecret()) }, now)
      : null
    const scope = smsContext && appointmentSmsReplyScope(...smsContext)
    const replyScope = scope?.anchorId === owner.id && scope.phone === notice.recipient ? scope : null
    const replyCode = replyScope && randomBytes(12).toString("hex")
    const data = canDeliver ? {
      attemptedAt: now, nextAttemptAt: null,
      smsReplyDigest: replyCode ? appointmentSmsReplyDigest("code", replyCode) : null,
      smsReplyScope: replyScope?.digest ?? null,
      smsReplyExpiresAt: replyScope?.expiresAt ?? null,
    } : { nextAttemptAt: new Date(+now + retryMinutes * 60_000) }
    await tx.appointmentNoticeDelivery.upsert({
      where: { appointmentId_kind_occurrenceAt: where }, create: { ...where, ...data }, update: data,
    })
    return canDeliver && path ? { ...notice, where, url: new URL(path, getSiteUrl()).href, attemptedAt: now, replyCode } : null
  })
}

async function deliverAppointmentNotice(key: DueNotice) {
  const notice = await claimAppointmentNotice(key)
  if (!notice) return "deferred"

  const { recipient, url, kind, channel, practiceId, appointmentId, occurrenceAt, where, attemptedAt, replyCode, forDependent } = notice
  const sendEmail = async () => {
    const result = await sendAppointmentNoticeEmail(recipient, kind, url, practiceId, notice.attendanceOnly)
    return result.delivered ? "DELIVERED" : result.notAttempted ? "NOT_ATTEMPTED" : "AMBIGUOUS"
  }
  const result = channel === "SMS" ? await sendControlledBookingSms({
    key: `appointment-notice:${appointmentId}:${kind}:${+occurrenceAt}`,
    phone: recipient,
    message: `${PUBLIC_PRODUCT_IDENTITY.name}: ${appointmentNoticeText(kind, url)}`
      + (replyCode ? `\nReply CONFIRM ${replyCode} or use ${forDependent ? "CANCEL" : "CANCEL, RESCHEDULE, or ARRIVED"} with the same code.` : ""),
  }) : await sendEmail()
  if (result === "AMBIGUOUS") return "uncertain"
  // Once we cross the transport boundary, only proof of no attempt can reopen delivery.
  await prisma.appointmentNoticeDelivery.updateMany({
    where: { ...where, attemptedAt },
    data: result === "DELIVERED" ? { deliveredAt: new Date() }
      : {
        attemptedAt: null, nextAttemptAt: new Date(Date.now() + retryMinutes * 60_000),
        smsReplyDigest: null, smsReplyScope: null, smsReplyExpiresAt: null,
      },
  })
  return result === "DELIVERED" ? "delivered" : "deferred"
}

export async function sweepAppointmentNotices() {
  const work = await dueNotices(prisma, new Date())
  const result = { delivered: 0, deferred: 0, uncertain: 0, failed: 0 }
  for (let offset = 0; offset < work.length; offset += 8) {
    const outcomes = await Promise.allSettled(work.slice(offset, offset + 8).map(deliverAppointmentNotice))
    for (const outcome of outcomes) result[outcome.status === "fulfilled" ? outcome.value : "failed"] += 1
  }
  return result
}
