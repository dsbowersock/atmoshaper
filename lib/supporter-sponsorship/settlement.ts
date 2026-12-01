import type { Prisma, PrismaClient } from "@prisma/client"
import {
  SPONSORED_RECOVERY_MS, SPONSORSHIP_INVOICE_EVENTS, SPONSORSHIP_PURPOSE, sponsorshipInvoiceOutcome, sponsorshipInvoiceSubscription, sponsorshipRenewalOutcome,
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
  if (invoice.id !== invoiceId || !subscriptionId || (invoice.billing_reason !== "subscription_create"
    && invoice.billing_reason !== "subscription_cycle")) return null
  const subscription = await provider.subscription(subscriptionId)
  if (subscription.metadata.purpose !== SPONSORSHIP_PURPOSE || !subscription.metadata.sponsorshipId) return null

  return withSupporterSponsorshipTransaction(db, async (tx) => {
    const offer = await tx.practiceSupporterSponsorship.findUnique({
      where: { id: subscription.metadata.sponsorshipId }, include: { invitation: true },
    })
    if (!offer?.beneficiaryUserId || !offer.payerAuthorizedAt || !offer.payerUserId
      || !offer.sponsorshipAcceptedAt || !offer.billingAcceptanceId) return null
    if (invoice.billing_reason === "subscription_cycle") {
      if (offer.state !== "ACTIVE" || offer.providerEndedAt || !offer.paidThrough || subscriptionId !== offer.stripeSubscriptionId) return null
      const outcome = sponsorshipRenewalOutcome(eventType, offer, invoice, subscription)
      if (!outcome || outcome.startsAt.getTime() !== offer.paidThrough.getTime()
        || (offer.renewalInvoiceId && offer.renewalInvoiceId !== outcome.invoiceId)) return null
      const funding = await tx.supporterFundingClaim.findUnique({ where: { userId: offer.beneficiaryUserId } })
      if (funding?.sponsorshipId !== offer.id) return null

      if (outcome.kind === "failed") {
        if (offer.renewalInvoiceId || offer.renewalStopRequestedAt) return null
        const recoveryUntil = new Date(outcome.startsAt.getTime() + SPONSORED_RECOVERY_MS)
        await tx.practiceSupporterSponsorship.update({
          where: { id: offer.id }, data: { renewalInvoiceId: outcome.invoiceId, recoveryUntil },
        })
        await tx.supporterSponsorshipNotice.createMany({ skipDuplicates: true, data: [{
          sponsorshipId: offer.id, recipientUserId: offer.payerUserId, kind: "PAYMENT_RECOVERY", coverageBoundary: outcome.startsAt,
        }] })
      } else {
        await tx.practiceSupporterSponsorship.update({
          where: { id: offer.id }, data: { paidThrough: outcome.paidThrough, recoveryUntil: null, renewalInvoiceId: null,
            renewalStopConfirmedAt: null, accessEndedAt: null },
        })
      }
      return offer.beneficiaryUserId
    }
    if (offer.state !== "CHECKOUT_PENDING" && offer.state !== "FIRST_PAYMENT_FAILED") return null
    if (offer.scheduledStartAt && (!offer.scheduledDispatchAt || !offer.scheduledCardReadyAt
      || offer.scheduledDispatchAt < offer.scheduledStartAt)) return null
    const outcome = sponsorshipInvoiceOutcome(eventType, offer, invoice, subscription)
    if (!outcome || (offer.firstInvoiceId && offer.firstInvoiceId !== outcome.invoiceId)
      || (offer.stripeSubscriptionId && offer.stripeSubscriptionId !== outcome.subscriptionId)) return null
    if (outcome.kind === "paid" && offer.scheduledStartAt && outcome.startsAt < offer.scheduledStartAt) return null

    const stripeIdentity = { firstInvoiceId: outcome.invoiceId, stripeSubscriptionId: outcome.subscriptionId }
    if (outcome.kind === "failed") {
      if (!offer.firstPaymentFailedAt) {
        await tx.practiceSupporterSponsorship.update({
          where: { id: offer.id }, data: { ...stripeIdentity, state: "FIRST_PAYMENT_FAILED", firstPaymentFailedAt: now },
        })
        await tx.supporterSponsorshipNotice.createMany({ skipDuplicates: true, data: [{
          sponsorshipId: offer.id, recipientUserId: offer.payerUserId, kind: "FIRST_PAYMENT_RECOVERY", coverageBoundary: now,
        }] })
      }
      return null
    }

    const funding = await tx.supporterFundingClaim.findUnique({ where: { userId: offer.beneficiaryUserId } })
    if (funding?.sponsorshipId !== offer.id) throw new Error("Sponsorship funding claim needs reconciliation.")
    // A payment from an already committed dispatch can arrive after departure. Preserve its paid coverage,
    // and leave renewal stop queued without recreating a revoked workspace role.
    if (offer.invitation && !offer.renewalStopRequestedAt) {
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
        firstPaidAt: outcome.paidAt, recoveryUntil: null,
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
