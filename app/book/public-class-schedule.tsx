import type { CreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { classAttendanceWindow, getPublicClasses, offersBookingCreditSeat, offersUnpaidIndividualClassSeats } from "@/lib/class-booking"
import { availableBookingCredits } from "@/lib/practice-payments/booking-credit-terms"
import { bookingCreditReceipt, classCreditMerchant, listAvailableBookingCredits } from "@/lib/practice-payments/booking-credits"
import { prisma } from "@/lib/prisma"
import { CLASS_GROUP_CHECKOUT_MS } from "@/lib/practice-payments/class-group-checkout"
import { ClassGroupForm } from "./class-group-form"
import { ClassSeatForm } from "./class-seat-form"
import { CourseEnrollmentForm } from "./course-enrollment-form"

type ListedClass = Awaited<ReturnType<typeof getPublicClasses>>[number] & ReturnType<typeof classAttendanceWindow>

function remainingClassSeats({ capacity, _count, groupOrders }: ListedClass) {
  const held = groupOrders.filter(({ status }) => status === "PENDING").reduce((total, order) => total + order.seatCount, 0)
  return capacity - _count.enrollments - held - _count.attendeeShares
}

/** Only a waitlist entry for the currently displayed attendance window can take a seat. */
function listedWaitlist(session: ListedClass, enabled: boolean) {
  if (!enabled || !session.waitlistEnabled || !offersUnpaidIndividualClassSeats(session)) return undefined
  return { joined: session.waitlistEntries.some(({ startsAt, endsAt }) => +startsAt === +session.startsAt && +endsAt === +session.endsAt) }
}

export async function PublicClassSchedule({ practiceId, viewerUserId, timezone, bookingPath, instructors, allowGroupBookings, waitlistsEnabled, creditCancellationPolicy }: {
  practiceId: string
  viewerUserId: string
  timezone: string
  bookingPath: string
  allowGroupBookings: boolean
  waitlistsEnabled: boolean
  creditCancellationPolicy: CreditCancellationPolicy | null
  instructors: { userId: string; label: string }[]
}) {
  const now = new Date()
  const classes = (await getPublicClasses(practiceId, viewerUserId, instructors.map(({ userId }) => userId)))
    .map((calendarClass) => ({ ...calendarClass, ...classAttendanceWindow(calendarClass) }))
    .filter(({ startsAt }) => startsAt > now)
  if (classes.length === 0) return null

  const credits = viewerUserId && classes.some(offersBookingCreditSeat)
    ? await listAvailableBookingCredits(practiceId, viewerUserId, "CLASS") : []
  const creditMerchant = credits.length ? await classCreditMerchant(prisma, practiceId) : null
  const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: timezone })
  const labels = new Map(instructors.map(({ userId, label }) => [userId, label]))
  // A course appears on its first visible date alongside independently booked classes.
  const schedule = new Map<string, ListedClass[]>()
  for (const session of classes) {
    const key = session.series?.courseEnrollmentEnabled ? `course:${session.series.id}` : `class:${session.id}`
    const entries = schedule.get(key) ?? []
    entries.push(session)
    schedule.set(key, entries)
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
      <AppSurface title={<h2>Upcoming classes</h2>}>
        <ul className="divide-y">
          {[...schedule].map(([key, sessions]) => {
            const [session] = sessions
            if (session.series?.courseEnrollmentEnabled) return (
              <li key={key} className="py-3">
                <PublicCourseSchedule practiceId={practiceId} viewerUserId={viewerUserId} bookingPath={bookingPath}
                  sessions={sessions} labels={labels} formatter={formatter} waitlistsEnabled={waitlistsEnabled} />
              </li>
            )
            const { id, instructorId, roomResource, event, startsAt, endsAt, enrollments, groupOrders, groupSeatPriceCents, attendeeGroups, attendeePaidEnabled } = session
            const remaining = Math.max(0, remainingClassSeats(session))
            const waitlist = listedWaitlist(session, waitlistsEnabled)
            const ownOrder = viewerUserId && groupOrders.find(({ purchaserUserId }) => purchaserUserId === viewerUserId)
            const ownAttendeeGroup = attendeeGroups[0]
            const savedCredit = enrollments[0]?.creditRedemption
            const creditChoices = !ownOrder && offersBookingCreditSeat(session) ? availableBookingCredits(credits, {
              target: "CLASS", serviceVariantId: session.serviceVariantId, merchantKey: creditMerchant?.key ?? null,
              amountCents: groupSeatPriceCents, currency: session.serviceCurrency, cancellationPolicy: creditCancellationPolicy,
            }) : []
            const groupOpen = allowGroupBookings && +startsAt > +now + CLASS_GROUP_CHECKOUT_MS
            return (
              <li key={key} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <h3 className="break-words font-semibold">{event.title}</h3>
                  <p className="text-sm">{formatter.formatRange(startsAt, endsAt)}</p>
                  <p className="text-sm text-muted-foreground">{[labels.get(instructorId), roomResource].filter(Boolean).join(" · ")}</p>
                </div>
                {savedCredit || creditChoices.length ? (
                  <div className="space-y-2">
                    <ClassSeatForm practiceId={practiceId} classId={id} startsAt={startsAt.toISOString()} endsAt={endsAt.toISOString()}
                      reserved={Boolean(savedCredit)} remaining={remaining} enrollmentId={enrollments[0]?.id}
                      creditChoices={creditChoices} creditReceipt={savedCredit ? bookingCreditReceipt(savedCredit) : undefined} />
                    {!savedCredit && groupOpen && remaining > 0 && groupSeatPriceCents !== null &&
                      <ClassGroupForm practiceId={practiceId} classId={id} startsAt={startsAt.toISOString()} endsAt={endsAt.toISOString()}
                        remaining={remaining} seatPriceCents={groupSeatPriceCents} attendeePaid={attendeePaidEnabled} />}
                  </div>
                ) : ownAttendeeGroup ? (
                  <Link className="text-sm text-primary underline" href={`/book/class-attendees/${ownAttendeeGroup.id}`}>View attendee payments</Link>
                ) : ownOrder ? (
                  <Link className="text-sm text-primary underline" href={`/book/class-group/${ownOrder.id}`}>
                    {ownOrder.status === "PAID" ? "View class receipt" : "View group checkout"}
                  </Link>
                ) : !viewerUserId && !groupOpen && remaining > 0 && offersBookingCreditSeat(session) ? (
                  <Link className="text-sm text-primary underline" href={`/login?callbackUrl=${encodeURIComponent(bookingPath)}`}>
                    Sign in to use a pass or package
                  </Link>
                ) : groupSeatPriceCents !== null && (!groupOpen || remaining === 0) ? (
                  <p className="text-sm">{remaining === 0 ? "This class is full." : "Online checkout is closed."}</p>
                ) : viewerUserId && groupSeatPriceCents !== null ? (
                  <ClassGroupForm practiceId={practiceId} classId={id} startsAt={startsAt.toISOString()} endsAt={endsAt.toISOString()}
                    remaining={remaining} seatPriceCents={groupSeatPriceCents} attendeePaid={attendeePaidEnabled} />
                ) : viewerUserId ? (
                  <ClassSeatForm practiceId={practiceId} classId={id} startsAt={startsAt.toISOString()} endsAt={endsAt.toISOString()}
                    remaining={remaining} reserved={enrollments.length > 0} waitlist={waitlist} />
                ) : remaining > 0 || waitlist ? (
                  <Link className="text-sm text-primary underline" href={`/login?callbackUrl=${encodeURIComponent(bookingPath)}`}>
                    {remaining > 0 ? "Sign in to reserve a seat" : "Sign in to join the class waitlist"}
                  </Link>
                ) : <p className="text-sm">This class is full.</p>}
              </li>
            )
          })}
        </ul>
      </AppSurface>
    </div>
  )
}

