import { createAsyncKeyedTtlCache } from "./async-ttl-cache.js"
import { sequenceOptionKey } from "./public-booking-picker.js"
import { buildSequentialBookingOptions, isPublicBookingProvider, normalizeBookingPolicy, normalizePressureLevel } from "./booking-policy.js"
import { buildAvailabilitySlots, dateAtMinute, isoDate } from "./calendar.js"
import { calendarDateParts, resolveAvailabilityForDate } from "./calendar-availability.js"
import { bookingClientIsEligible } from "./booking-client-eligibility.ts"
import { readProviderBookingWorkload } from "./provider-booking-workload.js"
import { allocateCalendarResourceWindows, allocateConcurrentResourceWindows, configuredRoomMove, namedResourceRequirementsSelect, resourcePoolRequirementsSelect, serviceResourceCandidates, serviceResourceWindowRequirements, serviceRoomMoveSelect, timedResourceWindows } from "./calendar-resource-allocation.js"
import { publicServiceCanSchedule } from "./public-service-entry.js"
import { isServiceProviderEligible, serviceVariantBookableMinutes } from "./service-catalog.js"
import { activeWaitlistOccupancyVersion, activeWaitlistTimedOfferWhere, waitlistClaimDeadline } from "./waitlist-timed-occupancy.js"
import { MAX_PUBLIC_ADD_ONS, MAX_PUBLIC_CONCURRENT_SERVICES, MAX_PUBLIC_SUCCESSIVE_SERVICES, PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS } from "./public-booking-constants.js"
import { retainedItineraryVariant, retainedItineraryRequirements } from "./public-booking-itinerary.js"
import { elapsedBookingPrepaymentWhere, requiresOnlineBookingPayment } from "./practice-payments/booking-prepayment.js"

import { mobilePostalCode, mobileVisitAvailability, mobileVisitKey } from "./mobile-practice-visits.ts"
import { availabilityInTimeZone, fixedLocationAvailability, fixedLocationHours, fixedLocationRulesForDate } from "./fixed-practice-locations.ts"

export { MAX_PUBLIC_ADD_ONS, PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS }

const ACTIVE_EVENT_STATUSES = ["REQUESTED", "CONFIRMED", "ACTIVE"]
const PUBLIC_SEQUENCE_OPTIONS_CACHE_TTL_MS = 20_000

export class PublicBookingCatalogUnavailableError extends Error {}
export class MobileVisitOutsideServiceAreaError extends PublicBookingCatalogUnavailableError {}

/** @typedef {{ serviceVariantId: string, providerId: string }} SuccessiveServiceChoice */

/**
 * @typedef {{
 *   primaryServiceVariantId: string
 *   addOnServiceVariantIds: string[]
 *   successiveServices?: SuccessiveServiceChoice[]
 *   concurrentServiceVariantIds?: string[]
 *   requestedPressureLevel: number
 *   preferredProviderId: string
 *   fixedLocationId?: string
 *   couplesBooking?: boolean
 *   mobilePostalCode?: string
 * }} PublicBookingSequenceDescriptor
 */

/**
 * @param {unknown} value
 */
function cleanString(value) {
  return typeof value === "string" ? value.trim() : ""
}

/**
 * @param {unknown} value
 */
function stringArray(value) {
  if (Array.isArray(value)) {
    return value.map(cleanString).filter(Boolean)
  }

  if (typeof value === "string") {
    return value.split(",").map((item) => item.trim()).filter(Boolean)
  }

  return []
}

/**
 * @param {unknown} input
 * @returns {PublicBookingSequenceDescriptor}
 */
export function normalizePublicBookingSequenceDescriptor(input) {
  const payload = input && typeof input === "object" ? /** @type {Record<string, unknown>} */ (input) : {}
  const primaryServiceVariantId = cleanString(payload.primaryServiceVariantId)
  const requestedPressureLevel = normalizePressureLevel(payload.requestedPressureLevel)

  if (!primaryServiceVariantId) {
    throw new Error("Choose a primary service before loading appointment times.")
  }
  if (!requestedPressureLevel) {
    throw new Error("Choose a pressure preference from 1 to 5.")
  }

  const postalCode = mobilePostalCode(payload.mobilePostalCode)
  if (postalCode && payload.couplesBooking === true) throw new Error("Choose an office location for a couples visit.")
  if (payload.mobilePostalCode && (!postalCode || cleanString(payload.fixedLocationId))) {
    throw new Error("Choose an office location or enter a five-digit ZIP code for a mobile visit.")
  }

  const preferredProviderId = cleanString(payload.preferredProviderId)
  const addOnServiceVariantIds = [...new Set(stringArray(payload.addOnServiceVariantIds))].slice(0, MAX_PUBLIC_ADD_ONS)
  const successiveServices = normalizeSuccessiveServices(payload.successiveServices, primaryServiceVariantId)
  const concurrentServiceVariantIds = normalizeConcurrentPackageVariants(payload.concurrentServiceVariantIds, primaryServiceVariantId)
  if (concurrentServiceVariantIds && (successiveServices || addOnServiceVariantIds.length || postalCode || payload.couplesBooking === true)) {
    throw new Error("Choose a concurrent package for a new office visit.")
  }
  if (successiveServices && (!preferredProviderId || preferredProviderId.length > 191
    || addOnServiceVariantIds.length || postalCode || payload.couplesBooking === true)) {
    throw new Error("Choose an office visit, a provider for each service, and no add-ons.")
  }
  return {
    primaryServiceVariantId,
    addOnServiceVariantIds,
    ...(successiveServices && { successiveServices }),
    ...(concurrentServiceVariantIds && { concurrentServiceVariantIds }),
    requestedPressureLevel,
    preferredProviderId,
    ...(postalCode ? { mobilePostalCode: postalCode } : {}),
    ...(cleanString(payload.fixedLocationId) ? { fixedLocationId: cleanString(payload.fixedLocationId) } : {}),
    ...(payload.couplesBooking === true ? { couplesBooking: true } : {}),
  }
}

