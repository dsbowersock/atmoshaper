import "server-only"

import { randomUUID } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { normalizeEmail } from "@/lib/auth-security"
import { buildAvailabilitySlots, calendarDateParts } from "@/lib/calendar"
import { availabilityInTimeZone } from "@/lib/fixed-practice-locations"
import { waitlistReleaseMode } from "@/lib/booking-policy"
import { selectCategoryWaitlistMatch } from "@/lib/booking-waitlist-category-ranking"
import { appointmentMatchesWaitlistRequirements, openWaitlistEntryWhere, publishedCategoryWaitlistVariants, waitlistHasServiceSelection, waitlistLocationChoices, waitlistLocationId } from "@/lib/booking-waitlist"
import { acceptsWaitlistSmsNumber } from "@/lib/booking-waitlist-sms"
import { waitlistGuestOpeningBrowserHash, waitlistGuestReceiptLifetimeSeconds } from "@/lib/booking-waitlist-guest-proof"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { requiresOnlineBookingPayment, elapsedBookingPrepaymentWhere, prepaymentDeadline } from "@/lib/practice-payments/booking-prepayment"
import { appointmentPilotBookingAccess, canStartStripeAppointmentPayment } from "@/lib/practice-payments/pilot-access"
import { sequenceOptionKey } from "@/lib/public-booking-picker"
import { heldWaitlistResources, reservationsForWaitlistOption, sameWaitlistReservations, type WaitlistReservation } from "./booking-waitlist-reservations"
import { PublicBookingCatalogUnavailableError, publicBookingSequenceOptions } from "@/lib/public-booking-sequences"

type Db = Prisma.TransactionClient
type Option = Awaited<ReturnType<typeof publicBookingSequenceOptions>>["options"][number]
export type OpeningIdentity = { userId: string | null; guestEmail?: string; guestBrowserToken?: string }
type Recipient = {
  email: string | null
  userId: string | null
  user: { email: string | null; emailVerified: Date | null } | null
}

export const recipientSelect = { email: true, userId: true, user: { select: { email: true, emailVerified: true } } } as const
const noticeInclude = {
  entry: { include: { practiceClient: { select: recipientSelect } } },
  timedOffer: { include: { reservations: { orderBy: { sortOrder: "asc" } } } },
  claimedBookingGroup: { select: {
    status: true,
    replacement: { select: { bookingGroupId: true } },
    prepayment: { select: { anchorAppointmentId: true } },
    appointments: { select: { id: true, startsAt: true, endsAt: true, status: true, bookingLocation: true, bookingTimezone: true }, orderBy: [{ bookingGroupOrder: "asc" }, { id: "asc" }] },
  } },
} satisfies Prisma.BookingWaitlistOpeningNoticeInclude
type Notice = Prisma.BookingWaitlistOpeningNoticeGetPayload<{ include: typeof noticeInclude }>
export type WaitlistEntry = Notice["entry"]
type ExactOpening = Pick<Notice, "id" | "entry" | "startsAt" | "optionKey" | "providerUserId" | "primaryServiceVariantId" | "fixedLocationId"> & {
  timedOffer?: Pick<NonNullable<Notice["timedOffer"]>, "expiresAt" | "reservations"> | null
}
export type NoticeDraft = Pick<Notice, "id" | "releaseEventId" | "entryId" | "recipientEmail" | "startsAt" | "optionKey" | "providerUserId"
  | "emailSelected" | "recipientSmsPhone" | "fixedLocationId"> & { primaryServiceVariantId: string }
export type WaitlistTimedCandidate = {
  notice: NoticeDraft
  recipientUserId: string | null
  reservations: WaitlistReservation[]
  price: { cents: number; currency: string } | null
}

export function validWaitlistOpeningId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
}

export function waitlistOpeningPath(id: string) {
  return `/appointment-waitlist/openings/${id}`
}

export function waitlistOpeningReceiptCookie(id: string) {
  return `atmo-waitlist-receipt-${id}`
}

export function noticeEmail(client: Recipient) {
  const email = normalizeEmail(client.userId ? (client.user?.emailVerified ? client.user.email ?? "" : "") : client.email ?? "")
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : ""
}

