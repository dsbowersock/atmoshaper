"use client"

import { useActionState, useState, Fragment, type ReactNode } from "react"
import { saveBookingPolicyAction } from "@/app/calendar/actions"
import { PendingSubmissionForm, PendingSubmitButton } from "@/components/forms/pending-submission-form"
import styles from "./booking-settings.module.css"

/** Keeps the response on the submitting form and clears it when the operator starts a new draft. */
export function PracticeBookingPolicyForm({ children }: { children: ReactNode }) {
  const [result, submit, pending] = useActionState(saveBookingPolicyAction, { status: "idle" })
  const [showResult, setShowResult] = useState(true)

  return (
    <PendingSubmissionForm aria-labelledby="practice-booking-policy-title" action={submit} className={styles.panelBody}
      onChange={() => setShowResult(false)} onSubmitCapture={() => setShowResult(true)}>
      {/* After revalidation, reset uncontrolled controls to the newly saved policy. */}
      <Fragment key={result.revision}>{children}</Fragment>
      <div className={styles.actions}>
        <PendingSubmitButton type="submit" pendingLabel="Saving…">Save booking policy</PendingSubmitButton>
        {showResult && !pending && result.status === "saved" && <p role="status" className="text-sm">Booking policy saved.</p>}
        {showResult && !pending && result.status === "error" && <p role="alert" className="text-sm">The save could not be confirmed. Review the policy and try again.</p>}
      </div>
    </PendingSubmissionForm>
  )
}
