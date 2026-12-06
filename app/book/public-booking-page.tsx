import { readCreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import { fixedLocationHours } from "@/lib/fixed-practice-locations"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { cookies } from "next/headers"
import { LockKeyhole } from "lucide-react"
import { getAuthSecret } from "@/lib/auth-env"
import { createPublicBookingEntryToken } from "@/lib/public-booking-entry-channel"
import { getCurrentRscSession as getCurrentSession } from "@/lib/rsc-session"
import { bookingClientEligibilityDescription, isPublicBookingProvider, normalizeBookingPolicy } from "@/lib/booking-policy"
import { isServiceProviderEligible } from "@/lib/service-catalog"
import { bookingClientIsEligible } from "@/lib/booking-client-eligibility"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { namedResourceRequirementsSelect, resourcePoolRequirementsSelect, serviceResourceRequirements } from "@/lib/calendar-resource-allocation.js"
import { prisma } from "@/lib/prisma"
import { waitlistGuestOpeningCookieName } from "@/lib/booking-waitlist-guest-proof"
import { projectPublicBookingOptions } from "@/lib/public-booking-availability-cache"
import { readWaitlistOpening, resolveWaitlistOpening, validWaitlistOpeningId, waitlistOpeningPath, waitlistOpeningReceiptCookie, waitlistOpeningSelection } from "@/lib/booking-waitlist-openings"
import { WaitlistGuestVerification } from "@/app/appointment-waitlist/openings/[openingId]/guest-verification"
import { declineWaitlistOpeningAction } from "@/app/appointment-waitlist/actions"
import { accountClientBookingHref, isClientBookingId } from "@/lib/client-booking-access"
import { listWaitlistReplacementBookings } from "@/lib/client-bookings"
import { APPOINTMENT_PAYMENT_PATH } from "@/lib/practice-payments/stripe-appointment-provider"
import { publicServiceCallPhone, publicServiceCanSchedule } from "@/lib/public-service-entry"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { canonicalPracticeBookingSlug, legalPublicBookingPath, mainPracticeBookingSlug, normalizePublicBookingSlug, normalizePublicBookingStateSlug, practitionerPublicBookingLinks, practitionerPublicBookingPath, practitionerPublicName, publicBookingAddressRedirect, publicBookingLinkSource, publicBookingSelectionPath } from "@/lib/public-booking-url"
import { bookingCreditMerchant, listAvailableBookingCredits } from "@/lib/practice-payments/booking-credits"
import { BOOKING_DEPOSIT_POLICY, bookingDepositPolicy, FULL_PREPAYMENT_POLICY, requiresOnlineBookingPayment } from "@/lib/practice-payments/booking-prepayment"
import { CARD_RESERVE_POLICY, practiceCardReserveTerms } from "@/lib/practice-payments/booking-card-reserve"
import { appointmentPilotBookingAccess, canAccessAppointmentPilotRecord, canStartAppointmentPilotPayment, isAppointmentPilotPractice, stripeAppointmentCollectionEnabled } from "@/lib/practice-payments/pilot-access"
import { appointmentMerchantReviewKey, appointmentMerchantTerms, practitionerMerchantSelection, practiceStripeMerchantSelection, squareMerchantSelection } from "@/lib/practice-appointment-ownership"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { previewBookingSequenceOptions } from "@/app/calendar/actions/booking-publication"
import { PublicClassSchedule } from "./public-class-schedule"
import { BookingReplacementPicker } from "./booking-replacement-picker"
import { hasWaitlistSmsDelivery } from "@/lib/booking-waitlist-sms"
import { BookingPicker } from "./[practiceSlug]/booking-picker"

type PublicBookingLookup =
  | { kind: "legal"; practiceSlug: string }
  | { kind: "branded"; stateSlug: string; bookingSlug: string }
  | { kind: "therapist"; practiceSlug: string; practitionerSlug: string; locationSlug?: string; requestedPath: string }
  | { kind: "preview"; practiceId: string }
  | { kind: "waitlist-opening"; openingId: string }

export async function renderPublicBookingPage({ lookup, requestedService, requestedLocation, requestedProvider, reschedule, requestedSource, addressQuery = {} }: {
  lookup: PublicBookingLookup; requestedService?: string; requestedLocation?: string; requestedProvider?: string; reschedule?: string; requestedSource?: unknown
  addressQuery?: Record<string, string | string[] | undefined>
}) {
  const session = await getCurrentSession()
  const viewerUserId = session?.user?.id ?? ""
  const preview = lookup.kind === "preview"
  if (lookup.kind === "preview" && (!lookup.practiceId || !viewerUserId)) notFound()
  if (lookup.kind === "preview" && !canAccessAppointmentPilotRecord("owner", viewerUserId, lookup.practiceId)) notFound()

  if (!(await isCalendarDatabaseReady())) {
    return (
      <BookingShell practiceName="Booking">
        <BookingShellSection>
          <CalendarUnavailableNotice />
        </BookingShellSection>
      </BookingShell>
    )
  }

  const openingPath = lookup.kind === "waitlist-opening" ? waitlistOpeningPath(lookup.openingId) : null
  const notice = lookup.kind === "waitlist-opening" && validWaitlistOpeningId(lookup.openingId)
    ? await readWaitlistOpening(prisma, lookup.openingId, {
      userId: viewerUserId || null,
      guestBrowserToken: viewerUserId ? undefined : (await cookies()).get(waitlistGuestOpeningCookieName(lookup.openingId))?.value,
    })
    : null
  if (lookup.kind === "waitlist-opening" && !notice) {
    return <UnavailableWaitlistOpening signInPath={viewerUserId ? null : openingPath}
      guestOpeningId={!viewerUserId && validWaitlistOpeningId(lookup.openingId) ? lookup.openingId : undefined} />
  }

  if ("practiceSlug" in lookup && !canonicalPracticeBookingSlug(lookup.practiceSlug)) notFound()
  const practiceWhere = lookup.kind === "waitlist-opening"
    ? { id: notice!.entry.practiceId }
    : lookup.kind === "preview"
    ? { id: lookup.practiceId, memberships: { some: { userId: viewerUserId, role: "OWNER" as const } } }
    : lookup.kind === "branded"
      ? {
        publicBookingStateSlug: normalizePublicBookingStateSlug(lookup.stateSlug),
        publicBookingSlug: normalizePublicBookingSlug(lookup.bookingSlug),
      }
      : { bookingAddresses: { some: { slug: lookup.practiceSlug } } }

  let practice
  let bookingAvailable = false
  let privateAccessDenied = false
  let privateBooking = false

  try {
    practice = await prisma.practice.findFirst({
      where: practiceWhere,
      select: {
        id: true,
        slug: true,
        primaryBookingSlug: true,
        practitionerBookingAddresses: lookup.kind === "therapist"
          ? { where: { slug: lookup.practitionerSlug }, select: { providerUserId: true } }
          : false,
        name: true,
        timezone: true,
        publicLocationLabel: true,
        mobileVisitSettings: { select: { published: true, providerIds: true, serviceVariantIds: true } },
        fixedLocations: {
          where: { published: true },
          select: { id: true, name: true, bookingSlug: true, address: true, timezone: true, weeklyHours: true, updatedAt: true },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        },
        publicLatitude: true,
        publicLongitude: true,
        bookingPaymentMode: true,
        bookingDepositFixedCents: true,
        bookingDepositBasisPoints: true,
        cardReserveFeeCents: true,
        cardReserveCancelHours: true,
        cardReserveGraceMinutes: true,
        waiveWaitlistBookingFees: true,
        bookingPolicy: {
          select: {
            enabled: true,
            publicRosterConfigured: true,
            discoveryEnabled: true,
            classWaitlistEnabled: true,
            approvalMode: true,
            minNoticeMinutes: true,
            maxAdvanceDays: true,
            dailyAppointmentLimit: true,
            anyProviderEnabled: true,
            teamSequencingEnabled: true,
            staffVisibility: true,
            dualTimezoneDisplay: true,
            proximityNoticeEnabled: true,
            proximityRadiusMiles: true,
            requireClientAccount: true,
            allowBookingForOthers: true,
            clientEligibility: true,
            confirmationDelayMinutes: true,
            reminderLeadMinutes: true,
            waitlistCategoryRanking: true,
            creditCancellationPolicy: true,
          },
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
        serviceTypes: {
          where: { active: true, clientVisible: true },
          select: {
            id: true,
            name: true,
            description: true,
            cancellationPolicy: true,
            bookingRole: true,
            publicEntryAction: true,
            publicCallPhone: true,
            couplesBooking: true,
            roomMove: { select: { serviceTypeId: true } },
            categoryChoice: { select: { id: true, name: true, parent: { select: { name: true } } } },
            eligibleProviderIds: true,
            variants: {
              where: { active: true, clientVisible: true },
              select: {
                id: true,
                name: true,
                durationMinutes: true,
                priceCents: true,
                eligibleProviderIds: true,
                currency: true,
                concurrentPackageName: true,
                concurrentPackageVariantIds: true,
                active: true,
                clientVisible: true,
                resourceRequirements: namedResourceRequirementsSelect,
                resourcePoolRequirements: resourcePoolRequirementsSelect,
              },
              orderBy: [{ sortOrder: "asc" }, { durationMinutes: "asc" }],
            },
          },
          orderBy: { name: "asc" },
        },
        squareMerchant: squareMerchantSelection,
        stripeMerchant: practiceStripeMerchantSelection,
        memberships: {
          where: { role: { in: ["OWNER", "THERAPIST"] } },
          select: { userId: true, practitionerMerchant: practitionerMerchantSelection, practitionerSquareMerchant: squareMerchantSelection, user: { select: { name: true, profile: { select: { therapistName: true } } } } },
          orderBy: { createdAt: "asc" },
        },
      },
    })
    if (practice && !preview) {
      const access = await appointmentPilotBookingAccess(prisma, practice.id, viewerUserId)
      privateAccessDenied = access === "denied"
      privateBooking = access === "private"
      bookingAvailable = !privateAccessDenied && (access === "private" || practice.bookingPolicy?.enabled === true)
        && await hasPracticeClientScheduling(prisma, practice.id)
    }
  } catch (error) {
    console.error("Unable to load public booking page", error)
    return (
      <BookingShell practiceName="Booking">
        <BookingShellSection>
          <CalendarUnavailableNotice />
        </BookingShellSection>
      </BookingShell>
    )
  }

  if (!practice || privateAccessDenied) {
    notFound()
  }

  const policy = normalizeBookingPolicy(practice.bookingPolicy)
  const requiresDeposit = practice.bookingPaymentMode === "DEPOSIT"
  const requiresOnlinePayment = requiresOnlineBookingPayment(practice.bookingPaymentMode)
  const requiresCardReserve = practice.bookingPaymentMode === "CARD_TO_RESERVE"

  if (!preview && !bookingAvailable) {
    return (
      <BookingShell practiceName="Booking">
        <BookingShellSection>
          <CalendarUnavailableNotice />
        </BookingShellSection>
      </BookingShell>
    )
  }

  const claim = notice?.claimedBookingGroup
  // Staff can review ordinary booking items independently. Read their current statuses for the receipt.
  const activeClaim = claim && claim.status !== "CANCELLED" && claim.appointments.every(({ status }) => status !== "CANCELLED")
  if (claim && (activeClaim || claim.replacement)) {
    const [first] = claim.appointments
    const last = claim.appointments.at(-1)
    if (activeClaim && claim.prepayment) redirect(`${APPOINTMENT_PAYMENT_PATH}?appointment=${encodeURIComponent(claim.prepayment.anchorAppointmentId)}`)
    if (first && last) {
      const guestReceipt = notice && !viewerUserId ? (await cookies()).get(waitlistOpeningReceiptCookie(notice.id))?.value : null
      const managementHref = viewerUserId ? accountClientBookingHref(first.id)
        : guestReceipt?.startsWith("/book/manage/guest#") ? guestReceipt : null
      const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: first.bookingTimezone ?? practice.timezone })
      const confirmed = claim.appointments.every(({ status }) => status === "CONFIRMED")
      const title = claim.replacement
        ? (!activeClaim ? "Replacement no longer active" : confirmed ? "Replacement confirmed" : "Replacement requested")
        : confirmed ? "Appointment confirmed" : "Appointment request sent"
      return (
        <BookingShell practiceName={practice.name}>
          <BookingShellSection>
            <AppSurface title={title}>
              <p>Arrival {formatter.format(first.startsAt)}</p>
              <p>Finish {formatter.format(last.endsAt)}</p>
              {first.bookingLocation && <p>{first.bookingLocation}</p>}
              {managementHref && <Link prefetch={false} className="text-sm text-primary underline" href={managementHref}>Manage booking</Link>}
            </AppSurface>
          </BookingShellSection>
        </BookingShell>
      )
    }
  }
  const exactOption = notice ? await resolveWaitlistOpening(prisma, notice) : null
  const openingLocation = exactOption?.fixedLocationId
    ? practice.fixedLocations.find(({ id, updatedAt }) => id === exactOption.fixedLocationId
      && updatedAt.toISOString() === exactOption.fixedLocationVersion)
    : null
  if (notice && (!exactOption || (exactOption.fixedLocationId && !openingLocation))) {
    return <UnavailableWaitlistOpening bookingPath={legalPublicBookingPath(practice)} />
  }
  const waitlistOpening = notice && exactOption
    ? { id: notice.id, ...waitlistOpeningSelection(notice), option: projectPublicBookingOptions([exactOption])[0],
      expiresAt: notice.timedOffer?.expiresAt.toISOString(),
      verifiedGuestEmail: notice.timedOffer && !viewerUserId ? notice.recipientEmail : undefined }
    : undefined
  const waitlistCandidates = notice && exactOption && viewerUserId && !reschedule
    ? await listWaitlistReplacementBookings({
      practiceId: practice.id, practiceClientId: notice.entry.practiceClientId,
      userId: viewerUserId, startsAt: notice.startsAt,
    })
    : []

  const bookableServices = practice.serviceTypes
    .map((service) => ({
      ...service,
      variants: service.variants.filter((variant) => variant.active && variant.clientVisible),
    }))
    .filter((service) => service.variants.length > 0)
  const providerPolicyByUserId = new Map(practice.providerBookingPolicies.map((policyRow) => [policyRow.providerUserId, policyRow]))
  const showStaffLabels = policy.staffVisibility === "PUBLIC_LABELS"
  const providers = practice.memberships.map((therapist) => {
    const providerPolicy = providerPolicyByUserId.get(therapist.userId)
    return {
      userId: therapist.userId,
      merchant: appointmentMerchantTerms(practice, therapist.practitionerMerchant, therapist.practitionerSquareMerchant),
      label: showStaffLabels ? practitionerPublicName(providerPolicy?.displayLabel, therapist.user) : "Available provider",
      practitionerSlug: providerPolicy?.practitionerSlug,
      publiclyBookable: isPublicBookingProvider(policy.publicRosterConfigured, providerPolicy),
      requireClientAccount: providerPolicy?.requireClientAccount ?? false,
    }
  })
  const publiclyBookableProviders = providers.filter((provider) => provider.publiclyBookable)
  const listedProviders = showStaffLabels ? publiclyBookableProviders.filter((provider) => provider.practitionerSlug) : []
  const addressedPractitionerId = practice.practitionerBookingAddresses?.[0]?.providerUserId
  const therapist = lookup.kind === "therapist"
    ? listedProviders.find((provider) => provider.userId === addressedPractitionerId) : undefined
  if (lookup.kind === "therapist" && !therapist) notFound()

  const locationSlug = lookup.kind === "therapist" ? lookup.locationSlug : undefined
  const pathLocation = locationSlug ? practice.fixedLocations.find(({ bookingSlug }) => bookingSlug === locationSlug) : undefined
  if (locationSlug && !pathLocation) notFound()
  // Existing links with a location selection use its named path. The URL's venue wins over query parameters.
  const bookingLocation = pathLocation ?? (therapist && practice.fixedLocations.length > 1
    ? practice.fixedLocations.find(({ id }) => id === requestedLocation) : undefined)
  const mainSlug = mainPracticeBookingSlug(practice)
  const currentBookingPath = openingPath ?? (lookup.kind === "branded"
    ? `/book/${normalizePublicBookingStateSlug(lookup.stateSlug)}/${normalizePublicBookingSlug(lookup.bookingSlug)}`
    : therapist?.practitionerSlug
      ? practitionerPublicBookingPath(mainSlug, therapist.practitionerSlug, bookingLocation?.bookingSlug)
      : legalPublicBookingPath(practice))
  if (currentBookingPath && ((lookup.kind === "legal" && lookup.practiceSlug !== mainSlug)
    || (lookup.kind === "therapist" && lookup.requestedPath !== currentBookingPath))) {
    redirect(publicBookingAddressRedirect(currentBookingPath, addressQuery))
  }

  const pageName = therapist?.label ?? practice.name
  function visibleOffers(service: typeof bookableServices[number], providerIds: string[]) {
    return service.variants.map((variant) => ({
      ...variant,
      providerIds: providerIds.filter((id) => isServiceProviderEligible(id, service.eligibleProviderIds, variant.eligibleProviderIds)),
    })).filter((variant) => variant.providerIds.length)
  }

  const publicProviderIds = publiclyBookableProviders.map(({ userId }) => userId)
  const publicPrimaryServices = bookableServices.filter(({ bookingRole }) => bookingRole === "PRIMARY").map((service) => ({
    ...service, variants: visibleOffers(service, therapist ? [therapist.userId] : publicProviderIds),
  })).filter(({ variants }) => variants.length)
  const primaryServices = publicPrimaryServices.filter(({ publicEntryAction }) =>
    publicServiceCanSchedule(publicEntryAction, policy.approvalMode))
  const acceptsShareSelections = !preview && !openingPath && !reschedule
  const showPublicActions = acceptsShareSelections && !privateBooking
  const linkSource = showPublicActions ? publicBookingLinkSource(requestedSource) : undefined
  // Validate shared selections against the current public catalog before preserving them through sign-in.
  const selectedService = !openingPath && requestedService
    ? primaryServices.find(({ variants }) => variants.some(({ id }) => id === requestedService)) : undefined
  // A stale social offer falls back to the tagged practice link and its current sign-in rules.
  if (showPublicActions && requestedService && !selectedService && linkSource !== "social") {
    const service = publicPrimaryServices.find(({ variants }) => variants.some(({ id }) => id === requestedService))
    const phone = service?.publicEntryAction === "CALL" ? publicServiceCallPhone(service.publicCallPhone) : null
    return (
      <BookingShell practiceName={pageName} locationName={bookingLocation?.name}>
        <BookingShellSection>
          <AppSurface title={service?.name ?? "Service unavailable"}>
            {service && phone ? <ServiceCallLink name={service.name} phone={phone} />
              : <p>This service is currently unavailable for online booking.</p>}
            <Link prefetch={false} className="text-sm text-primary underline" href={currentBookingPath}>See other services</Link>
          </AppSurface>
        </BookingShellSection>
      </BookingShell>
    )
  }

  const rebookService = selectedService ? requestedService : undefined
  const selectedLocation = bookingLocation?.id ?? (acceptsShareSelections && requestedLocation
    ? practice.fixedLocations.find(({ id }) => id === requestedLocation)?.id : undefined)
  const sharedOffer = selectedService?.variants.find(({ id }) => id === rebookService)
  const eligibleServiceProviders = publiclyBookableProviders.filter(({ userId }) => !sharedOffer || sharedOffer.providerIds.includes(userId))
  const selectedProvider = acceptsShareSelections && !therapist && !policy.anyProviderEnabled && requestedProvider
    ? eligibleServiceProviders.find(({ userId, requireClientAccount }) => (
      userId === requestedProvider && (!requireClientAccount || viewerUserId)
    ))?.userId : undefined
  const source = (linkSource === "discovery" && !practice.bookingPolicy?.discoveryEnabled)
    || (linkSource === "owned-action" && selectedService?.publicEntryAction !== "BOOK" && selectedService?.publicEntryAction !== "REQUEST")
    ? undefined : linkSource
  type ServiceEntryLink = { id: string; name: string } & ({ phone: string } | { action: "Book" | "Request"; path: string })
  const serviceEntryLinks = showPublicActions && source !== "owned-action"
    ? publicPrimaryServices.flatMap<ServiceEntryLink>((service) => {
      if (service.publicEntryAction === "CALL") {
        const phone = publicServiceCallPhone(service.publicCallPhone)
        return phone ? [{ id: service.id, name: service.name, phone }] : []
      }
      if (!service.publicEntryAction || !publicServiceCanSchedule(service.publicEntryAction, policy.approvalMode)) return []
      const action = service.publicEntryAction === "REQUEST" ? "Request" : "Book"
      return service.variants.map((variant) => ({
        id: variant.id, name: variant.name === service.name ? service.name : `${service.name} · ${variant.name}`,
        action, path: publicBookingSelectionPath(currentBookingPath, { service: variant.id, location: selectedLocation, source: "owned-action" }),
      }))
    }) : []
  const serviceEntryActions = serviceEntryLinks.length > 0 ? (
    <BookingShellSection>
      <AppSurface title="Service actions" contentClassName="flex flex-row flex-wrap gap-2">
        {serviceEntryLinks.map((link) => "phone" in link
          ? <ServiceCallLink key={link.id} name={link.name} phone={link.phone} />
          : <Button key={link.id} asChild variant="outline" className="h-auto whitespace-normal text-left">
            {/* Start a fresh picker when changing services from a public action. */}
            <a href={link.path}>{link.action} {link.name}</a>
          </Button>)}
      </AppSurface>
    </BookingShellSection>
  ) : null
  const entryToken = source ? createPublicBookingEntryToken(source, practice.id, getAuthSecret()) : undefined
  const rebookReturnPath = rebookService || selectedLocation || selectedProvider || source
    ? publicBookingSelectionPath(currentBookingPath, { service: rebookService, location: selectedLocation, provider: selectedProvider, source })
    : undefined
  const creditCancellationPolicy = readCreditCancellationPolicy(practice.bookingPolicy?.creditCancellationPolicy)
  const classSchedule = !reschedule && (lookup.kind === "legal" || lookup.kind === "branded") ? (
    <PublicClassSchedule practiceId={practice.id} viewerUserId={viewerUserId} timezone={practice.timezone}
      bookingPath={currentBookingPath} instructors={publiclyBookableProviders} allowGroupBookings={policy.allowBookingForOthers && stripeAppointmentCollectionEnabled()}
      waitlistsEnabled={practice.bookingPolicy?.classWaitlistEnabled === true} creditCancellationPolicy={creditCancellationPolicy} />
  ) : null
  if (primaryServices.length === 0 && serviceEntryActions) {
    return <BookingShell practiceName={pageName} locationName={bookingLocation?.name}>{serviceEntryActions}{classSchedule}</BookingShell>
  }
  const guestReschedule = reschedule === "guest"
  const bookingReturnPath = rebookReturnPath ?? currentBookingPath
  // The replacement action checks account and practice ownership after sign-in.
  const accountReturnPath = !openingPath && !guestReschedule && reschedule && isClientBookingId(reschedule)
    ? `${bookingReturnPath}${rebookReturnPath ? "&" : "?"}reschedule=${encodeURIComponent(reschedule)}`
    : bookingReturnPath
  const serviceRequiresAccount = acceptsShareSelections && selectedService && eligibleServiceProviders.length > 0
    && eligibleServiceProviders.every(({ requireClientAccount }) => requireClientAccount)
  const eligibilityRequirement = bookingClientEligibilityDescription(policy.clientEligibility)
  const restrictedEligibility = Boolean(eligibilityRequirement)
  if ((!viewerUserId || guestReschedule) && (requiresOnlinePayment || policy.requireClientAccount
    || therapist?.requireClientAccount || serviceRequiresAccount || (restrictedEligibility && !notice))) {
    return (
      <BookingShell practiceName={pageName} locationName={bookingLocation?.name}>
        {serviceEntryActions}
        {classSchedule}
        <BookingShellSection>
          {guestReschedule
            ? <AppSurface title="This replacement cannot be booked online"
                description="This practice requires an account or online payment. Your original booking remains in place. Contact the practice to move it." />
            : <AccountRequiredCard bookingPath={accountReturnPath} eligibilityRequirement={eligibilityRequirement} />}
        </BookingShellSection>
      </BookingShell>
    )
  }

  if (!preview && !notice && restrictedEligibility && viewerUserId
    && !await bookingClientIsEligible(prisma, practice.id, policy.clientEligibility, { userId: viewerUserId })) {
    return (
      <BookingShell practiceName={pageName} locationName={bookingLocation?.name}>
        {serviceEntryActions}
        {classSchedule}
        <BookingShellSection>
          <AppSurface title="Online appointments unavailable for this account"
            description={`${eligibilityRequirement} Contact the practice for help booking.`} />
        </BookingShellSection>
      </BookingShell>
    )
  }

  const guestEligibleProviders = viewerUserId && !guestReschedule
    ? publiclyBookableProviders
    : publiclyBookableProviders.filter((provider) => !provider.requireClientAccount)
  const guestProviderIds = guestEligibleProviders.map(({ userId }) => userId)
  const guestPrimaries = primaryServices.map((service) => ({
    ...service, variants: service.variants.map((variant) => ({
      ...variant, providerIds: variant.providerIds.filter((id) => guestProviderIds.includes(id)),
    })).filter(({ providerIds }) => providerIds.length),
  })).filter(({ variants }) => variants.length)
  const addOnServices = bookableServices.filter(({ bookingRole, publicEntryAction }) =>
    bookingRole === "ADD_ON" && publicServiceCanSchedule(publicEntryAction, policy.approvalMode)).map((service) => ({
    ...service, variants: visibleOffers(service, guestProviderIds),
  })).filter(({ variants }) => variants.length)
  const providerPreferences = therapist ? [{ id: therapist.userId, label: therapist.label }] : [
    ...(policy.anyProviderEnabled && guestEligibleProviders.length > 0 ? [{ id: "", label: "Any available provider" }] : []),
    ...guestEligibleProviders.map((provider) => ({ id: provider.userId, label: provider.label })),
  ]

  // Only categories with a published primary service visible from this booking page are offered.
  const waitlistCategories = practice.bookingPolicy?.waitlistCategoryRanking && !openingPath && !reschedule
    ? [...new Map(guestPrimaries.flatMap(({ categoryChoice }) => {
      if (!categoryChoice) return []
      const { id, name, parent } = categoryChoice
      return [[id, { id, label: parent ? `${parent.name} / ${name}` : name }]] as const
    })).values()].sort((left, right) => left.label.localeCompare(right.label) || left.id.localeCompare(right.id))
    : []
  const mobileSettings = practice.mobileVisitSettings
  const mobileProviders = mobileSettings?.published && !waitlistOpening && !reschedule && !bookingLocation
    ? guestEligibleProviders.filter(({ userId }) => (!therapist || therapist.userId === userId) && mobileSettings.providerIds.includes(userId)).map(({ userId }) => userId) : []
  const mobileServices = guestPrimaries.flatMap(({ variants, roomMove }) => roomMove ? [] : variants)
    .filter((variant) => mobileSettings?.serviceVariantIds.includes(variant.id)
      && variant.providerIds.some((id) => mobileProviders.includes(id))
      && !serviceResourceRequirements(variant, practice.id).length).map(({ id }) => id)
  const credits = viewerUserId && !preview && !openingPath && !reschedule && !requiresCardReserve && !requiresDeposit
    ? await listAvailableBookingCredits(practice.id, viewerUserId, "APPOINTMENT") : []
  const creditMerchants = credits.length > 0 ? Object.fromEntries(await Promise.all(
    guestEligibleProviders.map(async ({ userId, merchant }) => [userId, (await bookingCreditMerchant(prisma, merchant))?.key]),
  )) : undefined
  const bookablePrimaryIds = new Set(guestPrimaries.flatMap(({ variants }) => variants.map(({ id }) => id)))
  const concurrentPackages = !therapist && !preview && !openingPath && !reschedule && !isAppointmentPilotPractice(practice.id)
  const bookingModel = {
    credits,
    creditMerchants,
    creditCancellationPolicy,
    practiceId: practice.id,
    initialService: waitlistOpening?.primaryServiceVariantId ?? rebookService,
    entryToken,
    initialLocationId: selectedLocation,
    initialProviderId: selectedProvider,
    rebookReturnPath,
    attendeeBooking: !preview && !openingPath && !reschedule && viewerUserId && !isAppointmentPilotPractice(practice.id)
      && policy.allowBookingForOthers && !policy.requireClientAccount && !restrictedEligibility
      ? {
        guestEmailEnabled: practice.bookingPolicy?.confirmationDelayMinutes != null || practice.bookingPolicy?.reminderLeadMinutes != null,
        accountRequiredProviderIds: publiclyBookableProviders.filter(({ requireClientAccount }) => requireClientAccount).map(({ userId }) => userId),
      } : undefined,
    appointmentNotices: practice.bookingPolicy?.confirmationDelayMinutes != null || practice.bookingPolicy?.reminderLeadMinutes != null
      ? { smsEnabled: hasWaitlistSmsDelivery() } : undefined,
    waitlistOpening,
    waitlistCategories,
    // Practitioner entry points stay anchored to the selected practitioner.
    ...(!therapist && !preview && !openingPath && !reschedule && !isAppointmentPilotPractice(practice.id)
      && { successiveVisit: { allowsTeam: policy.teamSequencingEnabled } }),
    practiceSlug: practice.slug,
    practiceName: practice.name,
    timeZone: practice.timezone,
    viewer: {
      isSignedIn: Boolean(viewerUserId),
    },
    policy: {
      approvalMode: (policy.approvalMode === "AUTO_CONFIRM" ? "AUTO_CONFIRM" : "MANUAL") as "AUTO_CONFIRM" | "MANUAL",
      anyProviderEnabled: policy.anyProviderEnabled,
      teamSequencingEnabled: policy.teamSequencingEnabled,
      prepaymentPolicyVersion: requiresCardReserve ? CARD_RESERVE_POLICY : requiresDeposit ? BOOKING_DEPOSIT_POLICY
        : requiresOnlinePayment ? FULL_PREPAYMENT_POLICY : undefined,
      depositPolicy: requiresDeposit ? bookingDepositPolicy(practice) : null,
      cardReserveTerms: requiresCardReserve ? practiceCardReserveTerms(practice) : undefined,
      waitlistFeeWaived: requiresCardReserve && Boolean(waitlistOpening) && practice.waiveWaitlistBookingFees,
      requireClientAccount: policy.requireClientAccount || restrictedEligibility,
    },
    primaryServices: guestPrimaries.map((service) => ({
      id: service.id,
      name: service.name,
      description: service.description,
      cancellationPolicy: service.cancellationPolicy,
      variants: service.variants.map((variant) => {
        // Keep the public picker aligned with the allocator's one shared item rule.
        const coupleProviders = service.couplesBooking
          ? guestProviderIds.filter((id) => isServiceProviderEligible(id, service.eligibleProviderIds, variant.eligibleProviderIds))
          : []
        const requirements = coupleProviders.length > 1 ? serviceResourceRequirements(variant, practice.id) : []
        return {
          id: variant.id,
          serviceName: service.name,
          name: variant.name,
          durationMinutes: variant.durationMinutes,
          priceCents: variant.priceCents,
          currency: variant.currency,
          providerIds: variant.providerIds,
          providerSpecific: variant.eligibleProviderIds.length > 0,
          couplesBooking: requirements.length === 1 && requirements[0].length > 0,
          ...(concurrentPackages && variant.concurrentPackageName && variant.concurrentPackageVariantIds.length
            && variant.concurrentPackageVariantIds.every((id) => bookablePrimaryIds.has(id))
            && { concurrentPackage: { name: variant.concurrentPackageName, serviceVariantIds: variant.concurrentPackageVariantIds } }),
        }
      }),
    })),
    addOnServices: addOnServices.map((service) => ({
      id: service.id,
      name: service.name,
      description: service.description,
      cancellationPolicy: service.cancellationPolicy,
      variants: service.variants.map((variant) => ({
        id: variant.id,
        serviceName: service.name,
        name: variant.name,
        durationMinutes: variant.durationMinutes,
        priceCents: variant.priceCents,
        currency: variant.currency,
        providerIds: variant.providerIds,
      })),
    })),
    providers: providerPreferences,
    locationLabel: practice.publicLocationLabel,
    ...(mobileProviders.length && mobileServices.length
      ? { mobileVisit: { providers: mobileProviders, services: mobileServices } } : {}),
    fixedLocations: (waitlistOpening ? openingLocation ? [openingLocation] : []
      : bookingLocation ? [bookingLocation] : practice.fixedLocations).map((location) => ({
      id: location.id, name: location.name, address: location.address, timezone: location.timezone,
      weeklyHours: fixedLocationHours(location.weeklyHours),
    })),
    merchants: Object.fromEntries(guestEligibleProviders.map(({ userId, merchant }) => [userId, {
      label: merchant.originalMerchantLabel, reviewKey: appointmentMerchantReviewKey(merchant),
      processor: merchant.originalSquareMerchantId ? "Square" as const : merchant.originalStripeMerchantId ? "Stripe" as const : undefined,
    }])),
    proximity: {
      enabled: policy.proximityNoticeEnabled && typeof practice.publicLatitude === "number" && typeof practice.publicLongitude === "number",
      label: practice.publicLocationLabel,
      latitude: practice.publicLatitude,
      longitude: practice.publicLongitude,
      radiusMiles: policy.proximityRadiusMiles,
    },
  }

  return (
    <BookingShell practiceName={pageName}>
      {!preview && viewerUserId && (
        <BookingShellSection>
          <nav aria-label="Manage appointments" className="flex flex-wrap gap-x-4 gap-y-2">
            <Link className="text-sm text-primary underline" href="/calendar/my-bookings">My bookings</Link>
            <Link className="text-sm text-primary underline" href="/appointment-waitlist">My waitlist entries</Link>
          </nav>
        </BookingShellSection>
      )}
      {!preview && viewerUserId && canStartAppointmentPilotPayment("buyer", viewerUserId, practice.id)
        && (stripeAppointmentCollectionEnabled() || process.env.ATMO_APPOINTMENT_SQUARE_ENABLED === "1") && (
        <BookingShellSection>
          <Link className="text-sm text-primary underline" href="/calendar/appointment-payments">Review my appointment payments</Link>
        </BookingShellSection>
      )}
      {preview ? (
        <BookingShellSection>
          <AppSurface title="Private booking preview" description="Browse the practice page and try choosing a time. This preview cannot submit appointments.">
            <Button asChild variant="outline">
              <Link href={`/calendar/booking?practice=${encodeURIComponent(practice.id)}&tab=public-page`}>Return to booking settings</Link>
            </Button>
          </AppSurface>
        </BookingShellSection>
      ) : null}
      {therapist ? (
        <BookingShellSection>
          <Link className="text-sm text-primary underline" href={publicBookingSelectionPath(legalPublicBookingPath(practice), { source })}>Book with {practice.name}</Link>
        </BookingShellSection>
      ) : listedProviders.length > 0 ? (
        <BookingShellSection>
          <nav aria-label="Practitioner booking pages" className="flex flex-wrap gap-x-4 gap-y-2">
            {listedProviders.flatMap((provider) => (
              preview || !provider.practitionerSlug
                ? <span className="text-sm" key={provider.userId}>{provider.label}</span>
                : practitionerPublicBookingLinks(mainSlug, provider.practitionerSlug, practice.fixedLocations).map(({ path, locationName }) => (
                  <Link className="text-sm text-primary underline" key={path} href={publicBookingSelectionPath(path, { source })}>
                    {locationName ? `${provider.label} · ${locationName}` : provider.label}
                  </Link>
                ))
            ))}
          </nav>
        </BookingShellSection>
      ) : null}
      {serviceEntryActions}
      {classSchedule}
      {waitlistOpening && openingPath && (
        <BookingShellSection>
          {!reschedule && (!viewerUserId || waitlistCandidates.length > 0) && (
            <AppSurface title="Move an existing booking">
              {viewerUserId ? (
                <ul className="space-y-2">
                  {waitlistCandidates.map((original) => (
                    <li key={original.id}>
                      <Link prefetch={false} className="text-sm text-primary underline"
                        href={`${openingPath}?reschedule=${encodeURIComponent(original.id)}`}>
                        Move {original.name} · {new Intl.DateTimeFormat(undefined, {
                          dateStyle: "medium", timeStyle: "short", timeZone: original.timeZone,
                        }).format(original.startsAt)}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <Link prefetch={false} className="text-sm text-primary underline" href={`${openingPath}?reschedule=guest`}>Move an existing booking</Link>
              )}
            </AppSurface>
          )}
          {reschedule && <Link prefetch={false} className="text-sm text-primary underline" href={openingPath}>Back to the opening</Link>}
          {waitlistOpening.expiresAt && <form action={declineWaitlistOpeningAction}>
            <input type="hidden" name="openingId" value={waitlistOpening.id} />
            <Button type="submit" variant="outline">Decline this offer</Button>
          </form>}
        </BookingShellSection>
      )}
      {guestPrimaries.length === 0 || providerPreferences.length === 0 ? (
        primaryServices.length > 0 && guestPrimaries.length === 0 && !viewerUserId ? (
          <BookingShellSection>
            <AccountRequiredCard bookingPath={accountReturnPath} />
          </BookingShellSection>
        ) : (
          <BookingShellSection>
            <AppSurface
              title="No online booking times available"
              description="The practice needs at least one active primary service, publicly bookable provider, and availability rule."
            />
          </BookingShellSection>
        )
      ) : reschedule ? (
        <BookingReplacementPicker key={reschedule} model={bookingModel} original={reschedule} />
      ) : (
        <BookingPicker
          key={waitlistOpening?.id ?? therapist?.userId ?? practice.id}
          model={bookingModel}
          waitlistSmsEnabled={hasWaitlistSmsDelivery()}
          previewOptionsAction={preview ? previewBookingSequenceOptions.bind(null, practice.id) : undefined}
        />
      )}
    </BookingShell>
  )
}

function ServiceCallLink({ name, phone }: { name: string; phone: string }) {
  return <Button asChild variant="outline" className="h-auto whitespace-normal text-left">
    <a href={`tel:${phone}`}>Call about {name}</a>
  </Button>
}

function BookingShell({ practiceName, locationName, children }: { practiceName: string; locationName?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-transparent pb-4 pt-2 sm:pb-6 sm:pt-3 lg:pb-8 lg:pt-4">
      <div className="space-y-5">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 lg:gap-x-6">
            <div id="public-booking-step-indicators" className="order-2 hidden w-full min-[760px]:block min-[900px]:order-1 min-[900px]:w-auto" />
            <div className="order-1 ml-auto min-w-0 max-w-full text-right min-[900px]:order-2 min-[900px]:flex-1 min-[900px]:basis-80">
              <p className="text-sm font-medium text-brand-orange">Online booking with</p>
              <h1 className="text-3xl font-semibold tracking-normal text-foreground">{practiceName}</h1>
              {locationName && <p className="text-sm text-muted-foreground">{locationName}</p>}
            </div>
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}

function BookingShellSection({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
      {children}
    </div>
  )
}

function UnavailableWaitlistOpening({ signInPath, bookingPath, guestOpeningId }: {
  signInPath?: string | null
  bookingPath?: string
  guestOpeningId?: string
}) {
  return (
    <BookingShell practiceName="Appointment waitlist">
      <BookingShellSection>
        <AppSurface title={guestOpeningId ? "Open your waitlist notice" : "This waitlist opening is unavailable."}>
          {signInPath && <Link className="text-sm text-primary underline" href={`/login?callbackUrl=${encodeURIComponent(signInPath)}`}>
            Sign in to open an account notice
          </Link>}
          {guestOpeningId && <WaitlistGuestVerification openingId={guestOpeningId} />}
          {bookingPath && <Link className="text-sm text-primary underline" href={bookingPath}>See other appointment times</Link>}
        </AppSurface>
      </BookingShellSection>
    </BookingShell>
  )
}

function CalendarUnavailableNotice() {
  return (
    <AppSurface
      title="Online booking is temporarily unavailable"
      description="Appointment requests are not available right now. Please try again later."
    />
  )
}

function AccountRequiredCard({ bookingPath, eligibilityRequirement }: { bookingPath: string; eligibilityRequirement?: string | null }) {
  const loginHref = `/login?callbackUrl=${encodeURIComponent(bookingPath)}`
  const registerHref = `/register?callbackUrl=${encodeURIComponent(bookingPath)}`

  return (
    <AppSurface
      title="Sign in to request an appointment"
      description={eligibilityRequirement
        ? `${eligibilityRequirement} Sign in to check eligibility.`
        : "This practice requires a free client account before booking. Accounts keep your contact details ready and make it easier to follow request status."}
      icon={<LockKeyhole className="h-5 w-5" aria-hidden="true" />}
      contentClassName="flex flex-row flex-wrap gap-2"
    >
        <Button asChild className="w-fit bg-primary hover:bg-brand-orange-glow">
          <Link href={registerHref}>Create free account</Link>
        </Button>
        <Button asChild variant="outline" className="w-fit">
          <Link href={loginHref}>Sign in</Link>
        </Button>
    </AppSurface>
  )
}
