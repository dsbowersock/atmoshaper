"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { calendarCapabilitiesForRole, calendarPermissionRecord, type CalendarCapability } from "@/lib/calendar-location-permissions"
import { prisma } from "@/lib/prisma"
import { currentUserId, fieldBoolean, fieldString, lockCalendarOperatorAccess } from "../../actions/access"

function readScope(form: FormData, capability: CalendarCapability, knownLocations: ReadonlySet<string>) {
  const mode = fieldString(form, capability)
  if (mode === "inherit") return undefined
  if (mode !== "all" && mode !== "selected") throw new Error("Choose a valid Calendar permission.")
  const locationIds = mode === "selected" ? [...new Set(form.getAll(`${capability}Locations`))] : []
  if (!locationIds.every((id): id is string => typeof id === "string" && knownLocations.has(id))) {
    throw new Error("Choose locations from this practice.")
  }
  return { allLocations: mode === "all", locationIds, unassigned: fieldBoolean(form, `${capability}Unassigned`) }
}

/** Update one role or one current member while holding the lock used by Calendar writers. */
export async function saveCalendarPermissions(form: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(form, "practiceId")
  const role = fieldString(form, "role")
  const memberId = fieldString(form, "memberId")
  if (memberId ? Boolean(role) : role !== "STAFF" && role !== "THERAPIST") {
    throw new Error("Choose a practice role or team member.")
  }

  const { calendarAccessRevision } = await prisma.$transaction(async (tx) => {
    await lockCalendarOperatorAccess(tx, practiceId, userId, ["OWNER"])
    const practice = await tx.practice.findUniqueOrThrow({
      where: { id: practiceId },
      select: {
        calendarRoleDefaults: true,
        fixedLocations: { select: { id: true } },
        memberships: { where: { id: memberId, role: { in: ["STAFF", "THERAPIST"] } }, select: { role: true }, take: 1 },
      },
    })
    const locations = new Set(practice.fixedLocations.map(({ id }) => id))
    const targetRole = memberId ? practice.memberships[0]?.role : role
    if (!targetRole) throw new Error("Choose a current team member from this practice.")
    const policy = Object.fromEntries(calendarCapabilitiesForRole(targetRole).flatMap((capability) => {
      const scope = readScope(form, capability, locations)
      return scope ? [[capability, scope]] : []
    }))

    if (memberId) {
      const saved = await tx.practiceMembership.updateMany({
        where: { id: memberId, practiceId, role: { in: ["STAFF", "THERAPIST"] } },
        data: { calendarAccessOverride: policy },
      })
      if (saved.count !== 1) throw new Error("Choose a current team member from this practice.")
    }
    // Writing the row as well as locking it invalidates concurrent Serializable snapshots.
    return tx.practice.update({
      where: { id: practiceId },
      select: { calendarAccessRevision: true },
      data: {
        calendarAccessRevision: { increment: 1 },
        ...(!memberId && {
          calendarRoleDefaults: {
            ...calendarPermissionRecord(practice.calendarRoleDefaults),
            [role]: policy,
          } as Parameters<typeof tx.practice.update>[0]["data"]["calendarRoleDefaults"],
        }),
      },
    })
  })

  revalidatePath("/calendar", "layout")
  redirect(`/calendar/team/permissions?practice=${encodeURIComponent(practiceId)}&saved=${calendarAccessRevision}`)
}
