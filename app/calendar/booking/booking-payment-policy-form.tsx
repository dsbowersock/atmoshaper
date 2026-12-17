"use client"

import type { PracticeBookingPaymentMode } from "@prisma/client"
import { CircleAlert, CircleCheck } from "lucide-react"
import { unstable_rethrow } from "next/navigation"
import { startTransition, useActionState, useState, type FormEvent } from "react"
import { savePracticeBookingPaymentMode, type BookingPaymentPolicyResult } from "@/app/calendar/actions/booking-prepayment"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import styles from "./booking-settings.module.css"

export function BookingPaymentPolicyForm({
  ariaLabelledBy, practiceId, savedMode, prepaymentAvailable, depositAvailable, cardReserveAvailable,
  deposit, cardTerms, waiveWaitlistBookingFees,
}: {
  ariaLabelledBy: string
  practiceId: string
  savedMode: PracticeBookingPaymentMode
  prepaymentAvailable: boolean
  depositAvailable: boolean
  cardReserveAvailable: boolean
  deposit: { kind: "fixed" | "percent"; value: number } | null
  cardTerms: { feeCents: number | null; cancelHours: number | null; graceMinutes: number | null }
  waiveWaitlistBookingFees: boolean
}) {
  const [mode, setMode] = useState(savedMode)
  const [depositKind, setDepositKind] = useState<string>(deposit?.kind ?? "fixed")
  const [depositValue, setDepositValue] = useState(deposit ? (deposit.value / 100).toFixed(2) : "")
  const [fee, setFee] = useState(cardTerms.feeCents == null ? "" : (cardTerms.feeCents / 100).toFixed(2))
  const [notice, setNotice] = useState(String(cardTerms.cancelHours ?? ""))
  const [grace, setGrace] = useState(String(cardTerms.graceMinutes ?? ""))
  const [waive, setWaive] = useState(waiveWaitlistBookingFees)
  const [showResult, setShowResult] = useState(true)
  const [result, submit, pending] = useActionState<BookingPaymentPolicyResult, FormData>(async (previous, data) => {
    try {
      return await savePracticeBookingPaymentMode(previous, data)
    } catch (error) {
      unstable_rethrow(error)
      return { status: "error", message: "The save could not be confirmed. Check your connection and try again." }
    }
  }, { status: "idle" })
  const error = result.status === "error"

  function submitPolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // Keep the selected policy and draft terms when React would otherwise reset the form after the action.
    const formData = new FormData(event.currentTarget)
    setShowResult(true)
    startTransition(() => submit(formData))
  }

  return (
    <form aria-labelledby={ariaLabelledBy} action={submit} onSubmit={submitPolicy} onChange={() => setShowResult(false)} className="space-y-3">
      <input type="hidden" name="practiceId" value={practiceId} />
      <fieldset className="space-y-3" disabled={pending}>
        <div className={styles.field}>
          <Label htmlFor="booking-payment-mode">Payment required when booking</Label>
          <select id="booking-payment-mode" name="bookingPaymentMode" value={mode}
            onChange={(event) => setMode(event.target.value as PracticeBookingPaymentMode)}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm">
            <option value="PAY_AT_APPOINTMENT">Pay at the appointment</option>
            <option value="FULL_PREPAYMENT" disabled={!prepaymentAvailable && savedMode !== "FULL_PREPAYMENT"}>Full prepayment</option>
            <option value="DEPOSIT" disabled={!depositAvailable && savedMode !== "DEPOSIT"}>Deposit</option>
            <option value="CARD_TO_RESERVE" disabled={!cardReserveAvailable && savedMode !== "CARD_TO_RESERVE"}>Card to reserve</option>
          </select>
        </div>
        {mode === "DEPOSIT" && <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Deposit terms</legend>
          <p className="text-sm text-muted-foreground">Clients pay the deposit to confirm and pay the remaining balance at the appointment. The deposit must be at least $0.50 and less than the booking total.</p>
          <Label htmlFor="booking-deposit-kind">Deposit type</Label>
          <select id="booking-deposit-kind" name="depositKind" className="block rounded-md border bg-background p-2"
            value={depositKind} onChange={(event) => setDepositKind(event.target.value)}>
            <option value="fixed">Fixed amount in USD</option>
            <option value="percent">Percentage</option>
          </select>
          <Label htmlFor="booking-deposit-value">Deposit value</Label>
          <Input id="booking-deposit-value" name="depositValue" inputMode="decimal" className="max-w-xs" required
            value={depositValue} onChange={(event) => setDepositValue(event.target.value)} />
        </fieldset>}
        {mode === "CARD_TO_RESERVE" && <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Card to reserve terms</legend>
          <p className="text-sm text-muted-foreground">Clients save a card to confirm. The maximum late cancellation or no-show fee is capped at each appointment price.</p>
          <Label htmlFor="card-reserve-fee">Maximum fee in US dollars</Label>
          <Input id="card-reserve-fee" name="cardReserveFee" inputMode="decimal" className="max-w-xs" required
            value={fee} onChange={(event) => setFee(event.target.value)} />
          <Label htmlFor="card-reserve-notice">Cancellation notice in hours</Label>
          <Input id="card-reserve-notice" name="cardReserveCancelHours" type="number" className="max-w-xs" min="0" max="720"
            required value={notice} onChange={(event) => setNotice(event.target.value)} />
          <Label htmlFor="card-reserve-grace">No-show grace in minutes</Label>
          <Input id="card-reserve-grace" name="cardReserveGraceMinutes" type="number" className="max-w-xs" min="0" max="1440"
            required value={grace} onChange={(event) => setGrace(event.target.value)} />
          <label className="flex items-start gap-2">
            <input className="mt-1" type="checkbox" name="waiveWaitlistBookingFees"
              checked={waive} onChange={(event) => setWaive(event.target.checked)} />
            <span>Waive late cancellation and no-show fees for future bookings claimed through a waitlist opening.</span>
          </label>
        </fieldset>}
        {!prepaymentAvailable && <p className="text-sm text-muted-foreground">Full prepayment is unavailable until online payment and its hold are configured.</p>}
        <div className={styles.actions}>
          <Button type="submit" disabled={pending}>{pending ? "Saving payment policy…" : "Save payment policy"}</Button>
        </div>
      </fieldset>
      {showResult && !pending && result.message && <Alert role={error ? "alert" : "status"} variant={error ? "destructive" : "default"}
        className={error ? undefined : "border-primary/50"}>
        {error ? <CircleAlert aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}
        <AlertDescription>{result.message}</AlertDescription>
      </Alert>}
    </form>
  )
}
