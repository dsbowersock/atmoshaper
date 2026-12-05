import { recordBookingCreditCancellation } from "@/lib/practice-payments/booking-credit-cancellation-write"
import { requiresOnlineBookingPayment } from "@/lib/practice-payments/booking-prepayment"
import { after } from "next/server"
import { revalidatePath } from "next/cache"
import { captureWaitlistCancellationRelease, queueWaitlistCancellationRelease } from "@/lib/booking-waitlist-openings"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import "server-only"

import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { appointmentPilotBookingAccess, canAccessAppointmentPilotRecord, isAppointmentPilotPractice } from "@/lib/practice-payments/pilot-access"
import { snapshotAppointmentOwnership } from "@/lib/practice-appointment-ownership"

import { redirect, unstable_rethrow } from "next/navigation"
import { Prisma, type BookingClientEligibility, type PracticeFixedLocation } from "@prisma/client"
import { normalizeEmail } from "@/lib/auth-security"
import { bookingClientIsEligible } from "@/lib/booking-client-eligibility"
import { closeConfirmedBookingWaitlistEntries } from "@/lib/booking-waitlist-resolution"
import { isPublicBookingProvider } from "@/lib/booking-policy"
import { confirmClientBookingReplacement } from "@/lib/client-bookings"
import { classRosterPath } from "@/lib/class-booking"
import { buildRecurringClassSchedule, ClassScheduleError } from "@/lib/class-recurrence"
import { localDateTimeToUtc } from "@/lib/calendar"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { fixedLocationAvailability, fixedLocationHours } from "@/lib/fixed-practice-locations"
import { ExternalCalendarBusyConflictError } from "@/lib/calendar-sync-conflicts"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { lockedBookingPaymentMode, reviewBookingPrepayment } from "@/lib/practice-payments/booking-prepayment-service"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import {
  buildCalendarCreationPlan,
  canCreateCalendarFlow,
  sanitizeCalendarAuditMetadata,
} from "@/lib/calendar-flows"
import { prisma } from "@/lib/prisma"
import { publicServiceCanSchedule } from "@/lib/public-service-entry"
import { calculateServiceEndTime } from "@/lib/service-catalog"
import {
  PRACTICE_SCHEDULING_ROLES,
  STAFF_ROLES,
  assertCalendarFlowAccess,
  assertCalendarLocationChange,
  assertPracticeAccess,
  assertPracticeTherapist,
  currentUserId,
  fieldBoolean,
  fieldString,
  getPracticeOrThrow,
  lockCalendarOperatorAccess,
  operationalCalendarNote,
} from "./access"
import {
  CalendarReservationConflictError,
  OutsideProviderAvailabilityError,
  assertNoCalendarEventConflict,
  assertNoResourceConflict,
  assertNoResourceWindowConflict,
  assertProviderAvailability,
  lockAppointmentSchedulingRows,
  lockAppointmentSchedulingBusySources,
  sweepAppointmentSchedulingPrepayments,
} from "./availability"
import { configuredRoomMove, type ResourceBookingWindow } from "@/lib/calendar-resource-allocation.js"
import { allocateLockedCalendarResources, allocateLockedCalendarResourceWindows, combinedStaffResourceRequirements, lockServiceResourceCatalog, staffAppointmentResourceSlots } from "./resource-allocation"
import { writeCalendarAuditAndNotifications } from "./audit"
import { revalidateCalendarRoutes } from "./revalidation"
import {
  getServiceVariantForScheduling,
  getServiceVariantsForScheduling,
  selectedServiceVariantIds,
  serviceCompositionEndTime,
  serviceCompositionForCreate,
  serviceSnapshotForCreate,
  type ServiceVariantForScheduling,
} from "./service-catalog"
import type { AppointmentActionState } from "./types"
import { getWalkInForChange, walkInQueuePath, WalkInQueueError } from "../walk-ins/queue"

const NEW_APPOINTMENT_CLIENT_VALUE = "__new_client__"

/**
 * Resolves the canonical practice client for staff-created appointments.
 * Existing client ids stay scoped to the practice; ad hoc client details create
 * or update the account/client pair needed by the scheduling write.
 */
export async function ensureAppointmentPracticeClient(
  tx: Prisma.TransactionClient,
  {
    practiceId,
    practiceClientId,
    displayName,
    email,
    phone,
  }: {
    practiceId: string
    practiceClientId: string
    displayName: string
    email: string
    phone: string
  },
) {
  if (practiceClientId && practiceClientId !== NEW_APPOINTMENT_CLIENT_VALUE) {
    const existingClient = await tx.practiceClient.findFirst({
      where: { id: practiceClientId, practiceId },
      select: { id: true, userId: true },
    })

    if (!existingClient) {
      throw new Error("Choose an available practice client.")
    }

    return existingClient
  }

  const normalizedEmail = normalizeEmail(email)
  const cleanName = displayName.trim()
  const cleanPhone = phone.trim()

  if (!cleanName && !normalizedEmail && !cleanPhone) {
    throw new Error("Enter a client name, email, or phone number.")
  }

  const user = normalizedEmail
    ? await tx.user.upsert({
      where: { email: normalizedEmail },
      create: {
        name: cleanName || null,
        email: normalizedEmail,
      },
      update: {
        name: cleanName || undefined,
      },
      select: { id: true },
    })
    : await tx.user.create({
      data: {
        name: cleanName || null,
      },
      select: { id: true },
    })

  return tx.practiceClient.upsert({
    where: {
      practiceId_userId: {
        practiceId,
        userId: user.id,
      },
    },
    create: {
      practiceId,
      userId: user.id,
      displayName: cleanName || null,
      email: normalizedEmail || null,
      phone: cleanPhone || null,
    },
    update: {
      displayName: cleanName || undefined,
      email: normalizedEmail || undefined,
      phone: cleanPhone || undefined,
    },
    select: { id: true, userId: true },
  })
}

type StaffAppointmentWrite = {
  practiceId: string
  therapistId: string
  userId: string
  venue: PracticeFixedLocation | null
  timezone: string
  notes: string | null
  serviceVariants: ServiceVariantForScheduling[]
  startsAt: Date
  endsAt: Date
  clientStartsAt: Date
  clientEndsAt: Date
  resourceBookings: ResourceBookingWindow[]
  series?: { seriesId: string; seriesPosition: number }
}

