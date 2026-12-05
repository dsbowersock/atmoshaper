import "server-only"

import type { Prisma } from "@prisma/client"
import { sendWaitlistWithdrawalEmail } from "@/lib/auth-mail"
import { waitlistMessageLeaveUrl } from "@/lib/booking-waitlist-message-leave"
import { noticeEmail, recipientSelect } from "@/lib/booking-waitlist-openings"
import { acceptsWaitlistSmsNumber, hasWaitlistSmsDelivery, sendWaitlistWithdrawalSms } from "@/lib/booking-waitlist-sms"
import { prisma } from "@/lib/prisma"
import { openWaitlistEntryWhere } from "@/lib/waitlist-timed-occupancy.js"

const withdrawalRetryWindowMs = 24 * 60 * 60_000
const withdrawalRetryDelayMs = 60_000

type Channel = "email" | "sms"
const retryFieldByChannel = { email: "withdrawalEmailRetryAt", sms: "withdrawalSmsRetryAt" } as const

function pendingWithdrawalChannelWhere(channel: Channel, now: Date): Prisma.BookingWaitlistOpeningNoticeWhereInput {
  return channel === "email" ? {
    emailSelected: true, withdrawalEmailAttemptedAt: null, entry: { emailNotices: true },
    OR: [{ withdrawalEmailRetryAt: null }, { withdrawalEmailRetryAt: { lte: now } }],
  } : {
    recipientSmsPhone: { not: null }, withdrawalSmsAttemptedAt: null,
    entry: { smsConsentedAt: { not: null }, smsWithdrawnAt: null },
    OR: [{ withdrawalSmsRetryAt: null }, { withdrawalSmsRetryAt: { lte: now } }],
  }
}

function availableWithdrawalChannels(): Channel[] {
  return hasWaitlistSmsDelivery() ? ["email", "sms"] : ["email"]
}

function withdrawalWindowWhere(now: Date): Prisma.BookingWaitlistOpeningNoticeWhereInput {
  return {
    withdrawnAt: { gt: new Date(+now - withdrawalRetryWindowMs) },
    entry: openWaitlistEntryWhere(now),
  }
}

/** Order one notice by its earliest eligible retry while retaining a turn for untouched channels. */
export async function selectDueWaitlistWithdrawals(now: Date, take: number) {
  const channels = availableWithdrawalChannels()
  const window = withdrawalWindowWhere(now)
  const [fresh, ...scheduled] = await Promise.all([
    prisma.bookingWaitlistOpeningNotice.findMany({
      where: { ...window, OR: channels.map((channel) => ({
        ...pendingWithdrawalChannelWhere(channel, now), [retryFieldByChannel[channel]]: null,
      })) },
      orderBy: [{ withdrawnAt: "asc" }, { id: "asc" }], select: { id: true }, take,
    }),
    ...channels.map(async (channel) => {
      const field = retryFieldByChannel[channel]
      const rows = await prisma.bookingWaitlistOpeningNotice.findMany({
        where: { ...window, AND: [pendingWithdrawalChannelWhere(channel, now), { [field]: { lte: now } }] },
        orderBy: [{ [field]: "asc" }, { id: "asc" }],
        select: { id: true, withdrawalEmailRetryAt: true, withdrawalSmsRetryAt: true }, take,
      })
      return rows.map(({ id, [field]: deadline }) => ({ id, deadline: +deadline! }))
    }),
  ])
  const seen = new Set(fresh.map(({ id }) => id))
  const retries = scheduled.flat().sort((a, b) => a.deadline - b.deadline || a.id.localeCompare(b.id))
    .filter(({ id }) => {
      if (seen.has(id)) return false
      seen.add(id)
      return true
    }).slice(0, take)
  return { fresh, retries }
}

/** Receipts are separate from the original opening so retries never resend either message. */
async function claimWithdrawalDelivery(id: string, channel: Channel, leaveUrl?: string) {
  if (channel === "sms" && !hasWaitlistSmsDelivery()) return null
  return prisma.$transaction(async (tx) => {
    const notice = await tx.bookingWaitlistOpeningNotice.findUnique({ where: { id }, select: { entryId: true } })
    if (!notice) return null
    await tx.$queryRaw`SELECT id FROM "BookingWaitlistEntry" WHERE id = ${notice.entryId} FOR UPDATE`
    const now = new Date()
    const opening = await tx.bookingWaitlistOpeningNotice.findFirst({
      where: { id, ...withdrawalWindowWhere(now), AND: [pendingWithdrawalChannelWhere(channel, now)] },
      include: { entry: { include: { practiceClient: { select: recipientSelect } } } },
    })
    if (!opening?.withdrawnAt) return null
    const { entry, recipientSmsPhone: phone } = opening
    const currentEmail = noticeEmail(entry.practiceClient)
    const wrongRecipient = (entry.createdById && entry.createdById !== entry.practiceClient.userId)
      || (currentEmail && currentEmail !== opening.recipientEmail)
      || (channel === "sms" && entry.smsConsentPhone !== phone)
    const notReady = !currentEmail || (channel === "sms" && (!phone || !leaveUrl || !acceptsWaitlistSmsNumber(phone)))
    if (wrongRecipient || notReady) {
      // Retire a changed destination for this withdrawal. An unverified contact or an
      // unavailable transport may recover, so let it return after other work advances.
      const retryAt = new Date(wrongRecipient ? +opening.withdrawnAt + withdrawalRetryWindowMs : +now + withdrawalRetryDelayMs)
      await tx.bookingWaitlistOpeningNotice.update({ where: { id }, data: channel === "sms"
        ? { withdrawalSmsRetryAt: retryAt } : { withdrawalEmailRetryAt: retryAt } })
      return null
    }

    await tx.bookingWaitlistOpeningNotice.update({ where: { id }, data: channel === "sms"
      ? { withdrawalSmsAttemptedAt: now } : { withdrawalEmailAttemptedAt: now } })
    return opening
  })
}

async function deliverWithdrawal(id: string, channel: Channel) {
  const leaveUrl = waitlistMessageLeaveUrl(id)
  const notice = await claimWithdrawalDelivery(id, channel, leaveUrl)
  if (!notice) return

  if (channel === "sms") {
    const result = await sendWaitlistWithdrawalSms(id, notice.recipientSmsPhone!, leaveUrl!)
    if (result === "AMBIGUOUS") return
    const now = new Date()
    await prisma.bookingWaitlistOpeningNotice.update({
      where: { id },
      data: result === "DELIVERED" ? { withdrawalSmsDeliveredAt: now } : {
        withdrawalSmsAttemptedAt: null, withdrawalSmsRetryAt: new Date(+now + withdrawalRetryDelayMs),
      },
    })
  } else {
    const result = await sendWaitlistWithdrawalEmail(notice.recipientEmail, notice.entry.practiceId, leaveUrl)
    if (result.notAttempted || result.delivered) {
      const now = new Date()
      await prisma.bookingWaitlistOpeningNotice.update({
        where: { id },
        data: result.delivered ? { withdrawalEmailDeliveredAt: now } : {
          withdrawalEmailAttemptedAt: null, withdrawalEmailRetryAt: new Date(+now + withdrawalRetryDelayMs),
        },
      })
    }
  }
}

/** Run after the withdrawal commits, including worker recovery if the original request stops. */
export async function deliverWaitlistWithdrawals(ids: string[]) {
  return Promise.allSettled(ids.flatMap((id) => [deliverWithdrawal(id, "email"), deliverWithdrawal(id, "sms")]))
}
