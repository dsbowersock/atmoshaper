import type { PrismaClient } from "@prisma/client"
import type Stripe from "stripe"
import { getPublicLaunchControls } from "../public-launch-controls.js"
import { recordSponsorshipLapse } from "./notices.ts"
import { reconcileSponsorshipRenewalEnd } from "./renewal.ts"
import { advanceScheduledSponsorship } from "./takeover.ts"
import { sponsorshipEnabled } from "./terms.ts"

/** Reconcile each independent payer and return only account IDs for cache invalidation. */
export async function advanceSponsorshipRenewals(db: PrismaClient, stripe: Stripe, now: Date, env = process.env) {
  const rows = await db.practiceSupporterSponsorship.findMany({
    where: { OR: [
      { state: "ACTIVE", accessEndedAt: null, paidThrough: { lte: now } },
      { state: { in: ["ACTIVE", "CHECKOUT_PENDING", "FIRST_PAYMENT_FAILED"] }, providerEndedAt: null, OR: [
        { renewalStopRequestedAt: { not: null }, renewalStopConfirmedAt: null },
        { paidThrough: { lte: now }, recoveryUntil: null },
        { recoveryUntil: { lte: now } },
        { state: "CHECKOUT_PENDING", scheduledStartAt: { not: null }, stripeCheckoutSessionId: { not: null },
          stripeSubscriptionId: null, OR: [{ scheduledCardReadyAt: null }, { scheduledStartAt: { lte: now } }] },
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
      if (row.state === "CHECKOUT_PENDING" && sponsorshipEnabled(env) && getPublicLaunchControls(env).supporterCheckoutOpen) {
        if (await advanceScheduledSponsorship(db, stripe, row, now, env)) continue
      }
      const payerChange = await reconcileSponsorshipRenewalEnd(db, stripe, row, now)
      if (payerChange) changed.add(payerChange)
      if (row.beneficiaryUserId && await recordSponsorshipLapse(db, row, now)) changed.add(row.beneficiaryUserId)
    } catch {
      failed++
    }
  }
  return { changed, failed, examined: rows.length }
}
