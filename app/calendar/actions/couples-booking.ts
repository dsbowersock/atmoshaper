import "server-only"

import { createHash, randomUUID } from "node:crypto"
import { Prisma } from "@prisma/client"
import { normalizeEmail } from "@/lib/auth-security"
import { attendeeBookingAllowed, type BookingAttendee } from "@/lib/booking-attendee"
import { isServiceProviderEligible } from "@/lib/service-catalog"
import { isPublicBookingProvider } from "@/lib/booking-policy"
import { canChangeCalendarLocation } from "@/lib/calendar-location-permissions"
import { couplesBookingChangeable } from "@/lib/calendar-workspace"
import { fixedLocationAvailability, fixedLocationHours } from "@/lib/fixed-practice-locations"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { lockBookingPrepayment } from "@/lib/practice-payments/booking-prepayment-service"
import { canAccessAppointmentPilotRecord } from "@/lib/practice-payments/pilot-access"
import { prisma } from "@/lib/prisma"
import { captureWaitlistCancellationRelease, queueWaitlistCapacityRelease } from "@/lib/booking-waitlist-openings"
import {
  assertCalendarLocationChange, assertCanManageTherapistSchedule, getCalendarLocationAccess, lockCalendarOperatorAccess, STAFF_ROLES,
} from "./access"
import { writeCalendarAuditAndNotifications } from "./audit"
import {
  assertNoCalendarEventConflict, assertNoResourceConflict, assertProviderAvailability, lockAppointmentSchedulingBusySources,
  lockAppointmentSchedulingRows, sweepAppointmentSchedulingPrepayments,
} from "./availability"
import { assertProviderBookingPolicyLimits } from "./public-booking"

const pairInclude = {
  event: { include: { resourceBookings: true } },
  departures: { where: { state: { notIn: ["RESOLVED", "CANCELLED"] } }, select: { id: true }, take: 1 },
  therapist: { select: { name: true } },
  serviceVariant: { select: { eligibleProviderIds: true } },
  serviceType: { select: { name: true, eligibleProviderIds: true } },
  practiceClient: { select: { practiceId: true, displayName: true, userId: true, user: { select: { email: true } } } },
} satisfies Prisma.AppointmentInclude

type CoupledAppointment = Prisma.AppointmentGetPayload<{ include: typeof pairInclude }>
type Db = Prisma.TransactionClient
type Change = { attendee: BookingAttendee | null } | { therapistId: string }

export class CouplesBookingChangeError extends Error {}

/** Verify the linked reservation before using either member as a scheduling exclusion. */
async function loadCouplesAppointment(db: Db, eventId: string, practiceId: string) {
  const group = await db.bookingGroup.findFirst({
    where: { practiceId, couplesBooking: true, appointments: { some: { eventId, practiceId } } },
    include: {
      prepayment: { select: { state: true } },
      practice: { select: { slug: true, timezone: true, bookingPolicy: true } },
      appointments: { include: pairInclude, orderBy: { bookingGroupOrder: "asc" }, take: 3 },
    },
  })
  const [lead, companion] = group?.appointments ?? []
  const now = new Date()
  const roomId = lead?.event.resourceBookings[0]?.resourceId
  if (!group || !lead || !companion || !roomId || group.appointments.length !== 2
    || lead.bookingGroupOrder !== 0 || companion.bookingGroupOrder !== 1
    || lead.therapistId === companion.therapistId || lead.fixedLocationId !== companion.fixedLocationId
    || lead.serviceTypeId !== companion.serviceTypeId || lead.serviceVariantId !== companion.serviceVariantId
    || +lead.startsAt !== +companion.startsAt || +lead.endsAt !== +companion.endsAt
    || +lead.event.startsAt !== +companion.event.startsAt || +lead.event.endsAt !== +companion.event.endsAt
    || !couplesBookingChangeable(group.status, group.prepayment?.state, lead.event.startsAt, now)) return null

  const rows: [CoupledAppointment, CoupledAppointment] = [lead, companion]
  if (rows.some((row) => row.practiceId !== practiceId || row.practiceClientId !== group.practiceClientId
    || row.practiceClient.practiceId !== practiceId || !row.practiceClient.userId
    || row.event.practiceId !== practiceId || row.event.kind !== "APPOINTMENT" || row.event.ownerUserId !== row.therapistId
    || row.status !== group.status || row.event.status !== group.status || !row.event.blocksAvailability
    || row.event.resourceBookings.length !== 1 || row.event.resourceBookings[0].resourceId !== roomId
    || +row.event.resourceBookings[0].startsAt !== +row.event.startsAt || +row.event.resourceBookings[0].endsAt !== +row.event.endsAt
    || row.departures.length || row.checkedInAt || row.serviceStartedAt || row.mobileVisitAddress)) return null

  const [selected, other] = lead.eventId === eventId ? [lead, companion] : [companion, lead]
  const revision = createHash("sha256").update(JSON.stringify(rows.map((row) =>
    [row.id, row.updatedAt, row.event.updatedAt]))).digest("hex")
  return { group, rows, roomId, selected, other, revision }
}