/** Writes one already-checked staff reservation and snapshots its agreed terms independently. */
export async function writeStaffAppointment(
  tx: Prisma.TransactionClient,
  { practiceId, therapistId, userId, venue, timezone, notes, serviceVariants, startsAt, endsAt,
    clientStartsAt, clientEndsAt, resourceBookings, series }: StaffAppointmentWrite,
  practiceClient: { id: string; userId: string | null },
) {
  const ownership = await snapshotAppointmentOwnership(tx, practiceId, therapistId)
  const composition = serviceCompositionForCreate(serviceVariants)
  const snapshot = composition.primary
  const massageCapacityItems = composition.items.map((item, index) => (
    serviceVariants[index]?.serviceType.countsTowardMassageCapacity ? (item.serviceDurationMinutes ?? 0) : 0
  ))
  const massageCapacityMinutes = massageCapacityItems.reduce((sum, minutes) => sum + minutes, 0)
  const title = composition.items.length > 1 ? `${snapshot.serviceName} + ${composition.items.length - 1} more` : snapshot.serviceName
  const plan = buildCalendarCreationPlan({
    flow: "APPOINTMENT",
    practiceId,
    actorUserId: userId,
    targetUserId: therapistId,
    startsAt,
    endsAt,
    title,
    timezone,
    visibility: "PRACTICE",
  })
  const event = await tx.calendarEvent.create({
    data: plan.event as Prisma.CalendarEventUncheckedCreateInput,
  })

  const appointment = await tx.appointment.create({
    data: {
      eventId: event.id,
      practiceId,
      therapistId,
      ...ownership,
      ...snapshot,
      ...series,
      ...(venue && {
        fixedLocationId: venue.id, bookingLocation: venue.name, bookingLocationAddress: venue.address,
        bookingTimezone: venue.timezone, bookingLocationVersion: venue.updatedAt,
        bookingLocationHours: venue.weeklyHours as Prisma.InputJsonValue,
      }),
      practiceClientId: practiceClient.id,
      serviceTypeId: String(snapshot.serviceTypeId ?? serviceVariants[0].serviceTypeId),
      serviceVariantId: String(snapshot.serviceVariantId ?? serviceVariants[0].id),
      createdById: userId,
      startsAt: clientStartsAt,
      endsAt: clientEndsAt,
      status: "CONFIRMED",
      source: "THERAPIST_CREATED",
      massageCapacityMinutes,
      notes,
      serviceItems: {
        create: composition.items.map((item, index) => ({
          serviceTypeId: item.serviceTypeId ?? undefined,
          serviceVariantId: item.serviceVariantId ?? undefined,
          sortOrder: item.sortOrder,
          massageCapacityMinutes: massageCapacityItems[index] ?? 0,
          serviceName: item.serviceName,
          serviceVariantName: item.serviceVariantName,
          serviceCategory: item.serviceCategory,
          serviceColor: item.serviceColor,
          serviceDurationMinutes: item.serviceDurationMinutes,
          serviceProcessingMinutes: item.serviceProcessingMinutes,
          serviceBufferBeforeMinutes: item.serviceBufferBeforeMinutes,
          serviceBufferAfterMinutes: item.serviceBufferAfterMinutes,
          servicePriceCents: item.servicePriceCents,
          serviceCurrency: item.serviceCurrency,
        })),
      },
    },
  })

  const resourceIds = [...new Set(resourceBookings.map(({ resourceId }) => resourceId))]
  if (resourceIds.length > 0) {
    await tx.calendarResourceBooking.createMany({
      data: resourceBookings.map((booking) => ({ eventId: event.id, ...booking })),
      skipDuplicates: true,
    })
  }

  await writeCalendarAuditAndNotifications(tx, {
    practiceId,
    eventId: event.id,
    actorUserId: userId,
    action: plan.auditAction,
    recipientUserIds: [practiceClient.userId, therapistId].filter((recipientUserId): recipientUserId is string => Boolean(recipientUserId)),
    payload: { title, serviceCount: composition.items.length, therapistId, practiceClientId: practiceClient.id, resourceIds },
  })
  return { eventId: event.id, appointmentId: appointment.id }
}

