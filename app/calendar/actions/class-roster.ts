"use server"

import { refresh, revalidatePath } from "next/cache"
import { unstable_rethrow } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { activeClassGroupHold, CLASS_ATTENDANCE_LABELS, offersBookingCreditSeat, classAttendanceWindow, classReservationPolicy, classRosterPath, countClassSeatCommitments, isPublicClassInstructor, lockClassEnrollment, lockCourseEnrollment, offersUnpaidIndividualClassSeats, publicClassWhere, staffClassScope, type CourseSessionTime } from "@/lib/class-booking"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { MAX_CLASS_OCCURRENCES } from "@/lib/class-recurrence"
import { ExternalCalendarBusyConflictError } from "@/lib/calendar-sync-conflicts"
import { readBookingCreditSelection, type BookingCreditReceipt } from "@/lib/practice-payments/booking-credit-terms"
import { bookingCreditReceipt, bookingCreditReceiptSelect, BookingCreditUnavailableError, classCreditMerchant, matchesBookingCreditSelection, redeemBookingCredit } from "@/lib/practice-payments/booking-credits"
import { prisma } from "@/lib/prisma"
import { assertCalendarLocationChange, fieldString, lockCalendarOperatorAccess, STAFF_ROLES } from "./access"
import { CalendarReservationConflictError, OutsideProviderAvailabilityError } from "./availability"
import { CalendarRescheduleError, rescheduleCalendarEvent } from "./reschedule"
import type { CalendarClassAttendance, Prisma } from "@prisma/client"

export type ClassActionState = { status: "idle" | "reserved" | "full" | "saved" | "error"; message?: string; credit?: BookingCreditReceipt }

const unavailable: ClassActionState = { status: "error", message: "This class is unavailable." }
const courseUnavailable: ClassActionState = { status: "error", message: "This course is unavailable." }
const courseChanged: ClassActionState = { status: "error", message: "The course schedule changed. Refresh the page and review all sessions." }

const reservationSessionSelect = {
  id: true, instructorId: true, capacity: true, groupSeatPriceCents: true, attendeePaidEnabled: true,
  serviceBufferBeforeMinutes: true, serviceBufferAfterMinutes: true,
  event: { select: { startsAt: true, endsAt: true } },
} satisfies Prisma.CalendarClassSelect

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
  practiceId: string, classId: string, startsAt: string, endsAt: string, _previousState?: ClassActionState, formData?: FormData,
): Promise<ClassActionState> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId) return { status: "error", message: "Sign in to reserve a seat." }
  if (!await isCalendarDatabaseReady()) return unavailable

  let selection
  try {
    selection = readBookingCreditSelection(formData?.get("bookingCredit"))
  } catch {
    return { status: "error", message: "Choose an available pass or package." }
  }

  try {
    const result = await prisma.$transaction(async (tx): Promise<ClassActionState> => {
      const policy = await classReservationPolicy(tx, practiceId, userId)
      if (!policy) return unavailable

      await lockClassEnrollment(tx, classId, practiceId)
      const calendarClass = await tx.calendarClass.findFirst({
        where: { id: classId, ...publicClassWhere(practiceId, new Date()) },
        select: {
          ...reservationSessionSelect, serviceVariantId: true, serviceCurrency: true,
          series: { select: { courseEnrollmentEnabled: true, courseDropInAllowed: true } },
        },
      })
      if (!calendarClass || !(selection ? offersBookingCreditSeat(calendarClass) : offersUnpaidIndividualClassSeats(calendarClass))
        || !await isPublicClassInstructor(tx, practiceId, calendarClass.instructorId, policy.rosterConfigured)) {
        return unavailable
      }
      const window = classAttendanceWindow(calendarClass)
      if (window.startsAt <= new Date()) return unavailable
      if (window.startsAt.toISOString() !== startsAt || window.endsAt.toISOString() !== endsAt) {
        return { status: "error", message: "The class time changed. Refresh the page and review the new time." }
      }
      const existingSeat = await tx.calendarClassEnrollment.findFirst({
        where: { classId, practiceClient: { practiceId, userId } },
        select: { creditRedemption: { select: bookingCreditReceiptSelect } },
      })
      if (existingSeat) {
        const saved = existingSeat.creditRedemption
        if (selection && (!saved || !matchesBookingCreditSelection(saved, selection))) throw new BookingCreditUnavailableError()
        return { status: "reserved", ...(saved && { credit: bookingCreditReceipt(saved) }) }
      }
      if (selection && await tx.calendarClassGroupOrder.findFirst({
        where: { classId, purchaserUserId: userId, OR: [activeClassGroupHold(new Date()), { status: "PAID" }] },
        select: { id: true },
      })) throw new BookingCreditUnavailableError()

      const reserved = await countClassSeatCommitments(tx, classId)
      if (reserved >= calendarClass.capacity) return { status: "full" }

      const client = await tx.practiceClient.upsert({
        where: { practiceId_userId: { practiceId, userId } },
        create: { practiceId, userId },
        update: {},
        select: { id: true },
      })
      const seat = await tx.calendarClassEnrollment.create({ data: { classId, practiceClientId: client.id }, select: { id: true } })
      const credit = selection ? await redeemBookingCredit(tx, {
        practiceId, userId, selection,
        terms: { target: "CLASS", serviceVariantId: calendarClass.serviceVariantId,
          amountCents: calendarClass.groupSeatPriceCents, currency: calendarClass.serviceCurrency },
        merchant: await classCreditMerchant(tx, practiceId),
        commitment: { classEnrollmentId: seat.id, classId },
      }) : undefined
      await tx.calendarClassWaitlistEntry.deleteMany({ where: { classId, practiceClientId: client.id } })
      return { status: "reserved", credit }
    })
    if (selection && result.status === "reserved") refresh()
    return result
  } catch (error) {
    if (error instanceof BookingCreditUnavailableError) return { status: "error", message: "This pass or package is no longer available for this class." }
    console.error("Unable to reserve class seat", error)
    return { status: "error", message: "Could not reserve a seat. Try again." }
  }
}

