import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { classAttendanceWindow, getPublicClasses } from "@/lib/class-booking"
import { CLASS_GROUP_CHECKOUT_MS } from "@/lib/practice-payments/class-group-checkout"
import { ClassGroupForm } from "./class-group-form"
import { ClassSeatForm } from "./class-seat-form"

export async function PublicClassSchedule({ practiceId, viewerUserId, timezone, bookingPath, instructors, allowGroupBookings }: {
  practiceId: string
  viewerUserId: string
  timezone: string
  bookingPath: string
  allowGroupBookings: boolean
  instructors: { userId: string; label: string }[]
}) {
  const now = new Date()
  const classes = (await getPublicClasses(practiceId, viewerUserId, instructors.map(({ userId }) => userId)))
    .map((calendarClass) => ({ ...calendarClass, ...classAttendanceWindow(calendarClass) }))
    .filter(({ startsAt }) => startsAt > now)
  if (classes.length === 0) return null

  const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: timezone })
  const labels = new Map(instructors.map(({ userId, label }) => [userId, label]))
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
      <AppSurface title={<h2>Upcoming classes</h2>}>
        <ul className="divide-y">
          {classes.map(({ id, instructorId, capacity, roomResource, event, startsAt, endsAt, _count, enrollments, groupOrders, groupSeatPriceCents }) => {
            const held = groupOrders.filter(({ status }) => status === "PENDING").reduce((total, order) => total + order.seatCount, 0)
            const remaining = Math.max(0, capacity - _count.enrollments - held)
            const ownOrder = viewerUserId && groupOrders.find(({ purchaserUserId }) => purchaserUserId === viewerUserId)
            const groupOpen = allowGroupBookings && +startsAt > +now + CLASS_GROUP_CHECKOUT_MS
            return (
              <li key={id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <h3 className="break-words font-semibold">{event.title}</h3>
                  <p className="text-sm">{formatter.formatRange(startsAt, endsAt)}</p>
                  <p className="text-sm text-muted-foreground">{[labels.get(instructorId), roomResource].filter(Boolean).join(" · ")}</p>
                </div>
                {ownOrder ? (
                  <Link className="text-sm text-primary underline" href={`/book/class-group/${ownOrder.id}`}>
                    {ownOrder.status === "PAID" ? "View class receipt" : "View group checkout"}
                  </Link>
                ) : groupSeatPriceCents !== null && (!groupOpen || remaining === 0) ? (
                  <p className="text-sm">{remaining === 0 ? "This class is full." : "Online checkout is closed."}</p>
                ) : viewerUserId && groupSeatPriceCents !== null ? (
                  <ClassGroupForm practiceId={practiceId} classId={id} startsAt={startsAt.toISOString()} endsAt={endsAt.toISOString()}
                    remaining={remaining} seatPriceCents={groupSeatPriceCents} />
                ) : viewerUserId ? (
                  <ClassSeatForm practiceId={practiceId} classId={id} startsAt={startsAt.toISOString()} endsAt={endsAt.toISOString()}
                    remaining={remaining} reserved={enrollments.length > 0} />
                ) : remaining > 0 ? (
                  <Link className="text-sm text-primary underline" href={`/login?callbackUrl=${encodeURIComponent(bookingPath)}`}>
                    Sign in to reserve a seat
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
