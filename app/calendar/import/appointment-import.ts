import "server-only"

import { Prisma } from "@prisma/client"
import { isServiceProviderEligible } from "@/lib/service-catalog"
import {
  assertNoCalendarEventConflict, assertNoResourceConflict, assertNoResourceWindowConflict, assertProviderAvailability, CalendarReservationConflictError,
  lockAppointmentSchedulingBusySources, lockAppointmentSchedulingRows, lockCalendarResourceRows, OutsideProviderAvailabilityError,
} from "@/app/calendar/actions/availability"
import { writeCalendarAuditAndNotifications } from "@/app/calendar/actions/audit"
import { serviceResourceIds, serviceSnapshotForCreate } from "@/app/calendar/actions/service-catalog"
import { lockServiceResourceCatalog, readCalendarResourceWindowAllocations } from "@/app/calendar/actions/resource-allocation"
import { configuredRoomMove, resourcePoolRequirementsSelect, serviceResourceWindowRequirements, serviceRoomMoveSelect, type ResourceBookingWindow } from "@/lib/calendar-resource-allocation.js"
import { getAuthSecret } from "@/lib/auth-env"
import { closeConfirmedBookingWaitlistEntries } from "@/lib/booking-waitlist-resolution"
import { CALENDAR_APPOINTMENT_IMPORT_ACTION, importNoticeRecipient } from "@/lib/calendar-import-notices"
import { intervalsOverlap } from "@/lib/calendar"
import { buildCalendarCreationPlan } from "@/lib/calendar-flows"
import { ExternalCalendarBusyConflictError } from "@/lib/calendar-sync-conflicts"
import { snapshotAppointmentOwnership } from "@/lib/practice-appointment-ownership"
import { importNameKey, importPhoneKey, isImportEmail, type AppointmentImportRecord, type PracticeImportInputRow } from "@/lib/practice-import-input"
import { loadImportProviders, type ImportReviewRow } from "./schedule-scope"

type Input = PracticeImportInputRow<AppointmentImportRecord>
type Client = { id: string; userId: string | null; email: string | null; displayName: string | null; phone: string | null }
type PlannedAppointment = {
  entry: Input
  therapistId: string
  client: Client
  serviceTypeId: string
  serviceVariantId: string
  snapshot: ReturnType<typeof serviceSnapshotForCreate>
  resourceIds: string[]
  resourceBookings: ResourceBookingWindow[]
  usesDynamicResources: boolean
  startsAt: Date
  endsAt: Date
  reservedFrom: Date
  reservedUntil: Date
  massageCapacityMinutes: number
}

const appointmentStatuses = ["REQUESTED", "CONFIRMED"] as const

/** An appointment crossed its reservation start while applying the atomic import. */
export class AppointmentImportStartedError extends Error {}

async function loadImportClients(db: Prisma.TransactionClient, practiceId: string, input: Input[]) {
  const emails = [...new Set(input.map(({ record }) => record.clientEmail).filter(Boolean))]
  const phones = [...new Set(input.map(({ record }) => importPhoneKey(record.clientPhone)).filter(Boolean))]
  const selectors = [
    ...(emails.length ? [Prisma.sql`lower(btrim(email)) IN (${Prisma.join(emails)})`] : []),
    ...(phones.length ? [Prisma.sql`regexp_replace(phone, '[^0-9]', '', 'g') IN (${Prisma.join(phones)})`] : []),
  ]
  if (!selectors.length) return []
  return db.$queryRaw<Client[]>`
    SELECT id, "userId", email, "displayName", phone
    FROM "PracticeClient"
    WHERE "practiceId" = ${practiceId} AND (${Prisma.join(selectors, " OR ")})
  `
}

function recordClientMatches(client: Client, record: AppointmentImportRecord) {
  const emailMatch = !record.clientEmail || client.email?.trim().toLowerCase() === record.clientEmail
  const phoneMatch = !record.clientName || !record.clientPhone
    || (importNameKey(client.displayName ?? "") === importNameKey(record.clientName)
      && importPhoneKey(client.phone ?? "") === importPhoneKey(record.clientPhone))
  return emailMatch && phoneMatch
}

type AppointmentIdentity = Pick<PlannedAppointment, "therapistId" | "client" | "serviceVariantId" | "startsAt" | "endsAt" | "reservedFrom" | "reservedUntil">

