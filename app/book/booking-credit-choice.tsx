"use client"

import { bookingCreditValue, type BookingCreditChoice, type BookingCreditReceipt } from "@/lib/practice-payments/booking-credit-terms"

function noServiceCharge(currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(0)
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
            {choice.label} · {creditUnits(choice.remainingUnits)}
          </option>)}
        </select>
      </label>
      {selection && <p>{noServiceCharge(selection.currency)} due for this service. {creditUnits(selection.remainingUnits - 1)} after booking.</p>}
    </div>
  )
}

export function BookingCreditReceiptSummary({ credit }: { credit: BookingCreditReceipt }) {
  return <p className="text-sm">{credit.label} applied. {noServiceCharge(credit.currency)} due for this service. {creditUnits(credit.remainingUnits)} after booking.</p>
}
