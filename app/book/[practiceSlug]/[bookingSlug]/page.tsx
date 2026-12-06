import { renderPublicBookingPage } from "../../public-booking-page"
import { normalizePublicBookingStateSlug } from "@/lib/public-booking-url"

export default async function BookingAddressPage({
  params,
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
  params: Promise<{ practiceSlug: string; bookingSlug: string }>
}) {
  const { practiceSlug, bookingSlug } = await params
  const addressQuery = await searchParams
  const { service, location, provider, reschedule, source } = addressQuery
  const stateSlug = normalizePublicBookingStateSlug(practiceSlug)
  return renderPublicBookingPage({
    addressQuery,
    requestedSource: source,
    reschedule: typeof reschedule === "string" ? reschedule : undefined,
    requestedService: typeof service === "string" ? service : undefined,
    requestedLocation: typeof location === "string" ? location : undefined,
    requestedProvider: typeof provider === "string" ? provider : undefined,
    lookup: stateSlug
      ? { kind: "branded", stateSlug, bookingSlug }
      : { kind: "therapist", practiceSlug, practitionerSlug: bookingSlug, requestedPath: `/book/${practiceSlug}/${encodeURIComponent(bookingSlug)}` },
  })
}
