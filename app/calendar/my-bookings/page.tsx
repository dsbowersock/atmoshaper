import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { AppSurface } from "@/components/ui/app-surface"
import { getCurrentRscSession as getCurrentSession } from "@/lib/rsc-session"
import { accountClientBookingHref } from "@/lib/client-booking-access"
import { getClientBooking, listClientBookings } from "@/lib/client-bookings"
import { ClientBookingDetails } from "./client-booking-details"
import { clientBookingDate, clientBookingStatus } from "./display"

export const metadata: Metadata = { title: "My bookings", robots: { index: false, follow: false } }

export default async function MyBookingsPage({ searchParams }: {
  searchParams: Promise<{ appointment?: string }>
}) {
  const params = await searchParams
  const appointmentId = typeof params.appointment === "string" ? params.appointment : ""
  const session = await getCurrentSession()
  const userId = session?.user?.id
  if (!userId) {
    redirect(`/login?callbackUrl=${encodeURIComponent(appointmentId ? accountClientBookingHref(appointmentId) : "/calendar/my-bookings")}`)
  }

  const [listResult, detailResult] = await Promise.allSettled([
    listClientBookings(userId),
    appointmentId ? getClientBooking({ userId, appointmentId }) : null,
  ])
  const groups = listResult.status === "fulfilled" ? listResult.value : null
  const booking = detailResult.status === "fulfilled" ? detailResult.value : null

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold">My bookings</h1>
      {appointmentId && (booking
        ? <ClientBookingDetails key={appointmentId} booking={booking} appointmentId={appointmentId} />
        : <AppSurface title={detailResult.status === "rejected" ? "This booking is temporarily unavailable" : "This booking is unavailable"} />)}
      {!groups ? <AppSurface title="Bookings are temporarily unavailable" /> : (
        <>
          {(["upcoming", "recent"] as const).map((key) => (
            <AppSurface key={key} title={key === "upcoming" ? "Upcoming bookings" : "Recent bookings"}>
              {groups[key].length > 0 ? (
                <ul className="space-y-3">
                  {groups[key].map((row) => (
                    <li key={row.id}>
                      <Link className="font-medium text-primary underline" href={accountClientBookingHref(row.id)}>
                        {row.bookingGroup?.couplesBooking ? "Couples visit · " : ""}{row.serviceName ?? row.serviceType.name} at {row.practice.name}
                      </Link>
                      {row.attendeeName && <p className="text-sm">For {row.attendeeName}</p>}
                      <p className="text-sm">{clientBookingDate(row.startsAt, row.bookingTimezone ?? row.event.timezone)} · {clientBookingStatus(row.status)}</p>
                      {row.event.notificationIntents.length > 0 && <p className="text-sm">Your practice imported this appointment.</p>}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted-foreground">{key === "upcoming" ? "You have no upcoming bookings." : "You have no recent bookings."}</p>}
            </AppSurface>
          ))}
        </>
      )}
    </div>
  )
}
