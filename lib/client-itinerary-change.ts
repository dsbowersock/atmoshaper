import "server-only"

import { createHash, randomUUID } from "node:crypto"
import { Prisma } from "@prisma/client"
import { assertNoCalendarEventConflict, assertNoResourceWindowConflict, assertProviderAvailability,
  lockAppointmentSchedulingBusySources, lockAppointmentSchedulingRows, lockCalendarResourceRows,
  sweepAppointmentSchedulingPrepayments } from "@/app/calendar/actions/availability"
import { writeCalendarAuditAndNotifications } from "@/app/calendar/actions/audit"
import { lockServiceResourceCatalog } from "@/app/calendar/actions/resource-allocation"
import { namedResourceRequirementsSelect, resourcePoolRequirementsSelect, serviceResourceWindowRequirements, serviceRoomMoveSelect } from "@/lib/calendar-resource-allocation"
import { bookingModel, bookingRevision, canChangeClientItinerary, clientItineraryPayment,
  readBooking, type ClientBookingRows } from "@/lib/client-bookings"
import { captureWaitlistCancellationRelease, queueWaitlistCapacityRelease } from "@/lib/booking-waitlist-openings"
import { originalSquareBookingLocation } from "@/lib/practice-payments/square-booking-policy"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { appointmentMerchantReviewKey, snapshotAppointmentOwnership } from "@/lib/practice-appointment-ownership"
import { sequenceOptionKey } from "@/lib/public-booking-picker"
import { publicBookingSequenceOptions } from "@/lib/public-booking-sequences"
import { buildServiceSnapshot } from "@/lib/service-catalog"
import { prisma } from "@/lib/prisma"

type Db = Prisma.TransactionClient
type Request = { appointmentId: string; targetId: string; revision: string }
type Selection = Request & { serviceVariantId: string }
type Credential = { userId: string; appointmentId: string }
type Rows = ClientBookingRows
type Row = Rows[number]

const changedAction = "calendar.appointment.itinerary_change"
const unavailable = "This change is unavailable. Your current booking has been kept."
const staleVisit = "This visit changed. Reload My bookings before trying again."
const noFit = "The revised itinerary does not fit. Your current booking has been kept."

class ItineraryChangeError extends Error {}

function requireCurrent(rows: Rows | null, revision: string, now: Date) {
  if (!rows || !canChangeClientItinerary(rows, now)) throw new ItineraryChangeError(unavailable)
  if (bookingRevision(rows) !== revision) throw new ItineraryChangeError(staleVisit)
  return rows
}

function targetAppointment(rows: Rows, targetId: string) {
  const row = rows.find(({ id }) => id === targetId)
  if (!row) throw new ItineraryChangeError(unavailable)
  return row
}

function alternativesWhere(rows: Rows, target: Row): Prisma.ServiceVariantWhereInput {
  return {
    id: { notIn: rows.flatMap(({ serviceVariantId }) => serviceVariantId ?? []) },
    active: true, clientVisible: true,
    OR: [{ eligibleProviderIds: { isEmpty: true } }, { eligibleProviderIds: { has: target.therapistId } }],
    serviceType: {
      practiceId: target.practiceId, active: true, clientVisible: true, bookingRole: "PRIMARY",
      OR: [{ eligibleProviderIds: { isEmpty: true } }, { eligibleProviderIds: { has: target.therapistId } }],
    },
    ...(clientItineraryPayment(rows) === "FULL_PREPAYMENT" && {
      priceCents: target.servicePriceCents, currency: target.serviceCurrency ?? undefined,
    }),
  }
}

/** Read only public alternatives for the selected appointment's booked provider. */
export async function listClientItineraryAlternatives(credential: Credential, input: Request) {
  const now = new Date()
  const rows = requireCurrent(await readBooking(prisma, credential, now), input.revision, now)
  const target = targetAppointment(rows, input.targetId)
  const alternatives = await prisma.serviceVariant.findMany({
    where: alternativesWhere(rows, target),
    select: { id: true, name: true, serviceType: { select: { name: true } } },
    orderBy: [{ serviceType: { name: "asc" } }, { sortOrder: "asc" }, { id: "asc" }],
  })
  return alternatives.map(({ id, name, serviceType }) => ({ id, name: `${serviceType.name} · ${name}` }))
}

