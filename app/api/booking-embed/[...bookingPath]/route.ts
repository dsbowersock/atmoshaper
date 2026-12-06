import { requiresOnlineBookingPayment } from "@/lib/practice-payments/booking-prepayment"
import { authRequestNetworkIdentifier } from "@/lib/auth-request"
import { bookingClientEligibilityDescription, isPublicBookingProvider, normalizeBookingPolicy } from "@/lib/booking-policy"
import { publicServiceCanSchedule } from "@/lib/public-service-entry"
import { isServiceProviderEligible } from "@/lib/service-catalog"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { consumeOperationalRateLimit } from "@/lib/operational-rate-limit"
import { prisma } from "@/lib/prisma"
import { isAppointmentPilotPractice } from "@/lib/practice-payments/pilot-access"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { publicBookingSequenceOptions, PublicBookingCatalogUnavailableError } from "@/lib/public-booking-sequences"
import {
  brandedPublicBookingPath, canonicalPracticeBookingSlug, legalPublicBookingPath, mainPracticeBookingSlug, practitionerPublicBookingPath, practitionerPublicName,
} from "@/lib/public-booking-url"
import { bookingEmbedResponse } from "../booking-embed-document"

function publicLookup(parts: string[]) {
  const [first, second, third] = parts
  if (parts.length === 2 && brandedPublicBookingPath(first, second) === `/book/${first}/${second}`) {
    return { where: { publicBookingStateSlug: first, publicBookingSlug: second }, brandedPath: `/book/${first}/${second}` }
  }
  if (!canonicalPracticeBookingSlug(first)) return null
  const where = { bookingAddresses: { some: { slug: first } } }
  if (parts.length === 1) return { where }
  if (parts.length === 2 && second && !brandedPublicBookingPath(first, second)) return { where, practitionerSlug: second }
  if (parts.length === 3 && canonicalPracticeBookingSlug(second) && third) {
    return { where, practitionerSlug: third, locationSlug: second === "therapists" || second === "providers" ? undefined : second }
  }
  return null
}

/** Resolves each embed request against the current public practice catalog, independently of cookies. */
export async function GET(request: Request, { params }: { params: Promise<{ bookingPath: string[] }> }) {
  const lookup = publicLookup((await params).bookingPath)
  if (!lookup) return bookingEmbedResponse(undefined, 404)

  try {
    if (!await isCalendarDatabaseReady()) return bookingEmbedResponse(undefined, 503)
    return await publishedBookingEmbed(request, lookup)
  } catch (error) {
    console.error("Unable to render public booking embed", error)
    return bookingEmbedResponse(undefined, 503)
  }
}

