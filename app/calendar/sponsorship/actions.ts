"use server"

import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { getSiteUrl } from "@/lib/auth-env"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { getStripeClient } from "@/lib/stripe-billing"
import { safeErrorCode } from "@/lib/safe-error-code"
import { openSponsorshipCheckout, sponsorshipInvoiceUrl } from "@/lib/supporter-sponsorship/checkout"
import { acceptSupporterSponsorship, offerSupporterSponsorship, withdrawSupporterSponsorship } from "@/lib/supporter-sponsorship/offers"
import { sponsorshipEnabled, sponsorshipRenewalEnabled, sponsorshipTerms } from "@/lib/supporter-sponsorship/terms"
import { withSupporterSponsorshipTransaction } from "@/lib/supporter-sponsorship/transaction"
import { requestSponsorshipRenewalEnd } from "@/lib/supporter-sponsorship/renewal"
import { fieldString } from "../actions/access"

function sponsorshipHref(practiceId?: string, status?: string) {
  const query = new URLSearchParams()
  if (practiceId) query.set("practice", practiceId)
  if (status) query.set("status", status)
  return `/calendar/sponsorship${query.size ? `?${query}` : ""}`
}

async function verifiedSponsorshipActor() {
  const session = await getCurrentSession()
  if (!session?.user?.id) redirect("/login")
  if (!session.user.emailVerified || !(await isCalendarDatabaseReady())) redirect(sponsorshipHref(undefined, "unavailable"))
  return session.user.id
}

/** Uses the signed-in practitioner for both accepting and declining the funding offer. */
export async function decideSponsorshipAction(form: FormData) {
  const actorId = await verifiedSponsorshipActor()
  const sponsorshipId = fieldString(form, "sponsorshipId")
  const decision = fieldString(form, "decision")
  const status = await withSupporterSponsorshipTransaction(prisma, async (tx) => {
    if (decision === "accept" && sponsorshipEnabled()) {
      const expectedRenewal = sponsorshipRenewalEnabled() ? fieldString(form, "expectedRenewal") : undefined
      return acceptSupporterSponsorship(tx, { actorId, sponsorshipId, expectedRenewal })
    }
    if (decision === "decline") return withdrawSupporterSponsorship(tx, { actorId, sponsorshipId })
    return "unavailable"
  })
  redirect(sponsorshipHref(undefined, status))
}

/** Offers coverage to this practice's verified Therapist or pending Therapist invite. */
export async function offerSponsorshipAction(form: FormData) {
  const actorId = await verifiedSponsorshipActor()
  const practiceId = fieldString(form, "practiceId")
  const value = fieldString(form, "sponsorshipTerms")
  const [choice, interval] = value.split("/")
  const terms = sponsorshipTerms(choice, interval)
  const invitationId = fieldString(form, "invitationId")
  const beneficiaryUserId = fieldString(form, "beneficiaryUserId")
  if (!practiceId || !terms || Boolean(invitationId) === Boolean(beneficiaryUserId)) redirect(sponsorshipHref(practiceId, "unavailable"))
  const status = await withSupporterSponsorshipTransaction(prisma, (tx) => offerSupporterSponsorship(tx,
    invitationId ? { actorId, practiceId, invitationId, terms } : { actorId, practiceId, beneficiaryUserId, terms },
  ))
  redirect(sponsorshipHref(practiceId, status))
}

/** Rechecks present billing authority for Checkout, withdrawal, and the payer's hosted invoice. */
export async function practiceSponsorshipBillingAction(form: FormData) {
  const actorId = await verifiedSponsorshipActor()
  const practiceId = fieldString(form, "practiceId")
  const sponsorshipId = fieldString(form, "sponsorshipId")
  const operation = fieldString(form, "operation")
  const input = { actorId, practiceId, sponsorshipId }
  if (!practiceId || !sponsorshipId) redirect(sponsorshipHref(practiceId, "unavailable"))
  if (operation === "withdraw") {
    const status = await withSupporterSponsorshipTransaction(prisma, (tx) => withdrawSupporterSponsorship(tx, input))
    redirect(sponsorshipHref(practiceId, status))
  }
  if (operation === "end-renewal" && sponsorshipRenewalEnabled()) {
    const status = await withSupporterSponsorshipTransaction(prisma, (tx) => requestSponsorshipRenewalEnd(tx, input))
    redirect(sponsorshipHref(practiceId, status))
  }

  let destination: string | null = null
  let status = "unavailable"
  try {
    if (operation === "checkout" && sponsorshipEnabled()) {
      const result = await openSponsorshipCheckout(prisma, getStripeClient(), {
        ...input, authorizationAccepted: fieldString(form, "recurringAuthorized") === "yes",
        expectedRenewal: fieldString(form, "expectedRenewal"),
        legalAcceptedIds: form.getAll("acceptedLegalDocuments"),
        returnUrl: `${getSiteUrl()}${sponsorshipHref(practiceId, "payment-pending")}`,
      })
      if ("url" in result) destination = result.url ?? null
      status = result.status
    } else if (operation === "invoice") {
      destination = await sponsorshipInvoiceUrl(prisma, getStripeClient(), input)
    }
  } catch (error) {
    console.error("Supporter sponsorship billing operation failed", { code: safeErrorCode(error) })
    status = "billing-unavailable"
  }
  redirect(destination ?? sponsorshipHref(practiceId, status))
}

/** Only the enrolled Owner can assign the separate sponsorship billing grant. */
export async function manageSupporterBillingGrantAction(form: FormData) {
  const actorId = await verifiedSponsorshipActor()
  const practiceId = fieldString(form, "practiceId")
  const membershipId = fieldString(form, "membershipId")
  const operation = fieldString(form, "operation")
  const status = await withSupporterSponsorshipTransaction(prisma, async (tx) => {
    const [actor, member] = await Promise.all([
      tx.practiceMembership.findUnique({ where: { practiceId_userId: { practiceId, userId: actorId } } }),
      tx.practiceMembership.findUnique({ where: { id: membershipId, practiceId } }),
    ])
    if (!sponsorshipEnabled() || actor?.role !== "OWNER" || !member || member.role === "OWNER") return "unavailable"
    // The owner can approve a billing successor through the separately accepted
    // handover after authority has been delegated.
    const practice = await tx.practice.findUnique({ where: { id: practiceId }, select: { billingDelegatedAt: true } })
    if (practice?.billingDelegatedAt) return "unavailable"
    if (operation === "grant") {
      await tx.practiceSupporterBillingGrant.upsert({ where: { membershipId }, create: { membershipId }, update: {} })
    } else if (operation === "revoke") {
      await tx.practiceSupporterBillingGrant.deleteMany({ where: { membershipId } })
    } else return "unavailable"
    return "authority-updated"
  })
  redirect(sponsorshipHref(practiceId, status))
}
