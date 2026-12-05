import type { Metadata } from "next"
import { BookingAttendanceView } from "./booking-attendance-view"

export const metadata: Metadata = {
  title: "Appointment attendance",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
}

export default function BookingAttendancePage() {
  return <BookingAttendanceView />
}
