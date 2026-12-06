import { readCreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import { activeWaitlistTimedOfferWhere } from "@/lib/waitlist-timed-occupancy.js"
import { canAccessAppointmentPilotRecord, canStartAppointmentPilotPayment, canStartPublicStripeAppointmentPayment, stripeAppointmentCollectionEnabled, stripeAppointmentSetupOnly } from "@/lib/practice-payments/pilot-access"
import Link from "next/link"
import { Plus } from "lucide-react"
import { getCurrentRscSession as getCurrentSession } from "@/lib/rsc-session"
import { completePracticeSetupAction } from "@/app/calendar/actions"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { selectIndependentSetupPractice } from "@/lib/independent-practice-setup"
import { normalizeCalendarPreferences } from "@/lib/calendar-preferences"
import { loadSavedCalendarViewOptions } from "@/lib/calendar-saved-view-options"
import { readSavedCalendarViews, resolveSavedCalendarView } from "@/lib/calendar-saved-views"
import { appointmentSeriesPath } from "@/lib/appointment-series-display"
import { buildCalendarWorkspaceEvent, buildCrossPracticeBusyWorkspaceEvent, buildExternalCalendarBusyWorkspaceEvent, calendarWorkspaceReadWindow, calendarWorkspaceOwnerKey, canRescheduleCalendarEvent, couplesBookingChangeable } from "@/lib/calendar-workspace"
import { allowsCalendarLocation, calendarAccessForMember, calendarEventLocationWhere, calendarLocationWhere, canChangeCalendarLocation, hasCalendarLocations } from "@/lib/calendar-location-permissions"
import { appointmentProgress, canManageAppointmentProgress } from "@/lib/appointment-progress"
import { CALENDAR_BLOCKING_STATUSES } from "@/lib/calendar-flows"
import { MOBILE_VISIT_LABEL, readMobileVisitAddress } from "@/lib/mobile-practice-visits"
import { prisma } from "@/lib/prisma"
import { listTransferredPracticeCalendarAppointments } from "@/lib/practice-departure-calendar"
import { AppSurface, appSurfaceClassName } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PRACTICE_SCHEDULING_ROLES } from "./actions/access"
import { CalendarGuidanceNotice } from "./calendar-guidance-notice"
import { CalendarOperatorShell } from "./calendar-operator-shell"
import { CalendarWorkspace } from "./calendar-workspace"
import { PersonalCalendarHome } from "@/components/wellness/personal-calendar-home"

