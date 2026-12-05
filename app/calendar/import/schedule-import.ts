import "server-only"

import type { Prisma } from "@prisma/client"
import { captureWaitlistWorkingHours, queueWaitlistWorkingHoursRelease } from "@/lib/booking-waitlist-working-hours"
import { availabilityIntervalBounds, calendarDateParts } from "@/lib/calendar"
import { availabilityContainsRange } from "@/lib/calendar-availability"
import type { PracticeImportInputRow, ScheduleImportRecord } from "@/lib/practice-import-input"
import { loadImportProviders, type ImportReviewRow } from "./schedule-scope"

type Input = PracticeImportInputRow<ScheduleImportRecord>
type Shift = { startMinute: number; endMinute: number }
type ShiftGroup = {
  therapistId: string
  date: string
  dayBounds: ReturnType<typeof availabilityIntervalBounds>
  entries: Input[]
}
type PlannedShift = { therapistId: string; date: string; dayStart: Date; intervals: Shift[] }

/** Dated shifts become one OPEN override per provider-day, with disjoint shift windows kept together. */
export async function planScheduleImport(db: Prisma.TransactionClient, practiceId: string, input: Input[]) {
  const [{ timezone }, providers] = await Promise.all([
    db.practice.findUniqueOrThrow({ where: { id: practiceId }, select: { timezone: true } }),
    loadImportProviders(db, practiceId, input),
  ])
  const today = calendarDateParts(new Date(), timezone).date
  const groups = new Map<string, ShiftGroup>()
  const rows: ImportReviewRow[] = []
  const targetByLine = new Map<number, string>()

  for (const entry of input) {
    const { providerEmail, date, startMinute, endMinute } = entry.record
    const provider = providers.get(providerEmail)
    if (!provider) {
      rows.push({ line: entry.line, status: "invalid", message: "No unique provider in this practice matches this email." })
      continue
    }
    if (date < today || !availabilityIntervalBounds(date, { startMinute, endMinute }, timezone).length) {
      rows.push({ line: entry.line, status: "invalid", message: "Choose a current or future shift with valid hours in the practice time zone." })
      continue
    }
    const key = JSON.stringify([provider, date])
    const existing = groups.get(key)
    if (existing) existing.entries.push(entry)
    else groups.set(key, {
      therapistId: provider,
      date,
      dayBounds: availabilityIntervalBounds(date, { startMinute: 0, endMinute: 1440 }, timezone),
      entries: [entry],
    })
  }

  const plannedGroups: PlannedShift[] = []
  const decisions = await Promise.all([...groups.values()].map(async (group) => {
    const dayStart = group.dayBounds[0].startsAt
    const dayEnd = group.dayBounds[group.dayBounds.length - 1].endsAt
    const overrides = await db.calendarAvailabilityOverride.findMany({
      where: {
        practiceId, therapistId: group.therapistId,
        OR: group.dayBounds.map(({ startsAt, endsAt }) => ({ date: { gte: startsAt, lt: endsAt } })),
      },
      select: { kind: true, intervals: { where: { active: true }, select: { startMinute: true, endMinute: true } } },
    })
    if (overrides.length) {
      const saved = overrides.length === 1 && overrides[0].kind === "OPEN" ? overrides[0].intervals : []
      return {
        group, entries: [],
        review: group.entries.map(({ line, record }) => saved.some((shift) =>
          shift.startMinute <= record.startMinute && shift.endMinute >= record.endMinute)
          ? { line, status: "duplicate", message: "Already in this practice's dated schedule." } as const
          : { line, status: "conflict", message: "A dated availability change already exists for this provider." } as const),
      }
    }

    const entries: Input[] = []
    const review: ImportReviewRow[] = []
    for (const entry of group.entries) {
      const { startMinute, endMinute } = entry.record
      if (entries.some(({ record }) => startMinute === record.startMinute && endMinute === record.endMinute)) {
        review.push({ line: entry.line, status: "duplicate", message: "Duplicate in this file." })
      } else if (entries.some(({ record }) => startMinute < record.endMinute && endMinute > record.startMinute)) {
        review.push({ line: entry.line, status: "conflict", message: "This shift overlaps another row in the file." })
      } else {
        entries.push(entry)
      }
    }
    const intervals = continuousShifts(entries)
    const bookings = await db.calendarEvent.findMany({
      where: {
        practiceId, ownerUserId: group.therapistId,
        status: { in: ["REQUESTED", "CONFIRMED", "ACTIVE"] }, blocksAvailability: true, kind: { in: ["APPOINTMENT", "CLASS"] },
        startsAt: { lt: dayEnd }, endsAt: { gt: dayStart },
      },
      select: { startsAt: true, endsAt: true },
    })
    // Only require imported hours to cover the parts of existing bookings on this day.
    if (bookings.some(({ startsAt, endsAt }) => group.dayBounds.some((bounds) => {
      const overlapStart = startsAt > bounds.startsAt ? startsAt : bounds.startsAt
      const overlapEnd = endsAt < bounds.endsAt ? endsAt : bounds.endsAt
      return overlapStart < overlapEnd && !availabilityContainsRange({
        availability: { intervals }, date: group.date, timeZone: timezone, startsAt: overlapStart, endsAt: overlapEnd,
      })
    }))) {
      return {
        group, entries: [],
        review: group.entries.map(({ line }) => ({ line, status: "conflict", message: "These hours would leave an existing booking outside the shift." } as const)),
      }
    }
    return { group, entries, review, intervals }
  }))

  for (const { group, entries, review, intervals } of decisions) {
    rows.push(...review)
    if (!entries.length || !intervals) continue
    const { therapistId, date, dayBounds: [{ startsAt: dayStart }] } = group
    plannedGroups.push({ therapistId, date, dayStart, intervals })
    for (const entry of entries) {
      targetByLine.set(entry.line, JSON.stringify([entry.line, therapistId, timezone]))
      rows.push({ line: entry.line, status: "ready", message: `Set dated availability in ${timezone}.` })
    }
  }
  const ready = input.filter(({ line }) => targetByLine.has(line))
  return {
    kind: "schedules" as const, rows, ready, timezone, groups: plannedGroups,
    targets: ready.map(({ line }) => targetByLine.get(line) ?? null),
  }
}

