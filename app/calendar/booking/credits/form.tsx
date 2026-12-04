"use client"

import { useActionState, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { recordBookingCreditPurchase } from "./actions"

type Option = { value: string; label: string }

export function BookingCreditPurchaseForm({ practiceId, clients, services }: {
  practiceId: string
  clients: Option[]
  services: Option[]
}) {
  const [state, action, pending] = useActionState(recordBookingCreditPurchase.bind(null, practiceId), { status: "idle" })
  const [kind, setKind] = useState(services.length ? "PASS" : "GIFT")
  const selectClass = "block w-full rounded-md border bg-background px-3 py-2 text-sm"
  return (
    <form action={action} className="grid max-w-xl gap-3 text-sm">
      <label className="grid gap-1">Client
        <select className={selectClass} name="clientId" required defaultValue="">
          <option value="" disabled>Choose a client with an account</option>
          {clients.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="grid gap-1">Purchase type
        <select className={selectClass} name="kind" value={kind} onChange={(event) => setKind(event.currentTarget.value)}>
          {services.length > 0 && <><option value="PASS">Pass</option><option value="PACKAGE">Package</option></>}
          <option value="GIFT">Gift credit</option>
        </select>
      </label>
      {kind === "GIFT" ? <label className="grid gap-1">Gift credit amount (USD)
        <Input name="giftAmount" inputMode="decimal" maxLength={9} required />
      </label> : <>
        <label className="grid gap-1">Covered service
          <select className={selectClass} name="coveredService" required defaultValue="">
            <option value="" disabled>Choose an appointment or class service</option>
            {services.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1">Units purchased
          <Input name="units" type="number" min="1" max="100" step="1" required />
        </label>
      </>}
      <label className="grid gap-1">Purchase name<Input name="label" maxLength={100} required /></label>
      <label className="grid gap-1">Purchase reference<Input name="reference" maxLength={100} required /></label>
      <label className="flex items-start gap-2">
        <input className="mt-1" type="checkbox" name="paid" value="yes" required />
        <span>I confirm the purchase was already paid to this practice. Use a receipt reference without payment card details.</span>
      </label>
      <Button type="submit" className="w-fit" disabled={pending}>{pending ? "Recording…" : "Record completed purchase"}</Button>
      {state.message && <p role={state.status === "error" ? "alert" : "status"}>{state.message}</p>}
    </form>
  )
}
