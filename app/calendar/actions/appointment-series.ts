import "server-only"

import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto"
import { Prisma } from "@prisma/client"
import { redirect, unstable_rethrow } from "next/navigation"
import { after } from "next/server"
import { buildAppointmentSeriesSchedule, MAX_APPOINTMENT_OCCURRENCES } from "@/lib/appointment-series-schedule"
import { appointmentSeriesPath } from "@/lib/appointment-series-display"
import { getAuthSecret } from "@/lib/auth-env"
import { closeConfirmedBookingWaitlistEntries } from "@/lib/booking-waitlist-resolution"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { ExternalCalendarBusyConflictError } from "@/lib/calendar-sync-conflicts"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { fixedLocationAvailability, fixedLocationHours } from "@/lib/fixed-practice-locations"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { prisma } from "@/lib/prisma"
import {
  assertCalendarFlowAccess, assertCalendarLocationChange, assertCanManageTherapistSchedule, assertPracticeTherapist,
  currentUserId, fieldString, lockCalendarOperatorAccess, operationalCalendarNote, STAFF_ROLES,
} from "./access"
import {
  assertNoCalendarEventConflict, assertNoResourceWindowConflict, assertProviderAvailability,
  CalendarReservationConflictError, lockAppointmentSchedulingRows, OutsideProviderAvailabilityError,
} from "./availability"
import { ensureAppointmentPracticeClient, writeStaffAppointment } from "./events"
import {
  lockServiceResourceCatalog, readCalendarResourceWindowAllocations, readServiceResourceCatalog, staffAppointmentResourceSlots,
} from "./resource-allocation"
import { revalidateCalendarRoutes } from "./revalidation"
import { getServiceVariantsForScheduling, selectedServiceVariantIds, serviceCompositionEndTime } from "./service-catalog"
import type { AppointmentActionState } from "./types"

function readSeriesInput(formData: FormData) {
  const serviceVariantIds = [...new Set(selectedServiceVariantIds(formData))].slice(0, 6)
  return {
    practiceId: fieldString(formData, "practiceId"),
    therapistId: fieldString(formData, "therapistId"),
    fixedLocationId: fieldString(formData, "fixedLocationId") || null,
    client: {
      practiceClientId: fieldString(formData, "practiceClientId"),
      displayName: fieldString(formData, "newClientName"),
      email: fieldString(formData, "newClientEmail"),
      phone: fieldString(formData, "newClientPhone"),
    },
    notes: operationalCalendarNote(formData),
    serviceVariantIds,
    firstLocalStart: fieldString(formData, "startsAt"),
    repeat: fieldString(formData, "appointmentRepeat"),
    count: fieldString(formData, "appointmentCount"),
  }
}
type SeriesInput = ReturnType<typeof readSeriesInput>
type Db = Prisma.TransactionClient

/** The review binds the exact submitted details and eligible positions to this actor. The token carries no customer data. */
function reviewSignature(userId: string, input: SeriesInput, receipt: string) {
  const secret = getAuthSecret()
  if (!secret) throw new Error("Appointment series preview is temporarily unavailable.")
  return createHmac("sha256", secret).update("appointment-series-preview-v1")
    .update(JSON.stringify([userId, input, receipt])).digest("hex")
}

function approvedSelection(userId: string, input: SeriesInput, formData: FormData) {
  const [id, revision, eligible = "", signature, ...rest] = fieldString(formData, "appointmentPreview").split(".")
  if (rest.length || !/^[0-9a-f-]{36}$/.test(id) || !/^[a-f0-9]{64}$/.test(revision)
    || !/^[a-f0-9]{64}$/.test(signature) || !/^\d+(,\d+)*$/.test(eligible)
    || !timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(reviewSignature(userId, input, `${id}.${revision}.${eligible}`), "hex"))) {
    throw new Error("Preview the current appointment details before saving.")
  }

  const permitted = new Set(eligible.split(","))
  const positions = formData.getAll("appointmentOccurrence")
  if (!positions.length || positions.length > MAX_APPOINTMENT_OCCURRENCES
    || positions.some((position) => typeof position !== "string" || !permitted.has(position))
    || new Set(positions).size !== positions.length) {
    throw new Error("Choose at least one eligible appointment from the preview.")
  }
  return { id, revision, positions: positions.map(Number).sort((first, second) => first - second) }
}

