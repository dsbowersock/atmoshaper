"use client"

import { useActionState, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { CouplesChangeState } from "./actions"

type SaveChange = (state: CouplesChangeState, form: FormData) => Promise<CouplesChangeState>

function Feedback({ state }: { state: CouplesChangeState }) {
  return state.error ? <p role="alert" className="text-sm">{state.error}</p>
    : state.saved ? <p role="status" className="text-sm">{state.saved}</p> : null
}

export function ChangeCouplesAttendee({ save, attendeeKind, attendeeName, attendeeEmail, canSelectPurchaser }: {
  save: SaveChange
  attendeeKind: string | null
  attendeeName: string | null
  attendeeEmail: string | null
  canSelectPurchaser: boolean
}) {
  const [state, submit, pending] = useActionState(save, {})
  const [kind, setKind] = useState(attendeeKind ?? (canSelectPurchaser ? "SELF" : "GUEST"))

  return (
    <form action={submit} className="space-y-3">
      <h2 className="font-medium">Change attendee</h2>
      <fieldset className="space-y-3" disabled={pending}>
        <div className="space-y-1">
          <Label htmlFor="couples-attendee-kind">Attendee</Label>
          <select name="attendeeKind" id="couples-attendee-kind" className="block min-h-9 w-full rounded-md border bg-background px-3 text-sm"
            value={kind} onChange={(event) => setKind(event.target.value)}>
            {canSelectPurchaser && <option value="SELF">Purchaser</option>}
            <option value="GUEST">Guest</option>
            <option value="DEPENDENT">Dependent</option>
          </select>
        </div>
        {kind !== "SELF" && <>
          <div className="space-y-1">
            <Label htmlFor="couples-attendee-name">Attendee name</Label>
            <Input name="attendeeName" id="couples-attendee-name" required maxLength={191} defaultValue={attendeeName ?? ""} />
          </div>
          {kind === "GUEST" && <div className="space-y-1">
            <Label htmlFor="couples-attendee-email">Attendee email</Label>
            <Input name="attendeeEmail" id="couples-attendee-email" type="email" required maxLength={254} defaultValue={attendeeEmail ?? ""} />
          </div>}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="attendeePermission" value="yes" required className="mt-1" />
            The purchaser has permission to book for this attendee.
          </label>
        </>}
        <Button type="submit">Save attendee</Button>
      </fieldset>
      <Feedback state={state} />
    </form>
  )
}

export function ChangeCouplesTherapist({ save, choices }: { save: SaveChange; choices: { id: string; label: string }[] }) {
  const [state, submit, pending] = useActionState(save, {})
  if (!choices.length) return <Feedback state={state} />

  return (
    <form action={submit} className="space-y-3">
      <h2 className="font-medium">Change therapist</h2>
      <div className="space-y-1">
        <Label htmlFor="couples-therapist">Therapist</Label>
        <select id="couples-therapist" name="therapistId" required defaultValue="" disabled={pending}
          className="block min-h-9 w-full rounded-md border bg-background px-3 text-sm">
          <option value="" disabled>Choose a therapist</option>
          {choices.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </div>
      <Button type="submit" disabled={pending}>Save therapist</Button>
      <Feedback state={state} />
    </form>
  )
}