async function publishedBookingEmbed(request: Request, lookup: NonNullable<ReturnType<typeof publicLookup>>) {
  const practice = await prisma.practice.findFirst({
    where: { ...lookup.where, bookingPolicy: { enabled: true } },
    select: {
      id: true, slug: true, primaryBookingSlug: true, name: true, timezone: true, bookingPaymentMode: true,
      practitionerBookingAddresses: lookup.practitionerSlug
        ? { where: { slug: lookup.practitionerSlug }, select: { providerUserId: true } }
        : false,
      bookingPolicy: true,
      fixedLocations: { where: { published: true }, select: { id: true, name: true, timezone: true, bookingSlug: true },
        orderBy: [{ name: "asc" }, { id: "asc" }] },
      memberships: { where: { role: { in: ["OWNER", "THERAPIST"] } }, orderBy: { createdAt: "asc" },
        select: { userId: true, user: { select: { name: true, profile: { select: { therapistName: true } } } } } },
      providerBookingPolicies: { select: { providerUserId: true, practitionerSlug: true, displayLabel: true, publiclyBookable: true, requireClientAccount: true } },
      serviceTypes: { where: { active: true, clientVisible: true, bookingRole: "PRIMARY" },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        select: {
          name: true, cancellationPolicy: true, eligibleProviderIds: true, publicEntryAction: true,
          variants: { where: { active: true, clientVisible: true },
            orderBy: [{ sortOrder: "asc" }, { durationMinutes: "asc" }, { id: "asc" }],
            select: { id: true, name: true, durationMinutes: true, priceCents: true, currency: true, eligibleProviderIds: true } },
        } },
    },
  })
  if (!practice || isAppointmentPilotPractice(practice.id) || !await hasPracticeClientScheduling(prisma, practice.id)) {
    return bookingEmbedResponse(undefined, 404)
  }

  const policy = normalizeBookingPolicy(practice.bookingPolicy)
  const showStaffLabels = policy.staffVisibility === "PUBLIC_LABELS"
  const providerPolicies = new Map(practice.providerBookingPolicies.map((row) => [row.providerUserId, row]))
  const providers = practice.memberships.flatMap(({ userId, user }) => {
    const provider = providerPolicies.get(userId)
    return isPublicBookingProvider(policy.publicRosterConfigured, provider) ? [{
      id: userId,
      label: showStaffLabels ? practitionerPublicName(provider?.displayLabel, user) : "Available provider",
      slug: provider?.practitionerSlug,
      accountRequired: provider?.requireClientAccount === true,
    }] : []
  })
  const addressedPractitionerId = practice.practitionerBookingAddresses?.[0]?.providerUserId
  const practitioner = lookup.practitionerSlug && showStaffLabels
    ? providers.find(({ id, slug }) => id === addressedPractitionerId && slug) : undefined
  if (lookup.practitionerSlug && !practitioner) return bookingEmbedResponse(undefined, 404)

  const params = new URL(request.url).searchParams
  const pathLocation = lookup.locationSlug
    ? practice.fixedLocations.find(({ bookingSlug }) => bookingSlug === lookup.locationSlug) : undefined
  if (lookup.locationSlug && !pathLocation) return bookingEmbedResponse(undefined, 404)
  const selectedLocation = practice.fixedLocations.find(({ id }) => id === params.get("location"))
  const addressedLocation = pathLocation ?? (practitioner && practice.fixedLocations.length > 1 ? selectedLocation : undefined)
  const bookingPath = lookup.brandedPath ?? (practitioner?.slug
    ? practitionerPublicBookingPath(mainPracticeBookingSlug(practice), practitioner.slug, addressedLocation?.bookingSlug)
    : legalPublicBookingPath(practice))
  if (!bookingPath) return bookingEmbedResponse(undefined, 404)

  const visibleProviders = practitioner ? [practitioner] : providers
  const services = practice.serviceTypes.filter(({ publicEntryAction }) => publicServiceCanSchedule(publicEntryAction, policy.approvalMode))
    .flatMap(({ name, cancellationPolicy, eligibleProviderIds, publicEntryAction, variants }) =>
    variants.map((variant) => ({
      id: variant.id, name: variant.name, durationMinutes: variant.durationMinutes,
      priceCents: variant.priceCents, currency: variant.currency, serviceName: name, cancellationPolicy, request: publicEntryAction === "REQUEST",
      providerIds: visibleProviders.filter(({ id }) => isServiceProviderEligible(id, eligibleProviderIds, variant.eligibleProviderIds)).map(({ id }) => id),
    })).filter(({ providerIds }) => providerIds.length))
  const service = services.find(({ id }) => id === params.get("service")) ?? services[0]
  const location = addressedLocation ?? selectedLocation ?? practice.fixedLocations[0]
  const eligibleProviders = visibleProviders.filter(({ id }) => !service || service.providerIds.includes(id))
  const guestProviders = eligibleProviders.filter(({ accountRequired }) => !accountRequired)
  const paymentRequired = requiresOnlineBookingPayment(practice.bookingPaymentMode)
  const eligibilityRequirement = bookingClientEligibilityDescription(policy.clientEligibility)
  const accountRequired = policy.requireClientAccount || paymentRequired || Boolean(eligibilityRequirement)
    || (eligibleProviders.length > 0 && guestProviders.length === 0)
  // When the practice requires a provider choice, query only the selected eligible public provider.
  const providerChoices = service && !practitioner && !policy.anyProviderEnabled && !accountRequired ? guestProviders : []
  const selectedProvider = providerChoices.find(({ id }) => id === params.get("provider")) ?? providerChoices[0]
  const preferredProvider = practitioner ?? selectedProvider
  const rules = [policy.approvalMode === "AUTO_CONFIRM"
    ? "Eligible appointments are confirmed automatically." : "The practice reviews appointment requests before confirming."]
  if (policy.minNoticeMinutes > 0) rules.push(`Book at least ${policy.minNoticeMinutes} minutes in advance.`)
  rules.push(`Book up to ${policy.maxAdvanceDays} days ahead.`)
  if (practice.bookingPaymentMode === "FULL_PREPAYMENT") rules.push("Full online payment is required to confirm.")
  if (practice.bookingPaymentMode === "DEPOSIT") rules.push("An online deposit is required to confirm.")
  if (practice.bookingPaymentMode === "CARD_TO_RESERVE") rules.push("A card is required to reserve.")
  if (accountRequired) rules.push("A client account is required for this booking.")
  if (eligibilityRequirement) rules.push(eligibilityRequirement)

  const timezone = location?.timezone ?? practice.timezone
  let availabilityMessage = service ? "No times are currently available for this selection." : "No services are currently available."
  if (providerChoices.length > 1) availabilityMessage = "No times are currently available for the selected provider."
  let times: Array<{ startsAt: string; label: string }> = []
  if (service && accountRequired) {
    availabilityMessage = "Continue to booking and sign in to see available times."
  } else if (service && guestProviders.length) {
    // Use the existing anonymous booking availability budget and solver, without deriving an account from cookies.
    const limit = await consumeOperationalRateLimit({
      operation: "BOOKING_AVAILABILITY", practiceId: practice.id,
      networkIdentifier: authRequestNetworkIdentifier(request),
    })
    if (!limit.allowed) {
      availabilityMessage = "Continue to booking to check available times."
    } else {
      try {
        const { options } = await publicBookingSequenceOptions({
          practiceId: practice.id,
          primaryServiceVariantId: service.id,
          preferredProviderId: preferredProvider?.id,
          requestedPressureLevel: 3,
          fixedLocationId: location?.id,
          maxOptions: 5,
          requireFixedLocation: true,
        })
        const format = new Intl.DateTimeFormat("en-US", {
          timeZone: timezone, weekday: "short", month: "short", day: "numeric",
          hour: "numeric", minute: "2-digit", timeZoneName: "short",
        })
        times = [...new Set(options.map(({ startsAt }) => startsAt))].map((startsAt) => ({
          startsAt, label: format.format(new Date(startsAt)),
        }))
        if (times.length) availabilityMessage = "Upcoming times for this selection. Continue to see all booking options."
      } catch (error) {
        if (!(error instanceof PublicBookingCatalogUnavailableError)) throw error
        availabilityMessage = "This selection changed. Check times again or continue to booking."
      }
    }
  }

  return bookingEmbedResponse({
    name: practitioner?.label ?? practice.name,
    bookingPath,
    services: services.map(({ id, serviceName, name, durationMinutes, priceCents, currency }) => {
      const price = priceCents == null ? "" : ` · ${new Intl.NumberFormat("en-US", { style: "currency", currency }).format(priceCents / 100)}`
      return { id, label: `${serviceName} · ${name} · ${durationMinutes} min${price}` }
    }),
    selectedService: service,
    locations: (pathLocation ? [pathLocation] : practice.fixedLocations).map(({ id, name }) => ({ id, label: name })),
    selectedLocation: location?.id,
    providers: providerChoices.map(({ id, label }, index) => ({
      id, label: showStaffLabels ? label : `${label} ${index + 1}`,
    })),
    selectedProvider: selectedProvider?.id,
    rules, times, availabilityMessage,
  })
}
