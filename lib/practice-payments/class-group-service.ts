import "server-only"

import type { CalendarClassGroupOrder, Prisma, PracticeStripeMerchant } from "@prisma/client"
import type Stripe from "stripe"
import {
  activeClassGroupHold, classAttendanceWindow, countClassSeatCommitments, isPublicClassInstructor,
  lockClassEnrollment, publicClassWhere,
} from "@/lib/class-booking"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { prisma } from "@/lib/prisma"
import { isCurrentStripeSellerConfirmation } from "./appointment-stripe-service"
import {
  buildClassGroupCheckout, CLASS_GROUP_CHECKOUT_MS, CLASS_GROUP_DISPATCH_MS, classGroupCheckoutState,
  validClassGroupSeatPrice,
} from "./class-group-checkout"
import { appointmentPilotBookingAccess, isCurrentAppointmentPilotActor } from "./pilot-access"
import { appointmentCheckoutAttemptId, STRIPE_SAFE_REPLAY_MS, stripeCheckoutId } from "./stripe-appointment-checkout"
import { appointmentStripeConfig, appointmentStripeCreationConfig, stripeHostedUrl, stripeSellerIdentityKey, verifyStripeMerchant } from "./stripe-appointment-provider"

type Config = NonNullable<ReturnType<typeof appointmentStripeCreationConfig>>
type Receipt = CalendarClassGroupOrder & { calendarClass: { event: { practiceId: string } } }

export const classGroupPath = (id: string) => "/book/class-group/" + id

export class ClassGroupError extends Error {}

/** Match the connected account’s current seller to the previously confirmed identity. */
export async function verifiedClassSeller(config: Config, merchant: PracticeStripeMerchant) {
  if (!merchant.accountId || !merchant.collectionEnabled || !merchant.sellerIdentityKey) return null
  const verification = await verifyStripeMerchant(config.stripe, merchant, config.livemode)
  if (verification.state !== "READY") return null
  const identityKey = stripeSellerIdentityKey(merchant.accountId, verification.seller)
  return identityKey === merchant.sellerIdentityKey ? { ...verification.seller, identityKey } : null
}

/** Publication uses the practice-owned seller confirmed by a current Owner. */
export async function canPublishClassGroupPayment(practiceId: string, db: Prisma.TransactionClient = prisma) {
  const config = appointmentStripeCreationConfig()
  if (!config) return false
  const merchant = await db.practiceStripeMerchant.findUnique({ where: { practiceId } })
  return Boolean(merchant?.accountId && merchant.collectionEnabled && merchant.livemode === config.livemode
    && merchant.sellerIdentityKey && await isCurrentStripeSellerConfirmation(db, merchant, merchant.sellerIdentityKey))
}

