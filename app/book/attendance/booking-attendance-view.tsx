"use client"

import { useEffect, useState } from "react"
import { AppSurface } from "@/components/ui/app-surface"
import type { BookingAttendance } from "@/lib/booking-attendance"
import { clientBookingDate } from "@/app/calendar/my-bookings/display"
import { FixedLocationDetails } from "@/app/book/fixed-location-details"
import { AppointmentCalendarButton } from "@/app/book/appointment-calendar-button"
import { openBookingAttendance } from "./actions"

export function BookingAttendanceView() {
  const [attendance, setAttendance] = useState<(BookingAttendance & { token: string }) | null>()
  useEffect(() => {
    let generation = 0
    function loadAttendance() {
      const current = ++generation
      setAttendance(undefined)
      const token = window.location.hash.slice(1)
      const credential = new FormData()
      credential.set("token", token)
      void openBookingAttendance(credential).then(
        (model) => { if (current === generation) setAttendance(model ? { ...model, token } : null) },
        () => { if (current === generation) setAttendance(null) },
      )
    }
    loadAttendance()
    window.addEventListener("hashchange", loadAttendance)
    return () => {
      generation++
      window.removeEventListener("hashchange", loadAttendance)
    }
  }, [])

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold">Appointment attendance</h1>
      {attendance ? (
        <AppSurface title={attendance.practiceName} description={attendance.location ? undefined : attendance.locationLabel}>
          {attendance.updated && <p className="text-sm">The practice updated this appointment.</p>}
          {attendance.location && <FixedLocationDetails location={attendance.location} />}
          <ul className="space-y-3">
            {attendance.appointments.map((appointment) => (
              <li key={appointment.id}>
                <p className="font-medium">{appointment.name}</p>
                <p className="text-sm">Arrival {clientBookingDate(appointment.startsAt, attendance.timeZone)}</p>
                <p className="text-sm">Finish {clientBookingDate(appointment.endsAt, attendance.timeZone)}</p>
                <AppointmentCalendarButton appointmentId={appointment.id} access="attendance" credential={attendance.token} />
              </li>
            ))}
          </ul>
        </AppSurface>
      ) : attendance === null
        ? <AppSurface title="This attendance link is unavailable" description="Open a current attendance link or contact the practice." />
        : <p role="status" className="text-sm">Opening your visit details…</p>}
    </div>
  )
}
