"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { downloadAppointmentCalendar } from "./appointment-calendar-actions"

export function AppointmentCalendarButton({ appointmentId, access, credential }: {
  appointmentId: string
  access: "account" | "guest" | "attendance"
  credential: string
}) {
  const [unavailable, setUnavailable] = useState(false)
  const [pending, startTransition] = useTransition()

  function download() {
    setUnavailable(false)
    startTransition(async () => {
      const form = new FormData()
      form.set("appointmentId", appointmentId)
      form.set("access", access)
      form.set("credential", credential)
      try {
        const calendar = await downloadAppointmentCalendar(form)
        if (calendar) {
          const url = URL.createObjectURL(new Blob([calendar], { type: "text/calendar;charset=utf-8" }))
          const link = document.createElement("a")
          link.href = url
          link.download = "appointment.ics"
          link.click()
          window.setTimeout(() => URL.revokeObjectURL(url), 1000)
          return
        }
      } catch {
        // Network failures and unavailable bookings share the same retry path.
      }
      setUnavailable(true)
    })
  }

  return (
    <div className="mt-2">
      <Button type="button" variant="outline" disabled={pending} onClick={download}>Add to calendar</Button>
      <p role="status" className="text-sm">
        {unavailable && "Calendar download is unavailable. Reopen your booking to review its status."}
      </p>
    </div>
  )
}
