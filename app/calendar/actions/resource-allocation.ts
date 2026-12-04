import "server-only"

import { Prisma } from "@prisma/client"
import { allocateCalendarResources, namedResourceRequirementsSelect, resourcePoolRequirementsSelect, serviceResourceRequirements } from "@/lib/calendar-resource-allocation.js"
import { elapsedBookingPrepaymentWhere } from "@/lib/practice-payments/booking-prepayment.js"
import { activeWaitlistTimedOfferWhere } from "@/lib/waitlist-timed-occupancy.js"
import { CalendarReservationConflictError, lockCalendarResourceRows } from "./availability"

type Db = Prisma.TransactionClient
type ResourceOccupancy = { resourceId: string; startsAt: Date; endsAt: Date }
type ResourceSlot = { startsAt: Date; endsAt: Date; requirements: string[][]; heldIds?: string[] }

/** Service saves lock the parent before changing variant requirements. Pool saves lock the pool before changing membership. */
export async function lockServiceResourceCatalog(tx: Db, practiceId: string, variantIds: string[]) {
  if (!variantIds.length) return []
  await tx.$queryRaw(Prisma.sql`
    SELECT id FROM "ServiceType"
    WHERE "practiceId" = ${practiceId} AND id IN (
      SELECT "serviceTypeId" FROM "ServiceVariant" WHERE id IN (${Prisma.join(variantIds)})
    )
    ORDER BY id FOR SHARE
  `)
  await tx.$queryRaw(Prisma.sql`
    SELECT id FROM "CalendarResourcePool"
    WHERE "practiceId" = ${practiceId} AND id IN (
      SELECT "poolId" FROM "ServiceVariantResourcePool" WHERE "serviceVariantId" IN (${Prisma.join(variantIds)})
    )
    ORDER BY id FOR SHARE
  `)
  return tx.serviceVariant.findMany({
    where: { id: { in: variantIds }, active: true, serviceType: { practiceId, active: true } },
    select: {
      id: true, updatedAt: true, clientVisible: true,
      serviceType: { select: { updatedAt: true, clientVisible: true, couplesBooking: true } },
      resourceRequirements: namedResourceRequirementsSelect,
      resourcePoolRequirements: resourcePoolRequirementsSelect,
    },
  })
}

/** A staff-composed booking uses one Calendar event across its services. Reserve each named item and each pool once for that full interval. */
export function combinedStaffResourceRequirements(
  variants: Awaited<ReturnType<typeof lockServiceResourceCatalog>>, practiceId: string, extraNamedIds: string[] = [],
) {
  const named = new Map(variants.flatMap(({ resourceRequirements }) =>
    resourceRequirements.map((entry) => [entry.resourceId, entry] as const)))
  const pools = new Map(variants.flatMap(({ resourcePoolRequirements }) =>
    resourcePoolRequirements.map((entry) => [entry.poolId, entry] as const)))
  const requirements = serviceResourceRequirements({
    resourceRequirements: [...named.values()], resourcePoolRequirements: [...pools.values()],
  }, practiceId)
  return [...requirements, ...extraNamedIds.filter((id) => !named.has(id)).map((id) => [id])]
}

/** Allocate actual items only after all contenders have taken the same resource locks. */
export async function allocateLockedCalendarResources(
  tx: Db, practiceId: string, slots: ResourceSlot[], excludeWaitlistNoticeId?: string,
) {
  await lockCalendarResourceRows(tx, slots.flatMap(({ requirements }) => requirements.flat()))
  return readCalendarResourceAllocations(tx, practiceId, slots, { excludeWaitlistNoticeId })
}

/** Preview allocations against persisted occupancy and any earlier ready rows in an import. */
export async function readCalendarResourceAllocations(
  tx: Db, practiceId: string, slots: ResourceSlot[],
  { excludeWaitlistNoticeId, planned = [] }: { excludeWaitlistNoticeId?: string; planned?: ResourceOccupancy[] } = {},
) {
  const ids = [...new Set(slots.flatMap(({ requirements }) => requirements.flat()))]
  if (!ids.length && slots.every(({ requirements, heldIds }) => !requirements.length && !heldIds?.length)) {
    return slots.map((): string[] => [])
  }
  const now = new Date()
  const overlaps = slots.map(({ startsAt, endsAt }) => ({ startsAt: { lt: endsAt }, endsAt: { gt: startsAt } }))
  const [active, bookings, holds] = await Promise.all([
    tx.calendarResource.findMany({ where: { practiceId, id: { in: ids }, active: true }, select: { id: true } }),
    tx.calendarResourceBooking.findMany({
      where: {
        resourceId: { in: ids }, OR: overlaps,
        event: {
          blocksAvailability: true,
          status: { in: ["REQUESTED", "CONFIRMED", "ACTIVE"] },
          NOT: { appointment: { bookingGroup: { prepayment: elapsedBookingPrepaymentWhere(now) } } },
          OR: [{ appointment: null }, { appointment: { departures: { none: { state: "TRANSFERRED" } } } }],
        },
      },
      select: { resourceId: true, startsAt: true, endsAt: true },
    }),
    tx.bookingWaitlistTimedReservation.findMany({
      where: {
        resourceIds: { hasSome: ids }, OR: overlaps,
        offer: activeWaitlistTimedOfferWhere(now),
        ...(excludeWaitlistNoticeId ? { noticeId: { not: excludeWaitlistNoticeId } } : {}),
      },
      select: { resourceIds: true, startsAt: true, endsAt: true },
    }),
  ])
  const activeIds = new Set(active.map(({ id }) => id))
  const occupied = [
    ...planned,
    ...bookings,
    ...holds.flatMap(({ resourceIds, startsAt, endsAt }) => resourceIds.map((resourceId) => ({ resourceId, startsAt, endsAt }))),
  ]
  return slots.map(({ startsAt, endsAt, requirements, heldIds }) => {
    const assigned = allocateCalendarResources(requirements, (id) => activeIds.has(id) && !occupied.some((block) =>
      block.resourceId === id && block.startsAt < endsAt && block.endsAt > startsAt), heldIds)
    if (!assigned) throw new CalendarReservationConflictError("A required room or resource is no longer available.")
    occupied.push(...assigned.map((resourceId) => ({ resourceId, startsAt, endsAt })))
    return assigned
  })
}