/** Recheck publication, seller and available seats under the same lock as a single seat claim. */
export async function reserveClassGroup(input: {
  userId: string; practiceId: string; classId: string; startsAt: string; endsAt: string; seatPriceCents: number; attendeeNames: string[]
}) {
  const { userId, practiceId, classId } = input
  const config = appointmentStripeCreationConfig()
  if (!config || !await isCurrentAppointmentPilotActor(prisma, "buyer", userId, practiceId)) return null
  const merchant = await prisma.practiceStripeMerchant.findUnique({ where: { practiceId } })
  const seller = merchant && await verifiedClassSeller(config, merchant)
  if (!merchant?.accountId || !seller) return null
  const accountId = merchant.accountId
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR SHARE`
    await lockClassEnrollment(tx, classId, practiceId)
    const policy = await tx.bookingPolicy.findUnique({ where: { practiceId },
      select: { enabled: true, allowBookingForOthers: true, publicRosterConfigured: true } })
    const access = await appointmentPilotBookingAccess(tx, practiceId, userId)
    if (!policy?.allowBookingForOthers || access === "denied" || (access === "public" && !policy.enabled)
      || !await isCurrentAppointmentPilotActor(tx, "buyer", userId, practiceId)
      || !await hasPracticeClientScheduling(tx, practiceId)) return null
    const calendarClass = await tx.calendarClass.findFirst({
      where: { id: classId, attendeePaidEnabled: false, ...publicClassWhere(practiceId, new Date()) },
      select: { instructorId: true, capacity: true, groupSeatPriceCents: true, serviceCurrency: true,
        serviceBufferBeforeMinutes: true, serviceBufferAfterMinutes: true, event: { select: { startsAt: true, endsAt: true } } },
    })
    if (!calendarClass?.groupSeatPriceCents
      || !await isPublicClassInstructor(tx, practiceId, calendarClass.instructorId, policy.publicRosterConfigured)) return null
    const now = new Date()
    const existing = await tx.calendarClassGroupOrder.findFirst({
      where: { classId, purchaserUserId: userId, OR: [activeClassGroupHold(now), { status: "PAID" }] },
      select: { id: true },
    })
    if (existing) return existing
    if (await tx.calendarClassEnrollment.findFirst({
      where: { classId, practiceClient: { practiceId, userId }, creditRedemption: { isNot: null } },
      select: { id: true },
    })) throw new ClassGroupError("Your seat is already reserved with a pass or package.")

    const window = classAttendanceWindow(calendarClass)
    const expiresAt = new Date(+now + CLASS_GROUP_CHECKOUT_MS)
    if (expiresAt >= window.startsAt) throw new ClassGroupError("Online checkout has closed for this class.")
    if (window.startsAt.toISOString() !== input.startsAt || window.endsAt.toISOString() !== input.endsAt
      || calendarClass.groupSeatPriceCents !== input.seatPriceCents
      || !validClassGroupSeatPrice(input.seatPriceCents, calendarClass.serviceCurrency)) {
      throw new ClassGroupError("The class time or price changed. Refresh and review the class before booking.")
    }
    const currentMerchant = await tx.practiceStripeMerchant.findFirst({
      where: { practiceId, id: merchant.id, accountId, livemode: config.livemode, collectionEnabled: true },
    })
    if (!currentMerchant || !await isCurrentStripeSellerConfirmation(tx, currentMerchant, seller.identityKey)) return null

    const seatCount = input.attendeeNames.length
    if (await countClassSeatCommitments(tx, classId) + seatCount > calendarClass.capacity) {
      throw new ClassGroupError("There are not enough seats for this group. No seats were reserved and no payment was collected.")
    }
    return tx.calendarClassGroupOrder.create({
      data: { classId, purchaserUserId: userId, attendeeNames: input.attendeeNames, seatCount,
        seatPriceCents: input.seatPriceCents, amountCents: seatCount * input.seatPriceCents,
        merchantId: merchant.id, merchantAccountId: accountId, sellerIdentityKey: seller.identityKey,
        sellerName: seller.sellerName, statementDescriptor: seller.statementDescriptor, livemode: config.livemode,
        checkoutOrigin: config.origin, expiresAt, dispatchBy: new Date(+now + CLASS_GROUP_DISPATCH_MS) },
      select: { id: true },
    })
  })
}

const receiptScope = {
  calendarClass: { include: { event: { select: {
    practiceId: true, title: true, timezone: true, startsAt: true, endsAt: true, practice: { select: { slug: true, primaryBookingSlug: true } },
  } } } },
} as const

/** Only the organizer can load or manage their checkout and the corresponding receipt. */
export async function loadClassGroupReceipt(orderId: string, purchaserUserId: string) {
  if (!appointmentCheckoutAttemptId(orderId)) return null
  return prisma.calendarClassGroupOrder.findFirst({ where: { id: orderId, purchaserUserId }, include: receiptScope })
}

function matchesOrder(order: CalendarClassGroupOrder, sessionId: string, livemode: boolean, merchantAccountId: string) {
  return order.livemode === livemode && order.merchantAccountId === merchantAccountId
    && order.dispatchStartedAt && (!order.sessionId || order.sessionId === sessionId)
}

/** Verified Stripe success replaces the entire seat hold with individual attendance records in one commit. */
export async function reconcileClassGroupCheckout(
  stripe: Stripe, livemode: boolean, signal: { orderId: string; sessionId: string; merchantAccountId: string; type?: string },
) {
  const order = await prisma.calendarClassGroupOrder.findUnique({ where: { id: signal.orderId }, include: receiptScope })
  if (!order || order.status !== "PENDING" || !matchesOrder(order, signal.sessionId, livemode, signal.merchantAccountId)) return null
  const session = await stripe.checkout.sessions.retrieve(signal.sessionId, { expand: ["payment_intent"] }, { stripeAccount: order.merchantAccountId })
  if (session.id !== signal.sessionId) throw new Error("Stripe returned a different class Checkout.")
  const settlement = classGroupCheckoutState(order, session)
  // Ask Stripe to retry a terminal event if the account-scoped read has yet to settle.
  if (signal.type && settlement.state === "PENDING") throw new Error("Class checkout settlement is pending.")

  await prisma.$transaction(async (tx) => {
    await lockClassEnrollment(tx, order.classId, order.calendarClass.event.practiceId)
    const current = await tx.calendarClassGroupOrder.findUnique({ where: { id: order.id } })
    if (!current || current.status !== "PENDING" || !matchesOrder(current, session.id, livemode, signal.merchantAccountId)) return
    if (settlement.state === "PAID") {
      await tx.calendarClassEnrollment.createMany({
        data: current.attendeeNames.map((attendeeName, groupPosition) => ({
          classId: current.classId, groupOrderId: current.id, groupPosition, attendeeName,
        })),
      })
    }
    await tx.calendarClassGroupOrder.update({
      where: { id: current.id },
      data: { sessionId: session.id, status: settlement.state === "FAILED" ? "EXPIRED" : settlement.state,
        ...(settlement.state === "PAID" ? { paidAt: new Date(), paymentIntentId: settlement.paymentIntentId } : {}) },
    })
  })
  return session
}

async function claimClassGroupDispatch(order: Receipt, config: Config, userId: string) {
  const practiceId = order.calendarClass.event.practiceId
  const merchant = await prisma.practiceStripeMerchant.findUnique({ where: { practiceId } })
  const seller = merchant && await verifiedClassSeller(config, merchant)
  if (!merchant || seller?.identityKey !== order.sellerIdentityKey || merchant.id !== order.merchantId
    || merchant.accountId !== order.merchantAccountId || config.livemode !== order.livemode) return null
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR SHARE`
    await lockClassEnrollment(tx, order.classId, practiceId)
    const current = await tx.calendarClassGroupOrder.findFirst({ where: { id: order.id, purchaserUserId: userId, status: "PENDING" } })
    if (!current || !await isCurrentAppointmentPilotActor(tx, "buyer", userId, practiceId)) return null
    const currentMerchant = await tx.practiceStripeMerchant.findFirst({
      where: { practiceId, id: current.merchantId, accountId: current.merchantAccountId, livemode: current.livemode, collectionEnabled: true },
    })
    if (!currentMerchant || !await isCurrentStripeSellerConfirmation(tx, currentMerchant, current.sellerIdentityKey)) return null
    if (current.dispatchStartedAt) {
      return Date.now() - +current.dispatchStartedAt < STRIPE_SAFE_REPLAY_MS ? current : null
    }
    const policy = await tx.bookingPolicy.findUnique({ where: { practiceId },
      select: { enabled: true, allowBookingForOthers: true, publicRosterConfigured: true } })
    const access = await appointmentPilotBookingAccess(tx, practiceId, userId)
    if (current.dispatchBy <= new Date() || !policy?.allowBookingForOthers
      || access === "denied" || (access === "public" && !policy.enabled)
      || !await hasPracticeClientScheduling(tx, practiceId)) return null
    const calendarClass = await tx.calendarClass.findFirst({ where: { id: current.classId, attendeePaidEnabled: false, ...publicClassWhere(practiceId, new Date()) },
      select: { instructorId: true } })
    if (!calendarClass || !await isPublicClassInstructor(tx, practiceId, calendarClass.instructorId, policy.publicRosterConfigured)) return null
    return tx.calendarClassGroupOrder.update({ where: { id: current.id }, data: { dispatchStartedAt: new Date() } })
  })
}

