"use client"

import Link from "next/link"
import { startTransition, useActionState, useEffect, useId, useState, type FormEvent } from "react"
import type { PracticeWalkInStatus } from "@prisma/client"
import { appInsetClassName } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { addWalkIn, updateWalkIn } from "./actions"

const statusLabels = { WAITING: "Waiting", LEFT: "Left", BOOKED: "Booked" } satisfies Record<PracticeWalkInStatus, string>

export function AddWalkInForm({ practiceId, locations, canAddUnassigned }: {
  practiceId: string
  locations: { id: string; name: string }[]
  canAddUnassigned: boolean
}) {
  const [clientName, setClientName] = useState("")
  const [countdown, setCountdown] = useState("")
  const [location, setLocation] = useState("")
  const defaultLocation = canAddUnassigned ? "" : locations[0]?.id ?? ""
  const selectedLocation = locations.some(({ id }) => id === location) ? location : defaultLocation
  const [state, action, pending] = useActionState(addWalkIn, {})
  useEffect(() => {
    if (!state.added) return
    setClientName("")
    setCountdown("")
    setLocation("")
  }, [state])

  function submit(event: FormEvent<HTMLFormElement>) {
    // React's automatic action reset can clear native controls on a validation response.
    event.preventDefault()
    // Capture the editable values before the pending fieldset disables them.
    const fields = new FormData(event.currentTarget)
    startTransition(() => action(fields))
  }
  return (
    <form action={action} onSubmit={submit} aria-label="Add walk-in" className="space-y-3">
      <input type="hidden" name="practiceId" value={practiceId} />
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="walk-in-name">Client name</Label>
          <Input id="walk-in-name" name="clientName" required maxLength={80} autoComplete="off"
            value={clientName} onChange={(event) => setClientName(event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="walk-in-countdown">Countdown (minutes)</Label>
          <Input id="walk-in-countdown" name="countdownMinutes" type="number" min={1} max={240} placeholder="Optional"
            value={countdown} onChange={(event) => setCountdown(event.target.value)} />
        </div>
        {locations.length > 0 && <div className="space-y-2">
          <Label htmlFor="walk-in-location">Arrival location</Label>
          <select id="walk-in-location" name="fixedLocationId" className="block h-9 w-full rounded-md border bg-background px-2 text-sm"
            value={selectedLocation} onChange={(event) => setLocation(event.target.value)}>
            {canAddUnassigned && <option value="">Without a fixed location</option>}
            {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
        </div>}
      </fieldset>
      <Button type="submit" disabled={pending}>Add walk-in</Button>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    </form>
  )
}

/** Advance the server snapshot on the browser's monotonic clock, independent of its wall time. */
function Countdown({ deadline, initialNow }: { deadline: number; initialNow: number }) {
  const [elapsed, setElapsed] = useState(0)
  const seconds = Math.max(0, Math.ceil((deadline - initialNow - elapsed) / 1000))
  useEffect(() => {
    if (deadline <= initialNow) return
    const startedAt = performance.now()
    const interval = window.setInterval(() => {
      const elapsed = performance.now() - startedAt
      setElapsed(elapsed)
      if (initialNow + elapsed >= deadline) window.clearInterval(interval)
    }, 1000)
    return () => window.clearInterval(interval)
  }, [deadline, initialNow])

  return <span role="timer" className="tabular-nums">
    {seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} remaining` : "Countdown ended"}
  </span>
}

export function WalkInRow({ id, practiceId, clientName, arrivalTime, locationName, status, countdownEndsAt, now }: {
  id: string
  practiceId: string
  clientName: string
  arrivalTime: string
  locationName: string
  status: PracticeWalkInStatus
  countdownEndsAt: number | null
  now: number
}) {
  const rowId = useId()
  const [state, action, pending] = useActionState(updateWalkIn, {})
  const bookingParams = new URLSearchParams({ practice: practiceId, walkIn: id })
  return (
    <article aria-labelledby={`${rowId}-name`} className={`${appInsetClassName} space-y-3 p-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id={`${rowId}-name`} className="break-words font-medium">{clientName}</h3>
        <p className="text-sm font-medium">{statusLabels[status]}</p>
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span>{arrivalTime}</span>
        <span>{locationName}</span>
        {status === "WAITING" && countdownEndsAt !== null && (
          <Countdown key={`${countdownEndsAt}:${now}`} deadline={countdownEndsAt} initialNow={now} />
        )}
      </p>
      {status === "WAITING" && <div className="space-y-3">
        <Button asChild><Link href={`/calendar/new/appointment?${bookingParams}`}>Book appointment</Link></Button>
        <form action={action} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="practiceId" value={practiceId} />
          <input type="hidden" name="walkInId" value={id} />
          <div className="w-48 space-y-2">
            <Label htmlFor={`${rowId}-countdown`}>Update countdown (minutes)</Label>
            <Input id={`${rowId}-countdown`} name="countdownMinutes" type="number" min={1} max={240} />
          </div>
          <Button type="submit" name="operation" value="set-countdown" variant="outline" disabled={pending}>Set countdown</Button>
          {countdownEndsAt !== null && (
            <Button type="submit" name="operation" value="clear-countdown" formNoValidate variant="outline" disabled={pending}>Clear countdown</Button>
          )}
          <Button type="submit" name="operation" value="left" formNoValidate variant="outline" disabled={pending}>Mark left</Button>
        </form>
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      </div>}
    </article>
  )
}
