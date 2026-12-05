/** @import { Prisma } from "@prisma/client" */
import { bookingPrepaymentClaimCutoff } from "./practice-payments/booking-prepayment.js"

const MINUTE = 60_000
const MANUAL_WAITLIST_APPROVAL_MINUTES = 15

/**
 * Keep approval before checkout and both before the occupied start, which
 * includes preparation. Notice is measured from the client-facing start.
 * @param {{ startsAt: Date, occupiedStart: Date, noticeMinutes: number, paid: boolean, manualApproval?: boolean }} input
 */
export function waitlistClaimDeadline({ startsAt, occupiedStart, noticeMinutes, paid, manualApproval = false }) {
  const workflowDeadline = paid ? bookingPrepaymentClaimCutoff(occupiedStart) : occupiedStart
  return new Date(Math.min(
    +startsAt - noticeMinutes * MINUTE,
    +workflowDeadline - (manualApproval ? MANUAL_WAITLIST_APPROVAL_MINUTES * MINUTE : 0),
  ))
}

/**
 * End the timed reservation while there is still time to claim and book.
 * @param {Parameters<typeof waitlistClaimDeadline>[0] & { now: Date, offerMinutes: number }} input
 */
export function waitlistTimedOfferDeadline({ now, offerMinutes, ...claim }) {
  const expiresAt = new Date(Math.min(+now + offerMinutes * MINUTE, +waitlistClaimDeadline(claim)))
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
    notice: { withdrawnAt: null, entry: openWaitlistEntryWhere(now) },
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