async function findWaitlistOpening(db: Db, id: string, now: Date, recoverGuestReceipt: boolean) {
  if (!validWaitlistOpeningId(id)) return null
  const notice = await db.bookingWaitlistOpeningNotice.findFirst({
    where: {
      id, withdrawnAt: null,
      OR: [
        { startsAt: { gt: now }, OR: [{ entry: openWaitlistEntryWhere(now) }, { claimedBookingGroupId: { not: null } }] },
        ...(recoverGuestReceipt ? [{
          claimedBookingGroupId: { not: null },
          timedOffer: { recipientUserId: null, claimedAt: { not: null },
            expiresAt: { gt: new Date(+now - waitlistGuestReceiptLifetimeSeconds * 1000) } },
        }] : []),
      ],
    },
    include: noticeInclude,
  })
  if (!notice || noticeEmail(notice.entry.practiceClient) !== notice.recipientEmail) return null
  const { userId } = notice.entry.practiceClient
  if (notice.entry.createdById && notice.entry.createdById !== userId) return null
  if (notice.timedOffer && (notice.timedOffer.recipientUserId !== userId
    || (!notice.claimedBookingGroupId && (notice.timedOffer.claimedAt || notice.timedOffer.declinedAt
      || notice.timedOffer.expiresAt <= now)))) return null
  return notice
}

/** Re-read the contact and lifetime for internal delivery and guest verification. */
export async function readCurrentWaitlistOpening(db: Db, id: string, now = new Date()) {
  return findWaitlistOpening(db, id, now, false)
}

/** Verify the guest browser for a live offer or a recently committed receipt. */
export async function readWaitlistOpening(db: Db, id: string, caller: OpeningIdentity, now = new Date()) {
  const notice = await findWaitlistOpening(db, id, now, !caller.userId && Boolean(caller.guestBrowserToken))
  if (!notice || notice.entry.practiceClient.userId !== caller.userId
    || (caller.guestEmail !== undefined && normalizeEmail(caller.guestEmail) !== notice.recipientEmail)) return null
  if (notice.timedOffer && !caller.userId) {
    const browserHash = waitlistGuestOpeningBrowserHash(notice, caller.guestBrowserToken)
    const { claimedAt, expiresAt } = notice.timedOffer
    if (!browserHash || (expiresAt <= now && (!notice.claimedBookingGroupId || !claimedAt
      || +now >= +expiresAt + waitlistGuestReceiptLifetimeSeconds * 1000))) return null
    const verified = await db.bookingWaitlistGuestVerification.findFirst({
      where: { browserHash, noticeId: notice.id, verifiedAt: { not: null } },
      select: { browserHash: true },
    })
    if (!verified) return null
  }
  return notice
}

/** Pair a verified source booking with an earlier opening for the exact same practice client. */
export function waitlistOpeningMatchesReplacement(notice: Notice | null, source: {
  practiceId: string; practiceClientId: string; originalStartsAt: string
}) {
  return Boolean(notice && notice.entry.practiceId === source.practiceId
    && notice.entry.practiceClientId === source.practiceClientId
    && +notice.startsAt < Date.parse(source.originalStartsAt))
}

function fitsEntry(entry: WaitlistEntry, option: Option, practice: { id: string; publicLocationLabel?: string | null }) {
  return appointmentMatchesWaitlistRequirements(entry, {
    startsAt: option.startsAt, endsAt: option.endsAt, providerId: option.items[0].providerUserId,
    locationId: waitlistLocationId(option.fixedLocationId, practice),
  })
}

export function waitlistOpeningSelection(notice: ExactOpening) {
  const { entry } = notice
  return {
    practiceId: entry.practiceId,
    // Legacy exact notices resolve through the entry. A category notice always stores its selected variant.
    primaryServiceVariantId: notice.primaryServiceVariantId ?? entry.primaryServiceVariantId ?? "",
    addOnServiceVariantIds: entry.addOnServiceVariantIds,
    requestedPressureLevel: entry.requestedPressureLevel,
    preferredProviderId: notice.providerUserId,
    fixedLocationId: notice.fixedLocationId ?? undefined,
    exactOpening: {
      startsAt: notice.startsAt.toISOString(), optionKey: notice.optionKey,
      ...(notice.timedOffer ? { heldNoticeId: notice.id } : {}),
    },
  }
}

