import type { PracticeSupporterSponsorship, PrismaClient, SupporterSponsorshipNoticeKind } from "@prisma/client"
import { FEATURE_KEYS, getUserEntitlementState } from "../membership.js"
import { practiceSchedulingOwner } from "../practice-scheduling-access.ts"
import { canManageSupporterSponsorship } from "./offers.ts"
import { withSupporterSponsorshipTransaction } from "./transaction.ts"

/** Snapshot only recipients whose shared access depends on the lapsed account. */
export async function recordSponsorshipLapse(db: Pick<PrismaClient, "$transaction">, offer: PracticeSupporterSponsorship, now: Date) {
  const boundary = offer.recoveryUntil ?? offer.paidThrough
  const userId = offer.beneficiaryUserId
  if (!boundary || boundary > now || !userId || offer.accessEndedAt) return false

  return withSupporterSponsorshipTransaction(db, async (tx) => {
    const latest = await tx.practiceSupporterSponsorship.findUnique({ where: { id: offer.id } })
    const expiredScheduledReplacement = latest?.scheduledCardReadyAt && latest.recoveryUntil && latest.recoveryUntil <= now
    if (!latest || (latest.state !== "ACTIVE" && !expiredScheduledReplacement) || latest.accessEndedAt
      || (latest.recoveryUntil ?? latest.paidThrough)?.getTime() !== boundary.getTime()) return false
    if (!latest.providerEndedAt && !latest.renewalStopRequestedAt && !latest.recoveryUntil) return false
    const access = await getUserEntitlementState(tx, userId, now)
    if (access.hasFeature(FEATURE_KEYS.calendarClientScheduling)) return false
    const ownerMemberships = await tx.practiceMembership.findMany({ where: { userId, role: "OWNER" }, select: { practiceId: true } })
    const notices = [{ sponsorshipId: offer.id, recipientUserId: userId, kind: "ACCESS_PAUSED" as SupporterSponsorshipNoticeKind,
      coverageBoundary: boundary, practiceId: "" }]
    for (const { practiceId } of ownerMemberships) {
      if (await practiceSchedulingOwner(tx, practiceId) !== userId) continue
      const team = await tx.practiceMembership.findMany({ where: { practiceId, userId: { not: userId } }, select: { userId: true } })
      for (const member of team) notices.push({ sponsorshipId: offer.id, recipientUserId: member.userId,
        kind: "TEAM_ACCESS_PAUSED", coverageBoundary: boundary, practiceId })
    }
    await tx.supporterSponsorshipNotice.createMany({ data: notices, skipDuplicates: true })
    await tx.practiceSupporterSponsorship.update({ where: { id: offer.id }, data: { accessEndedAt: now } })
    return true
  })
}

const noticeCopy: Record<SupporterSponsorshipNoticeKind, { subject: string; text: string }> = {
  FIRST_PAYMENT_RECOVERY: { subject: "Supporter payment needs attention",
    text: "The first sponsored Supporter payment could not be completed. Open the practice sponsorship page to review your invoice." },
  PAYMENT_RECOVERY: { subject: "Supporter payment needs attention",
    text: "A sponsored Supporter renewal could not be paid. Open the practice sponsorship page to review your invoice during the seven-day recovery window." },
  RENEWAL_ENDING: { subject: "Your Supporter sponsorship is ending",
    text: "Your sponsorship is scheduled to end. Check your coverage dates and funding options on your Supporter sponsorship page." },
  ACCESS_PAUSED: { subject: "Your Supporter access has changed",
    text: "Some new activity that requires Supporter is paused. Sign in to your account to review your access and coverage options." },
  TEAM_ACCESS_PAUSED: { subject: "Practice access has changed",
    text: "Some new practice activity is paused. Existing appointments remain available within your role. Contact your practice Owner for help." },
}

/** Confirm the current recipient before reserving an at-most-once delivery attempt. */
export async function sendPendingSponsorshipNotices(db: PrismaClient, send: (to: string, subject: string, text: string) => Promise<{
  delivered: boolean
}>, home: string, now: Date) {
  const notices = await db.supporterSponsorshipNotice.findMany({ where: { attemptedAt: null },
    orderBy: { id: "asc" }, take: 5 })
  const results = await Promise.all(notices.map(async (notice) => {
    const { recipientUserId, kind } = notice
    const user = await db.user.findUnique({ where: { id: recipientUserId }, select: { email: true, emailVerified: true } })
    const reserved = await db.supporterSponsorshipNotice.updateMany({ where: { id: notice.id, attemptedAt: null }, data: { attemptedAt: now } })
    if (!reserved.count || !user?.emailVerified || !user.email) return false

    const offer = await db.practiceSupporterSponsorship.findUnique({ where: { id: notice.sponsorshipId } })
    if (!offer) return false
    const payerNotice = kind === "PAYMENT_RECOVERY" || kind === "FIRST_PAYMENT_RECOVERY"
    if (payerNotice && (offer.payerUserId !== recipientUserId || offer.providerEndedAt
      || !(await canManageSupporterSponsorship(db, { actorId: recipientUserId, practiceId: offer.practiceId })))) return false
    if (kind === "FIRST_PAYMENT_RECOVERY" && (offer.state !== "FIRST_PAYMENT_FAILED" || !offer.firstInvoiceId
      || (offer.recoveryUntil && offer.recoveryUntil <= now))) return false
    if (kind === "PAYMENT_RECOVERY" && (!offer.renewalInvoiceId
      || !offer.recoveryUntil || offer.recoveryUntil <= now || offer.paidThrough?.getTime() !== notice.coverageBoundary.getTime()
    )) return false
    if (kind === "TEAM_ACCESS_PAUSED" && (!(await db.practiceMembership.findUnique({
      where: { practiceId_userId: { practiceId: notice.practiceId, userId: recipientUserId } }, select: { id: true },
    })) || await practiceSchedulingOwner(db, notice.practiceId) !== offer.beneficiaryUserId)) return false
    if ((kind === "TEAM_ACCESS_PAUSED" || kind === "ACCESS_PAUSED") && (!offer.beneficiaryUserId
      || (await getUserEntitlementState(db, offer.beneficiaryUserId, now)).hasFeature(FEATURE_KEYS.calendarClientScheduling))) return false

    const copy = noticeCopy[kind]
    const url = payerNotice ? `/calendar/sponsorship?${new URLSearchParams({ practice: offer.practiceId })}`
      : kind === "TEAM_ACCESS_PAUSED" ? "/calendar" : "/calendar/sponsorship"
    if ((await send(user.email, copy.subject, `${copy.text}\n\n${home}${url}`)).delivered) {
      await db.supporterSponsorshipNotice.update({ where: { id: notice.id }, data: { deliveredAt: now } })
      return true
    }
    return false
  }))
  return results.filter(Boolean).length
}
