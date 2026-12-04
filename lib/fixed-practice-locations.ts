import { availabilityIntervalBounds, calendarDateParts, formatMinuteLabel } from "./calendar.js"

export type FixedLocationHour = { dayOfWeek: number; startMinute: number; endMinute: number }
export type FixedLocationDisplay = { name: string; address: string | null; timezone: string; weeklyHours: FixedLocationHour[] }
export type FixedLocation = FixedLocationDisplay & { id: string }

export const FIXED_LOCATION_WEEKDAYS = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
] as const

/** Weekly windows are wall minutes on the named day. Use an end of 1440 for midnight. */
export function fixedLocationHours(value: unknown): FixedLocationHour[] {
  if (!Array.isArray(value)) return []
  return value.filter((hour): hour is FixedLocationHour =>
    hour != null && typeof hour === "object"
    && Number.isInteger(hour.dayOfWeek) && hour.dayOfWeek >= 0 && hour.dayOfWeek < 7
    && Number.isInteger(hour.startMinute) && hour.startMinute >= 0
    && Number.isInteger(hour.endMinute) && hour.endMinute > hour.startMinute && hour.endMinute <= 1440
  ).map(({ dayOfWeek, startMinute, endMinute }) => ({ dayOfWeek, startMinute, endMinute }))
}

export function fixedLocationHoursLabel(hour: FixedLocationHour): string {
  return `${FIXED_LOCATION_WEEKDAYS[hour.dayOfWeek]} ${formatMinuteLabel(hour.startMinute)}–${hour.endMinute === 1440 ? "midnight" : formatMinuteLabel(hour.endMinute)}`
}

export function fixedLocationRulesForDate(hours: FixedLocationHour[], date: string): FixedLocationHour[] {
  const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay()
  return hours.filter((hour) => hour.dayOfWeek === dayOfWeek)
}

type WallMinutes = Pick<FixedLocationHour, "startMinute" | "endMinute">

/**
 * Verifies continuous UTC coverage across local dates and offset changes.
 * Looking up both overnight days lets touching hours join without crossing a closed gap.
 */
export function availabilityInTimeZone(timezone: string, hoursForDate: (date: string) => WallMinutes[]) {
  const boundsForDate = new Map<string, ReturnType<typeof availabilityIntervalBounds>>()
  return (startsAt: Date, endsAt: Date): boolean => {
    if (endsAt <= startsAt) return false
    const startDate = calendarDateParts(startsAt, timezone).date
    const endDate = calendarDateParts(new Date(+endsAt - 1), timezone).date
    const cursor = new Date(`${startDate}T00:00:00.000Z`)
    let coveredUntil = +startsAt
    for (let date = startDate; date <= endDate; date = cursor.toISOString().slice(0, 10)) {
      let bounds = boundsForDate.get(date)
      if (!bounds) {
        bounds = hoursForDate(date).flatMap((hours) => availabilityIntervalBounds(date, hours, timezone))
          .sort((first, second) => +first.startsAt - +second.startsAt)
        boundsForDate.set(date, bounds)
      }
      for (const bound of bounds) {
        if (+bound.startsAt > coveredUntil) break
        coveredUntil = Math.max(coveredUntil, +bound.endsAt)
        if (coveredUntil >= +endsAt) return true
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1)
    }
    return false
  }
}

export function fixedLocationAvailability(location: Pick<FixedLocationDisplay, "timezone" | "weeklyHours">) {
  return availabilityInTimeZone(location.timezone, (date) => fixedLocationRulesForDate(location.weeklyHours, date))
}

/** Displays the terms accepted at booking even after the practice changes or unpublishes the venue. */
export function bookedFixedLocation(row: {
  fixedLocationId: string | null
  bookingLocation: string | null
  bookingLocationAddress: string | null
  bookingTimezone: string | null
  bookingLocationHours: unknown
}): FixedLocation | null {
  if (!row.fixedLocationId || !row.bookingLocation || !row.bookingTimezone) return null
  return {
    id: row.fixedLocationId,
    name: row.bookingLocation,
    address: row.bookingLocationAddress,
    timezone: row.bookingTimezone,
    weeklyHours: fixedLocationHours(row.bookingLocationHours),
  }
}
