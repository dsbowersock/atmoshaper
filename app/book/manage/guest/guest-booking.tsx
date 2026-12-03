"use client"

import { useEffect, useState } from "react"
import { AppSurface } from "@/components/ui/app-surface"
import type { ClientBookingModel } from "@/lib/client-bookings"
import { openGuestClientBooking } from "@/app/calendar/my-bookings/actions"
import { ClientBookingDetails } from "@/app/calendar/my-bookings/client-booking-details"

export function GuestBooking() {
  const [booking, setBooking] = useState<{ token: string; model: ClientBookingModel | null }>()
  useEffect(() => {
    let current = true
    const token = window.location.hash.slice(1)
    void openGuestClientBooking(token).then(
      (model) => { if (current) setBooking({ token, model }) },
      () => { if (current) setBooking({ token: "", model: null }) },
    )
    return () => { current = false }
  }, [])

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold">Manage booking</h1>
      {booking?.model ? <ClientBookingDetails booking={booking.model} token={booking.token} />
        : booking ? <AppSurface title="This booking link is unavailable" description="Open a current booking link or contact the practice." />
          : <p role="status" className="text-sm">Opening your booking…</p>}
    </div>
  )
}
