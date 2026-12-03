import { WaitlistEntries } from "./waitlist-entries"

export const metadata = { title: "Appointment waitlist", robots: { index: false, follow: false } }

export default function AppointmentWaitlistPage() {
  return <WaitlistEntries />
}
