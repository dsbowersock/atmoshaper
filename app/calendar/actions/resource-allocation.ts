import "server-only"

import { Prisma } from "@prisma/client"
import { allocateCalendarResourceWindows, allocateConcurrentResourceWindows, configuredRoomMove, namedResourceRequirementsSelect, resourcePoolRequirementsSelect, serviceResourceRequirements, serviceResourceWindowRequirements, serviceRoomMoveSelect, timedResourceWindows, type ResourceBookingWindow, type ResourceWindowRequirement } from "@/lib/calendar-resource-allocation.js"
import { elapsedBookingPrepaymentWhere } from "@/lib/practice-payments/booking-prepayment.js"
import { activeWaitlistTimedOfferWhere } from "@/lib/waitlist-timed-occupancy.js"
import { serviceVariantBookableMinutes } from "@/lib/service-catalog"
import { CalendarReservationConflictError, lockCalendarResourceRows } from "./availability"

type Db = Prisma.TransactionClient
type ResourceOccupancy = ResourceBookingWindow
type ResourceSlot = { startsAt: Date; endsAt: Date; requirements: string[][]; heldIds?: string[] }
type WindowSlot = {
  startsAt: Date
  endsAt: Date
  requirements: ResourceWindowRequirement[]
  heldIds?: string[]
  heldWindows?: ResourceBookingWindow[]
}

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
      UNION ALL
      SELECT phase."firstPoolId" FROM "ServiceTypeRoomMove" phase
      JOIN "ServiceVariant" variant ON variant."serviceTypeId" = phase."serviceTypeId"
      WHERE variant.id IN (${Prisma.join(variantIds)})
      UNION ALL
      SELECT phase."secondPoolId" FROM "ServiceTypeRoomMove" phase
      JOIN "ServiceVariant" variant ON variant."serviceTypeId" = phase."serviceTypeId"
      WHERE variant.id IN (${Prisma.join(variantIds)})
    )
    ORDER BY id FOR SHARE
  `)
  return readServiceResourceCatalog(tx, practiceId, variantIds)
}

/** Read all current resource candidates, including phase-specific rooms and pool members. */
export function readServiceResourceCatalog(tx: Db, practiceId: string, variantIds: string[]) {
  return tx.serviceVariant.findMany({
    where: { id: { in: variantIds }, active: true, serviceType: { practiceId, active: true } },
    select: {
      id: true, updatedAt: true, clientVisible: true, eligibleProviderIds: true, concurrentPackageName: true, concurrentPackageVariantIds: true, durationMinutes: true, processingMinutes: true,
      bufferBeforeMinutes: true, bufferAfterMinutes: true,
      serviceType: { select: { updatedAt: true, clientVisible: true, bookingRole: true, eligibleProviderIds: true,
        couplesBooking: true, roomMove: serviceRoomMoveSelect, publicEntryAction: true } },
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

/** Traditional single-interval reservations use the same matcher as room moves. */
function withWindows({ startsAt, endsAt, requirements, heldIds }: ResourceSlot): WindowSlot {
  return { startsAt, endsAt, heldIds, requirements: requirements.map((candidates) => ({ candidates, startsAt, endsAt })) }
}

/** Staff service composition already has an occupied start. Walk the variants in their chosen order. */
export function staffAppointmentResourceSlots(
  variants: Awaited<ReturnType<typeof lockServiceResourceCatalog>>,
  practiceId: string, startsAt: Date, endsAt: Date,
): WindowSlot[] {
  if (!variants.some(configuredRoomMove)) {
    return [withWindows({ startsAt, endsAt, requirements: combinedStaffResourceRequirements(variants, practiceId) })]
  }
  let nextStart = startsAt
  return variants.map((variant) => {
    const startsAt = nextStart
    const endsAt = new Date(+startsAt + serviceVariantBookableMinutes(variant) * 60_000)
    const clientStartsAt = new Date(+startsAt + variant.bufferBeforeMinutes * 60_000)
    nextStart = endsAt
    return { startsAt, endsAt, requirements: serviceResourceWindowRequirements(variant, practiceId, { startsAt, endsAt, clientStartsAt }) }
  })
}

/** Allocate actual items only after all contenders have taken the same resource locks. */
export async function allocateLockedCalendarResourceWindows(
  tx: Db, practiceId: string, slots: WindowSlot[], excludeWaitlistNoticeId?: string, concurrent = false,
) {
  await lockCalendarResourceRows(tx, slots.flatMap(({ requirements }) => requirements.flatMap(({ candidates }) => candidates)))
  return readCalendarResourceWindowAllocations(tx, practiceId, slots, { excludeWaitlistNoticeId, concurrent })
}

export async function allocateLockedCalendarResources(tx: Db, practiceId: string, slots: ResourceSlot[]) {
  return (await allocateLockedCalendarResourceWindows(tx, practiceId, slots.map(withWindows)))
    .map((windows) => windows.map(({ resourceId }) => resourceId))
}

export async function readCalendarResourceAllocations(
  tx: Db, practiceId: string, slots: ResourceSlot[], options: { planned?: ResourceOccupancy[] } = {},
) {
  return (await readCalendarResourceWindowAllocations(tx, practiceId, slots.map(withWindows), options))
    .map((windows) => windows.map(({ resourceId }) => resourceId))
}

/** Preview actual room windows against persisted occupancy and earlier ready import rows. */
export async function readCalendarResourceWindowAllocations(
  tx: Db, practiceId: string, slots: WindowSlot[],
  { excludeWaitlistNoticeId, planned = [], concurrent = false }: { excludeWaitlistNoticeId?: string; planned?: ResourceOccupancy[]; concurrent?: boolean } = {},
) {
  const ids = [...new Set(slots.flatMap(({ requirements }) => requirements.flatMap(({ candidates }) => candidates)))]
  if (!ids.length && slots.every(({ requirements, heldIds }) => !requirements.length && !heldIds?.length)) {
    return slots.map((): ResourceBookingWindow[] => [])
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
      select: { resourceIds: true, startsAt: true, endsAt: true, resourceWindows: true },
    }),
  ])
  const activeIds = new Set(active.map(({ id }) => id))
  const occupied = [
    ...planned,
    ...bookings,
    ...holds.flatMap(timedResourceWindows),
  ]
  const isAvailable = ({ resourceId, startsAt, endsAt }: ResourceBookingWindow) =>
    activeIds.has(resourceId) && !occupied.some((block) =>
      block.resourceId === resourceId && block.startsAt < endsAt && block.endsAt > startsAt)
  if (concurrent) {
    const assigned = allocateConcurrentResourceWindows(slots.map(({ requirements }) => requirements), isAvailable)
    if (!assigned) throw new CalendarReservationConflictError("A required room or resource is no longer available.")
    return assigned
  }
  return slots.map(({ requirements, heldIds, heldWindows }) => {
    const assigned = allocateCalendarResourceWindows(requirements, isAvailable, heldIds, heldWindows)
    if (!assigned) throw new CalendarReservationConflictError("A required room or resource is no longer available.")
    occupied.push(...assigned)
    return assigned
  })
}
