import { renderPublicBookingPage } from "../../../public-booking-page"

export default async function PractitionerBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ practiceSlug: string; practitionerSlug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { practiceSlug, practitionerSlug } = await params
  const addressQuery = await searchParams
  const { service, location, source } = addressQuery
  return renderPublicBookingPage({
    lookup: { kind: "therapist", practiceSlug, practitionerSlug },
    addressQuery,
    requestedSource: source,
    requestedService: typeof service === "string" ? service : undefined,
    requestedLocation: typeof location === "string" ? location : undefined,
  })
}