async function evaluateWaitlistOpening(
  db: Db, entry: WaitlistEntry, primaryServiceVariantId: string, providerUserId: string, now: Date,
  scope: Pick<Parameters<typeof publicBookingSequenceOptions>[0], "exactOpening" | "release" | "fixedLocationId">,
) {
  if (!primaryServiceVariantId) return null
  const userId = entry.practiceClient.userId
  const access = await appointmentPilotBookingAccess(db, entry.practiceId, userId)
  if (access === "denied") return null
  try {
    const context = await publicBookingSequenceOptions({
      practiceId: entry.practiceId, primaryServiceVariantId,
      addOnServiceVariantIds: entry.addOnServiceVariantIds, requestedPressureLevel: entry.requestedPressureLevel,
      preferredProviderId: providerUserId, ...scope, now, maxOptions: 1, db,
      viewerUserId: userId, verifiedPracticeClientId: entry.practiceClientId, draftPreview: access === "private",
    })
    const [option] = context.options
    if (!option || !fitsEntry(entry, option, context.practice)) return null
    const paid = requiresOnlineBookingPayment(context.practice.bookingPaymentMode)
    if (paid && (!canStartStripeAppointmentPayment("buyer", userId, entry.practiceId)
      || !prepaymentDeadline(new Date(option.items[0].occupiedStartsAt), now))) return null
    const reservations = reservationsForWaitlistOption(option)
    return { reservations, option, paid, policy: context.policy }
  } catch (error) {
    if (error instanceof PublicBookingCatalogUnavailableError) return null
    throw error
  }
}

/** Recheck the exact sequence even when it falls outside the earliest returned options. */
export async function queryWaitlistOpening(db: Db, opening: ExactOpening, now: Date, proposed?: WaitlistReservation[]) {
  const { exactOpening, primaryServiceVariantId, fixedLocationId } = waitlistOpeningSelection(opening)
  if (proposed) {
    const { practiceId, primaryServiceVariantId: exactVariantId, requestedCategoryId } = opening.entry
    if (exactVariantId) {
      if (primaryServiceVariantId !== exactVariantId) return null
    } else {
      if (!requestedCategoryId) return null
      // A draft must still match the current category. Lock the service against
      // category edits through the hold write and retain already issued offers.
      const categoryMatches = await db.$queryRaw<Array<{ id: string }>>`
        SELECT service.id
        FROM "ServiceType" service
        JOIN "ServiceVariant" variant ON variant."serviceTypeId" = service.id
        WHERE variant.id = ${primaryServiceVariantId} AND service."practiceId" = ${practiceId}
          AND service."categoryId" = ${requestedCategoryId}
        FOR SHARE OF service
      `
      if (!categoryMatches.length) return null
    }
  }
  const held = opening.timedOffer?.reservations ?? proposed
  const result = await evaluateWaitlistOpening(db, opening.entry, primaryServiceVariantId, opening.providerUserId, now, {
    exactOpening: { ...exactOpening, ...heldWaitlistResources(held) }, fixedLocationId,
  })
  if (result && opening.timedOffer && !sameWaitlistReservations(opening.timedOffer.reservations, result.reservations)) return null
  return result
}

