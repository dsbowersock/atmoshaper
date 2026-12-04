import Link from "next/link"
import { notFound } from "next/navigation"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { calendarPermissionRecord, readCalendarLocationScope } from "@/lib/calendar-location-permissions"
import { calendarPracticeHref, calendarPracticeRoleLabel } from "@/lib/calendar-practice-navigation"
import { prisma } from "@/lib/prisma"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { CalendarOperatorShell } from "../../calendar-operator-shell"
import { saveCalendarPermissions } from "./actions"

type Location = { id: string; name: string }

function PermissionFields({ capability, locations, stored, inheritLabel }: {
  capability: "view" | "change"; locations: Location[]; stored: unknown; inheritLabel: string
}) {
  const scope = readCalendarLocationScope(stored)
  return (
    <fieldset className="space-y-2 rounded-md border p-3">
      <legend className="px-1 font-medium">{capability === "view" ? "Calendar visibility" : "Booking changes"}</legend>
      <label className="flex flex-wrap items-center gap-2">
        Access
        <select name={capability} className="rounded-md border bg-background px-2 py-1" defaultValue={stored === undefined ? "inherit" : scope.allLocations ? "all" : "selected"}>
          <option value="inherit">{inheritLabel}</option>
          <option value="all">All fixed locations</option>
          <option value="selected">Selected fixed locations</option>
        </select>
      </label>
      {locations.map(({ id, name }) => (
        <label className="flex items-center gap-2 text-sm" key={id}>
          <input type="checkbox" name={`${capability}Locations`} value={id} defaultChecked={scope.locationIds.includes(id)} />
          {name}
        </label>
      ))}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name={`${capability}Unassigned`} defaultChecked={stored !== undefined && scope.unassigned} />
        Include items without a fixed location
      </label>
    </fieldset>
  )
}

function PermissionForm({ practiceId, role, memberId, title, stored, locations }: {
  practiceId: string; role?: string; memberId?: string; title: string; stored: unknown; locations: Location[]
}) {
  const policy = calendarPermissionRecord(stored)
  const inheritLabel = memberId ? "Use role default" : "Use standard role access"
  return (
    <form action={saveCalendarPermissions} aria-label={title} className="space-y-3">
      <h2 className="font-semibold">{title}</h2>
      <input type="hidden" name="practiceId" value={practiceId} />
      {memberId ? <input type="hidden" name="memberId" value={memberId} /> : <input type="hidden" name="role" value={role} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <PermissionFields capability="view" locations={locations} stored={policy.view} inheritLabel={inheritLabel} />
        <PermissionFields capability="change" locations={locations} stored={policy.change} inheritLabel={inheritLabel} />
      </div>
      <Button type="submit">Save permissions</Button>
    </form>
  )
}

/** Owner-only Calendar defaults and member overrides for the selected practice. */
export default async function CalendarPermissionsPage({ searchParams }: {
  searchParams: Promise<{ practice?: string; saved?: string }>
}) {
  const [session, params] = await Promise.all([getCurrentRscSession(), searchParams])
  if (!session?.user?.id || !params.practice || !await isCalendarDatabaseReady()) notFound()
  const practice = await prisma.practice.findFirst({
    where: { id: params.practice, memberships: { some: { userId: session.user.id, role: "OWNER" } } },
    select: {
      id: true, name: true, calendarRoleDefaults: true, calendarAccessRevision: true,
      fixedLocations: { select: { id: true, name: true }, orderBy: { name: "asc" } },
      memberships: {
        where: { role: { in: ["THERAPIST", "STAFF"] } },
        select: { id: true, role: true, calendarAccessOverride: true, user: { select: { name: true, email: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  })
  if (!practice) notFound()

  const defaults = calendarPermissionRecord(practice.calendarRoleDefaults)
  return (
    <CalendarOperatorShell width="standard">
      <Button asChild variant="outline" className="self-end">
        <Link href={calendarPracticeHref("/calendar/team", practice.id)}>Back to practice team</Link>
      </Button>
      <AppSurface title="Calendar permissions" description={practice.name}>
        {params.saved === String(practice.calendarAccessRevision) && <p role="status">Calendar permissions saved.</p>}
        <p className="text-sm text-muted-foreground">
          Booking changes require Calendar visibility at the same location. Choose Selected fixed locations and leave all boxes clear to grant no access.
        </p>
        {(["STAFF", "THERAPIST"] as const).map((role) => (
          <PermissionForm key={`${role}:${practice.calendarAccessRevision}`} practiceId={practice.id} role={role} title={`${calendarPracticeRoleLabel(role)} defaults`}
            stored={defaults[role]} locations={practice.fixedLocations} />
        ))}
      </AppSurface>
      {practice.memberships.length > 0 && <AppSurface title="Individual permissions">
        {practice.memberships.map((member) => (
          <PermissionForm key={`${member.id}:${practice.calendarAccessRevision}`} practiceId={practice.id} memberId={member.id}
            title={member.user.name ?? member.user.email ?? calendarPracticeRoleLabel(member.role)}
            stored={member.calendarAccessOverride} locations={practice.fixedLocations} />
        ))}
      </AppSurface>}
    </CalendarOperatorShell>
  )
}
