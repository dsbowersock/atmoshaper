import { createHash, timingSafeEqual } from "node:crypto"
import { clearAccountSurfaceDataCache } from "@/lib/account-surface-data"
import { getSiteUrl } from "@/lib/auth-env"
import { sendAccountChangeEmail } from "@/lib/auth-mail"
import { prisma } from "@/lib/prisma"
import { clearSidebarCalendarContextCache } from "@/lib/sidebar-calendar-context"
import { getStripeClient } from "@/lib/stripe-billing"
import { recordSelfPaidMembershipLapses, sendPendingSponsorshipNotices } from "@/lib/supporter-sponsorship/notices"
import { sponsorshipRenewalEnabled } from "@/lib/supporter-sponsorship/terms"
import { advanceSponsorshipRenewals } from "@/lib/supporter-sponsorship/worker"

export const runtime = "nodejs"
export const maxDuration = 60

const hash = (value: string) => createHash("sha256").update(value).digest()

/** Invoked by a separately authorized scheduler. No public request can advance billing or notices. */
export async function POST(request: Request) {
  const secret = process.env.ATMOSHAPER_SUPPORTER_SPONSORSHIP_RENEWAL_SECRET
  if (!sponsorshipRenewalEnabled() || !secret) return new Response(null, { status: 404 })
  const submitted = request.headers.get("authorization") ?? ""
  if (!timingSafeEqual(hash(submitted), hash(`Bearer ${secret}`))) return new Response(null, { status: 401 })

  const now = new Date()
  const [{ changed, failed, examined }, delivered, selfPaid] = await Promise.all([
    advanceSponsorshipRenewals(prisma, getStripeClient(), now),
    process.env.ATMOSHAPER_SUPPORTER_SPONSORSHIP_MAIL_ENABLED === "1"
      ? sendPendingSponsorshipNotices(prisma, sendAccountChangeEmail, getSiteUrl(), now) : 0,
    recordSelfPaidMembershipLapses(prisma, now),
  ])
  for (const userId of changed) {
    clearAccountSurfaceDataCache(userId, "membership")
    clearSidebarCalendarContextCache(userId)
  }
  return Response.json({ examined: examined + selfPaid.examined, failed: failed + selfPaid.failed, delivered })
}
