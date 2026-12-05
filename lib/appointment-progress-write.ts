import "server-only"

import type { Prisma } from "@prisma/client"
import { writeCalendarAuditAndNotifications } from "@/app/calendar/actions/audit"

export type AppointmentProgressCommand = "check-in" | "start-service"

/** Call after authorizing the active reservation and locking its event and appointment rows. */
export async function recordAppointmentProgress(
  tx: Prisma.TransactionClient,
  appointment: { id: string; eventId: string; practiceId: string },
  command: AppointmentProgressCommand,
  now: Date,
  actorUserId: string | null,
) {
  const checkIn = command === "check-in"
  await tx.appointment.update({
    where: { id: appointment.id },
    data: checkIn ? { checkedInAt: now } : { serviceStartedAt: now },
  })
  await writeCalendarAuditAndNotifications(tx, {
    practiceId: appointment.practiceId,
    eventId: appointment.eventId,
    actorUserId,
    action: checkIn ? "calendar.appointment.check_in" : "calendar.appointment.start_service",
    recipientUserIds: [],
    payload: { appointmentId: appointment.id },
  })
}
