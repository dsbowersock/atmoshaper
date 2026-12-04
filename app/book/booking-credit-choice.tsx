"use client"

import type { CreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import { bookingCreditValue, giftCreditAmountDue, type BookingCreditChoice, type BookingCreditReceipt } from "@/lib/practice-payments/booking-credit-terms"

function creditMoney(currency: string, amountCents = 0) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amountCents / 100)
}

function creditUnits(units: number) {
  return `${units} ${units === 1 ? "unit" : "units"} remaining`
}

export function BookingCreditSelectionField({ label, choices, value, onChange, disabled, required = false }: {
  label: string
  choices: BookingCreditChoice[]
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  required?: boolean
}) {
  if (choices.length === 0) return null
  const selection = choices.find((choice) => bookingCreditValue(choice) === value)
  return (
    <div className="my-3 space-y-1 text-sm">
      <label className="grid gap-1">
        {label}
        <select className="w-full rounded-md border bg-background px-2 py-1" name="bookingCredit"
          value={value} onChange={(event) => onChange(event.currentTarget.value)} disabled={disabled} required={required}>
          <option value="" disabled={required}>{required ? "Select a pass or package" : "Continue without credit"}</option>
          {choices.map((choice) => <option key={choice.id} value={bookingCreditValue(choice)}>
            {choice.label} · {choice.remainingCents === undefined ? creditUnits(choice.remainingUnits)
              : `${creditMoney(choice.currency, choice.remainingCents)} available`}
          </option>)}
        </select>
      </label>
      {selection && <p aria-live="polite">
        {creditMoney(selection.currency, giftCreditAmountDue(selection))} due for this service.{" "}
        {selection.remainingCents === undefined ? creditUnits(selection.remainingUnits - 1)
          : `${creditMoney(selection.currency, selection.remainingCents - selection.amountCents)} gift credit remaining`} after booking.
      </p>}
      {selection?.cancellationPolicy && <BookingCreditCancellationTerms policy={selection.cancellationPolicy} />}
    </div>
  )
}

export function BookingCreditCancellationTerms({ policy }: { policy: CreditCancellationPolicy }) {
  const result = (restore: boolean) => restore ? "credit returned" : "credit retained"
  return <ul className="list-disc space-y-1 pl-5 text-sm">
    <li>Cancellation at least {policy.cancellationHours} {policy.cancellationHours === 1 ? "hour" : "hours"} before the start: {result(policy.ordinary)}.</li>
    <li>Late cancellation: {result(policy.late)}.</li>
    <li>No-show: {result(policy.noShow)}.</li>
  </ul>
}

export function BookingCreditReceiptSummary({ credit, remainderPaid }: { credit: BookingCreditReceipt; remainderPaid?: boolean }) {
  if (credit.cancellation === "restored") {
    return <p className="text-sm">{credit.giftState ? creditMoney(credit.currency, credit.amountCents) : "1 unit"} returned to {credit.label}.</p>
  }
  if (credit.cancellation === "retained") {
    return <p className="text-sm">{credit.label} credit was retained under the accepted booking policy.</p>
  }
  if (credit.giftState === "RELEASED") {
    return <p className="text-sm">{creditMoney(credit.currency, credit.amountCents)} returned to {credit.label}.</p>
  }
  if (credit.remainingCents !== undefined) {
    const amountDue = giftCreditAmountDue(credit)
    const applied = credit.giftState === "RESERVED" ? "reserved" : "applied"
    return <p className="text-sm">
      {creditMoney(credit.currency, credit.amountCents)} from {credit.label} {applied}.{" "}
      {remainderPaid && amountDue > 0 ? `${creditMoney(credit.currency, amountDue)} paid.`
        : `${creditMoney(credit.currency, amountDue)} due for this service.`}{" "}
      {creditMoney(credit.currency, credit.remainingCents)} gift credit remaining after booking.
    </p>
  }
  return <p className="text-sm">{credit.label} applied. {creditMoney(credit.currency)} due for this service. {creditUnits(credit.remainingUnits)} after booking.</p>
}