/** Book the complete published schedule together, retaining any eligible seats the participant already has. */
export async function reserveClassCourse(
  practiceId: string, seriesId: string, expectedSessions: CourseSessionTime[],
): Promise<ClassActionState> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId) return { status: "error", message: "Sign in to enroll in the course." }
  if (!Array.isArray(expectedSessions) || expectedSessions.length < 2
    || expectedSessions.length > MAX_CLASS_OCCURRENCES || !await isCalendarDatabaseReady()) return courseUnavailable

  try {
    const result = await prisma.$transaction(async (tx): Promise<ClassActionState> => {
      const policy = await classReservationPolicy(tx, practiceId, userId)
      if (!policy) return courseUnavailable

      await lockCourseEnrollment(tx, seriesId, practiceId)
      const now = new Date()
      const course = await tx.calendarClassSeries.findFirst({
        where: { id: seriesId, practiceId, courseEnrollmentEnabled: true },
        select: {
          sessionCount: true,
          _count: { select: { sessions: true } },
          sessions: {
            where: publicClassWhere(practiceId, now),
            orderBy: { seriesPosition: "asc" },
            select: { ...reservationSessionSelect, seriesPosition: true },
          },
        },
      })
      if (!course) return courseUnavailable
      const { sessions, sessionCount } = course
      if (sessionCount !== expectedSessions.length || sessions.length !== sessionCount || course._count.sessions !== sessionCount) {
        return courseChanged
      }
      for (const [index, session] of sessions.entries()) {
        const expected = expectedSessions[index]
        const window = classAttendanceWindow(session)
        if (session.seriesPosition !== index + 1 || expected?.id !== session.id
          || expected.startsAt !== window.startsAt.toISOString() || expected.endsAt !== window.endsAt.toISOString()) {
          return courseChanged
        }
        if (window.startsAt <= now || session.groupSeatPriceCents !== null || session.attendeePaidEnabled) return courseUnavailable
      }

      const instructorIds = new Set(sessions.map(({ instructorId }) => instructorId))
      for (const instructorId of instructorIds) {
        if (!await isPublicClassInstructor(tx, practiceId, instructorId, policy.rosterConfigured)) return courseUnavailable
      }

      const sessionIds = sessions.map(({ id }) => id)
      const existing = await tx.calendarClassEnrollment.findMany({
        where: { classId: { in: sessionIds }, practiceClient: { practiceId, userId } },
        select: { id: true, classId: true, courseEnrollment: true },
      })
      const reserved = new Set(existing.map(({ classId }) => classId))
      const remaining = sessions.filter(({ id }) => !reserved.has(id))
      const dropInSeats = existing.filter(({ courseEnrollment }) => !courseEnrollment).map(({ id }) => id)
      if (remaining.length === 0 && dropInSeats.length === 0) return { status: "reserved" }

      for (const session of sessions) {
        const additional = reserved.has(session.id) ? 0 : 1
        if (await countClassSeatCommitments(tx, session.id) + additional > session.capacity) {
          return { status: "full", message: "At least one session is full. No additional seats were reserved." }
        }
      }

      // Commit only after verifying the last required seat.
      if (remaining.length > 0) {
        const client = await tx.practiceClient.upsert({
          where: { practiceId_userId: { practiceId, userId } },
          create: { practiceId, userId },
          update: {},
          select: { id: true },
        })
        await tx.calendarClassEnrollment.createMany({
          data: remaining.map(({ id }) => ({ classId: id, practiceClientId: client.id, courseEnrollment: true })),
        })
      }
      if (dropInSeats.length > 0) {
        await tx.calendarClassEnrollment.updateMany({
          where: { id: { in: dropInSeats } },
          data: { courseEnrollment: true },
        })
      }
      // A course seat satisfies any active waitlist entry for that session.
      await tx.calendarClassWaitlistEntry.deleteMany({
        where: { classId: { in: sessionIds }, practiceClient: { practiceId, userId } },
      })
      return { status: "reserved" }
    }, { timeout: 20_000 })
    if (result.status === "reserved") refresh()
    return result
  } catch (error) {
    unstable_rethrow(error)
    console.error("Unable to reserve the full course", error)
    return { status: "error", message: "Could not reserve the course. Try again." }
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
