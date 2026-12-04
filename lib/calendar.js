// @ts-check

export const ACTIVE_APPOINTMENT_STATUSES = /** @type {const} */ (["REQUESTED", "CONFIRMED"])
/** @type {Map<string, Intl.DateTimeFormat>} */
const wallClockFormatters = new Map()

/**
 * @param {unknown} value
 */
export function appointmentIsActive(value) {
  return typeof value === "string" && ACTIVE_APPOINTMENT_STATUSES.includes(/** @type {"REQUESTED" | "CONFIRMED"} */ (value))
}

/**
 * @param {number} value
 * @param {number} fallback
 * @param {number} min
 * @param {number} max
 */
export function clampInteger(value, fallback, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(Math.max(Math.trunc(number), min), max)
}

/**
 * @param {unknown} value
 */
export function dateValue(value) {
  const date = value instanceof Date ? value : new Date(/** @type {string | number} */ (value))
  if (Number.isNaN(date.getTime())) {
    throw new Error("Expected a valid date.")
  }
  return date
}

/**
 * @param {Date | string | number} firstStart
 * @param {Date | string | number} firstEnd
 * @param {Date | string | number} secondStart
 * @param {Date | string | number} secondEnd
 */
export function intervalsOverlap(firstStart, firstEnd, secondStart, secondEnd) {
  const aStart = dateValue(firstStart).getTime()
  const aEnd = dateValue(firstEnd).getTime()
  const bStart = dateValue(secondStart).getTime()
  const bEnd = dateValue(secondEnd).getTime()

  return aStart < bEnd && bStart < aEnd
}

/**
 * @param {string} date
 * @param {number} minute
 */
export function dateAtUtcMinute(date, minute) {
  return dateAtMinute(date, minute, "UTC")
}

/** @param {Date} date @param {string} timeZone */
function wallClockParts(date, timeZone) {
  let formatter = wallClockFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    })
    wallClockFormatters.set(timeZone, formatter)
  }
  return Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]))
}

/** @param {Date | string | number} value @param {string} timeZone */
export function calendarDateParts(value, timeZone = "UTC") {
  const parts = wallClockParts(dateValue(value), timeZone)
  const date = `${parts.year}-${parts.month}-${parts.day}`
  return {
    date,
    dayOfWeek: new Date(`${date}T00:00:00.000Z`).getUTCDay(),
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  }
}

/**
 * @param {Date} date
 * @param {string} timeZone
 */
export function getTimeZoneOffsetMs(date, timeZone) {
  if (timeZone === "UTC") return 0

  const value = wallClockParts(date, timeZone)
  const asUtc = Date.UTC(
    Number(value.year),
    Number(value.month) - 1,
    Number(value.day),
    Number(value.hour),
    Number(value.minute),
    Number(value.second),
  )

  return asUtc - date.getTime()
}

/**
 * @param {string} date
 * @param {number} minute
 * @param {string} [timeZone]
 */
export function dateAtMinute(date, minute, timeZone = "UTC") {
  const midnight = new Date(`${date}T00:00:00.000Z`)
  if (Number.isNaN(midnight.getTime())) {
    throw new Error("Expected a YYYY-MM-DD date.")
  }

  const naiveUtc = new Date(midnight.getTime() + minute * 60_000)
  if (timeZone === "UTC") {
    return naiveUtc
  }

  const firstPass = new Date(naiveUtc.getTime() - getTimeZoneOffsetMs(naiveUtc, timeZone))
  return new Date(naiveUtc.getTime() - getTimeZoneOffsetMs(firstPass, timeZone))
}

/**
 * Project local availability onto either side of a clock change. Merge touching
 * ranges, but retain the gap when only part of a repeated hour is available.
 * @param {string} date
 * @param {{ startMinute: number, endMinute: number }} interval
 * @param {string} timeZone
 */
