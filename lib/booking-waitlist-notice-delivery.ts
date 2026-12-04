import "server-only"

import type { Prisma } from "@prisma/client"
import { getSiteUrl } from "@/lib/auth-env"
import { sendWaitlistOpeningEmail } from "@/lib/auth-mail"
import { waitlistMessageLeaveUrl } from "@/lib/booking-waitlist-message-leave"
import { readWaitlistOpening, resolveWaitlistOpening, waitlistOpeningPath } from "@/lib/booking-waitlist-openings"
import { acceptsWaitlistSmsNumber, hasWaitlistSmsDelivery, sendWaitlistOpeningSms } from "@/lib/booking-waitlist-sms"
import { prisma } from "@/lib/prisma"
import { activeWaitlistTimedOfferWhere, openWaitlistEntryWhere } from "@/lib/waitlist-timed-occupancy.js"

type OpeningNotice = NonNullable<Awaited<ReturnType<typeof readWaitlistOpening>>>

export function pendingWaitlistNoticeWhere(now: Date): Prisma.BookingWaitlistOpeningNoticeWhereInput {
  return {
    startsAt: { gt: now },
    claimedBookingGroupId: null,
    entry: openWaitlistEntryWhere(now),
    AND: [
      { OR: [{ timedOffer: null }, { timedOffer: activeWaitlistTimedOfferWhere(now) }] },
      { OR: [
        { emailSelected: true, deliveryAttemptedAt: null },
        ...(hasWaitlistSmsDelivery() ? [{
          recipientSmsPhone: { not: null }, smsDeliveryAttemptedAt: null,
          entry: { smsConsentedAt: { not: null }, smsWithdrawnAt: null },
        }] : []),
      ] },
    ],
  }
}

async function deliverWaitlistEmail(notice: OpeningNotice, url: string, leaveUrl?: string) {
  const { id, recipientEmail, entry, timedOffer } = notice
  const attempted = await prisma.bookingWaitlistOpeningNotice.updateMany({
    where: { id, emailSelected: true, deliveryAttemptedAt: null, ...pendingWaitlistNoticeWhere(new Date()) },
    data: { deliveryAttemptedAt: new Date() },
  })
  if (attempted.count !== 1) return
  const result = await sendWaitlistOpeningEmail(recipientEmail, url, entry.practiceId, timedOffer?.expiresAt, leaveUrl)
  if (result.notAttempted || result.delivered) {
    await prisma.bookingWaitlistOpeningNotice.update({
      where: { id },
      data: result.delivered ? { deliveredAt: new Date() } : { deliveryAttemptedAt: null },
    })
  }
}

/** Order the attempt fence and consent withdrawal on the entry row before entering the transport boundary. */
async function claimWaitlistSmsAttempt(notice: OpeningNotice, phone: string) {
  return prisma.$transaction(async (tx) => {
    const { id, entryId } = notice
    await tx.$queryRaw`SELECT id FROM "BookingWaitlistEntry" WHERE id = ${entryId} FOR UPDATE`
    const now = new Date()
    const claimed = await tx.bookingWaitlistOpeningNotice.updateMany({
      where: {
        ...pendingWaitlistNoticeWhere(now), id, recipientSmsPhone: phone, smsDeliveryAttemptedAt: null,
        entry: { ...openWaitlistEntryWhere(now), smsConsentPhone: phone, smsConsentedAt: { not: null }, smsWithdrawnAt: null },
      },
      data: { smsDeliveryAttemptedAt: now },
    })
    return claimed.count === 1
  })
}

async function deliverWaitlistSms(notice: OpeningNotice, openingUrl: string, leaveUrl?: string) {
  const { id, recipientSmsPhone: phone, timedOffer } = notice
  if (!phone || !leaveUrl || !acceptsWaitlistSmsNumber(phone) || !await claimWaitlistSmsAttempt(notice, phone)) return
  const result = await sendWaitlistOpeningSms({ noticeId: id, phone, openingUrl, leaveUrl, timed: Boolean(timedOffer) })
  if (result !== "AMBIGUOUS") {
    await prisma.bookingWaitlistOpeningNotice.update({
      where: { id },
      data: result === "DELIVERED" ? { smsDeliveredAt: new Date() } : { smsDeliveryAttemptedAt: null },
    })
  }
}

/** Resolve the same opening once and fence each selected channel independently. */
export async function deliverWaitlistOpeningNotices(eventIds: string[]) {
  const pending = await prisma.bookingWaitlistOpeningNotice.findMany({
    where: { releaseEventId: { in: eventIds }, ...pendingWaitlistNoticeWhere(new Date()) },
    select: { id: true, entry: { select: { practiceClient: { select: { userId: true } } } } },
  })
  for (let index = 0; index < pending.length; index += 8) {
    await Promise.allSettled(pending.slice(index, index + 8).map(async ({ id, entry }) => {
      const notice = await readWaitlistOpening(prisma, id, { userId: entry.practiceClient.userId })
      if (!notice || !await resolveWaitlistOpening(prisma, notice)) return
      const openingUrl = new URL(waitlistOpeningPath(id), getSiteUrl()).href
      const leaveUrl = waitlistMessageLeaveUrl(id)
      await Promise.allSettled([
        ...(notice.emailSelected && !notice.deliveryAttemptedAt ? [deliverWaitlistEmail(notice, openingUrl, leaveUrl)] : []),
        ...(notice.recipientSmsPhone && !notice.smsDeliveryAttemptedAt ? [deliverWaitlistSms(notice, openingUrl, leaveUrl)] : []),
      ])
    }))
  }
}
