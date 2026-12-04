import "server-only"

import type { Prisma } from "@prisma/client"
import { waitlistReleaseMode } from "@/lib/booking-policy"

export const staffWaitlistReleasePrefix = "staff-waitlist:"

export function hasAutomaticWaitlistRelease(releaseEventId: string) {
  return !releaseEventId.startsWith(staffWaitlistReleasePrefix)
}

/** Order automatic notice creation and transport attempts with the owner's mode change. */
export async function lockWaitlistReleaseMode(tx: Prisma.TransactionClient, practiceId: string) {
  await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR NO KEY UPDATE`
  return waitlistReleaseMode(await tx.bookingPolicy.findUnique({
    where: { practiceId }, select: { waitlistStaffOnly: true, waitlistTimedOffers: true },
  }))
}

function unattemptedAutomaticNoticeWhere(practiceId: string): Prisma.BookingWaitlistOpeningNoticeWhereInput {
  return {
    entry: { practiceId }, NOT: { releaseEventId: { startsWith: staffWaitlistReleasePrefix } },
    deliveryAttemptedAt: null, deliveredAt: null, smsDeliveryAttemptedAt: null, smsDeliveredAt: null,
    claimedBookingGroupId: null, withdrawnAt: null,
  }
}

/** Remove a timed hold whose final channel proved it never entered transport during a mode change. */
export async function retireUnattemptedAutomaticWaitlistOffer(tx: Prisma.TransactionClient, practiceId: string, noticeId: string) {
  await tx.bookingWaitlistOpeningNotice.deleteMany({
    where: { ...unattemptedAutomaticNoticeWhere(practiceId), id: noticeId, timedOffer: { claimedAt: null } },
  })
}

/** Retire queued automation while keeping issued offers, claims, and staff work intact. */
export async function retireAutomaticWaitlistReleases(tx: Prisma.TransactionClient, practiceId: string, now = new Date()) {
  await tx.bookingWaitlistCancellationRelease.updateMany({
    where: { practiceId, OR: [{ processedAt: null }, { nextAttemptAt: { not: null } }] },
    data: { processedAt: now, currentOfferNoticeId: null, nextAttemptAt: null },
  })
  // An attempt may already be at the transport even without a delivery receipt.
  await tx.bookingWaitlistOpeningNotice.deleteMany({
    where: {
      ...unattemptedAutomaticNoticeWhere(practiceId),
      OR: [{ timedOffer: null }, { timedOffer: { claimedAt: null } }],
    },
  })
}
