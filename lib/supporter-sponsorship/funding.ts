import type { Prisma, PrismaClient } from "@prisma/client"
import { hasSubscriptionBlockingNewCheckout } from "../membership.js"
import { withSupporterSponsorshipTransaction } from "./transaction.ts"

// Stripe Checkout links may stay open for up to 24 hours. Reserve an extra
// hour for the existing self-paid provider operation to return and reconcile.
const SELF_CHECKOUT_HOURS = 25

/** Uses one durable beneficiary row shared by self-payment and all practices. */
export async function claimSponsorshipFunding(tx: Prisma.TransactionClient, userId: string, sponsorshipId: string, now: Date) {
  const claim = await tx.supporterFundingClaim.findUnique({ where: { userId } })
  if (claim?.sponsorshipId) return claim.sponsorshipId === sponsorshipId
  if (claim?.selfCheckoutUntil && claim.selfCheckoutUntil > now) return false
  const subscriptions = await tx.membershipSubscription.findMany({ where: { userId }, select: { status: true, membershipLevel: true } })
  if (hasSubscriptionBlockingNewCheckout(subscriptions)) return false
  await tx.supporterFundingClaim.upsert({
    where: { userId }, create: { userId, sponsorshipId }, update: { sponsorshipId, selfCheckoutUntil: null },
  })
  return true
}

/** Once funding is reserved, self-paid Checkout can reuse its normal Stripe idempotency flow. */
export async function claimSelfFundedCheckout(db: Pick<PrismaClient, "$transaction">, userId: string, now = new Date()) {
  return withSupporterSponsorshipTransaction(db, async (tx) => {
    const claim = await tx.supporterFundingClaim.findUnique({ where: { userId } })
    if (claim?.sponsorshipId) return false
    const selfCheckoutUntil = new Date(now.getTime() + SELF_CHECKOUT_HOURS * 60 * 60 * 1000)
    await tx.supporterFundingClaim.upsert({
      where: { userId }, create: { userId, selfCheckoutUntil }, update: { selfCheckoutUntil },
    })
    return true
  })
}