function canEditSelectedAppointment(role: string | undefined, actorId: string, therapistId: string) {
  return role && STAFF_ROLES.some((allowed) => allowed === role) && (role !== "THERAPIST" || actorId === therapistId)
}

/** Render one selected appointment only after verifying scope at its saved location. */
export async function readCouplesBookingChange(practiceId: string, eventId: string, actorId: string) {
  if (!canAccessAppointmentPilotRecord("owner", actorId, practiceId)) return null

  const access = await getCalendarLocationAccess(prisma, practiceId, actorId)
  const pair = access.role && await loadCouplesAppointment(prisma, eventId, practiceId)
  if (!pair || !canEditSelectedAppointment(access.role, actorId, pair.selected.therapistId)
    || !canChangeCalendarLocation(access, pair.selected.fixedLocationId)) return null

  const { selected, other, revision } = pair
  const choices = access.role === "THERAPIST" ? [] : await prisma.practiceMembership.findMany({
    where: { practiceId, role: { in: ["OWNER", "THERAPIST"] }, userId: { notIn: [selected.therapistId, other.therapistId] } },
    orderBy: { user: { name: "asc" } },
    select: { userId: true, user: { select: { name: true } } },
  })
  return {
    revision,
    attendeeKind: selected.attendeeKind,
    attendeeName: selected.attendeeName,
    attendeeEmail: selected.attendeeEmail,
    attendeeLabel: selected.attendeeName ?? selected.practiceClient.displayName ?? "Purchaser",
    canSelectPurchaser: Boolean(other.attendeeKind),
    therapistLabel: selected.therapist.name ?? "Assigned therapist",
    therapistChoices: choices.filter(({ userId }) =>
      isServiceProviderEligible(userId, selected.serviceType.eligibleProviderIds, selected.serviceVariant?.eligibleProviderIds))
      .map(({ userId, user }) => ({ id: userId, label: user.name ?? "Therapist" })),
    serviceName: selected.serviceName ?? selected.serviceType.name,
    startsAt: selected.startsAt,
    timeZone: selected.bookingTimezone ?? selected.event.timezone,
  }
}

