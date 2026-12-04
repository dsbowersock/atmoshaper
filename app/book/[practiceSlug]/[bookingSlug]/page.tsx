import { renderPublicBookingPage } from "../../public-booking-page"

export default async function BrandedBookingPage({
  params,
  searchParams,
}: {
  searchParams: Promise<{ service?: string; location?: string; provider?: string; reschedule?: string; source?: string }>
  params: Promise<{ practiceSlug: string; bookingSlug: string }>
}) {
  const { practiceSlug, bookingSlug } = await params
  const stateSlug = practiceSlug
  const { service, location, provider, reschedule, source } = await searchParams
  return renderPublicBookingPage({
    requestedSource: source,
    reschedule: typeof reschedule === "string" ? reschedule : undefined,
    requestedService: typeof service === "string" ? service : undefined,
    requestedLocation: typeof location === "string" ? location : undefined,
    requestedProvider: typeof provider === "string" ? provider : undefined,
    lookup: { kind: "branded", stateSlug, bookingSlug },
  })
}
