import "server-only"

import { Prisma } from "@prisma/client"
import { timedResourceWindows, type ResourceBookingWindow } from "@/lib/calendar-resource-allocation.js"
import { availabilityIntervalBounds, calendarDateCandidatesInRange, dateAtMinute } from "@/lib/calendar"
import {
  availabilityRangeOverrideState,
  calendarDateParts,
  OUTSIDE_PROVIDER_AVAILABILITY_MESSAGE,
  resolveAvailabilityForDate,
} from "@/lib/calendar-availability"
import { assertNoExternalCalendarBusyConflict } from "@/lib/calendar-sync-conflicts"
import { availabilityInTimeZone } from "@/lib/fixed-practice-locations"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { prisma } from "@/lib/prisma"
import { elapsedBookingPrepaymentWhere } from "@/lib/practice-payments/booking-prepayment.js"
import { sweepExpiredBookingPrepayments } from "@/lib/practice-payments/booking-prepayment-service"
import { hasResourceConflict } from "@/lib/service-catalog"
import { activeWaitlistTimedOfferWhere } from "@/lib/waitlist-timed-occupancy.js"
import { assertCanManageTherapistSchedule, lockCalendarOperatorAccess } from "./access"

const ACTIVE_EVENT_STATUSES = ["REQUESTED", "CONFIRMED", "ACTIVE"] as const

type CalendarDb = typeof prisma | Prisma.TransactionClient

export class CalendarReservationConflictError extends Error {}

export class OutsideProviderAvailabilityError extends Error {
  constructor(message = OUTSIDE_PROVIDER_AVAILABILITY_MESSAGE) {
    super(message)
    this.name = "OutsideProviderAvailabilityError"
  }
}

/** Only a recipient-verified exact claim passes its own notice ID to the shared conflict guards. */
async function hasWaitlistReservationConflict(
  db: CalendarDb,
  scope: Prisma.BookingWaitlistTimedReservationWhereInput,
  startsAt: Date,
  endsAt: Date,
  excludeWaitlistNoticeId?: string,
) {
  return Boolean(await db.bookingWaitlistTimedReservation.findFirst({
    where: {
      ...scope,
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      offer: activeWaitlistTimedOfferWhere(new Date()),
      ...(excludeWaitlistNoticeId ? { noticeId: { not: excludeWaitlistNoticeId } } : {}),
    },
    select: { noticeId: true },
  }))
}

export async function assertNoCalendarEventConflict({
  db = prisma,
  ownerUserId,
  startsAt,
  endsAt,
  excludeEventId,
  excludeEventIds,
  excludeWaitlistNoticeId,
  preview = false,
}: {
  db?: CalendarDb
  ownerUserId: string
  startsAt: Date
  endsAt: Date
  excludeEventId?: string
  excludeEventIds?: readonly string[]
  excludeWaitlistNoticeId?: string
  preview?: boolean
}) {
  const events = await db.calendarEvent.findMany({
    where: {
      ownerUserId,
      blocksAvailability: true,
      status: { in: [...ACTIVE_EVENT_STATUSES] },
      kind: { not: "REMINDER" },
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      // Review is read-only. A locked booking write sweeps these elapsed holds before rechecking.
      ...(preview && { NOT: { appointment: { bookingGroup: { prepayment: elapsedBookingPrepaymentWhere(new Date()) } } } }),
      ...(excludeEventIds?.length ? { id: { notIn: [...excludeEventIds] } }
        : excludeEventId ? { id: { not: excludeEventId } } : {}),
    },
    select: {
      startsAt: true,
      endsAt: true,
    },
  })

  if (endsAt <= startsAt || events.length > 0
    || await hasWaitlistReservationConflict(db, { ownerUserId }, startsAt, endsAt, excludeWaitlistNoticeId)) {
    throw new CalendarReservationConflictError("That calendar time is no longer available.")
  }

  await assertNoExternalCalendarBusyConflict({
    db,
    ownerUserId,
    startsAt,
    endsAt,
  })
}

