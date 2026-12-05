"use client"

import { useActionState, useState } from "react"
import { Button } from "@/components/ui/button"
import { cancelCreditClassSeat, type ClassActionState } from "@/app/calendar/actions/class-roster"
import type { CreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import { BookingCreditCancellationTerms } from "./booking-credit-choice"

export function CancelCreditClassSeatForm({ practiceId, classId, enrollmentId, startsAt, endsAt, staffEventId = null, policy, onCancel }: {
  practiceId: string
  classId: string
  enrollmentId: string
  startsAt: string
  endsAt: string
  staffEventId?: string | null
  policy: CreditCancellationPolicy
  onCancel?: (message: string) => void
}) {
  const [confirming, setConfirming] = useState(false)
  const [result, submit, pending] = useActionState(async (): Promise<ClassActionState> => {
    // Retrying with the same seat identity can recover a committed cancellation receipt.
    const saved = await cancelCreditClassSeat(practiceId, classId, enrollmentId, startsAt, endsAt, staffEventId)
      .catch((): ClassActionState => ({ status: "error", message: "Could not verify cancellation. Try again." }))
    if (saved.status === "saved") onCancel?.(saved.message ?? "Seat cancelled.")
    return saved
  }, { status: "idle" })

  if (result.status === "saved") return <p role="status" className="text-sm">{result.message}</p>
  if (!confirming) return <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(true)}>Cancel seat</Button>
  return <form action={submit} className="space-y-2">
    <BookingCreditCancellationTerms policy={policy} />
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setConfirming(false)}>Keep seat</Button>
      <Button type="submit" size="sm" variant="destructive" disabled={pending}>
        {pending ? "Cancelling seat…" : "Confirm seat cancellation"}
      </Button>
    </div>
    {result.message && <p role="alert" className="text-sm">{result.message}</p>}
  </form>
}
