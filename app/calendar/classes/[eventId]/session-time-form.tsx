"use client"

import { useActionState, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { moveClassSession } from "../../actions/class-roster"

export function SessionTimeForm({ eventId, reservationStart, reservationEnd, localStart, timezone }: {
  eventId: string
  reservationStart: string
  reservationEnd: string
  localStart: string
  timezone: string
}) {
  const [start, setStart] = useState(localStart)
  const [result, submit, pending] = useActionState(
    moveClassSession.bind(null, eventId, reservationStart, reservationEnd),
    { status: "idle" },
  )

  return (
    <form action={submit} className="mt-4 max-w-sm space-y-2 border-t pt-4">
      <Label htmlFor="session-start">New session start</Label>
      <Input id="session-start" name="startsAt" type="datetime-local" required aria-describedby="session-time-zone"
        value={start} onChange={(event) => setStart(event.target.value)} />
      <p id="session-time-zone" className="text-sm text-muted-foreground">Session times use {timezone}.</p>
      <Button type="submit" variant="outline" disabled={pending || start === localStart}>
        {pending ? "Moving session…" : "Move this session"}
      </Button>
      {result.message && <p className="text-sm" role={result.status === "error" ? "alert" : "status"}>{result.message}</p>}
    </form>
  )
}
