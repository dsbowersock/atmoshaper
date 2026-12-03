import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import type { listPracticeAppointmentHandoffs } from "@/lib/practice-departures"
import { updateAppointmentHandoffAction } from "./actions"

type Handoff = Awaited<ReturnType<typeof listPracticeAppointmentHandoffs>>[number]

const descriptions = {
  OWNER_RESOLUTION: "The practice will arrange coverage or cancel the appointment.",
  PENDING_SETUP: "The practitioner needs an independent workspace and a location if the original venue was known.",
  AWAITING_CLIENT: "The appointment change is waiting for client confirmation.",
  TRANSFERRED: "The appointment is with the practitioner’s independent practice.",
  RESOLVED: "This appointment has a new therapist at the original practice.",
  CANCELLED: "This appointment was cancelled.",
}

export function HandoffTerms({ terms, timeZone, includeYear = false }: {
  terms: Pick<Handoff["original"], "startsAt" | "endsAt" | "location" | "merchantLabel">
  timeZone: string
  includeYear?: boolean
}) {
  const dayAndTime = new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
    year: includeYear ? "numeric" : undefined,
  })
  return (
    <div className="space-y-1 text-sm">
      <p>{dayAndTime.formatRange(terms.startsAt, terms.endsAt)}</p>
      <p>Location · {terms.location || "Contact the practice for the location"}</p>
      <p>Charging business · {terms.merchantLabel || "Contact the practice"}</p>
    </div>
  )
}

