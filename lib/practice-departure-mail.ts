import "server-only"

import { getAuthSecret, getSiteUrl } from "@/lib/auth-env"
import { isPracticeInvitationMailConfigured, sendAppointmentHandoffEmail } from "@/lib/auth-mail"
import { departureAccessToken, departureNoticeUnexpired } from "@/lib/practice-departure-capability"
import { prisma } from "@/lib/prisma"

export type DepartureMailDelivery = (email: string, url: string) => Promise<boolean | "not-attempted">

/** Claims a committed notice once before contacting SMTP. An ambiguous attempt cannot be replayed. */
export async function deliverPracticeDepartureNotice(
  db: Pick<typeof prisma, "practiceAppointmentDepartureNotice">,
  id: string,
  { origin, secret, send }: { origin: URL; secret: string; send: DepartureMailDelivery },
) {
  const notice = await db.practiceAppointmentDepartureNotice.findUnique({
    where: { id },
    select: {
      id: true, revision: true, createdAt: true, emailAttemptedAt: true,
      departure: { select: { revision: true, clientUserId: true, clientEmail: true } },
    },
  })
  const attemptedAt = new Date()
  if (!notice?.departure.clientEmail || notice.emailAttemptedAt || notice.revision !== notice.departure.revision
    || !departureNoticeUnexpired(notice.createdAt, attemptedAt)) return false
  const url = new URL(notice.departure.clientUserId ? "/calendar/handoffs" : "/calendar/handoffs/guest", origin)
  if (!notice.departure.clientUserId) {
    const token = departureAccessToken(id, notice.revision, notice.createdAt, secret)
    if (!token) return false
    url.searchParams.set("notice", token)
  }
  const claim = await db.practiceAppointmentDepartureNotice.updateMany({
    where: { id, emailAttemptedAt: null, emailDeliveredAt: null, departure: { revision: notice.revision } },
    data: { emailAttemptedAt: attemptedAt },
  })
  if (claim.count !== 1) return false
  let delivered: Awaited<ReturnType<DepartureMailDelivery>>
  try {
    delivered = await send(notice.departure.clientEmail, url.href)
  } catch {
    // Provider errors may contain contact details and have an uncertain outcome.
    return false
  }
  if (delivered === "not-attempted") {
    await db.practiceAppointmentDepartureNotice.updateMany({
      where: { id, emailAttemptedAt: attemptedAt, emailDeliveredAt: null },
      data: { emailAttemptedAt: null },
    })
    return false
  }
  if (delivered) {
    await db.practiceAppointmentDepartureNotice.update({ where: { id }, data: { emailDeliveredAt: new Date() } })
  }
  return delivered
}

/** Live mail stays disabled until explicitly enabled on the trusted HTTPS app origin. */
export async function notifyPracticeDepartureClients(noticeIds: string[], actorId: string) {
  if (process.env.PRACTICE_HANDOFF_EMAIL_ENABLED !== "1" || !isPracticeInvitationMailConfigured()) return
  const secret = getAuthSecret()
  let origin: URL
  try {
    origin = new URL(getSiteUrl())
  } catch {
    return
  }
  if (!secret || origin.protocol !== "https:" || origin.username || origin.password) return
  const send: DepartureMailDelivery = async (email, url) => {
    const result = await sendAppointmentHandoffEmail(email, url, actorId)
    return result.notAttempted ? "not-attempted" : result.delivered
  }
  let delivered = false
  for (const id of noticeIds) {
    if (await deliverPracticeDepartureNotice(prisma, id, { origin, secret, send }).catch(() => false)) delivered = true
  }
  return delivered
}