export async function assertNoResourceConflict({
  db = prisma,
  resourceIds,
  startsAt,
  endsAt,
  excludeEventId,
  excludeEventIds,
  excludeWaitlistNoticeId,
}: {
  db?: CalendarDb
  resourceIds: string[]
  startsAt: Date
  endsAt: Date
  excludeEventId?: string
  excludeEventIds?: readonly string[]
  excludeWaitlistNoticeId?: string
}) {
  const uniqueResourceIds = [...new Set(resourceIds.filter(Boolean))]
  if (uniqueResourceIds.length === 0) return

  const existingBookings = await db.calendarResourceBooking.findMany({
    where: {
      resourceId: { in: uniqueResourceIds },
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      ...(excludeEventIds?.length ? { eventId: { notIn: [...excludeEventIds] } }
        : excludeEventId ? { eventId: { not: excludeEventId } } : {}),
      // The source booking remains as history after the departure releases its room.
      event: { OR: [
        { appointment: null },
        { appointment: { departures: { none: { state: "TRANSFERRED" } } } },
      ] },
    },
    include: {
      event: { select: { status: true, blocksAvailability: true } },
    },
  })

  if (hasResourceConflict({ resourceIds: uniqueResourceIds, startsAt, endsAt, existingBookings })) {
    throw new CalendarReservationConflictError("A required room or resource is no longer available.")
  }

  const holds = await db.bookingWaitlistTimedReservation.findMany({
    where: {
      resourceIds: { hasSome: uniqueResourceIds },
      startsAt: { lt: endsAt }, endsAt: { gt: startsAt },
      offer: activeWaitlistTimedOfferWhere(new Date()),
      ...(excludeWaitlistNoticeId ? { noticeId: { not: excludeWaitlistNoticeId } } : {}),
    },
    select: { resourceIds: true, startsAt: true, endsAt: true, resourceWindows: true },
  })
  if (holds.flatMap(timedResourceWindows).some((window) => uniqueResourceIds.includes(window.resourceId)
    && window.startsAt < endsAt && window.endsAt > startsAt)) {
    throw new CalendarReservationConflictError("A required room or resource is no longer available.")
  }
}

/** Keep bulk checks for resources with identical windows; check each phase at its own boundaries. */
export async function assertNoResourceWindowConflict(
  args: Omit<Parameters<typeof assertNoResourceConflict>[0], "resourceIds" | "startsAt" | "endsAt">
    & { windows: ResourceBookingWindow[] },
) {
  const byWindow = new Map<string, { startsAt: Date; endsAt: Date; resourceIds: string[] }>()
  for (const { resourceId, startsAt, endsAt } of args.windows) {
    const key = `${+startsAt}:${+endsAt}`
    const entry = byWindow.get(key) ?? { startsAt, endsAt, resourceIds: [] }
    entry.resourceIds.push(resourceId)
    byWindow.set(key, entry)
  }
  for (const interval of byWindow.values()) await assertNoResourceConflict({ ...args, ...interval })
}

export async function assertProviderAvailability({
  db = prisma,
  practiceId,
  therapistId,
  startsAt,
  endsAt,
  timezone,
  allowOutsideAvailability = false,
  spanLocalDays = false,
}: {
  db?: CalendarDb
  practiceId: string
  therapistId: string
  startsAt: Date
  endsAt: Date
  timezone: string
  allowOutsideAvailability?: boolean
  spanLocalDays?: boolean
}) {
  const { date } = calendarDateParts(startsAt, timezone)
  const nextDayStart = dateAtMinute(date, 24 * 60, timezone)
  if (!spanLocalDays && endsAt > nextDayStart) {
    throw new CalendarReservationConflictError("Calendar events must stay within one local availability day.")
  }
  const overrideRanges = spanLocalDays
    ? calendarDateCandidatesInRange(startsAt, endsAt).flatMap((localDate) => {
        const ranges = availabilityIntervalBounds(localDate, { startMinute: 0, endMinute: 1440 }, timezone)
        return ranges.some((range) => range.startsAt < endsAt && range.endsAt > startsAt) ? ranges : []
      })
    : null

  const [weeklyRules, schedules, overrides] = await Promise.all([
    db.therapistAvailabilityRule.findMany({
      where: { practiceId, therapistId, active: true },
      select: { dayOfWeek: true, startMinute: true, endMinute: true, active: true },
    }),
    db.calendarAvailabilitySchedule.findMany({
      where: { practiceId, therapistId, active: true },
      include: { intervals: true },
      orderBy: [{ effectiveFrom: "asc" }, { createdAt: "asc" }],
    }),
    db.calendarAvailabilityOverride.findMany({
      where: {
        practiceId,
        therapistId,
        ...(overrideRanges
          ? { OR: overrideRanges.map(({ startsAt, endsAt }) => ({ date: { gte: startsAt, lt: endsAt } })) }
          : { date: { gte: dateAtMinute(date, 0, timezone), lt: nextDayStart } }),
      },
      include: { intervals: true },
      orderBy: { createdAt: "asc" },
    }),
  ])

  const resolveDay = (localDate: string) => resolveAvailabilityForDate({
    date: localDate,
    weeklyRules,
    schedules: schedules.map((schedule) => ({
      active: schedule.active,
      effectiveFrom: schedule.effectiveFrom,
      effectiveTo: schedule.effectiveTo,
      intervals: schedule.intervals,
    })),
    overrides: overrides.map((override) => ({
      date: calendarDateParts(override.date, timezone).date,
      kind: override.kind,
      intervals: override.intervals,
    })),
  })

  // Fixed venues may span practice-local midnight. A deliberate staff override still skips the hours check.
  if (spanLocalDays) {
    if (!allowOutsideAvailability && !availabilityInTimeZone(timezone, (localDate) => resolveDay(localDate).intervals)(startsAt, endsAt)) {
      throw new OutsideProviderAvailabilityError()
    }
    return
  }

  const availabilityState = availabilityRangeOverrideState({
    availability: resolveDay(date),
    date,
    timeZone: timezone,
    startsAt,
    endsAt,
    allowOutsideAvailability,
  })

  if (!availabilityState.allowed) {
    throw new OutsideProviderAvailabilityError(availabilityState.message)
  }
}

