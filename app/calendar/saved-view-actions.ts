"use server"

import { randomUUID } from "node:crypto"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { hasCalendarLocations } from "@/lib/calendar-location-permissions"
import { loadSavedCalendarViewOptions } from "@/lib/calendar-saved-view-options"
import { readSavedCalendarView, readSavedCalendarViews, resolveSavedCalendarView, SAVED_CALENDAR_VIEW_LIMIT } from "@/lib/calendar-saved-views"
import { prisma } from "@/lib/prisma"
import { currentUserId, fieldString, getCalendarLocationAccess, lockCalendarOperatorAccess, STAFF_ROLES, THERAPIST_ROLES } from "./actions/access"

/** Save or remove a named preference on the current membership, using the same lock as venue permission changes. */
export async function changeSavedCalendarView(_state: string, form: FormData): Promise<string> {
  const userId = await currentUserId()
  const practiceId = fieldString(form, "practice")
  const date = fieldString(form, "date")
  const remove = fieldString(form, "intent") === "remove"
  const id = fieldString(form, "savedView")
  const draft = readSavedCalendarView({
    id: randomUUID(), name: fieldString(form, "name"), range: fieldString(form, "range"),
    providerId: fieldString(form, "providerId"), location: fieldString(form, "location"), resourceId: fieldString(form, "resourceId"),
  })
  if (!practiceId || (!remove && !draft) || (remove && !id)) return "Enter a view name and choose a Calendar range."

  let destination: string | null
  try {
    destination = await prisma.$transaction(async (tx) => {
      await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
      const { view } = await getCalendarLocationAccess(tx, practiceId, userId)
      const member = await tx.practiceMembership.findUniqueOrThrow({
        where: { practiceId_userId: { practiceId, userId } }, select: { id: true, savedCalendarViews: true },
      })
      let views = readSavedCalendarViews(member.savedCalendarViews)
      let savedId: string | null = null
      if (remove) {
        views = views.filter((saved) => saved.id !== id)
      } else if (draft) {
        if (!hasCalendarLocations(view)) throw new Error("Calendar visibility unavailable")
        const provider = draft.providerId ? await tx.practiceMembership.findFirst({
          where: { practiceId, userId: draft.providerId, role: { in: [...THERAPIST_ROLES] } }, select: { userId: true },
        }) : null
        const options = await loadSavedCalendarViewOptions(tx, practiceId, view, provider ? [{ id: provider.userId, label: "" }] : [])
        if ("unavailable" in resolveSavedCalendarView(draft, options)) return "unavailable"

        // The same name updates in place and makes repeated submissions idempotent.
        const existing = views.find((saved) => saved.name === draft.name)
        if (!existing && views.length >= SAVED_CALENDAR_VIEW_LIMIT) return "limit"
        const saved = { ...draft, id: existing?.id ?? draft.id }
        views = existing ? views.map((entry) => entry.id === existing.id ? saved : entry) : [...views, saved]
        savedId = saved.id
      }
      await tx.practiceMembership.update({ where: { id: member.id }, data: { savedCalendarViews: views } })
      return savedId
    })
  } catch {
    return "Your Calendar view could not be saved. Refresh the Calendar and try again."
  }
  if (destination === "unavailable") return "Choose filters from the locations and resources you can currently view."
  if (destination === "limit") return `Remove a saved view before adding another. You can keep ${SAVED_CALENDAR_VIEW_LIMIT} views in this practice.`

  revalidatePath("/calendar")
  const query = new URLSearchParams({ practice: practiceId })
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) query.set("date", date)
  if (destination) query.set("savedView", destination)
  redirect(`/calendar?${query}`)
}
