import { BOOKING_DEPOSIT_POLICY, requiresOnlineBookingPayment } from "@/lib/practice-payments/booking-prepayment"
import Link from "next/link"
import { Check, Clock, X } from "lucide-react"
import { getCurrentRscSession as getCurrentSession } from "@/lib/rsc-session"
import { convertWaitlistEntryAction, updateAppointmentRequestStatusAction } from "@/app/calendar/actions"
import { allowsCalendarLocation, calendarAccessForMember, calendarLocationWhere, calendarRequestLocationWhere, calendarWaitlistLocationWhere, canChangeCalendarLocation } from "@/lib/calendar-location-permissions"
import { withdrawableWaitlistOpeningWhere } from "@/lib/booking-waitlist-staff"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { formatWaitlistWindows, openWaitlistEntryWhere, waitlistLocationChoices } from "@/lib/booking-waitlist"
import { prisma } from "@/lib/prisma"
import { sweepExpiredBookingPrepayments } from "@/lib/practice-payments/booking-prepayment-service"
import { canAccessAppointmentPilotRecord, isAppointmentPilotPractice } from "@/lib/practice-payments/pilot-access"
import { AppInset, AppSurface, appSurfaceClassName } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { StaffWaitlistOpeningControls } from "./waitlist-opening-controls"
import { CalendarOperatorShell } from "../calendar-operator-shell"

function formatDateTime(value: Date, timeZone = "America/New_York") {
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(value)
}

const waitlistMessages: Record<string, string> = {
  queued: "Waitlist opening queued.",
  withdrawn: "Opening withdrawn. The waitlist entry is still active.",
  unavailable: "This waitlist opening is unavailable. Check the entry, time, and provider.",
  "conversion-unavailable": "This waitlist entry could not be converted. Review the booking rules, time, and provider.",
  reason: "Enter a brief scheduling reason for this change.",
}

