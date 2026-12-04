"use client"

import { useActionState, useState } from "react"
import { manageOwnClassWaitlist } from "@/app/calendar/actions/class-waitlist"
import { reserveClassSeat, type ClassActionState } from "@/app/calendar/actions/class-roster"
import type { BookingCreditChoice, BookingCreditReceipt } from "@/lib/practice-payments/booking-credit-terms"
import { BookingCreditReceiptSummary, BookingCreditSelectionField } from "./booking-credit-choice"
import { CancelCreditClassSeatForm } from "./cancel-credit-class-seat-form"
import { Button } from "@/components/ui/button"

export function ClassSeatForm({ practiceId, classId, startsAt, endsAt, reserved, remaining, dropIn = false, waitlist, creditChoices, creditReceipt, enrollmentId }: {
  practiceId: string
  classId: string
  startsAt: string
  endsAt: string
  reserved: boolean
  remaining: number
  dropIn?: boolean
  waitlist?: { joined: boolean }
  creditChoices?: BookingCreditChoice[]
  creditReceipt?: BookingCreditReceipt
  enrollmentId?: string
}) {
  const [creditValue, setCreditValue] = useState("")
  const [cancellation, setCancellation] = useState("")
  const reserve = reserveClassSeat.bind(null, practiceId, classId, startsAt, endsAt)
  const reserveWithRecovery = async (previous: ClassActionState, form: FormData): Promise<ClassActionState> => {
    // Form reset can clear the native select after a lost response. Retry the reviewed quote.
    form.set("bookingCredit", creditValue)
    try {
      return await reserve(previous, form)
    } catch {
      // The server may have committed before the connection was lost.
      return { status: "error", message: "Could not verify the seat. Try again." }
    }
  }
  const [result, submit, pending] = useActionState(creditChoices ? reserveWithRecovery : reserve, { status: "idle" })

  if (cancellation) return <p role="status" className="text-sm">{cancellation}</p>
  if (reserved || result.status === "reserved") {
    const credit = result.credit ?? creditReceipt
    const seatId = result.enrollmentId ?? enrollmentId
    return <div className="space-y-2">
      <div role="status"><p className="text-sm">Your seat is reserved.</p>{credit && <BookingCreditReceiptSummary credit={credit} />}</div>
      {seatId && credit?.cancellationPolicy && !credit.cancellation && <CancelCreditClassSeatForm
        practiceId={practiceId} classId={classId} enrollmentId={seatId} startsAt={startsAt} endsAt={endsAt}
        policy={credit.cancellationPolicy} onCancel={setCancellation} />}
    </div>
  }
  if (waitlist && (waitlist.joined || remaining === 0 || result.status === "full")) {
    return <ClassWaitlistForm practiceId={practiceId} classId={classId} startsAt={startsAt} endsAt={endsAt}
      remaining={waitlist.joined ? remaining : 0} joined={waitlist.joined} />
  }
  if (remaining === 0 || result.status === "full") return <p role="status" className="text-sm">This class is full.</p>

  return (
    <form action={submit} className="space-y-2">
      <p className="text-sm">{remaining} {remaining === 1 ? "seat available" : "seats available"}</p>
      {creditChoices && <BookingCreditSelectionField key={result.status} label="Class pass or package" choices={creditChoices} value={creditValue} onChange={setCreditValue} disabled={pending} required />}
      <Button type="submit" size="sm" disabled={pending || Boolean(creditChoices && !creditValue)}>
        {pending ? "Reserving…" : creditChoices ? "Reserve with credit" : dropIn ? "Reserve a drop-in seat" : "Reserve a seat"}
      </Button>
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
