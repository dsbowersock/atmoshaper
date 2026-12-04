import "server-only"

import type { BookingWaitlistCancellationRelease, Prisma } from "@prisma/client"
import {
  lockAppointmentSchedulingBusySources,
  lockAppointmentSchedulingRows,
  sweepAppointmentSchedulingPrepayments,
} from "@/app/calendar/actions/availability"
import { noticeEmail, queryWaitlistOpening, readWaitlistOpening, recipientSelect,
  type OpeningIdentity, type WaitlistTimedCandidate } from "@/lib/booking-waitlist-openings"
import { sameWaitlistReservations } from "@/lib/booking-waitlist-reservations"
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

/**
 * Reserve one eligible client's exact provider and rooms under the same
 * locks as booking. Client and release ownership are fenced in this commit.
 */
export async function reserveCancellationTimedOffer(release: ReleaseAttempt, candidate: WaitlistTimedCandidate) {
  const { practiceId } = release
  const { notice, recipientUserId, reservations } = candidate
  const providers = reservations.map(({ ownerUserId }) => ownerUserId)
  const intervals = reservations.map(({ ownerUserId, resourceIds, startsAt, endsAt }) => ({
    therapistId: ownerUserId, startsAt, endsAt, resourceIds,
  }))

  return runCommerceTransaction(prisma, async (tx) => {
    await lockPractitionerCalendar(tx, recipientUserId ? [...providers, recipientUserId] : providers)
    // A serializable contact lookup also fences competing guest offers
    // across disjoint providers and duplicate guest client records.
    const active = await tx.bookingWaitlistTimedOffer.findFirst({
      where: {
        practiceId, recipientUserId, ...activeWaitlistTimedOfferWhere(new Date()),
        ...(!recipientUserId && { AND: [{ notice: { recipientEmail: notice.recipientEmail } }] }),
      },
      select: { noticeId: true },
    })
    if (active || !await hasPracticeClientScheduling(tx, practiceId)) return false

    await sweepAppointmentSchedulingPrepayments(tx, intervals)
    await lockAppointmentSchedulingBusySources(tx, providers)
    for (const interval of intervals) {
      await lockAppointmentSchedulingRows(tx, {
        ...interval, practiceId, practitionerLocked: true, sequenceLocksHeld: true,
      })
    }
    const now = new Date()
    const entry = await tx.bookingWaitlistEntry.findFirst({
      where: { ...openWaitlistEntryWhere(now), id: notice.entryId, practiceId, practiceClient: { userId: recipientUserId } },
      include: { practiceClient: { select: recipientSelect } },
    })
    if (!entry || (entry.createdById && entry.createdById !== recipientUserId)
      || noticeEmail(entry.practiceClient) !== notice.recipientEmail) return false

    if (!notice.emailSelected && (!notice.recipientSmsPhone || entry.smsConsentPhone !== notice.recipientSmsPhone
      || !entry.smsConsentedAt || entry.smsWithdrawnAt)) return false

    const opening = await queryWaitlistOpening(tx, { ...notice, entry }, now)
    if (!opening?.policy.waitlistTimedOffers || !sameWaitlistReservations(reservations, opening.reservations)) return false

    // A client must still have time for ordinary booking notice and any
    // required card/payment flow after accepting an imminent offer.
    const occupiedStart = new Date(Math.min(...reservations.map(({ startsAt }) => +startsAt)))
    const expiresAt = waitlistTimedOfferDeadline({
      now: new Date(), startsAt: notice.startsAt, occupiedStart, paid: opening.paid,
      manualApproval: opening.option.status === "REQUESTED",
      offerMinutes: opening.policy.waitlistOfferMinutes,
      noticeMinutes: opening.policy.waitlistMinNoticeMinutes ?? opening.policy.minNoticeMinutes,
    })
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
          reservations: { createMany: { data: reservations } },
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
