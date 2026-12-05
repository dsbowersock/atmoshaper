import { renderPublicBookingPage } from "@/app/book/public-booking-page"

export const metadata = {
  title: "Waitlist opening",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
}

export default async function WaitlistOpeningPage({ params, searchParams }: {
  params: Promise<{ openingId: string }>
  searchParams: Promise<{ reschedule?: string | string[] }>
}) {
  const [{ openingId }, { reschedule }] = await Promise.all([params, searchParams])
  return renderPublicBookingPage({
    lookup: { kind: "waitlist-opening", openingId },
    reschedule: typeof reschedule === "string" ? reschedule : undefined,
  })
}
