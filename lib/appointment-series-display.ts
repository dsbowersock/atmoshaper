/** Display the agreed occurrence times in their own venue or practice time zone. */
export function appointmentOccurrenceTime(startsAt: Date | string, endsAt: Date | string, timezone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" })
  return `${formatter.format(new Date(startsAt))}–${formatter.format(new Date(endsAt))}`
}

export function appointmentSeriesPath(id: string, practiceId: string) {
  return `/calendar/appointment-series/${encodeURIComponent(id)}?practice=${encodeURIComponent(practiceId)}`
}
