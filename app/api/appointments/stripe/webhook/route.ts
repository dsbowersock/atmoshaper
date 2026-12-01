import { appointmentStripeConfig } from "@/lib/practice-payments/stripe-appointment-provider"
import { stripeAppointmentEvent } from "@/lib/practice-payments/stripe-appointment-checkout"
import { reconcileAppointmentCheckout } from "@/lib/practice-payments/appointment-stripe-service"
import { reconcileBookingCardSetup, stripeCardSetupSignal } from "@/lib/practice-payments/booking-card-stripe"
import { reconcileFeeIntentEvent } from "@/lib/practice-payments/no-show-fee-stripe"
import { reconcileFeeRecovery, stripeFeeRecoverySignal } from "@/lib/practice-payments/no-show-fee-recovery"

export const runtime = "nodejs"
const MAX_WEBHOOK_BYTES = 128 * 1024

/** Read the original Stripe payload while bounding storage before signature verification. */
async function boundedWebhookBody(request: Request) {
  if (Number(request.headers.get("content-length")) > MAX_WEBHOOK_BYTES) throw new Error("Webhook body too large.")
  const reader = request.body?.getReader()
  if (!reader) throw new Error("Missing webhook body.")
  const chunks: Buffer[] = []
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) return Buffer.concat(chunks, size)
    size += value.byteLength
    if (size > MAX_WEBHOOK_BYTES) {
      await reader.cancel().catch(() => undefined)
      throw new Error("Webhook body too large.")
    }
    chunks.push(Buffer.from(value))
  }
}

/** The dedicated Connect destination verifies the original Stripe-signed body before dispatch. */
export async function POST(request: Request) {
  const config = appointmentStripeConfig()
  if (!config) return new Response(null, { status: 503 })
  const signature = request.headers.get("stripe-signature")
  if (!signature) return new Response(null, { status: 400 })
  let event
  try {
    event = config.stripe.webhooks.constructEvent(await boundedWebhookBody(request), signature, config.webhookSecret)
  } catch {
    return new Response(null, { status: 400 })
  }
  const signal = stripeAppointmentEvent(event, config.livemode)
  const card = stripeCardSetupSignal(event, config.livemode)
  const recovery = stripeFeeRecoverySignal(event, config.livemode)
  try {
    if (signal) await reconcileAppointmentCheckout(config.stripe, config.livemode, signal)
    else if (card) await reconcileBookingCardSetup(config.stripe, config.livemode, card)
    else if (recovery) await reconcileFeeRecovery(config.stripe, config.livemode, recovery)
    else await reconcileFeeIntentEvent(config.stripe, config.livemode, event)
  } catch {
    // Ask Stripe for another delivery without disclosing merchant, event, or payment identifiers.
    return new Response(null, { status: 503 })
  }
  return new Response(null, { status: 204 })
}
