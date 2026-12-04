"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import { overrideClassCapacity } from "../../actions/class-capacity"

export function CapacityOverrideForm({ practiceId, eventId, startsAt, endsAt, clients }: {
  practiceId: string
  eventId: string
  startsAt: string
  endsAt: string
  clients: { id: string; label: string }[]
}) {
  const [result, submit, pending] = useActionState(
    overrideClassCapacity.bind(null, practiceId, eventId, startsAt, endsAt), { status: "idle" },
  )
  return (
    <form action={submit} className="mt-4 space-y-3 rounded-md border p-3">
      <h2 className="font-semibold">Reserve an additional seat</h2>
      <p className="text-sm text-muted-foreground">Confirm that the instructor and room can accommodate this participant.</p>
      <label className="block space-y-1 text-sm">
        <span>Participant</span>
        <select required name="clientId" defaultValue="" className="block max-w-full rounded-md border bg-background px-2 py-1">
          <option value="">Choose a practice client</option>
          {clients.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">
        <span>Override reason</span>
        <select required name="reason" defaultValue="" className="block max-w-full rounded-md border bg-background px-2 py-1">
          <option value="">Choose a reason</option>
          <option value="room-setup-verified">Room setup verified</option>
          <option value="approved-exception">Practice-approved exception</option>
        </select>
      </label>
      <Button type="submit" variant="outline" disabled={pending}>Reserve additional seat</Button>
      {result.message && <p role={result.status === "error" ? "alert" : "status"} className="text-sm">{result.message}</p>}
    </form>
  )
}
