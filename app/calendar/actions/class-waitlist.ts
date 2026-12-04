"use server"

import { refresh, revalidatePath } from "next/cache"
import type { Prisma } from "@prisma/client"
import { getCurrentSession } from "@/auth"
import {
  classAttendanceWindow, classReservationPolicy, classRosterPath, countClassSeatCommitments, isPublicClassInstructor,
  lockClassEnrollment, offersUnpaidIndividualClassSeats, publicClassWhere, staffClassScope,
} from "@/lib/class-booking"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { assertCalendarLocationChange, lockCalendarOperatorAccess, STAFF_ROLES } from "./access"

export type ClassWaitlistState = { status: "idle" | "waiting" | "reserved" | "full" | "saved" | "error"; message?: string }

const unavailable: ClassWaitlistState = { status: "error", message: "This class waitlist is unavailable." }
const full: ClassWaitlistState = { status: "full", message: "This class is full." }

/** Abort a join whose attendance window closes after the client link is written. */
class ClassWaitlistCutoffError extends Error {}

const sessionSelect = {
  id: true, eventId: true, instructorId: true, capacity: true, waitlistEnabled: true,
  groupSeatPriceCents: true, attendeePaidEnabled: true, serviceBufferBeforeMinutes: true, serviceBufferAfterMinutes: true,
  series: { select: { courseEnrollmentEnabled: true, courseDropInAllowed: true } },
  event: { select: { startsAt: true, endsAt: true, practice: { select: { bookingPolicy: { select: { classWaitlistEnabled: true } } } } } },
} satisfies Prisma.CalendarClassSelect

type WaitlistSession = Prisma.CalendarClassGetPayload<{ select: typeof sessionSelect }>

/** A stale form cannot act on a session moved to a different attendance window. */
function activeWindow(session: WaitlistSession | null, startsAt: string, endsAt: string) {
  if (!session || !offersUnpaidIndividualClassSeats(session)) return null
  const window = classAttendanceWindow(session)
  return window.startsAt > new Date() && window.startsAt.toISOString() === startsAt && window.endsAt.toISOString() === endsAt
    ? window : null
}

/** Check class scope again after locking the same class row used by every seat writer. */
async function lockStaffClass(tx: Prisma.TransactionClient, practiceId: string, eventId: string, userId: string) {
  await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
  await assertCalendarLocationChange(tx, practiceId, userId, null)
  const where = { eventId, AND: [publicClassWhere(practiceId, new Date()), staffClassScope(userId)] }
  const candidate = await tx.calendarClass.findFirst({ where, select: { id: true } })
  if (!candidate) return null
  await lockClassEnrollment(tx, candidate.id, practiceId)
  return tx.calendarClass.findFirst({ where: { id: candidate.id, ...where }, select: sessionSelect })
}

/** Serialize both the full-class join and the eventual claim with other seat writers. */
export async function manageOwnClassWaitlist(
  practiceId: string, classId: string, startsAt: string, endsAt: string, intent: "join" | "accept",
): Promise<ClassWaitlistState> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId || !await isCalendarDatabaseReady()) return unavailable

  try {
    const result = await prisma.$transaction(async (tx): Promise<ClassWaitlistState> => {
      const policy = await classReservationPolicy(tx, practiceId, userId)
      if (!policy?.classWaitlistEnabled) return unavailable
      await lockClassEnrollment(tx, classId, practiceId)
      const session = await tx.calendarClass.findFirst({
        where: { id: classId, ...publicClassWhere(practiceId, new Date()) }, select: sessionSelect,
      })
      const window = activeWindow(session, startsAt, endsAt)
      if (!session?.waitlistEnabled || !window
        || !await isPublicClassInstructor(tx, practiceId, session.instructorId, policy.rosterConfigured)) return unavailable

      const client = await tx.practiceClient.findUnique({
        where: { practiceId_userId: { practiceId, userId } },
        select: {
          id: true,
          classEnrollments: { where: { classId }, select: { id: true }, take: 1 },
          classWaitlistEntries: { where: { classId, ...window }, select: { id: true }, take: 1 },
        },
      })
      if (client?.classEnrollments.length) return { status: "reserved" }
      const entry = client?.classWaitlistEntries[0]
      const occupied = await countClassSeatCommitments(tx, classId)
      if (intent === "accept") {
        if (!client || !entry) return unavailable
        if (occupied >= session.capacity) return full
        // The class lock stabilizes capacity, but eligibility still ends at arrival time.
        if (window.startsAt <= new Date()) return unavailable
        await tx.calendarClassEnrollment.create({ data: { classId, practiceClientId: client.id } })
        await tx.calendarClassWaitlistEntry.delete({ where: { id: entry.id } })
        return { status: "reserved" }
      }

      if (entry) return { status: "waiting" }
      if (occupied < session.capacity) return { status: "error", message: "A seat is available. Refresh the class schedule to reserve it." }
      const practiceClientId = client?.id ?? (await tx.practiceClient.upsert({
        where: { practiceId_userId: { practiceId, userId } },
        create: { practiceId, userId }, update: {}, select: { id: true },
      })).id
      const now = new Date()
      // Roll back a newly linked practice client if the session started during the upsert.
      if (window.startsAt <= now) throw new ClassWaitlistCutoffError()
      await tx.calendarClassWaitlistEntry.upsert({
        where: { classId_practiceClientId: { classId, practiceClientId } },
        create: { classId, practiceClientId, ...window },
        update: { ...window, createdAt: now },
      })
      return { status: "waiting" }
    })
    if (result.status !== "error") refresh()
    return result
  } catch (error) {
    if (error instanceof ClassWaitlistCutoffError) return unavailable
    return { status: "error", message: "Could not update the class waitlist. Try again." }
  }
}

