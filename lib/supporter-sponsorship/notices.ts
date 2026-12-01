import type { PracticeSupporterSponsorship, Prisma, PrismaClient, SupporterSponsorshipNotice, SupporterSponsorshipNoticeKind } from "@prisma/client"
import { FEATURE_KEYS, getUserEntitlementState } from "../membership.js"
import { practiceSchedulingOwner } from "../practice-scheduling-access.ts"
import { canManageSupporterSponsorship } from "./offers.ts"
import { withSupporterSponsorshipTransaction } from "./transaction.ts"
import { SELF_PAID_LAPSE_STATUSES } from "./lapse-evidence.ts"

/** Use the same qualifying owner as shared booking admission. Snapshot only their current teammates. */
async function teamLapseRecipients(tx: Prisma.TransactionClient, userId: string, coverageBoundary: Date) {
  const memberships = await tx.practiceMembership.findMany({ where: { userId }, select: { practiceId: true } })
  const notices = []
  for (const { practiceId } of memberships) {
    if (await practiceSchedulingOwner(tx, practiceId) !== userId) continue
    const team = await tx.practiceMembership.findMany({ where: { practiceId, userId: { not: userId } }, select: { userId: true } })
    for (const member of team) notices.push({ recipientUserId: member.userId, coverageUserId: userId,
      kind: "TEAM_ACCESS_PAUSED" as const, coverageBoundary, practiceId })
  }
  return notices
}

/** A verified previous paid period and current converged nonpaying status together prove a self-paid lapse. */
export async function recordSelfPaidMembershipLapses(db: Pick<PrismaClient, "membershipSubscription" | "$transaction">, now: Date) {
  const candidates = await db.membershipSubscription.findMany({
    where: { selfPaidCoverageEnd: { lte: now }, membershipLevel: "SUPPORTER", status: { in: SELF_PAID_LAPSE_STATUSES } },
    select: { id: true, userId: true, selfPaidCoverageEnd: true, updatedAt: true },
    orderBy: [{ selfPaidCoverageEnd: "asc" }, { id: "asc" }], take: 25,
  })
  let failed = 0
  for (const { id, userId, selfPaidCoverageEnd, updatedAt } of candidates) {
    if (!selfPaidCoverageEnd) continue
    try {
      await withSupporterSponsorshipTransaction(db, async (tx) => {
        const claimed = await tx.membershipSubscription.updateMany({
          where: { id, userId, selfPaidCoverageEnd, updatedAt, membershipLevel: "SUPPORTER", status: { in: SELF_PAID_LAPSE_STATUSES } },
          // Preserve the verified boundary for handoff eligibility without changing the membership revision.
          data: { selfPaidCoverageEnd: null, selfPaidLapseBoundary: selfPaidCoverageEnd, updatedAt },
        })
        if (!claimed.count || (await getUserEntitlementState(tx, userId, now)).hasFeature(FEATURE_KEYS.calendarClientScheduling)) return
        const team = await teamLapseRecipients(tx, userId, selfPaidCoverageEnd)
        if (team.length) await tx.supporterSponsorshipNotice.createMany({
          data: team.map((notice) => ({ ...notice, membershipSubscriptionId: id })), skipDuplicates: true,
        })
      })
    } catch {
      failed++
    }
  }
  return { examined: candidates.length, failed }
}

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
    const team = await teamLapseRecipients(tx, userId, boundary)
    const notices = [{ recipientUserId: userId, kind: "ACCESS_PAUSED" as const, coverageBoundary: boundary, practiceId: "" }, ...team]
    await tx.supporterSponsorshipNotice.createMany({
      data: notices.map((notice) => ({ ...notice, sponsorshipId: offer.id })), skipDuplicates: true,
    })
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

/** Recheck current team access and the same paying owner immediately before external delivery. */
async function maySendTeamLapse(db: PrismaClient, practiceId: string, ownerUserId: string, recipientUserId: string, now: Date) {
  if (ownerUserId === recipientUserId || await practiceSchedulingOwner(db, practiceId) !== ownerUserId) return false
  const recipient = await db.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId, userId: recipientUserId } }, select: { id: true },
  })
  return Boolean(recipient) && !(await getUserEntitlementState(db, ownerUserId, now)).hasFeature(FEATURE_KEYS.calendarClientScheduling)
}

async function noticePath(db: PrismaClient, notice: SupporterSponsorshipNotice, now: Date) {
  const { recipientUserId, kind } = notice
  if (kind === "TEAM_ACCESS_PAUSED") {
    const owner = notice.membershipSubscriptionId ? (await db.membershipSubscription.findFirst({
      where: { id: notice.membershipSubscriptionId, membershipLevel: "SUPPORTER",
        selfPaidLapseBoundary: notice.coverageBoundary, status: { in: SELF_PAID_LAPSE_STATUSES } }, select: { userId: true },
    }))?.userId : notice.sponsorshipId ? (await db.practiceSupporterSponsorship.findUnique({
      where: { id: notice.sponsorshipId }, select: { beneficiaryUserId: true },
    }))?.beneficiaryUserId : null
    return owner && owner === notice.coverageUserId
      && await maySendTeamLapse(db, notice.practiceId, owner, recipientUserId, now) ? "/calendar" : null
  }

  if (!notice.sponsorshipId) return null
  const offer = await db.practiceSupporterSponsorship.findUnique({ where: { id: notice.sponsorshipId } })
  if (!offer) return null
  const payerNotice = kind === "PAYMENT_RECOVERY" || kind === "FIRST_PAYMENT_RECOVERY"
  if (payerNotice && (offer.payerUserId !== recipientUserId || offer.providerEndedAt
    || !(await canManageSupporterSponsorship(db, { actorId: recipientUserId, practiceId: offer.practiceId })))) return null
  if (kind === "FIRST_PAYMENT_RECOVERY" && (offer.state !== "FIRST_PAYMENT_FAILED" || !offer.firstInvoiceId
    || (offer.recoveryUntil && offer.recoveryUntil <= now))) return null
  if (kind === "PAYMENT_RECOVERY" && (!offer.renewalInvoiceId || !offer.recoveryUntil || offer.recoveryUntil <= now
    || offer.paidThrough?.getTime() !== notice.coverageBoundary.getTime())) return null
  if (kind === "ACCESS_PAUSED" && (!offer.beneficiaryUserId
    || (await getUserEntitlementState(db, offer.beneficiaryUserId, now)).hasFeature(FEATURE_KEYS.calendarClientScheduling))) return null

  return payerNotice ? `/calendar/sponsorship?${new URLSearchParams({ practice: offer.practiceId })}` : "/calendar/sponsorship"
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

    const url = await noticePath(db, notice, now)
    if (!url) return false

    const copy = noticeCopy[kind]
    if ((await send(user.email, copy.subject, `${copy.text}\n\n${home}${url}`)).delivered) {
      await db.supporterSponsorshipNotice.update({ where: { id: notice.id }, data: { deliveredAt: now } })
      return true
    }
    return false
  }))
  return results.filter(Boolean).length
}