/** Staff select a venue, start, and primary provider. Only fitting sequences compete for that start. */
export async function queryStaffWaitlistOpening(
  db: Db, entry: WaitlistEntry & { practice: { id: string; publicLocationLabel: string | null } },
  providerUserId: string, startsAt: Date, now: Date, fixedLocationId?: string,
) {
  const selectedStart = startsAt.toISOString()
  const scope = {
    fixedLocationId,
    release: { startsAt, endsAt: startsAt, matches: (option: Option) =>
      option.startsAt === selectedStart && fitsEntry(entry, option, entry.practice) },
  }
  if (entry.primaryServiceVariantId) {
    return evaluateWaitlistOpening(db, entry, entry.primaryServiceVariantId, providerUserId, now, scope)
  }
  if (!entry.requestedCategoryId) return null
  const policy = await db.bookingPolicy.findUnique({
    where: { practiceId: entry.practiceId }, select: { waitlistCategoryRanking: true },
  })
  if (!policy?.waitlistCategoryRanking) return null

  const variants = await publishedCategoryWaitlistVariants(db, entry.practiceId, [entry.requestedCategoryId])
  const eligible = []
  for (const variant of variants) {
    const opening = await evaluateWaitlistOpening(db, entry, variant.id, providerUserId, now, scope)
    if (opening) eligible.push({ ...categoryMatch(variant, opening.option), opening })
  }
  return selectCategoryWaitlistMatch(eligible, policy.waitlistCategoryRanking, entry)?.opening ?? null
}

export async function resolveWaitlistOpening(db: Db, notice: Notice, now = new Date()) {
  if (notice.withdrawnAt || notice.claimedBookingGroupId || (notice.timedOffer && (notice.timedOffer.declinedAt || notice.timedOffer.expiresAt <= now))) return null
  return (await queryWaitlistOpening(db, notice, now))?.option ?? null
}

/** Snapshot the occupied provider and room intervals while the cancellation still holds its scheduling locks. */
export async function captureWaitlistCancellationRelease(tx: Db, eventIds: string[], now = new Date()) {
  if (!eventIds.length) return []
  const events = await tx.calendarEvent.findMany({
    where: {
      id: { in: eventIds }, kind: "APPOINTMENT", blocksAvailability: true,
      status: { in: ["REQUESTED", "CONFIRMED"] }, endsAt: { gt: now },
      appointment: {
        departures: { none: { state: "TRANSFERRED" } },
        NOT: { bookingGroup: { prepayment: elapsedBookingPrepaymentWhere(now) } },
      },
    },
    select: {
      id: true, practiceId: true, ownerUserId: true, startsAt: true, endsAt: true,
      appointment: { select: { practiceClientId: true } },
      resourceBookings: { select: { resourceId: true, startsAt: true, endsAt: true } },
    },
    orderBy: { id: "asc" },
  })
  return events.map((event) => ({
    id: event.id, practiceId: event.practiceId, ownerUserId: event.ownerUserId,
    ...serializedInterval(event), practiceClientId: event.appointment?.practiceClientId ?? null,
    resourceBookings: event.resourceBookings.map((resource) => ({
      resourceId: resource.resourceId, ...serializedInterval(resource),
    })),
  }))
}

/** Snapshot a blocking Calendar event whose cancellation or move releases its former reservation. */
export async function captureWaitlistCalendarBlockRelease(tx: Db, eventId: string, now = new Date()) {
  const event = await tx.calendarEvent.findFirst({
    where: {
      id: eventId, kind: { in: ["PERSONAL", "CLASS"] }, blocksAvailability: true,
      status: { in: ["ACTIVE", "CONFIRMED", "REQUESTED"] }, endsAt: { gt: now },
    },
    select: {
      id: true, practiceId: true, ownerUserId: true, startsAt: true, endsAt: true,
      resourceBookings: { select: { resourceId: true, startsAt: true, endsAt: true } },
    },
  })
  return event ? [{
    id: event.id, practiceId: event.practiceId, ownerUserId: event.ownerUserId,
    ...serializedInterval(event), practiceClientId: null,
    resourceBookings: event.resourceBookings.map((resource) => ({
      resourceId: resource.resourceId, ...serializedInterval(resource),
    })),
  }] : []
}

function serializedInterval(interval: { startsAt: Date; endsAt: Date }) {
  return { startsAt: interval.startsAt.toISOString(), endsAt: interval.endsAt.toISOString() }
}

type ReleasedEvents = Awaited<ReturnType<typeof captureWaitlistCancellationRelease>>
export type WaitlistWorkingHoursRelease = {
  id: string
  practiceId: string
  ownerUserId: string
  startsAt: string
  endsAt: string
  practiceClientId: null
  resourceBookings: []
  previousHours: { date: string; timeZone: string; intervals: { startMinute: number; endMinute: number }[] }
}
type ReleasedCapacity = (ReleasedEvents[number] | WaitlistWorkingHoursRelease)[]

