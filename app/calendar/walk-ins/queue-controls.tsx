"use client"

import Link from "next/link"
import { useActionState, useEffect, useId, useState } from "react"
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
  const [state, action, pending] = useActionState(addWalkIn, {})
  return (
    <form action={action} aria-label="Add walk-in" className="space-y-3">
      <input type="hidden" name="practiceId" value={practiceId} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="walk-in-name">Client name</Label>
          <Input id="walk-in-name" name="clientName" required maxLength={80} autoComplete="off" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="walk-in-countdown">Countdown (minutes)</Label>
          <Input id="walk-in-countdown" name="countdownMinutes" type="number" min={1} max={240} placeholder="Optional" />
        </div>
        {locations.length > 0 && <div className="space-y-2">
          <Label htmlFor="walk-in-location">Arrival location</Label>
          <select id="walk-in-location" name="fixedLocationId" className="block h-9 w-full rounded-md border bg-background px-2 text-sm">
            {canAddUnassigned && <option value="">Without a fixed location</option>}
            {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
        </div>}
      </div>
      <Button type="submit" disabled={pending}>Add walk-in</Button>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    </form>
  )
}

/** Round up partial seconds so the display ends at the persisted deadline. */
function Countdown({ deadline, initialNow }: { deadline: number; initialNow: number }) {
  const [now, setNow] = useState(initialNow)
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000))
  const ticking = seconds > 0
  useEffect(() => {
    if (!ticking) return
    const interval = window.setInterval(() => {
      const currentTime = Date.now()
      setNow(currentTime)
      if (currentTime >= deadline) window.clearInterval(interval)
    }, 1000)
    return () => window.clearInterval(interval)
  }, [deadline, ticking])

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
          <Countdown key={countdownEndsAt} deadline={countdownEndsAt} initialNow={now} />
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
