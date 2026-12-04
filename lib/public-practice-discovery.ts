import "server-only"

import type { Prisma } from "@prisma/client"
import { isPublicBookingProvider } from "@/lib/booking-policy"
import { isAppointmentPilotPractice } from "@/lib/practice-payments/pilot-access"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { legalPublicBookingPath, publicBookingPathForPractice, publicBookingSelectionPath } from "@/lib/public-booking-url"
import { publicServiceCanSchedule } from "@/lib/public-service-entry"
import { isServiceProviderEligible } from "@/lib/service-catalog"

export const PRACTICE_DISCOVERY_PATH = "/find-a-practice"
export const PRACTICE_DISCOVERY_QUERY_MAX = 80
const RESULT_LIMIT = 24
const CANDIDATE_PAGE_SIZE = 100
const OFFER_LIMIT = 12

const visibleVariant = { active: true, clientVisible: true } satisfies Prisma.ServiceVariantWhereInput
const visibleService = {
  active: true, clientVisible: true, bookingRole: "PRIMARY", variants: { some: visibleVariant },
} satisfies Prisma.ServiceTypeWhereInput
const discoverySelect = {
  id: true, name: true, slug: true, publicBookingStateSlug: true, publicBookingSlug: true, publicLocationLabel: true,
  bookingPolicy: { select: { enabled: true, publicRosterConfigured: true, approvalMode: true } },
  memberships: { where: { role: { in: ["OWNER", "THERAPIST"] } }, select: { userId: true } },
  providerBookingPolicies: { select: { providerUserId: true, publiclyBookable: true, practitionerSlug: true } },
  serviceTypes: {
    where: visibleService,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      name: true, eligibleProviderIds: true, publicEntryAction: true,
      variants: {
        where: visibleVariant,
        orderBy: [{ sortOrder: "asc" }, { durationMinutes: "asc" }, { id: "asc" }],
        select: { id: true, name: true, durationMinutes: true, eligibleProviderIds: true },
      },
    },
  },
} satisfies Prisma.PracticeSelect

type DiscoveryCandidate = Prisma.PracticeGetPayload<{ select: typeof discoverySelect }>

function matchesDiscoveryText(value: string | null, query: string) {
  return value?.toLowerCase().includes(query)
}

/** Project only public names, approved location label, durations and ordinary booking links. */
function publicPracticeListing(practice: DiscoveryCandidate, query = "") {
  if (!practice.bookingPolicy?.enabled || isAppointmentPilotPractice(practice.id) || !legalPublicBookingPath(practice)) return null
  const approvalMode = practice.bookingPolicy.approvalMode
  const bookingPath = publicBookingPathForPractice(practice)
  const providerPolicy = new Map(practice.providerBookingPolicies.map((policy) => [policy.providerUserId, policy]))
  const publicProviders = practice.memberships.map(({ userId }) => userId)
    .filter((id) => isPublicBookingProvider(practice.bookingPolicy?.publicRosterConfigured ?? false, providerPolicy.get(id)))
  const practiceMatches = matchesDiscoveryText(practice.name, query) || matchesDiscoveryText(practice.publicLocationLabel, query)
  const offers = practice.serviceTypes.filter((service) =>
    publicServiceCanSchedule(service.publicEntryAction, approvalMode),
  ).flatMap((service) => service.variants
    .filter((variant) => (practiceMatches || matchesDiscoveryText(service.name, query) || matchesDiscoveryText(variant.name, query))
      && publicProviders.some((provider) => isServiceProviderEligible(provider, service.eligibleProviderIds, variant.eligibleProviderIds)))
    .map((variant) => ({
      name: variant.name === service.name ? service.name : `${service.name} · ${variant.name}`,
      durationMinutes: variant.durationMinutes,
      href: publicBookingSelectionPath(bookingPath, { service: variant.id, source: "discovery" }),
    })))
  if (!offers.length) return null
  return {
    name: practice.name,
    locationLabel: practice.publicLocationLabel,
    href: publicBookingSelectionPath(bookingPath, { source: "discovery" }),
    offers: offers.slice(0, OFFER_LIMIT),
  }
}

/** The setting can be enabled only for an eligible public catalog in the currently locked practice. */
export async function canEnablePublicPracticeDiscovery(db: Prisma.TransactionClient, practiceId: string) {
  const practice = await db.practice.findUnique({ where: { id: practiceId }, select: discoverySelect })
  return Boolean(practice && publicPracticeListing(practice) && await hasPracticeClientScheduling(db, practiceId))
}

/** Use the public catalog and roster as an admission filter. The booking page owns the actual times and terms. */
export async function readPublicPracticeDiscovery(db: Prisma.TransactionClient, query: string) {
  const term = query.replace(/[\\%_]/g, "\\$&")
  const text = { contains: term, mode: "insensitive" as const }
  const where = {
    bookingPolicy: { enabled: true, discoveryEnabled: true },
    serviceTypes: { some: visibleService },
    ...(query ? { OR: [
      { name: text },
      { publicLocationLabel: text },
      { serviceTypes: { some: { ...visibleService, OR: [
        { name: text },
        { variants: { some: { ...visibleVariant, name: text } } },
      ] } } },
    ] } : {}),
  } satisfies Prisma.PracticeWhereInput
  const normalizedQuery = query.toLowerCase()
  const results = []
  let cursor: string | undefined
  // Runtime eligibility can reject an entire page. Apply the result limit after admission.
  do {
    const candidates: DiscoveryCandidate[] = await db.practice.findMany({
      where, select: discoverySelect, orderBy: [{ name: "asc" }, { id: "asc" }], take: CANDIDATE_PAGE_SIZE,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    })
    for (const practice of candidates) {
      const listing = publicPracticeListing(practice, normalizedQuery)
      if (listing && await hasPracticeClientScheduling(db, practice.id)) results.push(listing)
      if (results.length === RESULT_LIMIT) return { listings: results, limit: RESULT_LIMIT }
    }
    cursor = candidates.length === CANDIDATE_PAGE_SIZE ? candidates.at(-1)?.id : undefined
  } while (cursor)
  return { listings: results, limit: RESULT_LIMIT }
}
