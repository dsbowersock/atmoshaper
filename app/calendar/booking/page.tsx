import { PendingSubmissionForm, PendingSubmitButton } from "@/components/forms/pending-submission-form"
import { saveBookingCreditCancellationPolicy } from "@/app/calendar/actions/booking-credit-policy"
import { MAX_CREDIT_CANCELLATION_HOURS, readCreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import { waitlistCategoryRankingLabels } from "@/lib/booking-waitlist-category-ranking"
import Link from "next/link"
import { CalendarCog, Clock, MapPin, UserRound } from "lucide-react"
import { getCurrentRscSession as getCurrentSession } from "@/lib/rsc-session"
import {
  saveBookingPolicyAction,
  saveProviderBookingPolicyAction,
  saveProviderCapacityRulesAction,
  savePublicBookingUrlAction,
} from "@/app/calendar/actions"
import { acceptPractitionerCardReservePolicy, acceptPractitionerPrepaymentPolicy } from "@/app/calendar/actions/booking-prepayment"
import { bookingPaymentModeRouteAvailable, squareBookingDepositAvailable, squareBookingPolicyRoute, squarePractitionerPolicyKey } from "@/lib/practice-payments/square-booking-policy"
import { squareConfig, SQUARE_SETUP_PATH } from "@/lib/practice-payments/square-appointment-provider"
import { calendarPracticeHref, calendarPracticeRoleLabel } from "@/lib/calendar-practice-navigation"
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
import { legalPublicBookingPath, mainPracticeBookingSlug, practitionerPublicBookingLinks, practitionerPublicName, publicBookingPathForPractice, publicBookingSelectionPath, US_STATE_OPTIONS } from "@/lib/public-booking-url"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { isServiceProviderEligible } from "@/lib/service-catalog"
import { AppSurface, appSurfaceClassName } from "@/components/ui/app-surface"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
import { BookingPaymentPolicyForm } from "./booking-payment-policy-form"
import { BookingIdentityForm } from "./booking-identity-form"
import { BookingSettingsPanel } from "./booking-settings-panel"
import styles from "./booking-settings.module.css"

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
  searchParams?: Promise<{ practice?: string; tab?: string; publication?: string; policy?: string; payment?: string; locationStatus?: string; mobileStatus?: string; creditCancellation?: string }>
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
      fixedLocations: {
        where: membership.role === "THERAPIST" ? { published: true } : undefined,
        orderBy: [{ name: "asc" }, { id: "asc" }],
      },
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
    && Boolean(await squareBookingDepositAvailable(prisma, practice.id, square)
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
  const mainBookingSlug = mainPracticeBookingSlug(practice)
  const publishedLocations = practice.fixedLocations.filter(({ published }) => published)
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
      return practitionerPublicBookingLinks(mainBookingSlug, slug, publishedLocations).map((link) => ({
        ...link,
        userId: provider.userId,
        name: practitionerPublicName(providerPolicy.displayLabel, provider.user),
      }))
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
      <Tabs defaultValue={query?.tab === "public-page" || query?.tab === "providers" || query?.tab === "capacity" || query?.tab === "service-roles" ? query.tab : query?.tab === "locations" && canManagePracticePolicy ? "locations" : "booking-rules"} className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="booking-rules">Booking rules</TabsTrigger>
          <TabsTrigger value="public-page">Public page</TabsTrigger>
          {canManagePracticePolicy && <TabsTrigger value="locations">{owner ? "Practice details" : "Locations"}</TabsTrigger>}
          <TabsTrigger value="providers">Providers</TabsTrigger>
          <TabsTrigger value="capacity">Capacity</TabsTrigger>
          <TabsTrigger value="service-roles">Service roles</TabsTrigger>
        </TabsList>

        <TabsContent value="booking-rules" className="max-w-5xl space-y-5">
          <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 px-0.5 py-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className="text-xl font-semibold tracking-tight [overflow-wrap:anywhere]">{practice.name}</h2>
                <Badge variant="outline">{calendarPracticeRoleLabel(membership.role)}</Badge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">Manage how appointments are booked, paid for, and cancelled.</p>
            </div>
            {membership.role === "OWNER" && (
              <nav aria-label="Booking rules sections" className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                <a className={styles.sectionLink} href="#practice-booking-policy-title">Booking policy</a>
                <a className={styles.sectionLink} href="#booking-payment-policy-title">Payment</a>
                <a className={styles.sectionLink} href="#booking-credit-policy-title">Credits</a>
              </nav>
            )}
          </header>
          {canManagePracticePolicy ? (
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <h3 id="practice-booking-policy-title" className="scroll-mt-5 text-base font-semibold">Practice booking policy</h3>
                <p className="mt-1 text-sm text-muted-foreground">These defaults control public booking before provider-specific rules are applied.</p>
              </div>
              <PendingSubmissionForm aria-labelledby="practice-booking-policy-title" action={saveBookingPolicyAction} className={styles.panelBody}>
                <input type="hidden" name="practiceId" value={practice.id} />
                <div className={styles.rows}>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox name="requireClientAccount" className="shrink-0" defaultChecked={policy.requireClientAccount} />
                    <span>Require client accounts</span>
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox name="allowBookingForOthers" aria-describedby="booking-for-others-help" className="shrink-0" defaultChecked={policy.allowBookingForOthers} />
                    <span>Allow booking for guests and dependents</span>
                  </label>
                  <p id="booking-for-others-help" className="text-sm text-muted-foreground sm:col-span-2">
                    The purchaser signs in. Guest email requires a confirmation or reminder time below.
                  </p>
                  <div className={styles.field}>
                    <Label htmlFor="clientEligibility">Online appointment eligibility</Label>
                    <select id="clientEligibility" name="clientEligibility" defaultValue={policy.clientEligibility}
                      aria-describedby="client-eligibility-help" className="block w-full rounded-md border bg-background px-3 py-2 text-sm">
                      <option value="ANY_CLIENT">New and returning clients</option>
                      <option value="NEW_CLIENTS">New clients only</option>
                      <option value="RETURNING_CLIENTS">Returning clients only</option>
                    </select>
                    <p id="client-eligibility-help" className="text-sm text-muted-foreground">
                      Restricted booking checks the client&apos;s past visits. For appointments on behalf of someone else, clients can contact the practice.
                    </p>
                  </div>
                  <div className={styles.field}>
                    <Label htmlFor="booking-approval-mode">Approval mode</Label>
                    <Select name="approvalMode" defaultValue={policy.approvalMode}>
                      <SelectTrigger id="booking-approval-mode"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="MANUAL">Manual approval</SelectItem>
                        <SelectItem value="AUTO_CONFIRM">Auto-confirm</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className={styles.field}>
                    <Label htmlFor="booking-staff-visibility">Staff visibility</Label>
                    <Select name="staffVisibility" defaultValue={policy.staffVisibility}>
                      <SelectTrigger id="booking-staff-visibility"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PUBLIC_LABELS">Show public labels</SelectItem>
                        <SelectItem value="HIDE_STAFF">Hide staff names</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className={styles.field}>
                    <Label htmlFor="minNoticeMinutes">Minimum notice minutes</Label>
                    <Input id="minNoticeMinutes" name="minNoticeMinutes" type="number" min="0" defaultValue={policy.minNoticeMinutes} />
                  </div>
                  <div className={styles.field}>
                    <Label htmlFor="maxAdvanceDays">Max advance days</Label>
                    <Input id="maxAdvanceDays" name="maxAdvanceDays" type="number" min="1" defaultValue={policy.maxAdvanceDays} />
                  </div>
                  <div className={styles.field}>
                    <Label htmlFor="dailyAppointmentLimit">Practice daily appointment limit</Label>
                    <Input id="dailyAppointmentLimit" name="dailyAppointmentLimit" type="number" min="1" defaultValue={policy.dailyAppointmentLimit ?? ""} placeholder="No limit" />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox name="anyProviderEnabled" className="shrink-0" defaultChecked={policy.anyProviderEnabled} />
                    <span>Offer any-available provider</span>
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox name="teamSequencingEnabled" className="shrink-0" defaultChecked={policy.teamSequencingEnabled} />
                    <span>Allow team sequences</span>
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox name="dualTimezoneDisplay" className="shrink-0" defaultChecked={policy.dualTimezoneDisplay} />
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
                  <label className="flex items-center gap-2 text-sm md:col-span-2">
                    <Checkbox name="proximityNoticeEnabled" className="shrink-0" defaultChecked={policy.proximityNoticeEnabled} />
                    <span>Offer optional distance notice</span>
                  </label>
                  <div className="space-y-2">
                    <Label htmlFor="proximityRadiusMiles">Distance notice miles</Label>
                    <Input id="proximityRadiusMiles" name="proximityRadiusMiles" type="number" min="1" defaultValue={policy.proximityRadiusMiles} />
                  </div>
                </div>

                <div id="practice-booking-policy-feedback" className={styles.actions}>
                  <PendingSubmitButton type="submit" pendingLabel="Saving…">Save booking policy</PendingSubmitButton>
                  {query?.policy === "saved" && <p role="status" className="text-sm">Booking policy saved.</p>}
                </div>
              </PendingSubmissionForm>
            </section>
          ) : (
            <section className={styles.panelHeader}>
              <h3 className="text-base font-semibold">Provider settings only</h3>
              <p className="max-w-prose text-sm text-muted-foreground">Manage your public label, account requirement and rest gap in Providers. To manage your workload, open Capacity.</p>
            </section>
          )}
          {membership.role === "OWNER" && <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <h3 id="booking-credit-policy-title" className="scroll-mt-5 text-base font-semibold">Credit after cancellation</h3>
              <p className="mt-1 text-sm text-muted-foreground">Set when to return a pass, package unit, or gift credit for future bookings.</p>
            </div>
            <PendingSubmissionForm aria-labelledby="booking-credit-policy-title" action={saveBookingCreditCancellationPolicy} className={styles.panelBody}>
              <input type="hidden" name="practiceId" value={practice.id} />
              <div className={styles.field}>
                <Label htmlFor="creditCancellationHours">Notice for ordinary cancellation (hours)</Label>
                <Input id="creditCancellationHours" name="cancellationHours" type="number" min="0" max={MAX_CREDIT_CANCELLATION_HOURS}
                  className="max-w-40" required defaultValue={creditCancellation?.cancellationHours ?? 24} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox name="restoreOrdinary" className="shrink-0" defaultChecked={creditCancellation?.ordinary ?? false} />
                  Restore after ordinary cancellation
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox name="restoreLate" className="shrink-0" defaultChecked={creditCancellation?.late ?? false} />
                  Restore after late cancellation
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox name="restoreNoShow" className="shrink-0" defaultChecked={creditCancellation?.noShow ?? false} />
                  Restore after no-show
                </label>
              </div>
              <div id="booking-credit-policy-feedback" className={styles.actions}>
                <PendingSubmitButton type="submit" pendingLabel="Saving…">Save credit cancellation policy</PendingSubmitButton>
                {query?.creditCancellation === "saved" && <p role="status" className="text-sm">Credit cancellation policy saved.</p>}
                {query?.creditCancellation === "invalid" && <p role="alert" className="text-sm text-destructive">Enter a whole number from 0 to {MAX_CREDIT_CANCELLATION_HOURS}.</p>}
              </div>
            </PendingSubmissionForm>
          </section>}
          {(membership.role === "OWNER" || prepaymentPolicyKey) && (
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <h3 id="booking-payment-policy-title" className="scroll-mt-5 text-base font-semibold">Booking payment</h3>
                <p className="mt-1 max-w-prose text-sm text-muted-foreground">Full prepayment and deposits confirm an appointment after the collecting business verifies payment. Manual requests open payment after approval.</p>
              </div>
              <div className={styles.panelBody}>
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
                  {squareRoutes.length > 0 && <p className="text-sm text-muted-foreground">Practitioner-routed bookings require a ready collecting business and that practitioner’s acceptance of the policy.</p>}
                </section>}
                {membership.role === "OWNER" && <BookingPaymentPolicyForm ariaLabelledBy="booking-payment-policy-title" key={practice.id} practiceId={practice.id}
                  savedMode={practice.bookingPaymentMode ?? "PAY_AT_APPOINTMENT"} prepaymentAvailable={prepaymentAvailable}
                  depositAvailable={depositAvailable} cardReserveAvailable={cardReserveAvailable}
                  deposit={savedDeposit} cardTerms={reserveTerms} waiveWaitlistBookingFees={practice.waiveWaitlistBookingFees} />}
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
              </div>
            </section>
          )}
        </TabsContent>

        {canManagePracticePolicy && <TabsContent value="locations" className="max-w-5xl space-y-5">
          {owner && <BookingSettingsPanel title="Practice details" description="Manage the business name and main address clients see on the booking page. The optional state-prefixed address is in Public page.">
            <BookingIdentityForm practiceId={practice.id} savedName={practice.name} savedSlug={mainBookingSlug} pathPrefixes={[{ path: "/book/" }]} />
          </BookingSettingsPanel>}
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

        <TabsContent value="public-page" className="max-w-5xl space-y-5">
          {publicationMessage ? <p role="status" className="text-sm">{publicationMessage}</p> : null}
          {membership.role === "OWNER" ? (
            <BookingSettingsPanel
              title={privatePilot ? "Private booking pilot" : published ? "Booking page is published" : "Booking page draft"}
              description={privatePilot ? "The approved buyer can use the booking link after signing in." : "Publish when a listed practitioner has an available appointment time or an eligible Call service."}
            >
              <form action={savePublicBookingRoster} className="grid gap-4">
                <input type="hidden" name="practiceId" value={practice.id} />
                <fieldset className="grid gap-2">
                  <legend className="mb-2 text-sm font-medium">Public roster</legend>
                  <p className="text-sm text-muted-foreground">
                    Each row is a person. Select the practitioners clients can book with and edit their public names in Providers.
                  </p>
                  {practice.memberships.map((provider) => {
                    const providerPolicy = providerPolicyByUserId.get(provider.userId)
                    const selected = isPublicBookingProvider(policy.publicRosterConfigured, providerPolicy)
                    const label = practitionerPublicName(providerPolicy?.displayLabel, provider.user)
                    return (
                      <div key={provider.userId} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3">
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" name="providerUserIds" value={provider.userId} defaultChecked={selected} className="size-4 accent-primary" />
                          {label}
                        </label>
                        {practitionerShares.filter(({ userId }) => userId === provider.userId).map(({ path, locationName }) => (
                          <Link className="text-sm text-primary underline" href={path} key={path}>
                            Open {label}&apos;s booking page{locationName ? ` · ${locationName}` : ""}
                          </Link>
                        ))}
                      </div>
                    )
                  })}
                </fieldset>
                <div className={styles.actions}>
                  <Button type="submit" variant="outline">Save public page settings</Button>
                </div>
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
            </BookingSettingsPanel>
          ) : null}
          {membership.role === "OWNER" && !privatePilot && (
            <BookingSettingsPanel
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
            </BookingSettingsPanel>
          )}
          {canManageServiceActions && publicServiceOffers.length > 0 && (
            <PublicServiceEntrySettings practiceId={practice.id} manualApproval={policy.approvalMode === "MANUAL"}
              services={publicServiceOffers.map(({ service }) => service)} />
          )}
          {canShareBooking && <PublicBookingLinkCard key={activeBookingPath} name={practice.name} legalPath={legalBookingPath}
            activePath={activeBookingPath} socialBookingLinks={socialBookingLinks} />}
          {practitionerShares.map(({ name, path, locationName }) => <PublicBookingLinkCard key={path} name={name} activePath={path} locationName={locationName} practitioner />)}
          {canManagePublicBookingUrl ? (
            <BookingSettingsPanel title="Branded booking URL"
              description="Set an optional state-prefixed address. Manage the main booking address under Practice details.">
              <form action={savePublicBookingUrlAction} className={styles.rows}>
                <input type="hidden" name="practiceId" value={practice.id} />
                <div className={styles.field}>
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
                <div className={styles.field}>
                  <Label htmlFor="publicBookingSlug">URL name</Label>
                  <Input id="publicBookingSlug" name="publicBookingSlug" defaultValue={practice.publicBookingSlug ?? ""} placeholder="massagewithderrick" />
                </div>
                <div className={styles.actions}>
                  <Button type="submit" className="bg-primary hover:bg-brand-orange-glow">Save URL</Button>
                </div>
              </form>
            </BookingSettingsPanel>
          ) : (
            <BookingSettingsPanel title="Public URL is read-only" description="Ask a practice owner or staff member to change the branded booking URL." />
          )}
        </TabsContent>

        <TabsContent value="providers" className="max-w-5xl space-y-5">
          <div className="grid gap-5">
            {practice.memberships.map((provider) => {
              const providerPolicy = providerPolicyByUserId.get(provider.userId)
              const canManageProvider = membership.role !== "THERAPIST" || provider.userId === session.user.id
              const displayName = provider.user.name ?? provider.user.email ?? "Provider"

              return (
                <BookingSettingsPanel key={provider.userId} title={displayName}
                  icon={<UserRound className="size-5 shrink-0 text-brand-orange" aria-hidden="true" />}
                  description="Public visibility, labels, rest gaps, account requirements, and appointment limits.">
                  {owner && <BookingIdentityForm practiceId={practice.id} providerUserId={provider.userId}
                    savedName={practitionerPublicName(providerPolicy?.displayLabel, provider.user)}
                    savedSlug={providerPolicy?.practitionerSlug ?? ""} pathPrefixes={practitionerPublicBookingLinks(mainBookingSlug, "", publishedLocations)} />}
                  <form action={saveProviderBookingPolicyAction} className="grid gap-3">
                    <input type="hidden" name="practiceId" value={practice.id} />
                    <input type="hidden" name="providerUserId" value={provider.userId} />
                    <div className={styles.rows}>
                      <label className="flex items-center gap-2 text-sm">
                        <Checkbox name="requireClientAccount" defaultChecked={providerPolicy?.requireClientAccount ?? false} disabled={!canManageProvider} />
                        <span>Require client accounts</span>
                      </label>
                      {!owner && <label className={styles.field}>
                        <span>Practitioner public name</span>
                        <Input name="displayLabel" defaultValue={providerPolicy?.displayLabel ?? ""} placeholder={displayName} disabled={!canManageProvider} />
                      </label>}
                      <label className={styles.field}>
                        <span className="text-sm font-medium">Rest minutes between sessions</span>
                        <Input name="minRestMinutes" type="number" min="0" defaultValue={providerPolicy?.minRestMinutes ?? 0} disabled={!canManageProvider} />
                      </label>
                      <label className={styles.field}>
                        <span className="text-sm font-medium">Daily appointment limit</span>
                        <Input name="dailyAppointmentLimit" type="number" min="1" defaultValue={providerPolicy?.dailyAppointmentLimit ?? ""} placeholder="No limit" disabled={!canManageProvider} />
                      </label>
                      <label className={styles.field}>
                        <span className="text-sm font-medium">Weekly appointment limit</span>
                        <Input name="weeklyAppointmentLimit" type="number" min="1" defaultValue={providerPolicy?.weeklyAppointmentLimit ?? ""} placeholder="No limit" disabled={!canManageProvider} />
                      </label>
                    </div>
                    <div className={styles.actions}>
                      <Button type="submit" variant="outline" disabled={!canManageProvider}>Save provider policy</Button>
                    </div>
                  </form>
                </BookingSettingsPanel>
              )
            })}
          </div>
        </TabsContent>

        <TabsContent value="capacity" className="max-w-5xl space-y-5">
          <div className="grid gap-5">
            {practice.memberships.map((provider) => {
              const canManageProvider = membership.role !== "THERAPIST" || provider.userId === session.user.id
              const capacityRules = practice.providerBookingCapacityRules.filter((rule) => rule.providerUserId === provider.userId)
              const displayName = provider.user.name ?? provider.user.email ?? "Provider"

              return (
                <BookingSettingsPanel key={provider.userId} title={displayName}
                  icon={<Clock className="size-5 shrink-0 text-brand-orange" aria-hidden="true" />}
                  description="Massage-hour pressure capacity protects the provider’s day and week.">
                  <form action={saveProviderCapacityRulesAction} className="grid gap-3">
                    <input type="hidden" name="practiceId" value={practice.id} />
                    <input type="hidden" name="providerUserId" value={provider.userId} />
                    <div className="grid gap-2">
                      {Array.from({ length: 12 }, (_, index) => {
                        const rule = capacityRules[index]
                        return (
                          <div key={rule?.id ?? index} className={styles.capacityRow}>
                            <Select name={`capacityPeriod${index}`} defaultValue={rule?.period ?? "WEEKLY"} disabled={!canManageProvider}>
                              <SelectTrigger className="min-w-0" aria-label={`Period for rule ${index + 1}`}><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="WEEKLY">Weekly</SelectItem>
                                <SelectItem value="DAILY">Daily</SelectItem>
                              </SelectContent>
                            </Select>
                            <Select name={`capacityDayOfWeek${index}`} defaultValue={String(rule?.dayOfWeek ?? -1)} disabled={!canManageProvider}>
                              <SelectTrigger className="min-w-0" aria-label={`Day for rule ${index + 1}`}><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="-1">Any day</SelectItem>
                                {weekdays.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                              </SelectContent>
                            </Select>
                            <Select name={`capacityPressureLevel${index}`} defaultValue={String(rule?.pressureLevel ?? 0)} disabled={!canManageProvider}>
                              <SelectTrigger className="min-w-0" aria-label={`Pressure for rule ${index + 1}`}><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="0">Total minutes</SelectItem>
                                {[1, 2, 3, 4, 5].map((level) => <SelectItem key={level} value={String(level)}>Pressure {level}</SelectItem>)}
                              </SelectContent>
                            </Select>
                            <Input name={`capacityMaxMinutes${index}`} type="number" min="0" defaultValue={rule?.maxMinutes ?? ""} placeholder="Max minutes" aria-label={`Maximum minutes for rule ${index + 1}`} disabled={!canManageProvider} />
                          </div>
                        )
                      })}
                    </div>
                    <div className={styles.actions}>
                      <Button type="submit" variant="outline" disabled={!canManageProvider}>Save capacity rules</Button>
                    </div>
                  </form>
                </BookingSettingsPanel>
              )
            })}
          </div>
        </TabsContent>

        <TabsContent value="service-roles" className="max-w-5xl">
          <BookingSettingsPanel title="Service role guidance"
            icon={<MapPin className="size-5 shrink-0 text-brand-orange" aria-hidden="true" />}
            description="Primary services start a booking. Add-ons can be chained after a primary service.">
            <div className="grid gap-2 md:grid-cols-2">
              {practice.serviceTypes.map((service) => (
                <Link key={service.id} href={`/calendar/services/${service.id}?practice=${encodeURIComponent(practice.id)}`} className="rounded-md border border-border/70 bg-background/60 p-3 hover:border-brand-orange/60">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="break-words font-medium [overflow-wrap:anywhere]">{service.name}</p>
                      <p className="text-sm text-muted-foreground">{service.variants.length} active variant{service.variants.length === 1 ? "" : "s"}</p>
                    </div>
                    <Badge variant={service.bookingRole === "PRIMARY" ? "secondary" : "outline"}>
                      {service.bookingRole === "PRIMARY" ? "Primary" : "Add-on"}
                    </Badge>
                  </div>
                </Link>
              ))}
            </div>
          </BookingSettingsPanel>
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
