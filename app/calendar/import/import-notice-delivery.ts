import "server-only"

import { getAuthSecret } from "@/lib/auth-env"
import { isPracticeInvitationMailConfigured, sendCalendarImportEmail } from "@/lib/auth-mail"
import { deliverCalendarImportNotice } from "@/lib/calendar-import-notices"
import { prisma } from "@/lib/prisma"

/** Email needs its own deployment admission beyond the per-import checkbox. */
export function canDeliverImportEmail() {
  return process.env.PRACTICE_IMPORT_EMAIL_ENABLED === "1" && isPracticeInvitationMailConfigured()
}

/** Process committed notices in a bounded batch, preserving unattempted notices for a retry. */
export async function deliverImportEmails(importAuditId: string) {
  const secret = getAuthSecret()
  if (!secret || !canDeliverImportEmail()) return
  const notices = await prisma.calendarImportNotice.findMany({
    where: { importAuditId, attemptedAt: null },
    select: { eventId: true },
    orderBy: { eventId: "asc" },
    take: 100,
  })
  const deadline = Date.now() + 12_000
  for (let offset = 0; offset < notices.length && Date.now() < deadline; offset += 5) {
    await Promise.allSettled(notices.slice(offset, offset + 5).map(({ eventId }) => deliverCalendarImportNotice(prisma, eventId, {
      secret,
      async send(email, actorUserId) {
        const result = await sendCalendarImportEmail(email, actorUserId)
        return result.notAttempted ? "not-attempted" : result.delivered
      },
    })))
  }
}
