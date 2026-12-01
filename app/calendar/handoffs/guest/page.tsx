import type { Metadata } from "next"
import { getAuthSecret } from "@/lib/auth-env"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { readGuestDepartureNotice } from "@/lib/practice-departures"
import { prisma } from "@/lib/prisma"
import { AppSurface } from "@/components/ui/app-surface"
import { CalendarOperatorShell } from "../../calendar-operator-shell"
import { AppointmentHandoffCard } from "../handoff-card"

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
        <AppointmentHandoffCard handoff={result.handoff} guest={notice} />
      </> : <AppSurface title="Appointment update" description={result?.kind === "confirmation"
        ? "Your confirmation was saved. Contact the practitioner if you have questions about the appointment."
        : "This link is unavailable. Check your most recent appointment notice or contact the practice."}
      />}
    </CalendarOperatorShell>
  )
}