/** Update only one upcoming public session using the same operator scope as its roster. */
export async function setClassWaitlist(
  practiceId: string, eventId: string, startsAt: string, endsAt: string, enabled: boolean,
): Promise<ClassWaitlistState> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId || !await isCalendarDatabaseReady()) return unavailable

  try {
    const saved = await prisma.$transaction(async (tx) => {
      const session = await lockStaffClass(tx, practiceId, eventId, userId)
      if (!session || !activeWindow(session, startsAt, endsAt)
        || (enabled && !session.event.practice.bookingPolicy?.classWaitlistEnabled)) return false
      await tx.calendarClass.update({ where: { id: session.id }, data: { waitlistEnabled: enabled } })
      return true
    })
    if (!saved) return unavailable
    revalidatePath(classRosterPath(eventId))
    return { status: "saved", message: enabled ? "Class waitlist enabled." : "Class waitlist disabled." }
  } catch {
    return unavailable
  }
}

/** Release an individual reservation or place a still-eligible waiter into an ordinary seat. */
export async function manageStaffClassWaitlist(
  practiceId: string, eventId: string, startsAt: string, endsAt: string, intent: "release" | "place", targetId: string,
): Promise<ClassWaitlistState> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId || !await isCalendarDatabaseReady()) return unavailable

  try {
    const saved = await prisma.$transaction(async (tx): Promise<ClassWaitlistState> => {
      const session = await lockStaffClass(tx, practiceId, eventId, userId)
      const window = activeWindow(session, startsAt, endsAt)
      const practicePolicy = session?.event.practice.bookingPolicy
      if (!session?.waitlistEnabled || !window || !practicePolicy?.classWaitlistEnabled) return unavailable

      if (intent === "release") {
        // The conditional write also protects attendance changed from another roster tab.
        const { count } = await tx.calendarClassEnrollment.deleteMany({
          where: {
            id: targetId, classId: session.id, attendance: "RESERVED", practiceClient: { practiceId },
            groupOrderId: null, attendeeShareId: null, courseEnrollment: false,
            // Credit-backed seats require an auditable cancellation, even when no policy was accepted.
            creditRedemption: null,
          },
        })
        if (!count) return unavailable
        await tx.calendarAuditLog.create({ data: {
          practiceId, eventId, actorUserId: userId, action: "CLASS_SEAT_RELEASED",
          metadata: { classId: session.id, enrollmentId: targetId },
        } })
        return { status: "saved", message: "Class seat released." }
      }

      const entry = await tx.calendarClassWaitlistEntry.findFirst({
        where: { id: targetId, classId: session.id, ...window, practiceClient: { practiceId } },
        select: { id: true, practiceClientId: true, practiceClient: { select: { userId: true } } },
      })
      if (!entry?.practiceClient.userId) return unavailable
      const policy = await classReservationPolicy(tx, practiceId, entry.practiceClient.userId)
      if (!policy?.classWaitlistEnabled
        || !await isPublicClassInstructor(tx, practiceId, session.instructorId, policy.rosterConfigured)) return unavailable
      if (await countClassSeatCommitments(tx, session.id) >= session.capacity) return full
      if (window.startsAt <= new Date()) return unavailable

      const enrollment = await tx.calendarClassEnrollment.create({
        data: { classId: session.id, practiceClientId: entry.practiceClientId }, select: { id: true },
      })
      await tx.calendarClassWaitlistEntry.delete({ where: { id: entry.id } })
      await tx.calendarAuditLog.create({ data: {
        practiceId, eventId, actorUserId: userId, action: "CLASS_WAITLIST_SEATED",
        metadata: { classId: session.id, enrollmentId: enrollment.id },
      } })
      return { status: "saved", message: "Participant placed in the available seat." }
    })
    if (saved.status === "saved") revalidatePath(classRosterPath(eventId))
    return saved
  } catch {
    return { status: "error", message: "Could not update the class waitlist. Try again." }
  }
}