/** A retry reuses the exact account, request and key after an ambiguous provider response. */
export async function openClassGroupCheckout(orderId: string, userId: string) {
  const config = appointmentStripeCreationConfig()
  const order = config && await loadClassGroupReceipt(orderId, userId)
  if (!order || order.status !== "PENDING") return null
  const claim = await claimClassGroupDispatch(order, config, userId)
  if (!claim) return null
  let sessionId = claim.sessionId
  if (!sessionId) {
    const { params, options } = buildClassGroupCheckout(claim, claim.checkoutOrigin)
    const dispatched = await config.stripe.checkout.sessions.create(params, options)
    if (!stripeCheckoutId(dispatched.id)) throw new Error("Stripe returned an invalid class Checkout ID.")
    // Save the session identity before the canonical read. Only settlement can release the seats.
    await prisma.$transaction(async (tx) => {
      await lockClassEnrollment(tx, claim.classId, order.calendarClass.event.practiceId)
      await tx.calendarClassGroupOrder.updateMany({
        where: { id: claim.id, status: "PENDING", sessionId: null },
        data: { sessionId: dispatched.id },
      })
    })
    sessionId = dispatched.id
  }
  const session = await reconcileClassGroupCheckout(config.stripe, config.livemode, {
    orderId, sessionId, merchantAccountId: claim.merchantAccountId,
  })
  return session?.status === "open" ? stripeHostedUrl(session.url, "checkout.stripe.com") : classGroupPath(orderId)
}