async function createAppointmentMutation(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const therapistId = fieldString(formData, "therapistId")
  const walkInId = fieldString(formData, "walkInId")
  const practiceClientId = fieldString(formData, "practiceClientId")
  const newClientName = fieldString(formData, "newClientName")
  const newClientEmail = fieldString(formData, "newClientEmail")
  const newClientPhone = fieldString(formData, "newClientPhone")
  const serviceTypeId = fieldString(formData, "serviceTypeId")
  const serviceVariantIds = selectedServiceVariantIds(formData)
  const fixedLocationId = fieldString(formData, "fixedLocationId") || null
  const allowOutsideAvailability = !walkInId && fieldBoolean(formData, "allowOutsideAvailability")
  const practice = await getPracticeOrThrow(practiceId)
  await assertCalendarFlowAccess({ flow: "APPOINTMENT", practiceId, userId, targetUserId: therapistId })
  await assertCalendarLocationChange(prisma, practiceId, userId, fixedLocationId)
  const venue = fixedLocationId ? await prisma.practiceFixedLocation.findFirst({ where: { id: fixedLocationId, practiceId } }) : null
  if (fixedLocationId && !venue) throw new Error("Choose a valid appointment location.")
  const appointmentTimezone = venue?.timezone ?? practice.timezone
  const startsAt = localDateTimeToUtc(fieldString(formData, "startsAt"), appointmentTimezone)
  const notes = walkInId ? null : operationalCalendarNote(formData)

  await assertPracticeTherapist(practiceId, therapistId)

  if ((serviceVariantIds.length === 0 && !serviceTypeId) || !startsAt) {
    throw new Error("Choose a client, service, therapist, and valid appointment time.")
  }

  const serviceVariants = serviceVariantIds.length > 0
    ? await getServiceVariantsForScheduling({ practiceId, serviceVariantIds, providerUserId: therapistId })
    : [await getServiceVariantForScheduling({ practiceId, serviceTypeId, providerUserId: therapistId })]

  const endsAt = serviceCompositionEndTime(startsAt, serviceVariants)
  let createdEventId = ""

  await prisma.$transaction(async (tx) => {
    await lockPractitionerCalendar(tx, [therapistId])
    await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
    // The practice lock serializes booking retries with status changes at reception.
    const arrival = walkInId ? await getWalkInForChange(tx, practiceId, userId, walkInId) : null
    if (arrival) {
      if (arrival.fixedLocationId !== fixedLocationId) throw new WalkInQueueError("Book this walk-in at its arrival location.")
      if (arrival.status === "BOOKED") return
      if (arrival.status !== "WAITING") throw new WalkInQueueError("This walk-in is no longer waiting.")
    }
    const variants = await lockServiceResourceCatalog(tx, practiceId, serviceVariants.map(({ id }) => id))
    const originals = new Map(serviceVariants.map((variant) => [variant.id, variant]))
    if (variants.length !== serviceVariants.length || variants.some((current) => {
      const original = originals.get(current.id)
      return !original || +current.updatedAt !== +original.updatedAt || +current.serviceType.updatedAt !== +original.serviceType.updatedAt
    })) {
      throw new Error("A selected service changed. Reload the appointment form and try again.")
    }
    const currentById = new Map(variants.map((variant) => [variant.id, variant]))
    const resourceSlots = staffAppointmentResourceSlots(serviceVariants.map(({ id }) => currentById.get(id)!), practiceId, startsAt, endsAt)
    await lockAppointmentSchedulingRows(tx, {
      practiceId, therapistId, resourceIds: resourceSlots.flatMap(({ requirements }) => requirements.flatMap(({ candidates }) => candidates)),
      startsAt, endsAt, practitionerLocked: true, requirePracticeTherapist: true,
      operator: { userId, roles: STAFF_ROLES },
    })
    await assertCalendarLocationChange(tx, practiceId, userId, fixedLocationId)
    if (venue) {
      const current = await tx.practiceFixedLocation.findFirst({
        where: { id: venue.id, practiceId, updatedAt: venue.updatedAt }, select: { id: true },
      })
      if (!current) throw new Error("The location changed. Reload the appointment form and try again.")
    }
    if (arrival) {
      // The current minute is still a valid immediate start from the datetime-local field.
      if (+startsAt < Math.floor(Date.now() / 60_000) * 60_000) throw new WalkInQueueError("Choose a current or future appointment time.")
    }
    // The provider override applies only to the provider's availability.
    if (venue && !fixedLocationAvailability({ ...venue, weeklyHours: fixedLocationHours(venue.weeklyHours) })(startsAt, endsAt)) {
      throw new CalendarReservationConflictError("The location is closed during part of this appointment.")
    }
    await assertProviderAvailability({
      db: tx,
      practiceId,
      therapistId,
      startsAt,
      endsAt,
      timezone: practice.timezone,
      spanLocalDays: Boolean(venue),
      allowOutsideAvailability,
    })
    await assertNoCalendarEventConflict({ db: tx, ownerUserId: therapistId, startsAt, endsAt })
    const resourceBookings = (await allocateLockedCalendarResourceWindows(tx, practiceId, resourceSlots)).flat()
    await assertNoResourceWindowConflict({ db: tx, windows: resourceBookings })

    // A name-only arrival needs a practice client record for the appointment, without an account.
    const practiceClient = arrival ? await tx.practiceClient.create({
      data: { practiceId, displayName: arrival.clientName },
      select: { id: true, userId: true },
    }) : await ensureAppointmentPracticeClient(tx, {
      practiceId,
      practiceClientId,
      displayName: newClientName,
      email: newClientEmail,
      phone: newClientPhone,
    })

    const phased = variants.some(configuredRoomMove)
    const finalVariant = serviceVariants[serviceVariants.length - 1]
    const clientStartsAt = phased ? new Date(+startsAt + serviceVariants[0].bufferBeforeMinutes * 60_000) : startsAt
    const clientEndsAt = phased ? new Date(+endsAt - (finalVariant.bufferAfterMinutes + finalVariant.processingMinutes) * 60_000) : endsAt
    const { eventId, appointmentId } = await writeStaffAppointment(tx, {
      practiceId, therapistId, userId, venue, timezone: appointmentTimezone, notes, serviceVariants,
      startsAt, endsAt, clientStartsAt, clientEndsAt, resourceBookings,
    }, practiceClient)
    createdEventId = eventId
    if (arrival) {
      await tx.practiceWalkIn.update({
        where: { id: arrival.id },
        data: { status: "BOOKED", appointmentId },
      })
    } else {
      await closeConfirmedBookingWaitlistEntries(tx, appointmentId)
    }
  })

  if (createdEventId) {
    await pushCalendarEventToGoogleBestEffort(createdEventId)
  }

  revalidateCalendarRoutes(practice.slug)
  if (walkInId) {
    revalidatePath("/calendar/walk-ins")
    return walkInQueuePath(practiceId)
  }
  // Return to the authorized workspace that received the new item.
  return `/calendar?practice=${encodeURIComponent(practiceId)}`
}

export async function createAppointment(formData: FormData) {
  const redirectTo = await createAppointmentMutation(formData)
  redirect(redirectTo)
}

export async function createAppointmentForm(
  _previousState: AppointmentActionState,
  formData: FormData,
): Promise<AppointmentActionState> {
  let redirectTo = "/calendar"

  try {
    redirectTo = await createAppointmentMutation(formData)
  } catch (error) {
    if (error instanceof OutsideProviderAvailabilityError && !fieldString(formData, "walkInId")) {
      return {
        status: "outside-availability",
        message: error.message,
        overrideKey: fieldString(formData, "overrideKey"),
      }
    }

    return {
      status: "error",
      message: error instanceof Error ? error.message : "Appointment creation failed.",
    }
  }

  redirect(redirectTo)
}

export async function createPersonalEvent(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const therapistId = fieldString(formData, "therapistId")
  const practice = await getPracticeOrThrow(practiceId)
  const startsAt = localDateTimeToUtc(fieldString(formData, "startsAt"), practice.timezone)
  const endsAt = localDateTimeToUtc(fieldString(formData, "endsAt"), practice.timezone)
  const reason = fieldString(formData, "reason")
  const returnTo = fieldString(formData, "returnTo") || `/calendar?practice=${encodeURIComponent(practiceId)}`

  await assertPracticeTherapist(practiceId, therapistId)
  await assertCalendarFlowAccess({ flow: "PERSONAL", practiceId, userId, targetUserId: therapistId })

  if (!startsAt || !endsAt || endsAt <= startsAt) {
    throw new Error("Use a valid personal event start and end time.")
  }

  const title = reason || "Blocked time"
  const plan = buildCalendarCreationPlan({
    flow: "PERSONAL",
    practiceId,
    actorUserId: userId,
    targetUserId: therapistId,
    startsAt,
    endsAt,
    title,
    timezone: practice.timezone,
    visibility: "PRIVATE",
  })
  let createdEventId = ""

  await prisma.$transaction(async (tx) => {
    await lockAppointmentSchedulingRows(tx, {
      practiceId, therapistId, resourceIds: [], startsAt, endsAt, requirePracticeTherapist: true,
      operator: { userId, roles: STAFF_ROLES },
    })
    await assertCalendarLocationChange(tx, practiceId, userId, null)
    await assertNoCalendarEventConflict({ db: tx, ownerUserId: therapistId, startsAt, endsAt })

    const event = await tx.calendarEvent.create({ data: plan.event as Prisma.CalendarEventUncheckedCreateInput })
    createdEventId = event.id

    await tx.calendarBlock.create({
      data: {
        eventId: event.id,
        practiceId,
        therapistId,
        startsAt,
        endsAt,
        reason: reason || null,
      },
    })

    await writeCalendarAuditAndNotifications(tx, {
      practiceId,
      eventId: event.id,
      actorUserId: userId,
      action: plan.auditAction,
      recipientUserIds: userId === therapistId ? [] : [therapistId],
      payload: { title, therapistId },
    })
  })

  if (createdEventId) {
    await pushCalendarEventToGoogleBestEffort(createdEventId)
  }

  revalidateCalendarRoutes(practice.slug)
  redirect(returnTo)
}

