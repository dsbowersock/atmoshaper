/** Keep the approved public contact to a single international dialable number. @param {unknown} value */
export function publicServiceCallPhone(value) {
  if (typeof value !== "string" || value.length > 32 || !/^\+[\d ().-]+$/.test(value.trim())) return null
  const number = value.trim().replace(/[ ().-]/g, "")
  return /^\+[1-9][0-9]{6,14}$/.test(number) ? number : null
}

/**
 * An unset action preserves ordinary online booking. Explicit Request uses the
 * practice's current manual approval flow, and Call has no online booking.
 * @param {unknown} action
 * @param {string} approvalMode
 */
export function publicServiceCanSchedule(action, approvalMode) {
  return action == null || action === "BOOK" || (action === "REQUEST" && approvalMode === "MANUAL")
}