const itineraryVariant = {
  include: {
    serviceType: { include: { roomMove: serviceRoomMoveSelect } },
    resourceRequirements: namedResourceRequirementsSelect,
    resourcePoolRequirements: resourcePoolRequirementsSelect,
  },
} satisfies Prisma.ServiceVariantDefaultArgs

function acceptedService(row: Row) {
  return {
    serviceTypeId: row.serviceTypeId, serviceVariantId: row.serviceVariantId, serviceName: row.serviceName,
    serviceVariantName: row.serviceVariantName, serviceCategory: row.serviceCategory, serviceColor: row.serviceColor,
    serviceDurationMinutes: row.serviceDurationMinutes, serviceProcessingMinutes: row.serviceProcessingMinutes,
    serviceBufferBeforeMinutes: row.serviceBufferBeforeMinutes, serviceBufferAfterMinutes: row.serviceBufferAfterMinutes,
    priceCents: row.servicePriceCents, currency: row.serviceCurrency, cancellationPolicy: row.serviceCancellationPolicy,
    startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(),
  }
}

/** Resolve the revised itinerary from published terms and the untouched items' accepted reservations. */
async function planItineraryChange(db: Db, rows: Rows, credential: Credential, input: Selection, now: Date) {
  const target = targetAppointment(rows, input.targetId)
  if (!target.originalMerchantPracticeId || !target.originalMerchantLabel) throw new ItineraryChangeError(unavailable)
  const oldMerchant = appointmentMerchantReviewKey({ ...target, originalMerchantPracticeId: target.originalMerchantPracticeId,
    originalMerchantLabel: target.originalMerchantLabel })
  const ownership = await snapshotAppointmentOwnership(db, target.practiceId, target.therapistId)
  if (appointmentMerchantReviewKey(ownership) !== oldMerchant || ownership.bookingOwnership !== target.bookingOwnership) {
    throw new ItineraryChangeError("The collecting business changed. Contact the practice to change this service.")
  }
  const variant = await db.serviceVariant.findFirst({
    where: { ...alternativesWhere(rows, target), id: { equals: input.serviceVariantId,
      notIn: rows.flatMap(({ serviceVariantId }) => serviceVariantId ?? []) } },
    ...itineraryVariant,
  })
  if (!variant) throw new ItineraryChangeError("This service is unavailable for your visit. Choose another service.")
  const retained = rows.filter((row) => row !== target).map((row) => ({
    ...acceptedService(row), serviceVariantId: row.serviceVariantId!,
    serviceName: row.serviceName ?? row.serviceType.name, serviceVariantName: row.serviceVariantName ?? "Default",
    providerId: row.therapistId, startsAt: row.startsAt, endsAt: row.endsAt,
    occupiedStartsAt: row.event.startsAt, occupiedEndsAt: row.event.endsAt,
    massageCapacityMinutes: row.massageCapacityMinutes, resourceBookings: row.event.resourceBookings,
  }))
  const [first, ...later] = rows.map((row) => ({
    serviceVariantId: row === target ? variant.id : row.serviceVariantId!,
    providerId: row.therapistId,
  }))
  const context = await publicBookingSequenceOptions({
    db, now, practiceId: target.practiceId, viewerUserId: credential.userId,
    requestedPressureLevel: target.requestedPressureLevel ?? 3,
    preferredProviderId: first.providerId, primaryServiceVariantId: first.serviceVariantId, successiveServices: later,
    fixedLocationId: target.fixedLocationId ?? undefined, successiveStartsAt: rows[0].startsAt.toISOString(),
    maxOptions: 1, itineraryChange: { excludeEventIds: rows.map(({ eventId }) => eventId), retained },
  })
  const option = context.options[0]
  const paymentMode = clientItineraryPayment(rows)
  const hold = target.bookingGroup?.prepayment
  if (paymentMode === "FULL_PREPAYMENT" && hold) {
    const matchesMerchant = hold.paymentProvider === "STRIPE"
      ? await db.practiceStripeMerchant.findFirst({ where: {
        id: hold.merchantRef, accountId: hold.merchantAccountId, livemode: hold.livemode, sellerIdentityKey: hold.sellerIdentityKey,
      }, select: { id: true } })
      : await db.practiceSquareMerchant.findUnique({ where: { id: hold.merchantRef } }).then((merchant) =>
        merchant && merchant.locationId === hold.squareLocationId && originalSquareBookingLocation(hold, merchant))
    if (!matchesMerchant) throw new ItineraryChangeError("The collecting business changed. Contact the practice to change this service.")
  }
  if (!option || option.status !== "CONFIRMED" || !paymentMode) throw new ItineraryChangeError(noFit)
  if ((context.fixedLocation && context.fixedLocation.timezone !== target.bookingTimezone)
    || (!context.fixedLocation && context.practice.timezone !== target.event.timezone)) {
    throw new ItineraryChangeError("The location time zone changed. Contact the practice to change this service.")
  }

  const snapshot = buildServiceSnapshot({ service: variant.serviceType, variant })
  const cancellationPolicy = variant.serviceType.cancellationPolicy ?? null
  // Fixed-location display and booking snapshots retain the already agreed location.
  const timeZone = rows[0].bookingTimezone ?? rows[0].event.timezone
  const items = option.items.map((item, index) => ({
    id: rows[index].id, name: item.serviceName, variant: item.serviceVariantName, provider: item.providerLabel,
    startsAt: item.startsAt, endsAt: item.endsAt, priceCents: item.priceCents ?? null, currency: item.currency ?? null,
    cancellationPolicy: rows[index] === target ? cancellationPolicy : rows[index].serviceCancellationPolicy,
  }))
  const selected = option.items[rows.indexOf(target)]
  const version = createHash("sha256").update(JSON.stringify([
    "itinerary-change:v1", input.revision, target.id, oldMerchant, ownership.bookingOwnership, paymentMode,
    sequenceOptionKey(option), items, snapshot, option.items.map(({ occupiedStartsAt, occupiedEndsAt }) => [occupiedStartsAt, occupiedEndsAt]),
    variant.updatedAt, variant.serviceType.updatedAt, rows[0].bookingLocation, timeZone,
  ])).digest("hex")
  return {
    target, variant, snapshot, cancellationPolicy, context, option, selected,
    review: { version, timeZone, location: rows[0].bookingLocation, paymentMode, items, seller: target.originalMerchantLabel },
  }
}

