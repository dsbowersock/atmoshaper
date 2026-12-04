import { boundedWebhookBody } from "@/lib/practice-payments/bounded-webhook-body"
import { appointmentStripeConfig } from "@/lib/practice-payments/stripe-appointment-provider"
import { classAttendeeStripeEvent, classGroupStripeEvent } from "@/lib/practice-payments/class-group-checkout"
import { stripeAppointmentEvent } from "@/lib/practice-payments/stripe-appointment-checkout"
import { reconcileAppointmentCheckout } from "@/lib/practice-payments/appointment-stripe-service"
import { reconcileBookingCardSetup, stripeCardSetupSignal } from "@/lib/practice-payments/booking-card-stripe"
import { reconcileFeeIntentEvent } from "@/lib/practice-payments/no-show-fee-stripe"
import { reconcileFeeRecovery, stripeFeeRecoverySignal } from "@/lib/practice-payments/no-show-fee-recovery"

export const runtime = "nodejs"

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
  const classGroup = classGroupStripeEvent(event, config.livemode)
  const classAttendee = classAttendeeStripeEvent(event, config.livemode)
  const card = stripeCardSetupSignal(event, config.livemode)
  const recovery = stripeFeeRecoverySignal(event, config.livemode)
  try {
    if (signal) await reconcileAppointmentCheckout(config.stripe, config.livemode, signal)
    else if (classGroup) {
      const { reconcileClassGroupCheckout } = await import("@/lib/practice-payments/class-group-service")
      await reconcileClassGroupCheckout(config.stripe, config.livemode, classGroup)
    } else if (classAttendee) {
      const { reconcileClassAttendeeCheckout } = await import("@/lib/practice-payments/class-attendee-payment")
      await reconcileClassAttendeeCheckout(config.stripe, config.livemode, classAttendee)
    } else if (card) await reconcileBookingCardSetup(config.stripe, config.livemode, card)
    else if (recovery) await reconcileFeeRecovery(config.stripe, config.livemode, recovery)
    else await reconcileFeeIntentEvent(config.stripe, config.livemode, event)
  } catch {
    // Ask Stripe for another delivery without disclosing merchant, event, or payment identifiers.
    return new Response(null, { status: 503 })
  }
  return new Response(null, { status: 204 })
}
