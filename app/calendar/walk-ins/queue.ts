import "server-only"

import { Prisma } from "@prisma/client"
import type { ServiceVariantForScheduling } from "../actions/service-catalog"
import { calendarAccessForMember, calendarLocationWhere } from "@/lib/calendar-location-permissions"
import { getCalendarLocationAccess } from "../actions/access"

export function walkInQueuePath(practiceId: string) {
  return `/calendar/walk-ins?practice=${encodeURIComponent(practiceId)}`
}

export class WalkInQueueError extends Error {}

/** Queue records are private to operators who can view and change their arrival location. */
export function walkInLocationWhere(access: ReturnType<typeof calendarAccessForMember>): Prisma.PracticeWalkInWhereInput {
  return { AND: [calendarLocationWhere(access.view), calendarLocationWhere(access.change)] }
}

/** The caller holds the practice operator lock so a status change and a booking serialize. */
export async function getWalkInForChange(
  tx: Prisma.TransactionClient,
  practiceId: string,
  userId: string,
  walkInId: string,
) {
  const access = await getCalendarLocationAccess(tx, practiceId, userId)
  const arrival = await tx.practiceWalkIn.findFirst({
    where: { id: walkInId, practiceId, ...walkInLocationWhere(access) },
    select: { id: true, fixedLocationId: true, clientName: true, status: true },
  })
  if (!arrival) throw new WalkInQueueError("This walk-in is unavailable.")
  return arrival
}

/** Service edits update the parent before changing variants or their required rooms. */
export async function lockWalkInServiceCatalog(
  tx: Prisma.TransactionClient,
  practiceId: string,
  variants: ServiceVariantForScheduling[],
) {
  const serviceIds = [...new Set(variants.map((variant) => variant.serviceTypeId))]
  await tx.$queryRaw(Prisma.sql`
    SELECT id FROM "ServiceType"
    WHERE "practiceId" = ${practiceId} AND id IN (${Prisma.join(serviceIds)})
    ORDER BY id FOR SHARE
  `)
  const current = await tx.serviceVariant.findMany({
    where: { id: { in: variants.map(({ id }) => id) }, active: true, serviceType: { practiceId, active: true } },
    select: { id: true, updatedAt: true, serviceType: { select: { updatedAt: true } } },
  })
  const originals = new Map(variants.map((variant) => [variant.id, variant]))
  if (current.length !== variants.length || current.some((variant) => {
    const original = originals.get(variant.id)
    return !original || +variant.updatedAt !== +original.updatedAt || +variant.serviceType.updatedAt !== +original.serviceType.updatedAt
  })) throw new WalkInQueueError("A selected service changed. Reload the appointment form and try again.")
}
