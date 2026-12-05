import { calendarDateParts } from "./calendar.js"
import { expandCalendarRecurrence, resolveClassLocalStart } from "./class-recurrence.js"

export const MAX_APPOINTMENT_OCCURRENCES = 12

/** Format the scheduled minute for a local date-time input, regardless of the browser time zone. */
export function appointmentSeriesLocalStart(startsAt, timezone) {
  const { date, minute } = calendarDateParts(startsAt, timezone)
  const hour = String(Math.floor(minute / 60)).padStart(2, "0")
  return `${date}T${hour}:${String(minute % 60).padStart(2, "0")}`
}

/** Apply the anchor's wall-clock shift to one booked occurrence, including previously moved dates. */
export function shiftAppointmentSeriesStart(originalAnchor, newAnchor, startsAt, timezone) {
  if (!/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(newAnchor)) return null
  const target = new Date(`${newAnchor}Z`)
  if (!Number.isFinite(+target) || target.toISOString().slice(0, 16) !== newAnchor) return null
  const shift = +target - Date.parse(`${originalAnchor}Z`)
  const local = appointmentSeriesLocalStart(startsAt, timezone)
  const moved = new Date(Date.parse(`${local}Z`) + shift).toISOString().slice(0, 16)
  return resolveClassLocalStart(moved, timezone)
}

/** Resolve venue-local dates individually, keeping invalid clock times available as conflicts in the preview. */
export function buildAppointmentSeriesSchedule(firstStart, repeat, count, timezone) {
  const intervalWeeks = repeat === "weekly" ? 1 : repeat === "every-other-week" ? 2 : 0
  if (!intervalWeeks) throw new Error("Choose a repeat schedule.")

  const occurrenceCount = Number(count)
  if (!/^\d+$/.test(count) || !Number.isInteger(occurrenceCount)
    || occurrenceCount < 2 || occurrenceCount > MAX_APPOINTMENT_OCCURRENCES) {
    throw new Error(`Enter 2 to ${MAX_APPOINTMENT_OCCURRENCES} appointments.`)
  }

  const occurrences = expandCalendarRecurrence(firstStart, intervalWeeks, occurrenceCount, timezone)
  if (!occurrences.length) throw new Error("Choose a valid first appointment date and time.")
  return { intervalWeeks, occurrences }
}