export type ClientItineraryReview = Awaited<ReturnType<typeof planItineraryChange>>["review"]

export async function reviewClientItineraryChange(credential: Credential, input: Selection) {
  const now = new Date()
  const rows = requireCurrent(await readBooking(prisma, credential, now), input.revision, now)
  return (await planItineraryChange(prisma, rows, credential, input, now)).review
}

function schedulingRows(rows: Rows, plan: Awaited<ReturnType<typeof planItineraryChange>>) {
  return plan.option.items.map((item, index) => {
    const row = rows[index]
    return { row, therapistId: row.therapistId, startsAt: new Date(item.occupiedStartsAt), endsAt: new Date(item.occupiedEndsAt),
      windows: item.resourceBookings ?? [], clientStartsAt: new Date(item.startsAt), clientEndsAt: new Date(item.endsAt),
      changed: row === plan.target || +row.startsAt !== +new Date(item.startsAt) || +row.endsAt !== +new Date(item.endsAt) }
  })
}

/** Check ownership, original seller and the full proposed schedule under the same locks as Calendar writers. */
export async function changeClientItinerary(credential: Credential, input: Selection & { version: string }) {
  return prisma.$transaction(async (tx) => {
    const initial = await readBooking(tx, credential, new Date())
    if (!initial) throw new ItineraryChangeError(unavailable)
    const practiceId = initial[0].practiceId
    const providerIds = initial.map(({ therapistId }) => therapistId)
    const practiceIds = [practiceId, ...initial.flatMap(({ originalMerchantPracticeId }) => originalMerchantPracticeId ?? [])]
    await lockPractitionerCalendar(tx, providerIds)
    await tx.$queryRaw(Prisma.sql`SELECT id FROM "Practice" WHERE id IN (${Prisma.join(practiceIds)}) ORDER BY id FOR NO KEY UPDATE`)

    const now = new Date()
    const locked = await readBooking(tx, credential, now)
    if (!locked) throw new ItineraryChangeError(unavailable)
    const target = targetAppointment(locked, input.targetId)
    // The success receipt also handles a lost response without writing another change.
    const replay = await tx.calendarAuditLog.findFirst({
      where: { practiceId, eventId: target.eventId, actorUserId: credential.userId, action: changedAction,
        metadata: { path: ["acceptedVersion"], equals: input.version } },
      select: { id: true },
    })
    if (replay) {
      // The transaction may have committed before the Calendar push. Reconcile the current visit on retry.
      return { model: bookingModel(locked, now), eventIds: locked.map(({ eventId }) => eventId), practiceSlug: locked[0].practice.slug, releaseId: null }
    }

    requireCurrent(locked, input.revision, now)
    await lockServiceResourceCatalog(tx, practiceId, [input.serviceVariantId])
    const proposal = await planItineraryChange(tx, locked, credential, input, now)
    const proposedRows = schedulingRows(locked, proposal)
    const affectedEventIds = proposedRows.filter(({ changed }) => changed).map(({ row }) => row.eventId)
    const allEventIds = locked.map(({ eventId }) => eventId)
    const targetResources = serviceResourceWindowRequirements(proposal.variant, practiceId, {
      startsAt: new Date(proposal.selected.occupiedStartsAt), endsAt: new Date(proposal.selected.occupiedEndsAt),
      clientStartsAt: new Date(proposal.selected.startsAt),
    }).flatMap(({ candidates }) => candidates)
    const resourceIds = [...new Set([...targetResources, ...locked.flatMap(({ event }) =>
      event.resourceBookings.map(({ resourceId }) => resourceId))])]
    await sweepAppointmentSchedulingPrepayments(tx, proposedRows.map((row) => ({ ...row, resourceIds })))
    await tx.$queryRaw`SELECT "bookingGroupId" FROM "BookingPrepayment" WHERE "bookingGroupId" = ${target.bookingGroupId} FOR UPDATE`
    await lockAppointmentSchedulingBusySources(tx, providerIds)
    await lockCalendarResourceRows(tx, resourceIds)
    for (const row of proposedRows) {
      await lockAppointmentSchedulingRows(tx, {
        ...row, practiceId, resourceIds, eventIds: allEventIds, practitionerLocked: true,
        sequenceLocksHeld: true, requirePracticeTherapist: true,
      })
    }
    await tx.$queryRaw(Prisma.sql`SELECT id FROM "Appointment" WHERE id IN (${Prisma.join(locked.map(({ id }) => id))}) ORDER BY id FOR UPDATE`)
    await tx.$queryRaw`SELECT id FROM "PracticeClient" WHERE id = ${target.practiceClientId} FOR NO KEY UPDATE`

    const checkedAt = new Date()
    const current = requireCurrent(await readBooking(tx, credential, checkedAt), input.revision, checkedAt)
    const plan = await planItineraryChange(tx, current, credential, input, checkedAt)
    if (plan.review.version !== input.version || plan.review.version !== proposal.review.version) {
      throw new ItineraryChangeError("The itinerary terms changed. Review the current itinerary and accept it again.")
    }
    const schedule = schedulingRows(current, plan)
    for (const { row, startsAt, endsAt, windows } of schedule) {
      await assertProviderAvailability({ db: tx, practiceId, therapistId: row.therapistId, startsAt, endsAt,
        timezone: plan.context.practice.timezone, spanLocalDays: Boolean(row.fixedLocationId) })
      await assertNoCalendarEventConflict({ db: tx, ownerUserId: row.therapistId, startsAt, endsAt, excludeEventIds: allEventIds })
      await assertNoResourceWindowConflict({ db: tx, windows, excludeEventIds: allEventIds })
    }

    const released = await captureWaitlistCancellationRelease(tx, affectedEventIds, checkedAt)
    const writeAt = new Date()
    if (!canChangeClientItinerary(current, writeAt)) throw new ItineraryChangeError(unavailable)
    const changedAt = new Date(Math.max(+writeAt, ...current.flatMap((row) => [+row.updatedAt + 1, +row.event.updatedAt + 1])))
    // PostgreSQL checks the provider exclusion constraint on each event write.
    // Temporarily release only the affected intervals until their checked replacements are written.
    await tx.calendarEvent.updateMany({ where: { id: { in: affectedEventIds } }, data: { blocksAvailability: false } })
    for (const reservation of schedule.filter(({ changed }) => changed)) {
      const { row, startsAt, endsAt, clientStartsAt, clientEndsAt, windows } = reservation
      const selected = row.id === target.id
      await tx.calendarEvent.update({ where: { id: row.eventId }, data: {
        startsAt, endsAt, updatedAt: changedAt, blocksAvailability: true, ...(selected && { title: plan.snapshot.serviceName }),
      } })
      const service = { serviceVariantId: plan.variant.id, serviceTypeId: plan.variant.serviceTypeId,
        massageCapacityMinutes: plan.selected.massageCapacityMinutes, ...plan.snapshot }
      await tx.appointment.update({ where: { id: row.id }, data: {
        startsAt: clientStartsAt, endsAt: clientEndsAt, updatedAt: changedAt, clientConfirmedAt: null,
        ...(selected && { ...service, serviceCancellationPolicy: plan.cancellationPolicy }),
      } })
      if (selected) {
        // Keep the service-item identity for the selected component and record its earlier terms in the audit.
        const changedItems = await tx.appointmentServiceItem.updateMany({ where: { appointmentId: row.id }, data: service })
        if (changedItems.count !== 1) throw new ItineraryChangeError(unavailable)
        await tx.calendarResourceBooking.deleteMany({ where: { eventId: row.eventId } })
        if (windows.length) await tx.calendarResourceBooking.createMany({
          data: windows.map(({ resourceId, startsAt, endsAt }) => ({ eventId: row.eventId, resourceId, startsAt, endsAt })),
        })
      } else {
        const delta = +startsAt - +row.event.startsAt
        for (const window of [...row.event.resourceBookings].sort((a, b) => Math.sign(delta) * (+b.startsAt - +a.startsAt))) {
          await tx.calendarResourceBooking.update({ where: { id: window.id }, data: {
            startsAt: new Date(+window.startsAt + delta), endsAt: new Date(+window.endsAt + delta),
          } })
        }
      }
      await writeCalendarAuditAndNotifications(tx, {
        practiceId, eventId: row.eventId, actorUserId: credential.userId,
        action: selected ? changedAction : "calendar.appointment.itinerary_time_change",
        recipientUserIds: [row.therapistId], payload: {
          appointmentId: row.id, bookingGroupId: row.bookingGroupId, previous: acceptedService(row),
          ...(selected && { acceptedVersion: input.version, acceptedItinerary: plan.review.items,
            paymentMode: plan.review.paymentMode, seller: plan.review.seller, location: plan.review.location,
            timeZone: plan.review.timeZone }),
        },
        notificationPayload: { title: selected ? plan.snapshot.serviceName : row.serviceName ?? "Appointment",
          appointmentId: row.id, startsAt: clientStartsAt.toISOString() },
      })
    }
    const updated = await readBooking(tx, credential, checkedAt)
    if (!updated) throw new ItineraryChangeError(unavailable)
    const releaseId = await queueWaitlistCapacityRelease(tx, `itinerary-change:${randomUUID()}`, released, checkedAt)
    return { model: bookingModel(updated, checkedAt), eventIds: affectedEventIds, practiceSlug: current[0].practice.slug, releaseId }
  }, { timeout: 20_000 })
}

export function clientItineraryChangeMessage(error: unknown) {
  return error instanceof ItineraryChangeError ? error.message : unavailable
}
