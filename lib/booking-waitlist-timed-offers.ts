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
import { acceptsWaitlistSmsNumber } from "@/lib/booking-waitlist-sms"
import { runCommerceTransaction } from "@/lib/commerce/transactions"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { prisma } from "@/lib/prisma"
import { activeWaitlistTimedOfferWhere, openWaitlistEntryWhere, waitlistClaimDeadline, waitlistTimedOfferDeadline } from "@/lib/waitlist-timed-occupancy.js"

type ReleaseAttempt = Pick<BookingWaitlistCancellationRelease, "id" | "practiceId" | "processedAt" | "nextAttemptAt" | "currentOfferNoticeId">
type TimedOfferReservation = { outcome: "RESERVED" | "UNAVAILABLE" }
  | { outcome: "RECIPIENT_BUSY"; availableAt: number; claimDeadline: number }

type ExactOpening = NonNullable<Awaited<ReturnType<typeof queryWaitlistOpening>>>

function exactClaimTerms(opening: ExactOpening) {
  return {
    startsAt: new Date(opening.option.startsAt),
    occupiedStart: new Date(Math.min(...opening.reservations.map(({ startsAt }) => +startsAt))),
    paid: opening.paid, manualApproval: opening.option.status === "REQUESTED",
    noticeMinutes: opening.policy.waitlistMinNoticeMinutes ?? opening.policy.minNoticeMinutes,
  }
}

/** Unprocessed releases may have a deferral before their first successful match. */
export function dueWaitlistReleaseWhere(now: Date): Prisma.BookingWaitlistCancellationReleaseWhereInput {
  return {
    expiresAt: { gt: now },
    OR: [{ processedAt: null, nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
  }
}

/** Claim only the due release state the matcher saw before acquiring scheduling locks. */
export function waitlistReleaseAttemptWhere(release: ReleaseAttempt, now: Date): Prisma.BookingWaitlistCancellationReleaseWhereInput {
  return {
    ...dueWaitlistReleaseWhere(now),
    id: release.id,
    practiceId: release.practiceId,
    processedAt: release.processedAt,
    nextAttemptAt: release.nextAttemptAt,
    currentOfferNoticeId: release.currentOfferNoticeId,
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

export const waitlistRecipientHoldExpirySelect = {
  expiresAt: true, notice: { select: { entry: { select: { expiresAt: true } } } },
} satisfies Prisma.BookingWaitlistTimedOfferSelect

/** An entry can end the competing reservation before its offer deadline. */
export function waitlistRecipientHoldExpiry(offer: Prisma.BookingWaitlistTimedOfferGetPayload<{ select: typeof waitlistRecipientHoldExpirySelect }>) {
  return Math.min(+offer.expiresAt, +(offer.notice.entry.expiresAt ?? offer.expiresAt))
}

/** Keep approval and checkout time available after an imminent timed offer ends. */
export function exactWaitlistOfferExpiry(opening: ExactOpening, now: Date) {
  return waitlistTimedOfferDeadline({ ...exactClaimTerms(opening), now, offerMinutes: opening.policy.waitlistOfferMinutes })
}

/**
 * Reserve one eligible client's exact provider and rooms under the same
 * locks as booking. Client and release ownership are fenced in this commit.
 */
export async function reserveCancellationTimedOffer(release: ReleaseAttempt, candidate: WaitlistTimedCandidate): Promise<TimedOfferReservation> {
  const { practiceId } = release
  const { notice, recipientUserId, reservations } = candidate
  const providers = reservations.map(({ ownerUserId }) => ownerUserId)
  return runCommerceTransaction(prisma, async (tx) => {
    await lockPractitionerCalendar(tx, recipientUserId ? [...providers, recipientUserId] : providers)
    if (await lockWaitlistReleaseMode(tx, practiceId) !== "TIMED"
      || !await hasPracticeClientScheduling(tx, practiceId)) return { outcome: "UNAVAILABLE" }

    await lockWaitlistSchedulingRows(tx, practiceId, reservations)
    // Order the channel recheck with preference and consent writes on the entry.
    await tx.$queryRaw`SELECT id FROM "BookingWaitlistEntry" WHERE id = ${notice.entryId} FOR UPDATE`
    const now = new Date()
    const entry = await tx.bookingWaitlistEntry.findFirst({
      where: { ...openWaitlistEntryWhere(now), id: notice.entryId, practiceId, practiceClient: { userId: recipientUserId } },
      include: { practiceClient: { select: recipientSelect } },
    })
    if (!entry || (entry.createdById && entry.createdById !== recipientUserId)
      || noticeEmail(entry.practiceClient) !== notice.recipientEmail) return { outcome: "UNAVAILABLE" }

    const emailSelected = entry.emailNotices
    const phone = notice.recipientSmsPhone
    const recipientSmsPhone = phone && entry.smsConsentPhone === phone && entry.smsConsentedAt
      && !entry.smsWithdrawnAt && acceptsWaitlistSmsNumber(phone) ? phone : null
    if (!emailSelected && !recipientSmsPhone) return { outcome: "UNAVAILABLE" }

    const opening = await queryWaitlistOpening(tx, { ...notice, entry }, now, reservations)
    if (!opening || !sameWaitlistReservations(reservations, opening.reservations)) return { outcome: "UNAVAILABLE" }

    // Retry a busy recipient only when the exact opening is still bookable.
    // The serializable contact lookup fences competing guest offers across providers.
    const competingOffers = await tx.bookingWaitlistTimedOffer.findMany({
      where: activeWaitlistRecipientWhere(practiceId, recipientUserId, notice.recipientEmail, new Date()),
      select: waitlistRecipientHoldExpirySelect,
    })
    const reservedAt = new Date()
    const expiresAt = exactWaitlistOfferExpiry(opening, reservedAt)
    if (!expiresAt || (entry.expiresAt && entry.expiresAt <= reservedAt)) return { outcome: "UNAVAILABLE" }
    const availableAt = Math.max(+reservedAt, ...competingOffers.map(waitlistRecipientHoldExpiry))
    if (availableAt > +reservedAt) {
      return { outcome: "RECIPIENT_BUSY", availableAt, claimDeadline: +waitlistClaimDeadline(exactClaimTerms(opening)) }
    }

    const completed = await tx.bookingWaitlistCancellationRelease.updateMany({
      where: waitlistReleaseAttemptWhere(release, reservedAt),
      data: { processedAt: reservedAt, currentOfferNoticeId: notice.id, nextAttemptAt: expiresAt },
    })
    if (completed.count !== 1) return { outcome: "UNAVAILABLE" }

    await tx.bookingWaitlistOpeningNotice.create({
      data: {
        ...notice,
        emailSelected,
        recipientSmsPhone,
        timedOffer: { create: {
          practiceId, recipientUserId, expiresAt,
          reservations: { createMany: { data: waitlistReservationCreateData(reservations) } },
        } },
      },
    })
    return { outcome: "RESERVED" }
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
