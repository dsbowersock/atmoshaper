import { expandCalendarRecurrence } from "./class-recurrence.js"

export const MAX_APPOINTMENT_OCCURRENCES = 12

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
