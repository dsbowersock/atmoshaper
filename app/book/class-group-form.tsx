"use client"

import { useActionState, useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MAX_CLASS_GROUP_SEATS } from "@/lib/practice-payments/class-group-checkout"
import { reviewClassAttendees } from "./class-attendees/actions"
import { reviewClassGroup } from "./class-group/actions"

export function ClassGroupForm({ practiceId, classId, startsAt, endsAt, remaining, seatPriceCents, attendeePaid }: {
  practiceId: string; classId: string; startsAt: string; endsAt: string; remaining: number; seatPriceCents: number; attendeePaid: boolean
}) {
  const formId = useId()
  const [attendees, setAttendees] = useState([{ name: "", email: "" }])
  const [permission, setPermission] = useState(false)
  const review = attendeePaid ? reviewClassAttendees : reviewClassGroup
  const [result, submit, pending] = useActionState(review.bind(null, practiceId, classId, startsAt, endsAt, seatPriceCents), {})
  const maximum = Math.min(remaining, MAX_CLASS_GROUP_SEATS)
  const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
  function updateAttendee(index: number, field: "name" | "email", value: string) {
    setAttendees((current) => current.map((attendee, position) => position === index ? { ...attendee, [field]: value } : attendee))
  }
  return (
    <details className="w-full sm:max-w-sm">
      <summary className="cursor-pointer text-sm font-medium text-primary">Book class seats</summary>
      <form action={submit} className="mt-3 space-y-3" aria-label="Class group">
        <p className="text-sm">{remaining} {remaining === 1 ? "seat available" : "seats available"} · {dollars.format(seatPriceCents / 100)} per seat</p>
        {attendeePaid && <p className="text-sm">Each attendee pays separately. Enter the email they use to sign in to AtmoShaper.</p>}
        {attendees.map(({ name, email }, index) => (
          <div className="space-y-1" key={index}>
            <Label htmlFor={`${formId}-attendee-${index}`}>Attendee {index + 1} name</Label>
            <Input id={`${formId}-attendee-${index}`} name="attendeeName" value={name} required maxLength={120}
              onChange={(event) => updateAttendee(index, "name", event.target.value)} />
            {attendeePaid && <>
              <Label htmlFor={`${formId}-email-${index}`}>Attendee {index + 1} email</Label>
              <Input id={`${formId}-email-${index}`} name="attendeeEmail" type="email" value={email} maxLength={254} required
                onChange={(event) => updateAttendee(index, "email", event.target.value)} />
            </>}
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {attendees.length < maximum && <Button type="button" variant="outline" size="sm" onClick={() => setAttendees([...attendees, { name: "", email: "" }])}>Add attendee</Button>}
          {attendees.length > 1 && <Button type="button" variant="outline" size="sm" onClick={() => setAttendees(attendees.slice(0, -1))}>Remove last attendee</Button>}
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input className="mt-1" type="checkbox" name="permission" checked={permission} required onChange={(event) => setPermission(event.target.checked)} />
          {attendeePaid ? "I have each attendee’s permission to use their name and email for this invitation."
            : "I have each attendee’s permission to book and share their name with the practice."}
        </label>
        {!attendeePaid && <p className="text-sm font-medium">Group total {dollars.format(seatPriceCents * attendees.length / 100)} USD</p>}
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Checking seats…" : attendeePaid ? "Create payment invitations" : "Review group checkout"}</Button>
        {result.message && <p role="alert" className="text-sm text-destructive">{result.message}</p>}
      </form>
    </details>
  )
}
