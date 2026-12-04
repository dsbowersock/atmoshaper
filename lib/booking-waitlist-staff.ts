import { waitlistReservationCreateData } from "@/lib/booking-waitlist-reservations"
import "server-only"

import type { Prisma } from "@prisma/client"
import { getCalendarLocationAccess, lockCalendarOperatorAccess, PRACTICE_SCHEDULING_ROLES } from "@/app/calendar/actions/access"
import { waitlistHasServiceSelection, waitlistLocationChoices } from "@/lib/booking-waitlist"
import { allowsCalendarLocation, canChangeCalendarLocation } from "@/lib/calendar-location-permissions"
import { calendarDateParts, localDateTimeToUtc } from "@/lib/calendar"
import {
  noticeEmail, queryStaffWaitlistOpening, queryWaitlistOpening, recipientSelect, type NoticeDraft,
} from "@/lib/booking-waitlist-openings"
import { sameWaitlistReservations } from "@/lib/booking-waitlist-reservations"
import { activeWaitlistRecipientWhere, exactWaitlistOfferExpiry, lockWaitlistSchedulingRows } from "@/lib/booking-waitlist-timed-offers"
import { runCommerceTransaction } from "@/lib/commerce/transactions"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { isAppointmentPilotPractice, isCurrentAppointmentPilotActor } from "@/lib/practice-payments/pilot-access"
import { prisma } from "@/lib/prisma"
import { sequenceOptionKey } from "@/lib/public-booking-picker"
import { activeWaitlistTimedOfferWhere, openWaitlistEntryWhere } from "@/lib/waitlist-timed-occupancy.js"
import { acceptsWaitlistSmsNumber } from "./booking-waitlist-sms"

type Operator = { practiceId: string; actorUserId: string }
type StaffRelease = Operator & {
  id: string
  entryId: string
  providerUserId: string
  fixedLocationId: string | null
  localStart: string
  mode: "ALERT" | "TIMED"
  reason: string
}

/** This predicate targets a live opening without changing its entry or another reservation. */
export function withdrawableWaitlistOpeningWhere(now: Date): Prisma.BookingWaitlistOpeningNoticeWhereInput {
  return {
    withdrawnAt: null, claimedBookingGroupId: null, startsAt: { gt: now },
    OR: [{ timedOffer: null }, { timedOffer: activeWaitlistTimedOfferWhere(now) }],
  }
}

async function lockStaffWaitlistAccess(tx: Prisma.TransactionClient, { practiceId, actorUserId }: Operator) {
  // Schedule mutations and access changes serialize on the practice before the offer is written.
  const scoped = isAppointmentPilotPractice(practiceId)
  await lockCalendarOperatorAccess(tx, practiceId, actorUserId, scoped ? ["OWNER"] : PRACTICE_SCHEDULING_ROLES)
  if (scoped && !await isCurrentAppointmentPilotActor(tx, "owner", actorUserId, practiceId)) return null
  return getCalendarLocationAccess(tx, practiceId, actorUserId)
}

