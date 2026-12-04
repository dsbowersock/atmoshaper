import { createHmac } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { isImportEmail } from "./practice-import-input.ts"

export const CALENDAR_APPOINTMENT_IMPORT_ACTION = "calendar.appointment.import"

type NoticeDb = Pick<Prisma.TransactionClient, "calendarImportNotice">
type SendNotice = (address: string, actorUserId: string) => Promise<boolean | "not-attempted">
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
  const claim = await db.calendarImportNotice.updateMany({
    where: {
      ...due, recipientDigest: notice.recipientDigest,
      event: {
        status: "CONFIRMED", blocksAvailability: true, startsAt: { gt: attemptTime },
        appointment: { status: "CONFIRMED", practiceClient: { email: rawEmail, userId: null } },
      },
    },
    data: { attemptedAt: attemptTime, nextAttemptAt: null },
  })
  if (claim.count !== 1) return "deferred"

  let delivered: Awaited<ReturnType<SendNotice>>
  try {
    delivered = await send(email, audit.actorUserId)
  } catch {
    // A transport error cannot establish that the provider did not receive the message.
    return "uncertain"
  }

  if (delivered === "not-attempted") {
    await db.calendarImportNotice.updateMany({
      where: { eventId, attemptedAt: attemptTime, deliveredAt: null },
      data: { attemptedAt: null, nextAttemptAt: new Date(Date.now() + retryDelayMs) },
    })
    return "deferred"
  }
  if (delivered) {
    await db.calendarImportNotice.updateMany({
      where: { eventId, attemptedAt: attemptTime, deliveredAt: null }, data: { deliveredAt: new Date() },
    })
  }
  return delivered ? "delivered" : "uncertain"
}
