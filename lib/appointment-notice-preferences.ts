export const APPOINTMENT_NOTICE_MAX_MINUTES = 7 * 24 * 60

export type AppointmentNoticeChoice = { channel: "EMAIL" | "SMS" | null; phone: string | null }

/** Null disables a timing. Undefined distinguishes invalid or absent inputs from an intentional blank. */
export function appointmentNoticeTiming(value: FormDataEntryValue | null, min: 0 | 1) {
  if (value === "") return null
  if (typeof value !== "string" || !/^\d{1,5}$/.test(value)) return undefined
  const minutes = Number(value)
  return minutes >= min && minutes <= APPOINTMENT_NOTICE_MAX_MINUTES ? minutes : undefined
}

/** An SMS selection requires affirmation for its exact number and an available transport. */
export function appointmentNoticeChoice(
  channel: unknown, value: unknown, consent: unknown, acceptsSms: (phone: string) => boolean,
): AppointmentNoticeChoice | null {
  if (channel === "OFF") return { channel: null, phone: null }
  if (channel === "EMAIL") return { channel, phone: null }
  if (channel !== "SMS" || consent !== "yes" || typeof value !== "string" || value.length > 32) return null
  const compact = value.trim().replace(/[ ().-]/g, "")
  const phone = /^\d{10}$/.test(compact) ? "+1" + compact : compact
  return /^\+[1-9]\d{7,14}$/.test(phone) && acceptsSms(phone) ? { channel, phone } : null
}
