import "server-only"

import type { Prisma } from "@prisma/client"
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
