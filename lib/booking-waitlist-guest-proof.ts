import { createHash, createHmac, timingSafeEqual } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { validWaitlistEntryId, waitlistGuestTokenHash } from "./booking-waitlist.ts"

const cookiePrefix = "atmo-book-waitlist-"
export const waitlistGuestReceiptLifetimeSeconds = 15 * 60

function bookingProof(digest: string, entryId: string) {
  return createHmac("sha256", digest).update(`atmo-guest-waitlist-booking-v1:${entryId}`).digest("hex")
}

/** Issue a separate bearer for booking so reading it cannot grant entry management. */
export function waitlistGuestBookingCookie(entryId: string, managementToken: string) {
  const digest = waitlistGuestTokenHash(managementToken)
  if (!digest) return null
  return {
    name: `${cookiePrefix}${digest.slice(0, 24)}`, value: `${entryId}.${bookingProof(digest, entryId)}`,
    httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production",
    path: "/book", maxAge: 400 * 24 * 60 * 60,
  }
}

export function readWaitlistGuestBookingProofs(cookies: { name: string; value: string }[]) {
  const proofs = new Map<string, string>()
  for (const { name, value } of cookies) {
    if (!name.startsWith(cookiePrefix)) continue
    const [entryId, proof, ...extra] = value.split(".")
    if (validWaitlistEntryId(entryId) && /^[0-9a-f]{64}$/.test(proof) && !extra.length) proofs.set(entryId, proof)
  }
  return proofs
}

/** Freeze only proof-verified entry IDs on the booking for later approval or payment. */
export async function verifiedGuestBookingWaitlistEntries(
  tx: Prisma.TransactionClient,
  practiceId: string,
  practiceClientId: string,
  proofs: ReadonlyMap<string, string> | undefined,
) {
  if (!proofs?.size) return []
  const candidates = await tx.bookingWaitlistEntry.findMany({
    where: { practiceId, practiceClientId, id: { in: [...proofs.keys()] }, createdById: null, practiceClient: { userId: null } },
    select: { id: true, guestManagementTokenHash: true },
  })
  return candidates.flatMap(({ id, guestManagementTokenHash }) => {
    const claimed = proofs.get(id)
    if (!claimed || !guestManagementTokenHash) return []
    const expected = bookingProof(guestManagementTokenHash, id)
    return timingSafeEqual(Buffer.from(claimed, "hex"), Buffer.from(expected, "hex")) ? [id] : []
  })
}

export function waitlistGuestOpeningCookieName(noticeId: string) {
  return "atmo-waitlist-proof-" + noticeId
}

/** Bind the browser secret to the exact offer and current guest entry ownership. */
export function waitlistGuestOpeningBrowserHash(notice: {
  id: string
  entryId: string
  recipientEmail: string
  entry: { practiceClientId: string }
}, browserToken: string | undefined) {
  const tokenHash = waitlistGuestTokenHash(browserToken)
  if (!tokenHash) return null
  return createHash("sha256").update(JSON.stringify([
    notice.id, notice.entryId, notice.entry.practiceClientId, notice.recipientEmail, tokenHash,
  ])).digest("hex")
}
