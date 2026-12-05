import { saveBookingCreditCancellationPolicy } from "@/app/calendar/actions/booking-credit-policy"
import { MAX_CREDIT_CANCELLATION_HOURS, readCreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import { waitlistCategoryRankingLabels } from "@/lib/booking-waitlist-category-ranking"
import Link from "next/link"
import { CalendarCog, Clock, MapPin, SlidersHorizontal, UserRound } from "lucide-react"
import { getCurrentRscSession as getCurrentSession } from "@/lib/rsc-session"
import {
  saveBookingPolicyAction,
  saveProviderBookingPolicyAction,
  saveProviderCapacityRulesAction,
  savePublicBookingUrlAction,
} from "@/app/calendar/actions"
import { acceptPractitionerCardReservePolicy, acceptPractitionerPrepaymentPolicy, savePracticeBookingPaymentMode } from "@/app/calendar/actions/booking-prepayment"
import { bookingPaymentModeRouteAvailable, squareBookingDepositAvailable, squareBookingPolicyRoute, squarePractitionerPolicyKey } from "@/lib/practice-payments/square-booking-policy"
import { squareConfig, SQUARE_SETUP_PATH } from "@/lib/practice-payments/square-appointment-provider"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { manageSquareReception } from "@/app/calendar/actions/square-appointment"
import { practitionerCardReserveKey } from "@/lib/practice-payments/card-reserve-settings"
import { practiceCardReserveTerms } from "@/lib/practice-payments/booking-card-reserve"
import { bookingDepositPolicy } from "@/lib/practice-payments/booking-prepayment"
import { formatPaymentMoney } from "@/lib/practice-payments/domain"
import { practitionerPrepaymentKey, prepaymentDeadline, stripeBookingDepositAvailable } from "@/lib/practice-payments/booking-prepayment-service"
import { appointmentStripeCreationConfig, publicStripeBookingReady } from "@/lib/practice-payments/stripe-appointment-provider"
import { canAccessAppointmentPilotRecord, canStartAppointmentPilotPayment, canStartPublicStripeAppointmentPayment, isAppointmentPilotPractice } from "@/lib/practice-payments/pilot-access"
import { savePublicBookingRoster, setPublicBookingPublication, setPublicPracticeDiscovery } from "@/app/calendar/actions/booking-publication"
import { APPOINTMENT_NOTICE_MAX_MINUTES } from "@/lib/appointment-notice-preferences"
import { isPublicBookingProvider, normalizeBookingPolicy } from "@/lib/booking-policy"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { legalPublicBookingPath, publicBookingPathForPractice, publicBookingSelectionPath, therapistPublicBookingPath, US_STATE_OPTIONS } from "@/lib/public-booking-url"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { isServiceProviderEligible } from "@/lib/service-catalog"
import { AppSurface, appSurfaceClassName } from "@/components/ui/app-surface"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CalendarOperatorShell } from "../calendar-operator-shell"
import { allowsCalendarLocation, calendarAccessForMember, canChangeCalendarLocation } from "@/lib/calendar-location-permissions"
import { fixedLocationHours } from "@/lib/fixed-practice-locations"
import { MobileVisitSettings } from "./mobile-visit-settings"
import { FixedLocationSettings } from "./fixed-location-settings"
import { PublicServiceEntrySettings } from "./public-service-entry-settings"
import { publicServiceCanSchedule } from "@/lib/public-service-entry"
import { PublicBookingLinkCard } from "./public-booking-link-card"

const weekdays = [
  ["0", "Sunday"],
  ["1", "Monday"],
  ["2", "Tuesday"],
  ["3", "Wednesday"],
  ["4", "Thursday"],
  ["5", "Friday"],
  ["6", "Saturday"],
] as const

