"use client"

import { useActionState, useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MAX_CLASS_GROUP_SEATS } from "@/lib/practice-payments/class-group-checkout"
import { reviewClassGroup } from "./class-group/actions"

export function ClassGroupForm({ practiceId, classId, startsAt, endsAt, remaining, seatPriceCents }: {
  practiceId: string; classId: string; startsAt: string; endsAt: string; remaining: number; seatPriceCents: number
}) {
  const formId = useId()
  const [names, setNames] = useState([""])
  const [permission, setPermission] = useState(false)
  const [result, submit, pending] = useActionState(reviewClassGroup.bind(null, practiceId, classId, startsAt, endsAt, seatPriceCents), {})
  const maximum = Math.min(remaining, MAX_CLASS_GROUP_SEATS)
  const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
  return (
    <details className="w-full sm:max-w-sm">
      <summary className="cursor-pointer text-sm font-medium text-primary">Book class seats</summary>
      <form action={submit} className="mt-3 space-y-3" aria-label="Class group">
        <p className="text-sm">{remaining} {remaining === 1 ? "seat available" : "seats available"} · {dollars.format(seatPriceCents / 100)} per seat</p>
        {names.map((name, index) => (
          <div className="space-y-1" key={index}>
            <Label htmlFor={`${formId}-attendee-${index}`}>Attendee {index + 1} name</Label>
            <Input id={`${formId}-attendee-${index}`} name="attendeeName" value={name} required maxLength={120}
              onChange={(event) => setNames(names.map((entry, position) => position === index ? event.target.value : entry))} />
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {names.length < maximum && <Button type="button" variant="outline" size="sm" onClick={() => setNames([...names, ""])}>Add attendee</Button>}
          {names.length > 1 && <Button type="button" variant="outline" size="sm" onClick={() => setNames(names.slice(0, -1))}>Remove last attendee</Button>}
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input className="mt-1" type="checkbox" name="permission" checked={permission} required onChange={(event) => setPermission(event.target.checked)} />
          I have each attendee’s permission to book and share their name with the practice.
        </label>
        <p className="text-sm font-medium">Group total {dollars.format(seatPriceCents * names.length / 100)} USD</p>
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Checking seats…" : "Review group checkout"}</Button>
        {result.message && <p role="alert" className="text-sm text-destructive">{result.message}</p>}
      </form>
    </details>
  )
}
