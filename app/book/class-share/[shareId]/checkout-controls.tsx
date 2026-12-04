"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import { manageClassAttendeeCheckout } from "../actions"

export function ShareCheckoutControls({ shareId, startsAt, endsAt, label, canCancel }: {
  shareId: string; startsAt: string; endsAt: string; label: string; canCancel: boolean
}) {
  const [result, submit, pending] = useActionState(manageClassAttendeeCheckout.bind(null, shareId, startsAt, endsAt), {})
  return (
    <form action={submit} className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="intent" value="checkout" disabled={pending}>{pending ? "Checking payment…" : label}</Button>
        {canCancel && <Button type="submit" name="intent" value="cancel" variant="outline" disabled={pending}>Cancel checkout</Button>}
      </div>
      {result.message && <p role="alert" className="text-sm text-destructive">{result.message}</p>}
    </form>
  )
}
