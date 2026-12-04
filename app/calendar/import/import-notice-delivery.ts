import "server-only"

import type { Prisma } from "@prisma/client"
import { getAuthSecret } from "@/lib/auth-env"
import { isPracticeInvitationMailConfigured, sendCalendarImportEmail } from "@/lib/auth-mail"
import { deliverCalendarImportNotice, dueCalendarImportNoticeWhere } from "@/lib/calendar-import-notices"
import { prisma } from "@/lib/prisma"

/** Email needs its own deployment admission beyond the per-import checkbox. */
export function canDeliverImportEmail() {
  return process.env.PRACTICE_IMPORT_EMAIL_ENABLED === "1" && isPracticeInvitationMailConfigured()
}

/** Process committed notices after import or recover all due imports from the appointment-notice scheduler. */
export async function deliverImportEmails(importAuditId?: string) {
  const counts = { delivered: 0, deferred: 0, uncertain: 0, failed: 0 }
  const secret = getAuthSecret()
  if (!secret || !canDeliverImportEmail()) return counts
  const now = new Date()
  const query = {
    where: {
      ...dueCalendarImportNoticeWhere(now),
      ...(importAuditId ? { importAuditId } : {}),
      event: {
        startsAt: { gt: now }, status: "CONFIRMED", blocksAvailability: true,
        appointment: { status: "CONFIRMED", practiceClient: { email: { not: null }, userId: null } },
      },
    },
    select: { eventId: true },
    orderBy: [{ event: { startsAt: "asc" } }, { eventId: "asc" }],
  } satisfies Prisma.CalendarImportNoticeFindManyArgs
  const notices = importAuditId
    ? await prisma.calendarImportNotice.findMany({ ...query, take: 100 })
    : await readImportNoticeRecoveryBatch(query, now)
  const deadline = Date.now() + 12_000
  for (let offset = 0; offset < notices.length && Date.now() < deadline; offset += 5) {
    const outcomes = await Promise.allSettled(notices.slice(offset, offset + 5).map(({ eventId }) => deliverCalendarImportNotice(prisma, eventId, {
      secret,
      async send(email, actorUserId, beforeDispatch) {
        const result = await sendCalendarImportEmail(email, actorUserId, beforeDispatch)
        return result.notAttempted ? "not-attempted" : result.delivered
      },
    })))
    for (const outcome of outcomes) counts[outcome.status === "fulfilled" ? outcome.value : "failed"]++
  }
  return counts
}

/** Interleave fresh and retry work so both get a turn even if delivery uses the entire deadline. */
async function readImportNoticeRecoveryBatch(query: Prisma.CalendarImportNoticeFindManyArgs, now: Date) {
  const [fresh, retries] = await Promise.all([
    prisma.calendarImportNotice.findMany({ ...query, where: { ...query.where, nextAttemptAt: null }, take: 50 }),
    prisma.calendarImportNotice.findMany({
      ...query, where: { ...query.where, nextAttemptAt: { lte: now } },
      orderBy: [{ nextAttemptAt: "asc" }, { event: { startsAt: "asc" } }, { eventId: "asc" }],
      take: 50,
    }),
  ])
  return Array.from({ length: Math.max(fresh.length, retries.length) }, (_, index) => [fresh[index], retries[index]])
    .flat().filter((notice) => notice !== undefined)
}
