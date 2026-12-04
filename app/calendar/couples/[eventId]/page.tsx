import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { calendarDateParts } from "@/lib/calendar-availability"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { CalendarOperatorShell } from "../../calendar-operator-shell"
import { readCouplesBookingChange } from "../../actions/couples-booking"
import { submitCouplesBookingChange } from "./actions"
import { ChangeCouplesAttendee, ChangeCouplesTherapist } from "./couples-change-form"

export default async function CouplesBookingChangePage({ params, searchParams }: {
  params: Promise<{ eventId: string }>
  searchParams: Promise<{ practice?: string }>
}) {
  const [{ eventId }, { practice }, session] = await Promise.all([params, searchParams, getCurrentRscSession()])
  const userId = session?.user?.id
  const model = userId && typeof practice === "string" && practice.length <= 191 && eventId.length <= 191
    && await isCalendarDatabaseReady() ? await readCouplesBookingChange(practice, eventId, userId) : null
  if (!model || !practice) {
    return <CalendarOperatorShell width="standard"><AppSurface title={<h1>Couples booking unavailable</h1>} /></CalendarOperatorShell>
  }

  const { date } = calendarDateParts(model.startsAt, model.timeZone)
  const time = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: model.timeZone }).format(model.startsAt)
  const { revision, attendeeKind, attendeeName, attendeeEmail, canSelectPurchaser, therapistChoices } = model
  return (
    <CalendarOperatorShell width="standard">
      <div><Button asChild variant="outline"><Link href={`/calendar?practice=${encodeURIComponent(practice)}&date=${date}`}>Back to Calendar</Link></Button></div>
      <AppSurface title={<h1>Change couples booking</h1>} description={`${model.serviceName} · ${time}`}>
        <p className="text-sm">Attendee: {model.attendeeLabel}</p>
        <p className="text-sm">Therapist: {model.therapistLabel}</p>
        <div className="grid gap-6 sm:grid-cols-2">
          <ChangeCouplesAttendee save={submitCouplesBookingChange.bind(null, practice, eventId, revision, "attendee")}
            {...{ attendeeKind, attendeeName, attendeeEmail, canSelectPurchaser }} />
          <ChangeCouplesTherapist save={submitCouplesBookingChange.bind(null, practice, eventId, revision, "therapist")} choices={therapistChoices} />
        </div>
      </AppSurface>
    </CalendarOperatorShell>
  )
}
