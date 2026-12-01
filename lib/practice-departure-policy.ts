type Ownership = "PRACTICE" | "PRACTITIONER"

export type AppointmentHandoffTerms = {
  startsAt: Date
  endsAt: Date
  location: string | null
  merchantPracticeId: string | null
  merchantLabel: string | null
}

/** Identical appointment terms carry forward without asking the client to confirm again. */
export function appointmentHandoffState(ownership: Ownership, original: AppointmentHandoffTerms, proposed: AppointmentHandoffTerms | null, kind?: "LAPSE") {
  if (ownership === "PRACTICE" && !kind) return "OWNER_RESOLUTION"
  if (!proposed) return "PENDING_SETUP"
  if (ownership === "PRACTICE") return "AWAITING_CLIENT"
  const changed = proposed.startsAt.getTime() !== original.startsAt.getTime()
    || proposed.endsAt.getTime() !== original.endsAt.getTime()
    || proposed.location !== original.location
    || proposed.merchantPracticeId !== original.merchantPracticeId
    || proposed.merchantLabel !== original.merchantLabel
  return changed ? "AWAITING_CLIENT" : "TRANSFERRED"
}

/** Account-backed bookings bind to the original account; guest bookings require a verified email match. */
export function ownsDepartureNotice(
  booking: { clientUserId: string | null; clientEmail: string | null },
  actor: { id: string; email: string | null; emailVerified: boolean },
) {
  if (booking.clientUserId) return booking.clientUserId === actor.id
  return Boolean(actor.emailVerified && actor.email && booking.clientEmail
    && actor.email.trim().toLowerCase() === booking.clientEmail)
}
