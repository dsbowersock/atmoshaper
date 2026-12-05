"use server"

import { readBookingAttendance } from "@/lib/booking-attendance"

/** The attendance credential is independent of any signed-in account. */
export async function openBookingAttendance(form: FormData) {
  // Next.js formats primitive action arguments in dev logs. Keep the credential inside FormData.
  const token = form instanceof FormData ? form.get("token") : null
  return typeof token === "string" && token.length <= 138 ? readBookingAttendance(token) : null
}
