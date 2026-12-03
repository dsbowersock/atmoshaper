import { renderPublicBookingPage } from "../public-booking-page"

export default async function BookingPage({
  params,
  searchParams,
}: {
  searchParams: Promise<{ service?: string }>
  params: Promise<{ practiceSlug: string }>
}) {
  const { practiceSlug } = await params
  const { service } = await searchParams
  return renderPublicBookingPage({ requestedService: typeof service === "string" ? service : undefined, lookup: { kind: "legal", practiceSlug } })
}
