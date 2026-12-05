import { createHash } from "node:crypto"
import type { BookingWaitlistPreference, Prisma } from "@prisma/client"
import { availabilityIntervalBounds, calendarDateParts, localDateTimeToUtc } from "./calendar.js"

type WaitlistWindow = { startsAt: string; endsAt: string }
type WaitlistPreferences = {
  windows: WaitlistWindow[]
  timeZone: string
  providerPreference: BookingWaitlistPreference | null
  preferredLocationId: string | null
  locationPreference: BookingWaitlistPreference | null
}

type SavedWaitlistPreferences = {
  requestWindows: Prisma.JsonValue | null
  preferredProviderId: string | null
  providerPreference: BookingWaitlistPreference | null
  preferredLocationId: string | null
  locationPreference: BookingWaitlistPreference | null
}

const windowFieldPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
const guestTokenPattern = /^[0-9a-f]{64}$/
const entryIdPattern = /^(?:public-waitlist-v1:[0-9a-f-]{36}:[0-9a-f]{64}|[a-z0-9]{20,32})$/

export const WAITLIST_MANAGEMENT_PATH = "/appointment-waitlist"

export function validWaitlistEntryId(value: unknown): value is string {
  return typeof value === "string" && entryIdPattern.test(value)
}

export function waitlistManagementPath(entryId: string) {
  return `${WAITLIST_MANAGEMENT_PATH}/${entryId.replaceAll(":", "_")}`
}

/** Only the digest is stored. The browser cookie is scoped to management. */
export function waitlistGuestTokenHash(value: unknown): string | null {
  return typeof value === "string" && guestTokenPattern.test(value)
    ? createHash("sha256").update(value).digest("hex")
    : null
}

export function waitlistGuestCookieName(entryId: string) {
  return `atmo-waitlist-${createHash("sha256").update(entryId).digest("hex").slice(0, 24)}`
}

/** A phone is used only when the caller explicitly opted in to text notices for this entry. */
export function waitlistNoticeSelection(form: FormData) {
  const channel = form.get("waitlistNoticeChannel")
  if (channel === null || channel === "EMAIL") return { emailNotices: true, smsConsentPhone: null }
  if (channel !== "SMS" && channel !== "BOTH") throw new Error("Choose a waitlist notice channel.")
  const phone = form.get("waitlistSmsPhone")
  if (form.get("waitlistSmsConsent") !== "yes" || typeof phone !== "string" || phone.length > 40) {
    throw new Error("Confirm text notice consent for this phone number.")
  }
  const smsConsentPhone = phone.trim().replace(/[ .()-]/g, "")
  if (!/^\+[1-9][0-9]{7,14}$/.test(smsConsentPhone)) throw new Error("Enter a phone number with its country code.")
  return { emailNotices: channel === "BOTH", smsConsentPhone }
}

function readMode(value: FormDataEntryValue | null, hasChoice: boolean): BookingWaitlistPreference | null {
  if (value === null || value === "") {
    if (!hasChoice) return null
  } else if (hasChoice && (value === "REQUIRED" || value === "PREFERRED")) {
    return value
  }
  throw new Error("Choose whether the preference is required or preferred.")
}

/** Reads bounded local windows before any protected booking work. */
export function waitlistPreferencesFromForm(form: FormData, providerId: string): WaitlistPreferences | null {
  const starts = form.getAll("windowStartsAt")
  const ends = form.getAll("windowEndsAt")
  const location = form.get("preferredLocationId")
  const timeZone = form.get("windowTimeZone")
  if (!starts.length && !ends.length && location === null
    && !form.has("providerPreference") && !form.has("locationPreference")) return null
  if (starts.length < 1 || starts.length > 5 || starts.length !== ends.length
    || typeof timeZone !== "string" || !timeZone || timeZone.length > 80
    || (location !== null && (typeof location !== "string" || location.length > 191))) {
    throw new Error("Enter up to five complete waitlist windows.")
  }

  const windows = starts.map((startsAt, index) => {
    const endsAt = ends[index]
    if (typeof startsAt !== "string" || typeof endsAt !== "string"
      || !windowFieldPattern.test(startsAt) || !windowFieldPattern.test(endsAt) || startsAt >= endsAt) {
      throw new Error("Enter a valid start and end for each waitlist window.")
    }
    return { startsAt, endsAt }
  })

  return {
    windows,
    timeZone,
    providerPreference: readMode(form.get("providerPreference"), Boolean(providerId)),
    preferredLocationId: location || null,
    locationPreference: readMode(form.get("locationPreference"), Boolean(location)),
  }
}

