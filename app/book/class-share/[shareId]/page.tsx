import type { Metadata } from "next"
import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { classAttendanceWindow, classAttendeeStatus } from "@/lib/class-booking"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { refreshClassAttendeeShare } from "@/lib/practice-payments/class-attendee-payment"
import { classAttendeeSharePath, loadClassAttendeeShare } from "@/lib/practice-payments/class-attendee-service"
import { CLASS_GROUP_CHECKOUT_MS } from "@/lib/practice-payments/class-group-checkout"
import { STRIPE_SAFE_REPLAY_MS } from "@/lib/practice-payments/stripe-appointment-checkout"
import { legalPublicBookingPath } from "@/lib/public-booking-url"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { ShareCheckoutControls } from "./checkout-controls"

export const metadata: Metadata = {
  title: "Class share",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
}

export default async function ClassSharePage({ params, searchParams }: {
  params: Promise<{ shareId: string }>
  searchParams: Promise<{ session_id?: string | string[] }>
}) {
  const { shareId } = await params
  const userId = (await getCurrentRscSession())?.user?.id
  const unavailable = (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <AppSurface title={<h1>Class share unavailable</h1>}>
        <p className="mb-3 text-sm">Use the verified account email your organizer entered.</p>
        {!userId && <Button asChild><Link href={`/login?callbackUrl=${encodeURIComponent(classAttendeeSharePath(shareId))}`}>Sign in</Link></Button>}
      </AppSurface>
    </div>
  )

  if (!userId || !await isCalendarDatabaseReady()) return unavailable
  let share = await loadClassAttendeeShare(shareId, userId)
  if (!share) return unavailable
  const candidate = (await searchParams).session_id
  const pendingAttempt = share.attempts[0]
  let verificationUnavailable = false
  if (pendingAttempt?.status === "PENDING"
    && (pendingAttempt.sessionId || typeof candidate === "string" || +pendingAttempt.expiresAt <= Date.now())) {
    try {
      await refreshClassAttendeeShare(share, typeof candidate === "string" ? candidate : undefined)
      share = await loadClassAttendeeShare(shareId, userId)
    } catch {
      verificationUnavailable = true
    }
    if (!share) return unavailable
  }

  const { event } = share.calendarClass
  const window = classAttendanceWindow(share.calendarClass)
  const time = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: event.timezone })
  const amount = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(share.group.seatPriceCents / 100)
  const bookingPath = legalPublicBookingPath(event.practice)
  const now = new Date()
  const status = classAttendeeStatus(share, now)
  const paid = status === "Paid"
  const attempt = share.attempts[0]
  const canPay = !paid && (attempt ? +now - +attempt.dispatchStartedAt < STRIPE_SAFE_REPLAY_MS
    : +window.startsAt > +now + CLASS_GROUP_CHECKOUT_MS)

  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <AppSurface title={<h1>{paid ? "Class share receipt" : "Pay your class share"}</h1>} description={event.title}>
        <div className="space-y-4">
          <p className="text-sm">{time.formatRange(window.startsAt, window.endsAt)} · {event.timezone}</p>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="font-medium">Attendee</dt><dd className="break-words">{share.attendeeName}</dd></div>
            <div><dt className="font-medium">{paid ? "Amount paid" : "Your share"}</dt><dd>{amount} USD</dd></div>
            <div><dt className="font-medium">Seller</dt><dd>{share.group.sellerName}</dd></div>
            <div><dt className="font-medium">Card statement</dt><dd>{share.group.statementDescriptor}</dd></div>
          </dl>
          <p role="status" className="text-sm">{paid ? "Payment confirmed. Your seat is reserved."
            : status === "Expired" ? (canPay ? "Your hold ended. You can try again if seats are available." : "Your hold ended. Online checkout has closed.")
            : attempt ? "Payment is pending. Your seat is held while Stripe verifies the checkout."
            : "Your seat is held. Complete payment to reserve it."}</p>
          {canPay && <ShareCheckoutControls shareId={shareId} startsAt={window.startsAt.toISOString()} endsAt={window.endsAt.toISOString()}
            label={status === "Expired" || (attempt && !attempt.sessionId) ? "Retry payment" : "Open Stripe Checkout"}
            canCancel={Boolean(attempt?.sessionId)} />}
          {verificationUnavailable && <p role="status" className="text-sm">Payment verification is temporarily unavailable. Refresh this page to check again.</p>}
          {bookingPath && <Link className="text-sm text-primary underline" href={bookingPath}>Back to practice booking</Link>}
        </div>
      </AppSurface>
    </div>
  )
}
