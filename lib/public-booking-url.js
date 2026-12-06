// @ts-check

export const US_STATE_OPTIONS = Object.freeze([
  ["alabama", "Alabama"],
  ["alaska", "Alaska"],
  ["arizona", "Arizona"],
  ["arkansas", "Arkansas"],
  ["california", "California"],
  ["colorado", "Colorado"],
  ["connecticut", "Connecticut"],
  ["delaware", "Delaware"],
  ["district-of-columbia", "District of Columbia"],
  ["florida", "Florida"],
  ["georgia", "Georgia"],
  ["hawaii", "Hawaii"],
  ["idaho", "Idaho"],
  ["illinois", "Illinois"],
  ["indiana", "Indiana"],
  ["iowa", "Iowa"],
  ["kansas", "Kansas"],
  ["kentucky", "Kentucky"],
  ["louisiana", "Louisiana"],
  ["maine", "Maine"],
  ["maryland", "Maryland"],
  ["massachusetts", "Massachusetts"],
  ["michigan", "Michigan"],
  ["minnesota", "Minnesota"],
  ["mississippi", "Mississippi"],
  ["missouri", "Missouri"],
  ["montana", "Montana"],
  ["nebraska", "Nebraska"],
  ["nevada", "Nevada"],
  ["new-hampshire", "New Hampshire"],
  ["new-jersey", "New Jersey"],
  ["new-mexico", "New Mexico"],
  ["new-york", "New York"],
  ["north-carolina", "North Carolina"],
  ["north-dakota", "North Dakota"],
  ["ohio", "Ohio"],
  ["oklahoma", "Oklahoma"],
  ["oregon", "Oregon"],
  ["pennsylvania", "Pennsylvania"],
  ["rhode-island", "Rhode Island"],
  ["south-carolina", "South Carolina"],
  ["south-dakota", "South Dakota"],
  ["tennessee", "Tennessee"],
  ["texas", "Texas"],
  ["utah", "Utah"],
  ["vermont", "Vermont"],
  ["virginia", "Virginia"],
  ["washington", "Washington"],
  ["west-virginia", "West Virginia"],
  ["wisconsin", "Wisconsin"],
  ["wyoming", "Wyoming"],
])

export const US_STATE_SLUGS = Object.freeze(US_STATE_OPTIONS.map(([slug]) => slug))

const US_STATE_SLUG_SET = new Set(US_STATE_SLUGS)

/**
 * @param {unknown} value
 */
export function normalizePublicBookingSlug(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 80)
}

/**
 * @param {unknown} value
 */
export function normalizePublicBookingStateSlug(value) {
  const slug = normalizePublicBookingSlug(value)
  return US_STATE_SLUG_SET.has(slug) ? slug : ""
}

/**
 * @param {unknown} stateSlug
 * @param {unknown} bookingSlug
 */
export function brandedPublicBookingPath(stateSlug, bookingSlug) {
  const normalizedState = normalizePublicBookingStateSlug(stateSlug)
  const normalizedSlug = normalizePublicBookingSlug(bookingSlug)
  if (!normalizedState || !normalizedSlug) return ""
  return `/book/${normalizedState}/${normalizedSlug}`
}

/**
 * Validates a saved workspace address without normalizing or truncating it.
 * @param {unknown} value
 */
export function canonicalPracticeBookingSlug(value) {
  return typeof value === "string" && value.trim() === value && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? value : ""
}

// These paths have their own handlers under app/book.
const RESERVED_PRACTICE_BOOKING_SLUGS = new Set(["attendance", "class-attendees", "class-group", "class-share", "manage"])

/** Validates an owner-entered URL name. Existing addresses remain valid independently. */
export function editableBookingSlug(/** @type {string} */ value) {
  return value.length >= 3 && value.length <= 80 ? canonicalPracticeBookingSlug(value) : ""
}

/** @param {string} value */
export function reservedPracticeBookingSlug(value) {
  return RESERVED_PRACTICE_BOOKING_SLUGS.has(value)
}

/**
 * @param {{ slug?: string | null, primaryBookingSlug?: string | null }} practice
 */
export function mainPracticeBookingSlug(practice) {
  return canonicalPracticeBookingSlug(practice?.primaryBookingSlug ?? practice?.slug)
}

