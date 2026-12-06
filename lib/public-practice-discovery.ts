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
export const PRACTICE_DISCOVERY_MAX_OFFSET = 999_999
const RESULT_LIMIT = 24
const CANDIDATE_SCAN_BUDGET = 200
const ADMISSION_BATCH_SIZE = 8
const OFFER_LIMIT = 12

const visibleVariant = { active: true, clientVisible: true } satisfies Prisma.ServiceVariantWhereInput
const visibleService = {
  active: true, clientVisible: true, bookingRole: "PRIMARY", variants: { some: visibleVariant },
} satisfies Prisma.ServiceTypeWhereInput
const discoverySelect = {
  id: true, name: true, slug: true, primaryBookingSlug: true, publicBookingStateSlug: true, publicBookingSlug: true, publicLocationLabel: true,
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

function combinedOfferTerms(query: string) {
  // A name can contain the display separator, so consider each possible split.
  return [...query.matchAll(/·/g)].map(({ index }) => ({
    service: query.slice(0, index).trim(), variant: query.slice(index + 1).trim(),
  })).filter(({ service, variant }) => service && variant)
}

/** Project only public names, approved location label, durations and ordinary booking links. */
function publicPracticeListing(practice: DiscoveryCandidate, query = "", offerTerms: ReturnType<typeof combinedOfferTerms> = []) {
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
    .filter((variant) => (practiceMatches || matchesDiscoveryText(service.name, query) || matchesDiscoveryText(variant.name, query)
      || offerTerms.some((term) => matchesDiscoveryText(service.name, term.service) && matchesDiscoveryText(variant.name, term.variant)))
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

/** Bound each public search and resume after the last catalog candidate it processed. */
export async function readPublicPracticeDiscovery(db: Prisma.TransactionClient, query: string, offset = 0) {
  const textFilter = (value: string) => ({ contains: value.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const })
  const text = textFilter(query)
  const normalizedQuery = query.toLowerCase()
  const offerTerms = combinedOfferTerms(normalizedQuery)
  const where = {
    bookingPolicy: { enabled: true, discoveryEnabled: true },
    serviceTypes: { some: visibleService },
    ...(query ? { OR: [
      { name: text },
      { publicLocationLabel: text },
      { serviceTypes: { some: { ...visibleService, OR: [
        { name: text },
        { variants: { some: { ...visibleVariant, name: text } } },
        ...offerTerms.map(({ service, variant }) => ({ name: textFilter(service),
          variants: { some: { ...visibleVariant, name: textFilter(variant) } } })),
      ] } } },
    ] } : {}),
  } satisfies Prisma.PracticeWhereInput
  const candidates = await db.practice.findMany({
    where, select: discoverySelect, orderBy: [{ name: "asc" }, { id: "asc" }], take: CANDIDATE_SCAN_BUDGET + 1, skip: offset,
  })
  const listings = []
  const scanLimit = Math.min(candidates.length, CANDIDATE_SCAN_BUDGET)
  let inspected = 0
  // Entitlement reads use the same current admission rule as booking. Run only a few in parallel.
  while (inspected < scanLimit && listings.length < RESULT_LIMIT) {
    const batch = candidates.slice(inspected, Math.min(scanLimit, inspected + ADMISSION_BATCH_SIZE))
    const admitted = await Promise.all(batch.map(async (practice) => {
      const listing = publicPracticeListing(practice, normalizedQuery, offerTerms)
      return listing && await hasPracticeClientScheduling(db, practice.id) ? listing : null
    }))
    for (const listing of admitted) {
      inspected += 1
      if (listing) listings.push(listing)
      if (listings.length === RESULT_LIMIT) break
    }
  }
  const next = offset + inspected
  return { listings, limit: RESULT_LIMIT, nextOffset: inspected < candidates.length && next <= PRACTICE_DISCOVERY_MAX_OFFSET ? next : null }
}
