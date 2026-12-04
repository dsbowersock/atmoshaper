import "server-only"

import type { BookingWaitlistCancellationRelease } from "@prisma/client"
import { lockWaitlistReleaseMode } from "@/lib/booking-waitlist-release-policy"
import { matchWaitlistCancellationRelease } from "@/lib/booking-waitlist-openings"
import { reserveCancellationTimedOffer, waitlistReleaseAttemptWhere } from "@/lib/booking-waitlist-timed-offers"
import { prisma } from "@/lib/prisma"
import { deliverWaitlistOpeningNotice, deliverWaitlistOpeningNotices, dueWaitlistNoticeWhere } from "@/lib/booking-waitlist-notice-delivery"
import { deliverWaitlistWithdrawals, pendingWaitlistWithdrawalWhere } from "@/lib/booking-waitlist-withdrawal-delivery"

const timedRecipientRetryDelayMs = 60_000
const sweepBatchSize = 8

/** Only unprocessed releases or retired offers can run through the matcher. */
function dueWaitlistReleaseWhere(now: Date) {
  return { expiresAt: { gt: now }, OR: [{ processedAt: null }, { nextAttemptAt: { lte: now } }] }
}

/** Commit matching notices separately from transport so recovery can select a bounded batch. */
async function processWaitlistCancellationRelease(release: BookingWaitlistCancellationRelease) {
  const { mode: matchedMode, notices, timedCandidates } = await matchWaitlistCancellationRelease(prisma, release)
  let contended = false
  for (const candidate of timedCandidates) {
    const outcome = await reserveCancellationTimedOffer(release, candidate)
    if (outcome === "RESERVED") return
    if (outcome === "RECIPIENT_BUSY") contended = true
  }
  await prisma.$transaction(async (tx) => {
    const mode = await lockWaitlistReleaseMode(tx, release.practiceId)
    // Leave the release for a new match when an owner changes modes during this attempt.
    if (mode !== matchedMode) return
    const now = new Date()
    const retry = new Date(+now + timedRecipientRetryDelayMs)
    const nextAttemptAt = contended && retry < release.expiresAt ? retry : null
    const completed = await tx.bookingWaitlistCancellationRelease.updateMany({
      where: waitlistReleaseAttemptWhere(release, now),
      // Keep the prior offer's exact footprint and recipient exclusions through a contention retry.
      data: { processedAt: now, nextAttemptAt, ...(!nextAttemptAt && { currentOfferNoticeId: null }) },
    })
    if (mode === "FIRST_COME" && completed.count === 1 && notices.length) {
      await tx.bookingWaitlistOpeningNotice.createMany({ data: notices, skipDuplicates: true })
    }
  })
}

/** Dispatch only committed intents. Keep an SMTP attempt fenced if delivery is ambiguous. */
export async function dispatchWaitlistCancellationReleases(eventIds: string[]) {
  if (!eventIds.length) return
  const releases = await prisma.bookingWaitlistCancellationRelease.findMany({
    where: { id: { in: eventIds }, ...dueWaitlistReleaseWhere(new Date()) },
  })
  for (const release of releases) await processWaitlistCancellationRelease(release)
  await deliverWaitlistOpeningNotices(eventIds)
}

/**
 * Bound scheduler work and isolate failed releases. Include unsent intents so a
 * worker interrupted after committing an opening can resume each channel.
 * Count each release, opening notice, and withdrawal notice as one work item.
 */
export async function sweepDueWaitlistOffers() {
  const now = new Date()
  const [due, withdrawals] = await Promise.all([
    prisma.bookingWaitlistCancellationRelease.findMany({
      where: dueWaitlistReleaseWhere(now),
      orderBy: [{ expiresAt: "asc" }, { id: "asc" }], take: sweepBatchSize,
    }),
    prisma.bookingWaitlistOpeningNotice.findMany({
      where: pendingWaitlistWithdrawalWhere(now),
      select: { id: true }, orderBy: [{ withdrawnAt: "asc" }, { id: "asc" }], take: sweepBatchSize,
    }),
  ])
  const withdrawalResults = Promise.allSettled(withdrawals.map(async ({ id }) => {
    const delivery = await deliverWaitlistWithdrawals([id])
    if (delivery.some(({ status }) => status === "rejected")) throw new Error("Waitlist withdrawal delivery failed.")
  }))
  const results = await Promise.allSettled(due.map(processWaitlistCancellationRelease))
  try {
    // Select actual notice IDs after matching. Newly committed notices share one budget with pending recovery work.
    const pending = await prisma.bookingWaitlistOpeningNotice.findMany({
      where: dueWaitlistNoticeWhere(new Date()),
      select: { id: true }, take: sweepBatchSize,
      // Prefer new notices even if the worker runs less often than the deferral delay.
      orderBy: [{ deliveryRetryAt: { sort: "asc", nulls: "first" } }, { startsAt: "asc" }, { id: "asc" }],
    })
    results.push(...await Promise.allSettled(pending.map(({ id }) => deliverWaitlistOpeningNotice(id))))
  } finally {
    // Finish withdrawals already in flight even when opening notice selection fails.
    results.push(...await withdrawalResults)
  }
  return { attempted: results.length, failed: results.filter(({ status }) => status === "rejected").length }
}
