// @ts-check

/** @typedef {{ allLocations: boolean, locationIds: string[], unassigned: boolean }} CalendarLocationScope */
/** @typedef {"view" | "change" | "refund" | "overrideCapacity"} CalendarCapability */

/** Refund authorization follows the existing Owner and Staff merchant receipt roles.
 * @param {string} role
 * @returns {CalendarCapability[]}
 */
export function calendarCapabilitiesForRole(role) {
  return role === "THERAPIST" ? ["view", "change", "overrideCapacity"] : ["view", "change", "refund", "overrideCapacity"]
}

/** @type {CalendarLocationScope} */
const unrestricted = { allLocations: true, locationIds: [], unassigned: true }
/** @type {CalendarLocationScope} */
const denied = { allLocations: false, locationIds: [], unassigned: false }

/** @param {unknown} value */
export function calendarPermissionRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? /** @type {Record<string, unknown>} */ (value) : {}
}

/** Formerly unrestricted practices retain their access. An invalid stored scope grants nothing.
 * @param {unknown} value
 * @param {boolean} [legacyAccess]
 * @returns {CalendarLocationScope}
 */
export function readCalendarLocationScope(value, legacyAccess = true) {
  if (value === undefined) return legacyAccess ? unrestricted : denied
  const { allLocations, locationIds, unassigned } = calendarPermissionRecord(value)
  if (typeof allLocations !== "boolean" || typeof unassigned !== "boolean" || !Array.isArray(locationIds)
    || !locationIds.every((id) => typeof id === "string" && id.length > 0)) return denied
  return { allLocations, locationIds, unassigned }
}

/** Resolve current practice defaults independently for each capability. Owners always administer the full practice.
 * @param {{ role: string, calendarAccessOverride?: unknown, practice?: { calendarRoleDefaults?: unknown } }} member
 */
export function calendarAccessForMember(member) {
  if (member.role === "OWNER") return { view: unrestricted, change: unrestricted, refund: unrestricted, overrideCapacity: unrestricted }
  if (member.role !== "STAFF" && member.role !== "THERAPIST") return { view: denied, change: denied, refund: denied, overrideCapacity: denied }
  const defaults = calendarPermissionRecord(calendarPermissionRecord(member.practice?.calendarRoleDefaults)[member.role])
  const overrides = calendarPermissionRecord(member.calendarAccessOverride)
  return {
    view: readCalendarLocationScope(overrides.view === undefined ? defaults.view : overrides.view),
    change: readCalendarLocationScope(overrides.change === undefined ? defaults.change : overrides.change),
    refund: member.role === "STAFF" ? readCalendarLocationScope(overrides.refund === undefined ? defaults.refund : overrides.refund, false) : denied,
    overrideCapacity: readCalendarLocationScope(overrides.overrideCapacity === undefined ? defaults.overrideCapacity : overrides.overrideCapacity, false),
  }
}

/** Null represents appointments without a fixed location and other locationless practice Calendar records.
 * @param {CalendarLocationScope} scope
 * @param {string | null} locationId
 */
export function allowsCalendarLocation(scope, locationId) {
  return locationId === null ? scope.unassigned : scope.allLocations || scope.locationIds.includes(locationId)
}

/** @param {ReturnType<typeof calendarAccessForMember>} access @param {string | null} locationId */
export function canChangeCalendarLocation(access, locationId) {
  return allowsCalendarLocation(access.view, locationId) && allowsCalendarLocation(access.change, locationId)
}

/** Build the fixed-location filter before loading private items or applying a result limit.
 * @param {CalendarLocationScope} scope
 * @returns {import("@prisma/client").Prisma.AppointmentWhereInput}
 */
export function calendarLocationWhere(scope) {
  if (scope.allLocations) return scope.unassigned ? {} : { fixedLocationId: { not: null } }
  if (!scope.unassigned) return { fixedLocationId: { in: scope.locationIds } }
  return { OR: [{ fixedLocationId: null }, { fixedLocationId: { in: scope.locationIds } }] }
}

/** Also admit Calendar records that have no associated appointment if the scope includes unassigned work.
 * @param {CalendarLocationScope} scope
 * @returns {import("@prisma/client").Prisma.CalendarEventWhereInput}
 */
export function calendarEventLocationWhere(scope) {
  if (scope.allLocations && scope.unassigned) return {}
  const appointment = { appointment: { is: calendarLocationWhere(scope) } }
  return scope.unassigned ? { OR: [appointment, { appointment: { is: null } }] } : appointment
}

/** View scope must cover every appointment before a grouped request or receipt can be revealed.
 * @param {CalendarLocationScope} scope
 * @returns {import("@prisma/client").Prisma.AppointmentWhereInput}
 */
export function calendarRequestLocationWhere(scope) {
  if (scope.allLocations && scope.unassigned) return {}
  const location = calendarLocationWhere(scope)
  return { AND: [location, { OR: [
    { bookingGroupId: null },
    { bookingGroup: { appointments: { every: location } } },
  ] }] }
}

/** Old waitlist entries used the practice ID for the practice-wide location label.
 * @param {CalendarLocationScope} scope @param {string} practiceId
 * @returns {import("@prisma/client").Prisma.BookingWaitlistEntryWhereInput}
 */
export function calendarWaitlistLocationWhere(scope, practiceId) {
  if (scope.allLocations) return scope.unassigned ? {} : { preferredLocationId: { notIn: [practiceId] } }
  const preferredLocationId = { in: scope.unassigned ? [...scope.locationIds, practiceId] : scope.locationIds }
  return scope.unassigned ? { OR: [{ preferredLocationId: null }, { preferredLocationId }] } : { preferredLocationId }
}

/** @param {CalendarLocationScope} scope */
export function hasCalendarLocations(scope) {
  return scope.allLocations || scope.unassigned || scope.locationIds.length > 0
}
