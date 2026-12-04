import "server-only"

import type { Prisma } from "@prisma/client"
import { sendWaitlistWithdrawalEmail } from "@/lib/auth-mail"
import { waitlistMessageLeaveUrl } from "@/lib/booking-waitlist-message-leave"
import { noticeEmail, recipientSelect } from "@/lib/booking-waitlist-openings"
import { acceptsWaitlistSmsNumber, hasWaitlistSmsDelivery, sendWaitlistWithdrawalSms } from "@/lib/booking-waitlist-sms"
import { prisma } from "@/lib/prisma"
import { openWaitlistEntryWhere } from "@/lib/waitlist-timed-occupancy.js"

const withdrawalRetryWindowMs = 24 * 60 * 60_000

export function pendingWaitlistWithdrawalWhere(now: Date): Prisma.BookingWaitlistOpeningNoticeWhereInput {
  return {
    withdrawnAt: { gte: new Date(+now - withdrawalRetryWindowMs) },
    entry: openWaitlistEntryWhere(now),
    AND: [{ OR: [
      { emailSelected: true, withdrawalEmailAttemptedAt: null, entry: { emailNotices: true } },
      ...(hasWaitlistSmsDelivery() ? [{
        recipientSmsPhone: { not: null }, withdrawalSmsAttemptedAt: null,
        entry: { smsConsentedAt: { not: null }, smsWithdrawnAt: null },
      }] : []),
    ] }],
  }
}

type Channel = "email" | "sms"

/** Receipts are separate from the original opening so retries never resend either message. */
async function claimWithdrawalDelivery(id: string, channel: Channel) {
  return prisma.$transaction(async (tx) => {
    const notice = await tx.bookingWaitlistOpeningNotice.findUnique({ where: { id }, select: { entryId: true } })
    if (!notice) return null
    await tx.$queryRaw`SELECT id FROM "BookingWaitlistEntry" WHERE id = ${notice.entryId} FOR UPDATE`
    const opening = await tx.bookingWaitlistOpeningNotice.findFirst({
      where: { id, ...pendingWaitlistWithdrawalWhere(new Date()) },
      include: { entry: { include: { practiceClient: { select: recipientSelect } } } },
    })
    if (!opening || noticeEmail(opening.entry.practiceClient) !== opening.recipientEmail
      || (opening.entry.createdById && opening.entry.createdById !== opening.entry.practiceClient.userId)) return null

    const now = new Date()
    const { entry, recipientSmsPhone: phone } = opening
    if (channel === "sms") {
      if (opening.withdrawalSmsAttemptedAt || !phone || !acceptsWaitlistSmsNumber(phone)
        || entry.smsConsentPhone !== phone || !entry.smsConsentedAt || entry.smsWithdrawnAt) return null
      await tx.bookingWaitlistOpeningNotice.update({ where: { id }, data: { withdrawalSmsAttemptedAt: now } })
    } else {
      if (opening.withdrawalEmailAttemptedAt || !opening.emailSelected || !entry.emailNotices) return null
      await tx.bookingWaitlistOpeningNotice.update({ where: { id }, data: { withdrawalEmailAttemptedAt: now } })
    }
    return opening
  })
}

async function deliverWithdrawal(id: string, channel: Channel) {
  // A missing signed leave URL does not qualify for SMS delivery.
  const leaveUrl = waitlistMessageLeaveUrl(id)
  if (channel === "sms" && !leaveUrl) return
  const notice = await claimWithdrawalDelivery(id, channel)
  if (!notice) return

  if (channel === "sms") {
    const result = await sendWaitlistWithdrawalSms(id, notice.recipientSmsPhone!, leaveUrl!)
    if (result === "AMBIGUOUS") return
    await prisma.bookingWaitlistOpeningNotice.update({
      where: { id },
      data: result === "DELIVERED" ? { withdrawalSmsDeliveredAt: new Date() } : { withdrawalSmsAttemptedAt: null },
    })
  } else {
    const result = await sendWaitlistWithdrawalEmail(notice.recipientEmail, notice.entry.practiceId, leaveUrl)
    if (result.notAttempted || result.delivered) {
      await prisma.bookingWaitlistOpeningNotice.update({
        where: { id },
        data: result.delivered ? { withdrawalEmailDeliveredAt: new Date() } : { withdrawalEmailAttemptedAt: null },
      })
    }
  }
}

/** Run after the withdrawal commits, including worker recovery if the original request stops. */
export async function deliverWaitlistWithdrawals(ids: string[]) {
  return Promise.allSettled(ids.flatMap((id) => [deliverWithdrawal(id, "email"), deliverWithdrawal(id, "sms")]))
}
