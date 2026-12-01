import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { listPracticeAppointmentChanges, listPracticeAppointmentHandoffs } from "@/lib/practice-departures"
import { prisma } from "@/lib/prisma"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { CalendarOperatorShell } from "../calendar-operator-shell"
import { AppointmentHandoffCard } from "./handoff-card"

import { proposePracticeAppointmentChangeAction } from "./actions"

const statuses: Record<string, string> = {
  "handoff-unavailable": "This appointment or notice is no longer available. Refresh to review the latest update.",
  "handoff-square-payment-pending": "Square Checkout is still unresolved for this appointment. Review the original payment status before changing the booking.",
  "handoff-payment-pending": "Stripe Checkout is still unresolved for this appointment. Wait for Stripe to confirm its outcome before changing the booking.",
  "handoff-needs-setup": "Complete independent practice setup and provide a location before moving this appointment from a known venue.",
  "handoff-terms-stale": "The terms have changed since the notice was issued. Ask the practice or practitioner to send a new proposal.",
  "handoff-client-unavailable": "This booking needs a client account or email address before sending a confirmation.",
  "venue-confirmed": "Appointment venue confirmed.",
  "proposal-withdrawn": "The change proposal has been withdrawn.",
  "handoff-terms-current": "The current proposal already matches the independent practice settings.",
  "appointment-time-unavailable": "The practitioner is no longer available at the original time.",
  "appointment-approved": "Appointment request approved.",
  "appointment-declined": "Appointment request declined.",
  "reassignment-unavailable": "Choose an eligible therapist who can keep the original appointment time and resources.",
  "notice-delivered": "Client notice sent by email.",
  "notice-undelivered": "Email delivery could not be confirmed. Check the notice for the current delivery status.",
  AWAITING_CLIENT: "The client needs to confirm the proposed terms.",
  TRANSFERRED: "Appointment handoff confirmed.",
  RESOLVED: "Appointment reassigned.",
  CANCELLED: "Appointment cancelled.",
}

/** The account inbox is reachable even after the member loses access to their original practice. */
export default async function AppointmentHandoffsPage({ searchParams }: {
  searchParams?: Promise<{ practice?: string; status?: string }>
}) {
  const [session, params] = await Promise.all([getCurrentRscSession(), searchParams])
  if (!session?.user?.id) return (
    <CalendarOperatorShell width="standard">
      <AppSurface title="Sign in to view appointment updates">
        <Button asChild><Link href="/login?callbackUrl=%2Fcalendar%2Fhandoffs">Sign in</Link></Button>
      </AppSurface>
    </CalendarOperatorShell>
  )
  if (!(await isCalendarDatabaseReady())) return (
    <CalendarOperatorShell width="standard"><AppSurface title="Appointment handoffs are temporarily unavailable" /></CalendarOperatorShell>
  )

  const practiceId = params?.practice
  const handoffs = await listPracticeAppointmentHandoffs(prisma, {
    id: session.user.id, email: session.user.email ?? null, emailVerified: Boolean(session.user.emailVerified),
  }, practiceId)
  const therapists = practiceId && handoffs.some((item) => item.role === "owner" && item.state === "OWNER_RESOLUTION")
    ? await prisma.practiceMembership.findMany({
      where: { practiceId, role: { in: ["OWNER", "THERAPIST"] } },
      select: { userId: true, user: { select: { name: true, profile: { select: { therapistName: true } } } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    })
    : []
  const proposals = practiceId && session.user.emailVerified
    ? await listPracticeAppointmentChanges(prisma, practiceId, session.user.id) : []
  const status = params?.status && Object.hasOwn(statuses, params.status) ? statuses[params.status] : null
  return (
    <CalendarOperatorShell width="standard">
      <AppSurface title="Appointment handoffs">
        {status && <p role="status">{status}</p>}
        <div className="mt-2 flex flex-wrap gap-4 text-sm">
          <Link className="underline" href={calendarPracticeHref("/calendar", practiceId)}>Back to Calendar</Link>
          {practiceId && <Link className="underline" href="/calendar/handoffs">View account updates</Link>}
        </div>
        {!handoffs.length && <p className="mt-3 text-sm">No appointment handoffs to show.</p>}
      </AppSurface>
      {proposals.length > 0 && (
        <AppSurface title="Upcoming appointments">
          <ul className="space-y-3">
            {proposals.map((item) => (
              <li key={item.id} className="space-y-2 rounded-md border p-3">
                <p>{item.serviceName} · {item.clientName}</p>
                <time dateTime={item.startsAt}>{new Date(item.startsAt).toLocaleString("en-US", { timeZone: item.timezone, timeZoneName: "short" })}</time>
                <form action={proposePracticeAppointmentChangeAction} className="flex flex-wrap gap-2">
                  <input type="hidden" name="practiceId" value={practiceId} />
                  <input type="hidden" name="appointmentId" value={item.id} />
                  <input type="hidden" name="expectedStartsAt" value={item.startsAt} />
                  {item.venue && <>
                    <input type="hidden" name="expectedVenue" value={item.venue} />
                    <Button name="kind" value="VENUE" variant="outline">Ask client to confirm {item.venue}</Button>
                  </>}
                  {item.canTransfer && <Button name="kind" value="LAPSE" variant="outline">Propose move to independent practice</Button>}
                </form>
              </li>
            ))}
          </ul>
        </AppSurface>
      )}
      {handoffs.map((handoff) => <AppointmentHandoffCard key={`${handoff.role}:${handoff.id}`}
        handoff={handoff} practiceId={practiceId}
        therapists={therapists.map(({ userId, user }) => ({ id: userId, label: user.profile?.therapistName ?? user.name ?? "Therapist" }))}
      />)}
    </CalendarOperatorShell>
  )
}