/**
 * @param {{ slug?: string | null, primaryBookingSlug?: string | null }} practice
 */
export function legalPublicBookingPath(practice) {
  const slug = mainPracticeBookingSlug(practice)
  return slug ? `/book/${slug}` : ""
}

/**
 * @param {string} practiceSlug The saved practice address.
 * @param {string} practitionerSlug The saved practice-scoped practitioner address.
 * @param {string} [locationSlug] The saved public fixed location address, when scoped to one location.
 */
export function practitionerPublicBookingPath(practiceSlug, practitionerSlug, locationSlug) {
  const practicePath = legalPublicBookingPath({ slug: practiceSlug })
  if (!practicePath) return ""
  // Two segments under /book with a state prefix are already used by branded booking URLs.
  const prefix = locationSlug || (US_STATE_SLUG_SET.has(practiceSlug) ? "providers" : "")
  return `${practicePath}/${prefix ? `${encodeURIComponent(prefix)}/` : ""}${encodeURIComponent(practitionerSlug)}`
}

/**
 * Use location-specific share links only when clients have multiple public venues to choose from.
 * @param {string} practiceSlug
 * @param {string} practitionerSlug
 * @param {{ name: string; bookingSlug: string }[]} locations
 */
export function practitionerPublicBookingLinks(practiceSlug, practitionerSlug, locations) {
  if (locations.length <= 1) return [{ path: practitionerPublicBookingPath(practiceSlug, practitionerSlug), locationName: undefined }]
  return locations.map(({ name, bookingSlug }) => ({
    path: practitionerPublicBookingPath(practiceSlug, practitionerSlug, bookingSlug), locationName: name,
  }))
}
/**
 * @param {{ slug?: string | null, primaryBookingSlug?: string | null, publicBookingStateSlug?: string | null, publicBookingSlug?: string | null }} practice
 */
export function publicBookingPathForPractice(practice) {
  return brandedPublicBookingPath(practice?.publicBookingStateSlug, practice?.publicBookingSlug) || legalPublicBookingPath(practice)
}

/**
 * @param {string} baseUrl
 * @param {string} path
 */
export function absolutePublicBookingUrl(baseUrl, path) {
  const origin = String(baseUrl ?? "").replace(/\/+$/g, "")
  const normalizedPath = path.startsWith("/") ? path : `/${path}`
  return `${origin}${normalizedPath}`
}

/**
 * Normalizes the first-party link labels that can reach the booking form.
 * @param {unknown} value
 * @returns {"discovery" | "social" | "owned-action" | undefined}
 */
export function publicBookingLinkSource(value) {
  return value === "discovery" || value === "social" || value === "owned-action" ? value : undefined
}

/**
 * Carries validated public selections into booking or its sign-in callback.
 * @param {string} bookingPath The canonical public booking path.
 * @param {{ service?: string, location?: string, provider?: string, source?: unknown }} selection Current public IDs resolved by the caller.
 */
export function publicBookingSelectionPath(bookingPath, { service, location, provider, source }) {
  const query = new URLSearchParams()
  if (service) query.set("service", service)
  if (location) query.set("location", location)
  if (provider) query.set("provider", provider)
  const normalizedSource = publicBookingLinkSource(source)
  if (normalizedSource) query.set("source", normalizedSource)
  return query.size ? `${bookingPath}?${query}` : bookingPath
}

/**
 * Retains selections and referral data when a previously shared address moves.
 * @param {string} bookingPath An internally generated current address.
 * @param {Record<string, string | string[] | undefined>} incoming
 */
export function publicBookingAddressRedirect(bookingPath, incoming) {
  const query = new URLSearchParams()
  for (const [key, values] of Object.entries(incoming)) {
    if (values === undefined) continue
    for (const value of Array.isArray(values) ? values : [values]) query.append(key, value)
  }
  return query.size ? `${bookingPath}?${query}` : bookingPath
}

/**
 * Uses the practitioner’s configured name, with a personal account name as the default.
 * @param {string | null | undefined} publicName
 * @param {{ name?: string | null, profile?: { therapistName?: string | null } | null }} person
 */
export function practitionerPublicName(publicName, person) {
  return publicName || person.name || person.profile?.therapistName || "Practitioner"
}
