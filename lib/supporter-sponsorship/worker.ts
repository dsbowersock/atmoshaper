import type { PrismaClient } from "@prisma/client"
import type Stripe from "stripe"
import { getPublicLaunchControls } from "../public-launch-controls.js"
import { recordSponsorshipLapse } from "./notices.ts"
import { reconcileSponsorshipRenewalEnd } from "./renewal.ts"
import { advanceScheduledSponsorship } from "./takeover.ts"
import { sponsorshipEnabled } from "./terms.ts"

/** Reconcile each independent payer and return only account IDs for cache invalidation. */
export async function advanceSponsorshipRenewals(db: PrismaClient, stripe: Stripe, now: Date, env = process.env) {
  const started = performance.now()
  const rows = await db.practiceSupporterSponsorship.findMany({
    where: { OR: [
      { state: "ACTIVE", accessEndedAt: null, paidThrough: { lte: now } },
      { state: { in: ["ACTIVE", "CHECKOUT_PENDING", "FIRST_PAYMENT_FAILED"] }, providerEndedAt: null, OR: [
        { renewalStopRequestedAt: { not: null }, renewalStopConfirmedAt: null },
        { paidThrough: { lte: now }, recoveryUntil: null },
        { recoveryUntil: { lte: now } },
        { state: "CHECKOUT_PENDING", stripeCustomerId: { not: null }, OR: [
          { stripeSubscriptionId: { not: null } },
          { checkoutExpiresAt: { lte: now }, scheduledCardReadyAt: null },
          { scheduledStartAt: { not: null }, OR: [{ scheduledCardReadyAt: null }, { scheduledStartAt: { lte: now } }] },
        ] },
        { state: "FIRST_PAYMENT_FAILED", scheduledStartAt: { not: null }, stripeSubscriptionId: { not: null } },
      ] },
    ] },
    orderBy: [{ renewalCheckedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }], take: 25,
  })
  const changed = new Set<string>()
  let failed = 0
  for (const row of rows) {
    try {
      const taken = await db.practiceSupporterSponsorship.updateMany({ where: { id: row.id, renewalCheckedAt: row.renewalCheckedAt },
        data: { renewalCheckedAt: now } })
      if (!taken.count) continue
      const payerChange = await reconcileSponsorshipRenewalEnd(db, stripe, row, now)
      if (payerChange) changed.add(payerChange)
      if (!payerChange && row.state === "CHECKOUT_PENDING" && sponsorshipEnabled(env)
        && getPublicLaunchControls(env).supporterCheckoutOpen
        && await advanceScheduledSponsorship(db, stripe, row, new Date(now.getTime() + performance.now() - started), env)) continue
      const coverage = payerChange ? await db.practiceSupporterSponsorship.findUnique({ where: { id: row.id } }) : row
      if (coverage?.beneficiaryUserId && await recordSponsorshipLapse(db, coverage, now)) changed.add(coverage.beneficiaryUserId)
    } catch {
      failed++
    }
  }
  return { changed, failed, examined: rows.length }
}
