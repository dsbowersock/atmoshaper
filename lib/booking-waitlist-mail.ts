import "server-only"

import type { BookingWaitlistCancellationRelease } from "@prisma/client"
import { lockWaitlistReleaseMode } from "@/lib/booking-waitlist-release-policy"
import { matchWaitlistCancellationRelease } from "@/lib/booking-waitlist-openings"
import { dueWaitlistReleaseWhere, reserveCancellationTimedOffer, waitlistReleaseAttemptWhere } from "@/lib/booking-waitlist-timed-offers"
import { prisma } from "@/lib/prisma"
import { deliverWaitlistOpeningNotice, deliverWaitlistOpeningNotices, dueWaitlistNoticeWhere } from "@/lib/booking-waitlist-notice-delivery"
import { deliverWaitlistWithdrawals, selectDueWaitlistWithdrawals } from "@/lib/booking-waitlist-withdrawal-delivery"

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

  const contended: Array<{ availableAt: number; claimDeadline: number }> = []
  for (const candidate of timedCandidates) {
    const attempt = await reserveCancellationTimedOffer(release, candidate)
    if (attempt.outcome === "RESERVED") return
    if (attempt.outcome === "RECIPIENT_BUSY") contended.push(attempt)
  }
  await prisma.$transaction(async (tx) => {
    const mode = await lockWaitlistReleaseMode(tx, release.practiceId)
    // Leave the release for a new match when an owner changes modes during this attempt.
    if (mode !== matchedMode) return
    const now = new Date()
    // The other offer may be declined early. Preserve a retry before the last
    // valid claim even when the ordinary cadence would outlast this opening.
    const retryAt = Math.min(...contended.map(({ availableAt, claimDeadline }) => {
      const cutoff = Math.min(claimDeadline, +release.expiresAt)
      const remaining = cutoff - +now
      if (remaining <= 1) return Infinity
      const next = Math.max(+now, Math.min(+now + releaseRetryDelayMs, availableAt))
      return next < cutoff ? next : +now + Math.floor(remaining / 2)
    }))
    const nextAttemptAt = Number.isFinite(retryAt) ? new Date(retryAt) : null
    const completed = await tx.bookingWaitlistCancellationRelease.updateMany({
      where: waitlistReleaseAttemptWhere(release, now),
      // Keep the prior offer's exact footprint and recipient exclusions through a contention retry.
      data: { processedAt: now, nextAttemptAt, ...(!nextAttemptAt && { currentOfferNoticeId: null }) },
    })
    if (mode === "FIRST_COME" && completed.count === 1 && notices.length) {
      let pending = notices
      if (Array.isArray(release.reservations) && release.reservations.some((reservation) =>
        reservation && typeof reservation === "object" && "previousHours" in reservation)) {
        // An earlier working-hours snapshot can match the same opening as a
        // later edit. Read claimable first-come notices under the shared
        // practice lock so overlapping workers cannot both publish an exact
        // link for the same entry and current recipient address.
        const prior = await tx.bookingWaitlistOpeningNotice.findMany({
          where: {
            entryId: { in: notices.map(({ entryId }) => entryId) },
            startsAt: { in: notices.map(({ startsAt }) => startsAt) },
            recipientEmail: { in: notices.map(({ recipientEmail }) => recipientEmail) },
            claimedBookingGroupId: null,
            withdrawnAt: null,
            timedOffer: null,
          },
          select: { entryId: true, optionKey: true, recipientEmail: true },
        })
        const openingKey = ({ entryId, optionKey, recipientEmail }: Pick<typeof notices[number], "entryId" | "optionKey" | "recipientEmail">) =>
          JSON.stringify([entryId, optionKey, recipientEmail])
        const issued = new Set(prior.map(openingKey))
        pending = notices.filter((notice) => !issued.has(openingKey(notice)))
      }
      if (pending.length) await tx.bookingWaitlistOpeningNotice.createMany({ data: pending, skipDuplicates: true })
    }
  }, { isolationLevel: "ReadCommitted" })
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
  const failures: unknown[] = []
  try {
    const releases = await prisma.bookingWaitlistCancellationRelease.findMany({
      where: { id: { in: eventIds }, ...dueWaitlistReleaseWhere(new Date()) },
    })
    for (const release of releases) {
      try {
        await processWaitlistReleaseWithDeferral(release)
      } catch (error) {
        failures.push(error)
      }
    }
  } catch (error) {
    failures.push(error)
  }
  try {
    await deliverWaitlistOpeningNotices(eventIds)
  } catch (error) {
    failures.push(error)
  }
  if (failures.length) throw new AggregateError(failures, "Waitlist cancellation release dispatch failed.")
}

/**
 * Bound scheduler work and isolate failed releases. Include unsent intents so a
 * worker interrupted after committing an opening can resume each channel.
 * Count each release, opening notice, and withdrawal notice as one work item.
 */
export async function sweepDueWaitlistOffers() {
  const now = new Date()
  const selectionFailures: unknown[] = []
  const selected = <T>(result: PromiseSettledResult<T>) => {
    if (result.status === "fulfilled") return result.value
    selectionFailures.push(result.reason)
  }
  const [freshReleases, scheduledReleases, withdrawalSelection] = await Promise.allSettled([
    prisma.bookingWaitlistCancellationRelease.findMany({
      where: { ...dueWaitlistReleaseWhere(now), nextAttemptAt: null },
      orderBy: [{ expiresAt: "asc" }, { id: "asc" }], take: sweepBatchSize,
    }),
    prisma.bookingWaitlistCancellationRelease.findMany({
      where: { ...dueWaitlistReleaseWhere(now), nextAttemptAt: { lte: now } },
      orderBy: [{ nextAttemptAt: "asc" }, { expiresAt: "asc" }, { id: "asc" }], take: sweepBatchSize,
    }),
    selectDueWaitlistWithdrawals(now, sweepBatchSize),
  ])
  const due = shareSweepBatch(selected(freshReleases) ?? [], selected(scheduledReleases) ?? [])
  const { fresh, retries } = selected(withdrawalSelection) ?? { fresh: [], retries: [] }
  const withdrawals = shareSweepBatch(fresh, retries)
  const withdrawalResults = Promise.allSettled(withdrawals.map(async ({ id }) => {
    const delivery = await deliverWaitlistWithdrawals([id])
    if (delivery.some(({ status }) => status === "rejected")) throw new Error("Waitlist withdrawal delivery failed.")
  }))
  const results = await Promise.allSettled(due.map(processWaitlistReleaseWithDeferral))
  try {
    // Select after matching so new notices and due retries share one delivery budget.
    const deliveryAt = new Date()
    const noticeWhere = dueWaitlistNoticeWhere(deliveryAt)
    const [freshNotices, retryNotices] = await Promise.allSettled([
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
    const pending = shareSweepBatch(selected(freshNotices) ?? [], selected(retryNotices) ?? [])
    results.push(...await Promise.allSettled(pending.map(({ id }) => deliverWaitlistOpeningNotice(id))))
  } finally {
    // Finish withdrawals already in flight even when opening notice selection fails.
    results.push(...await withdrawalResults)
  }
  // Preserve the scheduler's unavailable response while allowing healthy queues to finish.
  if (selectionFailures.length === 1) throw selectionFailures[0]
  if (selectionFailures.length) throw new AggregateError(selectionFailures, "Waitlist queue selection failed.")
  return { attempted: results.length, failed: results.filter(({ status }) => status === "rejected").length }
}
