"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { RefundProvider } from "@/lib/practice-payments/refund-authorization"
import { recordAppointmentRefundAuthorization } from "./actions/refund-authorization"

export function RefundAuthorizationForm({ practiceId, appointmentId, provider, receiptKey, paidAmountCents }: {
  practiceId: string
  appointmentId: string
  provider: RefundProvider
  receiptKey: string
  paidAmountCents: number
}) {
  const [state, submit, pending] = useActionState(
    recordAppointmentRefundAuthorization.bind(null, practiceId, appointmentId, provider, receiptKey), { status: "idle" },
  )
  return <form action={submit} className="space-y-3">
    <label className="block max-w-xs space-y-1">
      <span>Refund amount (USD)</span>
      <Input name="refundAmount" type="number" min="0.01" max={(paidAmountCents / 100).toFixed(2)} step="0.01" required />
    </label>
    <Button type="submit" variant="outline" disabled={pending}>Authorize refund</Button>
    {state.message && <p role={state.status === "error" ? "alert" : "status"} className="text-sm">{state.message}</p>}
  </form>
}