export async function createCalendarBlock(formData: FormData) {
  await createPersonalEvent(formData)
}

export type CreateClassState = { message?: string }

class ClassPublicationError extends Error {}

export async function createClass(_previousState: CreateClassState, formData: FormData): Promise<CreateClassState> {
  let rosterPath: string
  try {
    rosterPath = await createClassMutation(formData)
  } catch (error) {
    unstable_rethrow(error)
    if (error instanceof ClassPublicationError || error instanceof ClassScheduleError
      || error instanceof CalendarReservationConflictError || error instanceof OutsideProviderAvailabilityError
      || error instanceof ExternalCalendarBusyConflictError) {
      return { message: error.message }
    }
    return { message: "Could not create the class. Verify the selected service, instructor, and time." }
  }
  redirect(rosterPath)
}

/** Publish all selected dates together, with separate events and buffered reservations per session. */
async function createClassMutation(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const instructorId = fieldString(formData, "instructorId")
  const serviceVariantId = fieldString(formData, "serviceVariantId")
  const roomResourceId = fieldString(formData, "roomResourceId")
  const capacity = Number(fieldString(formData, "capacity"))
  const clientVisible = fieldBoolean(formData, "clientVisible")
  const classPayment = fieldString(formData, "classPayment")
  const attendeePaidEnabled = classPayment === "attendee"
  const paidGroup = attendeePaidEnabled || classPayment === "organizer" || fieldBoolean(formData, "paidGroup")
  const practice = await getPracticeOrThrow(practiceId)

  await assertPracticeTherapist(practiceId, instructorId)
  await assertPracticeAccess(practiceId, userId, PRACTICE_SCHEDULING_ROLES)

  const firstStart = fieldString(formData, "startsAt")
  const repeat = fieldString(formData, "repeat")
  const recurring = repeat !== "" && repeat !== "none"
  const courseEnrollmentEnabled = fieldBoolean(formData, "courseEnrollmentEnabled")
  const courseDropInAllowed = fieldBoolean(formData, "courseDropInAllowed")
  if (courseEnrollmentEnabled && (!recurring || !clientVisible || paidGroup)) {
    throw new ClassPublicationError("Offer full-course enrollment on a client-facing series without online payment.")
  }
  if (courseDropInAllowed && !courseEnrollmentEnabled) {
    throw new ClassPublicationError("Enable full-course enrollment to choose whether to allow drop-ins.")
  }
  if (recurring && fieldString(formData, "scheduleTimezone") !== practice.timezone) {
    throw new ClassPublicationError("The practice time zone changed. Reload the form to review the schedule.")
  }
  const series = recurring
    ? buildRecurringClassSchedule(firstStart, repeat, fieldString(formData, "sessionCount"), practice.timezone)
    : null
  const classStart = series?.sessions[0].startsAt ?? localDateTimeToUtc(firstStart, practice.timezone)
  if (!serviceVariantId || !classStart) throw new ClassPublicationError("Choose a class service and valid start time.")
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 2147483647) {
    throw new ClassPublicationError("Enter a valid seat capacity.")
  }
  if (clientVisible && !roomResourceId) throw new ClassPublicationError("Choose a room for this client-facing class.")

  const serviceVariant = await getServiceVariantForScheduling({ practiceId, serviceVariantId, providerUserId: instructorId, classEligible: true })
  const snapshot = serviceSnapshotForCreate(serviceVariant)
  if (paidGroup) {
    const { validClassGroupSeatPrice } = await import("@/lib/practice-payments/class-group-checkout")
    if (!clientVisible || !validClassGroupSeatPrice(snapshot.servicePriceCents, snapshot.serviceCurrency)) {
      throw new ClassPublicationError("Publish the class with a service variant that has a supported USD price per seat.")
    }
  }
  const reservations = (series?.sessions ?? [{ date: firstStart.slice(0, 10), startsAt: classStart }])
    .map(({ date, startsAt: sessionStart }) => {
      const startsAt = new Date(+sessionStart - snapshot.serviceBufferBeforeMinutes * 60_000)
      return { date, startsAt, endsAt: calculateServiceEndTime({ startsAt, variant: serviceVariant }) }
    })
  const title = fieldString(formData, "title") || `${snapshot.serviceName} class`
  if (title.length > 120) throw new ClassPublicationError("Enter a class title of 120 characters or fewer.")
  const eventIds = await prisma.$transaction(async (tx) => {
    await lockPractitionerCalendar(tx, [instructorId])
    await lockCalendarOperatorAccess(tx, practiceId, userId, PRACTICE_SCHEDULING_ROLES)
    const variants = await lockServiceResourceCatalog(tx, practiceId, [serviceVariant.id])
    if (!variants[0] || +variants[0].updatedAt !== +serviceVariant.updatedAt
      || +variants[0].serviceType.updatedAt !== +serviceVariant.serviceType.updatedAt) {
      throw new ClassPublicationError("The class service changed. Reload the form and try again.")
    }
    const requirements = combinedStaffResourceRequirements(variants, practiceId, roomResourceId ? [roomResourceId] : [])
    await lockAppointmentSchedulingRows(tx, {
      practiceId, therapistId: instructorId, resourceIds: requirements.flat(), practitionerLocked: true, requirePracticeTherapist: true,
      startsAt: reservations[0].startsAt,
      endsAt: reservations[reservations.length - 1].endsAt,
      prepaymentSlots: reservations,
      operator: { userId, roles: PRACTICE_SCHEDULING_ROLES },
    })
    await assertCalendarLocationChange(tx, practiceId, userId, null)
    if (paidGroup) {
      const { canPublishClassGroupPayment } = await import("@/lib/practice-payments/class-group-service")
      const policy = await tx.bookingPolicy.findUnique({ where: { practiceId }, select: { allowBookingForOthers: true } })
      if (!policy?.allowBookingForOthers || !await canPublishClassGroupPayment(practiceId, tx)) {
        throw new ClassPublicationError("This practice needs booking for others and a confirmed Stripe seller to publish paid seats.")
      }
    }
    if (series) {
      const currentPractice = await tx.practice.findUnique({ where: { id: practiceId }, select: { timezone: true } })
      if (currentPractice?.timezone !== practice.timezone) {
        throw new ClassPublicationError("The practice time zone changed. Reload the form to review the schedule.")
      }
    }
    const room = roomResourceId ? await tx.calendarResource.findFirst({
      where: { id: roomResourceId, practiceId, active: true }, select: { id: true, name: true },
    }) : null
    if (roomResourceId && !room) throw new ClassPublicationError("Choose an active room from this practice.")

    const seriesRow = series ? await tx.calendarClassSeries.create({
      data: {
        practiceId, firstStartsAt: classStart, timezone: practice.timezone,
        intervalWeeks: series.intervalWeeks, sessionCount: reservations.length,
        courseEnrollmentEnabled, courseDropInAllowed,
      },
      select: { id: true },
    }) : null
    const createdIds = []
    for (const [index, { date, startsAt, endsAt }] of reservations.entries()) {
      let resourceIds: string[]
      try {
        const [allocation] = await allocateLockedCalendarResources(tx, practiceId, [{ startsAt, endsAt, requirements }])
        resourceIds = allocation
        await assertProviderAvailability({ db: tx, practiceId, therapistId: instructorId, startsAt, endsAt, timezone: practice.timezone })
        await assertNoCalendarEventConflict({ db: tx, ownerUserId: instructorId, startsAt, endsAt })
        await assertNoResourceConflict({ db: tx, resourceIds, startsAt, endsAt })
      } catch (error) {
        if (series && (error instanceof CalendarReservationConflictError || error instanceof OutsideProviderAvailabilityError
          || error instanceof ExternalCalendarBusyConflictError)) {
          throw new ClassPublicationError(`Session on ${date} could not be created. ${error.message}`)
        }
        throw error
      }
      const plan = buildCalendarCreationPlan({
        flow: "CLASS", practiceId, actorUserId: userId, targetUserId: instructorId, startsAt, endsAt, title,
        timezone: practice.timezone, visibility: clientVisible ? "CLIENT_VISIBLE" : "PRACTICE",
      })
      const event = await tx.calendarEvent.create({ data: plan.event as Prisma.CalendarEventUncheckedCreateInput })
      await tx.calendarClass.create({
        data: {
          eventId: event.id,
          instructorId,
          serviceTypeId: serviceVariant.serviceTypeId,
          serviceVariantId: serviceVariant.id,
          ...(seriesRow ? { seriesId: seriesRow.id, seriesPosition: index + 1 } : {}),
          capacity,
          roomResourceId: room?.id,
          roomResource: room?.name,
          clientVisible,
          ...(paidGroup ? { groupSeatPriceCents: snapshot.servicePriceCents, attendeePaidEnabled } : {}),
          ...snapshot,
        },
      })
      if (resourceIds.length > 0) {
        await tx.calendarResourceBooking.createMany({
          data: resourceIds.map((resourceId) => ({ eventId: event.id, resourceId, startsAt, endsAt })),
          skipDuplicates: true,
        })
      }
      await writeCalendarAuditAndNotifications(tx, {
        practiceId,
        eventId: event.id,
        actorUserId: userId,
        action: plan.auditAction,
        recipientUserIds: userId === instructorId ? [] : [instructorId],
        payload: { title, instructorId, capacity, roomResourceId: room?.id, serviceTypeId: serviceVariant.serviceTypeId, serviceVariantId: serviceVariant.id, resourceIds,
          ...(courseEnrollmentEnabled ? { courseEnrollmentEnabled, courseDropInAllowed } : {}),
        },
      })
      createdIds.push(event.id)
    }
    return createdIds
  }, series ? { timeout: 20_000 } : undefined)

  if (series) {
    after(async () => {
      for (const id of eventIds) await pushCalendarEventToGoogleBestEffort(id)
    })
  } else {
    await pushCalendarEventToGoogleBestEffort(eventIds[0])
  }
  revalidateCalendarRoutes(practice.slug)
  return classRosterPath(eventIds[0])
}