/** Resolve a returning purchaser's own session, with or without the Stripe return parameter. */
export async function refreshClassGroupReceipt(order: Receipt, candidate?: string) {
  const config = appointmentStripeConfig()
  const sessionId = order.sessionId || candidate
  if (order.status !== "PENDING" || !config || !sessionId || !stripeCheckoutId(sessionId)) return
  return reconcileClassGroupCheckout(config.stripe, config.livemode, {
    orderId: order.id, sessionId, merchantAccountId: order.merchantAccountId,
  })
}

/** Release an unstarted order locally, or ask the original Stripe merchant to expire its open checkout. */
export async function cancelClassGroupCheckout(orderId: string, userId: string) {
  const order = await loadClassGroupReceipt(orderId, userId)
  if (!order || order.status !== "PENDING") return false
  const current = await prisma.$transaction(async (tx) => {
    await lockClassEnrollment(tx, order.classId, order.calendarClass.event.practiceId)
    const pending = await tx.calendarClassGroupOrder.findFirst({ where: { id: orderId, purchaserUserId: userId, status: "PENDING" } })
    if (pending && !pending.dispatchStartedAt) {
      return tx.calendarClassGroupOrder.update({ where: { id: pending.id }, data: { status: "EXPIRED" } })
    }
    return pending
  })
  if (!current || current.status === "EXPIRED") return Boolean(current)
  const config = appointmentStripeConfig()
  if (!current.sessionId || !config || current.livemode !== config.livemode) return false
  const stripeAccount = current.merchantAccountId
  try {
    await config.stripe.checkout.sessions.expire(current.sessionId, {}, { stripeAccount })
  } catch {
    // The payment may already have succeeded or expired. The canonical read decides safely.
  }
  await refreshClassGroupReceipt({ ...order, sessionId: current.sessionId })
  const saved = await loadClassGroupReceipt(orderId, userId)
  return saved?.status === "EXPIRED" || saved?.status === "PAID"
}
