"use server"

import { readBookingAttendance } from "@/lib/booking-attendance"

/** The attendance credential is independent of any signed-in account. */
export async function openBookingAttendance(token: string) {
  if (typeof token !== "string" || token.length > 138) return null
  return readBookingAttendance(token)
}
