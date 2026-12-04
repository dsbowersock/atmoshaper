import { createHash } from "node:crypto"

type AppointmentCalendarSlot = { id: string; startsAt: string; endsAt: string }

function calendarUtc(date: Date) {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, "")
}

/** Export the client's accepted instants using UTC even when local wall times repeat at a DST change. */
export function appointmentCalendar(slot: AppointmentCalendarSlot, exportedAt = new Date()) {
  const start = new Date(slot.startsAt)
  const end = new Date(slot.endsAt)
  if (!(start < end)) return null
  const startsAt = calendarUtc(start)
  const endsAt = calendarUtc(end)
  if (startsAt === endsAt) return null

  const digest = createHash("sha256").update(`atmoshaper:appointment-calendar:v1:${slot.id}`).digest("hex")
  const uid = `UID:${digest}@atmoshaper`
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AtmoShaper//Appointment Calendar//EN",
    "BEGIN:VEVENT",
    // All content is ASCII. Fold the opaque UID at the iCalendar 75-octet limit.
    `${uid.slice(0, 75)}\r\n ${uid.slice(75)}`,
    `DTSTAMP:${calendarUtc(exportedAt)}`,
    `DTSTART:${startsAt}`,
    `DTEND:${endsAt}`,
    "SUMMARY:Appointment",
    "DESCRIPTION:Scheduled with AtmoShaper.",
    "CLASS:PRIVATE",
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n")
}