function waitlistWindowBoundary(value: string, timeZone: string) {
  const boundary = localDateTimeToUtc(value, timeZone)
  if (boundary) {
    const { date, minute } = calendarDateParts(boundary, timeZone)
    const displayTime = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`
    // Ambiguous or skipped wall times cannot identify a single requested boundary.
    if (`${date}T${displayTime}` === value
      && availabilityIntervalBounds(date, { startMinute: minute, endMinute: minute + 1 }, timeZone).length === 1) {
      return boundary.toISOString()
    }
  }
  throw new Error("Choose valid window times in the practice time zone.")
}

/** Translate in the practice time zone and normalize overlap for replay and matching. */
export function canonicalWaitlistWindows(windows: WaitlistWindow[], timeZone: string): WaitlistWindow[] {
  const ranges = windows.map(({ startsAt, endsAt }) => ({
    startsAt: waitlistWindowBoundary(startsAt, timeZone),
    endsAt: waitlistWindowBoundary(endsAt, timeZone),
  })).sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const merged: WaitlistWindow[] = []
  for (const range of ranges) {
    const previous = merged.at(-1)
    if (previous && range.startsAt <= previous.endsAt) {
      if (range.endsAt > previous.endsAt) previous.endsAt = range.endsAt
    } else {
      merged.push(range)
    }
  }
  return merged
}

/** Freeze the accepted wall-clock interpretation even if the practice later changes its time zone. */
export function resolveWaitlistWindows(preferences: WaitlistPreferences, practiceTimeZone: string, now: Date) {
  if (preferences.timeZone !== practiceTimeZone) throw new Error("The practice time zone changed.")
  const requestWindows = canonicalWaitlistWindows(preferences.windows, practiceTimeZone)
  const endsAt = requestWindows.at(-1)?.endsAt
  if (!endsAt) throw new Error("Choose a waitlist window.")
  const expiresAt = new Date(endsAt)
  if (requestWindows.some((window) => window.endsAt <= now.toISOString())
    || expiresAt.getTime() > now.getTime() + 365 * 24 * 60 * 60_000) {
    throw new Error("Choose upcoming waitlist windows.")
  }
  return { requestWindows, requestTimeZone: practiceTimeZone, expiresAt }
}

export function readWaitlistWindows(value: Prisma.JsonValue | null): WaitlistWindow[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((range) => {
    if (!range || typeof range !== "object" || Array.isArray(range)) return []
    const { startsAt, endsAt } = range
    return typeof startsAt === "string" && typeof endsAt === "string"
      ? [{ startsAt, endsAt }]
      : []
  })
}

export function formatWaitlistWindows(value: Prisma.JsonValue | null, timeZone: string) {
  const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone })
  return readWaitlistWindows(value).map(({ startsAt, endsAt }) => (
    formatter.formatRange(new Date(startsAt), new Date(endsAt))
  ))
}

export { openWaitlistEntryWhere } from "./waitlist-timed-occupancy.js"

/** Use the practice ID for its public practice-wide venue when there is no fixed venue. */
export function waitlistLocationId(
  fixedLocationId: string | null | undefined,
  practice: { id: string; publicLocationLabel?: string | null },
) {
  return fixedLocationId ?? (practice.publicLocationLabel ? practice.id : "")
}

/** Keep the historical practice-wide choice while its label is still public. */
export function waitlistLocationChoices(
  entry: Pick<SavedWaitlistPreferences, "preferredLocationId" | "locationPreference">,
  practice: { id: string; publicLocationLabel?: string | null; fixedLocations?: { id: string }[] },
) {
  const venues: (string | null)[] = practice.fixedLocations?.map(({ id }) => id) ?? []
  const genericLocationId = waitlistLocationId(null, practice)
  if (!venues.length || (genericLocationId && entry.preferredLocationId === genericLocationId)) venues.push(null)
  return entry.locationPreference === "REQUIRED"
    ? venues.filter((id) => (id ?? genericLocationId) === entry.preferredLocationId)
    : venues
}

/** Checks strict choices against the complete client-facing visit and leaves legacy choices flexible. */
export function appointmentMatchesWaitlistRequirements(
  entry: SavedWaitlistPreferences,
  opening: { startsAt: string; endsAt: string; providerId: string; locationId: string },
) {
  return (entry.providerPreference !== "REQUIRED" || entry.preferredProviderId === opening.providerId)
    && (entry.locationPreference !== "REQUIRED" || entry.preferredLocationId === opening.locationId)
    && (entry.requestWindows === null || readWaitlistWindows(entry.requestWindows).some((window) => (
      window.startsAt <= opening.startsAt && opening.endsAt <= window.endsAt
    )))
}

export const waitlistHasServiceSelection: Prisma.BookingWaitlistEntryWhereInput = {
  OR: [{ primaryServiceVariantId: { not: null } }, { requestedCategoryId: { not: null } }],
}

/** Category membership comes from the published primary catalog, keyed by reusable category ID. */
export function publishedCategoryWaitlistVariants(db: Prisma.TransactionClient, practiceId: string, categoryIds: string[]) {
  return db.serviceVariant.findMany({
    where: {
      active: true, clientVisible: true,
      serviceType: {
        practiceId, categoryId: { in: categoryIds }, active: true, clientVisible: true, bookingRole: "PRIMARY",
        OR: [
          { publicEntryAction: null },
          { publicEntryAction: "BOOK" },
          { publicEntryAction: "REQUEST", practice: { bookingPolicy: { approvalMode: "MANUAL" } } },
        ],
      },
    },
    select: {
      id: true, durationMinutes: true, priceCents: true, currency: true, eligibleProviderIds: true,
      serviceType: { select: { categoryId: true, eligibleProviderIds: true } },
      resourceRequirements: { where: { resource: { active: true } }, select: { resourceId: true } },
    },
    orderBy: { id: "asc" },
  })
}
