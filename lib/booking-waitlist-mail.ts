import "server-only"

import type { BookingWaitlistCancellationRelease } from "@prisma/client"
import { lockWaitlistReleaseMode } from "@/lib/booking-waitlist-release-policy"
import { matchWaitlistCancellationRelease } from "@/lib/booking-waitlist-openings"
import { dueWaitlistReleaseWhere, reserveCancellationTimedOffer, waitlistReleaseAttemptWhere } from "@/lib/booking-waitlist-timed-offers"
import { prisma } from "@/lib/prisma"
import { deliverWaitlistOpeningNotice, deliverWaitlistOpeningNotices, dueWaitlistNoticeWhere } from "@/lib/booking-waitlist-notice-delivery"
import { deliverWaitlistWithdrawals, pendingWaitlistWithdrawalWhere } from "@/lib/booking-waitlist-withdrawal-delivery"

const releaseRetryDelayMs = 60_000
const sweepBatchSize = 8

/** Give each queue a turn and use any remaining budget on the other queue. */
function shareSweepBatch<T>(fresh: T[], scheduled: T[]) {
  const half = sweepBatchSize / 2
  return [...fresh.slice(0, half), ...scheduled.slice(0, half), ...fresh.slice(half), ...scheduled.slice(half)].slice(0, sweepBatchSize)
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
    const retry = new Date(+now + releaseRetryDelayMs)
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

/** A failed match yields its place without changing the current offer or successful-match state. */
async function processWaitlistReleaseWithDeferral(release: BookingWaitlistCancellationRelease) {
  try {
    await processWaitlistCancellationRelease(release)
  } catch (error) {
    try {
      const now = new Date()
      const nextAttemptAt = new Date(Math.min(+release.expiresAt, +now + releaseRetryDelayMs))
      await prisma.bookingWaitlistCancellationRelease.updateMany({
        where: waitlistReleaseAttemptWhere(release, now),
        data: { nextAttemptAt },
      })
    } catch (deferralError) {
      throw new AggregateError([error, deferralError], "Waitlist release matching and retry scheduling failed.")
    }
    throw error
  }
}

/** Dispatch only committed intents. Keep an SMTP attempt fenced if delivery is ambiguous. */
export async function dispatchWaitlistCancellationReleases(eventIds: string[]) {
  if (!eventIds.length) return
  const releases = await prisma.bookingWaitlistCancellationRelease.findMany({
    where: { id: { in: eventIds }, ...dueWaitlistReleaseWhere(new Date()) },
  })
  for (const release of releases) await processWaitlistReleaseWithDeferral(release)
  await deliverWaitlistOpeningNotices(eventIds)
}

/**
 * Bound scheduler work and isolate failed releases. Include unsent intents so a
 * worker interrupted after committing an opening can resume each channel.
 * Count each release, opening notice, and withdrawal notice as one work item.
 */
export async function sweepDueWaitlistOffers() {
  const now = new Date()
  const [freshReleases, scheduledReleases, withdrawals] = await Promise.all([
    prisma.bookingWaitlistCancellationRelease.findMany({
      where: { ...dueWaitlistReleaseWhere(now), nextAttemptAt: null },
      orderBy: [{ expiresAt: "asc" }, { id: "asc" }], take: sweepBatchSize,
    }),
    prisma.bookingWaitlistCancellationRelease.findMany({
      where: { ...dueWaitlistReleaseWhere(now), nextAttemptAt: { lte: now } },
      orderBy: [{ nextAttemptAt: "asc" }, { expiresAt: "asc" }, { id: "asc" }], take: sweepBatchSize,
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
  const due = shareSweepBatch(freshReleases, scheduledReleases)
  const results = await Promise.allSettled(due.map(processWaitlistReleaseWithDeferral))
  try {
    // Select after matching so new notices and due retries share one delivery budget.
    const deliveryAt = new Date()
    const noticeWhere = dueWaitlistNoticeWhere(deliveryAt)
    const [freshNotices, retryNotices] = await Promise.all([
      prisma.bookingWaitlistOpeningNotice.findMany({
        where: { ...noticeWhere, deliveryRetryAt: null },
        select: { id: true }, take: sweepBatchSize,
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      }),
      prisma.bookingWaitlistOpeningNotice.findMany({
        where: { ...noticeWhere, deliveryRetryAt: { lte: deliveryAt } },
        select: { id: true }, take: sweepBatchSize,
        orderBy: [{ deliveryRetryAt: "asc" }, { startsAt: "asc" }, { id: "asc" }],
      }),
    ])
    const pending = shareSweepBatch(freshNotices, retryNotices)
    results.push(...await Promise.allSettled(pending.map(({ id }) => deliverWaitlistOpeningNotice(id))))
  } finally {
    // Finish withdrawals already in flight even when opening notice selection fails.
    results.push(...await withdrawalResults)
  }
  return { attempted: results.length, failed: results.filter(({ status }) => status === "rejected").length }
}
