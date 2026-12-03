"use client"

import { useEffect, useState } from "react"
import { AppSurface } from "@/components/ui/app-surface"
import { openClientBookingReplacement } from "@/app/calendar/my-bookings/actions"
import type { ClientBookingModel } from "@/lib/client-bookings"
import { BookingPicker, type BookingOptionModel } from "./[practiceSlug]/booking-picker"

export type BookingReplacementReview = {
  model: ClientBookingModel
  credential: { appointmentId: string } | { token: string }
}

export function BookingReplacementPicker({ model, original }: { model: BookingOptionModel; original: string }) {
  const [review, setReview] = useState<BookingReplacementReview | null>()
  useEffect(() => {
    let current = true
    const credential = original === "guest" ? { token: window.location.hash.slice(1) } : { appointmentId: original }
    void openClientBookingReplacement({ practiceId: model.practiceId, ...credential }).then(
      (source) => { if (current) setReview(source ? { model: source, credential } : null) },
      () => { if (current) setReview(null) },
    )
    return () => { current = false }
  }, [model.practiceId, original])

  if (review === undefined) return <p role="status" className="px-4">Opening your booking…</p>
  if (!review) return <AppSurface title="This booking cannot be moved online"
    description="Open your current booking to try again or contact the practice." />

  return <BookingPicker
    model={{ ...model, initialService: review.model.initialService ?? undefined }}
    replacement={review}
  />
}
