import { renderPublicBookingPage } from "../public-booking-page"

export default async function BookingPage({
  params,
  searchParams,
}: {
  searchParams: Promise<{ service?: string; location?: string; reschedule?: string }>
  params: Promise<{ practiceSlug: string }>
}) {
  const { practiceSlug } = await params
  const { service, location, reschedule } = await searchParams
  return renderPublicBookingPage({
    reschedule: typeof reschedule === "string" ? reschedule : undefined,
    requestedService: typeof service === "string" ? service : undefined,
    requestedLocation: typeof location === "string" ? location : undefined,
    lookup: { kind: "legal", practiceSlug },
  })
}
