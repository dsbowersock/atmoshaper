import "server-only"

import type { BookingWaitlistCancellationRelease, Prisma } from "@prisma/client"
import {
  lockAppointmentSchedulingBusySources,
  lockAppointmentSchedulingRows,
  lockCalendarResourceRows,
  sweepAppointmentSchedulingPrepayments,
} from "@/app/calendar/actions/availability"
import { noticeEmail, queryWaitlistOpening, readWaitlistOpening, recipientSelect,
  type OpeningIdentity, type WaitlistTimedCandidate } from "@/lib/booking-waitlist-openings"
import { lockWaitlistReleaseMode } from "@/lib/booking-waitlist-release-policy"
import { sameWaitlistReservations, waitlistReservationCreateData, type WaitlistReservation } from "@/lib/booking-waitlist-reservations"
import { runCommerceTransaction } from "@/lib/commerce/transactions"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { prisma } from "@/lib/prisma"
import { activeWaitlistTimedOfferWhere, openWaitlistEntryWhere, waitlistTimedOfferDeadline } from "@/lib/waitlist-timed-occupancy.js"

type ReleaseAttempt = Pick<BookingWaitlistCancellationRelease, "id" | "practiceId" | "processedAt" | "nextAttemptAt" | "currentOfferNoticeId">

/** Claim only the due release state the matcher saw before acquiring scheduling locks. */
export function waitlistReleaseAttemptWhere(release: ReleaseAttempt, now: Date): Prisma.BookingWaitlistCancellationReleaseWhereInput {
  return {
    id: release.id,
    practiceId: release.practiceId,
    processedAt: release.processedAt,
    nextAttemptAt: release.nextAttemptAt,
    currentOfferNoticeId: release.currentOfferNoticeId,
    expiresAt: { gt: now },
    OR: [{ processedAt: null }, { nextAttemptAt: { lte: now } }],
  }
}

/** Match the ordinary sequence booking order for provider, prepayment and room locks. */
export async function lockWaitlistSchedulingRows(tx: Prisma.TransactionClient, practiceId: string, reservations: WaitlistReservation[]) {
  const intervals = reservations.map(({ ownerUserId, resourceIds, startsAt, endsAt }) => ({
    therapistId: ownerUserId, startsAt, endsAt, resourceIds,
  }))
  await sweepAppointmentSchedulingPrepayments(tx, intervals)
  await lockAppointmentSchedulingBusySources(tx, intervals.map(({ therapistId }) => therapistId))
  await lockCalendarResourceRows(tx, intervals.flatMap(({ resourceIds }) => resourceIds))
  for (const interval of intervals) {
    await lockAppointmentSchedulingRows(tx, {
      ...interval, practiceId, practitionerLocked: true, sequenceLocksHeld: true,
    })
  }
}

/** Account and guest records can share a contact across multiple entries. */
export function activeWaitlistRecipientWhere(practiceId: string, recipientUserId: string | null, recipientEmail: string, now: Date): Prisma.BookingWaitlistTimedOfferWhereInput {
  return {
    practiceId, recipientUserId, ...activeWaitlistTimedOfferWhere(now),
    ...(!recipientUserId && { AND: [{ notice: { recipientEmail } }] }),
  }
}

/** Keep approval and checkout time available after an imminent timed offer ends. */
export function exactWaitlistOfferExpiry(opening: NonNullable<Awaited<ReturnType<typeof queryWaitlistOpening>>>, now: Date) {
  return waitlistTimedOfferDeadline({
    now, startsAt: new Date(opening.option.startsAt),
    occupiedStart: new Date(Math.min(...opening.reservations.map(({ startsAt }) => +startsAt))),
    paid: opening.paid, manualApproval: opening.option.status === "REQUESTED",
    offerMinutes: opening.policy.waitlistOfferMinutes,
    noticeMinutes: opening.policy.waitlistMinNoticeMinutes ?? opening.policy.minNoticeMinutes,
  })
}

/**
 * Reserve one eligible client's exact provider and rooms under the same
 * locks as booking. Client and release ownership are fenced in this commit.
 */
export async function reserveCancellationTimedOffer(release: ReleaseAttempt, candidate: WaitlistTimedCandidate) {
  const { practiceId } = release
  const { notice, recipientUserId, reservations } = candidate
  const providers = reservations.map(({ ownerUserId }) => ownerUserId)
  return runCommerceTransaction(prisma, async (tx) => {
    await lockPractitionerCalendar(tx, recipientUserId ? [...providers, recipientUserId] : providers)
    if (await lockWaitlistReleaseMode(tx, practiceId) !== "TIMED") return false
    // A serializable contact lookup also fences competing guest offers
    // across disjoint providers and duplicate guest client records.
    const active = await tx.bookingWaitlistTimedOffer.findFirst({
      where: activeWaitlistRecipientWhere(practiceId, recipientUserId, notice.recipientEmail, new Date()),
      select: { noticeId: true },
    })
    if (active || !await hasPracticeClientScheduling(tx, practiceId)) return false

    await lockWaitlistSchedulingRows(tx, practiceId, reservations)
    const now = new Date()
    const entry = await tx.bookingWaitlistEntry.findFirst({
      where: { ...openWaitlistEntryWhere(now), id: notice.entryId, practiceId, practiceClient: { userId: recipientUserId } },
      include: { practiceClient: { select: recipientSelect } },
    })
    if (!entry || (entry.createdById && entry.createdById !== recipientUserId)
      || noticeEmail(entry.practiceClient) !== notice.recipientEmail) return false

    if (!notice.emailSelected && (!notice.recipientSmsPhone || entry.smsConsentPhone !== notice.recipientSmsPhone
      || !entry.smsConsentedAt || entry.smsWithdrawnAt)) return false

    const opening = await queryWaitlistOpening(tx, { ...notice, entry }, now, reservations)
    if (!opening || !sameWaitlistReservations(reservations, opening.reservations)) return false

    const expiresAt = exactWaitlistOfferExpiry(opening, new Date())
    if (!expiresAt) return false

    const completed = await tx.bookingWaitlistCancellationRelease.updateMany({
      where: waitlistReleaseAttemptWhere(release, new Date()),
      data: { processedAt: new Date(), currentOfferNoticeId: notice.id, nextAttemptAt: expiresAt },
    })
    if (completed.count !== 1) return false

    await tx.bookingWaitlistOpeningNotice.create({
      data: {
        ...notice,
        timedOffer: { create: {
          practiceId, recipientUserId, expiresAt,
          reservations: { createMany: { data: waitlistReservationCreateData(reservations) } },
        } },
      },
    })
    return true
  })
}

/** The recipient may retire this offer without closing any waitlist entry. */
export async function declineWaitlistTimedOffer(openingId: string, caller: OpeningIdentity) {
  return runCommerceTransaction(prisma, async (tx) => {
    const notice = await readWaitlistOpening(tx, openingId, caller)
    if (!notice?.timedOffer || notice.claimedBookingGroupId) return null
    const now = new Date()
    const declined = await tx.bookingWaitlistTimedOffer.updateMany({
      where: { noticeId: openingId, recipientUserId: caller.userId, ...activeWaitlistTimedOfferWhere(now) },
      data: { declinedAt: now },
    })
    if (declined.count !== 1) return null

    await tx.bookingWaitlistCancellationRelease.updateMany({
      where: { id: notice.releaseEventId, practiceId: notice.entry.practiceId, currentOfferNoticeId: openingId },
      data: { nextAttemptAt: now },
    })
    return { entryId: notice.entryId, releaseId: notice.releaseEventId }
  })
}
