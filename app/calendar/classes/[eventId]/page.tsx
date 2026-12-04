import { CancelCreditClassSeatForm } from "@/app/book/cancel-credit-class-seat-form"
import { readCreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { activeClassGroupHold, CLASS_ATTENDANCE_LABELS, classAttendanceWindow, classAttendeeStatus, classRosterPath, currentClassAttendeeCommitment, offersUnpaidIndividualClassSeats, staffClassScope } from "@/lib/class-booking"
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
import { manageStaffClassWaitlist, setClassWaitlist } from "../../actions/class-waitlist"
import { ClassWaitlistControl } from "./class-waitlist-control"

const capacityClientPageSize = 100

export default async function ClassRosterPage({ params, searchParams }: {
  params: Promise<{ eventId: string }>
  searchParams: Promise<{ clientPage?: string | string[] }>
}) {
  const [{ eventId }, { clientPage }] = await Promise.all([params, searchParams])
  const requestedPage = typeof clientPage === "string" ? Number(clientPage) : 1
  const clientOffset = (requestedPage - 1) * capacityClientPageSize
  const page = Number.isInteger(requestedPage) && requestedPage > 0 && clientOffset < 2 ** 31 ? requestedPage : 1
  const now = new Date()
  const userId = (await getCurrentRscSession())?.user?.id
  const calendarClass = userId && await isCalendarDatabaseReady() ? await prisma.calendarClass.findFirst({
    where: { eventId, ...staffClassScope(userId) },
    select: {
      id: true, capacity: true, roomResource: true, roomResourceId: true, clientVisible: true, seriesId: true, enrollmentStatus: true,
      serviceBufferBeforeMinutes: true, serviceBufferAfterMinutes: true,
      waitlistEnabled: true, groupSeatPriceCents: true, attendeePaidEnabled: true,
      series: { select: { courseEnrollmentEnabled: true, courseDropInAllowed: true } },
      room: { select: { practiceId: true, active: true } },
      instructor: { select: { name: true } },
      event: { select: {
        practiceId: true, title: true, startsAt: true, endsAt: true, timezone: true,
        kind: true, status: true, ownerUserId: true, blocksAvailability: true, visibility: true,
        practice: { select: {
          calendarRoleDefaults: true,
          bookingPolicy: { select: { classWaitlistEnabled: true } },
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
        select: { id: true, attendance: true, attendeeName: true, courseEnrollment: true, groupOrderId: true, attendeeShareId: true,
          creditRedemption: { select: { merchantLabel: true, cancellationPolicy: true, cancellationOutcome: true, creditRestoredAt: true, credit: { select: { kind: true } } } }, practiceClient: {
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
  const showWaitlist = calendarClass.clientVisible && calendarClass.enrollmentStatus === "OPEN"
    && event.kind === "CLASS" && event.status === "CONFIRMED" && event.blocksAvailability && event.visibility === "CLIENT_VISIBLE"
    && calendarClass.room?.active && calendarClass.room.practiceId === event.practiceId && startsAt > now
    && offersUnpaidIndividualClassSeats(calendarClass)
  const practiceWaitlists = event.practice.bookingPolicy?.classWaitlistEnabled === true
  const waitlistOpen = showWaitlist && practiceWaitlists && calendarClass.waitlistEnabled
  const waitlistParams = [event.practiceId, eventId, startsAt.toISOString(), endsAt.toISOString()] as const
  const waitlistEntries = waitlistOpen ? await prisma.calendarClassWaitlistEntry.findMany({
    where: { classId: calendarClass.id, startsAt, endsAt, practiceClient: { practiceId: event.practiceId, userId: { not: null } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, practiceClient: { select: { displayName: true, user: { select: { name: true, email: true } } } } },
  }) : []
  const committedSeats = enrollments.length + held + attendeeHeld
  const canPlace = canChange && committedSeats < calendarClass.capacity
  const canMove = canChange && calendarClass.seriesId && canRescheduleCalendarEvent({ role: member?.role, actorUserId: userId, event })
  const canOverride = canChange && allowsCalendarLocation(access.overrideCapacity, null)
    && calendarClass.roomResourceId && calendarClass.enrollmentStatus === "OPEN"
    && event.status === "CONFIRMED" && event.blocksAvailability && startsAt > new Date()
    && committedSeats >= calendarClass.capacity
  const clientRows = canOverride ? await prisma.practiceClient.findMany({
    where: { practiceId: event.practiceId, classEnrollments: { none: { classId: calendarClass.id } } },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    skip: (page - 1) * capacityClientPageSize,
    take: capacityClientPageSize + 1,
    select: { id: true, displayName: true, user: { select: { name: true, email: true } } },
  }) : []
  const additionalClients = clientRows.slice(0, capacityClientPageSize)
  const hasMoreClients = clientRows.length > capacityClientPageSize
  const rosterPath = classRosterPath(eventId)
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
          <div><dt className="font-medium">Capacity</dt><dd aria-live="polite">{enrollments.length > calendarClass.capacity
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
            {enrollments.map(({ id, attendance, attendeeName, courseEnrollment, groupOrderId, attendeeShareId, practiceClient, creditRedemption }) => {
              const cancellationPolicy = readCreditCancellationPolicy(creditRedemption?.cancellationPolicy)
              return <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <span className="break-words font-medium">{attendeeName || practiceClient?.displayName || practiceClient?.user?.name || practiceClient?.user?.email || "Participant"}</span>
                  {creditRedemption && <div className="text-sm text-muted-foreground">
                    {creditRedemption.creditRestoredAt ? "Booking credit returned" : creditRedemption.cancellationOutcome ? "Booking credit retained"
                      : creditRedemption.credit.kind === "PASS" ? "Pass applied" : "Package applied"} · {creditRedemption.merchantLabel}
                  </div>}
                  {courseEnrollment && <div className="text-sm text-muted-foreground">Course enrollment</div>}
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  {canChange && !creditRedemption?.cancellationOutcome
                    ? <AttendanceForm practiceId={event.practiceId} eventId={eventId} enrollmentId={id} attendance={attendance}
                      options={cancellationPolicy && (now < startsAt || attendance !== "RESERVED"
                        || event.status !== "CONFIRMED" || !event.blocksAvailability)
                        ? options.filter(([value]) => value !== "NO_SHOW") : options} />
                    : <span>{CLASS_ATTENDANCE_LABELS[attendance]}</span>}
                  {canChange && cancellationPolicy && !creditRedemption?.cancellationOutcome && attendance === "RESERVED" && startsAt > now &&
                    <CancelCreditClassSeatForm practiceId={event.practiceId} classId={calendarClass.id} enrollmentId={id}
                      startsAt={startsAt.toISOString()} endsAt={endsAt.toISOString()} staffEventId={eventId} policy={cancellationPolicy} />}
                  {canChange && waitlistOpen && !cancellationPolicy && attendance === "RESERVED" && practiceClient && !courseEnrollment && !groupOrderId && !attendeeShareId && (
                    <ClassWaitlistControl submitAction={manageStaffClassWaitlist.bind(null, ...waitlistParams, "release", id)} label="Release seat" />
                  )}
                </div>
              </li>
            })}
          </ul>
        )}
        {showWaitlist && (calendarClass.waitlistEnabled || (practiceWaitlists && canChange)) && (
          <section aria-label="Class waitlist" className="mt-4 space-y-3 border-t pt-4">
            <h2 className="font-medium">Class waitlist</h2>
            {!practiceWaitlists && <p className="text-sm text-muted-foreground">Class waitlists are paused in practice booking settings.</p>}
            {canChange && (
              <ClassWaitlistControl submitAction={setClassWaitlist.bind(null, ...waitlistParams, !calendarClass.waitlistEnabled)}
                label={calendarClass.waitlistEnabled ? "Disable waitlist for this class" : "Enable waitlist for this class"} />
            )}
            {waitlistOpen && (waitlistEntries.length === 0 ? (
              <p className="text-sm text-muted-foreground">No one is waiting for this class.</p>
            ) : (
              <ul className="divide-y border-y">
                {waitlistEntries.map(({ id, practiceClient }) => (
                  <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                    <span className="break-words">{practiceClient.displayName || practiceClient.user?.name || practiceClient.user?.email || "Participant"}</span>
                    {canPlace && (
                      <ClassWaitlistControl submitAction={manageStaffClassWaitlist.bind(null, ...waitlistParams, "place", id)}
                        label="Place in available seat" />
                    )}
                  </li>
                ))}
              </ul>
            ))}
          </section>
        )}
        {additionalClients.length > 0 && <CapacityOverrideForm practiceId={event.practiceId} eventId={eventId}
          startsAt={event.startsAt.toISOString()} endsAt={event.endsAt.toISOString()}
          clients={additionalClients.map(({ id, displayName, user }) => ({ id, label: displayName || user?.name || user?.email || "Participant" }))} />}
        {canOverride && (page > 1 || hasMoreClients) && (
          <nav aria-label="Additional seat clients" className="mt-3 flex flex-wrap gap-2">
            {page > 1 && <Button variant="outline" asChild><Link href={`${rosterPath}?clientPage=${page - 1}`}>Previous clients</Link></Button>}
            {hasMoreClients && <Button variant="outline" asChild><Link href={`${rosterPath}?clientPage=${page + 1}`}>More clients</Link></Button>}
          </nav>
        )}
      </AppSurface>
    </CalendarOperatorShell>
  )
}
