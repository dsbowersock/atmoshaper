"use client"

import { useEffect, useId, useState, useTransition } from "react"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { openClientBookingReplacement } from "@/app/calendar/my-bookings/actions"
import type { ClientBookingModel } from "@/lib/client-bookings"
import { BookingPicker, type BookingOptionModel } from "./[practiceSlug]/booking-picker"

export type BookingReplacementReview = {
  model: ClientBookingModel
  credential: { appointmentId: string } | { token: string }
}

export function BookingReplacementPicker({ model, original }: { model: BookingOptionModel; original: string }) {
  if (original === "guest" && model.waitlistOpening) return <GuestWaitlistReplacementPicker model={model} />
  return <ExistingBookingReplacementPicker model={model} original={original} />
}

function ExistingBookingReplacementPicker({ model, original }: { model: BookingOptionModel; original: string }) {
  const [review, setReview] = useState<BookingReplacementReview | null>()
  const openingId = model.waitlistOpening?.id
  useEffect(() => {
    let current = true
    const credential = original === "guest" ? { token: window.location.hash.slice(1) } : { appointmentId: original }
    void openClientBookingReplacement({ practiceId: model.practiceId, openingId, ...credential }).then(
      (source) => { if (current) setReview(source ? { model: source, credential } : null) },
      () => { if (current) setReview(null) },
    )
    return () => { current = false }
  }, [model.practiceId, openingId, original])

  if (review === undefined) return <p role="status" className="px-4">Opening your booking…</p>
  if (!review) return <AppSurface title="This booking cannot be moved online"
    description="Open your current booking to try again or contact the practice." />

  return <BookingPicker
    model={openingId ? model : { ...model, initialService: review.model.initialService ?? undefined }}
    replacement={review}
  />
}

/** The pasted link never navigates. Only the capability fragment is submitted in the existing POST. */
function GuestWaitlistReplacementPicker({ model }: { model: BookingOptionModel }) {
  const linkId = useId()
  const [link, setLink] = useState("")
  const [review, setReview] = useState<BookingReplacementReview | null>()
  const [pending, startReview] = useTransition()
  if (review) return <BookingPicker model={model} replacement={review} />

  return <AppSurface className="mx-4 sm:mx-6" title="Open your original booking"
    description="Paste the Manage booking link from your original appointment.">
    <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault()
      startReview(async () => {
        try {
          const url = new URL(link.trim(), window.location.origin)
          const token = url.hash.slice(1)
          if (url.origin === window.location.origin && url.pathname === "/book/manage/guest" && token) {
            const credential = { token }
            const source = await openClientBookingReplacement({ practiceId: model.practiceId, openingId: model.waitlistOpening?.id, ...credential })
            if (source) {
              setReview({ model: source, credential })
              return
            }
          }
        } catch {
          // Treat an invalid URL and a failed proof as the same unavailable booking.
        }
        setReview(null)
      })
    }}>
      <label className="text-sm font-medium" htmlFor={linkId}>Original booking link</label>
      <Input id={linkId} autoComplete="off" maxLength={512} required disabled={pending} value={link} onChange={(event) => setLink(event.target.value)} />
      {review === null && <p role="status" className="text-sm">This booking cannot be moved online</p>}
      <Button type="submit" className="w-fit" disabled={pending}>Review replacement</Button>
    </form>
  </AppSurface>
}
