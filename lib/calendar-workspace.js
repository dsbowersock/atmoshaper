// @ts-check

/** Bound server reads around a validated route day while covering a complete
 * six-week month grid even when the anchor is the month's final day. The extra
 * lookback also covers local/UTC day offsets; it is not an unbounded history.
 * @param {string | undefined} requestedDate
 */
export function calendarWorkspaceReadWindow(requestedDate) {
  const anchor = requestedDate ? new Date(`${requestedDate}T12:00:00`) : new Date()
  return {
    start: new Date(anchor.getTime() - 45 * 24 * 60 * 60 * 1000),
    end: new Date(anchor.getTime() + 180 * 24 * 60 * 60 * 1000),
  }
}

const STATUS_LABELS = Object.freeze({
  REQUESTED: "Requested",
  CONFIRMED: "Confirmed",
  CANCELLED: "Cancelled",
  COMPLETED: "Completed",
  NO_SHOW: "No-show",
  ACTIVE: "Active",
})

const STATUS_COLORS = Object.freeze({
  REQUESTED: "#f59e0b",
  CONFIRMED: "#86b817",
  CANCELLED: "#737373",
  COMPLETED: "#2563eb",
  NO_SHOW: "#dc2626",
  ACTIVE: "#f97316",
})

const EDITABLE_KINDS = new Set(["APPOINTMENT", "PERSONAL", "CLASS"])
const TERMINAL_STATUSES = new Set(["CANCELLED", "COMPLETED", "NO_SHOW"])
const MANAGEMENT_ROLES = new Set(["OWNER", "STAFF"])
const EXTERNAL_BUSY_BACKGROUND_COLOR = "#64748b"
const EXTERNAL_BUSY_BORDER_COLOR = "#475569"

/**
 * @param {{ kind?: string | null, status?: string | null, blocksAvailability?: boolean | null, appointment?: { mobileVisitAddress?: unknown, bookingGroup?: { couplesBooking?: boolean, successiveVisitOptionKey?: string | null, concurrentPackageOptionKey?: string | null } | null } | null }} event
 */
export function calendarEventEditable(event) {
  if (!EDITABLE_KINDS.has(String(event?.kind ?? ""))) return false
  // A generic drag/resize cannot reprice or recheck the client destination and travel policy.
  if (event?.appointment?.mobileVisitAddress) return false
  if (TERMINAL_STATUSES.has(String(event?.status ?? ""))) return false
  // A drag cannot keep the linked visit's other appointments in sync.
  const group = event.appointment?.bookingGroup
  if (group?.couplesBooking || group?.successiveVisitOptionKey || group?.concurrentPackageOptionKey) return false
  return event?.blocksAvailability !== false
}

/**
 * @param {{ role?: string | null, actorUserId?: string | null, event: Parameters<typeof calendarEventEditable>[0] & { ownerUserId?: string | null } }} input
 */
export function canRescheduleCalendarEvent({ role, actorUserId, event }) {
  if (!calendarEventEditable(event)) return false
  if (MANAGEMENT_ROLES.has(String(role ?? ""))) return true
  return role === "THERAPIST" && Boolean(actorUserId) && actorUserId === event.ownerUserId && event.kind !== "CLASS"
}

/**
 * Staff may change a future linked appointment after the payment hold is settled.
 * @param {string | undefined} status
 * @param {string | undefined} paymentState
 * @param {Date} startsAt
 * @param {Date} now
 */
export function couplesBookingChangeable(status, paymentState, startsAt, now) {
  return startsAt > now && (status === "CONFIRMED" || status === "REQUESTED")
    && (!paymentState || (status === "CONFIRMED" && paymentState === "CONFIRMED"))
}

/**
 * @param {unknown} value
 */
function dateString(value) {
  if (typeof value === "number") {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? "" : date.toISOString()
  }
  return value instanceof Date ? value.toISOString() : String(value ?? "")
}

/**
 * @param {string | null | undefined} value
 */
