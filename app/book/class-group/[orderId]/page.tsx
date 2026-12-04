import type { Metadata } from "next"
import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { classAttendanceWindow } from "@/lib/class-booking"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { classGroupPath, loadClassGroupReceipt, refreshClassGroupReceipt } from "@/lib/practice-payments/class-group-service"
import { legalPublicBookingPath } from "@/lib/public-booking-url"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { CheckoutControls } from "./checkout-controls"

export const metadata: Metadata = {
  title: "Class checkout",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
}

function dollars(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100)
}

export default async function ClassGroupReceiptPage({ params, searchParams }: {
  params: Promise<{ orderId: string }>
  searchParams: Promise<{ session_id?: string | string[] }>
}) {
  const { orderId } = await params
  const userId = (await getCurrentRscSession())?.user?.id
  const unavailable = <div className="mx-auto max-w-2xl px-4 py-6">
    <AppSurface title={<h1>Class checkout unavailable</h1>}>
      {!userId && <Button asChild><Link href={`/login?callbackUrl=${encodeURIComponent(classGroupPath(orderId))}`}>Sign in</Link></Button>}
    </AppSurface>
  </div>
  if (!userId || !await isCalendarDatabaseReady()) return unavailable
  let order = await loadClassGroupReceipt(orderId, userId)
  if (!order) return unavailable

  const query = (await searchParams).session_id
  let verificationUnavailable = false
  if (order.status === "PENDING" && (order.sessionId || typeof query === "string")) {
    try {
      await refreshClassGroupReceipt(order, typeof query === "string" ? query : undefined)
      order = await loadClassGroupReceipt(orderId, userId)
    } catch {
      verificationUnavailable = true
    }
    if (!order) return unavailable
  }

  const { event } = order.calendarClass
  const bookingPath = legalPublicBookingPath(event.practice)
  const window = classAttendanceWindow(order.calendarClass)
  const localTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: event.timezone })
  const paid = order.status === "PAID"
  const expired = order.status === "EXPIRED" || (!order.dispatchStartedAt && order.dispatchBy <= new Date())
  const heading = paid ? "Class group receipt" : expired ? "Class checkout closed" : "Review class checkout"
  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <AppSurface title={<h1>{heading}</h1>} description={event.title}>
        <div className="space-y-4">
          <p className="text-sm">{localTime.formatRange(window.startsAt, window.endsAt)} · {event.timezone}</p>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="font-medium">{paid ? "Amount paid" : "Group total"}</dt><dd>{dollars(order.amountCents)} USD</dd></div>
            <div><dt className="font-medium">Seller</dt><dd>{order.sellerName}</dd></div>
            <div><dt className="font-medium">Card statement</dt><dd>{order.statementDescriptor}</dd></div>
          </dl>
          <div>
            <h2 className="text-sm font-medium">Attendees</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {order.attendeeNames.map((name, index) => <li key={index} className="break-words">{name}</li>)}
            </ul>
          </div>
          {paid
            ? <p role="status">Payment confirmed. {order.seatCount === 1 ? "The attendee’s seat is reserved." : `All ${order.seatCount} seats are reserved.`}</p>
            : expired
              ? <p role="status">No payment was collected and these seats are available to book again.</p>
              : <>
                <p className="text-sm">Your group is enrolled after Stripe confirms one payment for all seats.</p>
                <CheckoutControls orderId={order.id} />
              </>}
          {verificationUnavailable && <p role="status" className="text-sm">Payment verification is temporarily unavailable. Refresh this page to check again.</p>}
          {bookingPath && <Link className="text-sm text-primary underline" href={bookingPath}>Back to practice booking</Link>}
        </div>
      </AppSurface>
    </div>
  )
}
