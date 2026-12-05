"use client"

import { useActionState, useEffect, useState, useSyncExternalStore } from "react"
import { Button } from "@/components/ui/button"
import { AppSurface } from "@/components/ui/app-surface"
import type { ClientBookingModel } from "@/lib/client-bookings"
import { openGuestClientBooking } from "@/app/calendar/my-bookings/actions"
import { ClientBookingDetails } from "@/app/calendar/my-bookings/client-booking-details"
import { requestGuestBookingRecovery } from "./actions"

type GuestLinkVisit = { token: string }

function createGuestLinkStore() {
  let visit: GuestLinkVisit | undefined
  function recordVisit(token: string) {
    if (visit?.token !== token) visit = { token }
    return visit
  }
  return {
    getSnapshot: () => recordVisit(window.location.hash.slice(1)),
    subscribe(onChange: () => void) {
      function onHashChange(event: HashChangeEvent) {
        // Capture intermediate links even if the browser has already returned to an earlier hash.
        recordVisit(new URL(event.newURL).hash.slice(1))
        onChange()
      }
      window.addEventListener("hashchange", onHashChange)
      window.addEventListener("popstate", onChange)
      return () => {
        window.removeEventListener("hashchange", onHashChange)
        window.removeEventListener("popstate", onChange)
      }
    },
  }
}

const guestLinkBeforeHydration = () => null

function GuestBookingRecovery({ token }: { token: string }) {
  const [result, action, pending] = useActionState(requestGuestBookingRecovery, "")
  return (
    <form action={action} className="mt-3 space-y-2">
      <input type="hidden" name="token" value={token} />
      <Button type="submit" variant="outline" disabled={pending}>Email me a new link</Button>
      {result ? <p role="status" className="text-sm">{result}</p> : null}
    </form>
  )
}

export function GuestBooking() {
  const [links] = useState(createGuestLinkStore)
  const visit = useSyncExternalStore(links.subscribe, links.getSnapshot, guestLinkBeforeHydration)
  const [booking, setBooking] = useState<{ visit: GuestLinkVisit; model: ClientBookingModel | null }>()
  useEffect(() => {
    if (!visit) return
    let current = true
    void openGuestClientBooking(visit.token).then(
      (model) => { if (current) setBooking({ visit, model }) },
      () => { if (current) setBooking({ visit, model: null }) },
    )
    return () => { current = false }
  }, [visit])

  // Revisiting a link requires a fresh lookup even if the capability text repeats.
  const opened = booking?.visit === visit ? booking : undefined
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold">Manage booking</h1>
      {opened?.model ? <ClientBookingDetails key={opened.visit.token} booking={opened.model} token={opened.visit.token} />
        : opened ? <AppSurface title="This booking link is unavailable" description="Open a current booking link or contact the practice.">
          {opened.visit.token ? <GuestBookingRecovery key={opened.visit.token} token={opened.visit.token} /> : null}
        </AppSurface>
          : <p role="status" className="text-sm">Opening your booking…</p>}
    </div>
  )
}
