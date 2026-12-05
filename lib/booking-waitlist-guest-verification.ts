import "server-only"

import { createHash, randomBytes } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { waitlistGuestOpeningBrowserHash } from "./booking-waitlist-guest-proof"
import { readCurrentWaitlistOpening, resolveWaitlistOpening } from "./booking-waitlist-openings"
import { runCommerceTransaction } from "./commerce/transactions"
import { prisma } from "./prisma"
import { activeWaitlistTimedOfferWhere } from "./waitlist-timed-occupancy.js"

const codeLifetime = 5 * 60_000
const resendInterval = 30_000

async function availableGuestOffer(db: Prisma.TransactionClient, noticeId: string, now: Date) {
  const notice = await readCurrentWaitlistOpening(db, noticeId, now)
  if (!notice?.timedOffer || notice.timedOffer.recipientUserId || notice.claimedBookingGroupId || !await resolveWaitlistOpening(db, notice, now)) {
    return null
  }
  return { notice, offer: notice.timedOffer }
}

function codeHash(code: string) {
  return createHash("sha256").update(code).digest("hex")
}

/** Issue a short-lived code for one browser. Resends leave other live challenges intact. */
export async function issueWaitlistGuestVerification(noticeId: string, browserToken: string) {
  const code = randomBytes(9).toString("base64url")
  return runCommerceTransaction(prisma, async (tx) => {
    const available = await availableGuestOffer(tx, noticeId, new Date())
    if (!available) return null
    const { notice, offer } = available
    const browserHash = waitlistGuestOpeningBrowserHash(notice, browserToken)
    if (!browserHash) return null

    const now = new Date()
    const reserved = await tx.bookingWaitlistTimedOffer.updateMany({
      where: {
        ...activeWaitlistTimedOfferWhere(now), noticeId, recipientUserId: null,
        OR: [{ guestChallengeIssuedAt: null }, { guestChallengeIssuedAt: { lte: new Date(+now - resendInterval) } }],
      },
      data: { guestChallengeIssuedAt: now },
    })
    if (!reserved.count) return null

    await tx.bookingWaitlistGuestVerification.deleteMany({
      where: { noticeId, expiresAt: { lte: now }, verifiedAt: null },
    })
    await tx.bookingWaitlistGuestVerification.create({
      data: { browserHash, noticeId, codeHash: codeHash(code), expiresAt: new Date(Math.min(+offer.expiresAt, +now + codeLifetime)) },
    })
    return { code, email: notice.recipientEmail, practiceId: notice.entry.practiceId, offerExpiresAt: offer.expiresAt }
  })
}

/** Only the requesting browser can consume the code, and only while the exact offer is live. */
export async function verifyWaitlistGuestContact(noticeId: string, browserToken: string | undefined, code: string) {
  if (!browserToken || !/^[a-zA-Z0-9_-]{12}$/.test(code)) return false
  return runCommerceTransaction(prisma, async (tx) => {
    const available = await availableGuestOffer(tx, noticeId, new Date())
    const browserHash = available && waitlistGuestOpeningBrowserHash(available.notice, browserToken)
    if (!browserHash) return false

    const now = new Date()
    const verified = await tx.bookingWaitlistGuestVerification.updateMany({
      where: {
        browserHash, noticeId, verifiedAt: null, codeHash: codeHash(code), expiresAt: { gt: now },
        offer: { recipientUserId: null, ...activeWaitlistTimedOfferWhere(now) },
      },
      data: { verifiedAt: now, codeHash: null },
    })
    return verified.count === 1
  })
}