/** Scopes workspace reads to the signed-in member and shows safe unavailability when a required read fails. */
export default async function CalendarPage({
  searchParams,
}: {
  searchParams?: Promise<{ practice?: string; date?: string; setup?: string; view?: string; savedView?: string }>
}) {
  const session = await getCurrentSession()

  if (!session?.user?.id) {
    return (
      <CalendarShell>
        <AppSurface
          title="Sign in to use practice scheduling"
          description="Calendar data is cloud-backed practice metadata. Clinical notes remain local-first."
        >
            <Button asChild className="bg-primary hover:bg-brand-orange-glow">
              <Link href="/login">Go to login</Link>
            </Button>
        </AppSurface>
      </CalendarShell>
    )
  }

  const hasAppointmentStripeReceipts = process.env.ATMO_APPOINTMENT_STRIPE_MODE === "test" || process.env.ATMO_APPOINTMENT_STRIPE_MODE === "live"
  const squareMode = process.env.ATMO_APPOINTMENT_SQUARE_MODE
  const hasSquare = squareMode === "sandbox" || squareMode === "production"
  const squarePaymentPath = "/calendar/square-appointment-payment"
  const params = await searchParams
  const initialScope = params?.view === "personal" || params?.view === "together" ? params.view : "practice"
  const selectedPracticeId = params?.practice
  const requestedDate = normalizeCalendarDateParam(params?.date)
  // Practice failures cannot turn a partial calendar into a bookable one. The
  // independent owner-only layer can still load through its own authenticated read.
  function personalFallback(practiceUnavailable = false) {
    return <>
      <nav aria-label="Appointment updates" className="px-4 py-2 text-sm">
        <Link className="underline" href="/calendar/my-bookings">My bookings</Link> ·{" "}
        <Link className="underline" href="/calendar/handoffs">Appointment handoffs</Link>
        {hasSquare && !hasAppointmentStripeReceipts && <> · <Link className="underline" href={squarePaymentPath}>Appointment payments</Link></>}
        {hasAppointmentStripeReceipts && <> · <Link className="underline" href="/calendar/appointment-payments">Appointment payments</Link></>}
      </nav>
      <PersonalCalendarHome key={session!.user.id} isSignedIn ownerId={session!.user.id} initialDay={requestedDate} practiceUnavailable={practiceUnavailable} />
    </>
  }

  if (!(await isCalendarDatabaseReady())) {
    if (initialScope !== "practice") return personalFallback(true)
    return (
      <CalendarShell>
        <CalendarUnavailableNotice />
      </CalendarShell>
    )
  }

  let memberships

  try {
    memberships = await prisma.practiceMembership.findMany({
      where: { userId: session.user.id },
      include: {
        practice: true,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    })
  } catch {
    if (initialScope !== "practice") return personalFallback(true)
    return (
      <CalendarShell>
        <CalendarUnavailableNotice />
      </CalendarShell>
    )
  }

  if (params?.setup === "independent" || (memberships.length === 0 && params?.setup === "practice")) {
    const reuse = selectIndependentSetupPractice(memberships, session.user.id)
    let profile
    try {
      profile = await prisma.userProfile.findUnique({
        where: { userId: session.user.id },
        select: { therapistName: true, therapistLocation: true },
      })
    } catch {
      return <CalendarShell><CalendarUnavailableNotice /></CalendarShell>
    }
    return <CalendarShell><IndependentPracticeSetup reuse={reuse} profile={profile} /></CalendarShell>
  }

  if (memberships.length === 0) return personalFallback()

  // A supplied workspace must be an actual membership; never silently substitute
  // another practice when a stale or forged workspace ID is requested.
  const membership = selectedPracticeId ? memberships.find((row) => row.practiceId === selectedPracticeId) : memberships[0]
  if (!membership) {
    if (initialScope !== "practice") return personalFallback(true)
    return <CalendarShell><CalendarUnavailableNotice /></CalendarShell>
  }
  const practice = membership.practice
  const canEnrollPayments = membership.role === "OWNER" && canStartAppointmentPilotPayment("owner", session.user.id, practice.id)
  const canManagePublicStripe = membership.role === "OWNER" && canStartPublicStripeAppointmentPayment(session.user.id, practice.id)
  const access = calendarAccessForMember(membership)
  const workspaceData = await loadCalendarWorkspaceData(practice.id, session.user.id, access.view, requestedDate).catch(() => null)
  if (!workspaceData) {
    if (initialScope !== "practice") return personalFallback(true)
    return (
      <CalendarShell>
        <CalendarUnavailableNotice />
      </CalendarShell>
    )
  }

  const { events, therapists, preferenceRow, availabilityRules, scheduleIntervals, externalBusyBlocks, crossPracticeBusyBlocks, waitlistBusyBlocks, transferredAppointments } = workspaceData
  const preferences = normalizeCalendarPreferences(preferenceRow?.calendarPreferences ?? {})
  const providers = therapists.map((therapist) => ({
    id: therapist.userId,
    label: therapist.user.name ?? therapist.user.email ?? "Provider",
  }))
  const requestedSavedView = initialScope === "practice" && typeof params?.savedView === "string" ? params.savedView : null
  const savedViews = readSavedCalendarViews(membership.savedCalendarViews)
  const chosenView = savedViews.find(({ id }) => id === requestedSavedView)
  // An optional controls read can fail independently of the schedule. An explicit
  // saved view stays filtered if its choices cannot be verified.
  const viewOptions = hasCalendarLocations(access.view)
    ? await loadSavedCalendarViewOptions(prisma, practice.id, access.view, providers).catch(() => null)
    : null
  const activeSavedView = chosenView && resolveSavedCalendarView(chosenView, viewOptions ?? { providers: [], locations: [], resources: [] })
  const now = new Date()
  const workspaceEvents = [
    ...events.map((event) => {
      const workspaceEvent = buildCalendarWorkspaceEvent(event, preferences)
      const appointment = event.appointment
      const canChange = canChangeCalendarLocation(access, appointment?.fixedLocationId ?? null)
      const editable = workspaceEvent.editable && !appointment?.departures?.length && canChange
        && canRescheduleCalendarEvent({ role: membership.role, actorUserId: session.user.id, event })
      // The event query already enforces the unassigned view grant; keep addresses out of busy and export projections.
      const address = appointment && allowsCalendarLocation(access.view, null) ? readMobileVisitAddress(appointment.mobileVisitAddress) : null
      const progress = appointment && event.kind === "APPOINTMENT" && appointment.practiceId === practice.id
        && canAccessAppointmentPilotRecord("owner", session.user.id, practice.id)
        && canManageAppointmentProgress(membership.role, session.user.id, appointment.therapistId)
        ? appointmentProgress({ ...appointment, event }, now) : null
      const credit = appointment?.bookingGroup?.creditRedemption
      const creditCancellation = credit?.commitmentId === appointment?.id && readCreditCancellationPolicy(credit?.cancellationPolicy)
      const canRecordCreditOutcome = canChange && progress?.state === "SCHEDULED" && Boolean(creditCancellation)
        && !credit?.cancellationOutcome && (!credit?.giftState || credit.giftState === "APPLIED")
      const canEditCouple = appointment?.bookingGroup?.couplesBooking && canChange
        && canAccessAppointmentPilotRecord("owner", session.user.id, practice.id)
        && (membership.role !== "THERAPIST" || appointment.therapistId === session.user.id)
        && couplesBookingChangeable(appointment.status, appointment.bookingGroup.prepayment?.state, event.startsAt, now)
      return {
        ...workspaceEvent,
        editable,
        extendedProps: {
          ...workspaceEvent.extendedProps,
          fixedLocationId: appointment?.fixedLocationId ?? null,
          resourceIds: event.resourceBookings?.flatMap(({ resource }) => resource.practiceId === practice.id ? [resource.id] : []),
          ...(appointment?.bookingGroup?.creditRedemption && {
            bookingCreditApplied: credit?.creditRestoredAt ? "Booking credit returned"
              : credit?.cancellationOutcome ? "Booking credit retained"
                : appointment.bookingGroup.creditRedemption.giftState === "RESERVED" ? "Gift credit reserved"
              : appointment.bookingGroup.creditRedemption.giftState === "RELEASED" ? "Gift credit returned"
                : appointment.bookingGroup.creditRedemption.credit.kind === "GIFT" ? "Gift credit applied"
                  : appointment.bookingGroup.creditRedemption.credit.kind === "PASS" ? "Pass applied" : "Package applied",
          }),
          ...(appointment?.seriesId && { appointmentSeriesHref: appointmentSeriesPath(appointment.seriesId, practice.id) }),
          ...(canEditCouple && {
            couplesChangeHref: `/calendar/couples/${encodeURIComponent(event.id)}?practice=${encodeURIComponent(practice.id)}`,
            couplesNeedsCoverage: !providers.some(({ id }) => id === appointment.therapistId),
          }),
          ...(appointment && address ? {
            locationLabel: MOBILE_VISIT_LABEL,
            mobileVisit: {
              address, timezone: appointment.bookingTimezone ?? event.timezone,
              startsAt: appointment.startsAt.toISOString(), endsAt: appointment.endsAt.toISOString(),
            },
          } : {}),
          ...(progress && { appointmentProgress: {
            ...progress,
            canCheckIn: canChange && progress.canCheckIn,
            canStartService: canChange && progress.canStartService,
            scheduledRevision: event.updatedAt.toISOString(),
            ...(canRecordCreditOutcome && creditCancellation && appointment && { creditCancellation, noShowFrom: appointment.startsAt.toISOString() }),
          } }),
        },
      }
    }),
    ...transferredAppointments.map((handoff) => ({
      ...buildCalendarWorkspaceEvent({
        id: `handoff-${handoff.id}`,
        kind: "APPOINTMENT",
        title: handoff.serviceName,
        startsAt: handoff.proposedStartsAt,
        endsAt: handoff.proposedEndsAt,
        status: handoff.appointment.status,
        ownerUserId: handoff.practitionerId,
        appointment: { practiceClient: { displayName: handoff.clientName } },
      }, preferences),
      editable: false,
      url: `/calendar/handoffs?practice=${encodeURIComponent(practice.id)}#${handoff.id}`,
    })),
    ...externalBusyBlocks.map((busyBlock) => buildExternalCalendarBusyWorkspaceEvent(busyBlock)),
    ...crossPracticeBusyBlocks.map(buildCrossPracticeBusyWorkspaceEvent),
    ...waitlistBusyBlocks.map((block, index) => {
      const busy = buildCrossPracticeBusyWorkspaceEvent(block, crossPracticeBusyBlocks.length + index)
      if (block.offer.practiceId !== practice.id) return busy
      return {
        ...busy,
        title: "Waitlist hold",
        extendedProps: { ...busy.extendedProps, fixedLocationId: block.offer.notice.fixedLocationId },
      }
    }),
  ]
  const providerAvailability = [
    ...availabilityRules.map((rule) => ({
      providerId: rule.therapistId,
      startMinute: rule.startMinute,
      endMinute: rule.endMinute,
    })),
    ...scheduleIntervals.map((interval) => ({
      providerId: interval.schedule.therapistId,
      startMinute: interval.startMinute,
      endMinute: interval.endMinute,
    })),
  ]

  return (
    <CalendarShell>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href="/calendar?setup=independent">Independent practice setup</Link>
          </Button>
          {(PRACTICE_SCHEDULING_ROLES as readonly string[]).includes(membership.role) && (
            <Button asChild size="sm" variant="outline">
              <Link href={`/calendar/import?practice=${encodeURIComponent(practice.id)}`}>Import records</Link>
            </Button>
          )}
        </div>
        <nav aria-label="Selected practice management" className="flex flex-wrap items-center gap-3 text-sm">
          <span>{practice.name} · {membership.role === "OWNER" ? "Owner" : membership.role === "THERAPIST" ? "Therapist" : "Staff"}</span>
          <Link className="underline" href={`/calendar/team?practice=${encodeURIComponent(practice.id)}`}>Practice team</Link>
          {membership.role === "OWNER" && <Link className="underline" href={`/calendar/booking?practice=${encodeURIComponent(practice.id)}&tab=locations`}>Practice details</Link>}
          {membership.role !== "STAFF" && allowsCalendarLocation(access.view, null) && <Link className="underline" href={`/calendar/availability?practice=${encodeURIComponent(practice.id)}`}>Availability</Link>}
          <Link className="underline" href={`/calendar/services?practice=${encodeURIComponent(practice.id)}`}>Services</Link>
          <Link className="underline" href={`/calendar/booking?practice=${encodeURIComponent(practice.id)}`}>Booking settings</Link>
          <Link className="underline" href={`/calendar/requests?practice=${encodeURIComponent(practice.id)}`}>Requests</Link>
          {hasCalendarLocations(access.view) && (
            <Link className="underline" href={`/calendar/reports?practice=${encodeURIComponent(practice.id)}`}>Booking reports</Link>
          )}
          {hasCalendarLocations(access.view) && hasCalendarLocations(access.change) && (
            <Link className="underline" href={`/calendar/walk-ins?practice=${encodeURIComponent(practice.id)}`}>Walk-in queue</Link>
          )}
          <Link className="underline" href="/calendar/my-bookings">My bookings</Link>
          <Link className="underline" href={`/calendar/handoffs?practice=${encodeURIComponent(practice.id)}`}>Appointment handoffs</Link>
          {(canEnrollPayments || canManagePublicStripe) && (stripeAppointmentSetupOnly() || stripeAppointmentCollectionEnabled()) && (
            <Link className="underline" href={`/calendar/stripe-payments?practice=${encodeURIComponent(practice.id)}`}>{stripeAppointmentSetupOnly() ? "Stripe setup" : "Stripe payments"}</Link>
          )}
          {(stripeAppointmentCollectionEnabled() || (hasAppointmentStripeReceipts && membership.role !== "THERAPIST")) && (
            <Link className="underline" href={`/calendar/reception-payments?practice=${encodeURIComponent(practice.id)}`}>Reception payments</Link>
          )}
          {(hasAppointmentStripeReceipts || hasSquare) && <Link className="underline" href={`/calendar/no-show-fees?practice=${encodeURIComponent(practice.id)}`}>No-show fees</Link>}
          {hasSquare && process.env.ATMO_APPOINTMENT_SQUARE_ENABLED === "1" && canEnrollPayments && <Link className="underline" href={"/calendar/square-payments?practice=" + encodeURIComponent(practice.id)}>Square payments</Link>}
          {hasSquare && <Link className="underline" href={"/calendar/square-reception-payments?practice=" + encodeURIComponent(practice.id)}>Square reception payments</Link>}
          {(hasAppointmentStripeReceipts || hasSquare) && <Link className="underline" href={hasAppointmentStripeReceipts ? "/calendar/appointment-payments" : squarePaymentPath}>Appointment payments</Link>}
        </nav>
        {params?.setup === "complete" && membership.role === "OWNER" && practice.bookingPaymentMode === "PAY_AT_APPOINTMENT" && (
          <p role="status" className="text-sm">Practice setup saved. Clients can pay at the appointment, including cash.</p>
        )}
      </div>
      <CalendarGuidanceNotice
        noticeKey="operator-privacy"
        title="Scheduling metadata only"
        description="Calendar events coordinate appointments, personal blocks, classes, and reminders. Keep SOAP notes, transcripts, pain maps, and client-specific clinical details in local-first documentation."
        preferences={preferences}
      />

      <CalendarWorkspace
        key={activeSavedView
          ? JSON.stringify([calendarWorkspaceOwnerKey(session.user.id, practice.id), activeSavedView])
          : calendarWorkspaceOwnerKey(session.user.id, practice.id)}
        events={workspaceEvents}
        loadedPracticeWindow={workspaceData.loadedPracticeWindow}
        providers={providers}
        providerAvailability={providerAvailability}
        preferences={preferences}
        currentUserId={session.user.id}
        initialDate={requestedDate}
        initialScope={initialScope}
        practiceOptions={memberships.map((row) => ({ id: row.practiceId, name: row.practice.name }))}
        selectedPracticeId={practice.id}
        savedViews={{
          options: viewOptions,
          views: savedViews.map(({ id, name }) => ({ id, name })),
          active: activeSavedView ?? null,
          missing: Boolean(requestedSavedView && !activeSavedView),
        }}
      />
    </CalendarShell>
  )
}

/** Shows only the signed-in account's professional metadata and an owned workspace. */
function IndependentPracticeSetup({ reuse, profile }: {
  reuse: { practice: { id: string; name: string; bookingPaymentMode: string | null }; requiresConfirmation: boolean } | null
  profile: { therapistName: string | null; therapistLocation: string | null } | null
}) {
  const practice = reuse?.practice
  return (
    <Card className={appSurfaceClassName}>
      <CardHeader>
        <CardTitle><h1>{practice ? "Set up your independent practice" : "Create a practice calendar"}</h1></CardTitle>
        <CardDescription>
          {reuse?.requiresConfirmation
            ? "Confirm that you want to use the existing workspace shown below."
            : practice ? `You’ll use your existing workspace, ${practice.name}.` : "Your new workspace stays private until you publish a booking page."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={completePracticeSetupAction} className="grid max-w-lg gap-4">
          {practice && <input type="hidden" name="reusePracticeId" value={practice.id} />}
          {practice && reuse.requiresConfirmation && (
            <div className="flex items-center gap-2">
              <input type="checkbox" id="confirm-legacy-reuse" name="confirmLegacyReuse" value="yes" required />
              <Label htmlFor="confirm-legacy-reuse">Use {practice.name} for independent practice setup</Label>
            </div>
          )}
          {!practice && (
            <div className="space-y-2">
              <Label htmlFor="practice-name">Practice name</Label>
              <Input id="practice-name" name="name" maxLength={120} required />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="therapist-name">Professional name</Label>
            <Input id="therapist-name" name="therapistName" defaultValue={profile?.therapistName ?? ""} maxLength={120} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="therapist-location">Professional location (optional)</Label>
            <Input id="therapist-location" name="therapistLocation" defaultValue={profile?.therapistLocation ?? ""} maxLength={120} />
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Payment for appointments</legend>
            <div className="flex items-center gap-2">
              <input type="radio" id="pay-at-appointment" name="bookingPaymentMode" value="PAY_AT_APPOINTMENT"
                defaultChecked={practice?.bookingPaymentMode === "PAY_AT_APPOINTMENT"} required aria-describedby="pay-at-appointment-help" />
              <Label htmlFor="pay-at-appointment">Pay at the appointment, including cash</Label>
            </div>
            <p id="pay-at-appointment-help" className="text-sm text-muted-foreground">You can finish setup without connecting a payment account.</p>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="bg-primary hover:bg-brand-orange-glow">
              {!practice && <Plus aria-hidden="true" className="mr-2 h-4 w-4" />}
              Finish setup
            </Button>
            <Button variant="outline" asChild><Link href="/calendar">Back to Calendar</Link></Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

/**
 * Loads every required workspace read as one usable result. A readiness-cache
 * hit cannot guarantee later queries succeed; callers must not present missing
 * events, availability or external busy windows as an empty, bookable calendar.
 */
async function loadCalendarWorkspaceData(
  practiceId: string, userId: string, view: ReturnType<typeof calendarAccessForMember>["view"], requestedDate?: string,
) {
  // A validated deep link or practice switch can display a distant day. Read
  // around that day so missing out-of-window data never looks like free time.
  const { start: windowStart, end: windowEnd } = calendarWorkspaceReadWindow(requestedDate)
  const seeUnassigned = allowsCalendarLocation(view, null)
  const [events, therapists, preferenceRow, availabilityRules, scheduleIntervals, transferredAppointments] = await Promise.all([
    prisma.calendarEvent.findMany({
      where: {
        practiceId,
        ...calendarEventLocationWhere(view),
        startsAt: { lt: windowEnd },
        endsAt: { gt: windowStart },
      },
      include: {
        owner: { select: { name: true, email: true } },
        appointment: {
          include: {
            departures: { where: { state: { notIn: ["RESOLVED", "CANCELLED"] } }, select: { id: true }, take: 1 },
            bookingGroup: { select: { couplesBooking: true, successiveVisitOptionKey: true, concurrentPackageOptionKey: true, concurrentPackageName: true,
              creditRedemption: { select: { giftState: true, commitmentId: true, cancellationPolicy: true, cancellationOutcome: true,
                creditRestoredAt: true, credit: { select: { kind: true } } } }, prepayment: { select: { state: true } } } },
            practiceClient: true,
            serviceType: true,
            serviceVariant: true,
            therapist: { select: { name: true, email: true } },
          },
        },
        personalBlock: {
          include: { therapist: { select: { name: true, email: true } } },
        },
        class: {
          include: { instructor: { select: { name: true, email: true } } },
        },
        reminder: true,
        resourceBookings: {
          select: { resource: { select: { id: true, name: true, practiceId: true } } },
          orderBy: { resource: { name: "asc" } },
        },
      },
      orderBy: { startsAt: "asc" },
      take: 501,
    }),
    hasCalendarLocations(view) ? prisma.practiceMembership.findMany({
      where: {
        practiceId,
        role: { in: ["OWNER", "THERAPIST"] },
      },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }) : [],
    prisma.userPreference.findUnique({
      where: { userId },
      select: { calendarPreferences: true },
    }),
    seeUnassigned ? prisma.therapistAvailabilityRule.findMany({
      where: { practiceId, active: true },
      select: { therapistId: true, startMinute: true, endMinute: true },
    }) : [],
    seeUnassigned ? prisma.calendarAvailabilityScheduleInterval.findMany({
      where: {
        active: true,
        schedule: {
          practiceId,
          active: true,
        },
      },
      select: {
        startMinute: true,
        endMinute: true,
        schedule: { select: { therapistId: true } },
      },
    }) : [],
    seeUnassigned ? listTransferredPracticeCalendarAppointments(prisma, { practiceId, practitionerId: userId, windowStart, windowEnd }) : [],
  ])
  const providerIds = therapists.map((therapist) => therapist.userId)
  const [externalBusyBlocks, crossPracticeBusyBlocks, waitlistBusyBlocks] = providerIds.length > 0
    ? await Promise.all([seeUnassigned ? prisma.externalCalendarBusyBlock.findMany({
      where: {
        ownerUserId: { in: providerIds },
        status: "BUSY",
        connection: { status: "ACTIVE" },
        source: { selectedForBusySync: true },
        startsAt: { lt: windowEnd },
        endsAt: { gt: windowStart },
      },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        ownerUserId: true,
        provider: true,
      },
      take: 501,
      orderBy: { startsAt: "asc" },
    }) : [], seeUnassigned ? prisma.calendarEvent.findMany({
      where: {
        // The owner sees an authorized appointment projection for these exact source events.
        id: { notIn: transferredAppointments.map(({ appointment }) => appointment.eventId) },
        practiceId: { not: practiceId },
        ownerUserId: { in: providerIds },
        blocksAvailability: true,
        status: { in: [...CALENDAR_BLOCKING_STATUSES] },
        kind: { not: "REMINDER" },
        startsAt: { lt: windowEnd },
        endsAt: { gt: windowStart },
      },
      select: { ownerUserId: true, startsAt: true, endsAt: true },
      take: 501,
      orderBy: [{ startsAt: "asc" }, { endsAt: "asc" }, { ownerUserId: "asc" }],
    }) : [], prisma.bookingWaitlistTimedReservation.findMany({
      where: {
        ownerUserId: { in: providerIds },
        startsAt: { lt: windowEnd },
        endsAt: { gt: windowStart },
        offer: {
          ...activeWaitlistTimedOfferWhere(new Date()),
          // The notice records the exact venue held, which may differ from the waiter's preference.
          OR: [
            { practiceId, notice: calendarLocationWhere(view) },
            ...(seeUnassigned ? [{ practiceId: { not: practiceId } }] : []),
          ],
        },
      },
      select: { ownerUserId: true, startsAt: true, endsAt: true,
        offer: { select: { practiceId: true, notice: { select: { fixedLocationId: true } } } } },
      take: 501,
      orderBy: [{ startsAt: "asc" }, { endsAt: "asc" }, { ownerUserId: "asc" }],
    })])
    : [[], [], []]
  // Read one sentinel row: a truncated snapshot must never certify apparently
  // free time. The caller's existing recovery surface hides all partial reads.
  if (events.length > 500 || externalBusyBlocks.length > 500 || crossPracticeBusyBlocks.length > 500
    || waitlistBusyBlocks.length > 500 || transferredAppointments.length > 500) {
    throw new Error("Calendar snapshot exceeds its complete-read limit.")
  }
  return { events, therapists, preferenceRow, availabilityRules, scheduleIntervals, externalBusyBlocks, crossPracticeBusyBlocks, waitlistBusyBlocks, transferredAppointments,
    loadedPracticeWindow: { start: windowStart.toISOString(), end: windowEnd.toISOString() } }
}

/** Keeps sign-in, unavailable and ready states inside the same full-width operator geometry. */
function CalendarShell({ children }: { children: React.ReactNode }) {
  return <CalendarOperatorShell width="full" flush>{children}</CalendarOperatorShell>
}

/** Hides failed or partial private reads behind the established generic recovery message. */
function CalendarUnavailableNotice() {
  return (
    <AppSurface
      title="Calendar is temporarily unavailable"
      description="Practice scheduling is not available right now."
      contentClassName="text-sm text-muted-foreground"
    >
        <p>Please try again later or contact support if this keeps happening.</p>
    </AppSurface>
  )
}

/** Accepts a real calendar-only date, including years below 100 without Date.UTC's century remapping. */
function normalizeCalendarDateParam(value: unknown) {
  if (typeof value !== "string") return undefined

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return undefined

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)

  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    return undefined
  }

  return value
}