type SchedulingOverlap = { therapistId: string; resourceIds: string[]; startsAt: Date; endsAt: Date }

/** Expire all overlapping groups in one sorted sweep before taking any item locks. */
export async function sweepAppointmentSchedulingPrepayments(tx: Prisma.TransactionClient, slots: SchedulingOverlap[]) {
  await sweepExpiredBookingPrepayments(tx, { bookingGroup: { appointments: { some: {
    OR: slots.map(({ therapistId, resourceIds, startsAt, endsAt }) => ({
      event: { startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
      OR: [
        { therapistId },
        { event: { resourceBookings: { some: { resourceId: { in: resourceIds } } } } },
      ],
    })),
  } } } })
}

/** Match prepayment review and external calendar sync by locking selected busy sources before event rows. */
export async function lockAppointmentSchedulingBusySources(tx: Prisma.TransactionClient, therapistIds: string[]) {
  const owners = [...new Set(therapistIds)]
  if (owners.length === 0) return
  await tx.$queryRaw(Prisma.sql`
    SELECT id FROM "CalendarConnection"
    WHERE "userId" IN (${Prisma.join(owners)}) AND "status" = 'ACTIVE'
    ORDER BY id FOR UPDATE
  `)
}

/** Locks schedule inputs before conflict checks so concurrent writes see a stable calendar window. */
export async function lockAppointmentSchedulingRows(
  tx: Prisma.TransactionClient,
  {
    practiceId,
    therapistId,
    resourceIds,
    startsAt,
    endsAt,
    prepaymentSlots = [{ startsAt, endsAt }],
    lockSlots = [{ startsAt, endsAt }],
    eventIds = [],
    practitionerLocked = false,
    sequenceLocksHeld = false,
    requirePracticeTherapist = false,
    operator,
  }: {
    practiceId: string
    therapistId: string
    resourceIds: string[]
    startsAt: Date
    endsAt: Date
    prepaymentSlots?: Array<{ startsAt: Date; endsAt: Date }>
    lockSlots?: Array<{ startsAt: Date; endsAt: Date }>
    eventIds?: string[]
    practitionerLocked?: boolean
    sequenceLocksHeld?: boolean
    requirePracticeTherapist?: boolean
    operator?: { userId: string; roles: readonly string[] }
  },
) {
  const uniqueResourceIds = [...new Set(resourceIds.filter(Boolean))]
  const uniqueEventIds = [...new Set(eventIds.filter(Boolean))]
  // A moved occurrence can land far from its original slot. Lock its actual dates instead of the gap.
  const overlaps = (startColumn: Prisma.Sql, endColumn: Prisma.Sql) => Prisma.join(lockSlots.map((slot) =>
    Prisma.sql`(${startColumn} < ${slot.endsAt} AND ${endColumn} > ${slot.startsAt})`), " OR ")
  const calendarOverlap = overlaps(Prisma.sql`"startsAt"`, Prisma.sql`"endsAt"`)

  if (!practitionerLocked) await lockPractitionerCalendar(tx, [therapistId])

  if (operator) {
    const membership = await lockCalendarOperatorAccess(tx, practiceId, operator.userId, operator.roles)
    assertCanManageTherapistSchedule(membership.role, operator.userId, therapistId)
  }

  if (!sequenceLocksHeld) {
    // A series locks its bounded span but only sweeps prepayments at its actual sessions.
    await sweepAppointmentSchedulingPrepayments(tx, prepaymentSlots.map((slot) => ({
      ...slot, therapistId, resourceIds: uniqueResourceIds,
    })))
  }
  const memberships = await tx.$queryRaw<Array<{ role: string }>>`
    SELECT role::text AS role
    FROM "PracticeMembership"
    WHERE "practiceId" = ${practiceId}
      AND "userId" = ${therapistId}
    FOR UPDATE
  `
  if (requirePracticeTherapist && !memberships.some(({ role }) => role === "OWNER" || role === "THERAPIST")) {
    throw new Error("Choose a therapist who belongs to this practice.")
  }
  await tx.$queryRaw`
    SELECT id
    FROM "ProviderBookingPolicy"
    WHERE "practiceId" = ${practiceId}
      AND "providerUserId" = ${therapistId}
    FOR UPDATE
  `
  await tx.$queryRaw`
    SELECT id
    FROM "ProviderBookingCapacityRule"
    WHERE "practiceId" = ${practiceId}
      AND "providerUserId" = ${therapistId}
      AND "active" = true
    FOR UPDATE
  `
  await tx.$queryRaw`
    SELECT id
    FROM "TherapistAvailabilityRule"
    WHERE "practiceId" = ${practiceId}
      AND "therapistId" = ${therapistId}
    FOR UPDATE
  `
  await tx.$queryRaw`
    SELECT id
    FROM "CalendarAvailabilitySchedule"
    WHERE "practiceId" = ${practiceId}
      AND "therapistId" = ${therapistId}
    FOR UPDATE
  `
  await tx.$queryRaw`
    SELECT si.id
    FROM "CalendarAvailabilityScheduleInterval" si
    INNER JOIN "CalendarAvailabilitySchedule" s
      ON s.id = si."scheduleId"
    WHERE s."practiceId" = ${practiceId}
      AND s."therapistId" = ${therapistId}
    FOR UPDATE OF si
  `
  await tx.$queryRaw`
    SELECT id
    FROM "CalendarAvailabilityOverride"
    WHERE "practiceId" = ${practiceId}
      AND "therapistId" = ${therapistId}
    FOR UPDATE
  `
  await tx.$queryRaw`
    SELECT oi.id
    FROM "CalendarAvailabilityOverrideInterval" oi
    INNER JOIN "CalendarAvailabilityOverride" o
      ON o.id = oi."overrideId"
    WHERE o."practiceId" = ${practiceId}
      AND o."therapistId" = ${therapistId}
    FOR UPDATE OF oi
  `
  if (!sequenceLocksHeld) await lockAppointmentSchedulingBusySources(tx, [therapistId])
  if (uniqueEventIds.length > 0) {
    await tx.$queryRaw(Prisma.sql`
      SELECT id
      FROM "CalendarEvent"
      WHERE id IN (${Prisma.join(uniqueEventIds)})
        OR (
          "ownerUserId" = ${therapistId}
          AND "blocksAvailability" = true
          AND "status" IN ('REQUESTED', 'CONFIRMED', 'ACTIVE')
          AND "kind" <> 'REMINDER'
          AND (${calendarOverlap})
        )
      ORDER BY id
      FOR UPDATE
    `)
  } else {
    await tx.$queryRaw`
      SELECT id
      FROM "CalendarEvent"
      WHERE "ownerUserId" = ${therapistId}
        AND "blocksAvailability" = true
        AND "status" IN ('REQUESTED', 'CONFIRMED', 'ACTIVE')
        AND "kind" <> 'REMINDER'
        AND (${calendarOverlap})
      ORDER BY id
      FOR UPDATE
    `
  }

  await tx.$queryRaw`
    SELECT b.id
    FROM "ExternalCalendarBusyBlock" b
    INNER JOIN "CalendarConnection" c
      ON c.id = b."connectionId"
    WHERE b."ownerUserId" = ${therapistId}
      AND b."status" = 'BUSY'
      AND c."status" = 'ACTIVE'
      AND (${overlaps(Prisma.sql`b."startsAt"`, Prisma.sql`b."endsAt"`)})
    ORDER BY b.id
    FOR UPDATE OF b
  `

  if (uniqueResourceIds.length === 0) return

  await lockCalendarResourceRows(tx, uniqueResourceIds)
  await tx.$queryRaw(Prisma.sql`
    SELECT id
    FROM "CalendarResourceBooking"
    WHERE "resourceId" IN (${Prisma.join(uniqueResourceIds)})
      AND (${calendarOverlap})
    ORDER BY id
    FOR UPDATE
  `)
}


/** Serialize claims for actual items, including unused candidates, in global ID order. */
export async function lockCalendarResourceRows(tx: Prisma.TransactionClient, resourceIds: string[]) {
  const uniqueResourceIds = [...new Set(resourceIds)]
  if (uniqueResourceIds.length === 0) return
  await tx.$queryRaw(Prisma.sql`
    SELECT id
    FROM "CalendarResource"
    WHERE id IN (${Prisma.join(uniqueResourceIds)})
    ORDER BY id
    FOR UPDATE
  `)
}
