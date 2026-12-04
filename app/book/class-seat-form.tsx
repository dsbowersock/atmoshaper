"use client"

import { useActionState } from "react"
import { manageOwnClassWaitlist } from "@/app/calendar/actions/class-waitlist"
import { reserveClassSeat } from "@/app/calendar/actions/class-roster"
import { Button } from "@/components/ui/button"

export function ClassSeatForm({ practiceId, classId, startsAt, endsAt, reserved, remaining, dropIn = false, waitlist }: {
  practiceId: string
  classId: string
  startsAt: string
  endsAt: string
  reserved: boolean
  remaining: number
  dropIn?: boolean
  waitlist?: { joined: boolean }
}) {
  const [result, submit, pending] = useActionState(reserveClassSeat.bind(null, practiceId, classId, startsAt, endsAt), { status: "idle" })

  if (reserved || result.status === "reserved") return <p role="status" className="text-sm">Your seat is reserved.</p>
  if (waitlist && (waitlist.joined || remaining === 0 || result.status === "full")) {
    return <ClassWaitlistForm practiceId={practiceId} classId={classId} startsAt={startsAt} endsAt={endsAt}
      remaining={waitlist.joined ? remaining : 0} joined={waitlist.joined} />
  }
  if (remaining === 0 || result.status === "full") return <p role="status" className="text-sm">This class is full.</p>

  return (
    <form action={submit} className="space-y-2">
      <p className="text-sm">{remaining} {remaining === 1 ? "seat available" : "seats available"}</p>
      <Button type="submit" size="sm" disabled={pending}>{pending ? "Reserving…" : dropIn ? "Reserve a drop-in seat" : "Reserve a seat"}</Button>
      {result.message && <p role="alert" className="text-sm text-destructive">{result.message}</p>}
    </form>
  )
}

/** Waiting participants can accept a current opening from the same session card. */
function ClassWaitlistForm({ practiceId, classId, startsAt, endsAt, joined, remaining }: {
  practiceId: string; classId: string; startsAt: string; endsAt: string; joined: boolean; remaining: number
}) {
  const [result, submit, pending] = useActionState(
    manageOwnClassWaitlist.bind(null, practiceId, classId, startsAt, endsAt, joined ? "accept" : "join"), { status: "idle" },
  )
  if (result.status === "reserved") return <p role="status" className="text-sm">Your seat is reserved.</p>

  const waiting = joined || result.status === "waiting"
  const seatAvailable = remaining > 0 && result.status !== "full"
  return (
    <div className="space-y-2">
      {waiting && <p role="status" className="text-sm">You are on the class waitlist.</p>}
      {!seatAvailable && <p role="status" className="text-sm">This class is full.</p>}
      {(!waiting || seatAvailable) && (
        <form action={submit}>
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Saving…" : waiting ? "Accept available seat" : "Join class waitlist"}
          </Button>
        </form>
      )}
      {result.status === "error" && <p role="alert" className="text-sm text-destructive">{result.message}</p>}
    </div>
  )
}
