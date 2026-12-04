import { renderPublicBookingPage } from "../../../public-booking-page"

export default async function PractitionerBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ practiceSlug: string; practitionerSlug: string }>
  searchParams: Promise<{ service?: string }>
}) {
  const { practiceSlug, practitionerSlug } = await params
  const { service } = await searchParams
  return renderPublicBookingPage({
    lookup: { kind: "therapist", practiceSlug, practitionerSlug },
    requestedService: typeof service === "string" ? service : undefined,
  })
}