/** Check whether a currently available sequence needs provider time opened by this edit. */
function wasOutsidePreviousHours(item: Option["items"][number], event: WaitlistWorkingHoursRelease, fixedVenue: boolean) {
  const startsAt = new Date(item.startsAt)
  const occupiedStart = new Date(item.occupiedStartsAt)
  const occupiedEnd = new Date(item.occupiedEndsAt)
  const { previousHours: previous } = event
  if (fixedVenue) {
    // The venue supplies the grid. Compare prior provider coverage only on
    // the edited practice date, including the part of an overnight booking.
    const editedStart = new Date(Math.max(+occupiedStart, Date.parse(event.startsAt)))
    const editedEnd = new Date(Math.min(+occupiedEnd, Date.parse(event.endsAt)))
    if (editedStart >= editedEnd) return false
    const wasAvailable = availabilityInTimeZone(previous.timeZone, (date) => date === previous.date ? previous.intervals : [])
    return !wasAvailable(editedStart, editedEnd)
  }
  // Without a venue, the provider's previous hours also supplied the grid.
  const { date, minute } = calendarDateParts(item.sortOrder > 0 ? occupiedStart : startsAt, previous.timeZone)
  if (date !== previous.date) return false
  const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay()
  return !buildAvailabilitySlots({
    date, timeZone: previous.timeZone,
    serviceDurationMinutes: (+occupiedEnd - +occupiedStart) / 60_000,
    bufferBeforeMinutes: (+startsAt - +occupiedStart) / 60_000,
    rules: previous.intervals.map((interval) => ({ ...interval, dayOfWeek })),
    now: new Date(0),
    includeRepeatedWallTime: true,
    ...(item.sortOrder > 0 ? { occupiedCandidate: { startsAt: occupiedStart, minute } } : {}),
  }).some((slot) => +slot.startsAt === +startsAt)
}

function overlaps(startsAt: string, endsAt: string, interval: { startsAt: string; endsAt: string }) {
  return startsAt < interval.endsAt && interval.startsAt < endsAt
}

function usesReleasedCapacity(option: Option, events: ReleasedCapacity) {
  return option.items.some((item) => events.some((event) => {
    if ("previousHours" in event) {
      return event.ownerUserId === item.providerUserId && wasOutsidePreviousHours(item, event, Boolean(option.fixedLocationId))
    }
    return (event.ownerUserId === item.providerUserId && overlaps(item.occupiedStartsAt, item.occupiedEndsAt, event))
      || event.resourceBookings.some((resource) => item.resourceBookings
        ? item.resourceBookings.some((booking) => booking.resourceId === resource.resourceId
          && overlaps(booking.startsAt.toISOString(), booking.endsAt.toISOString(), resource))
        : item.resourceIds.includes(resource.resourceId) && overlaps(item.occupiedStartsAt, item.occupiedEndsAt, resource))
  }))
}

function categoryMatch(
  variant: { id: string; durationMinutes: number; priceCents: number | null; currency: string },
  option: Option,
  legacyLocationId = "",
) {
  return {
    variantId: variant.id, durationMinutes: variant.durationMinutes, startsAt: option.startsAt,
    providerId: option.items[0].providerUserId,
    locationId: option.fixedLocationId ?? legacyLocationId,
    price: variant.priceCents === null ? null : { cents: variant.priceCents, currency: variant.currency.toUpperCase() },
  }
}

