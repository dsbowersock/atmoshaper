import "server-only"

import type { Prisma } from "@prisma/client"
import { getAuthSecret } from "@/lib/auth-env"
import { verifyAttendanceToken } from "@/lib/booking-attendee"
import { clientBookingTokenId } from "@/lib/client-booking-access"
import { bookedFixedLocation } from "@/lib/fixed-practice-locations"
import { prisma } from "@/lib/prisma"
import { appointmentPilotBookingAccess } from "@/lib/practice-payments/pilot-access"

const attendanceScope = {
  attendeeKind: "GUEST",
  status: "CONFIRMED",
  event: { kind: "APPOINTMENT", status: "CONFIRMED", blocksAvailability: true },
  departures: { none: { state: { notIn: ["RESOLVED", "CANCELLED"] } } },
} satisfies Prisma.AppointmentWhereInput

/** Verify this guest's confirmed itinerary. Group siblings may have separate attendees. */
async function readBookingAttendanceRows(token: string, db: Prisma.TransactionClient) {
  const id = clientBookingTokenId(token)
  if (!id) return null
  const now = new Date()
  const anchor = await db.appointment.findFirst({
    where: { id, ...attendanceScope, OR: [
      { bookingGroupOrder: 0 },
      { bookingGroupOrder: 1, bookingGroup: { couplesBooking: true } },
    ],
      bookingGroup: { status: "CONFIRMED", OR: [{ prepayment: null }, { prepayment: { state: "CONFIRMED" } }] } },
    select: {
      id: true, practiceId: true, practiceClientId: true, bookingGroupId: true, attendeeEmail: true, attendeeName: true,
      attendeeRevision: true, couplesChangedAt: true,
      fixedLocationId: true, bookingLocation: true, bookingLocationAddress: true, bookingTimezone: true, bookingLocationHours: true,
      event: { select: { practiceId: true, timezone: true } },
      practiceClient: { select: { userId: true, practiceId: true } },
      practice: { select: { name: true } },
      bookingGroup: { select: { practiceId: true, practiceClientId: true, couplesBooking: true } },
    },
  })
  if (!anchor?.bookingGroupId || !anchor.attendeeEmail || !anchor.practiceClient.userId
    || anchor.practiceClient.practiceId !== anchor.practiceId || anchor.event.practiceId !== anchor.practiceId
    || anchor.bookingGroup?.practiceId !== anchor.practiceId || anchor.bookingGroup.practiceClientId !== anchor.practiceClientId
    || !verifyAttendanceToken(token, anchor, getAuthSecret(), now)
    || await appointmentPilotBookingAccess(db, anchor.practiceId, anchor.practiceClient.userId) !== "public") return null

  const appointments = await db.appointment.findMany({
    where: { ...attendanceScope, practiceId: anchor.practiceId, practiceClientId: anchor.practiceClientId,
      event: { ...attendanceScope.event, practiceId: anchor.practiceId }, bookingGroupId: anchor.bookingGroupId,
      ...(anchor.bookingGroup.couplesBooking && { id: anchor.id }),
      attendeeEmail: anchor.attendeeEmail, attendeeName: anchor.attendeeName, attendeeRevision: anchor.attendeeRevision,
      bookingGroup: { status: "CONFIRMED", OR: [{ prepayment: null }, { prepayment: { state: "CONFIRMED" } }] } },
    select: { id: true, serviceName: true, serviceType: { select: { name: true } }, startsAt: true, endsAt: true, updatedAt: true },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  })
  if (!appointments.some((item) => item.id === anchor.id) || appointments.every(({ endsAt }) => endsAt <= now)) return null
  return { anchor, appointments }
}

export async function readBookingAttendance(token: string) {
  const rows = await readBookingAttendanceRows(token, prisma)
  if (!rows) return null
  const { anchor, appointments } = rows
  return {
    practiceName: anchor.practice.name,
    updated: Boolean(anchor.couplesChangedAt),
    timeZone: anchor.bookingTimezone ?? anchor.event.timezone,
    location: bookedFixedLocation(anchor),
    locationLabel: anchor.bookingLocation,
    appointments: appointments.map(({ id, serviceName, serviceType, startsAt, endsAt }) => ({
      id, name: serviceName ?? serviceType.name, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(),
    })),
  }
}

export type BookingAttendance = NonNullable<Awaited<ReturnType<typeof readBookingAttendance>>>

/** Select the calendar fields only for an appointment the verified guest can attend. */
export async function readBookingAttendanceCalendarAppointment(db: Prisma.TransactionClient, token: string, appointmentId: string) {
  const rows = await readBookingAttendanceRows(token, db)
  const appointment = rows?.appointments.find(({ id }) => id === appointmentId)
  if (!appointment) return null
  const { id, startsAt, endsAt, updatedAt } = appointment
  return { id, startsAt, endsAt, updatedAt }
}
