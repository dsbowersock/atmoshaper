import "server-only"

import type { Prisma } from "@prisma/client"
import { STAFF_ROLES } from "@/app/calendar/actions/access"
import { isPublicBookingProvider } from "@/lib/booking-policy"
import { availabilityIntervalBounds, calendarDateParts } from "@/lib/calendar"
import { resolveAvailabilityForDate } from "@/lib/calendar-availability"
import { buildBookingReport, calendarBookingReportRange } from "@/lib/calendar-booking-report"
import { CALENDAR_APPOINTMENT_IMPORT_ACTION } from "@/lib/calendar-import-notices"
import { calendarAccessForMember, calendarLocationWhere, hasCalendarLocations } from "@/lib/calendar-location-permissions"
import { prisma } from "@/lib/prisma"

type ReportRange = NonNullable<ReturnType<typeof calendarBookingReportRange>>
type Scope = ReturnType<typeof calendarAccessForMember>["view"]
type Booking = Parameters<typeof buildBookingReport>[0]["bookings"][number]

const MAX_BOOKINGS = 3_000
const intervals = { startMinute: true, endMinute: true, active: true } as const

/** Use one read snapshot for current membership, appointment outcomes, and provider hours. */
export async function readCalendarBookingReport(userId: string, practiceId: unknown, from: unknown, through: unknown) {
  if (practiceId !== undefined && (typeof practiceId !== "string" || !practiceId)) return null
  return prisma.$transaction(async (db) => {
    const member = await db.practiceMembership.findFirst({
      where: { userId, practiceId, role: { in: [...STAFF_ROLES] } },
      select: {
        practiceId: true, role: true, calendarAccessOverride: true,
        practice: { select: { name: true, timezone: true, calendarRoleDefaults: true, bookingPolicy: { select: { publicRosterConfigured: true } } } },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    })
    if (!member) return null
    const { view } = calendarAccessForMember(member)
    if (!hasCalendarLocations(view)) return null

    const { practice } = member
    const now = new Date()
    const scope = { practiceId: member.practiceId, practiceName: practice.name, timeZone: practice.timezone }
    const range = calendarBookingReportRange(from, through, scope.timeZone, now)
    if (!range) {
      return { ...scope, state: "invalid" as const,
        range: calendarBookingReportRange(undefined, undefined, scope.timeZone, now)! }
    }

    const bookings = await readReportBookings(db, scope.practiceId, view, range, now)
    if (!bookings) return { ...scope, state: "too-many" as const, range }
    // Provider schedules are practice-wide. A partial location grant cannot
    // reveal hours or a denominator that includes capacity at other locations.
    const schedules = view.allLocations && view.unassigned
      ? await readReportSchedules(db, scope.practiceId, practice.bookingPolicy?.publicRosterConfigured ?? false, scope.timeZone, range)
      : null
    return { ...scope, state: "ready" as const, range, report: buildBookingReport({ range, now, bookings, schedules }) }
  }, { isolationLevel: "RepeatableRead" })
}

/** Read appointment starts for counts plus overlapping reservation windows for utilization. */
async function readReportBookings(db: Prisma.TransactionClient, practiceId: string, view: Scope, range: ReportRange, now: Date) {
  const scope = calendarLocationWhere(view)
  const rows = await db.appointment.findMany({
    where: { practiceId, AND: [scope], event: { practiceId, kind: "APPOINTMENT" }, OR: [
      { startsAt: { gte: range.startsAt, lt: range.endsAt } },
      { event: { startsAt: { lt: range.endsAt }, endsAt: { gt: range.startsAt } } },
    ] },
    select: {
      startsAt: true, endsAt: true, status: true, createdAt: true, practiceClientId: true,
      therapistId: true, source: true, attendeeKind: true,
      walkIn: { select: { practiceId: true } },
      bookingGroup: { select: {
        practiceId: true,
        replacement: { select: { bookingGroupId: true } },
        waitlistOpeningClaim: { select: { entry: { select: { practiceId: true } } } },
        convertedWaitlistEntry: { select: { practiceId: true } },
      } },
      event: { select: {
        startsAt: true, endsAt: true, blocksAvailability: true,
        auditLogs: { where: { practiceId, action: CALENDAR_APPOINTMENT_IMPORT_ACTION }, select: { action: true }, take: 1 },
      } },
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: MAX_BOOKINGS + 1,
  })
  if (rows.length > MAX_BOOKINGS) return null

  const bookings = rows.map((row) => {
    const group = row.bookingGroup?.practiceId === practiceId ? row.bookingGroup : null
    let source: Booking["source"] = row.source === "THERAPIST_CREATED" ? "staff" : "client"
    if (row.walkIn?.practiceId === practiceId) source = "walkIn"
    else if (row.event.auditLogs.length) source = "import"
    else if (group?.waitlistOpeningClaim?.entry.practiceId === practiceId || group?.convertedWaitlistEntry?.practiceId === practiceId) source = "waitlist"
    const isCommitted = row.status === "CONFIRMED" || row.status === "COMPLETED"
    const isReserved = row.status === "COMPLETED"
      || (row.event.blocksAvailability && (row.status === "CONFIRMED" || row.status === "REQUESTED"))
    return {
      startsAt: row.startsAt, endsAt: row.endsAt, status: row.status, source, providerId: row.therapistId,
      reservation: isReserved ? { startsAt: row.event.startsAt, endsAt: row.event.endsAt } : null,
      repeatCandidate: isCommitted && !row.attendeeKind && !group?.replacement && source !== "import"
        && row.startsAt >= range.startsAt && row.startsAt < range.endsAt,
      clientId: row.practiceClientId, createdAt: row.createdAt,
    }
  })
  const repeatClientIds = [...new Set(bookings.filter(({ repeatCandidate }) => repeatCandidate).map(({ clientId }) => clientId))]
  // Aggregate only prior visible visits. An appointment at an inaccessible
  // venue cannot change the repeat count, even when the current visit is visible.
  const history = repeatClientIds.length === 0 ? [] : await db.appointment.groupBy({
    by: ["practiceClientId"],
    where: { ...scope, practiceId, practiceClientId: { in: repeatClientIds }, attendeeKind: null, status: "COMPLETED",
      endsAt: { lte: now }, event: { practiceId, kind: "APPOINTMENT" } },
    _min: { endsAt: true },
  })
  const firstCompleted = new Map(history.map(({ practiceClientId, _min }) => [practiceClientId, _min.endsAt]))
  return bookings.map(({ clientId, createdAt, repeatCandidate, ...booking }): Booking => {
    const previous = firstCompleted.get(clientId)
    return { ...booking, repeats: Boolean(repeatCandidate && previous && previous <= createdAt && previous <= booking.startsAt) }
  })
}

/** Resolve the same practice-local provider rules used when finding bookable times. */
async function readReportSchedules(db: Prisma.TransactionClient, practiceId: string, configured: boolean, timeZone: string, range: ReportRange) {
  const members = await db.practiceMembership.findMany({
    where: { practiceId, role: { in: ["OWNER", "THERAPIST"] } }, select: { userId: true },
  })
  const policies = await db.providerBookingPolicy.findMany({
    where: { practiceId }, select: { providerUserId: true, publiclyBookable: true, practitionerSlug: true },
  })
  const policyByProvider = new Map(policies.map((policy) => [policy.providerUserId, policy]))
  const providerIds = members.map(({ userId }) => userId).filter((id) => isPublicBookingProvider(configured, policyByProvider.get(id)))
  const scope = { practiceId, therapistId: { in: providerIds } }
  const [rules, schedules, overrides] = await Promise.all([
    db.therapistAvailabilityRule.findMany({
      where: { ...scope, active: true }, select: { ...intervals, therapistId: true, dayOfWeek: true },
    }),
    db.calendarAvailabilitySchedule.findMany({
      where: { ...scope, active: true },
      select: { therapistId: true, effectiveFrom: true, effectiveTo: true, intervals: { select: { ...intervals, dayOfWeek: true } } },
      orderBy: [{ effectiveFrom: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    }),
    db.calendarAvailabilityOverride.findMany({
      where: { ...scope, date: { gte: range.startsAt, lt: range.endsAt } },
      select: { therapistId: true, date: true, kind: true, intervals: { select: intervals } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  ])
  return new Map(providerIds.map((id) => {
    const weeklyRules = rules.filter(({ therapistId }) => therapistId === id)
    const providerSchedules = schedules.filter(({ therapistId }) => therapistId === id)
    const providerOverrides = overrides.filter(({ therapistId }) => therapistId === id).map((override) => ({
      ...override, date: calendarDateParts(override.date, timeZone).date,
    }))
    const windows = range.dates.flatMap((date) =>
      resolveAvailabilityForDate({ date, weeklyRules, schedules: providerSchedules, overrides: providerOverrides })
        .intervals.flatMap((interval) => availabilityIntervalBounds(date, interval, timeZone)))
    return [id, windows]
  }))
}