function bookingSignature(slot: AppointmentIdentity) {
  return JSON.stringify([
    slot.therapistId, slot.client.id, slot.serviceVariantId, slot.startsAt, slot.endsAt, slot.reservedFrom, slot.reservedUntil,
  ])
}

/** Only exact, same-practice snapshots are duplicates. Other overlaps require staff resolution. */
async function existingAppointmentStatus(db: Prisma.TransactionClient, practiceId: string, slot: AppointmentIdentity) {
  const existing = await db.appointment.findMany({
    where: {
      practiceId, practiceClientId: slot.client.id, status: { in: [...appointmentStatuses] },
      startsAt: { lt: slot.endsAt }, endsAt: { gt: slot.startsAt },
    },
    select: { therapistId: true, serviceVariantId: true, startsAt: true, endsAt: true, event: { select: { startsAt: true, endsAt: true } } },
  })
  if (existing.some((appointment) => appointment.therapistId === slot.therapistId && appointment.serviceVariantId === slot.serviceVariantId
    && +appointment.startsAt === +slot.startsAt && +appointment.endsAt === +slot.endsAt
    && +appointment.event.startsAt === +slot.reservedFrom && +appointment.event.endsAt === +slot.reservedUntil)) return "duplicate"
  return existing.length ? "conflict" : "clear"
}

function conflictsWithReadyRow(left: PlannedAppointment, right: PlannedAppointment) {
  return (left.therapistId === right.therapistId
    && intervalsOverlap(left.reservedFrom, left.reservedUntil, right.reservedFrom, right.reservedUntil))
    || left.resourceBookings.some((leftRoom) => right.resourceBookings.some((rightRoom) => leftRoom.resourceId === rightRoom.resourceId
      && intervalsOverlap(leftRoom.startsAt, leftRoom.endsAt, rightRoom.startsAt, rightRoom.endsAt)))
    || (left.client.id === right.client.id && intervalsOverlap(left.startsAt, left.endsAt, right.startsAt, right.endsAt))
}

async function reservedTimeConflict(db: Prisma.TransactionClient, practiceId: string, timezone: string, slot: PlannedAppointment) {
  const { therapistId, resourceIds, reservedFrom: startsAt, reservedUntil: endsAt } = slot
  try {
    await assertNoCalendarEventConflict({ db, ownerUserId: therapistId, startsAt, endsAt })
    if (slot.usesDynamicResources) await assertNoResourceWindowConflict({ db, windows: slot.resourceBookings })
    else await assertNoResourceConflict({ db, resourceIds, startsAt, endsAt })
    await assertProviderAvailability({ db, practiceId, therapistId, startsAt, endsAt, timezone })
  } catch (error) {
    if (error instanceof CalendarReservationConflictError || error instanceof OutsideProviderAvailabilityError) return error.message
    if (error instanceof ExternalCalendarBusyConflictError) return "That calendar time is no longer available."
    throw error
  }
  return null
}

