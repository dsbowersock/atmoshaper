import { renderPublicBookingPage } from "@/app/book/public-booking-page"

export const metadata = {
  title: "Waitlist opening",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
}

export default async function WaitlistOpeningPage({ params }: { params: Promise<{ openingId: string }> }) {
  const { openingId } = await params
  return renderPublicBookingPage({ lookup: { kind: "waitlist-opening", openingId } })
}