/**
 * Each successive service needs an explicit assignment. Reject incomplete,
 * duplicate or oversized selections rather than silently shortening a visit.
 * @param {unknown} raw
 * @param {string} primaryId
 * @returns {SuccessiveServiceChoice[] | undefined}
 */
function normalizeSuccessiveServices(raw, primaryId) {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_PUBLIC_SUCCESSIVE_SERVICES) {
    throw new Error("Choose a supported number of successive services.")
  }
  const used = new Set([primaryId])
  return raw.map((value) => {
    const serviceVariantId = cleanString(value?.serviceVariantId)
    const providerId = cleanString(value?.providerId)
    if (!serviceVariantId || serviceVariantId.length > 191 || used.has(serviceVariantId) || !providerId || providerId.length > 191) {
      throw new Error("Choose a distinct service and its provider for each appointment.")
    }
    used.add(serviceVariantId)
    return { serviceVariantId, providerId }
  })
}

/**
 * Read an exact package definition. Missing, duplicate, or extra items must
 * never degrade a submitted package to a single appointment.
 * @param {unknown} raw
 * @param {string} primaryId
 * @returns {string[] | undefined}
 */
export function normalizeConcurrentPackageVariants(raw, primaryId) {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw) || raw.length < 1 || raw.length >= MAX_PUBLIC_CONCURRENT_SERVICES
    || raw.some((id) => typeof id !== "string" || !id || id.length > 191 || id !== id.trim() || id === primaryId)
    || new Set(raw).size !== raw.length) {
    throw new Error("Choose a lead variant and up to three distinct package services.")
  }
  return raw
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function stableStringify(value) {
  if (typeof value === "bigint") return JSON.stringify(value.toString())
  if (value instanceof Date) {
    return JSON.stringify(value.toISOString())
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`
  }
  if (value && typeof value === "object") {
    const record = /** @type {Record<string, unknown>} */ (value)
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(",")}}`
  }

  return JSON.stringify(value)
}

/**
 * @param {{
 *   practiceId: string
 *   primaryServiceVariantId: string
 *   addOnServiceVariantIds: string[]
 *   successiveServices?: SuccessiveServiceChoice[]
 *   concurrentServiceVariantIds?: string[]
 *   requestedPressureLevel: number
 *   fixedLocationId?: string
 *   couplesBooking?: boolean
 *   preferredProviderId?: string | null
 *   maxOptions?: number
 *   accountMode?: string
 *   policySignature: string
 *   serviceSignature: string
 *   providerSignature: string
 *   schedulingSignature?: string
 * }} input
 */
export function buildPublicBookingSequenceCacheKey(input) {
  return stableStringify({
    version: 1,
    practiceId: input.practiceId,
    primaryServiceVariantId: input.primaryServiceVariantId,
    addOnServiceVariantIds: input.addOnServiceVariantIds,
    ...(input.successiveServices && { successiveServices: input.successiveServices }),
    ...(input.concurrentServiceVariantIds && { concurrentServiceVariantIds: input.concurrentServiceVariantIds }),
    requestedPressureLevel: input.requestedPressureLevel,
    preferredProviderId: input.preferredProviderId || "",
    fixedLocationId: input.fixedLocationId || "",
    ...(input.couplesBooking === true ? { couplesBooking: true } : {}),
    maxOptions: input.maxOptions ?? 12,
    accountMode: input.accountMode || "guest",
    policySignature: input.policySignature,
    serviceSignature: input.serviceSignature,
    providerSignature: input.providerSignature,
    schedulingSignature: input.schedulingSignature || "",
  })
}

async function getPrismaClient() {
  const prismaModule = await import("@/lib/prisma")
  return prismaModule.prisma
}

/**
 * @param {number} count
 * @param {string} timeZone
 * @param {Date} now
 */
export function nextBookingDates(count, timeZone = "UTC", now = new Date()) {
  const localStartDate = calendarDateParts(now, timeZone).date
  const start = new Date(`${localStartDate}T00:00:00.000Z`)

  return Array.from({ length: Math.max(1, count) }, (_, index) => {
    const date = new Date(start)
    date.setUTCDate(start.getUTCDate() + index)
    return isoDate(date)
  })
}

/**
 * @param {{
 *   practiceId: string
 *   primaryServiceVariantId: string
 *   addOnServiceVariantIds?: string[]
 *   successiveServices?: SuccessiveServiceChoice[]
 *   concurrentServiceVariantIds?: string[]
 *   requestedPressureLevel: number
 *   fixedLocationId?: string
 *   couplesBooking?: boolean
 *   mobilePostalCode?: string
 *   preferredProviderId?: string
 *   viewerUserId?: string | null
 *   verifiedPracticeClientId?: string
 *   eligibilityUserId?: string | null
 *   eligibilityPreview?: boolean
 *   now?: Date
 *   maxOptions?: number
 *   draftPreview?: boolean
 *   publicationCheck?: boolean
 *   catalogOnly?: boolean
 *   requireFixedLocation?: boolean
 *   successiveStartsAt?: string
 *   concurrentStartsAt?: string
 *   itineraryChange?: import("./public-booking-itinerary.js").ItinerarySchedulingChange
 *   exactOpening?: { startsAt: string, optionKey: string, heldNoticeId?: string, heldResourceIds?: string[][], heldResourceWindows?: import("./calendar-resource-allocation.js").ResourceBookingWindow[][] }
 *   release?: {
 *     startsAt: Date,
 *     endsAt: Date,
 *     heldResourceIds?: string[][],
 *     heldResourceWindows?: import("./calendar-resource-allocation.js").ResourceBookingWindow[][],
 *     matches: NonNullable<Parameters<typeof buildSequentialBookingOptions>[0]["optionFilter"]>
 *   }
 *   db?: any
 * }} input
 */