export default async function CalendarBookingSettingsPage({ searchParams }: {
  searchParams?: Promise<{ practice?: string; tab?: string; publication?: string; payment?: string; locationStatus?: string; mobileStatus?: string; creditCancellation?: string }>
}) {
  const session = await getCurrentSession()
  const query = await searchParams
  const requestedPractice = query?.practice

  if (!session?.user?.id) {
    return <BookingSettingsShell><Notice title="Sign in to manage booking" description="Online booking settings belong to a practice calendar." /></BookingSettingsShell>
  }

  if (!(await isCalendarDatabaseReady())) {
    return <BookingSettingsShell><Notice title="Calendar is temporarily unavailable" description="Booking settings are not available right now." /></BookingSettingsShell>
  }

  const membership = await prisma.practiceMembership.findFirst({
    where: { userId: session.user.id, role: { in: ["OWNER", "THERAPIST", "STAFF"] }, ...(requestedPractice ? { practiceId: requestedPractice } : {}) },
    include: { practice: true, practitionerSquareMerchant: true, practitionerMerchant: { include: { practice: { select: { name: true } } } } },
    orderBy: { createdAt: "asc" },
  })

  if (!membership || !canAccessAppointmentPilotRecord("owner", session.user.id, membership.practiceId)
    || (isAppointmentPilotPractice(membership.practiceId) && membership.role !== "OWNER")) {
    return <BookingSettingsShell><Notice title="No booking settings access" description="Create or join a practice calendar before managing online booking." /></BookingSettingsShell>
  }

  const practice = await prisma.practice.findUnique({
    where: { id: membership.practiceId },
    include: {
      bookingPolicy: true,
      mobileVisitSettings: membership.role === "OWNER",
      fixedLocations: membership.role !== "THERAPIST" ? { orderBy: { name: "asc" } } : false,
      squareMerchant: true,
      providerBookingPolicies: true,
      providerBookingCapacityRules: {
        orderBy: [{ providerUserId: "asc" }, { period: "desc" }, { dayOfWeek: "asc" }, { pressureLevel: "asc" }],
      },
      memberships: {
        where: { role: { in: ["OWNER", "THERAPIST"] } },
        include: { user: { select: { name: true, email: true, profile: { select: { therapistName: true } } } },
          practitionerSquareMerchant: squareBookingPolicyRoute },
        orderBy: { createdAt: "asc" },
      },
      serviceTypes: {
        where: { active: true },
        include: { roomMove: { select: { serviceTypeId: true } }, variants: { where: { active: true }, include: { _count: { select: { resourceRequirements: true, resourcePoolRequirements: true } } }, orderBy: [{ sortOrder: "asc" }, { durationMinutes: "asc" }] } },
        orderBy: { name: "asc" },
      },
    },
  })

  if (!practice) {
    return <BookingSettingsShell><Notice title="Practice not found" description="Choose a valid practice calendar." /></BookingSettingsShell>
  }

  const locationAccess = calendarAccessForMember(membership)
  const policy = normalizeBookingPolicy(practice.bookingPolicy)
  const creditCancellation = readCreditCancellationPolicy(practice.bookingPolicy?.creditCancellationPolicy)
  const merchant = membership.practitionerMerchant
  const routedSquare = membership.practitionerSquareMerchant
  const collectingBusiness = routedSquare?.sellerName ?? merchant?.practice.name
  const savedDeposit = bookingDepositPolicy(practice)
  const requiresDeposit = practice.bookingPaymentMode === "DEPOSIT"
  const depositTerms = requiresDeposit ? savedDeposit : null
  const prepaymentPolicyKey = (!requiresDeposit || depositTerms) && (routedSquare
    ? squarePractitionerPolicyKey(routedSquare, depositTerms ?? undefined)
    : merchant && practitionerPrepaymentKey(merchant, depositTerms ?? undefined))
  const acceptedPrepaymentKey = requiresDeposit ? membership.depositPolicyKey : membership.prepaymentPolicyKey
  const reserveTerms = practiceCardReserveTerms(practice)
  const reserveKey = practice.bookingPaymentMode === "CARD_TO_RESERVE" && (routedSquare
    ? squarePractitionerPolicyKey(routedSquare, reserveTerms) : merchant && practitionerCardReserveKey(merchant, reserveTerms))
  const pilotPayment = canStartAppointmentPilotPayment("owner", session.user.id, practice.id)
  const publicStripe = canStartPublicStripeAppointmentPayment(session.user.id, practice.id)
  const square = pilotPayment ? squareConfig() : null
  const holdConfigured = Boolean(prepaymentDeadline(new Date(Date.now() + 86_400_000)))
  const squareRoutes = practice.memberships.filter((member) => member.practitionerSquareMerchantId)
  const stripe = pilotPayment || publicStripe ? appointmentStripeCreationConfig() : null
  const stripeAvailable = Boolean(stripe && (pilotPayment || (holdConfigured && membership.role === "OWNER"
    && await publicStripeBookingReady(prisma, practice.id, stripe).catch(() => false))))
  const depositAvailable = membership.role === "OWNER" && holdConfigured
    && (await squareBookingDepositAvailable(prisma, practice.id, square)
      || (stripe && stripeAvailable && await stripeBookingDepositAvailable(prisma, practice.id, stripe.livemode, publicStripe)))
  const prepaymentAvailable = holdConfigured && (publicStripe ? depositAvailable
    : bookingPaymentModeRouteAvailable(practice.squareMerchant, squareRoutes, square, stripeAvailable, false))
  const cardReserveAvailable = holdConfigured && (publicStripe ? depositAvailable
    : bookingPaymentModeRouteAvailable(practice.squareMerchant, squareRoutes, square, stripeAvailable, true))
  const squareDefault = practice.squareMerchant?.useForNewAppointments
  const hasSquareRoutes = Boolean(squareDefault || squareRoutes.length)
  const published = practice.bookingPolicy?.enabled === true
  const privatePilot = isAppointmentPilotPractice(practice.id)
  const discoveryEnabled = practice.bookingPolicy?.discoveryEnabled === true
  const canManagePracticePolicy = membership.role === "OWNER" || membership.role === "STAFF"
  const canManagePublicBookingUrl = canManagePracticePolicy || (membership.role === "THERAPIST" && practice.memberships.length === 1)
  const providerPolicyByUserId = new Map(practice.providerBookingPolicies.map((row) => [row.providerUserId, row]))
  const legalBookingPath = legalPublicBookingPath(practice)
  const activeBookingPath = publicBookingPathForPractice(practice)
  // Owners can prepare a draft after saving its roster. Sharing still requires publication.
  const owner = membership.role === "OWNER"
  const publicBookingAccess = !privatePilot && Boolean(legalBookingPath)
    && (published || (owner && policy.publicRosterConfigured))
    && await hasPracticeClientScheduling(prisma, practice.id).catch(() => false)
  const canShareBooking = published && publicBookingAccess
  const canManageServiceActions = owner && publicBookingAccess
  // Both destinations open the practice-wide picker, including bookings without a fixed location.
  const canShareSocialBooking = canShareBooking && canManagePracticePolicy
    && locationAccess.view.allLocations && locationAccess.change.allLocations && canChangeCalendarLocation(locationAccess, null)
  const publicServiceOffers = canManageServiceActions || canShareSocialBooking ? practice.serviceTypes.flatMap((service) => {
    if (!service.clientVisible || service.bookingRole !== "PRIMARY") return []
    const offers = service.variants.filter((variant) => variant.clientVisible && practice.memberships.some(({ userId }) =>
      isPublicBookingProvider(policy.publicRosterConfigured, providerPolicyByUserId.get(userId))
      && isServiceProviderEligible(userId, service.eligibleProviderIds, variant.eligibleProviderIds),
    ))
    return offers.length ? [{ service, offers }] : []
  }) : []
  const socialServiceLinks = canShareSocialBooking ? publicServiceOffers.flatMap(({ service, offers }) => {
    if (!publicServiceCanSchedule(service.publicEntryAction, policy.approvalMode)) return []
    return offers.map((variant) => {
      const label = variant.name === service.name ? service.name : `${service.name} · ${variant.name}`
      return {
        path: publicBookingSelectionPath(activeBookingPath, { service: variant.id, source: "social" }),
        label: `${label} · ${variant.durationMinutes} min`,
      }
    })
  }) : []
  const socialBookingLinks = socialServiceLinks.length ? {
    practicePath: publicBookingSelectionPath(activeBookingPath, { source: "social" }),
    serviceLinks: socialServiceLinks,
  } : undefined
  const practitionerShares = canShareBooking && policy.staffVisibility === "PUBLIC_LABELS"
    ? practice.memberships.flatMap((provider) => {
      if (!canManagePracticePolicy && provider.userId !== session.user.id) return []
      const providerPolicy = providerPolicyByUserId.get(provider.userId)
      const slug = providerPolicy?.practitionerSlug
      if (!slug || !isPublicBookingProvider(policy.publicRosterConfigured, providerPolicy)) return []
      return [{
        path: therapistPublicBookingPath(practice.slug, slug),
        name: providerPolicy.displayLabel || provider.user.profile?.therapistName || provider.user.name || "Practitioner",
      }]
    })
    : []
  const publicationMessages = {
    saved: "Public page settings saved.",
    published: "Booking page published.",
    draft: "Booking page returned to draft.",
    "needs-service": "Add an active, client-visible primary service and duration before publishing.",
    "needs-time": "A listed practitioner needs an available appointment time or an eligible Call service before you can publish.",
    "needs-roster": "Save the public roster before publishing.",
    "scheduling-unavailable": "This practice needs active client scheduling access before publishing.",
    "discovery-enabled": "Practice discovery enabled.",
    "discovery-disabled": "Practice removed from discovery.",
    "service-action-saved": "Public service action saved.",
    "service-action-phone": "Enter an international practice phone number starting with +.",
    "service-action-approval": "Set the booking policy to manual approval before publishing a Request action.",
    "service-action-unavailable": "Service actions require an active public primary service with a publicly bookable practitioner.",
    "discovery-unavailable": "Discovery requires a published booking page, scheduling access, and a primary service with a publicly bookable practitioner.",
  }
  const publicationMessage = Object.entries(publicationMessages).find(([status]) => status === query?.publication)?.[1]

  return (
    <BookingSettingsShell>
      <Card className={appSurfaceClassName}>
        <CardHeader className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge variant="secondary">Online booking</Badge>
              <Badge variant="outline">{practice.timezone}</Badge>
            </div>
            <CardTitle className="flex items-center gap-2 text-2xl">
              <CalendarCog className="size-6 text-brand-orange" />
              Booking settings
            </CardTitle>
            <CardDescription>Approval mode, public links, provider rules, capacity, and service-role guidance.</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link href={`/calendar/services?practice=${encodeURIComponent(practice.id)}`}>Services</Link></Button>
            <Button asChild variant="outline"><Link href={`/calendar?practice=${encodeURIComponent(practice.id)}`}>Calendar</Link></Button>
          </div>
        </CardHeader>
      </Card>

      {membership.role === "OWNER" && <Link className="w-fit text-sm text-primary underline"
        href={`/calendar/booking/credits?practice=${encodeURIComponent(practice.id)}`}>Passes, packages and gift credit</Link>}
      <Tabs defaultValue={query?.tab === "public-page" ? "public-page" : query?.tab === "locations" && canManagePracticePolicy ? "locations" : "booking-rules"} className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="booking-rules">Booking rules</TabsTrigger>
          <TabsTrigger value="public-page">Public page</TabsTrigger>
          {canManagePracticePolicy && <TabsTrigger value="locations">Locations</TabsTrigger>}
          <TabsTrigger value="providers">Providers</TabsTrigger>
          <TabsTrigger value="capacity">Capacity</TabsTrigger>
          <TabsTrigger value="service-roles">Service roles</TabsTrigger>
        </TabsList>

        <TabsContent value="booking-rules" className="space-y-4">
          {membership.role === "OWNER" && <Card className={appSurfaceClassName}>
            <CardHeader>
              <CardTitle><h2>Credit after cancellation</h2></CardTitle>
              <CardDescription>Set when to return a pass, package unit, or gift credit for future bookings.</CardDescription>
            </CardHeader>
            <CardContent>
              <form action={saveBookingCreditCancellationPolicy} className="space-y-3">
                <input type="hidden" name="practiceId" value={practice.id} />
                <div className="max-w-sm space-y-2">
                  <Label htmlFor="creditCancellationHours">Notice for ordinary cancellation (hours)</Label>
                  <Input id="creditCancellationHours" name="cancellationHours" type="number" min="0" max={MAX_CREDIT_CANCELLATION_HOURS}
                    required defaultValue={creditCancellation?.cancellationHours ?? 24} />
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox name="restoreOrdinary" defaultChecked={creditCancellation?.ordinary ?? false} />
                    Restore after ordinary cancellation
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox name="restoreLate" defaultChecked={creditCancellation?.late ?? false} />
                    Restore after late cancellation
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox name="restoreNoShow" defaultChecked={creditCancellation?.noShow ?? false} />
                    Restore after no-show
                  </label>
                </div>
                <Button type="submit">Save credit cancellation policy</Button>
                {query?.creditCancellation === "saved" && <p role="status">Credit cancellation policy saved.</p>}
                {query?.creditCancellation === "invalid" && <p role="alert">Enter a whole number from 0 to {MAX_CREDIT_CANCELLATION_HOURS}.</p>}
              </form>
            </CardContent>
          </Card>}
          {(membership.role === "OWNER" || prepaymentPolicyKey) && (
            <Card className={appSurfaceClassName}>
              <CardHeader>
                <CardTitle>Booking payment</CardTitle>
                <CardDescription>Full prepayment and deposits confirm an appointment after the collecting business verifies payment. Manual requests open payment after approval.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {membership.role === "OWNER" && query?.payment === "square-routes" &&
                  <p role="status">The collecting business is unavailable for this payment policy. Review its payment settings.</p>}
                {membership.role === "OWNER" && query?.payment === "deposit-terms" &&
                  <p role="status">Enter a fixed deposit of at least $0.50 or a percentage from 0.01 to 99.99.</p>}
                {membership.role === "OWNER" && query?.payment === "square-route-cleared" && <p role="status">Square routing was removed for future bookings.</p>}
                {membership.role === "OWNER" && query?.payment === "square-route-unavailable" && <p role="status">The Square route could not be removed. Review the current routes below.</p>}
                {membership.role === "OWNER" && hasSquareRoutes && <section className="space-y-2">
                  <p>Square collects bookings assigned to the destinations below.</p>
                  <Link className="block underline" href={calendarPracticeHref(SQUARE_SETUP_PATH, practice.id)}>Review Square setup</Link>
                  {squareDefault && <form action={manageSquareReception}>
                    <input type="hidden" name="practiceId" value={practice.id} />
                    <input type="hidden" name="returnTo" value="booking" />
                    <Button type="submit" variant="outline" name="operation" value="clear-default">Stop using Square for new appointments</Button>
                  </form>}
                  {squareRoutes.map((member) => <form key={member.id} action={manageSquareReception}>
                    <input type="hidden" name="practiceId" value={practice.id} />
                    <input type="hidden" name="membershipId" value={member.id} />
                    <input type="hidden" name="returnTo" value="booking" />
                    <Button type="submit" variant="outline" name="operation" value="reset">Remove the Square route for {member.user.name || member.user.email}</Button>
                  </form>)}
                </section>}
                {membership.role === "OWNER" && <form action={savePracticeBookingPaymentMode} className="space-y-3">
                  <input type="hidden" name="practiceId" value={practice.id} />
                  <Label htmlFor="booking-payment-mode">Payment required when booking</Label>
                  <select id="booking-payment-mode" name="bookingPaymentMode" defaultValue={practice.bookingPaymentMode ?? "PAY_AT_APPOINTMENT"} className="block rounded-md border bg-background p-2">
                    <option value="PAY_AT_APPOINTMENT">Pay at the appointment</option>
                    <option value="FULL_PREPAYMENT" disabled={!prepaymentAvailable && practice.bookingPaymentMode !== "FULL_PREPAYMENT"}>Full prepayment</option>
                    <option value="DEPOSIT" disabled={!depositAvailable && !requiresDeposit}>Deposit</option>
                    <option value="CARD_TO_RESERVE" disabled={!cardReserveAvailable && practice.bookingPaymentMode !== "CARD_TO_RESERVE"}>Card to reserve</option>
                  </select>
                  {squareRoutes.length > 0 && <p className="text-sm text-muted-foreground">Practitioner-routed bookings require a ready collecting business and that practitioner’s acceptance of the policy.</p>}
                  {(depositAvailable || requiresDeposit) && <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Stripe deposit terms</legend>
                    <p className="text-sm text-muted-foreground">Clients pay the deposit to confirm and pay the remaining balance at the appointment. The deposit must be at least $0.50 and less than the booking total.</p>
                    <Label htmlFor="booking-deposit-kind">Deposit type</Label>
                    <select id="booking-deposit-kind" name="depositKind" className="block rounded-md border bg-background p-2"
                      defaultValue={savedDeposit?.kind ?? "fixed"}>
                      <option value="fixed">Fixed amount in USD</option>
                      <option value="percent">Percentage</option>
                    </select>
                    <Label htmlFor="booking-deposit-value">Deposit value</Label>
                    <input id="booking-deposit-value" name="depositValue" inputMode="decimal" className="block rounded-md border bg-background p-2"
                      defaultValue={savedDeposit ? (savedDeposit.value / 100).toFixed(2) : ""} />
                  </fieldset>}
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Card to reserve terms</legend>
                    <p className="text-sm text-muted-foreground">Set all three values when choosing Card to reserve. The fee is capped at each appointment price.</p>
                    <Label htmlFor="card-reserve-fee">Maximum fee in US dollars</Label>
                    <input className="block rounded-md border bg-background p-2" id="card-reserve-fee" name="cardReserveFee" inputMode="decimal"
                      defaultValue={reserveTerms.feeCents == null ? "" : (reserveTerms.feeCents / 100).toFixed(2)} />
                    <Label htmlFor="card-reserve-notice">Cancellation notice in hours</Label>
                    <input className="block rounded-md border bg-background p-2" id="card-reserve-notice" name="cardReserveCancelHours" type="number"
                      min="0" max="720" defaultValue={reserveTerms.cancelHours ?? ""} />
                    <Label htmlFor="card-reserve-grace">No-show grace in minutes</Label>
                    <input className="block rounded-md border bg-background p-2" id="card-reserve-grace" name="cardReserveGraceMinutes" type="number"
                      min="0" max="1440" defaultValue={reserveTerms.graceMinutes ?? ""} />
                    <label className="flex items-start gap-2">
                      <input className="mt-1" type="checkbox" name="waiveWaitlistBookingFees" defaultChecked={practice.waiveWaitlistBookingFees} />
                      <span>Waive late cancellation and no-show fees for bookings claimed through a waitlist opening.</span>
                    </label>
                    <p className="text-sm text-muted-foreground">This applies to future waitlist claims. Clients still save a card to confirm.</p>
                  </fieldset>
                  {!prepaymentAvailable && <p className="text-sm text-muted-foreground">Full prepayment is unavailable until online payment and its hold are configured.</p>}
                  <Button type="submit">Save payment policy</Button>
                </form>}
                {collectingBusiness && prepaymentPolicyKey && <form action={acceptPractitionerPrepaymentPolicy} className="space-y-3">
                  <input type="hidden" name="practiceId" value={practice.id} />
                  <input type="hidden" name="policyKey" value={prepaymentPolicyKey} />
                  {requiresDeposit && savedDeposit
                    ? <p className="text-sm">For bookings paid to {collectingBusiness}, I agree to collect a deposit of {savedDeposit.kind === "fixed"
                      ? formatPaymentMoney(savedDeposit.value) : `${savedDeposit.value / 100}%`} before confirmation.</p>
                    : <p className="text-sm">For bookings paid to {collectingBusiness}, I agree to collect the full appointment price before confirmation when this practice requires prepayment.</p>}
                  {acceptedPrepaymentKey === prepaymentPolicyKey
                    ? <p role="status">{requiresDeposit ? "Deposit" : "Prepayment"} policy accepted.</p>
                    : <Button type="submit">Accept {requiresDeposit ? "deposit" : "prepayment"} policy</Button>}
                </form>}
                {collectingBusiness && reserveKey && <form action={acceptPractitionerCardReservePolicy} className="space-y-3">
                  <input type="hidden" name="practiceId" value={practice.id} />
                  <input type="hidden" name="policyKey" value={reserveKey} />
                  <p className="text-sm">For bookings under {collectingBusiness}, I accept a fee of up to {formatPaymentMoney(reserveTerms.feeCents)},
                    with {reserveTerms.cancelHours} hours of cancellation notice and {reserveTerms.graceMinutes} minutes of no-show grace.</p>
                  {membership.cardReservePolicyKey === reserveKey
                    ? <p role="status">Card reserve policy accepted.</p>
                    : <Button type="submit">Accept card reserve policy</Button>}
                </form>}
              </CardContent>
            </Card>
          )}
          {canManagePracticePolicy ? (
            <Card className={appSurfaceClassName}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <SlidersHorizontal className="size-5 text-brand-orange" />
                  Practice booking policy
                </CardTitle>
                <CardDescription>These defaults control public booking before provider-specific rules are applied.</CardDescription>
              </CardHeader>
              <CardContent>
                <form action={saveBookingPolicyAction} className="grid gap-4">
                  <input type="hidden" name="practiceId" value={practice.id} />
                  <div className="grid gap-4 md:grid-cols-3">
                    <label className="flex items-center gap-2 rounded-md border border-border/70 bg-background/60 p-3 text-sm">
                      <Checkbox name="requireClientAccount" defaultChecked={policy.requireClientAccount} />
                      <span>Require client accounts</span>
                    </label>
                    <label className="flex items-center gap-2 rounded-md border border-border/70 bg-background/60 p-3 text-sm">
                      <Checkbox name="allowBookingForOthers" defaultChecked={policy.allowBookingForOthers} />
                      <span>Allow booking for guests and dependents</span>
                    </label>
                    <p className="self-center text-sm text-muted-foreground">
                      The purchaser signs in. Guest email requires a confirmation or reminder time below.
                    </p>
                    <div className="space-y-2">
                      <Label htmlFor="clientEligibility">Online appointment eligibility</Label>
                      <select id="clientEligibility" name="clientEligibility" defaultValue={policy.clientEligibility}
                        aria-describedby="client-eligibility-help" className="w-full rounded-md border bg-background p-2 text-sm">
                        <option value="ANY_CLIENT">New and returning clients</option>
                        <option value="NEW_CLIENTS">New clients only</option>
                        <option value="RETURNING_CLIENTS">Returning clients only</option>
                      </select>
                      <p id="client-eligibility-help" className="text-sm text-muted-foreground">
                        Restricted booking checks the client&apos;s past visits. For appointments on behalf of someone else, clients can contact the practice.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label>Approval mode</Label>
                      <Select name="approvalMode" defaultValue={policy.approvalMode}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="MANUAL">Manual approval</SelectItem>
                          <SelectItem value="AUTO_CONFIRM">Auto-confirm</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Staff visibility</Label>
                      <Select name="staffVisibility" defaultValue={policy.staffVisibility}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="PUBLIC_LABELS">Show public labels</SelectItem>
                          <SelectItem value="HIDE_STAFF">Hide staff names</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="minNoticeMinutes">Minimum notice minutes</Label>
                      <Input id="minNoticeMinutes" name="minNoticeMinutes" type="number" min="0" defaultValue={policy.minNoticeMinutes} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="maxAdvanceDays">Max advance days</Label>
                      <Input id="maxAdvanceDays" name="maxAdvanceDays" type="number" min="1" defaultValue={policy.maxAdvanceDays} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="dailyAppointmentLimit">Practice daily appointment limit</Label>
                      <Input id="dailyAppointmentLimit" name="dailyAppointmentLimit" type="number" min="1" defaultValue={policy.dailyAppointmentLimit ?? ""} placeholder="No limit" />
                    </div>
                  </div>

                  <div className="grid gap-3 md:grid-cols-3">
                    <label className="flex items-center gap-2 rounded-md border border-border/70 bg-background/60 p-3 text-sm">
                      <Checkbox name="anyProviderEnabled" defaultChecked={policy.anyProviderEnabled} />
                      <span>Offer any-available provider</span>
                    </label>
                    <label className="flex items-center gap-2 rounded-md border border-border/70 bg-background/60 p-3 text-sm">
                      <Checkbox name="teamSequencingEnabled" defaultChecked={policy.teamSequencingEnabled} />
                      <span>Allow team sequences</span>
                    </label>
                    <label className="flex items-center gap-2 rounded-md border border-border/70 bg-background/60 p-3 text-sm">
                      <Checkbox name="dualTimezoneDisplay" defaultChecked={policy.dualTimezoneDisplay} />
                      <span>Show client-local time helper</span>
                    </label>
                  </div>

                  <Separator />
                  <fieldset className="grid gap-3 sm:grid-cols-2" aria-describedby="appointment-notice-help">
                    <legend className="mb-2 font-medium">Appointment messages</legend>
                    <div className="space-y-2">
                      <Label htmlFor="confirmationDelayMinutes">Confirmation delay (minutes)</Label>
                      <Input id="confirmationDelayMinutes" name="confirmationDelayMinutes" type="number" min="0"
                        max={APPOINTMENT_NOTICE_MAX_MINUTES} defaultValue={practice.bookingPolicy?.confirmationDelayMinutes ?? ""} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="reminderLeadMinutes">Reminder before arrival (minutes)</Label>
                      <Input id="reminderLeadMinutes" name="reminderLeadMinutes" type="number" min="1"
                        max={APPOINTMENT_NOTICE_MAX_MINUTES} defaultValue={practice.bookingPolicy?.reminderLeadMinutes ?? ""} />
                    </div>
                    <p id="appointment-notice-help" className="text-sm text-muted-foreground sm:col-span-2">
                      Leave a field blank to turn that message off. Use 0 to send a confirmation as soon as a booking is confirmed.
                      Clients choose how to receive messages.
                    </p>
                  </fieldset>
                  <Separator />
                  <fieldset className="grid gap-3 sm:grid-cols-2">
                    <legend className="mb-2 font-medium">Appointment waitlist</legend>
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="waitlistMinNoticeMinutes">Waitlist minimum notice (minutes)</Label>
                      <Input id="waitlistMinNoticeMinutes" name="waitlistMinNoticeMinutes" type="number" min="0" max="525600"
                        defaultValue={policy.waitlistMinNoticeMinutes ?? ""} aria-describedby="waitlist-notice-help" />
                      <p id="waitlist-notice-help" className="text-sm text-muted-foreground">
                        Leave blank to use the normal booking notice. A shorter notice still allows 15 minutes for manual
                        approval and the required time for card setup or payment before appointment preparation begins.
                      </p>
                    </div>
                    {membership.role === "OWNER" && <div className="space-y-2">
                      <Label htmlFor="waitlistReleaseMode">Opening release mode</Label>
                      <select id="waitlistReleaseMode" name="waitlistReleaseMode" defaultValue={policy.waitlistReleaseMode}
                        className="block w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                        <option value="FIRST_COME">First-come alerts</option>
                        <option value="TIMED">Timed offers</option>
                        <option value="STAFF_ONLY">Staff-led only</option>
                      </select>
                    </div>}
                    <div className="space-y-2">
                      <Label htmlFor="waitlistOfferMinutes">Timed offer minutes</Label>
                      <Input id="waitlistOfferMinutes" name="waitlistOfferMinutes" type="number" min="1" max="120" required
                        defaultValue={policy.waitlistOfferMinutes} />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="waitlistTimedPriority">Timed offer priority</Label>
                      <select id="waitlistTimedPriority" name="waitlistTimedPriority"
                        defaultValue={practice.bookingPolicy?.waitlistTimedPriority ?? "LONGEST_WAITING"}
                        className="block w-full rounded-md border border-input bg-background px-3 py-2 text-sm sm:max-w-sm">
                        <option value="LONGEST_WAITING">Longest waiting</option>
                        <option value="HIGHEST_SERVICE_PRICE">Highest service price</option>
                      </select>
                      <p className="text-sm text-muted-foreground">Price priority uses the primary service price. Equal prices, missing prices, or different currencies use longest waiting.</p>
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="waitlistCategoryRanking">Category-only waitlist requests</Label>
                      <select id="waitlistCategoryRanking" name="waitlistCategoryRanking"
                        defaultValue={practice.bookingPolicy?.waitlistCategoryRanking ?? ""}
                        className="block w-full rounded-md border border-input bg-background px-3 py-2 text-sm sm:max-w-sm">
                        <option value="">Off</option>
                        {Object.entries(waitlistCategoryRankingLabels).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                      <p className="text-sm text-muted-foreground">
                        Rank eligible services within a client’s category. Ties, missing prices, and different currencies use the client’s preferences and earliest time.
                      </p>
                    </div>
                  </fieldset>
                  <Separator />
                  <fieldset className="space-y-2">
                    <legend className="mb-2 font-medium">Class waitlists</legend>
                    <input type="hidden" name="classWaitlistSettings" value="present" />
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="classWaitlistEnabled" defaultChecked={practice.bookingPolicy?.classWaitlistEnabled}
                        className="h-4 w-4 shrink-0 accent-primary" />
                      <span>Enable class waitlists</span>
                    </label>
                    <p className="text-sm text-muted-foreground">
                      Enable a waitlist from each eligible class roster. Signed-in clients can join a full class and return to the booking page to accept an opening.
                    </p>
                  </fieldset>
                  <Separator />
                  <div className="grid gap-4 md:grid-cols-4">
                    <div className="space-y-2 md:col-span-2">
                      <Label htmlFor="publicLocationLabel">Public location label</Label>
                      <Input id="publicLocationLabel" name="publicLocationLabel" defaultValue={practice.publicLocationLabel ?? ""} placeholder="Downtown Columbus studio" />
                      <p className="text-sm text-muted-foreground">This label is used for bookings without a fixed location. Propose venue changes for existing bookings in <Link className="underline" href={`/calendar/handoffs?practice=${encodeURIComponent(practice.id)}`}>Appointment handoffs</Link>.</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="publicLatitude">Latitude</Label>
                      <Input id="publicLatitude" name="publicLatitude" type="number" step="0.000001" defaultValue={practice.publicLatitude ?? ""} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="publicLongitude">Longitude</Label>
                      <Input id="publicLongitude" name="publicLongitude" type="number" step="0.000001" defaultValue={practice.publicLongitude ?? ""} />
                    </div>
                    <label className="flex items-center gap-2 rounded-md border border-border/70 bg-background/60 p-3 text-sm md:col-span-2">
                      <Checkbox name="proximityNoticeEnabled" defaultChecked={policy.proximityNoticeEnabled} />
                      <span>Offer optional distance notice</span>
                    </label>
                    <div className="space-y-2">
                      <Label htmlFor="proximityRadiusMiles">Distance notice miles</Label>
                      <Input id="proximityRadiusMiles" name="proximityRadiusMiles" type="number" min="1" defaultValue={policy.proximityRadiusMiles} />
                    </div>
                  </div>

                  <Button type="submit" className="bg-primary hover:bg-brand-orange-glow">Save booking policy</Button>
                </form>
              </CardContent>
            </Card>
          ) : (
            <Notice title="Provider settings only" description="Therapists can manage their own public label, account requirement, rest gap, and capacity rules. Owners and staff manage practice-wide policy." />
          )}
        </TabsContent>

        {canManagePracticePolicy && <TabsContent value="locations" className="space-y-4">
          <FixedLocationSettings practiceId={practice.id} timezone={practice.timezone} status={query?.locationStatus}
            canAdd={locationAccess.view.allLocations && locationAccess.change.allLocations}
            locations={(practice.fixedLocations ?? []).filter(({ id }) => allowsCalendarLocation(locationAccess.view, id))
              .map((row) => ({ ...row, weeklyHours: fixedLocationHours(row.weeklyHours), canEdit: canChangeCalendarLocation(locationAccess, row.id) }))} />
          {membership.role === "OWNER" && <MobileVisitSettings practiceId={practice.id} timezone={practice.timezone}
            settings={practice.mobileVisitSettings} status={query?.mobileStatus}
            providers={practice.memberships.map(({ userId, user }) => ({ id: userId, label: user.name ?? user.email ?? "Provider" }))}
            services={practice.serviceTypes.filter(({ clientVisible, bookingRole, roomMove }) => clientVisible && bookingRole === "PRIMARY" && !roomMove)
              .flatMap(({ name, variants }) => variants.filter(({ clientVisible, _count }) => clientVisible && !_count.resourceRequirements && !_count.resourcePoolRequirements)
                .map((variant) => ({ id: variant.id, label: `${name} · ${variant.name}` })))} />}
        </TabsContent>}

        <TabsContent value="public-page" className="space-y-4">
          {publicationMessage ? <p role="status" className="text-sm">{publicationMessage}</p> : null}
          {membership.role === "OWNER" ? (
            <AppSurface
              title={privatePilot ? "Private booking pilot" : published ? "Booking page is published" : "Booking page draft"}
              description={privatePilot ? "The approved buyer can use the booking link after signing in." : "Publish when a listed practitioner has an available appointment time or an eligible Call service."}
              contentClassName="gap-4"
            >
              <form action={savePublicBookingRoster} className="grid gap-4">
                <input type="hidden" name="practiceId" value={practice.id} />
                <div className="grid gap-2">
                  <Label htmlFor="public-practice-name">Practice display name</Label>
                  <Input id="public-practice-name" name="name" defaultValue={practice.name} maxLength={120} required />
                </div>
                <fieldset className="grid gap-2">
                  <legend className="mb-2 text-sm font-medium">Public roster</legend>
                  {practice.memberships.map((provider) => {
                    const providerPolicy = providerPolicyByUserId.get(provider.userId)
                    const selected = isPublicBookingProvider(policy.publicRosterConfigured, providerPolicy)
                    const practitionerSlug = providerPolicy?.practitionerSlug
                    const label = providerPolicy?.displayLabel || provider.user.profile?.therapistName || provider.user.name || "Practitioner"
                    return (
                      <div key={provider.userId} className="flex flex-wrap items-center gap-3 rounded-md border border-border/70 p-3">
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" name="providerUserIds" value={provider.userId} defaultChecked={selected} className="size-4 accent-primary" />
                          {label}
                        </label>
                        {canShareBooking && selected && practitionerSlug && policy.staffVisibility === "PUBLIC_LABELS" ? (
                          <Link className="text-sm text-primary underline" href={therapistPublicBookingPath(practice.slug, practitionerSlug)}>
                            Open {label}&apos;s booking page
                          </Link>
                        ) : null}
                      </div>
                    )
                  })}
                </fieldset>
                <Button type="submit" variant="outline" className="w-fit">Save public page settings</Button>
              </form>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <Link href={`/calendar/booking/preview?practice=${encodeURIComponent(practice.id)}`}>Preview booking page</Link>
                </Button>
                {(published || !privatePilot) && <form action={setPublicBookingPublication}>
                  <input type="hidden" name="practiceId" value={practice.id} />
                  <input type="hidden" name="publish" value={published ? "no" : "yes"} />
                  <Button type="submit">{published ? "Unpublish booking page" : "Publish booking page"}</Button>
                </form>}
                {privatePilot && <Button asChild variant="outline"><Link href={activeBookingPath}>Approved buyer booking link</Link></Button>}
              </div>
            </AppSurface>
          ) : null}
          {membership.role === "OWNER" && !privatePilot && (
            <AppSurface
              title="Practice discovery"
              description="List your practice name, public location label, and bookable services in Find a practice."
            >
              <p className="text-sm text-muted-foreground">
                {discoveryEnabled ? "Discovery is enabled while your booking page and services are eligible." : "Discovery is off."}
              </p>
              <div className="flex flex-wrap gap-2">
                <form action={setPublicPracticeDiscovery}>
                  <input type="hidden" name="practiceId" value={practice.id} />
                  <input type="hidden" name="discover" value={discoveryEnabled ? "no" : "yes"} />
                  <Button type="submit" variant="outline" disabled={!discoveryEnabled && !canShareBooking}>
                    {discoveryEnabled ? "Remove from discovery" : "List in discovery"}
                  </Button>
                </form>
                <Button asChild variant="link">
                  <Link prefetch={false} href="/find-a-practice">Find a practice</Link>
                </Button>
              </div>
            </AppSurface>
          )}
          {canManageServiceActions && publicServiceOffers.length > 0 && (
            <PublicServiceEntrySettings practiceId={practice.id} manualApproval={policy.approvalMode === "MANUAL"}
              services={publicServiceOffers.map(({ service }) => service)} />
          )}
          {canShareBooking && <PublicBookingLinkCard key={activeBookingPath} name={practice.name} legalPath={legalBookingPath}
            activePath={activeBookingPath} socialBookingLinks={socialBookingLinks} />}
          {practitionerShares.map(({ name, path }) => <PublicBookingLinkCard key={path} name={name} activePath={path} practitioner />)}
          {canManagePublicBookingUrl ? (
            <Card className={appSurfaceClassName}>
              <CardHeader>
                <CardTitle>Branded booking URL</CardTitle>
                <CardDescription>Set an optional state-prefixed URL. Leave both fields empty to use only the legal-name URL.</CardDescription>
              </CardHeader>
              <CardContent>
                <form action={savePublicBookingUrlAction} className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] md:items-end">
                  <input type="hidden" name="practiceId" value={practice.id} />
                  <div className="space-y-2">
                    <Label htmlFor="publicBookingStateSlug">State</Label>
                    <select
                      id="publicBookingStateSlug"
                      name="publicBookingStateSlug"
                      defaultValue={practice.publicBookingStateSlug ?? ""}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
                    >
                      <option value="">No branded state</option>
                      {US_STATE_OPTIONS.map(([slug, label]) => (
                        <option key={slug} value={slug}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="publicBookingSlug">URL name</Label>
                    <Input id="publicBookingSlug" name="publicBookingSlug" defaultValue={practice.publicBookingSlug ?? ""} placeholder="massagewithderrick" />
                  </div>
                  <Button type="submit" className="bg-primary hover:bg-brand-orange-glow">Save URL</Button>
                </form>
              </CardContent>
            </Card>
          ) : (
            <Notice title="Public URL is read-only" description="Ask a practice owner or staff member to change the branded booking URL." />
          )}
        </TabsContent>

        <TabsContent value="providers" className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-2">
            {practice.memberships.map((provider) => {
              const providerPolicy = providerPolicyByUserId.get(provider.userId)
              const canManageProvider = membership.role !== "THERAPIST" || provider.userId === session.user.id
              const displayName = provider.user.name ?? provider.user.email ?? "Provider"

              return (
                <Card key={provider.userId} className={appSurfaceClassName}>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <UserRound className="size-5 text-brand-orange" />
                      {displayName}
                    </CardTitle>
                    <CardDescription>Public visibility, labels, rest gaps, account requirements, and appointment limits.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form action={saveProviderBookingPolicyAction} className="grid gap-3">
                      <input type="hidden" name="practiceId" value={practice.id} />
                      <input type="hidden" name="providerUserId" value={provider.userId} />
                      <div className="grid gap-3 md:grid-cols-2">
                        <label className="flex items-center gap-2 rounded-md border border-border/70 bg-background/60 p-3 text-sm">
                          <Checkbox name="requireClientAccount" defaultChecked={providerPolicy?.requireClientAccount ?? false} disabled={!canManageProvider} />
                          <span>Require client accounts</span>
                        </label>
                        <div className="space-y-2">
                          <Label>Public label</Label>
                          <Input name="displayLabel" defaultValue={providerPolicy?.displayLabel ?? ""} placeholder={displayName} disabled={!canManageProvider} />
                        </div>
                        <div className="space-y-2">
                          <Label>Rest minutes between sessions</Label>
                          <Input name="minRestMinutes" type="number" min="0" defaultValue={providerPolicy?.minRestMinutes ?? 0} disabled={!canManageProvider} />
                        </div>
                        <div className="space-y-2">
                          <Label>Daily appointment limit</Label>
                          <Input name="dailyAppointmentLimit" type="number" min="1" defaultValue={providerPolicy?.dailyAppointmentLimit ?? ""} placeholder="No limit" disabled={!canManageProvider} />
                        </div>
                        <div className="space-y-2">
                          <Label>Weekly appointment limit</Label>
                          <Input name="weeklyAppointmentLimit" type="number" min="1" defaultValue={providerPolicy?.weeklyAppointmentLimit ?? ""} placeholder="No limit" disabled={!canManageProvider} />
                        </div>
                      </div>
                      <Button type="submit" variant="outline" disabled={!canManageProvider}>Save provider policy</Button>
                    </form>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </TabsContent>

        <TabsContent value="capacity" className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-2">
            {practice.memberships.map((provider) => {
              const canManageProvider = membership.role !== "THERAPIST" || provider.userId === session.user.id
              const capacityRules = practice.providerBookingCapacityRules.filter((rule) => rule.providerUserId === provider.userId)
              const displayName = provider.user.name ?? provider.user.email ?? "Provider"

              return (
                <Card key={provider.userId} className={appSurfaceClassName}>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Clock className="size-5 text-brand-orange" />
                      {displayName}
                    </CardTitle>
                    <CardDescription>Massage-hour pressure capacity protects the provider&apos;s day and week.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form action={saveProviderCapacityRulesAction} className="grid gap-3">
                      <input type="hidden" name="practiceId" value={practice.id} />
                      <input type="hidden" name="providerUserId" value={provider.userId} />
                      <div className="grid gap-2">
                        {Array.from({ length: 12 }, (_, index) => {
                          const rule = capacityRules[index]
                          return (
                            <div key={rule?.id ?? index} className="grid gap-2 rounded-md border border-border/70 bg-background/60 p-2 md:grid-cols-[1fr_1fr_1fr_1fr]">
                              <Select name={`capacityPeriod${index}`} defaultValue={rule?.period ?? "WEEKLY"} disabled={!canManageProvider}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="WEEKLY">Weekly</SelectItem>
                                  <SelectItem value="DAILY">Daily</SelectItem>
                                </SelectContent>
                              </Select>
                              <Select name={`capacityDayOfWeek${index}`} defaultValue={String(rule?.dayOfWeek ?? -1)} disabled={!canManageProvider}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="-1">Any day</SelectItem>
                                  {weekdays.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                                </SelectContent>
                              </Select>
                              <Select name={`capacityPressureLevel${index}`} defaultValue={String(rule?.pressureLevel ?? 0)} disabled={!canManageProvider}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="0">Total minutes</SelectItem>
                                  {[1, 2, 3, 4, 5].map((level) => <SelectItem key={level} value={String(level)}>Pressure {level}</SelectItem>)}
                                </SelectContent>
                              </Select>
                              <Input name={`capacityMaxMinutes${index}`} type="number" min="0" defaultValue={rule?.maxMinutes ?? ""} placeholder="Max minutes" disabled={!canManageProvider} />
                            </div>
                          )
                        })}
                      </div>
                      <Button type="submit" variant="outline" disabled={!canManageProvider}>Save capacity rules</Button>
                    </form>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </TabsContent>

        <TabsContent value="service-roles">
          <Card className={appSurfaceClassName}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="size-5 text-brand-orange" />
                Service role guidance
              </CardTitle>
              <CardDescription>Primary services start a booking. Add-ons can be chained after a primary service.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 md:grid-cols-2">
              {practice.serviceTypes.map((service) => (
                <Link key={service.id} href={`/calendar/services/${service.id}?practice=${encodeURIComponent(practice.id)}`} className="rounded-md border border-border/70 bg-background/60 p-3 hover:border-brand-orange/60">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{service.name}</p>
                      <p className="text-sm text-muted-foreground">{service.variants.length} active variant{service.variants.length === 1 ? "" : "s"}</p>
                    </div>
                    <Badge variant={service.bookingRole === "PRIMARY" ? "secondary" : "outline"}>
                      {service.bookingRole === "PRIMARY" ? "Primary" : "Add-on"}
                    </Badge>
                  </div>
                </Link>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </BookingSettingsShell>
  )
}

function BookingSettingsShell({ children }: { children: React.ReactNode }) {
  return <CalendarOperatorShell width="wide">{children}</CalendarOperatorShell>
}

function Notice({ title, description }: { title: string; description: string }) {
  return (
    <AppSurface title={title} description={description} />
  )
}
