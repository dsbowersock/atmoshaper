import { renderPublicBookingPage } from "../public-booking-page"

export default async function BookingPage({
  params,
  searchParams,
}: {
  searchParams: Promise<{ service?: string; location?: string; provider?: string; reschedule?: string; source?: string }>
  params: Promise<{ practiceSlug: string }>
}) {
  const { practiceSlug } = await params
  const { service, location, provider, reschedule, source } = await searchParams
  return renderPublicBookingPage({
    requestedSource: source,
    reschedule: typeof reschedule === "string" ? reschedule : undefined,
    requestedService: typeof service === "string" ? service : undefined,
    requestedLocation: typeof location === "string" ? location : undefined,
    requestedProvider: typeof provider === "string" ? provider : undefined,
    lookup: { kind: "legal", practiceSlug },
  })
}