export function availabilityIntervalBounds(date, interval, timeZone) {
  const day = dateAtUtcMinute(date, 0).getTime()
  const wallStart = day + interval.startMinute * 60_000
  const wallEnd = day + interval.endMinute * 60_000
  if (wallEnd <= wallStart) return []

  const dayMs = 24 * 60 * 60_000
  // Bracket the entire local date even for zones on either side of UTC.
  const first = day - dayMs
  const last = day + 2 * dayMs
  const firstOffset = getTimeZoneOffsetMs(new Date(first), timeZone)
  const lastOffset = getTimeZoneOffsetMs(new Date(last), timeZone)
  if (firstOffset === lastOffset) {
    return [{ startsAt: new Date(wallStart - firstOffset), endsAt: new Date(wallEnd - firstOffset) }]
  }

  // Locate the offset change to the second so clipped boundaries stay exact.
  let before = first / 1000
  let after = last / 1000
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2)
    if (getTimeZoneOffsetMs(new Date(middle * 1000), timeZone) === firstOffset) before = middle
    else after = middle
  }
  const transition = after * 1000
  const earlierStart = wallStart - firstOffset
  const earlierEnd = Math.min(wallEnd - firstOffset, transition)
  const laterStart = Math.max(wallStart - lastOffset, transition)
  const laterEnd = wallEnd - lastOffset

  if (earlierStart < earlierEnd && earlierEnd === laterStart && laterStart < laterEnd) {
    return [{ startsAt: new Date(earlierStart), endsAt: new Date(laterEnd) }]
  }
  return [
    { startsAt: new Date(earlierStart), endsAt: new Date(earlierEnd) },
    { startsAt: new Date(laterStart), endsAt: new Date(laterEnd) },
  ].filter(({ startsAt, endsAt }) => startsAt < endsAt)
}

/**
 * Includes each possible calendar date in a UTC interval, even when a clock change
 * rolls the civil date backward. IANA offsets are less than one day from UTC.
 * @param {Date} startsAt
 * @param {Date} endsAt Exclusive
 */
export function calendarDateCandidatesInRange(startsAt, endsAt) {
  if (endsAt <= startsAt) return []
  const days = []
  const dayMs = 24 * 60 * 60_000
  const end = +endsAt - 1 + dayMs
  for (let day = Math.floor((+startsAt - dayMs) / dayMs) * dayMs; day <= end; day += dayMs) {
    days.push(new Date(day).toISOString().slice(0, 10))
  }
  return days
}

/**
 * @param {string} value
 * @param {string} [timeZone]
 */
export function localDateTimeToUtc(value, timeZone = "UTC") {
  // nosemgrep -- RegExp.exec here is regex matching, not child_process.exec.
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null

  const minutes = Number(match[2]) * 60 + Number(match[3])
  try {
    return dateAtMinute(match[1], minutes, timeZone)
  } catch {
    return null
  }
}

/**
 * @param {Date | string | number} value
 */
export function isoDate(value) {
  return dateValue(value).toISOString().slice(0, 10)
}

/**
 * @param {number} minutes
 */
export function formatMinuteLabel(minutes) {
  const clamped = clampInteger(minutes, 0, 0, 24 * 60 - 1)
  const hours = Math.floor(clamped / 60)
  const mins = clamped % 60
  const hour12 = hours % 12 || 12
  const suffix = hours >= 12 ? "PM" : "AM"
  return `${hour12}:${mins.toString().padStart(2, "0")} ${suffix}`
}

/**
 * @param {string} value
 */
export function parseTimeToMinute(value) {
  // nosemgrep -- RegExp.exec here is regex matching, not child_process.exec.
  const match = /^(\d{1,2}):(\d{2})$/.exec(value)
  if (!match) return null

  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null
  }

  return hours * 60 + minutes
}

/**
 * @param {{
 *   startsAt: Date | string | number
 *   endsAt: Date | string | number
 *   blocks?: Array<{ startsAt: Date | string | number, endsAt: Date | string | number }>
 *   appointments?: Array<{ startsAt: Date | string | number, endsAt: Date | string | number, status?: string }>
 * }} input
 */
export function hasAppointmentConflict({ startsAt, endsAt, blocks = [], appointments = [] }) {
  const start = dateValue(startsAt)
  const end = dateValue(endsAt)

  if (end <= start) {
    return true
  }

  const blocked = blocks.some((block) => intervalsOverlap(start, end, block.startsAt, block.endsAt))
  if (blocked) return true

  return appointments.some((appointment) => (
    appointmentIsActive(appointment.status ?? "CONFIRMED") &&
    intervalsOverlap(start, end, appointment.startsAt, appointment.endsAt)
  ))
}

/**
 * @param {{
 *   date: string
 *   serviceDurationMinutes: number
 *   bufferBeforeMinutes?: number
 *   stepMinutes?: number
 *   timeZone?: string
 *   now?: Date | string | number | null
 *   occupiedNow?: Date | string | number | null
 *   allowOffGridOccupiedCandidate?: boolean
 *   occupiedCandidate?: { startsAt: Date, minute: number }
 *   fitsAvailability?: (startsAt: Date, endsAt: Date) => boolean
 *   includeRepeatedWallTime?: boolean
 *   rules?: Array<{ dayOfWeek: number, startMinute: number, endMinute: number, active?: boolean }>
 *   blocks?: Array<{ startsAt: Date | string | number, endsAt: Date | string | number }>
 *   appointments?: Array<{ startsAt: Date | string | number, endsAt: Date | string | number, status?: string }>
 * }} input
 */