export async function createReminder(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const targetUserId = fieldString(formData, "targetUserId")
  const title = fieldString(formData, "title") || "Reminder"
  const relatedKind = fieldString(formData, "relatedKind")
  const relatedId = fieldString(formData, "relatedId")
  const practice = await getPracticeOrThrow(practiceId)
  const startsAt = localDateTimeToUtc(fieldString(formData, "startsAt"), practice.timezone)

  await assertPracticeTherapist(practiceId, targetUserId)
  await assertCalendarFlowAccess({ flow: "REMINDER", practiceId, userId, targetUserId })

  if (!startsAt) {
    throw new Error("Use a valid reminder time.")
  }

  const endsAt = new Date(startsAt.getTime() + 15 * 60_000)
  const plan = buildCalendarCreationPlan({
    flow: "REMINDER",
    practiceId,
    actorUserId: userId,
    targetUserId,
    startsAt,
    endsAt,
    title,
    timezone: practice.timezone,
    visibility: userId === targetUserId ? "PRIVATE" : "PRACTICE",
  })

  await prisma.$transaction(async (tx) => {
    const { role } = await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
    await assertCalendarLocationChange(tx, practiceId, userId, null)
    if (!canCreateCalendarFlow({ flow: "REMINDER", role, actorUserId: userId, targetUserId })) {
      throw new Error("You do not have access to create this calendar item.")
    }
    await assertPracticeTherapist(practiceId, targetUserId, tx)
    const event = await tx.calendarEvent.create({ data: plan.event as Prisma.CalendarEventUncheckedCreateInput })

    await tx.calendarReminder.create({
      data: {
        eventId: event.id,
        relatedKind: relatedKind || null,
        relatedId: relatedId || null,
        payload: sanitizeCalendarAuditMetadata({ title, relatedKind, relatedId }) as Prisma.InputJsonValue,
      },
    })

    await writeCalendarAuditAndNotifications(tx, {
      practiceId,
      eventId: event.id,
      actorUserId: userId,
      action: plan.auditAction,
      recipientUserIds: userId === targetUserId ? [] : [targetUserId],
      payload: { title, relatedKind, relatedId },
    })
  })

  revalidateCalendarRoutes(practice.slug)
  redirect(`/calendar?practice=${encodeURIComponent(practiceId)}`)
}

