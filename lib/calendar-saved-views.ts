export const SAVED_CALENDAR_VIEW_RANGES = ["day", "week", "month", "agenda"] as const
export const SAVED_CALENDAR_VIEW_NAME_LENGTH = 60
export const SAVED_CALENDAR_VIEW_LIMIT = 24

export type CalendarSavedView = {
  id: string
  name: string
  range: (typeof SAVED_CALENDAR_VIEW_RANGES)[number]
  providerId: string
  location: string
  resourceId: string
}

type Option = { id: string; label: string }
export type CalendarSavedViewOptions = { providers: Option[]; locations: Option[]; resources: Option[] }
export type ActiveCalendarSavedView = CalendarSavedView | (Pick<CalendarSavedView, "id" | "name" | "range"> & { unavailable: true })

export function readSavedCalendarView(value: unknown): CalendarSavedView | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const { id, name, range, providerId, location, resourceId } = value as Record<string, unknown>
  if (typeof id !== "string" || !id || typeof name !== "string" || !name.trim() || name.length > SAVED_CALENDAR_VIEW_NAME_LENGTH
      || typeof range !== "string" || !SAVED_CALENDAR_VIEW_RANGES.some((option) => option === range)
      || typeof providerId !== "string" || typeof location !== "string" || typeof resourceId !== "string") return null
  if (location !== "" && location !== "unassigned" && !/^fixed:.+$/.test(location)) return null
  return { id, name: name.trim(), range: range as CalendarSavedView["range"], providerId, location, resourceId }
}

/** Isolate malformed entries in a membership's stored preference list. */
export function readSavedCalendarViews(value: unknown): CalendarSavedView[] {
  return Array.isArray(value) ? value.slice(0, SAVED_CALENDAR_VIEW_LIMIT).flatMap((item) => readSavedCalendarView(item) ?? []) : []
}

/** Stale choices must neither leave the server nor turn into an unfiltered view. */
export function resolveSavedCalendarView(view: CalendarSavedView, options: CalendarSavedViewOptions): ActiveCalendarSavedView {
  if ((view.providerId && !options.providers.some(({ id }) => id === view.providerId))
    || (view.location && !options.locations.some(({ id }) => id === view.location))
    || (view.resourceId && !options.resources.some(({ id }) => id === view.resourceId))) {
    return { id: view.id, name: view.name, range: view.range, unavailable: true }
  }
  return view
}

/** Filters the already-authorized Calendar projection, including locationless items. */
export function matchesCalendarView(view: ActiveCalendarSavedView, event: {
  ownerUserId?: string | null; fixedLocationId?: string | null; resourceIds?: string[]
}) {
  if ("unavailable" in view) return false
  const location = event.fixedLocationId ? `fixed:${event.fixedLocationId}` : "unassigned"
  return (!view.providerId || event.ownerUserId === view.providerId)
    && (!view.location || location === view.location)
    && (!view.resourceId || event.resourceIds?.includes(view.resourceId) === true)
}