function PublicCourseSchedule({ practiceId, viewerUserId, bookingPath, sessions, labels, formatter, waitlistsEnabled }: {
  practiceId: string
  viewerUserId: string
  bookingPath: string
  waitlistsEnabled: boolean
  sessions: ListedClass[]
  labels: Map<string, string>
  formatter: Intl.DateTimeFormat
}) {
  const [firstSession] = sessions
  const series = firstSession.series
  if (!series) return null

  const ordered = [...sessions].sort((a, b) => (a.seriesPosition ?? 0) - (b.seriesPosition ?? 0))
  const available = ordered.map((session) => ({
    ...session,
    remaining: remainingClassSeats(session),
    reserved: session.enrollments.length > 0,
    waitlist: listedWaitlist(session, waitlistsEnabled),
    acceptsUnpaidSeats: session.groupSeatPriceCents === null && !session.attendeePaidEnabled,
  }))
  const completeSchedule = series.sessionCount === ordered.length
    && available.every(({ seriesPosition, acceptsUnpaidSeats }, index) => seriesPosition === index + 1 && acceptsUnpaidSeats)
  const enrolled = available.every(({ enrollments }) => enrollments[0]?.courseEnrollment)
  const hasCourseSpace = available.every(({ reserved, remaining }) => remaining >= (reserved ? 0 : 1))
  const signInPath = `/login?callbackUrl=${encodeURIComponent(bookingPath)}`
  const headingId = `course-${series.id}`

  return (
    <section className="space-y-3" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={headingId} className="break-words font-semibold">{firstSession.event.title}</h3>
          <p className="text-sm">{series.sessionCount}-session course</p>
        </div>
        {enrolled ? (
          <p role="status" className="text-sm">Your place in all {series.sessionCount} sessions is reserved.</p>
        ) : !completeSchedule ? (
          <p className="text-sm">Full-course enrollment is closed.</p>
        ) : !hasCourseSpace ? (
          <p className="text-sm">At least one session is full.</p>
        ) : viewerUserId ? (
          <CourseEnrollmentForm practiceId={practiceId} seriesId={series.id}
            sessions={ordered.map(({ id, startsAt, endsAt }) => ({ id, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() }))} />
        ) : (
          <Link className="text-sm text-primary underline" href={signInPath}>Sign in to enroll in the course</Link>
        )}
      </div>
      <ol className="divide-y">
        {available.map(({ id, seriesPosition, instructorId, roomResource, startsAt, endsAt, reserved, remaining, acceptsUnpaidSeats, waitlist }) => (
          <li key={id} className="flex flex-wrap items-start justify-between gap-3 py-2">
            <div className="min-w-0 text-sm">
              <p>Session {seriesPosition} · {formatter.formatRange(startsAt, endsAt)}</p>
              <p className="text-muted-foreground">{[labels.get(instructorId), roomResource].filter(Boolean).join(" · ")}</p>
            </div>
            {!enrolled && series.courseDropInAllowed && acceptsUnpaidSeats && (viewerUserId ? (
              <ClassSeatForm practiceId={practiceId} classId={id} startsAt={startsAt.toISOString()} endsAt={endsAt.toISOString()}
                reserved={reserved} remaining={Math.max(0, remaining)} dropIn waitlist={waitlist} />
            ) : remaining > 0 || waitlist ? (
              <Link className="text-sm text-primary underline" href={signInPath}>
                {remaining > 0 ? "Sign in for a drop-in seat" : "Sign in to join the class waitlist"}
              </Link>
            ) : <p className="text-sm">This session is full.</p>)}
          </li>
        ))}
      </ol>
    </section>
  )
}
