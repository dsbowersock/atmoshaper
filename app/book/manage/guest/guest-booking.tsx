"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { AppSurface } from "@/components/ui/app-surface"
import type { ClientBookingModel } from "@/lib/client-bookings"
import { openGuestClientBooking } from "@/app/calendar/my-bookings/actions"
import { ClientBookingDetails } from "@/app/calendar/my-bookings/client-booking-details"

function subscribeToGuestLink(onChange: () => void) {
  window.addEventListener("hashchange", onChange)
  window.addEventListener("popstate", onChange)
  return () => {
    window.removeEventListener("hashchange", onChange)
    window.removeEventListener("popstate", onChange)
  }
}

const currentGuestToken = () => window.location.hash.slice(1)
const guestTokenBeforeHydration = () => null

export function GuestBooking() {
  const token = useSyncExternalStore(subscribeToGuestLink, currentGuestToken, guestTokenBeforeHydration)
  const [booking, setBooking] = useState<{ token: string; model: ClientBookingModel | null }>()
  useEffect(() => {
    if (token === null) return
    let current = true
    void openGuestClientBooking(token).then(
      (model) => { if (current) setBooking({ token, model }) },
      () => { if (current) setBooking({ token, model: null }) },
    )
    return () => { current = false }
  }, [token])

  // Only show the result for the currently opened guest capability.
  const opened = booking?.token === token ? booking : undefined
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold">Manage booking</h1>
      {opened?.model ? <ClientBookingDetails key={opened.token} booking={opened.model} token={opened.token} />
        : opened ? <AppSurface title="This booking link is unavailable" description="Open a current booking link or contact the practice." />
          : <p role="status" className="text-sm">Opening your booking…</p>}
    </div>
  )
}
