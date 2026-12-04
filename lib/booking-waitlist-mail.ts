import "server-only"

import { matchWaitlistCancellationRelease } from "@/lib/booking-waitlist-openings"
import { reserveCancellationTimedOffer, waitlistReleaseAttemptWhere } from "@/lib/booking-waitlist-timed-offers"
import { prisma } from "@/lib/prisma"
import { deliverWaitlistOpeningNotices, pendingWaitlistNoticeWhere } from "@/lib/booking-waitlist-notice-delivery"

/** Only unprocessed releases or retired offers can run through the matcher. */
function dueWaitlistReleaseWhere(now: Date) {
  return { expiresAt: { gt: now }, OR: [{ processedAt: null }, { nextAttemptAt: { lte: now } }] }
}

/** Dispatch only committed intents. Keep an SMTP attempt fenced if delivery is ambiguous. */
export async function dispatchWaitlistCancellationReleases(eventIds: string[]) {
  if (!eventIds.length) return
  const releases = await prisma.bookingWaitlistCancellationRelease.findMany({
    where: { id: { in: eventIds }, ...dueWaitlistReleaseWhere(new Date()) },
  })
  for (const release of releases) {
    const { notices, timedCandidates } = await matchWaitlistCancellationRelease(prisma, release)
    // Each attempt either commits an offer with the release or clears its
    // scheduling locks before another candidate is considered.
    let reserved = false
    for (const candidate of timedCandidates) {
      reserved = await reserveCancellationTimedOffer(release, candidate)
      if (reserved) break
    }
    if (reserved) continue
    await prisma.$transaction(async (tx) => {
      const completed = await tx.bookingWaitlistCancellationRelease.updateMany({
        where: waitlistReleaseAttemptWhere(release, new Date()),
        data: { processedAt: new Date(), currentOfferNoticeId: null, nextAttemptAt: null },
      })
      if (completed.count === 1 && notices.length) {
        await tx.bookingWaitlistOpeningNotice.createMany({ data: notices, skipDuplicates: true })
      }
    })
  }
  await deliverWaitlistOpeningNotices(eventIds)
}

/**
 * Bound scheduler work and isolate failed releases. Include unsent intents so a
 * worker interrupted after committing an opening can resume each channel.
 */
export async function sweepDueWaitlistOffers() {
  const now = new Date()
  const [due, pending] = await Promise.all([
    prisma.bookingWaitlistCancellationRelease.findMany({
      where: dueWaitlistReleaseWhere(now),
      select: { id: true }, orderBy: [{ expiresAt: "asc" }, { id: "asc" }], take: 8,
    }),
    prisma.bookingWaitlistOpeningNotice.findMany({
      where: pendingWaitlistNoticeWhere(now),
      select: { releaseEventId: true }, orderBy: [{ startsAt: "asc" }, { id: "asc" }], take: 8,
    }),
  ])
  const ids = [...new Set([...due.map(({ id }) => id), ...pending.map(({ releaseEventId }) => releaseEventId)])]
  const results = await Promise.allSettled(ids.map((id) => dispatchWaitlistCancellationReleases([id])))
  return { attempted: results.length, failed: results.filter(({ status }) => status === "rejected").length }
}
