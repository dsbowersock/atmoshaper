import type { ScheduledPublicBookingSequenceOption } from "./public-booking-sequences.js"

export type WaitlistReservation = {
  sortOrder: number
  ownerUserId: string
  startsAt: Date
  endsAt: Date
  resourceIds: string[]
}

/** Capture the full occupied interval for each item of an exact opening. */
export function reservationsForWaitlistOption(option: ScheduledPublicBookingSequenceOption) {
  return option.items.map((item) => ({
    sortOrder: item.sortOrder,
    ownerUserId: item.providerUserId,
    startsAt: new Date(item.occupiedStartsAt),
    endsAt: new Date(item.occupiedEndsAt),
    resourceIds: item.resourceIds,
  }))
}

/** A changed service buffer or resource setup requires a new offer for the new reservation. */
export function sameWaitlistReservations(expected: WaitlistReservation[], current: WaitlistReservation[]) {
  return expected.length === current.length && expected.every((reservation, index) => {
    const item = current[index]
    return reservation.sortOrder === item.sortOrder && reservation.ownerUserId === item.ownerUserId
      && +reservation.startsAt === +item.startsAt && +reservation.endsAt === +item.endsAt
      && reservation.resourceIds.length === item.resourceIds.length
      && reservation.resourceIds.every((id, resourceIndex) => id === item.resourceIds[resourceIndex])
  })
}
