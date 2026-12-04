"use server"

import { revalidatePath } from "next/cache"
import { getCurrentSession } from "@/auth"
import { classAttendanceWindow, classRosterPath, countClassSeatCommitments, lockClassEnrollment, staffClassScope } from "@/lib/class-booking"
import { allowsCalendarLocation } from "@/lib/calendar-location-permissions"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { ExternalCalendarBusyConflictError } from "@/lib/calendar-sync-conflicts"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { prisma } from "@/lib/prisma"
import { assertCalendarLocationChange, fieldString, lockCalendarOperatorAccess, STAFF_ROLES } from "./access"
import {
  assertNoCalendarEventConflict, assertNoResourceConflict, assertProviderAvailability,
  CalendarReservationConflictError, lockAppointmentSchedulingRows, OutsideProviderAvailabilityError,
} from "./availability"
import type { ClassActionState } from "./class-roster"

const unavailable: ClassActionState = { status: "error", message: "This class capacity override is unavailable." }
const unavailableTime: ClassActionState = { status: "error", message: "The instructor or a required resource is unavailable for this session." }

/** Add one named seat above the published limit while the original reservation is still valid. */
export async function overrideClassCapacity(
  practiceId: string, eventId: string, expectedStart: string, expectedEnd: string,
  _previousState: ClassActionState, formData: FormData,
): Promise<ClassActionState> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId || !await isCalendarDatabaseReady()) return unavailable
  const clientId = fieldString(formData, "clientId")
  const reason = fieldString(formData, "reason")
  // Controlled reasons keep clinical and other sensitive text out of Calendar audit records.
  if (!clientId || !["room-setup-verified", "approved-exception"].includes(reason)) {
    return { status: "error", message: "Choose a participant and an override reason." }
  }
  const where = { eventId, AND: [{ event: { practiceId } }, staffClassScope(userId)] }
  const include = { event: { include: { resourceBookings: true } } } as const

  try {
    const saved = await prisma.$transaction(async (tx): Promise<ClassActionState> => {
      const candidate = await tx.calendarClass.findFirst({ where, include })
      if (!candidate || !candidate.roomResourceId) return unavailable
      const { startsAt, endsAt } = candidate.event
      const resourceIds = [...new Set(candidate.event.resourceBookings.map(({ resourceId }) => resourceId))]

      // Use the shared practitioner-before-practice order and deny before the reservation sweep.
      await lockPractitionerCalendar(tx, [candidate.instructorId])
      await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
      const access = await assertCalendarLocationChange(tx, practiceId, userId, null)
      if (!allowsCalendarLocation(access.overrideCapacity, null)) return unavailable
      if (!resourceIds.includes(candidate.roomResourceId)) return unavailableTime
      await lockAppointmentSchedulingRows(tx, {
        practiceId, therapistId: candidate.instructorId, resourceIds, startsAt, endsAt,
        eventIds: [eventId], practitionerLocked: true, requirePracticeTherapist: true,
      })
      await lockClassEnrollment(tx, candidate.id, practiceId)
      const current = await tx.calendarClass.findFirst({ where, include })
      if (!current || current.id !== candidate.id || current.instructorId !== candidate.instructorId
        || current.roomResourceId !== candidate.roomResourceId || current.enrollmentStatus !== "OPEN") return unavailable
      const { event } = current
      if (event.startsAt.toISOString() !== expectedStart || event.endsAt.toISOString() !== expectedEnd
        || +event.startsAt !== +startsAt || +event.endsAt !== +endsAt
        || event.kind !== "CLASS" || event.status !== "CONFIRMED" || !event.blocksAvailability
        || event.ownerUserId !== current.instructorId || classAttendanceWindow(current).startsAt <= new Date()) return unavailable
      if (event.resourceBookings.length !== resourceIds.length || event.resourceBookings.some((booking) =>
        !resourceIds.includes(booking.resourceId) || booking.startsAt > startsAt || booking.endsAt < endsAt)) return unavailableTime

      const client = await tx.practiceClient.findFirst({ where: { id: clientId, practiceId }, select: { id: true } })
      if (!client) return unavailable
      const existing = await tx.calendarClassEnrollment.findUnique({
        where: { classId_practiceClientId: { classId: current.id, practiceClientId: client.id } }, select: { id: true },
      })
      if (existing) return { status: "saved", message: "This participant already has a seat." }
      const reserved = await countClassSeatCommitments(tx, current.id)
      if (reserved < current.capacity) return { status: "error", message: "A regular seat is available for this session." }
      if (await tx.calendarResource.count({ where: { id: { in: resourceIds }, practiceId, active: true } }) !== resourceIds.length) {
        return unavailableTime
      }
      await assertProviderAvailability({ db: tx, practiceId, therapistId: current.instructorId, startsAt, endsAt, timezone: event.timezone })
      await assertNoCalendarEventConflict({ db: tx, ownerUserId: current.instructorId, startsAt, endsAt, excludeEventId: eventId })
      await assertNoResourceConflict({ db: tx, resourceIds, startsAt, endsAt, excludeEventId: eventId })

      const enrollment = await tx.calendarClassEnrollment.create({
        data: { classId: current.id, practiceClientId: client.id }, select: { id: true },
      })
      // The override satisfies this participant's waitlist entry for this session.
      await tx.calendarClassWaitlistEntry.deleteMany({ where: { classId: current.id, practiceClientId: client.id } })
      await tx.calendarAuditLog.create({ data: {
        practiceId, eventId, actorUserId: userId, action: "CLASS_CAPACITY_OVERRIDDEN",
        metadata: { classId: current.id, enrollmentId: enrollment.id, reason, capacity: current.capacity, reservedAfter: reserved + 1 },
      } })
      return { status: "saved", message: "Additional seat reserved." }
    })
    if (saved.status === "saved") revalidatePath(classRosterPath(eventId))
    return saved
  } catch (error) {
    if (error instanceof CalendarReservationConflictError || error instanceof OutsideProviderAvailabilityError
      || error instanceof ExternalCalendarBusyConflictError) return unavailableTime
    return unavailable
  }
}
