import "server-only"

import {
  lockAppointmentSchedulingBusySources,
  lockAppointmentSchedulingRows,
  sweepAppointmentSchedulingPrepayments,
} from "@/app/calendar/actions/availability"
import { noticeEmail, queryWaitlistOpening, recipientSelect,
  type WaitlistTimedCandidate } from "@/lib/booking-waitlist-openings"
import { sameWaitlistReservations } from "@/lib/booking-waitlist-reservations"
import { runCommerceTransaction } from "@/lib/commerce/transactions"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { prisma } from "@/lib/prisma"
import { activeWaitlistTimedOfferWhere, openWaitlistEntryWhere, waitlistTimedOfferDeadline } from "@/lib/waitlist-timed-occupancy.js"

/**
 * Reserve one eligible account's exact provider and rooms under the same
 * locks as booking. Client and release ownership are fenced in this commit.
 */
export async function reserveCancellationTimedOffer(practiceId: string, candidate: WaitlistTimedCandidate) {
  const { notice, recipientUserId, reservations } = candidate
  const providers = reservations.map(({ ownerUserId }) => ownerUserId)
  const intervals = reservations.map(({ ownerUserId, resourceIds, startsAt, endsAt }) => ({
    therapistId: ownerUserId, startsAt, endsAt, resourceIds,
  }))

  return runCommerceTransaction(prisma, async (tx) => {
    // A recipient can hold only one opening across entries, even if separate
    // cancellations involve disjoint providers and rooms.
    await lockPractitionerCalendar(tx, [...providers, recipientUserId])
    const active = await tx.bookingWaitlistTimedOffer.findFirst({
      where: { practiceId, recipientUserId, ...activeWaitlistTimedOfferWhere(new Date()) },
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
      where: { id: notice.releaseEventId, practiceId, processedAt: null, expiresAt: { gt: new Date() } },
      data: { processedAt: new Date() },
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
