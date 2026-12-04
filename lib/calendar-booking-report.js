// @ts-check

import { availabilityIntervalBounds, calendarDateParts, isoDate } from "./calendar.js"

/** @typedef {"REQUESTED" | "CONFIRMED" | "CANCELLED" | "COMPLETED" | "NO_SHOW"} Outcome */
/** @typedef {"client" | "staff" | "waitlist" | "walkIn" | "import" | "discovery" | "socialLink" | "ownedAction"} Source */
/** @typedef {{ startsAt: Date, endsAt: Date }} Window */
/** @typedef {Window & { first: string, last: string, dates: string[] }} ReportRange */

const dayMs = 24 * 60 * 60_000
export const BOOKING_REPORT_MAX_DAYS = 90

/** @param {unknown} value */
function readDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN
  const stamp = Date.parse(`${value}T00:00:00.000Z`)
  return Number.isFinite(stamp) && isoDate(stamp) === value ? stamp : NaN
}

/** Use the actual instants occupied by the inclusive practice-local dates, even across a clock change.
 * @param {unknown} from @param {unknown} through @param {string} timeZone @param {Date} now
 * @returns {ReportRange | null}
 */
export function calendarBookingReportRange(from, through, timeZone, now) {
  const start = readDay(from === undefined && through === undefined ? calendarDateParts(now, timeZone).date : from)
  const end = from === undefined && through === undefined ? start + 29 * dayMs : readDay(through)
  const days = (end - start) / dayMs + 1
  if (!Number.isInteger(days) || days < 1 || days > BOOKING_REPORT_MAX_DAYS) return null
  const dates = Array.from({ length: days }, (_, index) => isoDate(start + index * dayMs))
  const bounds = dates.flatMap((date) => availabilityIntervalBounds(date, { startMinute: 0, endMinute: 1440 }, timeZone))
  const first = bounds[0]
  const last = bounds.at(-1)
  return first && last ? { first: dates[0], last: dates[days - 1], dates, startsAt: first.startsAt, endsAt: last.endsAt } : null
}

/**
 * Appointment counts follow client-facing starts. Reservation windows can cross
 * either end of the range, and only aggregate results leave the report service.
 * @param {{
 *   range: ReportRange,
 *   now: Date,
 *   bookings: Array<Window & { status: Outcome, source: Source, repeats: boolean, providerId: string, reservation: Window | null }>,
 *   schedules: Map<string, Window[]> | null
 * }} input
 */
export function buildBookingReport({ range, now, bookings, schedules }) {
  const counts = { total: 0, future: 0, completed: 0, cancelled: 0, noShow: 0, confirmed: 0, requested: 0, repeat: 0 }
  const sources = { client: 0, staff: 0, waitlist: 0, walkIn: 0, import: 0, discovery: 0, socialLink: 0, ownedAction: 0 }
  const outcomeKey = /** @type {const} */ ({
    COMPLETED: "completed", CANCELLED: "cancelled", NO_SHOW: "noShow", CONFIRMED: "confirmed", REQUESTED: "requested",
  })
  const futureBookings = []
  for (const { startsAt, endsAt, status, source, repeats } of bookings) {
    if (startsAt < range.startsAt || startsAt >= range.endsAt) continue
    counts.total += 1
    counts[outcomeKey[status]] += 1
    sources[source] += 1
    if (repeats) counts.repeat += 1
    if (startsAt >= now && (status === "CONFIRMED" || status === "REQUESTED")) {
      counts.future += 1
      futureBookings.push({ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), status, source })
    }
  }
  futureBookings.sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  return { counts, sources, futureBookings, utilization: reportUtilization(range, bookings, schedules) }
}

/** @typedef {{ start: number, end: number }} Interval */

/** Merge time per provider so simultaneous reservations or schedule intervals never double-count.
 * @param {Window[]} windows @param {Window} range @returns {Interval[]}
 */
function mergeWindows(windows, range) {
  const clipped = windows.map(({ startsAt, endsAt }) => ({
    start: Math.max(+range.startsAt, +startsAt), end: Math.min(+range.endsAt, +endsAt),
  })).filter(({ start, end }) => start < end).sort((left, right) => left.start - right.start)
  /** @type {Interval[]} */
  const merged = []
  for (const interval of clipped) {
    const previous = merged.at(-1)
    if (previous && interval.start <= previous.end) previous.end = Math.max(previous.end, interval.end)
    else merged.push(interval)
  }
  return merged
}

/** @param {Interval[]} intervals */
function totalMinutes(intervals) {
  return intervals.reduce((total, { start, end }) => total + end - start, 0) / 60_000
}

/** Both inputs are sorted and disjoint.
 * @param {Interval[]} reserved @param {Interval[]} scheduled
 */
function overlapMinutes(reserved, scheduled) {
  let elapsed = 0
  let i = 0
  let j = 0
  while (i < reserved.length && j < scheduled.length) {
    const left = reserved[i]
    const right = scheduled[j]
    elapsed += Math.max(0, Math.min(left.end, right.end) - Math.max(left.start, right.start))
    if (left.end <= right.end) i += 1
    else j += 1
  }
  return elapsed / 60_000
}

/** @param {Window} range @param {Array<{ providerId: string, reservation: Window | null }>} bookings
 * @param {Map<string, Window[]> | null} schedules
 */
function reportUtilization(range, bookings, schedules) {
  /** @type {Map<string, Window[]>} */
  const byProvider = new Map()
  for (const { providerId, reservation } of bookings) {
    if (!reservation) continue
    const windows = byProvider.get(providerId)
    if (windows) windows.push(reservation)
    else byProvider.set(providerId, [reservation])
  }
  const reservations = new Map([...byProvider].map(([id, windows]) => [id, mergeWindows(windows, range)]))
  const reservedMinutes = [...reservations.values()].reduce((total, windows) => total + totalMinutes(windows), 0)
  if (!schedules) return { reservedMinutes, scheduledMinutes: null, utilizedMinutes: null }

  let scheduledMinutes = 0
  let utilizedMinutes = 0
  for (const [providerId, windows] of schedules) {
    const schedule = mergeWindows(windows, range)
    scheduledMinutes += totalMinutes(schedule)
    utilizedMinutes += overlapMinutes(reservations.get(providerId) ?? [], schedule)
  }
  return { reservedMinutes, scheduledMinutes, utilizedMinutes }
}
