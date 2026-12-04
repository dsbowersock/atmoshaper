/** @import { Prisma } from "@prisma/client" */
import { bookingPrepaymentClaimCutoff } from "./practice-payments/booking-prepayment.js"

const MINUTE = 60_000

/**
 * Bound a timed offer by the ordinary notice rule, prep start, and complete
 * checkout window. A null result means there's no time left for an offer.
 * @param {{
 *   now: Date, startsAt: Date, occupiedStart: Date, offerMinutes: number,
 *   noticeMinutes: number, paid: boolean,
 * }} input
 */
export function waitlistTimedOfferDeadline({ now, startsAt, occupiedStart, offerMinutes, noticeMinutes, paid }) {
  const expiresAt = new Date(Math.min(
    +now + offerMinutes * MINUTE,
    +startsAt - noticeMinutes * MINUTE,
    paid ? +bookingPrepaymentClaimCutoff(occupiedStart) : +occupiedStart,
  ))
  return expiresAt > now ? expiresAt : null
}

/** @param {Date} now @returns {Prisma.BookingWaitlistEntryWhereInput} */
export function openWaitlistEntryWhere(now) {
  return { status: "OPEN", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }
}

/**
 * A successful claim hands the interval to the normal booking before it
 * retires this reservation. Leaving the waitlist or reaching the deadline
 * releases an unclaimed offer on the next read without a worker.
 * @param {Date} now
 * @returns {Prisma.BookingWaitlistTimedOfferWhereInput}
 */
export function activeWaitlistTimedOfferWhere(now) {
  return {
    expiresAt: { gt: now },
    claimedAt: null,
    declinedAt: null,
    notice: { entry: openWaitlistEntryWhere(now) },
  }
}

/**
 * A version for cached availability that also changes when time elapses.
 * The row set covers shared providers as well as the practice's own rooms.
 * @param {Prisma.TransactionClient} db
 * @param {string} practiceId
 * @param {string[]} providerIds
 */
export async function activeWaitlistOccupancyVersion(db, practiceId, providerIds) {
  const offers = await db.bookingWaitlistTimedOffer.findMany({
    where: {
      ...activeWaitlistTimedOfferWhere(new Date()),
      OR: [{ practiceId }, { reservations: { some: { ownerUserId: { in: providerIds } } } }],
    },
    orderBy: { noticeId: "asc" },
    select: { noticeId: true },
  })
  return offers.map(({ noticeId }) => noticeId)
}