/** Resolve provider, client and variant inside this practice and retain the original instants. */
export async function planAppointmentImport(db: Prisma.TransactionClient, practiceId: string, input: Input[]) {
  const [{ timezone }, providers, clients, variants] = await Promise.all([
    db.practice.findUniqueOrThrow({ where: { id: practiceId }, select: { timezone: true } }),
    loadImportProviders(db, practiceId, input),
    loadImportClients(db, practiceId, input),
    db.serviceVariant.findMany({
      where: { active: true, serviceType: { practiceId, active: true } },
      include: { serviceType: { include: { roomMove: serviceRoomMoveSelect } }, resourceRequirements: { include: { resource: true } }, resourcePoolRequirements: resourcePoolRequirementsSelect },
    }),
  ])
  const now = new Date()
  const rows: ImportReviewRow[] = []
  const slots: PlannedAppointment[] = []
  const targets: string[] = []
  const signatures = new Set<string>()
  for (const entry of input) {
    const { line, record } = entry
    const invalid = (message: string) => rows.push({ line, status: "invalid", message })
    const conflict = (message: string) => rows.push({ line, status: "conflict", message })
    const duplicate = (message: string) => rows.push({ line, status: "duplicate", message })
    const therapistId = providers.get(record.providerEmail)
    if (!therapistId) {
      invalid("No unique provider in this practice matches this email.")
      continue
    }
    const matchedClients = clients.filter((client) => recordClientMatches(client, record))
    if (matchedClients.length !== 1) {
      invalid("No unique client in this practice matches these contact details.")
      continue
    }
    const matchedVariants = variants.filter((variant) => importNameKey(variant.name) === importNameKey(record.variantName)
      && importNameKey(variant.serviceType.name) === importNameKey(record.serviceName))
    if (matchedVariants.length !== 1) {
      invalid("No unique active service variant in this practice matches these names.")
      continue
    }
    const [variant] = matchedVariants
    if (!isServiceProviderEligible(therapistId, variant.serviceType.eligibleProviderIds, variant.eligibleProviderIds)) {
      invalid("This provider is ineligible for the selected service.")
      continue
    }
    let resourceIds = serviceResourceIds(variant).sort()
    if (variant.resourceRequirements.some(({ resource }) => resource.practiceId !== practiceId || !resource.active)) {
      conflict("A required room or resource is unavailable for this service.")
      continue
    }
    const startsAt = new Date(record.startsAt)
    const endsAt = new Date(record.endsAt)
    const reservedFrom = new Date(record.reservedFrom)
    const reservedUntil = new Date(record.reservedUntil)
    if (reservedFrom <= now) {
      invalid("Import upcoming reservations only.")
      continue
    }
    const roomMove = configuredRoomMove(variant)
    if (roomMove && (+reservedFrom > +startsAt - variant.bufferBeforeMinutes * 60_000
      || +reservedUntil < +endsAt + (variant.processingMinutes + variant.bufferAfterMinutes) * 60_000
      || +startsAt + roomMove.minutesAfterStart * 60_000 >= +endsAt)) {
      invalid("Keep both room phases and the service buffers inside the imported reservation.")
      continue
    }
    const [client] = matchedClients
    const identity = { therapistId, client, serviceVariantId: variant.id, startsAt, endsAt, reservedFrom, reservedUntil }
    const signature = bookingSignature(identity)
    if (signatures.has(signature)) {
      duplicate("Duplicate in this file.")
      continue
    }
    // A saved duplicate may already occupy every room that this service can use.
    const existing = await existingAppointmentStatus(db, practiceId, identity)
    if (existing === "duplicate") {
      duplicate("Already in this practice.")
      continue
    }
    if (existing === "conflict") {
      conflict("This appointment overlaps another booking for the provider, client, or a required resource.")
      continue
    }
    const usesDynamicResources = Boolean(roomMove) || Boolean(variant.resourcePoolRequirements?.length)
    let resourceBookings = resourceIds.map((resourceId) => ({ resourceId, startsAt: reservedFrom, endsAt: reservedUntil }))
    if (usesDynamicResources) {
      try {
        const planned = slots.flatMap(({ resourceBookings }) => resourceBookings)
        const interval = { startsAt: reservedFrom, endsAt: reservedUntil, clientStartsAt: startsAt }
        const requirements = serviceResourceWindowRequirements(variant, practiceId, interval)
        const [allocation] = await readCalendarResourceWindowAllocations(db, practiceId, [{ ...interval, requirements }], { planned })
        resourceBookings = allocation
        resourceIds = resourceBookings.map(({ resourceId }) => resourceId)
      } catch (error) {
        if (!(error instanceof CalendarReservationConflictError)) throw error
        conflict(error.message)
        continue
      }
    }
    const snapshot = serviceSnapshotForCreate(variant)
    const slot = {
      ...identity, entry, serviceTypeId: variant.serviceTypeId, snapshot, resourceIds, resourceBookings, usesDynamicResources,
      massageCapacityMinutes: variant.serviceType.countsTowardMassageCapacity ? snapshot.serviceDurationMinutes : 0,
    }
    if (slots.some((ready) => conflictsWithReadyRow(ready, slot))) {
      conflict("This appointment overlaps another booking for the provider, client, or a required resource.")
      continue
    }
    const reservationConflict = await reservedTimeConflict(db, practiceId, timezone, slot)
    if (reservationConflict) {
      conflict(reservationConflict)
      continue
    }
    const notice = client.userId ? "In-app notice available." :
      isImportEmail(client.email?.trim() ?? "") ? "Email notice available." : "No email or account available for a notice."
    signatures.add(signature)
    slots.push(slot)
    targets.push(JSON.stringify([signature, client.userId, client.email, resourceBookings, timezone, snapshot, slot.massageCapacityMinutes]))
    rows.push({ line, status: "ready", message: `Ready to import. ${notice}` })
  }
  return { kind: "appointments" as const, rows, ready: slots.map(({ entry }) => entry), targets, timezone, slots }
}

type AppointmentPlan = Awaited<ReturnType<typeof planAppointmentImport>>

