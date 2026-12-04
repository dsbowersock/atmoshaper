"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import { manageClassGroupCheckout } from "../actions"

export function CheckoutControls({ orderId }: { orderId: string }) {
  const [result, submit, pending] = useActionState(manageClassGroupCheckout.bind(null, orderId), {})
  return (
    <form action={submit} className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="intent" value="checkout" disabled={pending}>
          {pending ? "Checking checkout…" : "Open Stripe Checkout"}
        </Button>
        <Button type="submit" variant="outline" name="intent" value="cancel" disabled={pending}>Cancel checkout</Button>
      </div>
      {result.message && <p role="alert" className="text-sm text-destructive">{result.message}</p>}
    </form>
  )
}