async function loadSeries(
  db: Db, input: SeriesInput, catalog: Awaited<ReturnType<typeof readServiceResourceCatalog>>,
) {
  const { practiceId, fixedLocationId, therapistId, serviceVariantIds } = input
  const [practice, venue, serviceVariants] = await Promise.all([
    db.practice.findUniqueOrThrow({ where: { id: practiceId }, select: { slug: true, timezone: true } }),
    fixedLocationId ? db.practiceFixedLocation.findUnique({
      where: { id_practiceId: { id: fixedLocationId, practiceId } },
    }) : null,
    getServiceVariantsForScheduling({ db, practiceId, serviceVariantIds, providerUserId: therapistId }),
  ])
  if (fixedLocationId && !venue) throw new Error("Choose a valid appointment location.")

  // The matcher follows the same order as the service snapshots for a composed appointment.
  const orderedCatalog = serviceVariantIds.map((id) => {
    const variant = catalog.find((candidate) => candidate.id === id)
    if (!variant) throw new Error("A selected service is no longer available.")
    return variant
  })
  const timezone = venue?.timezone ?? practice.timezone
  const schedule = buildAppointmentSeriesSchedule(input.firstLocalStart, input.repeat, input.count, timezone)
  const firstVariant = serviceVariants[0]
  const lastVariant = serviceVariants[serviceVariants.length - 1]
  const occurrences = schedule.occurrences.map(({ date, startsAt: clientStartsAt }, index) => {
    const position = index + 1
    if (!clientStartsAt) return { position, date, reservation: null }
    const startsAt = new Date(+clientStartsAt - firstVariant.bufferBeforeMinutes * 60_000)
    const endsAt = serviceCompositionEndTime(startsAt, serviceVariants)
    const clientEndsAt = new Date(+endsAt - (lastVariant.bufferAfterMinutes + lastVariant.processingMinutes) * 60_000)
    const slots = staffAppointmentResourceSlots(orderedCatalog, practiceId, startsAt, endsAt)
    return { position, date, reservation: { startsAt, endsAt, clientStartsAt, clientEndsAt, slots } }
  })
  const revision = createHash("sha256").update(JSON.stringify([
    practice.timezone, timezone, venue?.updatedAt,
    serviceVariants.map((variant) => [variant.id, variant.updatedAt, variant.serviceType.updatedAt]),
    occurrences.map(({ reservation }) => reservation?.clientStartsAt.toISOString()),
  ])).digest("hex")

  return { practice, venue, timezone, occurrences, intervalWeeks: schedule.intervalWeeks, serviceVariants, revision }
}
type Series = Awaited<ReturnType<typeof loadSeries>>
type Occurrence = Series["occurrences"][number]
type Reservation = NonNullable<Occurrence["reservation"]>

/** Conflicts reveal only the affected date and its generic booking constraint. */
async function checkOccurrence(db: Db, input: SeriesInput, series: Series, reservation: Reservation, preview: boolean) {
  const { startsAt, endsAt, slots } = reservation
  if (+startsAt < Math.floor(Date.now() / 60_000) * 60_000) {
    throw new CalendarReservationConflictError("Choose a current or future appointment time.")
  }
  if (series.venue && !fixedLocationAvailability({
    ...series.venue, weeklyHours: fixedLocationHours(series.venue.weeklyHours),
  })(startsAt, endsAt)) throw new CalendarReservationConflictError("The location is closed during part of this appointment.")

  await assertProviderAvailability({
    db, practiceId: input.practiceId, therapistId: input.therapistId,
    startsAt, endsAt, timezone: series.practice.timezone, spanLocalDays: Boolean(series.venue),
  })
  await assertNoCalendarEventConflict({
    db, ownerUserId: input.therapistId, startsAt, endsAt, preview,
  })
  const resourceBookings = (await readCalendarResourceWindowAllocations(db, input.practiceId, slots)).flat()
  if (!preview) await assertNoResourceWindowConflict({ db, windows: resourceBookings })
  return resourceBookings
}

function expectedConflict(error: unknown) {
  if (error instanceof ExternalCalendarBusyConflictError) return "The provider is busy at this time."
  if (error instanceof CalendarReservationConflictError || error instanceof OutsideProviderAvailabilityError) return error.message
  throw error
}

function assertDisjoint(previous: Reservation | null, current: Reservation) {
  if (previous && previous.endsAt > current.startsAt) {
    throw new CalendarReservationConflictError("This appointment overlaps another occurrence in the series.")
  }
}

async function previewSeries(userId: string, input: SeriesInput): Promise<AppointmentActionState> {
  await assertCalendarFlowAccess({ flow: "APPOINTMENT", practiceId: input.practiceId, userId, targetUserId: input.therapistId })
  await assertCalendarLocationChange(prisma, input.practiceId, userId, input.fixedLocationId)
  await assertPracticeTherapist(input.practiceId, input.therapistId)
  const series = await loadSeries(prisma, input, await readServiceResourceCatalog(prisma, input.practiceId, input.serviceVariantIds))
  const rows = []
  let previous: Reservation | null = null
  for (const { position, date, reservation } of series.occurrences) {
    let conflict = "This local time is skipped or repeated in the appointment time zone."
    if (reservation) {
      try {
        assertDisjoint(previous, reservation)
        await checkOccurrence(prisma, input, series, reservation, true)
        previous = reservation
        conflict = ""
      } catch (error) {
        conflict = expectedConflict(error)
      }
    }
    rows.push({ position, date, conflict, startsAt: reservation?.clientStartsAt.toISOString(), endsAt: reservation?.clientEndsAt.toISOString() })
  }
  const eligible = rows.filter(({ conflict }) => !conflict).map(({ position }) => position)
  const receipt = `${randomUUID()}.${series.revision}.${eligible.join(",")}`
  return { status: "preview", message: "", preview: {
    token: eligible.length ? `${receipt}.${reviewSignature(userId, input, receipt)}` : "",
    occurrences: rows, timezone: series.timezone,
  } }
}

