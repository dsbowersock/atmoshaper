"use server"

import { revalidatePath } from "next/cache"
import { getCurrentSession } from "@/auth"
import { appointmentProgress, canManageAppointmentProgress } from "@/lib/appointment-progress"
import { recordAppointmentProgress, type AppointmentProgressCommand } from "@/lib/appointment-progress-write"
import { canAccessAppointmentPilotRecord } from "@/lib/practice-payments/pilot-access"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { prisma } from "@/lib/prisma"
import { assertCalendarLocationChange, lockCalendarOperatorAccess, STAFF_ROLES } from "./access"

/** Calendar staff must control the current workspace and therapist before accessing visit progress. */
export async function updateCalendarAppointmentProgress(input: {
  practiceId: string; eventId: string; scheduledRevision: string; command: AppointmentProgressCommand
}) {
  if (!input || (input.command !== "check-in" && input.command !== "start-service")
    || ![input.practiceId, input.eventId, input.scheduledRevision].every((value) => typeof value === "string" && value.length <= 191)) return null
  try {
    const userId = (await getCurrentSession())?.user?.id
    const { practiceId, eventId, scheduledRevision, command } = input
    if (!userId || !canAccessAppointmentPilotRecord("owner", userId, practiceId)) return null

    const result = await prisma.$transaction(async (tx) => {
      const initial = await tx.appointment.findFirst({
        where: { practiceId, event: { id: eventId, practiceId, kind: "APPOINTMENT" },
          practice: { memberships: { some: { userId, role: { in: [...STAFF_ROLES] } } } } },
        select: { id: true, therapistId: true,
          practice: { select: { memberships: { where: { userId }, select: { role: true } } } } },
      })
      const initialRole = initial?.practice.memberships[0]?.role
      if (!initial || !initialRole || !canManageAppointmentProgress(initialRole, userId, initial.therapistId)) return null
      await lockPractitionerCalendar(tx, [initial.therapistId])
      const { role } = await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
      await tx.$queryRaw`SELECT id FROM "CalendarEvent" WHERE id = ${eventId} AND "practiceId" = ${practiceId} FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${initial.id} FOR UPDATE`
      const appointment = await tx.appointment.findFirst({
        where: { id: initial.id, practiceId, therapistId: initial.therapistId, event: { id: eventId, practiceId, kind: "APPOINTMENT" } },
        include: {
          event: { select: { status: true, blocksAvailability: true, updatedAt: true } },
          departures: { where: { state: { notIn: ["RESOLVED", "CANCELLED"] } }, select: { id: true }, take: 1 },
          bookingGroup: { select: { prepayment: { select: { state: true } } } },
        },
      })
      if (!appointment || !canManageAppointmentProgress(role, userId, appointment.therapistId)
        || appointment.event.updatedAt.toISOString() !== scheduledRevision) return null
      await assertCalendarLocationChange(tx, practiceId, userId, appointment.fixedLocationId)

      const now = new Date()
      const progress = appointmentProgress(appointment, now)
      if (!progress) return null
      const checkIn = command === "check-in"
      const alreadyRecorded = checkIn ? appointment.checkedInAt : appointment.serviceStartedAt
      if (alreadyRecorded) return progress.state
      if (!(checkIn ? progress.canCheckIn : progress.canStartService)) return null

      await recordAppointmentProgress(tx, appointment, command, now, userId)
      return checkIn ? "CHECKED_IN" : "IN_SERVICE"
    })
    if (result) {
      revalidatePath("/calendar")
      revalidatePath("/calendar/my-bookings")
    }
    return result
  } catch {
    return null
  }
}
