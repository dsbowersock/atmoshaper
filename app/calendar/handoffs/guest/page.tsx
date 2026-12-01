import type { Metadata } from "next"
import { getAuthSecret } from "@/lib/auth-env"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { readGuestDepartureNotice } from "@/lib/practice-departures"
import { prisma } from "@/lib/prisma"
import { AppSurface } from "@/components/ui/app-surface"
import { CalendarOperatorShell } from "../../calendar-operator-shell"
import { AppointmentHandoffCard, HandoffTerms } from "../handoff-card"

export const metadata: Metadata = { title: "Appointment update", referrer: "no-referrer", robots: { index: false, follow: false } }

/** Guest links resolve one operational notice; all writes still require explicit POST. */
export default async function GuestAppointmentHandoffPage({ searchParams }: {
  searchParams?: Promise<{ notice?: string; status?: string }>
}) {
  const { notice, status } = (await searchParams) ?? {}
  const result = typeof notice === "string" && await isCalendarDatabaseReady()
    ? await readGuestDepartureNotice(prisma, notice, getAuthSecret())
    : null
  return (
    <CalendarOperatorShell width="standard">
      {result?.kind === "notice" ? <>
        {status === "handoff-terms-stale" && <p role="status">The terms changed. Ask the practitioner for an updated notice.</p>}
        {status === "handoff-square-payment-pending" && <p role="status">Square Checkout is still unresolved. Check with the original collecting business before accepting this change.</p>}
        {status === "handoff-payment-pending" && <p role="status">Stripe Checkout is still unresolved. Wait for Stripe to confirm its outcome before accepting this change.</p>}
        <AppointmentHandoffCard handoff={result.handoff} guest={notice} />
      </> : result?.kind === "confirmation" ? <AppSurface title="Appointment confirmation receipt" description={result.cancelled
        ? "This appointment was later cancelled. These are the terms you previously accepted."
        : "Your confirmation was saved for the terms below."}
      >
        <HandoffTerms terms={result.terms} timeZone="UTC" includeYear />
      </AppSurface> : <AppSurface title="Appointment update"
        description="This link is unavailable. Check your most recent appointment notice or contact the practice." />}
    </CalendarOperatorShell>
  )
}
