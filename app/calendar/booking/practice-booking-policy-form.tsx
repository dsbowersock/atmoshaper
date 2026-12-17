"use client"

import { Fragment, startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react"
import { saveBookingPolicyAction, type BookingPolicySaveResult } from "@/app/calendar/actions"
import { Button } from "@/components/ui/button"
import { Loader } from "@/components/ui/loader"
import styles from "./booking-settings.module.css"

/** Keeps the response on the submitting form and clears it when the operator starts a new draft. */
export function PracticeBookingPolicyForm({ children }: { children: ReactNode }) {
  const [result, submit, pending] = useActionState<BookingPolicySaveResult, FormData>(saveBookingPolicyAction, {
    status: "idle",
    refreshed: false,
  })
  const [showResult, setShowResult] = useState(true)

  function submitPolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // Dispatch explicitly so React does not reset the draft when the action returns an error.
    if (pending) return
    const data = new FormData(event.currentTarget)
    setShowResult(true)
    startTransition(() => submit(data))
  }

  return (
    <form aria-labelledby="practice-booking-policy-title" action={submit} className={styles.panelBody}
      onChange={() => setShowResult(false)} onSubmit={submitPolicy}>
      {/* After revalidation, reset uncontrolled controls to the newly saved policy. */}
      <Fragment key={Number(result.refreshed)}>{children}</Fragment>
      <div className={styles.actions}>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? <><Loader size={18} aria-hidden="true" />Saving…</> : "Save booking policy"}
        </Button>
        <span role="status" className="sr-only">{pending ? "Saving…" : ""}</span>
        {showResult && !pending && result.status === "saved" && <p role="status" className="text-sm">Booking policy saved.</p>}
        {showResult && !pending && result.status === "error" && <p role="alert" className="text-sm">The save could not be confirmed. Review the policy and try again.</p>}
      </div>
    </form>
  )
}
