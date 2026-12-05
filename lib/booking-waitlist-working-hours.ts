import "server-only"

import type { Prisma } from "@prisma/client"
import { normalizeBookingPolicy } from "@/lib/booking-policy"
import { calendarDateParts, dateAtMinute } from "@/lib/calendar"
import { resolveAvailabilityForDate } from "@/lib/calendar-availability"
import { openWaitlistEntryWhere, waitlistHasServiceSelection } from "@/lib/booking-waitlist"
import { nextBookingDates } from "@/lib/public-booking-sequences"
import { queueWaitlistCapacityRelease, type WaitlistWorkingHoursRelease } from "./booking-waitlist-openings"

type Db = Prisma.TransactionClient
type Scope = { practiceId: string; therapistId: string }
type DateFilter = "named-schedule" | { date: string } | { dates: string[] } | { dayOfWeek: number }

async function readWorkingHours(tx: Db, scope: Scope, timeZone: string, dates: string[]) {
  const [weeklyRules, schedules, storedOverrides] = await Promise.all([
    tx.therapistAvailabilityRule.findMany({ where: { ...scope, active: true } }),
    tx.calendarAvailabilitySchedule.findMany({
      where: { ...scope, active: true }, include: { intervals: true },
      orderBy: [{ effectiveFrom: "asc" }, { createdAt: "asc" }],
    }),
    tx.calendarAvailabilityOverride.findMany({
      where: { ...scope, date: { gte: dateAtMinute(dates[0], 0, timeZone), lt: dateAtMinute(dates.at(-1)!, 1440, timeZone) } },
      include: { intervals: true },
      orderBy: { createdAt: "asc" },
    }),
  ])
  const overrides = storedOverrides.map((override) => ({
    ...override, date: calendarDateParts(override.date, timeZone).date,
  }))
  return dates.map((date) => resolveAvailabilityForDate({ date, weeklyRules, schedules, overrides }).intervals)
}

/** Read the canonical pre-edit hours under the same provider lock as the availability write. */
export async function captureWaitlistWorkingHours(tx: Db, scope: Scope, filter: DateFilter, now = new Date()) {
  const entry = await tx.bookingWaitlistEntry.findFirst({
    where: { ...openWaitlistEntryWhere(now), practiceId: scope.practiceId, AND: [waitlistHasServiceSelection] },
    select: { practice: { select: { timezone: true, bookingPolicy: { select: { maxAdvanceDays: true } } } } },
  })
  if (!entry) return null
  const { timezone: timeZone, bookingPolicy } = entry.practice
  const dates = nextBookingDates(normalizeBookingPolicy(bookingPolicy).maxAdvanceDays, timeZone, now).filter((date) => {
    // Selecting a new named schedule may reveal weekly fallback hours on
    // dates where an older selected schedule supplied a different interval.
    if (filter === "named-schedule") return true
    if ("dates" in filter) return filter.dates.includes(date)
    if ("date" in filter) return date === filter.date
    return new Date(`${date}T00:00:00.000Z`).getUTCDay() === filter.dayOfWeek
  })
  return dates.length ? { scope, timeZone, dates, now, intervals: await readWorkingHours(tx, scope, timeZone, dates) } : null
}

/** Queue only changed working days. The matcher checks each sequence against its actual pre-edit hours. */
export async function queueWaitlistWorkingHoursRelease(
  tx: Db, sourceId: string, previous: Awaited<ReturnType<typeof captureWaitlistWorkingHours>>,
) {
  if (!previous) return null
  const { scope, timeZone, dates, intervals, now } = previous
  const current = await readWorkingHours(tx, scope, timeZone, dates)
  const released: WaitlistWorkingHoursRelease[] = dates.flatMap((date, index) => (
    current[index].length && JSON.stringify(intervals[index]) !== JSON.stringify(current[index]) ? [{
      id: sourceId,
      practiceId: scope.practiceId,
      ownerUserId: scope.therapistId,
      startsAt: dateAtMinute(date, 0, timeZone).toISOString(),
      endsAt: dateAtMinute(date, 1440, timeZone).toISOString(),
      practiceClientId: null,
      resourceBookings: [],
      previousHours: { date, timeZone, intervals: intervals[index] },
    }] : []
  ))
  return queueWaitlistCapacityRelease(tx, sourceId, released, now)
}
