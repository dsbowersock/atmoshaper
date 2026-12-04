"use client"

import { useActionState } from "react"
import { reserveClassSeat } from "@/app/calendar/actions/class-roster"
import { Button } from "@/components/ui/button"

export function ClassSeatForm({ practiceId, classId, startsAt, endsAt, reserved, remaining, dropIn = false }: {
  practiceId: string
  classId: string
  startsAt: string
  endsAt: string
  reserved: boolean
  remaining: number
  dropIn?: boolean
}) {
  const [result, submit, pending] = useActionState(reserveClassSeat.bind(null, practiceId, classId, startsAt, endsAt), { status: "idle" })

  if (reserved || result.status === "reserved") return <p role="status" className="text-sm">Your seat is reserved.</p>
  if (remaining === 0 || result.status === "full") return <p role="status" className="text-sm">This class is full.</p>

  return (
    <form action={submit} className="space-y-2">
      <p className="text-sm">{remaining} {remaining === 1 ? "seat available" : "seats available"}</p>
      <Button type="submit" size="sm" disabled={pending}>{pending ? "Reserving…" : dropIn ? "Reserve a drop-in seat" : "Reserve a seat"}</Button>
      {result.message && <p role="alert" className="text-sm text-destructive">{result.message}</p>}
    </form>
  )
}
