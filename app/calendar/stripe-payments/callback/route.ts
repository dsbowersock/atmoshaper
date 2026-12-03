import { NextResponse } from "next/server"
import { getCurrentSession } from "@/auth"
import { prisma } from "@/lib/prisma"
import { lockCalendarOperatorAccess } from "@/app/calendar/actions/access"
import {
  appointmentStripeAttemptCallback, appointmentStripeAttemptState, claimAppointmentStripeOAuth, releaseDeclinedAppointmentStripeOAuth,
} from "@/lib/practice-payments/appointment-stripe-merchant"
import { appointmentStripeCreationConfig, PRACTICE_STRIPE_PATH } from "@/lib/practice-payments/stripe-appointment-provider"
import { canStartAppointmentPilotPayment } from "@/lib/practice-payments/pilot-access"

export const runtime = "nodejs"

export async function GET(request: Request) {
  const config = appointmentStripeCreationConfig()
  if (!config?.oauthClientId) return new Response(null, { status: 404 })
  const destination = new URL(PRACTICE_STRIPE_PATH, config.origin)
  const userId = (await getCurrentSession())?.user?.id
  const input = appointmentStripeAttemptState(request)
  if (!userId || !input) return NextResponse.redirect(destination)
  try {
    const connection = await prisma.practiceStripeMerchant.findUnique({
      where: { oauthState: input.state },
    })
    if (!connection || connection.kind !== "EXISTING_STANDARD" || connection.accountId
      || connection.livemode !== config.livemode || connection.oauthOwnerId !== userId
      || connection.oauthClaimedAt || !connection.oauthExpiresAt || connection.oauthExpiresAt <= new Date()) return NextResponse.redirect(destination)
    if (!canStartAppointmentPilotPayment("owner", userId, connection.practiceId)) return NextResponse.redirect(destination)

    destination.searchParams.set("practice", connection.practiceId)
    if (!input.code) {
      const released = await prisma.$transaction(async (tx) => {
        await lockCalendarOperatorAccess(tx, connection.practiceId, userId, ["OWNER"])
        return releaseDeclinedAppointmentStripeOAuth(tx, config.livemode, connection.practiceId, userId, input.state)
      })
      if (released) destination.searchParams.set("status", "declined")
      return NextResponse.redirect(destination)
    }
    const claimed = await prisma.$transaction(async (tx) => {
      await lockCalendarOperatorAccess(tx, connection.practiceId, userId, ["OWNER"])
      return claimAppointmentStripeOAuth(tx, config.livemode, connection.practiceId, userId, input.state)
    })
    if (!claimed) return NextResponse.redirect(destination)

    await prisma.$transaction(async (tx) => {
      await lockCalendarOperatorAccess(tx, connection.practiceId, userId, ["OWNER"])
      await appointmentStripeAttemptCallback(tx, config, connection.practiceId, userId, input)
    }, { timeout: 22_000 })
  } catch {
    destination.searchParams.set("status", "unavailable")
  }
  return NextResponse.redirect(destination)
}
