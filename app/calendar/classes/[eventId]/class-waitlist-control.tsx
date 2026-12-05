"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import type { ClassWaitlistState } from "../../actions/class-waitlist"

export function ClassWaitlistControl({ submitAction, label }: {
  submitAction: () => Promise<ClassWaitlistState>
  label: string
}) {
  const [result, submit, pending] = useActionState(submitAction, { status: "idle" })

  return (
    <form action={submit} className="space-y-2">
      <Button type="submit" variant="outline" size="sm" disabled={pending}>{pending ? "Saving…" : label}</Button>
      {result.message && <p role={result.status === "saved" ? "status" : "alert"} className="text-sm">{result.message}</p>}
    </form>
  )
}