async function findOpening(
  tx: Db,
  entry: WaitlistEntry,
  primaryServiceVariantId: string,
  released: ReleasedCapacity,
  practice: { id: string; publicLocationLabel: string | null; fixedLocations: { id: string }[]; bookingPolicy: { anyProviderEnabled: boolean } | null },
  providerIds: string[],
  now: Date,
) {
  const viewerUserId = entry.practiceClient.userId
  const access = await appointmentPilotBookingAccess(tx, practice.id, viewerUserId)
  if (access === "denied") return null
  const providerChoices = entry.providerPreference === "REQUIRED"
    ? [entry.preferredProviderId].filter((id): id is string => Boolean(id))
    : practice.bookingPolicy?.anyProviderEnabled === false ? providerIds : [""]
  const startsAt = new Date(Math.min(...released.map((event) => Date.parse(event.startsAt))))
  const endsAt = new Date(Math.max(...released.map((event) => Date.parse(event.endsAt))))
  const match = (option: Option) => fitsEntry(entry, option, practice)
    && usesReleasedCapacity(option, released)
  const options: Option[] = []
  const locations = waitlistLocationChoices(entry, practice)
  for (const [locationId, preferredProviderId] of locations.flatMap((id) => providerChoices.map((provider) => [id, provider] as const))) {
    try {
      const context = await publicBookingSequenceOptions({
        practiceId: practice.id, primaryServiceVariantId, addOnServiceVariantIds: entry.addOnServiceVariantIds,
        requestedPressureLevel: entry.requestedPressureLevel, preferredProviderId, viewerUserId, fixedLocationId: locationId ?? undefined,
        now, maxOptions: Number.MAX_SAFE_INTEGER, db: tx, draftPreview: access === "private",
        verifiedPracticeClientId: entry.practiceClientId,
        release: { startsAt, endsAt, matches: match },
      })
      const paid = requiresOnlineBookingPayment(context.practice.bookingPaymentMode)
      if (paid && !canStartStripeAppointmentPayment("buyer", viewerUserId, practice.id)) continue
      options.push(...context.options.filter((option) => (
        !paid || prepaymentDeadline(new Date(option.items[0].occupiedStartsAt), now)
      )))
    } catch (error) {
      if (error instanceof PublicBookingCatalogUnavailableError) continue
      throw error
    }
  }
  const locationMatch = (option: Option) => waitlistLocationId(option.fixedLocationId, practice) === entry.preferredLocationId
  const providerMatch = (option: Option) => option.items[0].providerUserId === entry.preferredProviderId
  const startMatch = (option: Option) => option.startsAt === entry.preferredStartsAt?.toISOString()
  return options.sort((left, right) => (
    Number(locationMatch(right)) - Number(locationMatch(left))
    || Number(providerMatch(right)) - Number(providerMatch(left))
    || Number(startMatch(right)) - Number(startMatch(left))
    || left.startsAt.localeCompare(right.startsAt)
  ))[0] ?? null
}

type RetiredWaitlistOpening = {
  startsAt: Date
  providerUserId: string
  fixedLocationId: string | null
  timedOffer: { reservations: WaitlistReservation[] }
}

/** Reoffer the original held footprint, even when an eligible variant has a different price. */
async function findSameWaitlistOpening(
  tx: Db, entry: WaitlistEntry, variantId: string, prior: RetiredWaitlistOpening, now: Date,
  practice: { id: string; publicLocationLabel: string | null; fixedLocations: { id: string }[] },
) {
  if (!waitlistLocationChoices(entry, practice).includes(prior.fixedLocationId)) return null
  const { startsAt, providerUserId, fixedLocationId, timedOffer: { reservations } } = prior
  const result = await evaluateWaitlistOpening(tx, entry, variantId, providerUserId, now, {
    fixedLocationId: fixedLocationId ?? undefined,
    release: {
      startsAt, endsAt: startsAt, ...heldWaitlistResources(reservations),
      matches: (option) => option.startsAt === startsAt.toISOString()
        && option.items[0].providerUserId === providerUserId && (option.fixedLocationId ?? null) === fixedLocationId
        && fitsEntry(entry, option, practice) && sameWaitlistReservations(reservations, reservationsForWaitlistOption(option)),
    },
  })
  return result?.option ?? null
}

/** Use the stored Calendar event identity for a cancellation that can happen once. */
export async function queueWaitlistCancellationRelease(tx: Db, released: ReleasedEvents) {
  return queueWaitlistCapacityRelease(tx, released[0]?.id, released)
}

