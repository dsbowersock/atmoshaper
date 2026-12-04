import "server-only"

import { sendWaitlistOpeningEmail } from "@/lib/auth-mail"
import { getSiteUrl } from "@/lib/auth-env"
import { matchWaitlistCancellationRelease, readWaitlistOpening, resolveWaitlistOpening, waitlistOpeningPath } from "@/lib/booking-waitlist-openings"
import { reserveCancellationTimedOffer } from "@/lib/booking-waitlist-timed-offers"
import { prisma } from "@/lib/prisma"

/** Dispatch only committed intents. Keep an SMTP attempt fenced if delivery is ambiguous. */
export async function dispatchWaitlistCancellationReleases(eventIds: string[]) {
  if (!eventIds.length) return
  const releases = await prisma.bookingWaitlistCancellationRelease.findMany({
    where: { id: { in: eventIds }, processedAt: null, expiresAt: { gt: new Date() } },
  })
  for (const release of releases) {
    const { notices, timedCandidates } = await matchWaitlistCancellationRelease(prisma, release)
    // Each attempt either commits an offer with the release or clears its
    // scheduling locks before another candidate is considered.
    let reserved = false
    for (const candidate of timedCandidates) {
      reserved = await reserveCancellationTimedOffer(release.practiceId, candidate)
      if (reserved) break
    }
    if (reserved) continue
    await prisma.$transaction(async (tx) => {
      const completed = await tx.bookingWaitlistCancellationRelease.updateMany({
        where: { id: release.id, processedAt: null }, data: { processedAt: new Date() },
      })
      if (completed.count === 1 && notices.length) {
        await tx.bookingWaitlistOpeningNotice.createMany({ data: notices, skipDuplicates: true })
      }
    })
  }
  const pending = await prisma.bookingWaitlistOpeningNotice.findMany({
    where: { releaseEventId: { in: eventIds }, startsAt: { gt: new Date() }, deliveryAttemptedAt: null },
    select: { id: true, entry: { select: { practiceClient: { select: { userId: true } } } } },
  })
  for (let index = 0; index < pending.length; index += 8) {
    await Promise.allSettled(pending.slice(index, index + 8).map(async ({ id, entry }) => {
      const notice = await readWaitlistOpening(prisma, id, { userId: entry.practiceClient.userId })
      if (!notice || !await resolveWaitlistOpening(prisma, notice)) return
      const url = new URL(waitlistOpeningPath(id), getSiteUrl()).href
      const claimed = await prisma.bookingWaitlistOpeningNotice.updateMany({
        where: { id, deliveryAttemptedAt: null },
        data: { deliveryAttemptedAt: new Date() },
      })
      if (claimed.count !== 1) return
      const result = await sendWaitlistOpeningEmail(notice.recipientEmail, url, notice.entry.practiceId, notice.timedOffer?.expiresAt)
      if (result.notAttempted || result.delivered) {
        await prisma.bookingWaitlistOpeningNotice.update({
          where: { id },
          data: result.delivered ? { deliveredAt: new Date() } : { deliveryAttemptedAt: null },
        })
      }
    }))
  }
}