export function buildAvailabilitySlots({
  date,
  serviceDurationMinutes,
  bufferBeforeMinutes = 0,
  stepMinutes = 15,
  timeZone = "UTC",
  now = null,
  occupiedNow = null,
  occupiedCandidate,
  allowOffGridOccupiedCandidate = false,
  fitsAvailability,
  includeRepeatedWallTime = false,
  rules = [],
  blocks = [],
  appointments = [],
}) {
  // Bound available intervals, never shorten a saved service to fit them.
  const duration = clampInteger(serviceDurationMinutes, 60, 1, Number.MAX_SAFE_INTEGER)
  const before = clampInteger(bufferBeforeMinutes, 0, 0, duration)
  const step = clampInteger(stepMinutes, 15, 5, 120)
  const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay()
  const cutoff = now ? dateValue(now).getTime() : null
  const occupancyCutoff = occupiedNow ? dateValue(occupiedNow).getTime() : null
  const candidateLocal = occupiedCandidate ? calendarDateParts(occupiedCandidate.startsAt, timeZone) : null

  return rules
    .filter((rule) => rule.active !== false && rule.dayOfWeek === dayOfWeek)
    .flatMap((rule) => {
      const startMinute = clampInteger(rule.startMinute, 9 * 60, 0, 24 * 60)
      const endMinute = clampInteger(rule.endMinute, 17 * 60, 0, 24 * 60)
      const bounds = fitsAvailability ? [] : availabilityIntervalBounds(date, { startMinute, endMinute }, timeZone)
      // An add-on must begin occupancy at a grid point in this availability
      // interval. Its client arrival can follow any number of minutes of prep.
      if (occupiedCandidate && (occupiedCandidate.minute < startMinute
        || occupiedCandidate.minute >= endMinute
        || (!allowOffGridOccupiedCandidate && (occupiedCandidate.minute - startMinute) % step !== 0)
        || candidateLocal?.date !== date || candidateLocal.minute !== occupiedCandidate.minute
        || occupiedCandidate.startsAt.getTime() % 60_000 !== 0)) {
        return []
      }
      const slots = []
      const startMinutes = occupiedCandidate ? [occupiedCandidate.minute] : Array.from(
        { length: Math.max(0, Math.ceil((endMinute - startMinute) / step)) },
        (_, index) => startMinute + index * step,
      )
      for (const gridMinute of startMinutes) {
        // Fixed venues can offer both instants of a repeated wall-clock slot.
        const gridStarts = occupiedCandidate ? [occupiedCandidate.startsAt]
          : includeRepeatedWallTime
            ? availabilityIntervalBounds(date, { startMinute: gridMinute, endMinute: gridMinute + 1 }, timeZone)
              .map(({ startsAt }) => startsAt)
            : [dateAtMinute(date, gridMinute, timeZone)]
        for (const gridStart of gridStarts) {
          if (!occupiedCandidate && timeZone !== "UTC") {
            // During spring-forward, a missing wall-clock grid time can convert
            // to an instant already represented by a different grid point.
            const local = calendarDateParts(gridStart, timeZone)
            if (local.date !== date || local.minute !== gridMinute) continue
          }
          const startsAt = occupiedCandidate ? new Date(gridStart.getTime() + before * 60_000) : gridStart
          const occupiedStart = occupiedCandidate ? gridStart : new Date(gridStart.getTime() - before * 60_000)
          const minute = occupiedCandidate ? calendarDateParts(startsAt, timeZone).minute : gridMinute
          const endsAt = new Date(occupiedStart.getTime() + duration * 60_000)

          // The grid is based on client arrival, but prep must fit in availability
          // and must not be scheduled in the past, even with zero notice.
          if (!(fitsAvailability ? fitsAvailability(occupiedStart, endsAt)
              : bounds.some((bound) => occupiedStart >= bound.startsAt && endsAt <= bound.endsAt))
            || (cutoff !== null && (startsAt.getTime() < cutoff || occupiedStart.getTime() < (occupancyCutoff ?? cutoff)))) {
            continue
          }

          if (!hasAppointmentConflict({ startsAt: occupiedStart, endsAt, blocks, appointments })) {
            slots.push({
              startsAt,
              endsAt,
              startMinute: minute,
              endMinute: minute + duration - before,
              label: formatMinuteLabel(minute),
            })
          }
        }
      }

      return slots
    })
}