function continuousShifts(entries: Input[]) {
  const intervals: Shift[] = []
  const shifts = entries.map(({ record: { startMinute, endMinute } }) => ({ startMinute, endMinute }))
  shifts.sort((a, b) => a.startMinute - b.startMinute)
  for (const shift of shifts) {
    const previous = intervals.at(-1)
    if (previous?.endMinute === shift.startMinute) previous.endMinute = shift.endMinute
    else intervals.push(shift)
  }
  return intervals
}

/** Capture the imported days under the practitioner lock and persist the waitlist releases with the shifts. */
export async function writeScheduleImport(
  db: Prisma.TransactionClient, practiceId: string, actorUserId: string, plan: Awaited<ReturnType<typeof planScheduleImport>>,
) {
  const groupsByProvider = new Map<string, PlannedShift[]>()
  for (const group of plan.groups) {
    const shifts = groupsByProvider.get(group.therapistId)
    if (shifts) shifts.push(group)
    else groupsByProvider.set(group.therapistId, [group])
  }
  const now = new Date()
  const releaseIds: string[] = []
  for (const [therapistId, shifts] of groupsByProvider) {
    const previous = await captureWaitlistWorkingHours(db, { practiceId, therapistId }, { dates: shifts.map(({ date }) => date) }, now)
    let sourceId: string | undefined
    for (const { dayStart, intervals } of shifts) {
      const saved = await db.calendarAvailabilityOverride.create({
        data: {
          practiceId, therapistId, date: dayStart, timezone: plan.timezone, kind: "OPEN", createdById: actorUserId,
          intervals: { create: intervals },
        },
        select: { id: true },
      })
      // One release covers this provider's changed days, keyed by the first committed override in the import.
      sourceId ??= `hours:${saved.id}`
    }
    const releaseId = sourceId && await queueWaitlistWorkingHoursRelease(db, sourceId, previous)
    if (releaseId) releaseIds.push(releaseId)
  }
  return releaseIds
}
