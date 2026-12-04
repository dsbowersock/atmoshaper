// @ts-check

import { elapsedBookingPrepaymentWhere } from "./practice-payments/booking-prepayment.js"

/**
 * Read a bounded history for both the public solver and the final booking check.
 * Nine days cover the earliest candidate's local appointment week, the one-day
 * maximum rest gap, and a clock change. Later candidates use the same history.
 * During an itinerary change, the solver counts the proposed occurrences in
 * place of their original events.
 * @param {Pick<import("@prisma/client").Prisma.TransactionClient, "appointment">} db
 * @param {{ practiceId: string, providerUserIds: string[], earliestStart: Date, now: Date, excludeAppointmentId?: string, excludeEventIds?: string[] }} input
 */
export async function readProviderBookingWorkload(db, { practiceId, providerUserIds, earliestStart, now, excludeAppointmentId, excludeEventIds }) {
  const recent = new Date(+earliestStart - 9 * 86_400_000)
  const appointments = await db.appointment.findMany({
    where: {
      practiceId,
      therapistId: { in: providerUserIds },
      ...(excludeAppointmentId && { id: { not: excludeAppointmentId } }),
      ...(excludeEventIds?.length && { eventId: { notIn: excludeEventIds } }),
      status: { in: ["REQUESTED", "CONFIRMED", "COMPLETED"] },
      NOT: { bookingGroup: { prepayment: elapsedBookingPrepaymentWhere(now) } },
      event: { endsAt: { gte: recent } },
    },
    select: {
      therapistId: true,
      event: { select: { startsAt: true, endsAt: true } },
      status: true,
      requestedPressureLevel: true,
      massageCapacityMinutes: true,
    },
  })
  return appointments.map((appointment) => ({
    providerUserId: appointment.therapistId,
    startsAt: appointment.event.startsAt,
    endsAt: appointment.event.endsAt,
    status: appointment.status,
    requestedPressureLevel: appointment.requestedPressureLevel,
    massageCapacityMinutes: appointment.massageCapacityMinutes,
  }))
}
