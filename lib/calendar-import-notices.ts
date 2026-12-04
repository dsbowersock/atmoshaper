import { createHmac } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { isImportEmail } from "./practice-import-input.ts"

export const CALENDAR_APPOINTMENT_IMPORT_ACTION = "calendar.appointment.import"

type NoticeDb = Pick<Prisma.TransactionClient, "calendarImportNotice" | "$executeRaw">
type SendNotice = (
  address: string, actorUserId: string, beforeDispatch: () => Promise<boolean>,
) => Promise<boolean | "not-attempted">
const retryDelayMs = 15 * 60_000

/** Both the import response and scheduler must respect the same durable attempt fence. */
export function dueCalendarImportNoticeWhere(now: Date) {
  return { attemptedAt: null, deliveredAt: null, OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] } satisfies Prisma.CalendarImportNoticeWhereInput
}

/** Keep the reviewed recipient stable without storing a second copy of their email address. */
export function importNoticeRecipient(secret: string, eventId: string, email: string) {
  return createHmac("sha256", secret).update(JSON.stringify(["calendar-import-notice-v1", eventId, email])).digest("base64url")
}

/** Only a committed, upcoming import can claim delivery. An ambiguous SMTP attempt stays claimed. */
export async function deliverCalendarImportNotice(
  db: NoticeDb, eventId: string, { secret, send }: { secret: string; send: SendNotice },
) {
  if (!secret) return "deferred"
  const notice = await db.calendarImportNotice.findUnique({
    where: { eventId, ...dueCalendarImportNoticeWhere(new Date()) },
    select: {
      recipientDigest: true,
      importAudit: { select: { actorUserId: true, practiceId: true, action: true } },
      event: { select: {
        practiceId: true, status: true, blocksAvailability: true, startsAt: true,
        appointment: { select: {
          status: true, practiceId: true, practiceClient: { select: { email: true, userId: true, practiceId: true } },
        } },
      } },
    },
  })
  if (!notice) return "deferred"
  const attemptTime = new Date()
  const due = { eventId, ...dueCalendarImportNoticeWhere(attemptTime) }
  const appointment = notice.event.appointment
  const client = appointment?.practiceClient
  const rawEmail = client?.email
  const email = rawEmail?.trim().toLowerCase() ?? ""
  const audit = notice.importAudit
  if (!audit.actorUserId || audit.action !== "PRACTICE_RECORDS_IMPORTED"
    || notice.event.practiceId !== audit.practiceId || appointment?.practiceId !== audit.practiceId || client?.practiceId !== audit.practiceId
    || notice.event.startsAt <= attemptTime || notice.event.status !== "CONFIRMED" || !notice.event.blocksAvailability
    || appointment?.status !== "CONFIRMED" || client?.userId || !isImportEmail(email)
    || importNoticeRecipient(secret, eventId, email) !== notice.recipientDigest) {
    // An unusable contact yields to later work without marking it as attempted.
    await db.calendarImportNotice.updateMany({ where: due, data: { nextAttemptAt: new Date(+attemptTime + retryDelayMs) } })
    return "deferred"
  }
  let claimed = false
  let delivered: Awaited<ReturnType<SendNotice>>
  try {
    delivered = await send(email, audit.actorUserId, async () => {
      // Materialize the locked rows before evaluating the wall clock. SMTP can
      // begin only after this statement commits the durable attempt marker.
      claimed = (await db.$executeRaw`
        WITH eligible AS MATERIALIZED (
          SELECT n."eventId", e."startsAt", n."nextAttemptAt"
          FROM "CalendarEvent" e
          JOIN "Appointment" a ON a."eventId" = e.id
          JOIN "PracticeClient" c ON c.id = a."practiceClientId"
          JOIN "CalendarImportNotice" n ON n."eventId" = e.id
          JOIN "CalendarAuditLog" audit ON audit.id = n."importAuditId"
          WHERE n."eventId" = ${eventId} AND n."recipientDigest" = ${notice.recipientDigest}
            AND n."attemptedAt" IS NULL AND n."deliveredAt" IS NULL
            AND audit."actorUserId" = ${audit.actorUserId} AND audit.action = 'PRACTICE_RECORDS_IMPORTED'
            AND e."practiceId" = audit."practiceId" AND a."practiceId" = audit."practiceId" AND c."practiceId" = audit."practiceId"
            AND e.status = 'CONFIRMED' AND e."blocksAvailability" AND a.status = 'CONFIRMED'
            AND c.email = ${rawEmail} AND c."userId" IS NULL
          FOR UPDATE OF e, a, c, n
        )
        UPDATE "CalendarImportNotice" n SET "attemptedAt" = ${attemptTime}, "nextAttemptAt" = NULL
        FROM eligible
        WHERE n."eventId" = eligible."eventId" AND eligible."startsAt" > (clock_timestamp() AT TIME ZONE 'UTC')
          AND (eligible."nextAttemptAt" IS NULL OR eligible."nextAttemptAt" <= (clock_timestamp() AT TIME ZONE 'UTC'))
      `) === 1
      return claimed
    })
  } catch {
    // A failure after the dispatch fence cannot establish what SMTP received.
    if (claimed) return "uncertain"
    delivered = "not-attempted"
  }

  if (!claimed) {
    // Denied readiness or a changed recipient never sets the attempt marker.
    await db.calendarImportNotice.updateMany({
      where: due, data: { nextAttemptAt: new Date(Date.now() + retryDelayMs) },
    })
    return "deferred"
  }
  if (delivered === true) {
    await db.calendarImportNotice.updateMany({
      where: { eventId, attemptedAt: attemptTime, deliveredAt: null }, data: { deliveredAt: new Date() },
    })
  }
  return delivered === true ? "delivered" : "uncertain"
}
