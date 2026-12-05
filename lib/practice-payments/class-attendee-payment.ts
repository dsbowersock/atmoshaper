import "server-only"

import type { CalendarClassAttendeeAttempt } from "@prisma/client"
import type Stripe from "stripe"
import { classAttendanceWindow, countClassSeatCommitments, currentClassAttendeeCommitment, lockClassEnrollment } from "@/lib/class-booking"
import { prisma } from "@/lib/prisma"
import {
  attendeePaidClassForBuyer, classAttendeeSharePath, currentClassAttendeeSeller, isClassShareRecipient, loadClassAttendeeShare,
} from "./class-attendee-service"
import {
  buildClassAttendeeCheckout, CLASS_ATTENDEE_CHECKOUT_PURPOSE, CLASS_GROUP_CHECKOUT_MS, classAttendeeCheckoutState, validClassGroupSeatPrice,
} from "./class-group-checkout"
import { ClassGroupError, verifiedClassSeller } from "./class-group-service"
import { appointmentCheckoutAttemptId, STRIPE_SAFE_REPLAY_MS, stripeCheckoutId } from "./stripe-appointment-checkout"
import { appointmentStripeConfig, appointmentStripeCreationConfig, stripeHostedUrl } from "./stripe-appointment-provider"

type Config = NonNullable<ReturnType<typeof appointmentStripeCreationConfig>>
type Share = NonNullable<Awaited<ReturnType<typeof loadClassAttendeeShare>>>
type ClassTime = { startsAt: string; endsAt: string }