/** Reserve a legacy single-service request when the current practice rules fit the form. */
export async function requestAppointment(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const therapistId = fieldString(formData, "therapistId")
  const serviceVariantId = fieldString(formData, "serviceVariantId")
  const serviceTypeId = fieldString(formData, "serviceTypeId")
  const startsAtValue = fieldString(formData, "startsAt")

  if (!practiceId || !therapistId || (!serviceVariantId && !serviceTypeId) || !startsAtValue) {
    throw new Error("Choose an available appointment time.")
  }
  if (await appointmentPilotBookingAccess(prisma, practiceId, userId) !== "public") {
    throw new Error("Use the practice booking page to request an appointment.")
  }

  const [practice, serviceVariant, user] = await Promise.all([
    getPracticeOrThrow(practiceId),
    getServiceVariantForScheduling({ practiceId, serviceVariantId, serviceTypeId, providerUserId: therapistId, clientVisible: true }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true },
    }),
  ])

  const startsAt = localDateTimeToUtc(startsAtValue, practice.timezone)
  if (!startsAt) {
    throw new Error("Choose an available appointment time.")
  }

  await assertPracticeTherapist(practiceId, therapistId)
  await assertCalendarFlowAccess({ flow: "CLIENT_REQUEST", practiceId, userId, targetUserId: therapistId, isClientSelf: true })

  const endsAt = calculateServiceEndTime({ startsAt, variant: serviceVariant })
  const snapshot = serviceSnapshotForCreate(serviceVariant)

  const staffRecipients = await prisma.practiceMembership.findMany({
    where: {
      practiceId,
      role: { in: ["OWNER", "STAFF"] },
    },
    select: { userId: true },
  })
  let createdEventId = ""

  await prisma.$transaction(async (tx) => {
    await lockPractitionerCalendar(tx, [therapistId])
    // Checkout takes the practice fence before the booking hold.
    const paymentMode = await lockedBookingPaymentMode(tx, practiceId)
    if (requiresOnlineBookingPayment(paymentMode)) {
      throw new Error("Use this practice’s public booking page to review and accept the payment or card terms.")
    }
    // The legacy request form has no venue field. Published venues use the public booking venue and hours checks.
    if (await tx.practiceFixedLocation.findFirst({ where: { practiceId, published: true }, select: { id: true } })) {
      throw new Error("Use this practice’s public booking page to choose an appointment location.")
    }
    const [policy] = await tx.$queryRaw<Array<{ approvalMode: string; clientEligibility: BookingClientEligibility }>>`
      SELECT "approvalMode"::text AS "approvalMode", "clientEligibility"::text AS "clientEligibility"
      FROM "BookingPolicy" WHERE "practiceId" = ${practiceId} FOR SHARE
    `
    const variants = await lockServiceResourceCatalog(tx, practiceId, [serviceVariant.id])
    const currentVariant = variants[0]
    if (!currentVariant?.clientVisible || !currentVariant.serviceType.clientVisible
      || +currentVariant.updatedAt !== +serviceVariant.updatedAt || +currentVariant.serviceType.updatedAt !== +serviceVariant.serviceType.updatedAt) {
      throw new Error("The service changed. Reload the appointment form and try again.")
    }
    // The legacy entry point must honor the same online admission rule as public booking.
    if (!publicServiceCanSchedule(currentVariant.serviceType.publicEntryAction, policy?.approvalMode ?? "MANUAL")) {
      throw new Error("This service does not accept online appointment requests.")
    }
    if (currentVariant.serviceType.bookingRole !== "PRIMARY") {
      throw new Error("Choose a primary service before add-ons.")
    }
    const { serviceType } = await tx.serviceVariant.findUniqueOrThrow({
      where: { id: currentVariant.id },
      select: { serviceType: { select: { cancellationPolicy: true } } },
    })
    // Send services with cancellation terms to the form that records the client's review.
    if (serviceType.cancellationPolicy?.trim()) {
      throw new Error("Use this practice’s public booking page to review and accept the current cancellation terms.")
    }
    if (!(await bookingClientIsEligible(tx, practiceId, policy?.clientEligibility ?? "ANY_CLIENT", { userId }))) {
      throw new Error("Client scheduling is unavailable for this practice.")
    }
    const resourceSlots = staffAppointmentResourceSlots(variants, practiceId, startsAt, endsAt)
    await lockAppointmentSchedulingRows(tx, {
      practiceId, therapistId, resourceIds: resourceSlots.flatMap(({ requirements }) => requirements.flatMap(({ candidates }) => candidates)), startsAt, endsAt, practitionerLocked: true, requirePracticeTherapist: true,
    })
    const [resourceBookings] = await allocateLockedCalendarResourceWindows(tx, practiceId, resourceSlots)
    const resourceIds = resourceBookings.map(({ resourceId }) => resourceId)
    const ownership = await snapshotAppointmentOwnership(tx, practiceId, therapistId)
    if (!(await hasPracticeClientScheduling(tx, practiceId))) {
      throw new Error("Client scheduling is unavailable for this practice.")
    }
    const [bookingPolicy, providerPolicy] = await Promise.all([
      tx.bookingPolicy.findUnique({ where: { practiceId } }),
      tx.providerBookingPolicy.findUnique({ where: { practiceId_providerUserId: { practiceId, providerUserId: therapistId } } }),
    ])
    if (!bookingPolicy?.enabled || !isPublicBookingProvider(bookingPolicy.publicRosterConfigured, providerPolicy ?? undefined)) {
      throw new Error("Client scheduling is unavailable for this practice.")
    }
    await assertProviderAvailability({ db: tx, practiceId, therapistId, startsAt, endsAt, timezone: practice.timezone })
    await assertNoCalendarEventConflict({ db: tx, ownerUserId: therapistId, startsAt, endsAt })
    await assertNoResourceWindowConflict({ db: tx, windows: resourceBookings })

    const practiceClient = await tx.practiceClient.upsert({
      where: {
        practiceId_userId: {
          practiceId,
          userId,
        },
      },
      create: {
        practiceId,
        userId,
        displayName: user?.name ?? null,
        email: user?.email ?? null,
      },
      update: {
        displayName: user?.name ?? undefined,
        email: user?.email ?? undefined,
      },
    })

    const plan = buildCalendarCreationPlan({
      flow: "CLIENT_REQUEST",
      practiceId,
      actorUserId: userId,
      targetUserId: therapistId,
      startsAt,
      endsAt,
      title: snapshot.serviceName,
      timezone: practice.timezone,
      visibility: "PRACTICE",
    })

    const event = await tx.calendarEvent.create({ data: plan.event as Prisma.CalendarEventUncheckedCreateInput })
    createdEventId = event.id

    await tx.appointment.create({
      data: {
        eventId: event.id,
        practiceId,
        therapistId,
        ...ownership,
        practiceClientId: practiceClient.id,
        serviceTypeId: serviceVariant.serviceTypeId,
        serviceVariantId: serviceVariant.id,
        createdById: userId,
        startsAt: configuredRoomMove(currentVariant) ? new Date(+startsAt + serviceVariant.bufferBeforeMinutes * 60_000) : startsAt,
        endsAt: configuredRoomMove(currentVariant) ? new Date(+endsAt - (serviceVariant.bufferAfterMinutes + serviceVariant.processingMinutes) * 60_000) : endsAt,
        status: "REQUESTED",
        source: "CLIENT_REQUEST",
        ...snapshot,
        serviceItems: {
          create: [{
            serviceTypeId: serviceVariant.serviceTypeId,
            serviceVariantId: serviceVariant.id,
            sortOrder: 0,
            ...snapshot,
          }],
        },
      },
    })

    if (resourceIds.length > 0) {
      await tx.calendarResourceBooking.createMany({
        data: resourceBookings.map((booking) => ({ eventId: event.id, ...booking })),
        skipDuplicates: true,
      })
    }

    await writeCalendarAuditAndNotifications(tx, {
      practiceId,
      eventId: event.id,
      actorUserId: userId,
      action: plan.auditAction,
      recipientUserIds: [therapistId, ...staffRecipients.map((recipient) => recipient.userId)],
      payload: { title: snapshot.serviceName, serviceTypeId: serviceVariant.serviceTypeId, serviceVariantId: serviceVariant.id, therapistId, practiceClientId: practiceClient.id, resourceIds },
    })
  })

  if (createdEventId) {
    await pushCalendarEventToGoogleBestEffort(createdEventId)
  }

  revalidateCalendarRoutes(practice.slug)
  redirect("/calendar")
}

