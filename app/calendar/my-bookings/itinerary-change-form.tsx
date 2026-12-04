"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import type { ClientBookingModel } from "@/lib/client-bookings"
import type { ClientItineraryReview } from "@/lib/client-itinerary-change"
import { clientBookingDate } from "./display"
import { getItineraryAlternatives, reviewItineraryChange, submitItineraryChange } from "./itinerary-actions"

type Target = ClientBookingModel["appointments"][number]

/** Use one frozen booking revision from opening the alternatives until the client accepts. */
export function ItineraryChangeForm({ appointmentId, revision, target, onClose, onChange, onSavingChange }: {
  appointmentId: string
  revision: string
  target: Target
  onClose: () => void
  onChange: (model: ClientBookingModel) => void
  onSavingChange: (saving: boolean) => void
}) {
  const draft = { appointmentId, revision, targetId: target.id }
  const [alternatives, setAlternatives] = useState<{ id: string; name: string }[] | null>(null)
  const [serviceVariantId, setServiceVariantId] = useState("")
  const [review, setReview] = useState<ClientItineraryReview>()
  const [message, setMessage] = useState("")
  const [pending, startTransition] = useTransition()

  function load() {
    startTransition(async () => {
      try {
        const result = await getItineraryAlternatives(draft)
        if (result.alternatives) setAlternatives(result.alternatives)
        setMessage(result.error ?? "")
      } catch {
        setMessage("Services could not be loaded. Try again.")
      }
    })
  }

  function reviewChange() {
    startTransition(async () => {
      try {
        const result = await reviewItineraryChange({ ...draft, serviceVariantId })
        setReview(result.review)
        setMessage(result.error ?? "")
      } catch {
        setMessage("The itinerary could not be reviewed. Try again.")
      }
    })
  }

  function accept() {
    if (!review) return
    onSavingChange(true)
    startTransition(async () => {
      try {
        const result = await submitItineraryChange({ ...draft, serviceVariantId, version: review.version })
        if (result.model) onChange(result.model)
        setMessage(result.error ?? "")
        setReview(undefined)
      } catch {
        setMessage("The change could not be confirmed. Try again.")
      } finally {
        onSavingChange(false)
      }
    })
  }

  const date = (value: string, zone: string) => clientBookingDate(value, zone)
  return (
    <section aria-label={`Change ${target.name}`} className="space-y-3 rounded-md border p-3">
      <p className="font-medium">Change {target.name}{target.variant ? ` · ${target.variant}` : ""}</p>
      {alternatives === null && (
        <Button type="button" variant="outline" onClick={load} disabled={pending}>Show replacement services</Button>
      )}
      {alternatives?.length === 0 && <p className="text-sm">No replacement services are available online. Contact the practice to discuss another option.</p>}
      {Boolean(alternatives?.length) && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-0 max-w-full flex-col gap-1 text-sm">
            Replacement service
            <select className="max-w-full rounded-md border bg-background p-2" value={serviceVariantId} disabled={pending}
              onChange={(event) => {
                setServiceVariantId(event.target.value)
                setReview(undefined)
                setMessage("")
              }}>
              <option value="">Choose a service</option>
              {alternatives?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <Button type="button" variant="outline" onClick={reviewChange} disabled={pending || !serviceVariantId}>Review revised itinerary</Button>
        </div>
      )}
      {review && (
        <div className="space-y-2">
          <h3 className="font-medium">Revised itinerary</h3>
          {review.location && <p className="text-sm">{review.location}</p>}
          <ul className="space-y-2 text-sm">
            {review.items.map((item) => (
              <li key={item.id}>
                <p className="font-medium">{item.name} · {item.variant}</p>
                <p>{item.provider}</p>
                <p>Arrival {date(item.startsAt, review.timeZone)}</p>
                <p>Finish {date(item.endsAt, review.timeZone)}</p>
                <p>{item.priceCents !== null && item.currency
                  ? new Intl.NumberFormat(undefined, { style: "currency", currency: item.currency }).format(item.priceCents / 100)
                  : "Ask the practice for pricing"}</p>
                {item.cancellationPolicy && <p className="whitespace-pre-line">{item.cancellationPolicy}</p>}
              </li>
            ))}
          </ul>
          <p className="text-sm">{review.paymentMode === "FULL_PREPAYMENT" ? "Already paid. Your existing payment covers this itinerary."
            : "Payment is due at the appointment."} {review.seller && `Collecting business ${review.seller}.`}</p>
          <Button type="button" onClick={accept} disabled={pending}>Accept and save itinerary</Button>
        </div>
      )}
      <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>Keep current itinerary</Button>
      <p role="status" className="text-sm">{pending ? "Working on your itinerary…" : message}</p>
    </section>
  )
}
