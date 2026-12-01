import { NextResponse } from "next/server"
import { env as processEnv } from "node:process"
import {
  BACKGROUND_PURCHASE_PURPOSE,
  classifyStripeCheckoutSessionPurpose,
  getStripeClient,
  getStripeWebhookSecret,
  retrieveBackgroundPurchaseCheckoutSessionForFulfillment,
  retrieveStripeSubscription,
  verifyStripeWebhookSignature,
} from "@/lib/stripe-billing"
import { clearAccountSurfaceDataCache } from "@/lib/account-surface-data"
import { backgroundSubscriptionAuthority, isBackgroundSubscriptionStripeEvent } from "@/lib/background-subscription/webhook"
import { fulfillBackgroundPurchase } from "@/lib/commerce/fulfillment-service"
import {
  applyStripeDisputeEvent,
  applyStripeRefundEvent,
} from "@/lib/commerce/reversal-service"
import {
  MembershipWebhookRetryableError,
  processStripeMembershipEvent,
} from "@/lib/membership-webhook-service"
import { clearSidebarCalendarContextCache } from "@/lib/sidebar-calendar-context"
import { SPONSORSHIP_INVOICE_EVENTS, SPONSORSHIP_PURPOSE } from "@/lib/supporter-sponsorship/payment"
import { reconcileSupporterSponsorship } from "@/lib/supporter-sponsorship/settlement"
import { prisma } from "@/lib/prisma"
import { safeErrorCode } from "@/lib/safe-error-code"
import {
  STRIPE_BACKGROUND_CHECKOUT_WEBHOOK_EVENTS,
  STRIPE_BACKGROUND_DISPUTE_WEBHOOK_EVENTS,
  STRIPE_BACKGROUND_REFUND_WEBHOOK_EVENTS,
  STRIPE_MEMBERSHIP_WEBHOOK_EVENTS,
} from "@/lib/stripe-webhook-contract"

export const runtime = "nodejs"

const BACKGROUND_CHECKOUT_EVENT_TYPES = new Set(STRIPE_BACKGROUND_CHECKOUT_WEBHOOK_EVENTS)
const REFUND_EVENT_TYPES = new Set(STRIPE_BACKGROUND_REFUND_WEBHOOK_EVENTS)
const DISPUTE_EVENT_TYPES = new Set(STRIPE_BACKGROUND_DISPUTE_WEBHOOK_EVENTS)
const MEMBERSHIP_EVENT_TYPES = new Set(STRIPE_MEMBERSHIP_WEBHOOK_EVENTS)
const MEMBERSHIP_WEBHOOK_WRITES_PAUSED_ENV = "MASSAGELAB_MEMBERSHIP_WEBHOOK_WRITES_PAUSED"

function processorObjectId(value: unknown) {
  if (typeof value === "string") return value
  if (value && typeof value === "object" && "id" in value) {
    return typeof value.id === "string" ? value.id : ""
  }
  return ""
}

/**
 * Owns the two-deployment cutover bridge while old legacy-writer invocations
 * drain. The first convergence deployment uses exact `1` to make Stripe retry;
 * only a later deployment removes it or sets `0` and lets convergence write.
 */
function membershipWebhookWritesPaused(environment: NodeJS.ProcessEnv) {
  return environment[MEMBERSHIP_WEBHOOK_WRITES_PAUSED_ENV] === "1"
}

function membershipRetryResponse() {
  return NextResponse.json({ received: false, retry: true }, { status: 503 })
}

/**
 * Delegates one signed membership event to the convergence owner and maps only
 * its safe retry signal to Stripe's retryable HTTP contract.
 */
