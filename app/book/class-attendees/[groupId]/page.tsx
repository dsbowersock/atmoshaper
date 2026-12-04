import type { Metadata } from "next"
import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { classAttendanceWindow, classAttendeeStatus } from "@/lib/class-booking"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { classAttendeeGroupPath, classAttendeeSharePath, loadClassAttendeeGroup } from "@/lib/practice-payments/class-attendee-service"
import { legalPublicBookingPath } from "@/lib/public-booking-url"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { PaymentLink } from "./payment-link"

export const metadata: Metadata = {
  title: "Class attendee payments",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
}

export default async function ClassAttendeeGroupPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params
  const userId = (await getCurrentRscSession())?.user?.id
  const group = userId && await isCalendarDatabaseReady() ? await loadClassAttendeeGroup(groupId, userId) : null
  if (!group) return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <AppSurface title={<h1>Class attendee payments unavailable</h1>}>
        {!userId && <Link className="text-primary underline" href={`/login?callbackUrl=${encodeURIComponent(classAttendeeGroupPath(groupId))}`}>Sign in</Link>}
      </AppSurface>
    </div>
  )

  const { event } = group.calendarClass
  const window = classAttendanceWindow(group.calendarClass)
  const time = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: event.timezone })
  const amount = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(group.seatPriceCents / 100)
  const bookingPath = legalPublicBookingPath(event.practice)
  const now = new Date()

  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <AppSurface title={<h1>Class attendee payments</h1>} description={event.title}>
        <div className="space-y-4">
          <p className="text-sm">{time.formatRange(window.startsAt, window.endsAt)} · {event.timezone}</p>
          <p className="text-sm">{amount} USD per attendee · {group.sellerName}</p>
          <p className="text-sm">Send each attendee their payment link. They must sign in with the verified email you entered. Their seat is reserved once their payment clears.</p>
          <ol className="divide-y border-y">
            {group.shares.map((share) => {
              const status = classAttendeeStatus(share, now)
              return <li key={share.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="break-words font-medium">{share.attendeeName}</span>
                  <span>{status}</span>
                </div>
                {status !== "Paid" && <PaymentLink attendeeName={share.attendeeName}
                  href={group.checkoutOrigin + classAttendeeSharePath(share.id)} />}
              </li>
            })}
          </ol>
          {bookingPath && <Link className="text-sm text-primary underline" href={bookingPath}>Back to practice booking</Link>}
        </div>
      </AppSurface>
    </div>
  )
}
