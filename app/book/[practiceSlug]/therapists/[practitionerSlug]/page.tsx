import { renderPublicBookingPage } from "../../../public-booking-page"

export default async function PractitionerBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ practiceSlug: string; practitionerSlug: string }>
  searchParams: Promise<{ service?: string; location?: string; source?: string }>
}) {
  const { practiceSlug, practitionerSlug } = await params
  const { service, location, source } = await searchParams
  return renderPublicBookingPage({
    lookup: { kind: "therapist", practiceSlug, practitionerSlug },
    requestedSource: source,
    requestedService: typeof service === "string" ? service : undefined,
    requestedLocation: typeof location === "string" ? location : undefined,
  })
}