async function processMembershipEvent(event: unknown, authority?: typeof backgroundSubscriptionAuthority) {
  try {
    const result = await processStripeMembershipEvent({
      prismaClient: prisma,
      event,
      retrieveSubscription: retrieveStripeSubscription,
      authority,
    })
    if (result.changed) {
      clearAccountSurfaceDataCache(result.userId, "membership")
    }
    return null
  } catch (error) {
    if (error instanceof MembershipWebhookRetryableError) {
      return membershipRetryResponse()
    }
    console.error("Membership webhook processing failed", { code: safeErrorCode(error) })
    return NextResponse.json({ received: false }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const rawBody = await request.text()
  const signature = request.headers.get("stripe-signature") ?? ""
  const webhookSecret = getStripeWebhookSecret()

  if (!verifyStripeWebhookSignature(rawBody, signature, webhookSecret)) {
    return NextResponse.json({ error: "Invalid Stripe signature" }, { status: 400 })
  }

  const event = JSON.parse(rawBody)
  const object = event?.data?.object

  if (isBackgroundSubscriptionStripeEvent(event)) {
    if (membershipWebhookWritesPaused(processEnv)) return membershipRetryResponse()
    const response = await processMembershipEvent(event, backgroundSubscriptionAuthority)
    return response ?? NextResponse.json({ received: true })
  }

  if (String(event?.type ?? "").startsWith("checkout.session.")) {
    const purpose = classifyStripeCheckoutSessionPurpose(object)

    if (
      purpose === BACKGROUND_PURCHASE_PURPOSE
      && BACKGROUND_CHECKOUT_EVENT_TYPES.has(event.type)
    ) {
      // Retrieval is deliberately complete before the commerce transaction:
      // the fulfillment service performs database-only work.
      const session = await retrieveBackgroundPurchaseCheckoutSessionForFulfillment(object?.id)
      const result = await fulfillBackgroundPurchase({
        prismaClient: prisma,
        eventId: String(event.id ?? ""),
        eventType: event.type,
        eventCreatedAt: typeof event.created === "number" ? event.created : undefined,
        session,
      })
      if (result.changed) {
        clearAccountSurfaceDataCache(result.userId, "membership")
      }
    } else if (event.type === "checkout.session.completed" && purpose === "membership") {
      if (membershipWebhookWritesPaused(processEnv)) return membershipRetryResponse()
      const response = await processMembershipEvent(event)
      if (response) return response
    }
    // Donation and unknown explicit purposes are acknowledged without
    // membership or commerce mutation, preserving the existing donation path.
  }

  if (!event?.account && SPONSORSHIP_INVOICE_EVENTS.some((type) => type === event?.type)
    && object?.parent?.subscription_details?.metadata?.purpose === SPONSORSHIP_PURPOSE) {
    if (membershipWebhookWritesPaused(processEnv)) return membershipRetryResponse()
    try {
      const stripe = getStripeClient()
      const userId = await reconcileSupporterSponsorship(prisma, {
        invoice: (id) => stripe.invoices.retrieve(id),
        subscription: (id) => stripe.subscriptions.retrieve(id),
      }, event.type, String(object.id ?? ""))
      if (userId) {
        clearAccountSurfaceDataCache(userId, "membership")
        clearSidebarCalendarContextCache(userId)
      }
    } catch (error) {
      console.error("Sponsorship webhook processing failed", { code: safeErrorCode(error) })
      return NextResponse.json({ received: false, retry: true }, { status: 503 })
    }
  }

  if (MEMBERSHIP_EVENT_TYPES.has(event?.type) && object?.metadata?.purpose !== SPONSORSHIP_PURPOSE) {
    if (membershipWebhookWritesPaused(processEnv)) return membershipRetryResponse()
    const response = await processMembershipEvent(event)
    if (response) return response
  }

  if (REFUND_EVENT_TYPES.has(event?.type)) {
    const result = await applyStripeRefundEvent({
      prismaClient: prisma,
      eventId: String(event.id ?? ""),
      eventType: event.type,
      processorCreatedAt: typeof event.created === "number" ? event.created : undefined,
      refund: object,
    })
    if (result.changed && "userId" in result && result.userId) {
      clearAccountSurfaceDataCache(result.userId, "membership")
    }
  }

  if (DISPUTE_EVENT_TYPES.has(event?.type)) {
    let paymentIntentId = processorObjectId(object?.payment_intent)
    if (!paymentIntentId) {
      const embeddedCharge = object?.charge && typeof object.charge === "object" ? object.charge : null
      const chargeId = processorObjectId(object?.charge)
      const charge = embeddedCharge ?? (chargeId ? await getStripeClient().charges.retrieve(chargeId) : null)
      paymentIntentId = processorObjectId(charge?.payment_intent)
    }

    const result = await applyStripeDisputeEvent({
      prismaClient: prisma,
      eventId: String(event.id ?? ""),
      eventType: event.type,
      processorCreatedAt: typeof event.created === "number" ? event.created : undefined,
      paymentIntentId,
      dispute: object,
    })
    if (result.changed && "userId" in result && result.userId) {
      clearAccountSurfaceDataCache(result.userId, "membership")
    }
  }

  return NextResponse.json({ received: true })
}
