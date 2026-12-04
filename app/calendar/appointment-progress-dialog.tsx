"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { appointmentProgressLabel, type AppointmentProgress } from "@/lib/appointment-progress"
import { updateCalendarAppointmentProgress, type CalendarAppointmentCommand } from "./actions/appointment-progress"
import type { CreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import { BookingCreditCancellationTerms } from "@/app/book/booking-credit-choice"

export type CalendarAppointmentProgress = AppointmentProgress & {
  scheduledRevision: string
  creditCancellation?: CreditCancellationPolicy
  canRecordNoShow?: boolean
}

export function AppointmentProgressDialog({ eventId, practiceId, title, progress, close, restoreFocus }: {
  eventId: string; practiceId: string; title: string
  progress: CalendarAppointmentProgress
  close: () => void
  restoreFocus: () => void
}) {
  const [message, setMessage] = useState("")
  const [pending, startTransition] = useTransition()

  const [outcome, setOutcome] = useState<"cancel-credit-booking" | "record-no-show">()

  function submit(command: CalendarAppointmentCommand) {
    setMessage("")
    startTransition(async () => {
      try {
        const state = await updateCalendarAppointmentProgress({ practiceId, eventId, scheduledRevision: progress.scheduledRevision, command })
        if (!state) setMessage("Appointment progress is unavailable. Refresh Calendar and try again.")
        else if (state === "CANCELLED" || state === "NO_SHOW") close()
      } catch {
        setMessage("Appointment progress could not be saved. Try again.")
      }
    })
  }

  return <Dialog open onOpenChange={(open) => { if (!open) close() }}>
    <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus() }}>
      <DialogHeader>
        <DialogTitle>Appointment progress</DialogTitle>
        <DialogDescription>{title}</DialogDescription>
      </DialogHeader>
      <p role="status" className="text-sm">{appointmentProgressLabel(progress.state)}</p>
      <div className="flex flex-wrap gap-2">
        {progress.canCheckIn && <Button disabled={pending} onClick={() => submit("check-in")}>Check in</Button>}
        {progress.canStartService && <Button disabled={pending} onClick={() => submit("start-service")}>Start service</Button>}
      </div>
      {progress.creditCancellation && !outcome && <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={pending} onClick={() => setOutcome("cancel-credit-booking")}>Cancel appointment</Button>
        {progress.canRecordNoShow && <Button variant="outline" disabled={pending} onClick={() => setOutcome("record-no-show")}>Record no-show</Button>}
      </div>}
      {progress.creditCancellation && outcome && <div className="space-y-3 rounded-md border p-3">
        <BookingCreditCancellationTerms policy={progress.creditCancellation} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={pending} onClick={() => setOutcome(undefined)}>Back</Button>
          <Button variant="destructive" disabled={pending} onClick={() => submit(outcome)}>
            {outcome === "record-no-show" ? "Confirm no-show" : "Confirm cancellation"}
          </Button>
        </div>
      </div>}
      {message && <p role="alert" className="text-sm">{message}</p>}
    </DialogContent>
  </Dialog>
}
