import { WaitlistEntries } from "../waitlist-entries"

export const metadata = { title: "Appointment waitlist", robots: { index: false, follow: false } }

export default async function AppointmentWaitlistEntryPage({ params }: { params: Promise<{ entryId: string }> }) {
  const { entryId } = await params
  // Keep the cookie path byte-for-byte identical to the requested segment.
  return <WaitlistEntries entryId={entryId.replaceAll("_", ":")} />
}