/** Reuse the original room and intervals when validating the post-change pair. */
async function validateCouplesStaffing(
  tx: Db, pair: NonNullable<Awaited<ReturnType<typeof loadCouplesAppointment>>>, change: Change,
) {
  const { group, rows, roomId, selected, other } = pair
  const practiceId = group.practiceId
  const { startsAt, endsAt } = selected.event
  const therapistId = "therapistId" in change ? change.therapistId : selected.therapistId
  const providerIds = [therapistId, other.therapistId]
  const policy = group.practice.bookingPolicy
  const resourceIds = [roomId]
  const venueId = selected.fixedLocationId

  if (!await tx.calendarResource.findFirst({ where: { id: roomId, practiceId, active: true }, select: { id: true } })) {
    throw new CouplesBookingChangeError("The shared room is no longer available.")
  }
  if (venueId) {
    const venue = await tx.practiceFixedLocation.findFirst({ where: { id: venueId, practiceId, published: true } })
    if (!venue || !fixedLocationAvailability({ ...venue, weeklyHours: fixedLocationHours(venue.weeklyHours) })(startsAt, endsAt)) {
      throw new CouplesBookingChangeError("The booked location is unavailable for the full reservation.")
    }
  }

  const providerPolicies = await tx.providerBookingPolicy.findMany({ where: { practiceId, providerUserId: { in: providerIds } } })
  const providers = providerIds.map((userId) => ({ ...providerPolicies.find(({ providerUserId }) => providerUserId === userId), userId }))
  const attendees = ["attendee" in change ? change.attendee : selected.attendeeKind, other.attendeeKind]
  if (attendees.some(Boolean) && !attendeeBookingAllowed(selected.practiceClient.userId, policy, providers.map((provider) =>
    ({ requireClientAccount: provider.requireClientAccount ?? false })))) {
    throw new CouplesBookingChangeError("Current booking policies require the attendee to book for themselves.")
  }

  for (const [index, row] of [selected, other].entries()) {
    const provider = providers[index]
    if (!isPublicBookingProvider(policy?.publicRosterConfigured ?? false, provider)
      || !isServiceProviderEligible(provider.userId, row.serviceType.eligibleProviderIds, row.serviceVariant?.eligibleProviderIds)) {
      throw new CouplesBookingChangeError("A therapist is no longer eligible for this service.")
    }
    await assertProviderBookingPolicyLimits({
      tx, practiceId, policy: policy ?? {}, provider, startsAt, endsAt,
      requestedPressureLevel: row.requestedPressureLevel ?? group.requestedPressureLevel, massageCapacityMinutes: row.massageCapacityMinutes,
      timeZone: group.practice.timezone, excludeAppointmentId: row.id,
    })
    await assertProviderAvailability({ db: tx, practiceId, therapistId: provider.userId, startsAt, endsAt,
      timezone: group.practice.timezone, spanLocalDays: Boolean(venueId) })
    await assertNoCalendarEventConflict({ db: tx, ownerUserId: provider.userId, startsAt, endsAt, excludeEventId: row.eventId })
  }
  await assertNoResourceConflict({ db: tx, resourceIds, startsAt, endsAt, excludeEventIds: rows.map(({ eventId }) => eventId) })
}

