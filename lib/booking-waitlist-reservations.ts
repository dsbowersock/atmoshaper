import type { Prisma } from "@prisma/client"
import type { ScheduledPublicBookingSequenceOption } from "./public-booking-sequences.js"
import { serviceResourceIds } from "./service-catalog.js"

export type WaitlistReservation = Pick<Prisma.BookingWaitlistTimedReservationCreateManyInput,
  "sortOrder" | "ownerUserId" | "startsAt" | "endsAt" | "resourceIds">

/** Freeze room identities in deterministic order so a catalog edit can be detected at claim. */
export function waitlistReservationRooms(variants: Array<{ id: string } & Parameters<typeof serviceResourceIds>[0]>) {
  return new Map(variants.map((variant) => [variant.id, serviceResourceIds(variant).sort()]))
}

/** Capture the full occupied interval for each item of an exact opening. */
export function reservationsForWaitlistOption(option: ScheduledPublicBookingSequenceOption, rooms: ReadonlyMap<string, string[]>) {
  return option.items.map((item) => ({
    sortOrder: item.sortOrder,
    ownerUserId: item.providerUserId,
    startsAt: new Date(item.occupiedStartsAt),
    endsAt: new Date(item.occupiedEndsAt),
    resourceIds: rooms.get(item.serviceVariantId) ?? [],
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
