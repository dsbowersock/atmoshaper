import "server-only"

import { createHmac, timingSafeEqual } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { getAuthSecret, getSiteUrl } from "@/lib/auth-env"
import { openWaitlistEntryWhere } from "@/lib/booking-waitlist"
import { validWaitlistOpeningId } from "@/lib/booking-waitlist-openings"

const leavePath = "/appointment-waitlist/leave"

function leaveSignature(noticeId: string) {
  const secret = getAuthSecret()
  return secret ? createHmac("sha256", secret).update("waitlist-opening-leave-v1:").update(noticeId).digest("hex") : null
}

/** This message credential grants one cancellation. It cannot manage an entry or claim an opening. */
export function waitlistMessageLeaveUrl(noticeId: string) {
  const signature = leaveSignature(noticeId)
  return signature ? new URL(`${leavePath}/${noticeId}.${signature}`, getSiteUrl()).href : undefined
}

function verifiedNoticeId(token: unknown) {
  if (typeof token !== "string" || token.length !== 101 || token[36] !== ".") return null
  const noticeId = token.slice(0, 36)
  const signature = token.slice(37)
  if (!validWaitlistOpeningId(noticeId) || !/^[a-f0-9]{64}$/.test(signature)) return null
  const expected = leaveSignature(noticeId)
  return expected && timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(expected, "hex")) ? noticeId : null
}

/** The link remains usable after the opening expires, while the selected waitlist entry is active. */
export async function leaveWaitlistFromMessage(tx: Prisma.TransactionClient, token: unknown, now = new Date()) {
  const noticeId = verifiedNoticeId(token)
  if (!noticeId) return false
  const notice = await tx.bookingWaitlistOpeningNotice.findUnique({
    where: { id: noticeId }, select: { entryId: true },
  })
  if (!notice) return false
  const changed = await tx.bookingWaitlistEntry.updateMany({
    where: { id: notice.entryId, ...openWaitlistEntryWhere(now) },
    data: { status: "CANCELLED" },
  })
  return changed.count === 1
}