/** The forms post a displayed revision; loading the page cannot accept changed terms. */
export function AppointmentHandoffCard({ handoff, practiceId, guest, therapists = [] }: {
  handoff: Handoff
  practiceId?: string
  guest?: string
  therapists?: { id: string; label: string }[]
}) {
  const ownerResolution = handoff.role === "owner" && handoff.state === "OWNER_RESOLUTION"
  // A pending handoff with saved terms is waiting for the original Square checkout.
  const pendingSquareHandoff = handoff.state === "PENDING_SETUP" && Boolean(handoff.proposed)
  const withdrawn = handoff.state === "CANCELLED" && handoff.kind && handoff.appointmentStatus !== "CANCELLED"
  const venueConfirmed = handoff.kind === "VENUE" && handoff.state === "RESOLVED"
  const canWithdraw = (handoff.role === "owner" || (handoff.role === "practitioner" && handoff.kind === "LAPSE"))
    && handoff.kind && handoff.state === "AWAITING_CLIENT" && practiceId
  const description = pendingSquareHandoff
    ? "The transfer was paused while Square Checkout was unresolved. The practitioner can resume the handoff after Square confirms the payment outcome."
    : withdrawn ? "The proposed change has been withdrawn." : venueConfirmed ? "The client confirmed the new venue." : descriptions[handoff.state]
  const pendingSetup = handoff.role === "practitioner" && handoff.state === "PENDING_SETUP"
  const practitionerReview = handoff.role === "practitioner" && handoff.state === "AWAITING_CLIENT" && !handoff.kind
  const clientConfirmation = handoff.role === "client" && handoff.state === "AWAITING_CLIENT"
  const notice = handoff.notice
  const independentPracticeId = handoff.independentPracticeId
  const transferred = handoff.role === "practitioner" && handoff.state === "TRANSFERRED" && independentPracticeId
  const destinationControls = transferred && practiceId === independentPracticeId
  const canRetryNotice = notice?.hasEmail && notice.unexpired && !notice.attempted && !notice.delivered
    && process.env.PRACTICE_HANDOFF_EMAIL_ENABLED === "1"
  return (
    <AppSurface id={handoff.id} title={handoff.serviceName} description={description}>
      <div className="grid gap-4">
        <p className="text-sm">{handoff.sourceName}{handoff.clientName && ` · ${handoff.clientName}`}</p>
        {handoff.state === "TRANSFERRED" && <p className="text-sm">
          {handoff.appointmentStatus === "REQUESTED" ? "Appointment awaiting practitioner approval." : "Appointment confirmed."}
        </p>}
        <section aria-label="Original appointment">
          <h3 className="font-medium">Original appointment</h3>
          <HandoffTerms terms={handoff.original} timeZone={handoff.timeZone} />
        </section>
        {handoff.proposed && <section aria-label="Handoff terms">
          <h3 className="font-medium">{(handoff.state === "TRANSFERRED" || venueConfirmed) ? "Current appointment" : "Proposed appointment"}</h3>
          <HandoffTerms terms={handoff.proposed} timeZone={handoff.timeZone} />
        </section>}
        {handoff.kind === "LAPSE" && handoff.proposed && (handoff.original.merchantLabel !== handoff.proposed.merchantLabel
          || handoff.original.merchantPracticeId !== handoff.proposed.merchantPracticeId) && (
          <p className="text-sm">Payments already collected stay with the original business. If a balance is due to the new business, pay it at the appointment.</p>
        )}
        {notice && <p className="text-sm">
          {notice.delivered ? "Client notice sent by email." : notice.account ? "Notice available in the client’s AtmoShaper account."
            : notice.attempted ? "Guest email delivery could not be confirmed. Follow up with the client."
              : notice.hasEmail ? "Guest notice is awaiting email delivery." : "Contact the client using your existing booking records."}
        </p>}
        {pendingSetup && !pendingSquareHandoff && <Link className="text-sm underline" href="/calendar?setup=independent">Set up an independent practice</Link>}
        {transferred && !destinationControls && <Link className="text-sm underline" href={calendarPracticeHref(`/calendar/handoffs#${handoff.id}`, independentPracticeId || undefined)}>
          Open appointment in independent practice
        </Link>}
        {(ownerResolution || pendingSetup || practitionerReview || clientConfirmation || destinationControls || canRetryNotice || canWithdraw) && (
          <form action={updateAppointmentHandoffAction} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="handoffId" value={handoff.id} />
            <input type="hidden" name="revision" value={handoff.revision} />
            {practiceId && <input type="hidden" name="practiceId" value={practiceId} />}
            {guest && <input type="hidden" name="guest" value={guest} />}
            {ownerResolution && <>
              {therapists.length > 0 && <>
                <label className="grid gap-1 text-sm">Replacement therapist
                  <select name="therapistId" className="rounded-md border bg-background p-2">
                    {therapists.map((therapist) => <option key={therapist.id} value={therapist.id}>{therapist.label}</option>)}
                  </select>
                </label>
                <Button type="submit" name="operation" value="reassign">Reassign at original time</Button>
              </>}
              <Button type="submit" name="operation" value="cancel" variant="destructive">Cancel appointment</Button>
            </>}
            {pendingSetup && <Button type="submit" name="operation" value="claim">Move to my independent practice</Button>}
            {practitionerReview && <Button type="submit" name="operation" value="refresh" variant="outline">Refresh proposed terms</Button>}
            {clientConfirmation && <Button type="submit" name="operation" value="confirm">Confirm appointment changes</Button>}
            {destinationControls && handoff.appointmentStatus === "REQUESTED" && <>
              <Button type="submit" name="operation" value="approve">Approve request</Button>
              <Button type="submit" name="operation" value="decline" variant="destructive">Decline request</Button>
            </>}
            {destinationControls && handoff.appointmentStatus === "CONFIRMED" &&
              <Button type="submit" name="operation" value="cancel" variant="destructive">Cancel appointment</Button>}
            {canWithdraw && <Button type="submit" name="operation" value="revoke-proposal" variant="outline">Withdraw proposal</Button>}
            {canRetryNotice && <Button type="submit" name="operation" value="retry-notice" variant="outline">Send client notice</Button>}
          </form>
        )}
      </div>
    </AppSurface>
  )
}
