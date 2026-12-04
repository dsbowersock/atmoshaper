import "server-only"

import type { Prisma } from "@prisma/client"
import { allowsCalendarLocation, calendarEventLocationWhere, hasCalendarLocations, type CalendarLocationScope } from "@/lib/calendar-location-permissions"
import type { CalendarSavedViewOptions } from "@/lib/calendar-saved-views"

/** Catalog resources have no venue key. With limited access, offer only resources on visible practice bookings. */
export async function loadSavedCalendarViewOptions(
  db: Prisma.TransactionClient, practiceId: string, view: CalendarLocationScope, providers: CalendarSavedViewOptions["providers"],
): Promise<CalendarSavedViewOptions> {
  if (!hasCalendarLocations(view)) return { providers: [], locations: [], resources: [] }
  const [locations, resources] = await Promise.all([
    db.practiceFixedLocation.findMany({
      where: { practiceId, ...(!view.allLocations && { id: { in: view.locationIds } }) },
      select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    db.calendarResource.findMany({
      where: {
        practiceId, active: true,
        ...(!(view.allLocations && view.unassigned) && { bookings: { some: { event: { practiceId, ...calendarEventLocationWhere(view) } } } }),
      },
      select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
  ])
  return {
    providers,
    locations: [
      ...(allowsCalendarLocation(view, null) ? [{ id: "unassigned", label: "Without a fixed location" }] : []),
      ...locations.map(({ id, name }) => ({ id: `fixed:${id}`, label: name })),
    ],
    resources: resources.map(({ id, name }) => ({ id, label: name })),
  }
}
