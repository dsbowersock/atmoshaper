const CHECK_IN_LEAD_MS = 30 * 60_000

/** @typedef {"SCHEDULED" | "CHECKED_IN" | "IN_SERVICE"} AppointmentProgressState */
/** @typedef {{ state: AppointmentProgressState, canCheckIn: boolean, canStartService: boolean }} AppointmentProgress */
/**
 * @typedef {{
 *   startsAt: Date, endsAt: Date, status: string, checkedInAt: Date | null, serviceStartedAt: Date | null,
 *   event: { status: string, blocksAvailability: boolean },
 *   departures: readonly unknown[],
 *   bookingGroup?: { prepayment: { state: string } | null } | null,
 * }} ProgressBooking
 */

/**
 * Progress follows the client-facing appointment window and remains separate from booking approval.
 * @param {ProgressBooking} appointment
 * @param {Date} now
 * @returns {AppointmentProgress | null}
 */
export function appointmentProgress(appointment, now) {
  const { status, event, bookingGroup, departures, checkedInAt, serviceStartedAt } = appointment
  if (status !== "CONFIRMED" || event.status !== "CONFIRMED" || !event.blocksAvailability
    || departures.length > 0 || (bookingGroup?.prepayment && bookingGroup.prepayment.state !== "CONFIRMED")) return null
  return {
    state: serviceStartedAt ? "IN_SERVICE" : checkedInAt ? "CHECKED_IN" : "SCHEDULED",
    canCheckIn: !checkedInAt && +now >= +appointment.startsAt - CHECK_IN_LEAD_MS && now < appointment.endsAt,
    canStartService: Boolean(checkedInAt) && !serviceStartedAt,
  }
}

/**
 * Front-desk roles can manage visits in their workspace. A therapist's write is limited to their schedule.
 * @param {string} role
 * @param {string} userId
 * @param {string} therapistId
 */
export function canManageAppointmentProgress(role, userId, therapistId) {
  return role === "OWNER" || role === "STAFF" || (role === "THERAPIST" && userId === therapistId)
}

/** @param {AppointmentProgressState} state */
export function appointmentProgressLabel(state) {
  if (state === "IN_SERVICE") return "In service"
  if (state === "CHECKED_IN") return "Checked in"
  return "Scheduled"
}
