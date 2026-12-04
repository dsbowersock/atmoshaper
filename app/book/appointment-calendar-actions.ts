"use server"

import { Prisma } from "@prisma/client"
import { getCurrentSession } from "@/auth"
import { appointmentCalendar } from "@/lib/appointment-calendar-export"
import { readBookingAttendance } from "@/lib/booking-attendance"
import { isClientBookingId } from "@/lib/client-booking-access"
import { readClientBookingCalendarAppointment } from "@/lib/client-bookings"
import { prisma } from "@/lib/prisma"

/** Read access and confirmation together on each download. Guest credentials travel only in the POST body. */
export async function downloadAppointmentCalendar(form: FormData) {
  if (!(form instanceof FormData)) return null
  const appointmentId = form.get("appointmentId")
  const access = form.get("access")
  const credential = form.get("credential")
  if (typeof appointmentId !== "string" || !isClientBookingId(appointmentId)
    || typeof credential !== "string" || credential.length > 138
    || (access !== "account" && access !== "guest" && access !== "attendance")) return null

  try {
    const userId = access === "account" ? (await getCurrentSession())?.user?.id : null
    if (access === "account" && (!userId || !isClientBookingId(credential))) return null
    const slot = await prisma.$transaction(async (db) => {
      if (access === "attendance") {
        const attendance = await readBookingAttendance(credential, db)
        return attendance?.appointments.find(({ id }) => id === appointmentId)
      }
      return readClientBookingCalendarAppointment(db, userId ? { userId, appointmentId: credential } : { token: credential }, appointmentId)
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })
    return slot ? appointmentCalendar(slot) : null
  } catch {
    return null
  }
}