export async function publicBookingSequenceOptions(input) {
  const db = input.db ?? await getPrismaClient()
  const descriptor = normalizePublicBookingSequenceDescriptor(input)
  const practiceId = cleanString(input.practiceId)
  const viewerUserId = cleanString(input.viewerUserId)
  const accountMode = viewerUserId ? "signed-in" : "guest"
  const now = input.now ?? new Date()
  const maxOptions = input.maxOptions ?? 12

  if (!practiceId) {
    throw new Error("Choose a valid practice calendar.")
  }

  const practice = await db.practice.findUnique({
    where: { id: practiceId },
    select: {
      id: true,
      slug: true,
      timezone: true,
      publicLocationLabel: true,
      fixedLocations: {
        where: { published: true },
        select: { id: true, name: true, address: true, timezone: true, weeklyHours: true, updatedAt: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      },
      ...(descriptor.mobilePostalCode ? { mobileVisitSettings: true } : {}),
      publicBookingStateSlug: true,
      publicBookingSlug: true,
      bookingPolicy: true,
      bookingPaymentMode: true,
      memberships: {
        where: { role: { in: ["OWNER", "THERAPIST"] } },
        select: {
          userId: true,
          user: { select: { name: true, profile: { select: { therapistName: true } } } },
        },
        orderBy: { createdAt: "asc" },
      },
      providerBookingPolicies: {
        select: {
          providerUserId: true,
          publiclyBookable: true,
          practitionerSlug: true,
          displayLabel: true,
          minRestMinutes: true,
          dailyAppointmentLimit: true,
          weeklyAppointmentLimit: true,
          requireClientAccount: true,
        },
      },
    },
  })

  if (!practice) {
    throw new Error("Choose a valid practice calendar.")
  }

  const mobileVisit = descriptor.mobilePostalCode ? practice.mobileVisitSettings : null
  if (descriptor.mobilePostalCode && (!mobileVisit?.published
    || !mobileVisit.postalCodes.includes(descriptor.mobilePostalCode) || input.exactOpening || input.release)) {
    throw new MobileVisitOutsideServiceAreaError("Mobile visits are unavailable in this service area.")
  }
  const selectedVenue = practice.fixedLocations?.find(({ id }) => id === descriptor.fixedLocationId)
  if (!selectedVenue && (descriptor.fixedLocationId || (input.requireFixedLocation && !mobileVisit && practice.fixedLocations?.length))) {
    throw new PublicBookingCatalogUnavailableError("Choose an available booking location.")
  }
  const fixedLocation = selectedVenue && { ...selectedVenue, weeklyHours: fixedLocationHours(selectedVenue.weeklyHours) }
  const locationHours = fixedLocation?.weeklyHours ?? (mobileVisit ? fixedLocationHours(mobileVisit.weeklyHours) : null)
  const venueAvailability = mobileVisit ? mobileVisitAvailability(practice.timezone, locationHours)
    : fixedLocation && fixedLocationAvailability(fixedLocation)
  const travelMinutes = mobileVisit?.travelMinutes ?? 0
  const slotTimezone = fixedLocation?.timezone ?? practice.timezone
  const policy = normalizeBookingPolicy(practice.bookingPolicy)
  // Private preview and publication readiness use the same scheduling rules as live booking.
  policy.enabled = input.draftPreview === true || practice.bookingPolicy?.enabled === true
  const eligibilityPreview = input.eligibilityPreview || input.publicationCheck
  const allowGuestBooking = Boolean(viewerUserId) || (!policy.requireClientAccount
    && (policy.clientEligibility === "ANY_CLIENT" || input.verifiedPracticeClientId || eligibilityPreview)
    && !requiresOnlineBookingPayment(practice.bookingPaymentMode))
  if (!policy.enabled || !allowGuestBooking || (!eligibilityPreview && !await bookingClientIsEligible(db, practiceId, policy.clientEligibility, {
    userId: input.eligibilityUserId === undefined ? viewerUserId : input.eligibilityUserId,
    verifiedPracticeClientId: input.verifiedPracticeClientId,
  }, now))) {
    return { practice, policy, variants: [], selections: [], providers: [], options: [], allowGuestBooking, accountMode }
  }

  const successiveServices = descriptor.successiveServices
  if (successiveServices && (input.exactOpening || input.release || input.catalogOnly || input.draftPreview)) {
    throw new PublicBookingCatalogUnavailableError("Choose an ordinary public office booking for successive services.")
  }
  const concurrentServiceVariantIds = descriptor.concurrentServiceVariantIds
  if (concurrentServiceVariantIds && (input.exactOpening || input.release || input.catalogOnly || input.draftPreview)) {
    throw new PublicBookingCatalogUnavailableError("Choose an ordinary public office booking for a concurrent package.")
  }
  const subsequentIds = concurrentServiceVariantIds ?? successiveServices?.map(({ serviceVariantId }) => serviceVariantId) ?? descriptor.addOnServiceVariantIds
  const variantIds = [...new Set([descriptor.primaryServiceVariantId, ...subsequentIds])]
  // Only the selected service is a new purchase. The other items retain the
  // original booked durations, prices, assignments and actual resource windows.
  const retained = new Map(input.itineraryChange?.retained.map((item) => [item.serviceVariantId, item]))
  const excludeEventIds = input.itineraryChange?.excludeEventIds
  const variants = await db.serviceVariant.findMany({
    where: {
      id: { in: variantIds.filter((id) => !retained.has(id)) },
      active: true,
      clientVisible: true,
      serviceType: {
        practiceId,
        active: true,
        clientVisible: true,
      },
    },
    select: {
      id: true,
      serviceTypeId: true,
      name: true,
      durationMinutes: true,
      processingMinutes: true,
      bufferBeforeMinutes: true,
      bufferAfterMinutes: true,
      priceCents: true,
      eligibleProviderIds: true,
      updatedAt: true,
      currency: true,
      ...(concurrentServiceVariantIds && { concurrentPackageName: true, concurrentPackageVariantIds: true }),
      serviceType: {
        select: {
          name: true,
          category: true,
          cancellationPolicy: true,
          color: true,
          bookingRole: true,
          publicEntryAction: true,
          couplesBooking: true,
          roomMove: serviceRoomMoveSelect,
          updatedAt: true,
          countsTowardMassageCapacity: true,
          eligibleProviderIds: true,
        },
      },
      resourceRequirements: namedResourceRequirementsSelect,
      resourcePoolRequirements: resourcePoolRequirementsSelect,
    },
  })
  // Recheck every new public item, including items added to a visit or package.
  const variantById = new Map(variants.filter(({ serviceType }) =>
    publicServiceCanSchedule(serviceType.publicEntryAction, policy.approvalMode),
  ).map((variant) => [variant.id, variant]))
  for (const item of retained.values()) variantById.set(item.serviceVariantId, retainedItineraryVariant(item))
  const orderedVariants = variantIds.map((id) => variantById.get(id)).filter(Boolean)
  if (orderedVariants.length !== variantIds.length || orderedVariants.length === 0) {
    throw new PublicBookingCatalogUnavailableError("Choose available booking services.")
  }

  const primary = orderedVariants[0]
  const couplesBooking = descriptor.couplesBooking === true
  const concurrentPackage = concurrentServiceVariantIds ? primary.concurrentPackageName : null
  if (concurrentServiceVariantIds && (!concurrentPackage
    || JSON.stringify(primary.concurrentPackageVariantIds) !== JSON.stringify(concurrentServiceVariantIds))) {
    throw new PublicBookingCatalogUnavailableError("Choose a currently published concurrent package.")
  }
  const requirementsByVariant = new Map(orderedVariants.map((variant) => [variant.id, serviceResourceCandidates(variant, practiceId)]))
  const primaryRequirements = requirementsByVariant.get(primary.id) ?? []
  if (primary.serviceType.bookingRole !== "PRIMARY") {
    throw new PublicBookingCatalogUnavailableError("Choose a primary service before add-ons.")
  }
  const subsequentRole = successiveServices || concurrentPackage ? "PRIMARY" : "ADD_ON"
  if (orderedVariants.slice(1).some((variant) => variant.serviceType.bookingRole !== subsequentRole)) {
    throw new PublicBookingCatalogUnavailableError("Choose compatible services for this visit.")
  }
  const providersByVariantId = new Map(successiveServices?.map(({ serviceVariantId, providerId }) => [serviceVariantId, providerId]))
  if (successiveServices) providersByVariantId.set(primary.id, descriptor.preferredProviderId)
  if (couplesBooking && (!viewerUserId || !policy.allowBookingForOthers || policy.requireClientAccount
    || policy.clientEligibility !== "ANY_CLIENT"
    || !primary.serviceType.couplesBooking || orderedVariants.length !== 1 || primaryRequirements.length !== 1
    || !primaryRequirements[0].length || input.exactOpening || input.release)) {
    throw new PublicBookingCatalogUnavailableError("Couples visits require a signed-in purchaser, a published couples service, and one shared room.")
  }

  if (mobileVisit && (orderedVariants.length !== 1
    || !mobileVisit.serviceVariantIds.includes(primary.id) || primaryRequirements.length)) {
    throw new PublicBookingCatalogUnavailableError("Choose a service available for mobile visits.")
  }

  const providerPolicyByUserId = new Map(practice.providerBookingPolicies.map((policyRow) => [policyRow.providerUserId, policyRow]))
  const showStaffLabels = policy.staffVisibility === "PUBLIC_LABELS"
  const providers = practice.memberships.map((membership) => {
    const providerPolicy = providerPolicyByUserId.get(membership.userId)
    const fallbackLabel = (providerPolicy?.practitionerSlug && membership.user.profile?.therapistName) || membership.user.name || "Provider"
    return {
      userId: membership.userId,
      label: showStaffLabels ? (providerPolicy?.displayLabel || fallbackLabel) : "Available provider",
      publiclyBookable: isPublicBookingProvider(policy.publicRosterConfigured, providerPolicy),
      minRestMinutes: providerPolicy?.minRestMinutes ?? 0,
      dailyAppointmentLimit: providerPolicy?.dailyAppointmentLimit ?? null,
      weeklyAppointmentLimit: providerPolicy?.weeklyAppointmentLimit ?? null,
      requireClientAccount: providerPolicy?.requireClientAccount ?? false,
    }
  }).filter((provider) => (!provider.requireClientAccount || (accountMode === "signed-in" && !couplesBooking))
    && (!mobileVisit || mobileVisit.providerIds.includes(provider.userId)))
  const bookableProviderIds = providers.filter((provider) => provider.publiclyBookable).map((provider) => provider.userId)
  // Joining the waitlist validates the published catalog without needing an opening today.
  if (input.catalogOnly) {
    return { practice, policy, variants: orderedVariants, selections: [], providers, options: [], allowGuestBooking, accountMode }
  }

  // Read-time visibility and write-time release use the same dispatch evidence.
  const elapsedPrepayment = { bookingGroup: { prepayment: elapsedBookingPrepaymentWhere(now) } }
  const unexpiredEvent = { NOT: { appointment: elapsedPrepayment } }
  const retainedResourceIds = [...retained.values()].flatMap(({ resourceBookings }) => resourceBookings.map(({ resourceId }) => resourceId))
  const retainedActiveIds = new Set(retainedResourceIds.length ? (await db.calendarResource.findMany({
    where: { id: { in: retainedResourceIds }, practiceId, active: true }, select: { id: true },
  })).map(({ id }) => id) : [])
  const resourceIds = [...new Set([...requirementsByVariant.values()].flat(2).concat(retainedResourceIds))]
  const [rules, schedules, overrides, blockingEvents, resourceBookings, capacityRules, existingBookings, timedReservations, externalBlocks] = await Promise.all([
    db.therapistAvailabilityRule.findMany({
      where: { practiceId, active: true },
      select: {
        therapistId: true,
        dayOfWeek: true,
        startMinute: true,
        endMinute: true,
        active: true,
      },
    }),
    db.calendarAvailabilitySchedule.findMany({
      where: { practiceId, active: true },
      select: {
        therapistId: true,
        active: true,
        effectiveFrom: true,
        effectiveTo: true,
        intervals: {
          select: { dayOfWeek: true, startMinute: true, endMinute: true, active: true },
          orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
        },
      },
      orderBy: [{ effectiveFrom: "asc" }, { createdAt: "asc" }],
    }),
    db.calendarAvailabilityOverride.findMany({
      where: { practiceId },
      select: {
        therapistId: true,
        date: true,
        kind: true,
        intervals: {
          select: { startMinute: true, endMinute: true, active: true },
          orderBy: { startMinute: "asc" },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    db.calendarEvent.findMany({
      where: {
        // The person's time is shared. The practices' rules and appointment details are not.
        ownerUserId: { in: bookableProviderIds },
        ...(excludeEventIds && { id: { notIn: excludeEventIds } }),
        blocksAvailability: true,
        status: { in: ACTIVE_EVENT_STATUSES },
        ...unexpiredEvent,
        kind: { not: "REMINDER" },
        endsAt: { gte: now },
      },
      select: { ownerUserId: true, startsAt: true, endsAt: true },
    }),
    db.calendarResourceBooking.findMany({
      where: {
        resourceId: { in: resourceIds },
        ...(excludeEventIds && { eventId: { notIn: excludeEventIds } }),
        resource: { practiceId },
        endsAt: { gte: now },
        event: {
          blocksAvailability: true,
          status: { in: ACTIVE_EVENT_STATUSES },
          ...unexpiredEvent,
          // A transfer frees the originating room without deleting the reservation history.
          OR: [
            { appointment: null },
            { appointment: { departures: { none: { state: "TRANSFERRED" } } } },
          ],
        },
      },
      select: { resourceId: true, startsAt: true, endsAt: true },
    }),
    db.providerBookingCapacityRule.findMany({
      where: { practiceId, active: true },
      select: {
        providerUserId: true,
        period: true,
        dayOfWeek: true,
        pressureLevel: true,
        maxMinutes: true,
        active: true,
      },
    }),
    readProviderBookingWorkload(db, { practiceId, providerUserIds: bookableProviderIds, earliestStart: now, now, excludeEventIds }),
    db.bookingWaitlistTimedReservation.findMany({
      where: {
        offer: activeWaitlistTimedOfferWhere(now),
        ...(input.exactOpening?.heldNoticeId ? { noticeId: { not: input.exactOpening.heldNoticeId } } : {}),
        endsAt: { gt: now },
        OR: [{ ownerUserId: { in: bookableProviderIds } }, { resourceIds: { hasSome: resourceIds } }],
      },
      select: { ownerUserId: true, startsAt: true, endsAt: true, resourceIds: true, resourceWindows: true },
    }),
    // Every public slot uses the same imported busy intervals as the reservation write.
    readBookingExternalBlocks(db, bookableProviderIds, now),
  ])

  const dates = nextBookingDates(policy.maxAdvanceDays, slotTimezone, now)
  const venueRules = locationHours && new Map(dates.map((date) => [date, fixedLocationRulesForDate(locationHours, date)]))
  let primaryDates = dates
  const exactStart = input.exactOpening?.startsAt ?? (successiveServices && input.successiveStartsAt)
    ?? (concurrentPackage ? input.concurrentStartsAt : undefined)
  if (exactStart) {
    const selectedDate = calendarDateParts(new Date(exactStart), slotTimezone).date
    primaryDates = dates.filter((date) => date === selectedDate)
  } else if (input.release) {
    // Any affected sequence must start close enough to overlap the released reservation.
    // Include the add-on durations on the early edge and primary prep on the late edge.
    const sequenceMinutes = orderedVariants.reduce((total, variant) => total + serviceVariantBookableMinutes(variant), 0)
    const firstDate = calendarDateParts(new Date(+input.release.startsAt - sequenceMinutes * 60_000), slotTimezone).date
    const lastDate = calendarDateParts(new Date(+input.release.endsAt + (primary.bufferBeforeMinutes ?? 0) * 60_000), slotTimezone).date
    primaryDates = dates.filter((date) => date >= firstDate && date <= lastDate)
  }
  // Both entry points are internal. Ordinary public availability always uses
  // the normal notice rule, even when a practice permits waitlist shortcuts.
  const waitlist = Boolean(input.exactOpening || input.release)
  // Exact waitlist openings can be released at either occurrence in the practice's time zone.
  const repeatedDates = new Set(venueAvailability || waitlist ? primaryDates.filter((date) =>
    +dateAtMinute(date, 1440, slotTimezone) - +dateAtMinute(date, 0, slotTimezone) > 86_400_000) : [])
  const noticeMinutes = (waitlist ? policy.waitlistMinNoticeMinutes : null) ?? policy.minNoticeMinutes
  const cutoff = new Date(now.getTime() + noticeMinutes * 60_000)
  const paid = requiresOnlineBookingPayment(practice.bookingPaymentMode)
  /** @type {Record<string, Array<{ startsAt: Date }>>} */
  const slotsByVariantAndProvider = {}
  /** @type {Map<string, (startsAt: Date) => boolean>} */
  const addOnStartChecks = new Map()

  // Index actual room intervals separately from the provider’s full reservation.
  /** @type {Map<string, Array<{ startsAt: Date, endsAt: Date }>>} */
  const resourceBlocksById = new Map()
  for (const { resourceId, ...interval } of [
    ...resourceBookings,
    ...timedReservations.flatMap(timedResourceWindows),
  ]) {
    const blocks = resourceBlocksById.get(resourceId) ?? []
    blocks.push(interval)
    resourceBlocksById.set(resourceId, blocks)
  }
  /** @type {Map<string, import("./calendar-resource-allocation.js").ResourceBookingWindow[] | null>} */
  const allocations = new Map()
  const resourceAvailableForWindow = ({ resourceId, startsAt, endsAt }) =>
    !resourceBlocksById.get(resourceId)?.some((block) => block.startsAt < endsAt && block.endsAt > startsAt)
  const heldResources = input.exactOpening ?? input.release
  function allocationFor(variantId, startsAt, endsAt) {
    const key = `${variantId}:${+startsAt}:${+endsAt}`
    if (!allocations.has(key)) {
      const index = variantIds.indexOf(variantId)
      const variant = variantById.get(variantId)
      const clientStartsAt = new Date(+startsAt + ((variant.bufferBeforeMinutes ?? 0) + travelMinutes) * 60_000)
      const original = retained.get(variantId)
      const requirements = original ? retainedItineraryRequirements(original, startsAt, retainedActiveIds)
        : serviceResourceWindowRequirements(variant, practiceId, { startsAt, endsAt, clientStartsAt })
      allocations.set(key, allocateCalendarResourceWindows(requirements, resourceAvailableForWindow,
        heldResources?.heldResourceIds?.[index], heldResources?.heldResourceWindows?.[index]))
    }
    return allocations.get(key) ?? null
  }

  for (const variant of orderedVariants) {
    const hasRequirements = Boolean(requirementsByVariant.get(variant.id)?.length || retained.get(variant.id)?.resourceBookings.length)
    const resourceAvailable = (startsAt, endsAt) => !hasRequirements || allocationFor(variant.id, startsAt, endsAt) !== null
    const eligibleProviders = providers.filter((provider) => (
      provider.publiclyBookable &&
      (!providersByVariantId.has(variant.id) || providersByVariantId.get(variant.id) === provider.userId) &&
      isServiceProviderEligible(provider.userId, variant.serviceType.eligibleProviderIds, variant.eligibleProviderIds)
    ))

    for (const provider of eligibleProviders) {
      const therapistRules = rules.filter((rule) => rule.therapistId === provider.userId)
      const therapistSchedules = schedules
        .filter((schedule) => schedule.therapistId === provider.userId)
        .map((schedule) => ({
          active: schedule.active,
          effectiveFrom: schedule.effectiveFrom,
          effectiveTo: schedule.effectiveTo,
          intervals: schedule.intervals,
        }))
      const therapistOverrides = overrides
        .filter((override) => override.therapistId === provider.userId)
        .map((override) => ({
          date: calendarDateParts(override.date, practice.timezone).date,
          kind: override.kind,
          intervals: override.intervals,
        }))
      const therapistBlocks = [...blockingEvents, ...externalBlocks, ...timedReservations].filter((event) => event.ownerUserId === provider.userId)
      const providerHours = (date) => resolveAvailabilityForDate({
        date, weeklyRules: therapistRules, schedules: therapistSchedules, overrides: therapistOverrides,
      }).intervals
      const rulesByDate = venueRules || new Map(dates.map((date) => {
        const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay()
        return [date, providerHours(date).map((interval) => ({ ...interval, dayOfWeek, active: true }))]
      }))
      const providerAvailability = venueAvailability && availabilityInTimeZone(practice.timezone, providerHours)
      const slotInput = {
        serviceDurationMinutes: serviceVariantBookableMinutes(variant) + 2 * travelMinutes,
        bufferBeforeMinutes: (variant.bufferBeforeMinutes ?? 0) + travelMinutes,
        now: cutoff,
        occupiedNow: now,
        blocks: therapistBlocks,
        timeZone: slotTimezone,
        ...(venueAvailability ? { fitsAvailability: (start, end) =>
          venueAvailability(start, end) && providerAvailability(start, end) } : {}),
      }
      const key = `${variant.id}:${provider.userId}`
      if (variant === primary) {
        slotsByVariantAndProvider[key] = primaryDates.flatMap((date) =>
          buildAvailabilitySlots({ ...slotInput, date, rules: rulesByDate.get(date), includeRepeatedWallTime: repeatedDates.has(date) }),
        ).filter(({ startsAt, endsAt }) =>
          (!exactStart || startsAt.toISOString() === exactStart)
          && resourceAvailable(new Date(+startsAt - slotInput.bufferBeforeMinutes * 60_000), endsAt))
      } else {
        addOnStartChecks.set(key, (occupiedStartsAt) => {
          const { date, minute } = calendarDateParts(occupiedStartsAt, slotTimezone)
          const rules = rulesByDate.get(date)
          return Boolean(rules?.length && buildAvailabilitySlots({
            ...slotInput, date, rules, occupiedCandidate: { startsAt: occupiedStartsAt, minute },
            // The earlier service determines this start. The public grid applies to arrival only.
            allowOffGridOccupiedCandidate: Boolean(successiveServices || concurrentPackage),
          }).some(({ endsAt }) => resourceAvailable(occupiedStartsAt, endsAt)))
        })
      }
    }
  }

  const selections = orderedVariants.map((variant) => ({
    serviceVariantId: variant.id,
    serviceName: variant.serviceType.name,
    serviceVariantName: variant.name,
    bookingRole: variant.serviceType.bookingRole,
    bookableMinutes: serviceVariantBookableMinutes(variant) + 2 * travelMinutes,
    durationMinutes: variant.durationMinutes,
    bufferBeforeMinutes: (variant.bufferBeforeMinutes ?? 0) + travelMinutes,
    massageCapacityMinutes: retained.get(variant.id)?.massageCapacityMinutes
      ?? (variant.serviceType.countsTowardMassageCapacity ? variant.durationMinutes : 0),
    countsTowardMassageCapacity: variant.serviceType.countsTowardMassageCapacity,
    eligibleProviderIds: variant.serviceType.eligibleProviderIds,
    minimumOccupiedStartsAt: retained.get(variant.id)?.occupiedStartsAt,
  }))

  // Resource feasibility depends on the service windows at one arrival, not on
  // which eligible provider the planner tries for each service.
  const concurrentAllocations = new Map()
  function concurrentAllocation(option) {
    if (!concurrentAllocations.has(option.startsAt)) {
      concurrentAllocations.set(option.startsAt, allocateConcurrentResourceWindows(option.items.map((item) =>
        serviceResourceWindowRequirements(variantById.get(item.serviceVariantId), practiceId, {
          startsAt: new Date(item.occupiedStartsAt), endsAt: new Date(item.occupiedEndsAt), clientStartsAt: new Date(item.startsAt),
        })), resourceAvailableForWindow))
    }
    return concurrentAllocations.get(option.startsAt)
  }

  // Bind all item prices when a provider-specific offer participates in an ordinary booking.
  const providerOffer = !successiveServices && !concurrentPackage
    && orderedVariants.some((variant) => variant.eligibleProviderIds?.length)
  const withLocation = (option) => ({
    ...option,
    ...(successiveServices && { successiveVisit: true }),
    ...(concurrentPackage && { concurrentPackage }),
    ...(providerOffer && { providerOffer: /** @type {const} */ (true) }),
    ...(fixedLocation ? { fixedLocationId: fixedLocation.id, fixedLocationVersion: fixedLocation.updatedAt?.toISOString() }
      : mobileVisit ? { mobileVisitKey: mobileVisitKey(descriptor.mobilePostalCode, mobileVisit.updatedAt) } : {}),
    items: option.items.map((item, index) => {
      const variant = variantById.get(item.serviceVariantId)
      const resourceBookings = (concurrentPackage ? concurrentAllocation(option)?.[index]
        : allocationFor(item.serviceVariantId, new Date(item.occupiedStartsAt), new Date(item.occupiedEndsAt))) ?? []
      return {
        ...item,
        resourceIds: resourceBookings.map(({ resourceId }) => resourceId),
        ...((successiveServices || concurrentPackage || providerOffer) && { priceCents: variant.priceCents, currency: variant.currency }),
        ...(input.itineraryChange && { resourceBookings }),
        ...(configuredRoomMove(variant) && { resourceBookings, roomMoveVersion: variant.serviceType.updatedAt?.toISOString() }),
      }
    }),
  })
  const plan = {
    practiceId,
    timeZone: practice.timezone,
    pressureLevel: descriptor.requestedPressureLevel,
    policy: input.publicationCheck ? { ...policy, anyProviderEnabled: true } : policy,
    providers,
    selections: couplesBooking ? [selections[0], selections[0]] : selections,
    couplesBooking,
    concurrentPackage: Boolean(concurrentPackage),
    slotsByVariantAndProvider,
    isAddOnOccupiedStartAvailable: (variantId, providerId, occupiedStartsAt) =>
      addOnStartChecks.get(`${variantId}:${providerId}`)?.(occupiedStartsAt) ?? false,
    capacityRules,
    existingBookings,
    preferredProviderId: descriptor.preferredProviderId || null,
    maxOptions,
    optionFilter: waitlist ? (option) => now < waitlistClaimDeadline({
      startsAt: new Date(option.startsAt),
      occupiedStart: new Date(option.items[0].occupiedStartsAt),
      noticeMinutes, paid, manualApproval: option.status === "REQUESTED",
    }) && (input.exactOpening
      ? sequenceOptionKey(withLocation(option)) === input.exactOpening.optionKey
      : Boolean(input.release?.matches(withLocation(option))))
      : concurrentPackage ? (option) => concurrentAllocation(option) !== null : undefined,
  }

  // Publication needs one valid choice across all supported pressure preferences.
  // The candidate providers and slots are identical for each pressure level.
  let options = buildSequentialBookingOptions(plan)
  if (input.publicationCheck && options.length === 0) {
    for (const pressureLevel of [1, 2, 4, 5]) {
      options = buildSequentialBookingOptions({ ...plan, pressureLevel })
      if (options.length > 0) break
    }
  }

  return { practice, policy, variants: orderedVariants, selections, providers, options: options.map(withLocation), fixedLocation, mobileVisit, allowGuestBooking, accountMode }
}

/** @param {any} db @param {string[]} providerIds @param {Date} now */
async function readBookingExternalBlocks(db, providerIds, now) {
  const { externalBusyBlocksWhere } = await import("./calendar-sync-conflicts.ts")
  return db.externalCalendarBusyBlock.findMany({
    where: externalBusyBlocksWhere({ ownerUserId: { in: providerIds }, startsAt: now }),
    select: { ownerUserId: true, startsAt: true, endsAt: true },
  })
}

/**
 * @param {{
 *   db: any
 *   practiceId: string
 *   primaryServiceVariantId: string
 *   addOnServiceVariantIds: string[]
 *   successiveServices?: SuccessiveServiceChoice[]
 *   concurrentServiceVariantIds?: string[]
 *   accountMode?: string
 * }} input
 */
async function publicBookingSequenceInputSignature({
  db,
  practiceId,
  primaryServiceVariantId,
  addOnServiceVariantIds,
  successiveServices,
  concurrentServiceVariantIds,
  accountMode = "guest",
}) {
  const subsequentIds = concurrentServiceVariantIds ?? successiveServices?.map(({ serviceVariantId }) => serviceVariantId) ?? addOnServiceVariantIds
  const variantIds = [...new Set([primaryServiceVariantId, ...subsequentIds])]
  const [practice, variants, memberships, providerPolicies, capacityRules, availabilityRules, schedules, overrides, occupancyRevision] = await Promise.all([
    db.practice.findUnique({
      where: { id: practiceId },
      select: {
        id: true,
        timezone: true,
        updatedAt: true,
        fixedLocations: { select: { id: true, updatedAt: true }, orderBy: { id: "asc" } },
        bookingPolicy: true,
      },
    }),
    db.serviceVariant.findMany({
      where: { id: { in: variantIds } },
      select: {
        id: true,
        active: true,
        clientVisible: true,
        durationMinutes: true,
        processingMinutes: true,
        bufferBeforeMinutes: true,
        bufferAfterMinutes: true,
        sortOrder: true,
        eligibleProviderIds: true,
        priceCents: true,
        currency: true,
        updatedAt: true,
        serviceType: {
          select: {
            id: true,
            active: true,
            clientVisible: true,
            bookingRole: true,
            publicEntryAction: true,
            couplesBooking: true,
          roomMove: serviceRoomMoveSelect,
            countsTowardMassageCapacity: true,
            eligibleProviderIds: true,
            updatedAt: true,
          },
        },
        resourceRequirements: namedResourceRequirementsSelect,
        resourcePoolRequirements: resourcePoolRequirementsSelect,
      },
    }),
    db.practiceMembership.findMany({
      where: { practiceId, role: { in: ["OWNER", "THERAPIST"] } },
      select: {
        userId: true,
        role: true,
        updatedAt: true,
        user: {
          select: {
            name: true,
            profile: { select: { therapistName: true } },
            // Calendar writes in any practice invalidate availability for this member.
            practitionerCalendarRevision: { select: { revision: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    db.providerBookingPolicy.findMany({
      where: { practiceId },
      select: {
        providerUserId: true,
        publiclyBookable: true,
        practitionerSlug: true,
        displayLabel: true,
        minRestMinutes: true,
        dailyAppointmentLimit: true,
        weeklyAppointmentLimit: true,
        requireClientAccount: true,
        updatedAt: true,
      },
      orderBy: { providerUserId: "asc" },
    }),
    db.providerBookingCapacityRule.findMany({
      where: { practiceId, active: true },
      select: {
        providerUserId: true,
        period: true,
        dayOfWeek: true,
        pressureLevel: true,
        maxMinutes: true,
        updatedAt: true,
      },
      orderBy: [{ providerUserId: "asc" }, { period: "asc" }, { pressureLevel: "asc" }, { dayOfWeek: "asc" }],
    }),
    db.therapistAvailabilityRule.findMany({
      where: { practiceId, active: true },
      select: {
        therapistId: true,
        dayOfWeek: true,
        startMinute: true,
        endMinute: true,
        updatedAt: true,
      },
      orderBy: [{ therapistId: "asc" }, { dayOfWeek: "asc" }, { startMinute: "asc" }],
    }),
    db.calendarAvailabilitySchedule.findMany({
      where: { practiceId, active: true },
      select: {
        therapistId: true,
        effectiveFrom: true,
        effectiveTo: true,
        updatedAt: true,
        intervals: {
          select: { dayOfWeek: true, startMinute: true, endMinute: true, active: true, createdAt: true },
          orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
        },
      },
      orderBy: [{ therapistId: "asc" }, { effectiveFrom: "asc" }, { createdAt: "asc" }],
    }),
    db.calendarAvailabilityOverride.findMany({
      where: { practiceId },
      select: {
        therapistId: true,
        date: true,
        kind: true,
        updatedAt: true,
        intervals: {
          select: { startMinute: true, endMinute: true, active: true, createdAt: true },
          orderBy: { startMinute: "asc" },
        },
      },
      orderBy: [{ therapistId: "asc" }, { date: "asc" }],
    }),
    // A booking may be committed by a different server instance. Read the
    // workspace revision before reusing any locally cached offered times.
    db.calendarEvent.aggregate({
      where: { practiceId, endsAt: { gte: new Date() } },
      _count: { id: true },
      _max: { updatedAt: true },
    }),
  ])

  const timedOccupancyVersion = await activeWaitlistOccupancyVersion(db, practiceId, memberships.map(({ userId }) => userId))
  const variantOrder = new Map(variantIds.map((id, index) => [id, index]))
  const orderedVariants = variants.sort((a, b) => (variantOrder.get(a.id) ?? 0) - (variantOrder.get(b.id) ?? 0))

  return {
    policySignature: stableStringify({
      practice,
      capacityRules,
      accountMode,
    }),
    serviceSignature: stableStringify(orderedVariants),
    providerSignature: stableStringify({
      memberships,
      providerPolicies,
    }),
    schedulingSignature: stableStringify({
      availabilityRules,
      schedules,
      overrides,
      occupancyRevision,
      timedOccupancyVersion,
    }),
  }
}

const publicBookingSequenceOptionsCache = createAsyncKeyedTtlCache({
  ttlMs: PUBLIC_SEQUENCE_OPTIONS_CACHE_TTL_MS,
  maxSize: 250,
  load: async (key) => {
    const payload = JSON.parse(key)
    return publicBookingSequenceOptions({
      practiceId: payload.practiceId,
      primaryServiceVariantId: payload.primaryServiceVariantId,
      addOnServiceVariantIds: payload.addOnServiceVariantIds,
      successiveServices: payload.successiveServices,
      concurrentServiceVariantIds: payload.concurrentServiceVariantIds,
      requestedPressureLevel: payload.requestedPressureLevel,
      preferredProviderId: payload.preferredProviderId,
      fixedLocationId: payload.fixedLocationId,
      couplesBooking: payload.couplesBooking === true,
      requireFixedLocation: true,
      viewerUserId: payload.accountMode === "signed-in" ? "__signed_in__" : "",
      maxOptions: payload.maxOptions,
    })
  },
})

/**
 * @param {{
 *   practiceId: string
 *   primaryServiceVariantId: string
 *   addOnServiceVariantIds?: string[]
 *   successiveServices?: SuccessiveServiceChoice[]
 *   concurrentServiceVariantIds?: string[]
 *   requestedPressureLevel: number
 *   fixedLocationId?: string
 *   couplesBooking?: boolean
 *   preferredProviderId?: string
 *   viewerUserId?: string | null
 *   maxOptions?: number
 * }} input
 */
export async function cachedPublicBookingSequenceOptions(input) {
  const db = await getPrismaClient()
  const descriptor = normalizePublicBookingSequenceDescriptor(input)
  const practiceId = cleanString(input.practiceId)
  const viewerUserId = cleanString(input.viewerUserId)
  const accountMode = viewerUserId ? "signed-in" : "guest"
  const maxOptions = input.maxOptions ?? 12
  const signatures = await publicBookingSequenceInputSignature({
    db,
    practiceId,
    primaryServiceVariantId: descriptor.primaryServiceVariantId,
    addOnServiceVariantIds: descriptor.addOnServiceVariantIds,
    successiveServices: descriptor.successiveServices,
    concurrentServiceVariantIds: descriptor.concurrentServiceVariantIds,
    accountMode,
  })
  const key = buildPublicBookingSequenceCacheKey({
    practiceId,
    ...descriptor,
    maxOptions,
    accountMode,
    ...signatures,
  })

  return publicBookingSequenceOptionsCache.get(key)
}

export function clearPublicBookingSequenceOptionsCache() {
  publicBookingSequenceOptionsCache.clear()
}
