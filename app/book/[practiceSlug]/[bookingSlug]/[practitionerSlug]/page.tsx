import { renderPublicBookingPage } from "../../../public-booking-page"

export default async function LocatedPractitionerBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ practiceSlug: string; bookingSlug: string; practitionerSlug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { practiceSlug, bookingSlug, practitionerSlug } = await params
  const addressQuery = await searchParams
  const { service, location, source, reschedule } = addressQuery
  return renderPublicBookingPage({
    lookup: {
      kind: "therapist",
      practiceSlug,
      practitionerSlug,
      locationSlug: bookingSlug === "providers" ? undefined : bookingSlug,
      requestedPath: `/book/${practiceSlug}/${encodeURIComponent(bookingSlug)}/${encodeURIComponent(practitionerSlug)}`,
    },
    addressQuery,
    requestedSource: source,
    requestedService: typeof service === "string" ? service : undefined,
    requestedLocation: typeof location === "string" ? location : undefined,
    reschedule: typeof reschedule === "string" ? reschedule : undefined,
  })
}
