import { createHmac } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { isImportEmail } from "./practice-import-input.ts"

export const CALENDAR_APPOINTMENT_IMPORT_ACTION = "calendar.appointment.import"

type NoticeDb = Pick<Prisma.TransactionClient, "calendarImportNotice">
type SendNotice = (address: string, actorUserId: string) => Promise<boolean | "not-attempted">

/** Keep the reviewed recipient stable without storing a second copy of their email address. */
export function importNoticeRecipient(secret: string, eventId: string, email: string) {
  return createHmac("sha256", secret).update(JSON.stringify(["calendar-import-notice-v1", eventId, email])).digest("base64url")
}

/** Only a committed, upcoming import can claim delivery. An ambiguous SMTP attempt stays claimed. */
export async function deliverCalendarImportNotice(
  db: NoticeDb, eventId: string, { secret, send }: { secret: string; send: SendNotice },
) {
  const notice = await db.calendarImportNotice.findUnique({
    where: { eventId },
    select: {
      attemptedAt: true, recipientDigest: true,
      importAudit: { select: { actorUserId: true, practiceId: true, action: true } },
      event: { select: {
        practiceId: true, status: true, blocksAvailability: true, startsAt: true,
        appointment: { select: {
          status: true, practiceId: true, practiceClient: { select: { email: true, userId: true, practiceId: true } },
        } },
      } },
    },
  })
  const attemptTime = new Date()
  const appointment = notice?.event.appointment
  const client = appointment?.practiceClient
  const rawEmail = client?.email
  const email = rawEmail?.trim().toLowerCase() ?? ""
  const audit = notice?.importAudit
  if (!secret || !notice || notice.attemptedAt || !audit?.actorUserId || audit.action !== "PRACTICE_RECORDS_IMPORTED"
    || notice.event.practiceId !== audit.practiceId || appointment?.practiceId !== audit.practiceId || client?.practiceId !== audit.practiceId
    || notice.event.startsAt <= attemptTime || notice.event.status !== "CONFIRMED" || !notice.event.blocksAvailability
    || appointment?.status !== "CONFIRMED" || client?.userId || !isImportEmail(email)
    || importNoticeRecipient(secret, eventId, email) !== notice.recipientDigest) return false
  const claim = await db.calendarImportNotice.updateMany({
    where: {
      eventId, attemptedAt: null, deliveredAt: null, recipientDigest: notice.recipientDigest,
      event: {
        status: "CONFIRMED", blocksAvailability: true, startsAt: { gt: attemptTime },
        appointment: { status: "CONFIRMED", practiceClient: { email: rawEmail, userId: null } },
      },
    },
    data: { attemptedAt: attemptTime },
  })
  if (claim.count !== 1) return false

  let delivered: Awaited<ReturnType<SendNotice>>
  try {
    delivered = await send(email, audit.actorUserId)
  } catch {
    // A transport error cannot establish that the provider did not receive the message.
    return false
  }

  if (delivered === "not-attempted") {
    await db.calendarImportNotice.updateMany({
      where: { eventId, attemptedAt: attemptTime, deliveredAt: null }, data: { attemptedAt: null },
    })
    return false
  }
  if (delivered) {
    await db.calendarImportNotice.updateMany({
      where: { eventId, attemptedAt: attemptTime, deliveredAt: null }, data: { deliveredAt: new Date() },
    })
  }
  return delivered
}
