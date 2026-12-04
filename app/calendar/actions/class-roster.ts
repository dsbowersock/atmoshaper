"use server"

import { revalidatePath } from "next/cache"
import { unstable_rethrow } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { CLASS_ATTENDANCE_LABELS, classAttendanceWindow, classRosterPath, countClassSeatCommitments, isPublicClassInstructor, lockClassEnrollment, publicClassWhere, staffClassScope } from "@/lib/class-booking"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { ExternalCalendarBusyConflictError } from "@/lib/calendar-sync-conflicts"
import { appointmentPilotBookingAccess } from "@/lib/practice-payments/pilot-access"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { prisma } from "@/lib/prisma"
import { assertCalendarLocationChange, fieldString, lockCalendarOperatorAccess, STAFF_ROLES } from "./access"
import { CalendarReservationConflictError, OutsideProviderAvailabilityError } from "./availability"
import { CalendarRescheduleError, rescheduleCalendarEvent } from "./reschedule"
import type { CalendarClassAttendance } from "@prisma/client"

export type ClassActionState = { status: "idle" | "reserved" | "full" | "saved" | "error"; message?: string }

const unavailable: ClassActionState = { status: "error", message: "This class is unavailable." }

/** Move only the rendered occurrence using the ordinary Calendar reservation checks. */
export async function moveClassSession(
  eventId: string, expectedStartsAt: string, expectedEndsAt: string, _previousState: ClassActionState, formData: FormData,
): Promise<ClassActionState> {
  try {
    await rescheduleCalendarEvent(
      { eventId, startsAt: fieldString(formData, "startsAt") },
      { expectedStartsAt, expectedEndsAt },
    )
    return { status: "saved", message: "Session time updated." }
  } catch (error) {
    unstable_rethrow(error)
    if (error instanceof CalendarRescheduleError || error instanceof CalendarReservationConflictError
      || error instanceof OutsideProviderAvailabilityError || error instanceof ExternalCalendarBusyConflictError) {
      return { status: "error", message: error.message }
    }
    return { status: "error", message: "Could not move the session. Reload the roster and try again." }
  }
}

/** Recheck practice publication, time and capacity after locking the session's seat writer. */
export async function reserveClassSeat(
  practiceId: string, classId: string, startsAt: string, endsAt: string,
): Promise<ClassActionState> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId) return { status: "error", message: "Sign in to reserve a seat." }
  if (!await isCalendarDatabaseReady()) return unavailable

  try {
    return await prisma.$transaction(async (tx): Promise<ClassActionState> => {
      // Publication and operator calendar changes lock this practice before changing their rows.
      await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR SHARE`
      const policy = await tx.bookingPolicy.findUnique({
        where: { practiceId }, select: { enabled: true, publicRosterConfigured: true },
      })
      const access = await appointmentPilotBookingAccess(tx, practiceId, userId)
      if (access === "denied" || (access === "public" && !policy?.enabled)
        || !await hasPracticeClientScheduling(tx, practiceId)) return unavailable

      await lockClassEnrollment(tx, classId, practiceId)
      const calendarClass = await tx.calendarClass.findFirst({
        where: { id: classId, ...publicClassWhere(practiceId, new Date()) },
        select: {
          id: true, instructorId: true, capacity: true, groupSeatPriceCents: true,
          serviceBufferBeforeMinutes: true, serviceBufferAfterMinutes: true,
          event: { select: { startsAt: true, endsAt: true } },
        },
      })
      if (!calendarClass || calendarClass.groupSeatPriceCents !== null || !await isPublicClassInstructor(tx, practiceId, calendarClass.instructorId, policy?.publicRosterConfigured ?? false)) {
        return unavailable
      }
      const window = classAttendanceWindow(calendarClass)
      if (window.startsAt <= new Date()) return unavailable
      if (window.startsAt.toISOString() !== startsAt || window.endsAt.toISOString() !== endsAt) {
        return { status: "error", message: "The class time changed. Refresh the page and review the new time." }
      }
      const existingSeat = await tx.calendarClassEnrollment.findFirst({
        where: { classId, practiceClient: { practiceId, userId } }, select: { id: true },
      })
      if (existingSeat) return { status: "reserved" }

      const reserved = await countClassSeatCommitments(tx, classId)
      if (reserved >= calendarClass.capacity) return { status: "full" }

      const client = await tx.practiceClient.upsert({
        where: { practiceId_userId: { practiceId, userId } },
        create: { practiceId, userId },
        update: {},
        select: { id: true },
      })
      await tx.calendarClassEnrollment.create({ data: { classId, practiceClientId: client.id } })
      return { status: "reserved" }
    })
  } catch (error) {
    console.error("Unable to reserve class seat", error)
    return { status: "error", message: "Could not reserve a seat. Try again." }
  }
}

/** Attendance updates only an existing seat and can be repeated without taking another seat. */
export async function recordClassAttendance(
  practiceId: string, eventId: string, enrollmentId: string, _previousState: ClassActionState, formData: FormData,
): Promise<ClassActionState> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId || !await isCalendarDatabaseReady()) return unavailable

  const attendance = fieldString(formData, "attendance") as CalendarClassAttendance
  if (!Object.hasOwn(CLASS_ATTENDANCE_LABELS, attendance)) return { status: "error", message: "Choose an attendance status." }

  try {
    const saved = await prisma.$transaction(async (tx) => {
      await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
      await assertCalendarLocationChange(tx, practiceId, userId, null)
      const calendarClass = await tx.calendarClass.findFirst({
        where: { eventId, AND: [{ event: { practiceId } }, staffClassScope(userId)] },
        select: { id: true },
      })
      if (!calendarClass) return false

      const { count } = await tx.calendarClassEnrollment.updateMany({
        where: { id: enrollmentId, classId: calendarClass.id, OR: [{ practiceClient: { practiceId } }, { groupOrderId: { not: null } }, { attendeeShareId: { not: null } }] },
        data: { attendance },
      })
      return count === 1
    })
    if (!saved) return unavailable
    revalidatePath(classRosterPath(eventId))
    return { status: "saved", message: "Attendance saved." }
  } catch {
    return { status: "error", message: "Could not update attendance. Try again." }
  }
}
