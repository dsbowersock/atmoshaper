import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { activeClassGroupHold, CLASS_ATTENDANCE_LABELS, classAttendanceWindow, classAttendeeStatus, classRosterPath, currentClassAttendeeCommitment, staffClassScope } from "@/lib/class-booking"
import { allowsCalendarLocation, calendarAccessForMember, canChangeCalendarLocation } from "@/lib/calendar-location-permissions"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { calendarDateParts } from "@/lib/calendar-availability"
import { canRescheduleCalendarEvent } from "@/lib/calendar-workspace"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { prisma } from "@/lib/prisma"
import { CalendarOperatorShell } from "../../calendar-operator-shell"
import { CapacityOverrideForm } from "./capacity-override-form"
import { AttendanceForm } from "./attendance-form"
import { SessionTimeForm } from "./session-time-form"

export default async function ClassRosterPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params
  const now = new Date()
  const userId = (await getCurrentRscSession())?.user?.id
  const calendarClass = userId && await isCalendarDatabaseReady() ? await prisma.calendarClass.findFirst({
    where: { eventId, ...staffClassScope(userId) },
    select: {
      id: true, capacity: true, roomResource: true, roomResourceId: true, clientVisible: true, seriesId: true, enrollmentStatus: true,
      serviceBufferBeforeMinutes: true, serviceBufferAfterMinutes: true,
      instructor: { select: { name: true } },
      event: { select: {
        practiceId: true, title: true, startsAt: true, endsAt: true, timezone: true,
        kind: true, status: true, ownerUserId: true, blocksAvailability: true,
        practice: { select: {
          calendarRoleDefaults: true,
          memberships: { where: { userId }, select: { role: true, calendarAccessOverride: true }, take: 1 },
        } },
      } },
      groupOrders: {
        where: activeClassGroupHold(now),
        select: { seatCount: true },
      },
      attendeeShares: {
        where: currentClassAttendeeCommitment(now),
        orderBy: [{ group: { createdAt: "asc" } }, { position: "asc" }],
        select: { id: true, attendeeName: true, holdUntil: true,
          attempts: { where: { status: { in: ["PENDING", "PAID"] } }, select: { status: true } },
        },
      },
      enrollments: {
        orderBy: [{ createdAt: "asc" }, { groupPosition: "asc" }, { id: "asc" }],
        select: { id: true, attendance: true, attendeeName: true, courseEnrollment: true, practiceClient: {
          select: { displayName: true, user: { select: { name: true, email: true } } },
        } },
      },
    },
  }) : null

  const member = calendarClass?.event.practice.memberships[0]
  const access = calendarAccessForMember({ role: "", ...member, practice: calendarClass?.event.practice })
  if (!calendarClass || !userId || !allowsCalendarLocation(access.view, null)) {
    return <CalendarOperatorShell width="standard"><AppSurface title={<h1>Class roster unavailable</h1>} /></CalendarOperatorShell>
  }

  const { event, enrollments } = calendarClass
  const attendeePayments = calendarClass.attendeeShares.map((share) => ({ ...share, status: classAttendeeStatus(share, now) }))
  const attendeeHeld = attendeePayments.filter(({ status }) => status === "Pending payment").length
  const held = calendarClass.groupOrders.reduce((total, order) => total + order.seatCount, 0)
  const { startsAt, endsAt } = classAttendanceWindow(calendarClass)
  const { date, minute } = calendarDateParts(startsAt, event.timezone)
  const formatter = new Intl.DateTimeFormat(undefined, { timeZone: event.timezone, dateStyle: "medium", timeStyle: "short" })
  const options = Object.entries(CLASS_ATTENDANCE_LABELS)
  const sessions = calendarClass.seriesId ? await prisma.calendarClass.findMany({
    where: { seriesId: calendarClass.seriesId, event: { practiceId: event.practiceId }, ...staffClassScope(userId) },
    orderBy: { seriesPosition: "asc" },
    select: {
      eventId: true, seriesPosition: true, serviceBufferBeforeMinutes: true, serviceBufferAfterMinutes: true,
      event: { select: { startsAt: true, endsAt: true } },
    },
  }) : []
  const canChange = canChangeCalendarLocation(access, null)
  const canMove = canChange && calendarClass.seriesId && canRescheduleCalendarEvent({ role: member?.role, actorUserId: userId, event })
  const canOverride = canChange && allowsCalendarLocation(access.overrideCapacity, null)
    && calendarClass.roomResourceId && calendarClass.enrollmentStatus === "OPEN"
    && event.status === "CONFIRMED" && event.blocksAvailability && startsAt > new Date()
    && enrollments.length >= calendarClass.capacity
  const additionalClients = canOverride ? await prisma.practiceClient.findMany({
    where: { practiceId: event.practiceId, classEnrollments: { none: { classId: calendarClass.id } } },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: 100,
    select: { id: true, displayName: true, user: { select: { name: true, email: true } } },
  }) : []
  const localStart = `${date}T${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`

  return (
    <CalendarOperatorShell width="standard">
      <div><Button asChild variant="outline"><Link href={`/calendar?practice=${encodeURIComponent(event.practiceId)}&date=${date}`}>Back to Calendar</Link></Button></div>
      <AppSurface title={<h1>Class roster</h1>} description={event.title}>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="font-medium">Time</dt><dd>{formatter.formatRange(startsAt, endsAt)}</dd></div>
          <div><dt className="font-medium">Instructor</dt><dd>{calendarClass.instructor.name || "Instructor"}</dd></div>
          <div><dt className="font-medium">Room</dt><dd>{calendarClass.roomResource || "Unassigned"}</dd></div>
          <div><dt className="font-medium">Visibility</dt><dd>{calendarClass.clientVisible ? "Client-facing" : "Practice only"}</dd></div>
          <div><dt className="font-medium">Capacity</dt><dd>{enrollments.length > calendarClass.capacity
            ? `${enrollments.length} reserved · published capacity ${calendarClass.capacity}`
            : `${enrollments.length} of ${calendarClass.capacity} seats reserved`}</dd></div>
        </dl>
        {sessions.length > 1 && (
          <nav aria-label="Class sessions" className="mt-4">
            <h2 className="text-sm font-medium">Class sessions</h2>
            <ul className="mt-2 space-y-2 text-sm">
              {sessions.map((session) => {
                const label = `Session ${session.seriesPosition} · ${formatter.format(classAttendanceWindow(session).startsAt)}`
                return (
                  <li key={session.eventId}>
                    {session.eventId === eventId
                      ? <span aria-current="page">{label}</span>
                      : <Link href={classRosterPath(session.eventId)} className="text-primary underline">{label}</Link>}
                  </li>
                )
              })}
            </ul>
          </nav>
        )}
        {held > 0 && <p className="mt-4 text-sm text-muted-foreground">{held} {held === 1 ? "seat held" : "seats held"} for group checkout.</p>}
        {attendeePayments.length > 0 && (
          <section className="mt-4" aria-label="Attendee payment commitments">
            <h2 className="text-sm font-medium">Attendee payments</h2>
            {attendeeHeld > 0 && <p className="text-sm text-muted-foreground">{attendeeHeld} {attendeeHeld === 1 ? "seat held" : "seats held"} for attendee payment.</p>}
            <ul className="mt-2 divide-y border-y text-sm">
              {attendeePayments.map(({ id, attendeeName, status }) => (
                <li key={id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="break-words">{attendeeName}</span>
                  <span>{status}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {canMove && (enrollments.length === 0 && held === 0 && attendeeHeld === 0
          ? <SessionTimeForm eventId={eventId} reservationStart={event.startsAt.toISOString()} reservationEnd={event.endsAt.toISOString()}
              localStart={localStart} timezone={event.timezone} />
          : <p className="mt-4 text-sm text-muted-foreground">This session time is held for enrolled participants.</p>)}
        {enrollments.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No seats have been reserved.</p> : (
          <ul className="mt-4 divide-y border-y">
            {enrollments.map(({ id, attendance, attendeeName, courseEnrollment, practiceClient }) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <span className="break-words font-medium">{attendeeName || practiceClient?.displayName || practiceClient?.user?.name || practiceClient?.user?.email || "Participant"}</span>
                  {courseEnrollment && <div className="text-sm text-muted-foreground">Course enrollment</div>}
                </div>
                {canChange
                  ? <AttendanceForm practiceId={event.practiceId} eventId={eventId} enrollmentId={id} attendance={attendance} options={options} />
                  : <span>{CLASS_ATTENDANCE_LABELS[attendance]}</span>}
              </li>
            ))}
          </ul>
        )}
        {additionalClients.length > 0 && <CapacityOverrideForm practiceId={event.practiceId} eventId={eventId}
          startsAt={event.startsAt.toISOString()} endsAt={event.endsAt.toISOString()}
          clients={additionalClients.map(({ id, displayName, user }) => ({ id, label: displayName || user?.name || user?.email || "Participant" }))} />}
      </AppSurface>
    </CalendarOperatorShell>
  )
}
