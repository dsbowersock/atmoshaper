import { renderPublicBookingPage } from "../public-booking-page"

export default async function BookingPage({
  params,
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
  params: Promise<{ practiceSlug: string }>
}) {
  const { practiceSlug } = await params
  const addressQuery = await searchParams
  const { service, location, provider, reschedule, source } = addressQuery
  return renderPublicBookingPage({
    addressQuery,
    requestedSource: source,
    reschedule: typeof reschedule === "string" ? reschedule : undefined,
    requestedService: typeof service === "string" ? service : undefined,
    requestedLocation: typeof location === "string" ? location : undefined,
    requestedProvider: typeof provider === "string" ? provider : undefined,
    lookup: { kind: "legal", practiceSlug },
  })
}
