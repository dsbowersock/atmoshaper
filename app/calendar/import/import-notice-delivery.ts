import "server-only"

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
  const notices = await prisma.calendarImportNotice.findMany({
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
    take: 100,
  })
  const deadline = Date.now() + 12_000
  for (let offset = 0; offset < notices.length && Date.now() < deadline; offset += 5) {
    const outcomes = await Promise.allSettled(notices.slice(offset, offset + 5).map(({ eventId }) => deliverCalendarImportNotice(prisma, eventId, {
      secret,
      async send(email, actorUserId) {
        const result = await sendCalendarImportEmail(email, actorUserId)
        return result.notAttempted ? "not-attempted" : result.delivered
      },
    })))
    for (const outcome of outcomes) counts[outcome.status === "fulfilled" ? outcome.value : "failed"]++
  }
  return counts
}
