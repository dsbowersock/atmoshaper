import { timedResourceWindows } from "./calendar-resource-allocation.js"

import type { ScheduledPublicBookingSequenceOption } from "./public-booking-sequences.js"

export type WaitlistReservation = {
  sortOrder: number
  ownerUserId: string
  startsAt: Date
  endsAt: Date
  resourceIds: string[]
  resourceWindows?: unknown
}

/** Capture the full occupied interval for each item of an exact opening. */
export function reservationsForWaitlistOption(option: ScheduledPublicBookingSequenceOption) {
  return option.items.map((item) => ({
    sortOrder: item.sortOrder,
    ownerUserId: item.providerUserId,
    startsAt: new Date(item.occupiedStartsAt),
    endsAt: new Date(item.occupiedEndsAt),
    resourceIds: item.resourceIds,
    ...(item.resourceBookings && { resourceWindows: item.resourceBookings.map(({ resourceId, startsAt, endsAt }) => ({
      resourceId, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(),
    })) }),
  }))
}

/** A changed service buffer or resource setup requires a new offer for the new reservation. */
export function sameWaitlistReservations(expected: WaitlistReservation[], current: WaitlistReservation[]) {
  return expected.length === current.length && expected.every((reservation, index) => {
    const item = current[index]
    const actual = timedResourceWindows(item)
    const held = timedResourceWindows(reservation)
    return reservation.sortOrder === item.sortOrder && reservation.ownerUserId === item.ownerUserId
      && +reservation.startsAt === +item.startsAt && +reservation.endsAt === +item.endsAt
      && held.length === actual.length && held.every(({ resourceId, startsAt, endsAt }, resourceIndex) =>
        resourceId === actual[resourceIndex].resourceId && +startsAt === +actual[resourceIndex].startsAt
          && +endsAt === +actual[resourceIndex].endsAt)
  })
}

/** Preserve both the exact item IDs and their windows when checking or claiming a timed hold. */
export function heldWaitlistResources(held?: WaitlistReservation[]) {
  return held && {
    heldResourceIds: held.map(({ resourceIds }) => resourceIds),
    heldResourceWindows: held.map(timedResourceWindows),
  }
}

/** Prisma distinguishes database null from JSON null; legacy holds omit the optional window map. */
export function waitlistReservationCreateData(reservations: WaitlistReservation[]) {
  return reservations.map(({ resourceWindows, ...reservation }) => ({
    ...reservation,
    ...(Array.isArray(resourceWindows) && { resourceWindows }),
  }))
}
