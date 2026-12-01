import { renderPublicBookingPage } from "@/app/book/public-booking-page"

export default async function BookingPreviewPage({ searchParams }: { searchParams: Promise<{ practice?: string }> }) {
  const { practice } = await searchParams
  return renderPublicBookingPage({ lookup: { kind: "preview", practiceId: practice ?? "" } })
}
