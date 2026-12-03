import { renderPublicBookingPage } from "../public-booking-page"

export default async function BookingPage({
  params,
  searchParams,
}: {
  searchParams: Promise<{ service?: string; reschedule?: string }>
  params: Promise<{ practiceSlug: string }>
}) {
  const { practiceSlug } = await params
  const { service, reschedule } = await searchParams
  return renderPublicBookingPage({ reschedule: typeof reschedule === "string" ? reschedule : undefined, requestedService: typeof service === "string" ? service : undefined, lookup: { kind: "legal", practiceSlug } })
}
