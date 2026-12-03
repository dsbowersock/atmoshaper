import { renderPublicBookingPage } from "../../public-booking-page"

export default async function BrandedBookingPage({
  params,
  searchParams,
}: {
  searchParams: Promise<{ service?: string }>
  params: Promise<{ practiceSlug: string; bookingSlug: string }>
}) {
  const { practiceSlug, bookingSlug } = await params
  const stateSlug = practiceSlug
  const { service } = await searchParams
  return renderPublicBookingPage({ requestedService: typeof service === "string" ? service : undefined, lookup: { kind: "branded", stateSlug, bookingSlug } })
}