async function claimClassAttendeeCheckout(share: Share, config: Config, userId: string, observed: ClassTime) {
  const { classId, group } = share
  const { practiceId } = share.calendarClass.event
  const merchant = await prisma.practiceStripeMerchant.findUnique({ where: { practiceId } })
  const seller = merchant && await verifiedClassSeller(config, merchant)
  if (!merchant || seller?.identityKey !== group.sellerIdentityKey || merchant.id !== group.merchantId
    || merchant.accountId !== group.merchantAccountId || config.livemode !== group.livemode) return null

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR SHARE`
    await lockClassEnrollment(tx, classId, practiceId)
    const current = await tx.calendarClassAttendeeShare.findUnique({
      where: { id: share.id }, include: { attempts: { where: { status: { in: ["PENDING", "PAID"] } }, take: 1 } },
    })
    if (!current || !await isClassShareRecipient(tx, current, userId)
      || !await currentClassAttendeeSeller(tx, practiceId, group)) return null
    const attempt = current.attempts[0]
    if (attempt?.status === "PAID") return null
    const now = new Date()
    const calendarClass = await attendeePaidClassForBuyer(tx, practiceId, classId, userId, now)
    if (!calendarClass) return null

    const window = classAttendanceWindow(calendarClass)
    if (window.startsAt.toISOString() !== observed.startsAt || window.endsAt.toISOString() !== observed.endsAt
      || calendarClass.groupSeatPriceCents !== group.seatPriceCents
      || !validClassGroupSeatPrice(group.seatPriceCents, calendarClass.serviceCurrency)) {
      throw new ClassGroupError("The class time or price changed. Refresh this share before paying.")
    }
    // Expiry cannot rule out payment accepted before the deadline. Keep the seat
    // committed after the replay window until Stripe verifies the original outcome.
    if (attempt) return +now - +attempt.dispatchStartedAt < STRIPE_SAFE_REPLAY_MS ? attempt : null

    const expiresAt = new Date(+now + CLASS_GROUP_CHECKOUT_MS)
    if (expiresAt >= window.startsAt) throw new ClassGroupError("Online checkout has closed for this class.")
    const duplicate = await tx.calendarClassAttendeeShare.findFirst({
      where: { classId, id: { not: current.id }, AND: [
        { OR: [{ recipientKey: current.recipientKey }, { payerUserId: userId }] },
        currentClassAttendeeCommitment(now),
      ] },
      select: { id: true },
    })
    if (duplicate) throw new ClassGroupError("You already have a commitment for this class.")
    if ((!current.holdUntil || current.holdUntil <= now) && await countClassSeatCommitments(tx, classId) >= calendarClass.capacity) {
      throw new ClassGroupError("This class is full. No payment was collected.")
    }

    // Swap the invitation hold for a durable dispatched commitment before contacting Stripe.
    await tx.calendarClassAttendeeShare.update({ where: { id: current.id }, data: {
      holdUntil: null, payerUserId: userId, claimedAt: current.claimedAt ?? now,
    } })
    return tx.calendarClassAttendeeAttempt.create({ data: { shareId: current.id, dispatchStartedAt: now, expiresAt } })
  })
}

/** An ambiguous call retains its seat and reuses the same Stripe request and key. */
export async function openClassAttendeeCheckout(shareId: string, userId: string, observed: ClassTime) {
  const config = appointmentStripeCreationConfig()
  const share = config && await loadClassAttendeeShare(shareId, userId)
  if (!config || !share) return null
  const claim = await claimClassAttendeeCheckout(share, config, userId, observed)
  if (!claim) return null
  const { group } = share
  let sessionId = claim.sessionId
  if (!sessionId) {
    const { params, options } = buildClassAttendeeCheckout(
      { ...claim, amountCents: group.seatPriceCents, merchantAccountId: group.merchantAccountId }, group.checkoutOrigin,
    )
    const dispatched = await config.stripe.checkout.sessions.create(params, options)
    if (!stripeCheckoutId(dispatched.id)) throw new Error("Stripe returned an invalid class share Checkout ID.")
    // Keep the connected Checkout recoverable if its canonical read fails.
    await prisma.$transaction(async (tx) => {
      await lockClassEnrollment(tx, share.classId, share.calendarClass.event.practiceId)
      await tx.calendarClassAttendeeAttempt.updateMany({
        where: { id: claim.id, status: "PENDING", sessionId: null },
        data: { sessionId: dispatched.id },
      })
    })
    sessionId = dispatched.id
  }
  const session = await reconcileClassAttendeeCheckout(config.stripe, config.livemode, {
    orderId: claim.id, sessionId, merchantAccountId: group.merchantAccountId,
  })
  return session?.status === "open" ? stripeHostedUrl(session.url, "checkout.stripe.com") : classAttendeeSharePath(share.id)
}

function pendingClassAttempt(attempt: CalendarClassAttendeeAttempt, sessionId: string) {
  return attempt.status === "PENDING" && (!attempt.sessionId || attempt.sessionId === sessionId)
}

/** An authoritative response for the original merchant changes exactly one attendance commitment. */
export async function reconcileClassAttendeeCheckout(
  stripe: Stripe, livemode: boolean, signal: { orderId: string; sessionId: string; merchantAccountId: string; type?: string },
) {
  if (!appointmentCheckoutAttemptId(signal.orderId) || !stripeCheckoutId(signal.sessionId)) return null
  const attempt = await prisma.calendarClassAttendeeAttempt.findUnique({ where: { id: signal.orderId },
    include: { share: { include: { group: true, calendarClass: { select: { event: { select: { practiceId: true } } } } } } },
  })
  if (!attempt || !pendingClassAttempt(attempt, signal.sessionId)) return null
  const { share } = attempt
  const { group } = share
  if (group.livemode !== livemode || group.merchantAccountId !== signal.merchantAccountId) return null

  const session = await stripe.checkout.sessions.retrieve(signal.sessionId, { expand: ["payment_intent"] }, {
    stripeAccount: group.merchantAccountId,
  })
  if (session.id !== signal.sessionId) throw new Error("Stripe returned a different class share Checkout.")
  const settlement = classAttendeeCheckoutState({ ...attempt, livemode, amountCents: group.seatPriceCents }, session, signal.type)
  if (signal.type && settlement.state === "PENDING") throw new Error("Class share settlement is pending.")
  await prisma.$transaction(async (tx) => {
    await lockClassEnrollment(tx, share.classId, share.calendarClass.event.practiceId)
    const current = await tx.calendarClassAttendeeAttempt.findUnique({ where: { id: attempt.id } })
    if (!current || !pendingClassAttempt(current, session.id)) return
    if (settlement.state === "PAID") {
      await tx.calendarClassEnrollment.create({ data: { classId: share.classId, attendeeShareId: share.id, attendeeName: share.attendeeName } })
    }
    await tx.calendarClassAttendeeAttempt.update({
      where: { id: current.id },
      data: { sessionId: session.id, status: settlement.state === "FAILED" ? "EXPIRED" : settlement.state,
        ...(settlement.state === "PAID" ? { paidAt: new Date(), paymentIntentId: settlement.paymentIntentId } : {}) },
    })
  })
  return session
}

/** Find a unique original session; absence or an incomplete lookup cannot release a seat. */
async function findClassAttendeeSession(stripe: Stripe, attempt: CalendarClassAttendeeAttempt, stripeAccount: string) {
  // Allow modest clock skew around the recorded dispatch. The request fixes its own expiry.
  const created = { gte: Math.floor(+attempt.dispatchStartedAt / 1000) - 60, lte: Math.ceil(+attempt.expiresAt / 1000) }
  let cursor: string | undefined
  let sessionId: string | undefined
  for (let page = 0; page < 2; page++) {
    const result = await stripe.checkout.sessions.list({ created, limit: 100, starting_after: cursor }, { stripeAccount })
    for (const session of result.data) {
      if (session.client_reference_id !== attempt.id || session.metadata?.attempt_ref !== attempt.id
        || session.metadata.purpose !== CLASS_ATTENDEE_CHECKOUT_PURPOSE) continue
      if (sessionId || !stripeCheckoutId(session.id)) return
      sessionId = session.id
    }
    if (!result.has_more) return sessionId
    cursor = result.data.at(-1)?.id
    if (!stripeCheckoutId(cursor)) return
  }
}

/** A browser return or merchant lookup may identify a session; only its canonical read can settle it. */
export async function refreshClassAttendeeShare(share: Share, candidate?: string) {
  const config = appointmentStripeConfig()
  const attempt = share.attempts[0]
  if (attempt?.status !== "PENDING" || !config || share.group.livemode !== config.livemode) return
  let sessionId = attempt.sessionId || candidate
  if (!sessionId && +attempt.expiresAt <= Date.now()) {
    sessionId = await findClassAttendeeSession(config.stripe, attempt, share.group.merchantAccountId)
  }
  if (!stripeCheckoutId(sessionId) || !sessionId) return
  return reconcileClassAttendeeCheckout(config.stripe, config.livemode, {
    orderId: attempt.id, sessionId, merchantAccountId: share.group.merchantAccountId,
  })
}

/** Only the buyer can request that Stripe expire an open, previously identified share checkout. */
export async function cancelClassAttendeeCheckout(shareId: string, userId: string) {
  const share = await loadClassAttendeeShare(shareId, userId)
  const attempt = share?.attempts[0]
  if (attempt?.status === "PAID") return true
  const config = appointmentStripeConfig()
  if (!share || !config || attempt?.status !== "PENDING" || !attempt.sessionId || share.group.livemode !== config.livemode) return false
  try {
    await config.stripe.checkout.sessions.expire(attempt.sessionId, {}, { stripeAccount: share.group.merchantAccountId })
  } catch {
    // The original session read below decides whether payment or expiry won.
  }
  await refreshClassAttendeeShare(share)
  // A concurrent reconciliation can finish this attempt before the refresh reads it.
  const saved = await prisma.calendarClassAttendeeAttempt.findUnique({ where: { id: attempt.id }, select: { status: true } })
  return saved?.status === "EXPIRED" || saved?.status === "PAID"
}
