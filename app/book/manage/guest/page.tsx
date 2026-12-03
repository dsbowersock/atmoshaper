import type { Metadata } from "next"
import { GuestBooking } from "./guest-booking"

export const metadata: Metadata = {
  title: "Manage booking",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
}

export default function GuestBookingPage() {
  return <GuestBooking />
}
