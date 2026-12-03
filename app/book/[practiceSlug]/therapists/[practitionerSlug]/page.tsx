import { renderPublicBookingPage } from "../../../public-booking-page"

export default async function PractitionerBookingPage({
  params,
}: {
  params: Promise<{ practiceSlug: string; practitionerSlug: string }>
}) {
  const { practiceSlug, practitionerSlug } = await params
  return renderPublicBookingPage({ lookup: { kind: "therapist", practiceSlug, practitionerSlug } })
}
