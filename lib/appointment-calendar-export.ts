import { createHash } from "node:crypto"

type AppointmentCalendarSlot = { id: string; startsAt: Date; endsAt: Date; updatedAt: Date }

function calendarUtc(date: Date) {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, "")
}

/** Export accepted UTC instants and stamp the stored appointment revision for this standalone calendar file. */
export function appointmentCalendar(slot: AppointmentCalendarSlot) {
  if (!(slot.startsAt < slot.endsAt) || !Number.isFinite(+slot.updatedAt)) return null
  const startsAt = calendarUtc(slot.startsAt)
  const endsAt = calendarUtc(slot.endsAt)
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
    `DTSTAMP:${calendarUtc(slot.updatedAt)}`,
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
