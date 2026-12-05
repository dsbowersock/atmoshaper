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
    // Keep the retry deadline and removal of the transport fence atomic.
    await tx.bookingWaitlistOpeningNotice.updateMany({
      where: { id }, data: { [field]: null, deliveryRetryAt: new Date(Date.now() + deliveryRetryDelayMs) },
    })
    if (staffOnly && notice.timedOffer) await retireUnattemptedAutomaticWaitlistOffer(tx, practiceId, id)
  })
}

async function claimWaitlistEmailAttempt(notice: OpeningNotice) {
  const { id, entry } = notice
  return prisma.$transaction(async (tx) => {
    if (hasAutomaticWaitlistRelease(notice.releaseEventId) && await lockWaitlistReleaseMode(tx, entry.practiceId) === "STAFF_ONLY") return false
    const now = new Date()
    const result = await tx.bookingWaitlistOpeningNotice.updateMany({
      where: { id, emailSelected: true, deliveryAttemptedAt: null, ...dueWaitlistNoticeWhere(now) },
      data: { deliveryAttemptedAt: now },
    })
    return result.count === 1
  })
}

async function deliverWaitlistEmail(notice: OpeningNotice, url: string, leaveUrl?: string) {
  const { id, recipientEmail, entry, timedOffer } = notice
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
        ...dueWaitlistNoticeWhere(now), id, recipientSmsPhone: phone, smsDeliveryAttemptedAt: null,
        entry: { ...openWaitlistEntryWhere(now), smsConsentPhone: phone, smsConsentedAt: { not: null }, smsWithdrawnAt: null },
      },
      data: { smsDeliveryAttemptedAt: now },
    })
    return claimed.count === 1
  })
}

async function deliverWaitlistSms(notice: OpeningNotice, phone: string, openingUrl: string, leaveUrl: string) {
  const { id, timedOffer } = notice
  const result = await sendWaitlistOpeningSms({ noticeId: id, phone, openingUrl, leaveUrl, timed: Boolean(timedOffer) })
  if (result === "DELIVERED") {
    await prisma.bookingWaitlistOpeningNotice.update({ where: { id }, data: { smsDeliveredAt: new Date() } })
  } else if (result === "NOT_ATTEMPTED") {
    await resetWaitlistDeliveryAttempt(notice, "smsDeliveryAttemptedAt")
  }
}

async function deliverWaitlistNoticeChannels(id: string) {
  const notice = await readCurrentWaitlistOpening(prisma, id)
  if (!notice || !await resolveWaitlistOpening(prisma, notice)) return []
  const openingUrl = new URL(waitlistOpeningPath(id), getSiteUrl()).href
  const leaveUrl = waitlistMessageLeaveUrl(id)
  const phone = notice.recipientSmsPhone
  const sms = phone && leaveUrl && !notice.smsDeliveryAttemptedAt && acceptsWaitlistSmsNumber(phone)
    ? { phone, leaveUrl } : null
  // Claim both channels before transport so a fast no-attempt on either channel
  // cannot push back the other channel's initial delivery.
  const [emailClaim, smsClaim] = await Promise.allSettled([
    notice.emailSelected && !notice.deliveryAttemptedAt && claimWaitlistEmailAttempt(notice),
    sms && claimWaitlistSmsAttempt(notice, sms.phone),
  ])
  const deliveries = await Promise.allSettled([
    ...(emailClaim.status === "fulfilled" && emailClaim.value ? [deliverWaitlistEmail(notice, openingUrl, leaveUrl)] : []),
    ...(smsClaim.status === "fulfilled" && smsClaim.value && sms ? [deliverWaitlistSms(notice, sms.phone, openingUrl, sms.leaveUrl)] : []),
  ])
  return [...deliveries, ...[emailClaim, smsClaim].filter((claim) => claim.status === "rejected")]
}

/** Resolve one committed opening and finish both channel attempts and retry bookkeeping before reporting failures. */
export async function deliverWaitlistOpeningNotice(id: string) {
  const failures: unknown[] = []
  try {
    const attempts = await deliverWaitlistNoticeChannels(id)
    for (const attempt of attempts) if (attempt.status === "rejected") failures.push(attempt.reason)
  } catch (error) {
    failures.push(error)
  }
  try {
    // Only still-pending channels justify a retry. Overlapping sweeps cannot extend a new deferral.
    const now = new Date()
    await prisma.bookingWaitlistOpeningNotice.updateMany({
      where: { id, ...dueWaitlistNoticeWhere(now) },
      data: { deliveryRetryAt: new Date(+now + deliveryRetryDelayMs) },
    })
  } catch (error) {
    failures.push(error)
  }
  if (failures.length) throw new AggregateError(failures, "Waitlist opening notice delivery failed.")
}

/** Dispatch due notices for a committed event, with independent batches of transport attempts. */
export async function deliverWaitlistOpeningNotices(eventIds: string[]) {
  const pending = await prisma.bookingWaitlistOpeningNotice.findMany({
    where: { releaseEventId: { in: eventIds }, ...dueWaitlistNoticeWhere(new Date()) },
    select: { id: true },
  })
  const failures: unknown[] = []
  for (let index = 0; index < pending.length; index += 8) {
    const attempts = await Promise.allSettled(pending.slice(index, index + 8).map(({ id }) => deliverWaitlistOpeningNotice(id)))
    for (const attempt of attempts) if (attempt.status === "rejected") failures.push(attempt.reason)
  }
  if (failures.length) throw new AggregateError(failures, "Waitlist opening delivery batch failed.")
}
