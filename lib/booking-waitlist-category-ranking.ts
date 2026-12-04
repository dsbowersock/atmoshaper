import type { BookingWaitlistCategoryRanking } from "@prisma/client"

type CategoryMatch = {
  variantId: string
  providerId: string
  startsAt: string
  locationId?: string
  durationMinutes: number
  price: { cents: number; currency: string } | null
}

type OpeningPreference = {
  preferredProviderId: string | null
  preferredStartsAt: Date | null
  preferredLocationId?: string | null
}

export const waitlistCategoryRankingLabels = {
  HIGHEST_PRICE: "Highest price",
  LOWEST_PRICE: "Lowest price",
  SHORTEST_DURATION: "Shortest duration",
  LONGEST_DURATION: "Longest duration",
} satisfies Record<BookingWaitlistCategoryRanking, string>

export function parseWaitlistCategoryRanking(value: string): BookingWaitlistCategoryRanking | null {
  return Object.hasOwn(waitlistCategoryRankingLabels, value) ? value as BookingWaitlistCategoryRanking : null
}

/** Rank only eligible variants. For tied metrics or incomparable prices, honor preferences, then time and stable variant/provider IDs. */
export function selectCategoryWaitlistMatch<T extends CategoryMatch>(
  eligible: T[],
  ranking: BookingWaitlistCategoryRanking,
  preference: OpeningPreference,
): T | null {
  const priceRanking = ranking === "HIGHEST_PRICE" || ranking === "LOWEST_PRICE"
  const currency = eligible[0]?.price?.currency
  const comparablePrices = currency && eligible.every(({ price }) => price?.currency === currency)
  const direction = ranking === "HIGHEST_PRICE" || ranking === "LONGEST_DURATION" ? -1 : 1
  const preferredStart = preference.preferredStartsAt?.toISOString()
  const score = (candidate: T) => priceRanking
    ? comparablePrices ? candidate.price!.cents : 0
    : candidate.durationMinutes

  return [...eligible].sort((left, right) => (
    direction * (score(left) - score(right))
    || Number(right.providerId === preference.preferredProviderId) - Number(left.providerId === preference.preferredProviderId)
    || (preference.preferredLocationId ? Number(right.locationId === preference.preferredLocationId)
      - Number(left.locationId === preference.preferredLocationId) : 0)
    || Number(right.startsAt === preferredStart) - Number(left.startsAt === preferredStart)
    || left.startsAt.localeCompare(right.startsAt)
    || left.variantId.localeCompare(right.variantId)
    || left.providerId.localeCompare(right.providerId)
  ))[0] ?? null
}