/** Change one appointment atomically, keeping both room rows and the purchaser's original financial terms. */
export async function changeCouplesBooking({ practiceId, eventId, actorId, revision, change }: {
  practiceId: string; eventId: string; actorId: string; revision: string; change: Change
}) {
  const unavailable = () => new CouplesBookingChangeError("This couples booking is unavailable for changes.")
  if (!canAccessAppointmentPilotRecord("owner", actorId, practiceId)) throw unavailable()
  return prisma.$transaction(async (tx) => {
    const initialAccess = await getCalendarLocationAccess(tx, practiceId, actorId)
    if (!initialAccess.role) throw unavailable()
    const snapshot = await loadCouplesAppointment(tx, eventId, practiceId)
    if (!snapshot || !canEditSelectedAppointment(initialAccess.role, actorId, snapshot.selected.therapistId)
      || !canChangeCalendarLocation(initialAccess, snapshot.selected.fixedLocationId)) throw unavailable()

    const formerTherapistId = snapshot.selected.therapistId
    const therapistId = "therapistId" in change ? change.therapistId : formerTherapistId
    if (therapistId === snapshot.other.therapistId) throw new CouplesBookingChangeError("Choose a different therapist from the other appointment.")
    const { startsAt, endsAt } = snapshot.selected.event
    const resourceIds = [snapshot.roomId]
    const providerIds = [...new Set([...snapshot.rows.map((row) => row.therapistId), therapistId])].sort()
    const reservations = providerIds.map((id) => ({ therapistId: id, resourceIds, startsAt, endsAt }))
    const eventIds = snapshot.rows.map((row) => row.eventId)

    await lockPractitionerCalendar(tx, providerIds)
    const member = await lockCalendarOperatorAccess(tx, practiceId, actorId, STAFF_ROLES)
    assertCanManageTherapistSchedule(member.role, actorId, formerTherapistId)
    assertCanManageTherapistSchedule(member.role, actorId, therapistId)
    await sweepAppointmentSchedulingPrepayments(tx, reservations)
    await lockBookingPrepayment(tx, snapshot.group.id)
    await tx.$queryRaw`SELECT id FROM "ServiceType" WHERE id = ${snapshot.selected.serviceTypeId} FOR SHARE`
    await lockAppointmentSchedulingBusySources(tx, providerIds)
    // A departed therapist can be replaced, but both resulting providers must be current members.
    for (const reservation of reservations) {
      await lockAppointmentSchedulingRows(tx, {
        ...reservation, practiceId, eventIds, practitionerLocked: true, sequenceLocksHeld: true,
        requirePracticeTherapist: [therapistId, snapshot.other.therapistId].includes(reservation.therapistId),
      })
    }
    await tx.$queryRaw(Prisma.sql`
      SELECT id FROM "Appointment" WHERE id IN (${Prisma.join(snapshot.rows.map(({ id }) => id))}) ORDER BY id FOR UPDATE
    `)

    const pair = await loadCouplesAppointment(tx, eventId, practiceId)
    if (!pair || pair.revision !== revision || pair.revision !== snapshot.revision
      || pair.roomId !== snapshot.roomId || pair.group.id !== snapshot.group.id) {
      throw new CouplesBookingChangeError("This couples booking changed. Reload Calendar and try again.")
    }
    await assertCalendarLocationChange(tx, practiceId, actorId, ...pair.rows.map((row) => row.fixedLocationId))
    const { selected, other } = pair
    const attendee = "attendee" in change ? change.attendee : undefined
    if (attendee === null && !other.attendeeKind) throw new CouplesBookingChangeError("The purchaser is already the other attendee.")
    if (attendee?.attendeeEmail && [selected.practiceClient.user?.email, other.attendeeEmail].some((email) =>
      normalizeEmail(email) === attendee.attendeeEmail)) throw new CouplesBookingChangeError("Use a separate attendance email for this guest.")
    if (attendee === undefined ? therapistId === formerTherapistId
      : (attendee?.attendeeKind ?? null) === selected.attendeeKind && (attendee?.attendeeName ?? null) === selected.attendeeName
        && (attendee?.attendeeEmail ?? null) === selected.attendeeEmail) {
      throw new CouplesBookingChangeError("Choose a different attendee or therapist.")
    }
    await validateCouplesStaffing(tx, pair, change)

    const now = new Date(Math.max(Date.now(), +selected.updatedAt + 1, +selected.event.updatedAt + 1))
    const changedTherapist = therapistId !== formerTherapistId
    const released = changedTherapist ? await captureWaitlistCancellationRelease(tx, [eventId], now) : []
    // The scheduled revision also fences a check-in form opened for the previous attendee.
    await tx.calendarEvent.update({ where: { id: eventId }, data: { ownerUserId: therapistId, updatedAt: now } })
    await tx.appointment.update({
      where: { id: selected.id },
      data: {
        therapistId, updatedAt: now, couplesChangedAt: now,
        ...(attendee !== undefined && { attendeeKind: attendee?.attendeeKind ?? null, attendeeName: attendee?.attendeeName ?? null,
          attendeeEmail: attendee?.attendeeEmail ?? null, attendeeRevision: now, clientConfirmedAt: null }),
      },
    })
    await writeCalendarAuditAndNotifications(tx, {
      practiceId, eventId, actorUserId: actorId,
      action: changedTherapist ? "calendar.appointment.couples_therapist_change" : "calendar.appointment.couples_attendee_change",
      recipientUserIds: [selected.practiceClient.userId, formerTherapistId, therapistId].filter((id): id is string => Boolean(id)),
      payload: { appointmentId: selected.id, title: "Couples visit", startsAt: selected.startsAt.toISOString(), status: selected.status },
    })
    return {
      previousOwnerId: changedTherapist ? formerTherapistId : null,
      practiceSlug: pair.group.practice.slug,
      releaseId: released.length ? await queueWaitlistCapacityRelease(tx, `couples-provider:${randomUUID()}`, released) : null,
    }
  })
}