/** Commit a staff selection and its audit together. The notice ID also fences retries of the same form. */
export async function createStaffWaitlistOpening(input: StaffRelease) {
  const { id, practiceId, actorUserId, entryId, providerUserId, fixedLocationId, mode, reason } = input
  const releaseEventId = `staff-waitlist:${id}`
  return runCommerceTransaction(prisma, async (tx) => {
    const now = new Date()
    const entry = await tx.bookingWaitlistEntry.findFirst({
      where: { ...openWaitlistEntryWhere(now), id: entryId, practiceId, AND: [waitlistHasServiceSelection] },
      include: { practiceClient: { select: recipientSelect }, practice: { select: {
        id: true, timezone: true, publicLocationLabel: true,
        fixedLocations: { where: { published: true }, select: { id: true, timezone: true } },
      } } },
    })
    if (!entry) return null
    const requestedLocationId = entry.preferredLocationId === practiceId ? null : entry.preferredLocationId
    if (!waitlistLocationChoices(entry, entry.practice).includes(fixedLocationId)) return null
    const zone = entry.practice.fixedLocations.find(({ id }) => id === fixedLocationId)?.timezone ?? entry.practice.timezone
    const startsAt = localDateTimeToUtc(input.localStart, zone)
    if (!startsAt || startsAt <= now) return null
    // Reject malformed or nonexistent wall times that the date conversion could normalize.
    const { date, minute } = calendarDateParts(startsAt, zone)
    const canonicalStart = `${date}T${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`
    if (canonicalStart !== input.localStart) return null

    const recipientUserId = entry.practiceClient.userId
    const recipientEmail = noticeEmail(entry.practiceClient)
    if (!recipientEmail || (entry.createdById && entry.createdById !== recipientUserId)) return null
    const phone = entry.smsConsentPhone
    const recipientSmsPhone = phone && entry.smsConsentedAt && !entry.smsWithdrawnAt && acceptsWaitlistSmsNumber(phone) ? phone : null
    if (!entry.emailNotices && !recipientSmsPhone) return null

    // Read an existing operation before checking availability, which may now include its own hold.
    const replay = await tx.bookingWaitlistOpeningNotice.findUnique({
      where: { id },
      select: { entryId: true, releaseEventId: true, startsAt: true, providerUserId: true, fixedLocationId: true, withdrawnAt: true,
        timedOffer: { select: { noticeId: true } } },
    })
    if (replay) {
      if (replay.entryId !== entryId || replay.releaseEventId !== releaseEventId || replay.withdrawnAt
        || +replay.startsAt !== +startsAt || replay.providerUserId !== providerUserId || replay.fixedLocationId !== fixedLocationId
        || Boolean(replay.timedOffer) !== (mode === "TIMED")) return null
      const access = await lockStaffWaitlistAccess(tx, input)
      return access && allowsCalendarLocation(access.view, requestedLocationId) && canChangeCalendarLocation(access, fixedLocationId) ? releaseEventId : null
    }

    const proposed = await queryStaffWaitlistOpening(tx, entry, providerUserId, startsAt, now, fixedLocationId ?? undefined)
    if (!proposed || (mode === "TIMED" && !proposed.policy.waitlistTimedOffers)) return null
    await lockPractitionerCalendar(tx, [
      ...proposed.reservations.map(({ ownerUserId }) => ownerUserId),
      ...(mode === "TIMED" && recipientUserId ? [recipientUserId] : []),
    ])
    const access = await lockStaffWaitlistAccess(tx, input)
    if (!access || !allowsCalendarLocation(access.view, requestedLocationId) || !canChangeCalendarLocation(access, fixedLocationId)
      || !await hasPracticeClientScheduling(tx, practiceId)) return null
    await lockWaitlistSchedulingRows(tx, practiceId, proposed.reservations)

    const notice: NoticeDraft = {
      id, releaseEventId, entryId, recipientEmail, emailSelected: entry.emailNotices, recipientSmsPhone,
      startsAt, optionKey: sequenceOptionKey(proposed.option), providerUserId, fixedLocationId,
      primaryServiceVariantId: proposed.option.items[0].serviceVariantId,
    }
    const validatedAt = new Date()
    if (entry.expiresAt && entry.expiresAt <= validatedAt) return null
    const opening = await queryWaitlistOpening(tx, { ...notice, entry }, validatedAt, proposed.reservations)
    if (!opening || !sameWaitlistReservations(proposed.reservations, opening.reservations)) return null

    const existing = await tx.bookingWaitlistOpeningNotice.findFirst({
      where: { ...withdrawableWaitlistOpeningWhere(validatedAt), entryId, recipientEmail, startsAt, providerUserId, fixedLocationId, optionKey: notice.optionKey },
      select: { id: true },
    })
    if (existing) return null

    const expiresAt = mode === "TIMED" && opening.policy.waitlistTimedOffers
      ? exactWaitlistOfferExpiry(opening, validatedAt) : null
    if (mode === "TIMED" && (!expiresAt || await tx.bookingWaitlistTimedOffer.findFirst({
      where: activeWaitlistRecipientWhere(practiceId, recipientUserId, recipientEmail, validatedAt),
      select: { noticeId: true },
    }))) return null

    await tx.bookingWaitlistOpeningNotice.create({
      data: { ...notice, ...(expiresAt && { timedOffer: { create: {
        practiceId, recipientUserId, expiresAt,
        reservations: { createMany: { data: waitlistReservationCreateData(opening.reservations) } },
      } } }) },
    })
    await tx.calendarAuditLog.create({
      data: { practiceId, actorUserId, action: "WAITLIST_STAFF_RELEASED", metadata: { noticeId: id, entryId, mode, reason } },
    })
    return releaseEventId
  })
}

/** Withdraw one unclaimed opening. A matching automatic release stops advancing until capacity is rechecked. */
export async function withdrawStaffWaitlistOpening(input: Operator & { noticeId: string; reason: string }) {
  const { practiceId, actorUserId, noticeId, reason } = input
  return runCommerceTransaction(prisma, async (tx) => {
    const access = await lockStaffWaitlistAccess(tx, input)
    if (!access) return null
    const now = new Date()
    const scope = { id: noticeId, entry: { practiceId, ...openWaitlistEntryWhere(now) } }
    const notice = await tx.bookingWaitlistOpeningNotice.findFirst({
      where: scope, select: { releaseEventId: true, entryId: true, fixedLocationId: true, withdrawnAt: true,
        entry: { select: { preferredLocationId: true } } },
    })
    if (!notice || !allowsCalendarLocation(access.view, notice.entry.preferredLocationId === practiceId ? null : notice.entry.preferredLocationId)
      || !canChangeCalendarLocation(access, notice.fixedLocationId)) return null
    if (notice.withdrawnAt) return noticeId
    const changed = await tx.bookingWaitlistOpeningNotice.updateMany({
      where: { ...scope, ...withdrawableWaitlistOpeningWhere(now) }, data: { withdrawnAt: now },
    })
    if (changed.count !== 1) return null
    await tx.bookingWaitlistCancellationRelease.updateMany({
      where: { id: notice.releaseEventId, practiceId, currentOfferNoticeId: noticeId },
      data: { nextAttemptAt: null },
    })
    await tx.calendarAuditLog.create({
      data: { practiceId, actorUserId, action: "WAITLIST_OPENING_WITHDRAWN", metadata: { noticeId, entryId: notice.entryId, reason } },
    })
    return noticeId
  })
}
