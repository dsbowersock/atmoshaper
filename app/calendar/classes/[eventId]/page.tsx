import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { CLASS_ATTENDANCE_LABELS, classAttendanceWindow, staffClassScope } from "@/lib/class-booking"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { calendarDateParts } from "@/lib/calendar-availability"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { prisma } from "@/lib/prisma"
import { CalendarOperatorShell } from "../../calendar-operator-shell"
import { AttendanceForm } from "./attendance-form"

export default async function ClassRosterPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params
  const userId = (await getCurrentRscSession())?.user?.id
  const calendarClass = userId && await isCalendarDatabaseReady() ? await prisma.calendarClass.findFirst({
    where: { eventId, ...staffClassScope(userId) },
    select: {
      capacity: true, roomResource: true, clientVisible: true,
      serviceBufferBeforeMinutes: true, serviceBufferAfterMinutes: true,
      instructor: { select: { name: true } },
      event: { select: { practiceId: true, title: true, startsAt: true, endsAt: true, timezone: true } },
      enrollments: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, attendance: true, practiceClient: {
          select: { displayName: true, user: { select: { name: true, email: true } } },
        } },
      },
    },
  }) : null

  if (!calendarClass) {
    return <CalendarOperatorShell width="standard"><AppSurface title={<h1>Class roster unavailable</h1>} /></CalendarOperatorShell>
  }

  const { event, enrollments } = calendarClass
  const { startsAt, endsAt } = classAttendanceWindow(calendarClass)
  const date = calendarDateParts(startsAt, event.timezone).date
  const formatter = new Intl.DateTimeFormat(undefined, { timeZone: event.timezone, dateStyle: "medium", timeStyle: "short" })
  const options = Object.entries(CLASS_ATTENDANCE_LABELS)

  return (
    <CalendarOperatorShell width="standard">
      <div><Button asChild variant="outline"><Link href={`/calendar?practice=${encodeURIComponent(event.practiceId)}&date=${date}`}>Back to Calendar</Link></Button></div>
      <AppSurface title={<h1>Class roster</h1>} description={event.title}>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="font-medium">Time</dt><dd>{formatter.formatRange(startsAt, endsAt)}</dd></div>
          <div><dt className="font-medium">Instructor</dt><dd>{calendarClass.instructor.name || "Instructor"}</dd></div>
          <div><dt className="font-medium">Room</dt><dd>{calendarClass.roomResource || "Unassigned"}</dd></div>
          <div><dt className="font-medium">Visibility</dt><dd>{calendarClass.clientVisible ? "Client-facing" : "Practice only"}</dd></div>
          <div><dt className="font-medium">Capacity</dt><dd>{enrollments.length} of {calendarClass.capacity} seats reserved</dd></div>
        </dl>
        {enrollments.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No seats have been reserved.</p> : (
          <ul className="mt-4 divide-y border-y">
            {enrollments.map(({ id, attendance, practiceClient }) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="break-words font-medium">{practiceClient.displayName || practiceClient.user?.name || practiceClient.user?.email || "Participant"}</span>
                <AttendanceForm practiceId={event.practiceId} eventId={eventId} enrollmentId={id} attendance={attendance} options={options} />
              </li>
            ))}
          </ul>
        )}
      </AppSurface>
    </CalendarOperatorShell>
  )
}
