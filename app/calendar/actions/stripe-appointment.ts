"use server"

import { randomUUID } from "node:crypto"
import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { prisma } from "@/lib/prisma"
import { canStartAppointmentPilotPayment, canStartStripeAppointmentPayment } from "@/lib/practice-payments/pilot-access"
import { fieldString, lockCalendarOperatorAccess } from "@/app/calendar/actions/access"
import {
  APPOINTMENT_PAYMENT_PATH, PRACTICE_STRIPE_PATH, appointmentStripeCreationConfig, appointmentStripeEnrollmentConfig,
  createHostedMerchant, createHostedMerchantLink, stripeSellerIdentityKey, verifyStripeMerchant,
} from "@/lib/practice-payments/stripe-appointment-provider"
import { startAppointmentCheckout } from "@/lib/practice-payments/appointment-stripe-service"

const OWNER_ROLES = ["OWNER"]
const SAME_ACCOUNT_KEY_RETRY_MS = 23 * 60 * 60 * 1000

/** Owner-only, site-bound enrollment. Existing and new connections never replace a reserved merchant. */
export async function enrollPracticeStripeMerchant(formData: FormData) {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId) redirect("/login")
  const config = appointmentStripeEnrollmentConfig()
  const practiceId = fieldString(formData, "practiceId")
  const choice = fieldString(formData, "choice")
  const page = PRACTICE_STRIPE_PATH + "?practice=" + encodeURIComponent(practiceId)
  if (!config || !practiceId || practiceId.length > 120 || !canStartAppointmentPilotPayment("owner", userId, practiceId)
    || !["existing", "hosted"].includes(choice) || (choice === "existing" && !config.oauthClientId)
    || (choice === "hosted" && !config.hostedEnrollmentEnabled)) redirect(page)
  const kind = choice === "existing" ? "EXISTING_STANDARD" : "HOSTED_V2"
  let destination = page + "&status=unavailable"

  try {
    const merchant = await prisma.$transaction(async (tx) => {
      await lockCalendarOperatorAccess(tx, practiceId, userId, OWNER_ROLES)
      const connection = await tx.practiceStripeMerchant.upsert({
        where: { practiceId }, create: { practiceId, kind, livemode: config.livemode }, update: {},
      })
      if (connection.kind !== kind || connection.livemode !== config.livemode) throw new Error("A Stripe connection is already reserved.")
      return connection
    })

    if (kind === "HOSTED_V2") {
      const accountId = await prisma.$transaction(async (tx) => {
        await lockCalendarOperatorAccess(tx, practiceId, userId, OWNER_ROLES)
        const current = await tx.practiceStripeMerchant.findUniqueOrThrow({ where: { practiceId } })
        let accountId = current.accountId
        if (!accountId) {
          if (Date.now() - current.createdAt.getTime() >= SAME_ACCOUNT_KEY_RETRY_MS) throw new Error("The original merchant requires reconciliation.")
          accountId = await createHostedMerchant(config.stripe, merchant.id, config.livemode)
          await tx.practiceStripeMerchant.update({ where: { practiceId }, data: { accountId } })
        }
        return accountId
      }, { timeout: 12_000 })
      destination = await prisma.$transaction(async (tx) => {
        await lockCalendarOperatorAccess(tx, practiceId, userId, OWNER_ROLES)
        return createHostedMerchantLink(config.stripe, accountId, config.origin + page, config.livemode)
      }, { timeout: 12_000 })
    } else if (config.oauthClientId) {
      const oauthState = randomUUID()
      const started = await prisma.$transaction(async (tx) => {
        await lockCalendarOperatorAccess(tx, practiceId, userId, OWNER_ROLES)
        return tx.practiceStripeMerchant.updateMany({
          where: { practiceId, id: merchant.id, kind, livemode: config.livemode, accountId: null, oauthClaimedAt: null },
          data: { oauthState, oauthOwnerId: userId, oauthExpiresAt: new Date(Date.now() + 10 * 60_000) },
        })
      })
      if (started.count === 1) {
        const stripe = new URL("https://connect.stripe.com/oauth/authorize")
        stripe.search = new URLSearchParams({
          response_type: "code", client_id: config.oauthClientId, scope: "read_write", state: oauthState,
          redirect_uri: config.origin + PRACTICE_STRIPE_PATH + "/callback",
        }).toString()
        destination = stripe.href
      }
    }
  } catch {
    // Provider and authorization errors contain private metadata. Use fixed copy.
  }
  redirect(destination)
}

/** Record the Owner's acceptance of the public Stripe seller for just this practice. */
export async function confirmPracticeStripeSeller(formData: FormData) {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId) redirect("/login")
  const config = appointmentStripeEnrollmentConfig()
  const practiceId = fieldString(formData, "practiceId")
  const sellerIdentityKey = fieldString(formData, "sellerIdentityKey")
  if (!config || !practiceId || practiceId.length > 120 || !canStartStripeAppointmentPayment("owner", userId, practiceId)) redirect(PRACTICE_STRIPE_PATH)
  const page = PRACTICE_STRIPE_PATH + "?practice=" + encodeURIComponent(practiceId)
  if (!/^[a-f0-9]{64}$/.test(sellerIdentityKey)) redirect(page + "&status=unavailable")
  let status = "unavailable"
  try {
    await prisma.$transaction(async (tx) => {
      await lockCalendarOperatorAccess(tx, practiceId, userId, OWNER_ROLES)
      const merchant = await tx.practiceStripeMerchant.findUniqueOrThrow({ where: { practiceId } })
      if (config.setupOnly && merchant.kind !== "HOSTED_V2") throw new Error("Setup requires a hosted Stripe account.")
      const current = await verifyStripeMerchant(config.stripe, merchant, config.livemode)
      if (!merchant.accountId || current.state !== "READY"
        || stripeSellerIdentityKey(merchant.accountId, current.seller) !== sellerIdentityKey) {
        throw new Error("The public Stripe seller changed before confirmation.")
      }
      await tx.practiceStripeMerchant.update({
        where: { practiceId }, data: { sellerIdentityKey, sellerConfirmedById: userId },
      })
    }, { timeout: 21_000 })
    status = "seller-confirmed"
  } catch {
    // Keep processor and authorization details out of the redirect.
  }
  redirect(page + "&status=" + status)
}

/** Buyer consent carries the exact terms shown by the server to this appointment's client. */
export async function beginAppointmentStripePayment(formData: FormData) {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId) redirect("/login")
  const config = appointmentStripeCreationConfig()
  const appointmentId = fieldString(formData, "appointmentId")
  if (!config || !appointmentId || appointmentId.length > 120) redirect(APPOINTMENT_PAYMENT_PATH)
  const local = APPOINTMENT_PAYMENT_PATH + "?appointment=" + encodeURIComponent(appointmentId)

  let destination
  try {
    const consent = {
      merchantRef: fieldString(formData, "merchantRef"),
      sellerName: fieldString(formData, "sellerName"),
      statementDescriptor: fieldString(formData, "statementDescriptor"),
      sellerIdentityKey: fieldString(formData, "sellerIdentityKey"),
      amountCents: Number(fieldString(formData, "amountCents")),
    }
    destination = await startAppointmentCheckout(userId, appointmentId, consent, config) || local
  } catch {
    destination = local + "&status=unavailable"
  }
  redirect(destination)
}
