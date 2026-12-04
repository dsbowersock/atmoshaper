import Link from "next/link"
import { notFound } from "next/navigation"
import { AppSurface, appInsetClassName } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { appointmentOccurrenceTime } from "@/lib/appointment-series-display"
import { calendarDateParts } from "@/lib/calendar"
import { calendarLocationWhere } from "@/lib/calendar-location-permissions"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { getCalendarLocationAccess, STAFF_ROLES } from "../../actions/access"
import { CalendarOperatorShell } from "../../calendar-operator-shell"

export default async function AppointmentSeriesPage({
  params, searchParams,
}: {
  params: Promise<{ seriesId: string }>
  searchParams: Promise<{ practice?: string }>
}) {
  const [{ seriesId }, { practice: practiceId }, session] = await Promise.all([params, searchParams, getCurrentRscSession()])
  if (!practiceId || !session?.user?.id || !await isCalendarDatabaseReady()) notFound()
  const access = await getCalendarLocationAccess(prisma, practiceId, session.user.id)
  if (!STAFF_ROLES.some((role) => role === access.role)) notFound()

  // Apply the current view scope before reading details. A later location move may hide individual entries.
  const appointments = await prisma.appointment.findMany({
    where: { practiceId, seriesId, ...calendarLocationWhere(access.view) },
    select: {
      id: true, startsAt: true, endsAt: true, status: true, bookingTimezone: true, bookingLocation: true,
      event: { select: { title: true, timezone: true } },
      practice: { select: { timezone: true } },
    },
    orderBy: { startsAt: "asc" },
  })
  if (!appointments.length) notFound()

  const calendarUrl = `/calendar?practice=${encodeURIComponent(practiceId)}`
  return (
    <CalendarOperatorShell width="standard">
      <div className="flex justify-end">
        <Button asChild variant="outline"><Link href={calendarUrl}>Back to Calendar</Link></Button>
      </div>
      <AppSurface title={<h1>Appointment series</h1>}>
        <ul className="space-y-2">
          {appointments.map(({ id, event, practice, startsAt, endsAt, status, bookingTimezone, bookingLocation }) => {
            const timezone = bookingTimezone ?? event.timezone
            const date = calendarDateParts(startsAt, timezone).date
            const calendarDate = calendarDateParts(startsAt, practice.timezone).date
            return (
              <li key={id} className={`${appInsetClassName} flex flex-wrap items-center justify-between gap-3 p-3`}>
                <div>
                  <p className="font-medium">{event.title}</p>
                  <p>{date} · {appointmentOccurrenceTime(startsAt, endsAt, timezone)}</p>
                  <p className="text-sm text-muted-foreground">
                    {bookingLocation && `${bookingLocation} · `}{timezone} · {status.toLowerCase().replaceAll("_", " ")}
                  </p>
                </div>
                <Button variant="outline" asChild>
                  <Link href={`${calendarUrl}&date=${calendarDate}`}>View on Calendar</Link>
                </Button>
              </li>
            )
          })}
        </ul>
      </AppSurface>
    </CalendarOperatorShell>
  )
}
