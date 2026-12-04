import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { calendarAccessForMember, canChangeCalendarLocation } from "@/lib/calendar-location-permissions"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { STAFF_ROLES } from "../actions/access"
import { CalendarOperatorShell } from "../calendar-operator-shell"
import { AddWalkInForm, WalkInRow } from "./queue-controls"
import { walkInLocationWhere } from "./queue"

export default async function WalkInQueuePage({ searchParams }: { searchParams: Promise<{ practice?: string }> }) {
  const [session, { practice: selectedPractice }] = await Promise.all([getCurrentRscSession(), searchParams])
  if (!session?.user?.id) {
    return <QueueShell><AppSurface title="Sign in to use the walk-in queue" /></QueueShell>
  }
  if (!(await isCalendarDatabaseReady())) return <QueueUnavailable />
  const data = await loadQueue(session.user.id, selectedPractice).catch(() => null)
  if (!data) return <QueueUnavailable />
  const { membership, locations, canAddUnassigned, waiting, recent } = data
  const { practiceId, practice } = membership
  const now = Date.now()

  return (
    <QueueShell practiceId={practiceId}>
      <AppSurface title="Walk-in queue" description={practice.name}>
        <AddWalkInForm practiceId={practiceId} locations={locations} canAddUnassigned={canAddUnassigned} />
      </AppSurface>
      <AppSurface title="Waiting">
        {waiting.length === 0 ? <p className="text-sm text-muted-foreground">No walk-ins are waiting.</p> :
          <ol className="space-y-3">{waiting.map((arrival) => <li key={arrival.id}>
            <WalkInRow {...arrival} practiceId={practiceId} now={now} />
          </li>)}</ol>}
      </AppSurface>
      {recent.length > 0 && <AppSurface title="Recent departures and bookings">
        <ul className="space-y-3">{recent.map((arrival) => <li key={arrival.id}>
          <WalkInRow {...arrival} practiceId={practiceId} now={now} />
        </li>)}</ul>
      </AppSurface>}
    </QueueShell>
  )
}

/** Apply both Calendar scopes before loading any arrival names, including recent records. */
async function loadQueue(userId: string, selectedPractice?: string) {
  const membership = await prisma.practiceMembership.findFirst({
    where: { userId, role: { in: [...STAFF_ROLES] }, ...(selectedPractice ? { practiceId: selectedPractice } : {}) },
    select: { role: true, practiceId: true, calendarAccessOverride: true,
      practice: { select: { name: true, timezone: true, calendarRoleDefaults: true } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })
  if (!membership) return null
  const access = calendarAccessForMember(membership)
  const practiceId = membership.practiceId
  const canAddUnassigned = canChangeCalendarLocation(access, null)
  const locations = await prisma.practiceFixedLocation.findMany({
    where: { practiceId, AND: [access.view.allLocations ? {} : { id: { in: access.view.locationIds } },
      access.change.allLocations ? {} : { id: { in: access.change.locationIds } }] },
    select: { id: true, name: true, timezone: true },
    orderBy: { name: "asc" },
  })
  if (!canAddUnassigned && locations.length === 0) return null

  const scope = { practiceId, ...walkInLocationWhere(access) }
  const select = { id: true, clientName: true, status: true, arrivedAt: true, countdownEndsAt: true, fixedLocationId: true } as const
  const [waiting, recent] = await Promise.all([
    prisma.practiceWalkIn.findMany({ where: { ...scope, status: "WAITING" }, select, orderBy: [{ arrivedAt: "asc" }, { id: "asc" }] }),
    prisma.practiceWalkIn.findMany({ where: { ...scope, status: { in: ["LEFT", "BOOKED"] } }, select,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }], take: 20 }),
  ])
  const formatArrival = (arrival: (typeof waiting)[number]) => {
    const location = locations.find(({ id }) => id === arrival.fixedLocationId)
    return {
      id: arrival.id,
      clientName: arrival.clientName,
      status: arrival.status,
      countdownEndsAt: arrival.countdownEndsAt?.getTime() ?? null,
      locationName: location?.name ?? "Without a fixed location",
      arrivalTime: new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium", timeStyle: "short", timeZone: location?.timezone ?? membership.practice.timezone,
      }).format(arrival.arrivedAt),
    }
  }
  return { membership, locations, canAddUnassigned, waiting: waiting.map(formatArrival), recent: recent.map(formatArrival) }
}

function QueueShell({ children, practiceId }: { children: React.ReactNode; practiceId?: string }) {
  return (
    <CalendarOperatorShell width="standard">
      <div className="flex justify-end">
        <Button asChild variant="outline"><Link href={practiceId ? `/calendar?practice=${encodeURIComponent(practiceId)}` : "/calendar"}>Back to Calendar</Link></Button>
      </div>
      {children}
    </CalendarOperatorShell>
  )
}

function QueueUnavailable() {
  return <QueueShell><AppSurface title="Walk-in queue unavailable" description="Check your Calendar access and try again." /></QueueShell>
}