/** Use the existing Calendar scheduling slots and retain all locks through the final review. */
export async function lockAppointmentImportSlots(db: Prisma.TransactionClient, practiceId: string, plan: AppointmentPlan) {
  const dynamic = plan.slots.filter(({ usesDynamicResources }) => usesDynamicResources)
  const variants = dynamic.length ? await lockServiceResourceCatalog(db, practiceId, dynamic.map(({ serviceVariantId }) => serviceVariantId)) : []
  const byId = new Map(variants.map((variant) => [variant.id, variant]))
  await lockAppointmentSchedulingBusySources(db, plan.slots.map(({ therapistId }) => therapistId))
  if (dynamic.length) {
    await lockCalendarResourceRows(db, [
      ...plan.slots.flatMap(({ resourceIds }) => resourceIds),
      ...dynamic.flatMap(({ serviceVariantId, startsAt, reservedFrom, reservedUntil }) => {
        const variant = byId.get(serviceVariantId)
        return variant ? serviceResourceWindowRequirements(variant, practiceId, {
          startsAt: reservedFrom, endsAt: reservedUntil, clientStartsAt: startsAt,
        }).flatMap(({ candidates }) => candidates) : []
      }),
    ])
  }
  for (const { therapistId, resourceIds, reservedFrom: startsAt, reservedUntil: endsAt } of plan.slots) {
    await lockAppointmentSchedulingRows(db, {
      practiceId, therapistId, resourceIds, startsAt, endsAt,
      practitionerLocked: true, sequenceLocksHeld: true, requirePracticeTherapist: true,
    })
  }
}

/** Saves Calendar occupancy and resolves matching waitlist entries before returning event IDs for post-commit export. */
export async function writeAppointmentImport(
  db: Prisma.TransactionClient, practiceId: string, actorUserId: string, plan: AppointmentPlan, noticeAuditId: string | null,
) {
  const secret = noticeAuditId ? getAuthSecret() : null
  if (noticeAuditId && !secret) throw new Error("Practice import notices require an authentication secret.")
  const createdEventIds: string[] = []
  for (const slot of plan.slots) {
    const { therapistId, client, snapshot, serviceTypeId, serviceVariantId, resourceIds, startsAt, endsAt, reservedFrom, reservedUntil } = slot
    const ownership = await snapshotAppointmentOwnership(db, practiceId, therapistId)
    const creation = buildCalendarCreationPlan({
      flow: "APPOINTMENT", practiceId, actorUserId, targetUserId: therapistId, title: snapshot.serviceName,
      startsAt: reservedFrom, endsAt: reservedUntil, timezone: plan.timezone,
    })
    if (+reservedFrom <= Date.now()) throw new AppointmentImportStartedError()
    const event = await db.calendarEvent.create({
      data: creation.event as Prisma.CalendarEventUncheckedCreateInput,
      select: { id: true },
    })
    const appointment = await db.appointment.create({
      data: {
        eventId: event.id, practiceId, therapistId, practiceClientId: client.id,
        serviceTypeId, serviceVariantId, createdById: actorUserId, ...ownership, ...snapshot,
        startsAt, endsAt, status: "CONFIRMED", source: "THERAPIST_CREATED",
        massageCapacityMinutes: slot.massageCapacityMinutes,
        serviceItems: {
          create: { serviceTypeId, serviceVariantId, ...snapshot, massageCapacityMinutes: slot.massageCapacityMinutes },
        },
      },
      select: { id: true },
    })
    if (resourceIds.length) {
      await db.calendarResourceBooking.createMany({
        data: slot.resourceBookings.map((booking) => ({ eventId: event.id, ...booking })),
      })
    }
    await closeConfirmedBookingWaitlistEntries(db, appointment.id)
    await writeCalendarAuditAndNotifications(db, {
      practiceId, eventId: event.id, actorUserId, action: CALENDAR_APPOINTMENT_IMPORT_ACTION,
      recipientUserIds: noticeAuditId && client.userId ? [client.userId] : [],
      payload: {}, notificationPayload: {},
    })
    const email = client.email?.trim().toLowerCase() ?? ""
    if (noticeAuditId && secret && !client.userId && isImportEmail(email)) {
      await db.calendarImportNotice.create({
        data: { eventId: event.id, importAuditId: noticeAuditId, recipientDigest: importNoticeRecipient(secret, event.id, email) },
      })
    }
    createdEventIds.push(event.id)
  }
  return createdEventIds
}