async function saveSeries(userId: string, input: SeriesInput, selection: ReturnType<typeof approvedSelection>) {
  return prisma.$transaction(async (tx) => {
    const { practiceId, therapistId } = input
    await lockPractitionerCalendar(tx, [therapistId])
    const membership = await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
    assertCanManageTherapistSchedule(membership.role, userId, therapistId)
    await assertCalendarLocationChange(tx, practiceId, userId, input.fixedLocationId)
    const receipt = await tx.appointmentSeries.findUnique({
      where: { id_practiceId: { id: selection.id, practiceId } }, select: { selectedPositions: true },
    })
    if (receipt) {
      if (receipt.selectedPositions.join() !== selection.positions.join()) {
        throw new Error("This preview was already used. Preview again to start a new series.")
      }
      return { eventIds: [], slug: null }
    }

    const catalog = await lockServiceResourceCatalog(tx, practiceId, input.serviceVariantIds)
    const series = await loadSeries(tx, input, catalog)
    if (series.revision !== selection.revision) {
      throw new Error("A service, location, or time zone changed. Preview the series again.")
    }
    const positions = new Set(selection.positions)
    const chosen = series.occurrences.filter(({ position }) => positions.has(position))
    const reservations = chosen.flatMap(({ reservation }) => reservation ? [reservation] : [])
    if (!reservations.length || reservations.length !== selection.positions.length) {
      throw new Error("The selected appointment times changed. Preview the series again.")
    }
    const resourceIds = reservations.flatMap(({ slots }) => slots.flatMap(({ requirements }) =>
      requirements.flatMap(({ candidates }) => candidates)))
    await lockAppointmentSchedulingRows(tx, {
      practiceId, therapistId, resourceIds, practitionerLocked: true, requirePracticeTherapist: true,
      startsAt: reservations[0].startsAt, endsAt: reservations[reservations.length - 1].endsAt,
      prepaymentSlots: reservations,
    })

    // A stale date rolls back the entire explicit selection. Keep all writes after the rechecks.
    const checked = []
    let previous: Reservation | null = null
    for (const [index, reservation] of reservations.entries()) {
      try {
        assertDisjoint(previous, reservation)
        const resourceBookings = await checkOccurrence(tx, input, series, reservation, false)
        checked.push({ ...reservation, resourceBookings, seriesPosition: chosen[index].position })
        previous = reservation
      } catch (error) {
        throw new Error(`Appointment on ${chosen[index].date} could not be saved. ${expectedConflict(error)} Preview the series again.`)
      }
    }

    const practiceClient = await ensureAppointmentPracticeClient(tx, { practiceId, ...input.client })
    await tx.appointmentSeries.create({
      data: {
        id: selection.id, practiceId, firstLocalStart: input.firstLocalStart, timezone: series.timezone,
        intervalWeeks: series.intervalWeeks, occurrenceCount: series.occurrences.length, selectedPositions: selection.positions,
      },
    })
    const eventIds = []
    for (const { seriesPosition, ...reservation } of checked) {
      const { appointmentId, eventId } = await writeStaffAppointment(tx, {
        ...reservation, practiceId, therapistId, userId, notes: input.notes,
        venue: series.venue, timezone: series.timezone, serviceVariants: series.serviceVariants,
        series: { seriesId: selection.id, seriesPosition },
      }, practiceClient)
      await closeConfirmedBookingWaitlistEntries(tx, appointmentId)
      eventIds.push(eventId)
    }
    return { eventIds, slug: series.practice.slug }
  }, { timeout: 20_000 })
}

/** Staff recurrence uses a read-only preview followed by a separate, locked write. */
export async function processAppointmentSeries(formData: FormData): Promise<AppointmentActionState> {
  try {
    const userId = await currentUserId()
    await assertCalendarDatabaseReady()
    if (fieldString(formData, "walkInId")) throw new Error("Only individual appointments can book a walk-in.")
    const input = readSeriesInput(formData)
    if (fieldString(formData, "seriesIntent") === "preview") {
      return { ...await previewSeries(userId, input), overrideKey: fieldString(formData, "seriesKey") }
    }
    if (fieldString(formData, "seriesIntent") !== "save") throw new Error("Preview the appointment series before saving.")

    const selection = approvedSelection(userId, input, formData)
    const { eventIds, slug } = await saveSeries(userId, input, selection)
    if (eventIds.length) {
      after(async () => {
        for (const eventId of eventIds) await pushCalendarEventToGoogleBestEffort(eventId)
      })
      revalidateCalendarRoutes(slug ?? undefined)
    }
    redirect(appointmentSeriesPath(selection.id, input.practiceId))
  } catch (error) {
    unstable_rethrow(error)
    const databaseError = error instanceof Prisma.PrismaClientKnownRequestError
      || error instanceof Prisma.PrismaClientUnknownRequestError
      || error instanceof Prisma.PrismaClientValidationError
    return {
      status: "error",
      message: error instanceof Error && !databaseError ? error.message : "Appointment series could not be processed. Try again.",
    }
  }
}
