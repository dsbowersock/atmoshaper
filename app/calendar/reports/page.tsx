import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { BOOKING_REPORT_MAX_DAYS, type buildBookingReport } from "@/lib/calendar-booking-report"
import { readCalendarBookingReport } from "@/lib/calendar-booking-report-data"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { CalendarOperatorShell } from "../calendar-operator-shell"

const sourceLabels = {
  client: "Client booking",
  discovery: "Practice discovery",
  socialLink: "Social booking link",
  ownedAction: "Practice booking action",
  staff: "Staff booking",
  waitlist: "Waitlist",
  walkIn: "Walk-in",
  import: "Imported",
} as const

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 })
const percentage = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 })

export default async function BookingReportsPage({ searchParams }: {
  searchParams: Promise<{ practice?: string | string[]; from?: string | string[]; through?: string | string[] }>
}) {
  const [session, { practice, from, through }] = await Promise.all([getCurrentRscSession(), searchParams])
  if (!session?.user?.id) return (
    <ReportShell>
      <AppSurface title={<h1>Sign in to view booking reports</h1>}>
        <Button asChild><Link href="/login">Go to login</Link></Button>
      </AppSurface>
    </ReportShell>
  )

  const data = await readCalendarBookingReport(session.user.id, practice, from, through).catch(() => null)
  if (!data) return (
    <ReportShell><AppSurface title={<h1>Booking reports unavailable</h1>} description="Check your Calendar access and try again." /></ReportShell>
  )

  return (
    <ReportShell practiceId={data.practiceId}>
      <AppSurface title={<h1>Booking reports</h1>} description={`${data.practiceName} · ${data.timeZone}`}>
        <form action="/calendar/reports" method="get" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="practice" value={data.practiceId} />
          <div className="min-w-0 flex-1 space-y-2 sm:flex-none">
            <Label htmlFor="booking-report-from">From</Label>
            <Input id="booking-report-from" name="from" type="date" defaultValue={data.range.first} required className="max-w-full min-w-0" />
          </div>
          <div className="min-w-0 flex-1 space-y-2 sm:flex-none">
            <Label htmlFor="booking-report-through">Through</Label>
            <Input id="booking-report-through" name="through" type="date" defaultValue={data.range.last} required className="max-w-full min-w-0" />
          </div>
          <Button type="submit" className="w-full sm:w-auto">Update report</Button>
        </form>
        {data.state === "invalid" && (
          <p role="alert" className="mt-3 text-sm">Choose a valid range of up to {BOOKING_REPORT_MAX_DAYS} days.</p>
        )}
        {data.state === "too-many" && <p role="alert" className="mt-3 text-sm">Choose a shorter range to load every appointment.</p>}
      </AppSurface>

      {data.state === "ready" && <ReportResults report={data.report} timeZone={data.timeZone} />}
    </ReportShell>
  )
}

function ReportResults({ report, timeZone }: { report: ReturnType<typeof buildBookingReport>; timeZone: string }) {
  const { counts, sources, futureBookings, utilization } = report
  const dateTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone })
  const { reservedMinutes, scheduledMinutes, utilizedMinutes } = utilization
  return (
    <>
      <AppSurface title={<h2>Appointment outcomes</h2>} description="Counts use appointment start dates in the practice time zone.">
        <ReportNumbers items={[
          ["Total appointments", counts.total], ["Future bookings", counts.future],
          ["Confirmed", counts.confirmed], ["Requested", counts.requested], ["Completed", counts.completed],
          ["Cancellations", counts.cancelled], ["No-shows", counts.noShow],
          ["Rebookings", counts.repeat],
        ]} />
        <p className="mt-3 text-sm text-muted-foreground">
          Rebookings are confirmed or completed appointments made after an earlier confirmed or completed appointment ended.
        </p>
      </AppSurface>

      <AppSurface title={<h2>Provider utilization</h2>}>
        <ReportNumbers items={[
          ["Reserved minutes", reservedMinutes],
          ...(scheduledMinutes === null || utilizedMinutes === null ? [] : [
            ["Scheduled minutes", scheduledMinutes],
            ["Reserved within scheduled hours", utilizedMinutes],
            ["Utilization", scheduledMinutes > 0 ? percentage.format(utilizedMinutes / scheduledMinutes) : "—"],
          ] as const),
        ]} />
        <p className="mt-3 text-sm text-muted-foreground">
          Reserved time includes buffers and travel for active reservations and completed visits.
          {scheduledMinutes === null ? " Scheduled provider hours are available with full practice Calendar visibility."
            : " Utilization is the share of configured provider hours reserved for these appointments."}
        </p>
      </AppSurface>

      <AppSurface title={<h2>Booking sources</h2>}>
        <ReportNumbers items={Object.entries(sourceLabels).map(([source, label]) => [label, sources[source as keyof typeof sources]])} />
      </AppSurface>

      <AppSurface title={<h2>Upcoming appointments</h2>}>
        {futureBookings.length === 0 ? <p className="text-sm text-muted-foreground">No future bookings in these dates.</p> : (
          <ol aria-label="Upcoming appointments" className="divide-y divide-border">
            {futureBookings.map(({ startsAt, endsAt, status, source }, index) => (
              <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                <span className="text-sm font-medium">
                  <time dateTime={startsAt}>{dateTime.formatRange(new Date(startsAt), new Date(endsAt))}</time>
                </span>
                <span className="text-sm text-muted-foreground">
                  {status === "CONFIRMED" ? "Confirmed" : "Requested"} · {sourceLabels[source]}
                </span>
              </li>
            ))}
          </ol>
        )}
      </AppSurface>
    </>
  )
}

function ReportNumbers({ items }: { items: ReadonlyArray<readonly [string, number | string]> }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0 rounded-md border border-border bg-background/60 p-3">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">{typeof value === "number" ? number.format(value) : value}</dd>
        </div>
      ))}
    </dl>
  )
}

function ReportShell({ children, practiceId }: { children: React.ReactNode; practiceId?: string }) {
  return (
    <CalendarOperatorShell width="standard">
      <div className="flex justify-end">
        <Button asChild variant="outline">
          <Link href={practiceId ? `/calendar?practice=${encodeURIComponent(practiceId)}` : "/calendar"}>Back to Calendar</Link>
        </Button>
      </div>
      {children}
    </CalendarOperatorShell>
  )
}
