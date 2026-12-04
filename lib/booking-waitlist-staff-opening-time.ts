import { availabilityIntervalBounds, calendarDateParts, localDateTimeToUtc } from "./calendar.js"

/** Mirror the booking grid: fixed venues can publish both instants of a repeated wall time. */
export function staffWaitlistOpeningStarts(localStart: string, timeZone: string, fixedVenue: boolean) {
  const start = localDateTimeToUtc(localStart, timeZone)
  if (!start) return []

  // Reject normalized inputs, including local times skipped when clocks move forward.
  const { date, minute } = calendarDateParts(start, timeZone)
  const canonicalStart = `${date}T${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`
  if (canonicalStart !== localStart) return []

  return fixedVenue
    ? availabilityIntervalBounds(date, { startMinute: minute, endMinute: minute + 1 }, timeZone).map(({ startsAt }) => startsAt)
    : [start]
}

/** Require an explicit instant for a repeated time and check it against the current venue time zone. */
export function resolveStaffWaitlistOpeningStart(localStart: string, timeZone: string, fixedVenue: boolean, openingInstant: string) {
  const starts = staffWaitlistOpeningStarts(localStart, timeZone, fixedVenue)
  if (openingInstant) return starts.find((start) => start.toISOString() === openingInstant) ?? null
  return starts.length === 1 ? starts[0] : null
}