export async function updateAppointmentRequestStatus(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const appointmentId = fieldString(formData, "appointmentId")
  const nextStatus = fieldString(formData, "status")

  if (nextStatus !== "CONFIRMED" && nextStatus !== "CANCELLED") {
    throw new Error("Choose confirm or decline for this appointment request.")
  }

  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      event: {
        include: {
          resourceBookings: { select: { resourceId: true, startsAt: true, endsAt: true } },
        },
      },
      practice: { select: { slug: true, timezone: true } },
      practiceClient: { select: { userId: true } },
      bookingGroup: { select: {
        prepayment: { select: { bookingGroupId: true } }, replacement: { select: { bookingGroupId: true } },
        couplesBooking: true, successiveVisitOptionKey: true, concurrentPackageOptionKey: true, concurrentPackageName: true,
      } },
      serviceType: { select: { name: true } },
    },
  })

  if (!appointment || appointment.status !== "REQUESTED") {
    throw new Error("Choose an active appointment request.")
  }
  if (!canAccessAppointmentPilotRecord("owner", userId, appointment.practiceId)) {
    throw new Error("Choose an active appointment request.")
  }

  const roles = isAppointmentPilotPractice(appointment.practiceId) ? ["OWNER"] : STAFF_ROLES
  const membership = await assertPracticeAccess(appointment.practiceId, userId, roles)
  if (membership.role === "THERAPIST" && appointment.therapistId !== userId) {
    throw new Error("You can only review requests for your own schedule.")
  }

  await assertCalendarLocationChange(prisma, appointment.practiceId, userId, appointment.fixedLocationId)
  const prepayment = appointment.bookingGroup?.prepayment
  if (prepayment) {
    await prisma.$transaction(async (tx) => {
      const current = await lockCalendarOperatorAccess(tx, appointment.practiceId, userId, roles)
      if (nextStatus === "CONFIRMED") {
        // Approval opens checkout for a paid replacement, which may release the original later.
        const move = await tx.bookingReplacement.findUnique({
          where: { bookingGroupId: prepayment.bookingGroupId },
          select: { originalAppointment: { select: {
            practiceId: true, fixedLocationId: true, therapistId: true,
            bookingGroup: { select: { appointments: { select: { practiceId: true, fixedLocationId: true, therapistId: true } } } },
          } } },
        })
        if (move) {
          const original = move.originalAppointment
          const source = original ? original.bookingGroup?.appointments ?? [original] : []
          if (source.some((row) => row.practiceId !== appointment.practiceId
            || (current.role === "THERAPIST" && row.therapistId !== userId))) {
            throw new Error("This appointment request is no longer available for review.")
          }
          await assertCalendarLocationChange(tx, appointment.practiceId, userId, ...source.map((row) => row.fixedLocationId))
        }
      }
      await reviewBookingPrepayment(tx, prepayment.bookingGroupId, appointment.practiceId, userId, current.role,
        nextStatus === "CONFIRMED", (locations) => assertCalendarLocationChange(tx, appointment.practiceId, userId, ...locations))
    })
    revalidateCalendarRoutes(appointment.practice.slug)
    redirect(`/calendar/requests?practice=${encodeURIComponent(appointment.practiceId)}`)
  }

  const auditAction = nextStatus === "CONFIRMED" ? "calendar.appointment.confirm" : "calendar.appointment.decline"
  const notificationAction = nextStatus === "CONFIRMED" ? "APPOINTMENT_CONFIRMED" : "APPOINTMENT_DECLINED"
  const replacement = appointment.bookingGroup?.replacement
  const couplesBooking = appointment.bookingGroup?.couplesBooking === true
  const successiveVisit = Boolean(appointment.bookingGroup?.successiveVisitOptionKey)
  const concurrentPackage = appointment.bookingGroup?.concurrentPackageName
  const groupedVisit = couplesBooking || successiveVisit || Boolean(appointment.bookingGroup?.concurrentPackageOptionKey)
  const linkedGroupId = replacement?.bookingGroupId ?? (groupedVisit ? appointment.bookingGroupId : null)
  const rows = linkedGroupId ? await prisma.appointment.findMany({
    where: { bookingGroupId: linkedGroupId, practiceId: appointment.practiceId, practiceClientId: appointment.practiceClientId },
    include: { event: { include: { resourceBookings: { select: { resourceId: true, startsAt: true, endsAt: true } } } },
      practiceClient: { select: { userId: true } }, serviceType: { select: { name: true } } },
    orderBy: { bookingGroupOrder: "asc" },
  }) : [appointment]
  if (!rows.some(({ id }) => id === appointment.id)) throw new Error("Choose an active appointment request.")
  const reservations = rows.map((row) => ({
    therapistId: row.therapistId, resourceIds: row.event.resourceBookings.map(({ resourceId }) => resourceId),
    startsAt: row.event.startsAt, endsAt: row.event.endsAt,
  }))
  if (couplesBooking) {
    const [first, second] = reservations
    if (reservations.length !== 2 || first.therapistId === second.therapistId
      || +first.startsAt !== +second.startsAt || +first.endsAt !== +second.endsAt
      || first.resourceIds.length !== 1 || second.resourceIds.length !== 1 || first.resourceIds[0] !== second.resourceIds[0]) {
      throw new Error("This couples visit no longer has a complete shared reservation.")
    }
  }

  const requestEventIds = rows.map(({ eventId }) => eventId)
  const confirmBefore = linkedGroupId && nextStatus === "CONFIRMED"
    ? Math.min(...reservations.map(({ startsAt }) => +startsAt)) : undefined
  function assertConfirmationOpen() {
    if (confirmBefore !== undefined && Date.now() >= confirmBefore) {
      throw new Error("This appointment request is no longer available for review.")
    }
  }
  const { releasedOriginalEvents, waitlistReleaseId } = await prisma.$transaction(async (tx) => {
    // A decision on a linked visit applies to all its reservations.
    if (linkedGroupId) {
      await lockPractitionerCalendar(tx, reservations.map(({ therapistId }) => therapistId))
      // Paid reviews hold the practice lock before touching external calendar sources.
      const operator = await lockCalendarOperatorAccess(tx, appointment.practiceId, userId, roles)
      if (operator.role === "THERAPIST" && rows.some(({ therapistId }) => therapistId !== userId)) {
        throw new Error("You can only review requests for your own schedule.")
      }
      await sweepAppointmentSchedulingPrepayments(tx, reservations)
      await lockAppointmentSchedulingBusySources(tx, reservations.map(({ therapistId }) => therapistId))
    }
    for (const [index, row] of rows.entries()) {
      const reservation = reservations[index]
      await lockAppointmentSchedulingRows(tx, {
        ...reservation,
        practiceId: row.practiceId,
        eventIds: [row.eventId],
        operator: { userId, roles },
        practitionerLocked: Boolean(linkedGroupId),
        sequenceLocksHeld: Boolean(linkedGroupId),
        requirePracticeTherapist: Boolean(linkedGroupId) && nextStatus === "CONFIRMED",
      })
      const current = await tx.appointment.findFirst({
        where: {
          id: row.id, practiceId: row.practiceId, therapistId: row.therapistId,
          startsAt: row.startsAt, endsAt: row.endsAt, status: "REQUESTED",
          event: { status: "REQUESTED", ...(linkedGroupId && {
            updatedAt: row.event.updatedAt, blocksAvailability: true,
            ...(nextStatus === "CONFIRMED" && { startsAt: { gt: new Date() } }),
          }) },
          departures: { none: { state: { notIn: ["RESOLVED", "CANCELLED"] } } },
        },
        select: { id: true, fixedLocationId: true },
      })
      if (!current) throw new Error("This appointment request is no longer available for review.")
      await assertCalendarLocationChange(tx, row.practiceId, userId, current.fixedLocationId)
      if (nextStatus === "CONFIRMED") {
        if (linkedGroupId) {
          await assertProviderAvailability({ db: tx, ...reservation, practiceId: row.practiceId,
            timezone: appointment.practice.timezone, spanLocalDays: Boolean(current.fixedLocationId) })
        }
        if (couplesBooking && !await tx.calendarResource.findFirst({
          where: { id: reservation.resourceIds[0], practiceId: row.practiceId, active: true }, select: { id: true },
        })) throw new Error("The shared room is no longer available.")
        if (concurrentPackage && reservation.resourceIds.length && await tx.calendarResource.count({
          where: { id: { in: reservation.resourceIds }, practiceId: row.practiceId, active: true },
        }) !== new Set(reservation.resourceIds).size) {
          throw new Error("A package room or resource is no longer available.")
        }
        await assertNoCalendarEventConflict({
          db: tx, ownerUserId: row.therapistId, startsAt: reservation.startsAt, endsAt: reservation.endsAt, excludeEventId: row.eventId,
        })
        await assertNoResourceWindowConflict({ db: tx, windows: row.event.resourceBookings, excludeEventId: row.eventId,
          ...(couplesBooking && { excludeEventIds: requestEventIds }) })
      }
    }

    // Availability checks can take a linked reservation past its start.
    assertConfirmationOpen()
    // Snapshot declined requests before changing their status or releasing their resources.
    const decisionTime = new Date()
    const cancelledReservations = nextStatus === "CANCELLED" ? await captureWaitlistCancellationRelease(tx, requestEventIds, decisionTime) : []
    let releasedOriginalEvents: string[] = []
    if (linkedGroupId) {
      if (replacement && nextStatus === "CONFIRMED") {
        const originalEvents = await confirmClientBookingReplacement(tx, replacement.bookingGroupId, {
          confirmBefore,
          authorizeSource: async (source) => {
            const { role } = await assertCalendarLocationChange(tx, appointment.practiceId, userId, ...source.map((row) => row.fixedLocationId))
            if (role === "THERAPIST" && source.some((row) => row.therapistId !== userId)) {
              throw new Error("You can only review requests for your own schedule.")
            }
          },
        })
        if (!originalEvents?.length) throw new Error("The original appointment or reviewed replacement has changed. Decline the request and contact the client.")
        releasedOriginalEvents = originalEvents
      } else if (nextStatus === "CANCELLED") {
        await tx.calendarResourceBooking.deleteMany({ where: { eventId: { in: requestEventIds } } })
      }
      await tx.bookingGroup.update({ where: { id: linkedGroupId }, data: { status: nextStatus } })
    }
    for (const row of rows) {
      assertConfirmationOpen()
      await tx.calendarEvent.update({
        where: { id: row.eventId },
        data: { status: nextStatus, ...(linkedGroupId && nextStatus === "CANCELLED" && { blocksAvailability: false }) },
      })
      await tx.appointment.update({ where: { id: row.id }, data: { status: nextStatus } })
      if (nextStatus === "CANCELLED" && row.bookingGroupId && !groupedVisit) {
        await recordBookingCreditCancellation(tx, {
          practiceId: row.practiceId, purchaserUserId: row.practiceClient.userId, startsAt: row.startsAt, recordedAt: decisionTime,
          commitment: { appointmentId: row.id, bookingGroupId: row.bookingGroupId }, reason: "cancel",
        })
      }
      await writeCalendarAuditAndNotifications(tx, {
        practiceId: row.practiceId,
        eventId: row.eventId,
        actorUserId: userId,
        action: auditAction,
        recipientUserIds: [(!groupedVisit || row.bookingGroupOrder === 0) && row.practiceClient.userId,
          row.therapistId].filter((id): id is string => Boolean(id)),
        payload: {
          action: notificationAction,
          title: concurrentPackage || (couplesBooking ? "Couples visit" : successiveVisit ? "Multi-service visit" : row.serviceName ?? row.serviceType.name),
          appointmentId: row.id,
          startsAt: row.startsAt.toISOString(),
          endsAt: row.endsAt.toISOString(),
          timezone: row.bookingTimezone ?? row.event.timezone,
        },
      })
    }
    if (nextStatus === "CONFIRMED") {
      // Ordinary requests are reviewed one item at a time. The scheduling lock
      // serializes practice approvals, so the final item can confirm the group.
      if (appointment.bookingGroupId && !linkedGroupId) {
        await tx.bookingGroup.updateMany({
          where: {
            id: appointment.bookingGroupId,
            practiceId: appointment.practiceId,
            practiceClientId: appointment.practiceClientId,
            status: "REQUESTED",
            couplesBooking: false,
            prepayment: null,
            replacement: null,
            appointments: { some: {}, every: {
              practiceId: appointment.practiceId, practiceClientId: appointment.practiceClientId, status: "CONFIRMED",
              event: { practiceId: appointment.practiceId, kind: "APPOINTMENT", status: "CONFIRMED", blocksAvailability: true },
            } },
          },
          data: { status: "CONFIRMED" },
        })
      }
      await closeConfirmedBookingWaitlistEntries(tx, groupedVisit ? rows[0].id : appointment.id)
    }
    const waitlistReleaseId = await queueWaitlistCancellationRelease(tx, cancelledReservations)
    return { releasedOriginalEvents, waitlistReleaseId }
  })

  await Promise.all([...requestEventIds, ...releasedOriginalEvents].map((id) => pushCalendarEventToGoogleBestEffort(id)))
  const releaseIds = waitlistReleaseId ? [waitlistReleaseId, ...releasedOriginalEvents] : releasedOriginalEvents
  if (releaseIds.length) after(() => dispatchWaitlistCancellationReleases(releaseIds))

  revalidateCalendarRoutes(appointment.practice.slug)
  redirect(`/calendar/requests?practice=${encodeURIComponent(appointment.practiceId)}`)
}
