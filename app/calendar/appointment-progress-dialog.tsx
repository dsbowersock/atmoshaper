"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { appointmentProgressLabel, type AppointmentProgress } from "@/lib/appointment-progress"
import { updateCalendarAppointmentProgress } from "./actions/appointment-progress"
import type { AppointmentProgressCommand } from "@/lib/appointment-progress-write"

export function AppointmentProgressDialog({ eventId, practiceId, title, progress, close, restoreFocus }: {
  eventId: string; practiceId: string; title: string
  progress: AppointmentProgress & { scheduledRevision: string }
  close: () => void
  restoreFocus: () => void
}) {
  const [message, setMessage] = useState("")
  const [pending, startTransition] = useTransition()

  function submit(command: AppointmentProgressCommand) {
    setMessage("")
    startTransition(async () => {
      try {
        const state = await updateCalendarAppointmentProgress({ practiceId, eventId, scheduledRevision: progress.scheduledRevision, command })
        if (!state) setMessage("Appointment progress is unavailable. Refresh Calendar and try again.")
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
      {message && <p role="alert" className="text-sm">{message}</p>}
    </DialogContent>
  </Dialog>
}