function displayLabel(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

/**
 * @param {any} event
 * @param {{ colorMode?: string, showStatusBadges?: boolean }} [preferences]
 */
export function buildCalendarWorkspaceEvent(event, preferences = {}) {
  const appointment = event.appointment ?? null
  const personalBlock = event.personalBlock ?? null
  const calendarClass = event.class ?? null
  const owner = event.owner ?? null
  const serviceColor = appointment?.serviceColor ?? calendarClass?.serviceColor ?? null
  const status = String(event.status ?? "ACTIVE")
  const backgroundColor = preferences.colorMode === "status"
    ? STATUS_COLORS[/** @type {keyof typeof STATUS_COLORS} */ (status)] ?? STATUS_COLORS.ACTIVE
    : serviceColor ?? STATUS_COLORS[/** @type {keyof typeof STATUS_COLORS} */ (status)] ?? STATUS_COLORS.ACTIVE
  /** @type {Array<{ resource: { name: string, practiceId: string } }>} */
  const resourceBookings = event.resourceBookings ?? []
  const resourceNames = resourceBookings
    .filter(({ resource }) => resource.practiceId === event.practiceId)
    .map(({ resource }) => resource.name)
  const providerLabel = displayLabel(appointment?.therapist?.name ?? calendarClass?.instructor?.name ?? personalBlock?.therapist?.name ?? owner?.name)
  const clientLabel = displayLabel(appointment?.attendeeName ?? appointment?.practiceClient?.displayName ?? appointment?.practiceClient?.email)

  return {
    id: event.id,
    title: String(event.title ?? appointment?.serviceName ?? calendarClass?.serviceName ?? "Calendar event"),
    start: dateString(event.startsAt),
    end: dateString(event.endsAt),
    backgroundColor,
    borderColor: backgroundColor,
    editable: calendarEventEditable(event),
    durationEditable: false,
    ...(calendarClass ? { url: `/calendar/classes/${encodeURIComponent(event.id)}` } : {}),
    extendedProps: {
      appointmentId: appointment?.id ?? null,
      kind: event.kind,
      status,
      statusBadge: preferences.showStatusBadges === false ? null : STATUS_LABELS[/** @type {keyof typeof STATUS_LABELS} */ (status)] ?? status,
      providerLabel,
      clientLabel,
      ...(resourceNames.length && { resourceNames }),
      ...(appointment?.bookingGroup?.couplesBooking && { couplesBooking: true }),
      ...(appointment?.bookingGroup?.concurrentPackageName && { concurrentPackage: appointment.bookingGroup.concurrentPackageName }),
      ...(appointment?.fixedLocationId ? { locationLabel: displayLabel(appointment.bookingLocation) } : {}),
      ...(appointment?.clientConfirmedAt && status === "CONFIRMED" ? { clientConfirmed: true } : {}),
      ownerUserId: event.ownerUserId ?? null,
    },
  }
}

/**
 * @param {{ id: string, startsAt: Date | string | number, endsAt: Date | string | number, ownerUserId?: string | null, provider?: string }} busyBlock
 */
export function buildExternalCalendarBusyWorkspaceEvent(busyBlock) {
  const provider = busyBlock.provider === "OUTLOOK" ? "Outlook" : "Google"
  return {
    id: `external-${busyBlock.id}`,
    title: `${provider} busy`,
    start: dateString(busyBlock.startsAt),
    end: dateString(busyBlock.endsAt),
    backgroundColor: EXTERNAL_BUSY_BACKGROUND_COLOR,
    borderColor: EXTERNAL_BUSY_BORDER_COLOR,
    editable: false,
    durationEditable: false,
    extendedProps: {
      kind: "EXTERNAL_BUSY",
      status: "BUSY",
      statusBadge: provider,
      providerLabel: null,
      clientLabel: null,
      ownerUserId: busyBlock.ownerUserId ?? null,
    },
  }
}

/**
 * Projects an interval for a therapist already known to the selected practice.
 * The synthetic key is local to this rendered list of intervals.
 * @param {{ startsAt: Date | string, endsAt: Date | string, ownerUserId: string | null }} busyBlock
 * @param {number} index
 */
export function buildCrossPracticeBusyWorkspaceEvent(busyBlock, index) {
  return {
    id: `cross-practice-busy-${index}`,
    title: "Busy",
    start: dateString(busyBlock.startsAt),
    end: dateString(busyBlock.endsAt),
    backgroundColor: EXTERNAL_BUSY_BACKGROUND_COLOR,
    borderColor: EXTERNAL_BUSY_BORDER_COLOR,
    editable: false,
    durationEditable: false,
    extendedProps: {
      kind: "CROSS_PRACTICE_BUSY",
      status: "BUSY",
      statusBadge: null,
      providerLabel: null,
      clientLabel: null,
      ownerUserId: busyBlock.ownerUserId,
    },
  }
}

/** Remount on account/practice ownership changes, while retaining navigation
 * intent when an automatic snapshot response changes the route's source view.
 * @param {string} userId
 * @param {string} practiceId
 */
export function calendarWorkspaceOwnerKey(userId, practiceId) {
  return `${userId}:${practiceId}`
}
