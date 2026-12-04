import { availabilityIntervalBounds } from "./calendar.js"

export const MAX_CLASS_OCCURRENCES = 12

export class ClassScheduleError extends Error {}

/**
 * Resolves one unambiguous practice-local minute. The date round-trip rejects
 * overflow dates before checking for skipped or repeated wall-clock times.
 * @param {string} value
 * @param {string} timezone
 */
export function resolveClassLocalStart(value, timezone) {
  // nosemgrep -- RegExp.exec matches the local wall-clock input.
  const match = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  if (!match) return null

  const date = match[1]
  const midnight = new Date(`${date}T00:00:00Z`)
  if (!Number.isFinite(+midnight) || midnight.toISOString().slice(0, 10) !== date) return null

  const minute = Number(match[2]) * 60 + Number(match[3])
  const intervals = availabilityIntervalBounds(date, { startMinute: minute, endMinute: minute + 1 }, timezone)
  if (intervals.length !== 1 || +intervals[0].endsAt - +intervals[0].startsAt !== 60_000) return null
  return intervals[0].startsAt
}

/**
 * Expands the original wall-clock start separately for every local date so a
 * series retains its clock time when the practice offset changes.
 * @param {string} firstStart
 * @param {string} repeat
 * @param {string} count
 * @param {string} timezone
 */
export function buildRecurringClassSchedule(firstStart, repeat, count, timezone) {
  const intervalWeeks = repeat === "weekly" ? 1 : repeat === "every-other-week" ? 2 : 0
  if (!intervalWeeks) throw new ClassScheduleError("Choose a repeat schedule.")

  const sessionCount = Number(count)
  if (!/^\d+$/.test(count) || !Number.isInteger(sessionCount) || sessionCount < 2 || sessionCount > MAX_CLASS_OCCURRENCES) {
    throw new ClassScheduleError(`Enter 2 to ${MAX_CLASS_OCCURRENCES} sessions.`)
  }

  const firstStartsAt = resolveClassLocalStart(firstStart, timezone)
  if (!firstStartsAt) throw new ClassScheduleError("Choose a valid first start time that occurs once in the practice time zone.")

  const firstDate = firstStart.slice(0, 10)
  const time = firstStart.slice(10)
  const cursor = new Date(`${firstDate}T00:00:00Z`)
  const sessions = [{ date: firstDate, startsAt: firstStartsAt }]
  for (let index = 1; index < sessionCount; index += 1) {
    cursor.setUTCDate(cursor.getUTCDate() + intervalWeeks * 7)
    const date = cursor.toISOString().slice(0, 10)
    const startsAt = resolveClassLocalStart(`${date}${time}`, timezone)
    if (!startsAt) throw new ClassScheduleError(`${date} has no unique session start at this local time. Choose another start time.`)
    sessions.push({ date, startsAt })
  }
  return { intervalWeeks, sessions }
}