/** Record capacity under the mutation's identity so replays reuse the existing delivery fence. */
export async function queueWaitlistCapacityRelease(tx: Db, sourceId: string | undefined, released: ReleasedCapacity, now = new Date()) {
  const source = released[0]
  if (!sourceId || !source?.practiceId || released.some((event) => event.practiceId !== source.practiceId)) return null
  const policy = await tx.bookingPolicy.findUnique({ where: { practiceId: source.practiceId }, select: { waitlistStaffOnly: true } })
  if (policy?.waitlistStaffOnly) return null
  const entry = await tx.bookingWaitlistEntry.findFirst({
    where: { ...openWaitlistEntryWhere(now), practiceId: source.practiceId, AND: [waitlistHasServiceSelection] },
    select: { id: true },
  })
  if (!entry) return null
  const expiresAt = new Date(Math.max(...released.map((event) => Date.parse(event.endsAt))))
  await tx.bookingWaitlistCancellationRelease.createMany({
    data: { id: sourceId, practiceId: source.practiceId, reservations: released, expiresAt, createdAt: now },
    skipDuplicates: true,
  })
  return sourceId
}

/** Builds one notice per eligible recipient from the server-generated reservation snapshot. */
export async function matchWaitlistCancellationRelease(
  tx: Db,
  release: { id: string; practiceId: string; reservations: Prisma.JsonValue; createdAt: Date; currentOfferNoticeId: string | null },
  now = new Date(),
) {
  const { practiceId } = release
  const released = release.reservations as ReleasedCapacity
  const practice = await tx.practice.findUnique({
    where: { id: practiceId },
    select: {
      id: true, publicLocationLabel: true,
      fixedLocations: { where: { published: true }, select: { id: true }, orderBy: { id: "asc" } },
      bookingPolicy: { select: { anyProviderEnabled: true, waitlistTimedOffers: true, waitlistStaffOnly: true, waitlistTimedPriority: true, waitlistCategoryRanking: true } },
      memberships: { where: { role: { in: ["OWNER", "THERAPIST"] } }, select: { userId: true }, orderBy: { userId: "asc" } },
    },
  })
  const mode = waitlistReleaseMode(practice?.bookingPolicy)
  const result = { mode, timedCandidates: [] as WaitlistTimedCandidate[], notices: [] as NoticeDraft[] }
  const timed = mode === "TIMED"
  if (!practice || mode === "STAFF_ONLY" || (!timed && release.currentOfferNoticeId)) return result
  const { timedCandidates, notices } = result
  const entries = await tx.bookingWaitlistEntry.findMany({
    where: { ...openWaitlistEntryWhere(now), practiceId, createdAt: { lte: release.createdAt }, AND: [waitlistHasServiceSelection] },
    include: noticeInclude.entry.include,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })
  if (!entries.length || !await hasPracticeClientScheduling(tx, practiceId)) return result

  const categoryRanking = practice.bookingPolicy?.waitlistCategoryRanking
  const categoryIds = [...new Set(entries.flatMap(({ requestedCategoryId }) => requestedCategoryId ? [requestedCategoryId] : []))]
  const [variants, categoryVariants, priorNotices, retired] = await Promise.all([
    tx.serviceVariant.findMany({
      where: { id: { in: [...new Set(entries.flatMap((entry) => [
        ...(entry.primaryServiceVariantId ? [entry.primaryServiceVariantId] : []), ...entry.addOnServiceVariantIds,
      ]))] },
        serviceType: { practiceId } },
      select: { id: true, priceCents: true, currency: true },
    }),
    categoryRanking && categoryIds.length ? publishedCategoryWaitlistVariants(tx, practiceId, categoryIds) : [],
    release.currentOfferNoticeId ? tx.bookingWaitlistOpeningNotice.findMany({
      where: { releaseEventId: release.id },
      select: { recipientEmail: true, recipientSmsPhone: true, timedOffer: { select: { recipientUserId: true } } },
    }) : [],
    release.currentOfferNoticeId ? tx.bookingWaitlistOpeningNotice.findFirst({
      where: {
        id: release.currentOfferNoticeId, releaseEventId: release.id, entry: { practiceId },
        withdrawnAt: null, claimedBookingGroupId: null,
        timedOffer: { claimedAt: null, OR: [{ expiresAt: { lte: now } }, { declinedAt: { not: null } }] },
      },
      select: { startsAt: true, providerUserId: true, fixedLocationId: true,
        timedOffer: { select: { reservations: { orderBy: { sortOrder: "asc" } } } } },
    }) : null,
  ])
  const priorOpening = retired?.timedOffer ? { ...retired, timedOffer: retired.timedOffer } : null
  if (release.currentOfferNoticeId && !priorOpening) return result
  const pricesByVariant = new Map([...variants, ...categoryVariants].map(({ id, priceCents, currency }) => [
    id, priceCents === null ? null : { cents: priceCents, currency: currency.toUpperCase() },
  ]))
  const recipients = new Set(priorNotices.map(({ recipientEmail }) => recipientEmail))
  const smsRecipients = new Set(priorNotices.map(({ recipientSmsPhone }) => recipientSmsPhone))
  // Reservation checks active offers while it locks the exact opening. A disjoint hold may end before the next sweep.
  const priorUsers = new Set(priorNotices.map(({ timedOffer }) => timedOffer?.recipientUserId))
  const cancelledClients = new Set(released.map((event) => event.practiceClientId))
  const providerIds = practice.memberships.map(({ userId }) => userId)
  for (const entry of entries) {
    const recipientEmail = noticeEmail(entry.practiceClient)
    const recipientUserId = entry.practiceClient.userId
    if (!recipientEmail || recipients.has(recipientEmail) || cancelledClients.has(entry.practiceClientId)
      || (timed && ((recipientUserId && priorUsers.has(recipientUserId))
        || (entry.createdById && entry.createdById !== recipientUserId)))) continue
    // SMS is an independent channel; the stored email still identifies the account or guest opening.
    const phone = entry.smsConsentPhone
    const recipientSmsPhone = phone && entry.smsConsentedAt && !entry.smsWithdrawnAt
      && !smsRecipients.has(phone) && acceptsWaitlistSmsNumber(phone) ? phone : null
    const emailSelected = entry.emailNotices
    if (!emailSelected && !recipientSmsPhone) continue
    const findVariantOpening = (variantId: string) => priorOpening
      ? findSameWaitlistOpening(tx, entry, variantId, priorOpening, now, practice)
      : findOpening(tx, entry, variantId, released, practice, providerIds, now)
    let option = entry.primaryServiceVariantId ? await findVariantOpening(entry.primaryServiceVariantId) : null
    if (entry.requestedCategoryId && categoryRanking) {
      const eligible = []
      for (const variant of categoryVariants) {
        if (variant.serviceType.categoryId !== entry.requestedCategoryId) continue
        const opening = await findVariantOpening(variant.id)
        if (opening) eligible.push({ ...categoryMatch(variant, opening, waitlistLocationId(null, practice)), opening })
      }
      option = selectCategoryWaitlistMatch(eligible, categoryRanking, entry)?.opening ?? null
    }
    if (!option) continue
    const primaryServiceVariantId = option.items[0].serviceVariantId
    const notice = { id: randomUUID(), releaseEventId: release.id, entryId: entry.id,
      recipientEmail, emailSelected, recipientSmsPhone, startsAt: new Date(option.startsAt),
      optionKey: sequenceOptionKey(option), providerUserId: option.items[0].providerUserId, primaryServiceVariantId,
      fixedLocationId: option.fixedLocationId ?? null }
    if (timed) {
      timedCandidates.push({
        notice,
        recipientUserId,
        reservations: reservationsForWaitlistOption(option),
        price: pricesByVariant.get(primaryServiceVariantId) ?? null,
      })
    } else {
      recipients.add(recipientEmail)
      if (recipientSmsPhone) smsRecipients.add(recipientSmsPhone)
      notices.push(notice)
    }
  }

  // A stable sort breaks equal prices by the existing longest-waiting order
  // (entry creation, then ID). Comparing mixed or missing amounts would make
  // the result dependent on arbitrary currency order.
  const currency = timedCandidates[0]?.price?.currency
  if (practice.bookingPolicy?.waitlistTimedPriority === "HIGHEST_SERVICE_PRICE"
    && currency && timedCandidates.every(({ price }) => price?.currency === currency)) {
    timedCandidates.sort((left, right) => right.price!.cents - left.price!.cents)
  }
  return result
}