export default async function CalendarRequestsPage({ searchParams }: { searchParams?: Promise<{ practice?: string; waitlistStatus?: string }> }) {
  const session = await getCurrentSession()
  const { practice: requestedPractice, waitlistStatus } = await searchParams ?? {}

  if (!session?.user?.id) {
    return <RequestsShell><Notice title="Sign in to review requests" description="Request review belongs to practice scheduling." /></RequestsShell>
  }

  if (!(await isCalendarDatabaseReady())) {
    return <RequestsShell><Notice title="Calendar is temporarily unavailable" description="Appointment requests are not available right now." /></RequestsShell>
  }

  const membership = await prisma.practiceMembership.findFirst({
    where: { userId: session.user.id, role: { in: ["OWNER", "THERAPIST", "STAFF"] }, ...(requestedPractice ? { practiceId: requestedPractice } : {}) },
    include: { practice: { include: { bookingPolicy: { select: { waitlistTimedOffers: true, waitlistCategoryRanking: true } } } } },
    orderBy: { createdAt: "asc" },
  })

  if (!membership) {
    return <RequestsShell><Notice title="No request review access" description="Owners, staff, and assigned therapists can review appointment requests." /></RequestsShell>
  }

  // Authorize the private practice before reading its requests or expiring any of its holds.
  if (!canAccessAppointmentPilotRecord("owner", session.user.id, membership.practiceId)
    || (isAppointmentPilotPractice(membership.practiceId) && membership.role !== "OWNER")) {
    return <RequestsShell><Notice title="No request review access" description="Request review is unavailable for this practice." /></RequestsShell>
  }

  const scope = calendarAccessForMember(membership)
  const canReviewOpenings = membership.role === "OWNER" || membership.role === "STAFF"
  const statusMessage = (canReviewOpenings || waitlistStatus === "conversion-unavailable") && waitlistStatus && Object.hasOwn(waitlistMessages, waitlistStatus)
    ? waitlistMessages[waitlistStatus] : null
  const now = new Date()
  await sweepExpiredBookingPrepayments(prisma, { bookingGroup: { practiceId: membership.practiceId } })
  const [requests, waitlistEntries, providers, locations] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        practiceId: membership.practiceId,
        status: "REQUESTED",
        ...calendarRequestLocationWhere(scope.view),
        departures: { none: { state: { notIn: ["RESOLVED", "CANCELLED"] } } },
        ...(membership.role === "THERAPIST" ? { therapistId: session.user.id } : {}),
      },
      include: {
        event: true,
        practiceClient: true,
        serviceType: true,
        bookingGroup: { select: { couplesBooking: true, successiveVisitOptionKey: true, concurrentPackageOptionKey: true, concurrentPackageName: true, prepayment: { include: { cardConsent: { select: { bookingGroupId: true } } } },
          replacement: { select: { bookingGroupId: true, originalAppointment: { select: {
            fixedLocationId: true, therapistId: true,
            bookingGroup: { select: { appointments: { select: { fixedLocationId: true, therapistId: true } } } },
          } } } },
          appointments: { orderBy: { bookingGroupOrder: "asc" }, select: {
            therapistId: true, fixedLocationId: true, startsAt: true, serviceName: true, attendeeName: true,
            therapist: { select: { name: true, email: true } }, serviceType: { select: { name: true } },
          } } } },
        therapist: { select: { name: true, email: true } },
      },
      orderBy: { startsAt: "asc" },
      take: 50,
    }),
    prisma.bookingWaitlistEntry.findMany({
      where: {
        practiceId: membership.practiceId,
        AND: [openWaitlistEntryWhere(now), calendarWaitlistLocationWhere(scope.view, membership.practiceId)],
      },
      include: {
        practiceClient: true,
        requestedCategory: { select: { name: true, parent: { select: { name: true } } } },
        openingNotices: {
          where: canReviewOpenings ? { AND: [withdrawableWaitlistOpeningWhere(now), calendarLocationWhere(scope.view)] } : { id: { in: [] } },
          select: { id: true, startsAt: true, providerUserId: true, fixedLocationId: true, primaryServiceVariantId: true, timedOffer: { select: { expiresAt: true } } },
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        },
      },
      orderBy: { createdAt: "asc" },
      take: 50,
    }),
    prisma.practiceMembership.findMany({
      where: { practiceId: membership.practiceId, role: { in: ["OWNER", "THERAPIST"] } },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.practiceFixedLocation.findMany({
      where: { practiceId: membership.practiceId },
      select: { id: true, name: true, timezone: true, published: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
  ])
  const waitlistVariantIds = [...new Set(waitlistEntries.flatMap((entry) => [
    entry.primaryServiceVariantId,
    ...entry.addOnServiceVariantIds,
    ...entry.openingNotices.map(({ primaryServiceVariantId }) => primaryServiceVariantId),
  ]).filter(Boolean) as string[])]
  const waitlistVariants = await prisma.serviceVariant.findMany({
    where: { id: { in: waitlistVariantIds }, serviceType: { practiceId: membership.practiceId } },
    include: { serviceType: { select: { name: true } } },
  })
  const variantLabelById = new Map(waitlistVariants.map((variant) => [
    variant.id,
    `${variant.serviceType.name} · ${variant.name}`,
  ]))

  const visibleRequests = requests.filter((row) => !(row.bookingGroup?.replacement || row.bookingGroup?.couplesBooking || row.bookingGroup?.successiveVisitOptionKey || row.bookingGroup?.concurrentPackageOptionKey)
    || row.bookingGroupOrder === 0)
  const publishedVenues = locations.filter(({ published }) => published)
  const waitlistPractice = { id: membership.practiceId, publicLocationLabel: membership.practice.publicLocationLabel, fixedLocations: publishedVenues }
  const venuesById = new Map(locations.map((location) => [location.id, location]))
  const unassignedVenue = { id: "", name: membership.practice.publicLocationLabel ?? "Unassigned location", timezone: membership.practice.timezone }

  return (
    <RequestsShell practiceId={membership.practiceId}>
      <Card className={appSurfaceClassName}>
        <CardHeader>
          <CardTitle>Requests</CardTitle>
          <CardDescription>Confirm or decline client appointment requests. Reviews create audit rows and internal notification intents.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {visibleRequests.length > 0 ? visibleRequests.map((request) => {
            const group = request.bookingGroup
            const hold = group?.prepayment
            const deposit = hold?.policyVersion === BOOKING_DEPOSIT_POLICY
            const replacement = group?.replacement
            const canReview = canChangeCalendarLocation(scope, request.fixedLocationId)
              && (!(hold || replacement || group?.couplesBooking || group?.successiveVisitOptionKey || group?.concurrentPackageOptionKey) || group?.appointments.every((item) => canChangeCalendarLocation(scope, item.fixedLocationId)
                && (membership.role !== "THERAPIST" || item.therapistId === session.user.id)))
            const original = replacement?.originalAppointment
            const sourceRows = original ? original.bookingGroup?.appointments ?? [original] : []
            const canApprove = canReview && (!replacement || (sourceRows.length > 0 && sourceRows.every((item) =>
              canChangeCalendarLocation(scope, item.fixedLocationId)
                && (membership.role !== "THERAPIST" || item.therapistId === session.user.id))))
            return <AppInset key={request.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{formatDateTime(request.startsAt, request.bookingTimezone ?? membership.practice.timezone)}</p>
                  <p className="text-sm text-muted-foreground">
                    {request.serviceType.name} with {request.therapist.name ?? request.therapist.email}
                  </p>
                  {request.fixedLocationId && <p className="text-sm text-muted-foreground">{request.bookingLocation}</p>}
                  <p className="mt-1 text-sm text-muted-foreground">
                    {request.attendeeName ? "Attendee" : "Client"} {request.attendeeName ?? request.practiceClient.displayName ?? request.practiceClient.email ?? "Client account"}
                  </p>
                  {replacement && <div className="mt-2 text-sm">
                    <p className="font-medium">Replacement request</p>
                    <ul>{group.appointments.slice(1).map((item, index) => (
                      <li key={index}>{item.serviceName ?? item.serviceType.name} · {formatDateTime(item.startsAt, membership.practice.timezone)}</li>
                    ))}</ul>
                  </div>}
                  {(group?.successiveVisitOptionKey || group?.concurrentPackageOptionKey) && group.appointments.every((item) => allowsCalendarLocation(scope.view, item.fixedLocationId))
                    && <div className="mt-2 text-sm">
                      <p className="font-medium">{group.concurrentPackageName ?? "Multi-service visit"}</p>
                      <ul>{group.appointments.slice(1).map((item, index) => (
                        <li key={index}>{item.serviceName ?? item.serviceType.name} with {item.therapist.name ?? item.therapist.email}
                          {" · "}{formatDateTime(item.startsAt, request.bookingTimezone ?? membership.practice.timezone)}</li>
                      ))}</ul>
                    </div>}
                  {group?.couplesBooking && group.appointments.every((item) => allowsCalendarLocation(scope.view, item.fixedLocationId))
                    && <div className="mt-2 text-sm">
                      <p className="font-medium">Couples visit</p>
                      <ul>{group.appointments.slice(1).map((item) => (
                        <li key={item.therapistId}>{item.attendeeName} with {item.therapist.name ?? item.therapist.email}</li>
                      ))}</ul>
                    </div>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {hold?.state === "AWAITING_PAYMENT" && <p role="status">{hold.cardConsent ? "Awaiting card setup" : deposit ? "Awaiting deposit" : "Awaiting full prepayment"}</p>}
                  {canApprove && (!hold || hold.state === "AWAITING_APPROVAL") && (
                  <form action={updateAppointmentRequestStatusAction}>
                    <input type="hidden" name="appointmentId" value={request.id} />
                    <input type="hidden" name="status" value="CONFIRMED" />
                    <Button type="submit" size="sm" className="bg-primary hover:bg-brand-orange-glow">
                      <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                      {hold?.cardConsent ? "Approve for card setup" : deposit ? "Approve for deposit" : hold ? "Approve for payment" : "Confirm"}
                    </Button>
                  </form>)}
                  {canReview && <form action={updateAppointmentRequestStatusAction}>
                    <input type="hidden" name="appointmentId" value={request.id} />
                    <input type="hidden" name="status" value="CANCELLED" />
                    <Button type="submit" size="sm" variant="outline">
                      <X className="mr-2 h-4 w-4" aria-hidden="true" />
                      Decline
                    </Button>
                  </form>}
                </div>
              </div>
            </AppInset>
          }) : (
            <p className="text-sm text-muted-foreground">No open appointment requests.</p>
          )}
        </CardContent>
      </Card>

      <Card className={appSurfaceClassName}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-brand-orange" />
            Waitlist
          </CardTitle>
          <CardDescription>Review clients waiting for an appointment and act on available openings.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {statusMessage && <p role="status" className="text-sm">{statusMessage}</p>}
          {waitlistEntries.length > 0 ? waitlistEntries.map((entry) => {
            const category = entry.requestedCategory
            const serviceLabels = [
              category ? `Any service in ${category.parent ? `${category.parent.name} / ${category.name}` : category.name}`
                : entry.primaryServiceVariantId ? variantLabelById.get(entry.primaryServiceVariantId) : null,
              ...entry.addOnServiceVariantIds.map((id) => variantLabelById.get(id)),
            ].filter(Boolean)
            const startHelpId = `waitlist-start-help-${entry.id}`
            const requestedWindows = formatWaitlistWindows(entry.requestWindows, entry.requestTimeZone ?? membership.practice.timezone)
            const eligibleProviders = entry.providerPreference === "REQUIRED"
              ? providers.filter(({ userId }) => userId === entry.preferredProviderId)
              : providers
            const selectedProvider = providers.find(({ userId }) => userId === entry.preferredProviderId)
            const locationId = entry.preferredLocationId === membership.practiceId ? null : entry.preferredLocationId
            const venue = locationId ? venuesById.get(locationId) : null
            const openingVenues = waitlistLocationChoices(entry, waitlistPractice)
              .filter((id) => canChangeCalendarLocation(scope, id))
              .map((id) => id ? venuesById.get(id)! : unassignedVenue)
            const defaultVenue = openingVenues.find(({ id }) => id === (locationId ?? "")) ?? openingVenues[0]
            const client = entry.practiceClient.displayName ?? entry.practiceClient.email ?? "Client account"

            return (
              <AppInset key={entry.id} className="p-4">
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
                  <div>
                    <p className="font-medium">{serviceLabels.join(" + ") || "Requested services"}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Client: {client}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Pressure preference: {entry.requestedPressureLevel}
                    </p>
                    {requestedWindows.length ? (
                      <div className="mt-2 space-y-1 text-sm">
                        <p>Requested windows ({entry.requestTimeZone ?? membership.practice.timezone})</p>
                        <ul className="list-disc space-y-1 pl-5">{requestedWindows.map((window) => <li key={window}>{window}</li>)}</ul>
                      </div>
                    ) : null}
                    {entry.providerPreference ? (
                      <p className="mt-1 text-sm">{entry.providerPreference === "REQUIRED" ? "Required" : "Preferred"} provider {selectedProvider?.user.name ?? selectedProvider?.user.email ?? "Unavailable"}</p>
                    ) : null}
                    {entry.locationPreference ? (
                      <p className="mt-1 text-sm">{entry.locationPreference === "REQUIRED" ? "Required" : "Preferred"} location {locationId ? venue?.name ?? "Unavailable" : unassignedVenue.name}</p>
                    ) : null}
                  </div>
                  <div className="space-y-4">
                    {canReviewOpenings && <StaffWaitlistOpeningControls
                      practiceId={membership.practiceId} entryId={entry.id} client={client}
                      providers={entry.primaryServiceVariantId || (entry.requestedCategoryId && membership.practice.bookingPolicy?.waitlistCategoryRanking)
                        ? eligibleProviders : []} providerId={entry.preferredProviderId}
                      venues={openingVenues}
                      preferredLocationId={locationId ?? ""}
                      timedEnabled={membership.practice.bookingPolicy?.waitlistTimedOffers === true}
                      notices={entry.openingNotices.filter(({ fixedLocationId }) => canChangeCalendarLocation(scope, fixedLocationId)).map((notice) => ({
                        ...notice,
                        timezone: (notice.fixedLocationId ? venuesById.get(notice.fixedLocationId)?.timezone : null) ?? membership.practice.timezone,
                        locationLabel: notice.fixedLocationId ? venuesById.get(notice.fixedLocationId)?.name : undefined,
                        serviceLabel: variantLabelById.get(notice.primaryServiceVariantId ?? entry.primaryServiceVariantId ?? ""),
                      }))}
                    />}
                  {entry.primaryServiceVariantId && defaultVenue
                    && eligibleProviders.length > 0 && !requiresOnlineBookingPayment(membership.practice.bookingPaymentMode) && <form action={convertWaitlistEntryAction} className="grid gap-3">
                    <input type="hidden" name="waitlistEntryId" value={entry.id} />
                    {openingVenues.length > 1 ? <div className="space-y-2">
                      <Label htmlFor={`waitlist-venue-${entry.id}`}>Appointment location</Label>
                      <select id={`waitlist-venue-${entry.id}`} name="fixedLocationId" defaultValue={defaultVenue.id}
                        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                        {openingVenues.map(({ id, name, timezone }) => <option key={id} value={id}>{name} ({timezone})</option>)}
                      </select>
                    </div> : <input type="hidden" name="fixedLocationId" value={defaultVenue.id} />}
                    <div className="space-y-2">
                      <Label htmlFor={`waitlist-start-${entry.id}`}>Confirmed start</Label>
                      <Input id={`waitlist-start-${entry.id}`} name="startsAt" type="datetime-local" aria-describedby={startHelpId} required />
                      <p id={startHelpId} className="text-xs text-muted-foreground">
                        {openingVenues.length > 1 ? "Enter the start time in the selected location’s time zone."
                          : `Enter the start time in ${defaultVenue.timezone}.`}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`waitlist-provider-${entry.id}`}>Primary provider</Label>
                      <select
                        id={`waitlist-provider-${entry.id}`}
                        name="preferredProviderId"
                        defaultValue={selectedProvider?.userId ?? eligibleProviders[0]?.userId ?? ""}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      >
                        {eligibleProviders.map((provider) => (
                          <option key={provider.userId} value={provider.userId}>
                            {provider.user.name ?? provider.user.email ?? "Provider"}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button type="submit" size="sm" className="bg-primary hover:bg-brand-orange-glow">Convert to appointment</Button>
                  </form>}
                  </div>
                </div>
              </AppInset>
            )
          }) : (
            <p className="text-sm text-muted-foreground">No open waitlist entries.</p>
          )}
        </CardContent>
      </Card>
    </RequestsShell>
  )
}

function RequestsShell({ children, practiceId }: { children: React.ReactNode; practiceId?: string }) {
  return (
    <CalendarOperatorShell width="standard">
      <div className="flex justify-end">
        <Button asChild variant="outline"><Link href={practiceId ? `/calendar?practice=${encodeURIComponent(practiceId)}` : "/calendar"}>Back to calendar</Link></Button>
      </div>
      {children}
    </CalendarOperatorShell>
  )
}

function Notice({ title, description }: { title: string; description: string }) {
  return <AppSurface title={title} description={description} />
}
