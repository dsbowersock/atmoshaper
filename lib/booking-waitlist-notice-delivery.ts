import "server-only"

import type { Prisma } from "@prisma/client"
import { getSiteUrl } from "@/lib/auth-env"
import { sendWaitlistOpeningEmail } from "@/lib/auth-mail"
import { waitlistMessageLeaveUrl } from "@/lib/booking-waitlist-message-leave"
import { readCurrentWaitlistOpening, resolveWaitlistOpening, waitlistOpeningPath } from "@/lib/booking-waitlist-openings"
import {
  hasAutomaticWaitlistRelease, lockWaitlistReleaseMode, retireUnattemptedAutomaticWaitlistOffer, staffWaitlistReleasePrefix,
} from "@/lib/booking-waitlist-release-policy"
import { acceptsWaitlistSmsNumber, hasWaitlistSmsDelivery, sendWaitlistOpeningSms } from "@/lib/booking-waitlist-sms"
import { prisma } from "@/lib/prisma"
import { activeWaitlistTimedOfferWhere, openWaitlistEntryWhere } from "@/lib/waitlist-timed-occupancy.js"

type OpeningNotice = NonNullable<Awaited<ReturnType<typeof readCurrentWaitlistOpening>>>
const deliveryRetryDelayMs = 60_000

function pendingWaitlistNoticeWhere(now: Date): Prisma.BookingWaitlistOpeningNoticeWhereInput {
  return {
    startsAt: { gt: now },
    claimedBookingGroupId: null,
    withdrawnAt: null,
    entry: openWaitlistEntryWhere(now),
    AND: [
      { OR: [
        { releaseEventId: { startsWith: staffWaitlistReleasePrefix } },
        { entry: { practice: { OR: [{ bookingPolicy: null }, { bookingPolicy: { waitlistStaffOnly: false } }] } } },
      ] },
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

/** Recovery only selects eligible notices that have reached their next delivery attempt. */
export function dueWaitlistNoticeWhere(now: Date): Prisma.BookingWaitlistOpeningNoticeWhereInput {
  return {
    AND: [pendingWaitlistNoticeWhere(now), { OR: [{ deliveryRetryAt: null }, { deliveryRetryAt: { lte: now } }] }],
  }
}

/** Settle proof that transport never started under the same mode lock as the attempt. */
async function resetWaitlistDeliveryAttempt(notice: OpeningNotice, field: "deliveryAttemptedAt" | "smsDeliveryAttemptedAt") {
  await prisma.$transaction(async (tx) => {
    const { id, entry: { practiceId } } = notice
    const staffOnly = hasAutomaticWaitlistRelease(notice.releaseEventId)
      && await lockWaitlistReleaseMode(tx, practiceId) === "STAFF_ONLY"
    await tx.bookingWaitlistOpeningNotice.updateMany({ where: { id }, data: { [field]: null } })
    if (staffOnly && notice.timedOffer) await retireUnattemptedAutomaticWaitlistOffer(tx, practiceId, id)
  })
}

async function deliverWaitlistEmail(notice: OpeningNotice, url: string, leaveUrl?: string) {
  const { id, recipientEmail, entry, timedOffer } = notice
  const attempted = await prisma.$transaction(async (tx) => {
    if (hasAutomaticWaitlistRelease(notice.releaseEventId) && await lockWaitlistReleaseMode(tx, entry.practiceId) === "STAFF_ONLY") return false
    const now = new Date()
    const result = await tx.bookingWaitlistOpeningNotice.updateMany({
      where: { id, emailSelected: true, deliveryAttemptedAt: null, ...pendingWaitlistNoticeWhere(now) },
      data: { deliveryAttemptedAt: now },
    })
    return result.count === 1
  })
  if (!attempted) return
  const result = await sendWaitlistOpeningEmail(recipientEmail, url, entry.practiceId, timedOffer?.expiresAt, !entry.practiceClient.userId, leaveUrl)
  if (result.delivered) {
    await prisma.bookingWaitlistOpeningNotice.update({ where: { id }, data: { deliveredAt: new Date() } })
  } else if (result.notAttempted) {
    await resetWaitlistDeliveryAttempt(notice, "deliveryAttemptedAt")
  }
}

/** Order the attempt fence and consent withdrawal on the entry row before entering the transport boundary. */
async function claimWaitlistSmsAttempt(notice: OpeningNotice, phone: string) {
  return prisma.$transaction(async (tx) => {
    const { id, entryId } = notice
    if (hasAutomaticWaitlistRelease(notice.releaseEventId)
      && await lockWaitlistReleaseMode(tx, notice.entry.practiceId) === "STAFF_ONLY") return false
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
  if (result === "DELIVERED") {
    await prisma.bookingWaitlistOpeningNotice.update({ where: { id }, data: { smsDeliveredAt: new Date() } })
  } else if (result === "NOT_ATTEMPTED") {
    await resetWaitlistDeliveryAttempt(notice, "smsDeliveryAttemptedAt")
  }
}

/** Resolve the same opening once and fence each selected channel independently. */
export async function deliverWaitlistOpeningNotices(eventIds: string[]) {
  const pending = await prisma.bookingWaitlistOpeningNotice.findMany({
    where: { releaseEventId: { in: eventIds }, ...dueWaitlistNoticeWhere(new Date()) },
    select: { id: true },
  })
  for (let index = 0; index < pending.length; index += 8) {
    await Promise.allSettled(pending.slice(index, index + 8).map(async ({ id }) => {
      try {
        const notice = await readCurrentWaitlistOpening(prisma, id)
        if (!notice || !await resolveWaitlistOpening(prisma, notice)) return
        const openingUrl = new URL(waitlistOpeningPath(id), getSiteUrl()).href
        const leaveUrl = waitlistMessageLeaveUrl(id)
        await Promise.allSettled([
          ...(notice.emailSelected && !notice.deliveryAttemptedAt ? [deliverWaitlistEmail(notice, openingUrl, leaveUrl)] : []),
          ...(notice.recipientSmsPhone && !notice.smsDeliveryAttemptedAt ? [deliverWaitlistSms(notice, openingUrl, leaveUrl)] : []),
        ])
      } finally {
        // Leave temporarily unavailable openings and channels that never reached transport eligible for a future sweep.
        // Only still-pending channels justify a retry, and overlapping sweeps cannot extend a new deferral.
        const now = new Date()
        await prisma.bookingWaitlistOpeningNotice.updateMany({
          where: { id, ...dueWaitlistNoticeWhere(now) },
          data: { deliveryRetryAt: new Date(+now + deliveryRetryDelayMs) },
        })
      }
    }))
  }
}
