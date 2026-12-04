"use client"

import Link from "next/link"
import { useEffect, useRef, useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { appointmentProgressLabel, type AppointmentProgress } from "@/lib/appointment-progress"
import { updateCalendarAppointmentProgress, type CalendarAppointmentCommand } from "./actions/appointment-progress"
import type { CreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import { BookingCreditCancellationTerms } from "@/app/book/booking-credit-choice"
import { MobileVisitCalendarSummary, type CalendarMobileVisit } from "./mobile-visit-calendar-details"

export type CalendarAppointmentProgress = AppointmentProgress & {
  scheduledRevision: string
  creditCancellation?: CreditCancellationPolicy
  noShowFrom?: string
}

export function AppointmentProgressDialog({ eventId, practiceId, title, progress, seriesHref, couplesChangeHref, couplesClient, mobileVisit, close, restoreFocus }: {
  eventId: string; practiceId: string; title: string
  progress?: CalendarAppointmentProgress
  seriesHref?: string
  couplesChangeHref?: string
  couplesClient?: string | null
  mobileVisit?: CalendarMobileVisit
  close: () => void
  restoreFocus: (cancelled?: boolean) => void
}) {
  const [message, setMessage] = useState("")
  const [pending, startTransition] = useTransition()
  const [clock, setClock] = useState(Date.now)
  const cancelled = useRef(false)
  const noShowStart = progress?.noShowFrom ? Date.parse(progress.noShowFrom) : Infinity
  const canRecordNoShow = clock >= noShowStart

  useEffect(() => {
    if (!Number.isFinite(noShowStart) || clock >= noShowStart) return
    const wait = Math.min(2 ** 31 - 1, Math.max(0, noShowStart - Date.now()))
    const timer = window.setTimeout(() => setClock(Date.now()), wait)
    return () => window.clearTimeout(timer)
  }, [clock, noShowStart])

  const [outcome, setOutcome] = useState<"cancel-credit-booking" | "record-no-show">()

  function submit(command: CalendarAppointmentCommand) {
    if (!progress) return
    setMessage("")
    startTransition(async () => {
      try {
        const state = await updateCalendarAppointmentProgress({ practiceId, eventId, scheduledRevision: progress.scheduledRevision, command })
        if (!state) setMessage("Appointment progress is unavailable. Refresh Calendar and try again.")
        else if (state === "CANCELLED" || state === "NO_SHOW") {
          cancelled.current = state === "CANCELLED"
          close()
        }
      } catch {
        setMessage("Appointment progress could not be saved. Try again.")
      }
    })
  }

  return <Dialog open onOpenChange={(open) => { if (!open) close() }}>
    <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(cancelled.current) }}>
      <DialogHeader>
        <DialogTitle>{progress ? "Appointment progress" : "Appointment details"}</DialogTitle>
        <DialogDescription>{title}</DialogDescription>
      </DialogHeader>
      {mobileVisit && <MobileVisitCalendarSummary visit={mobileVisit} />}
      {progress && <>
        <p role="status" className="text-sm">{appointmentProgressLabel(progress.state)}</p>
        {(progress.canCheckIn || progress.canStartService) && <div className="flex flex-wrap gap-2">
          {progress.canCheckIn && <Button disabled={pending} onClick={() => submit("check-in")}>Check in</Button>}
          {progress.canStartService && <Button disabled={pending} onClick={() => submit("start-service")}>Start service</Button>}
        </div>}
      </>}
      {progress?.creditCancellation && !outcome && <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={pending} onClick={() => setOutcome("cancel-credit-booking")}>Cancel appointment</Button>
        {canRecordNoShow && <Button variant="outline" disabled={pending} onClick={() => setOutcome("record-no-show")}>Record no-show</Button>}
      </div>}
      {progress?.creditCancellation && outcome && <div className="space-y-3 rounded-md border p-3">
        <BookingCreditCancellationTerms policy={progress.creditCancellation} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={pending} onClick={() => setOutcome(undefined)}>Back</Button>
          <Button variant="destructive" disabled={pending} onClick={() => submit(outcome)}>
            {outcome === "record-no-show" ? "Confirm no-show" : "Confirm cancellation"}
          </Button>
        </div>
      </div>}
      {(seriesHref || couplesChangeHref) && <div className="flex flex-wrap gap-2">
        {seriesHref && <Button variant="outline" asChild><Link href={seriesHref}>Appointment series</Link></Button>}
        {couplesChangeHref && <Button variant="outline" asChild>
          <Link href={couplesChangeHref} aria-label={`Change couples booking for ${couplesClient || "attendee"}`}>Couples visit</Link>
        </Button>}
      </div>}
      {message && <p role="alert" className="text-sm">{message}</p>}
    </DialogContent>
  </Dialog>
}
