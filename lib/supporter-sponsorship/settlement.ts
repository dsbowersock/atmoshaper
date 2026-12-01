import type { Prisma, PrismaClient } from "@prisma/client"
import {
  SPONSORSHIP_INVOICE_EVENTS, SPONSORSHIP_PURPOSE, sponsorshipInvoiceOutcome, sponsorshipInvoiceSubscription,
  type SponsorshipInvoice, type SponsorshipSubscription,
} from "./payment.ts"
import { withSupporterSponsorshipTransaction } from "./transaction.ts"

type Provider = {
  invoice(id: string): Promise<SponsorshipInvoice>
  subscription(id: string): Promise<SponsorshipSubscription>
}

/** Re-reads the signed event's invoice and subscription before updating the funding and invite atomically. */
export async function reconcileSupporterSponsorship(
  db: Pick<PrismaClient, "$transaction">, provider: Provider, eventType: string, invoiceId: string, now = new Date(),
) {
  if (!SPONSORSHIP_INVOICE_EVENTS.some((type) => eventType === type) || !invoiceId.startsWith("in_")) return null
  const invoice = await provider.invoice(invoiceId)
  const subscriptionId = sponsorshipInvoiceSubscription(invoice)
  if (invoice.id !== invoiceId || !subscriptionId || invoice.billing_reason !== "subscription_create") return null
  const subscription = await provider.subscription(subscriptionId)
  if (subscription.metadata.purpose !== SPONSORSHIP_PURPOSE || !subscription.metadata.sponsorshipId) return null

  return withSupporterSponsorshipTransaction(db, async (tx) => {
    const offer = await tx.practiceSupporterSponsorship.findUnique({
      where: { id: subscription.metadata.sponsorshipId }, include: { invitation: true },
    })
    if (!offer?.beneficiaryUserId || !offer.payerAuthorizedAt || !offer.payerUserId
      || !offer.sponsorshipAcceptedAt || !offer.billingAcceptanceId) return null
    if (offer.state !== "CHECKOUT_PENDING" && offer.state !== "FIRST_PAYMENT_FAILED") return null
    const outcome = sponsorshipInvoiceOutcome(eventType, offer, invoice, subscription)
    if (!outcome || (offer.firstInvoiceId && offer.firstInvoiceId !== outcome.invoiceId)
      || (offer.stripeSubscriptionId && offer.stripeSubscriptionId !== outcome.subscriptionId)) return null

    const stripeIdentity = { firstInvoiceId: outcome.invoiceId, stripeSubscriptionId: outcome.subscriptionId }
    if (outcome.kind === "failed") {
      if (!offer.firstPaymentFailedAt) {
        await tx.practiceSupporterSponsorship.update({
          where: { id: offer.id }, data: { ...stripeIdentity, state: "FIRST_PAYMENT_FAILED", firstPaymentFailedAt: now },
        })
      }
      return null
    }

    const funding = await tx.supporterFundingClaim.findUnique({ where: { userId: offer.beneficiaryUserId } })
    if (funding?.sponsorshipId !== offer.id) throw new Error("Sponsorship funding claim needs reconciliation.")
    if (offer.invitation) {
      if (!offer.roleAcceptedAt || offer.invitation.revokedAt || offer.invitation.practiceId !== offer.practiceId
        || offer.invitation.role !== "THERAPIST") throw new Error("Sponsored invitation needs reconciliation.")
      await activateSponsoredPracticeRole(tx, {
        practiceId: offer.practiceId, userId: offer.beneficiaryUserId, invitationId: offer.invitation.id, at: now,
      })
    }
    await tx.practiceSupporterSponsorship.update({
      where: { id: offer.id },
      data: {
        ...stripeIdentity, state: "ACTIVE", coverageStartsAt: outcome.startsAt, paidThrough: outcome.paidThrough,
        firstPaidAt: outcome.paidAt,
      },
    })
    return offer.beneficiaryUserId
  })
}

async function activateSponsoredPracticeRole(
  tx: Prisma.TransactionClient, { practiceId, userId, invitationId, at }: {
    practiceId: string; userId: string; invitationId: string; at: Date
  },
) {
  const membership = await tx.practiceMembership.upsert({
    where: { practiceId_userId: { practiceId, userId } },
    create: { practiceId, userId, role: "THERAPIST" }, update: {}, select: { role: true },
  })
  if (membership.role !== "THERAPIST") throw new Error("Sponsored invitation conflicts with a current practice role.")
  await tx.practiceInvitation.update({
    where: { id: invitationId }, data: { acceptedAt: at, revision: { increment: 1 } },
  })
}
