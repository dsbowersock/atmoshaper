import "server-only"
import type { Prisma } from "@prisma/client"
import { appointmentCheckoutAttemptId, stripeMerchantId } from "./stripe-appointment-checkout"
import { appointmentStripeCreationConfig, verifyStripeMerchant } from "./stripe-appointment-provider"

type Config = NonNullable<ReturnType<typeof appointmentStripeCreationConfig>>

export function appointmentStripeAttemptState(request: Request) {
  const params = new URL(request.url).searchParams
  const state = params.get("state")
  const code = params.get("code")
  if (!state || !appointmentCheckoutAttemptId(state) || params.getAll("state").length !== 1) return null
  const errors = params.getAll("error")
  if (errors.length === 1 && errors[0] === "access_denied" && !params.has("code")) return { state, code: null }
  if (errors.length || !code || !/^ac_[a-zA-Z0-9]{1,220}$/.test(code) || params.getAll("code").length !== 1) return null
  return { state, code }
}

function unclaimedOAuth(livemode: boolean, practiceId: string, userId: string, state: string) {
  return {
    practiceId, oauthState: state, oauthOwnerId: userId, accountId: null, oauthClaimedAt: null,
    oauthExpiresAt: { gt: new Date() }, kind: "EXISTING_STANDARD" as const, livemode,
  }
}

/** A matching authorization denial is safe to release only while no exchange claimed its state. */
export async function releaseDeclinedAppointmentStripeOAuth(
  tx: Prisma.TransactionClient, livemode: boolean, practiceId: string, userId: string, state: string,
) {
  const released = await tx.practiceStripeMerchant.deleteMany({ where: unclaimedOAuth(livemode, practiceId, userId, state) })
  return released.count === 1
}

/** Commit the one-shot claim before Stripe can consume the OAuth code. A lost reply cannot replay it. */
export async function claimAppointmentStripeOAuth(
  tx: Prisma.TransactionClient, livemode: boolean, practiceId: string, userId: string, state: string,
) {
  const claim = await tx.practiceStripeMerchant.updateMany({
    where: unclaimedOAuth(livemode, practiceId, userId, state),
    data: { oauthClaimedAt: new Date() },
  })
  return claim.count === 1
}

/** Under the owner-authority lock, only the still-current OAuth claim may complete enrollment. */
export async function appointmentStripeAttemptCallback(
  tx: Prisma.TransactionClient, config: Config, practiceId: string, userId: string,
  input: NonNullable<ReturnType<typeof appointmentStripeAttemptState>>,
) {
  if (!input.code) return
  const current = await tx.practiceStripeMerchant.findFirst({
    where: { practiceId, oauthState: input.state, oauthOwnerId: userId, accountId: null, oauthClaimedAt: { not: null },
      kind: "EXISTING_STANDARD", livemode: config.livemode },
    select: { practiceId: true },
  })
  if (!current) return

  const reply = await config.stripe.oauth.token({ grant_type: "authorization_code", code: input.code })
  if (!reply.stripe_user_id || !stripeMerchantId(reply.stripe_user_id)
    || reply.livemode !== config.livemode || reply.scope !== "read_write") {
    throw new Error("Stripe OAuth did not verify the requested account.")
  }
  const verification = await verifyStripeMerchant(config.stripe, {
    accountId: reply.stripe_user_id, livemode: config.livemode, kind: "EXISTING_STANDARD",
  }, config.livemode)
  if (verification.state === "INCOMPATIBLE") throw new Error("Stripe returned an incompatible existing account.")
  await tx.practiceStripeMerchant.update({
    where: { practiceId },
    data: { accountId: reply.stripe_user_id, oauthState: null, oauthOwnerId: null, oauthExpiresAt: null, oauthClaimedAt: null },
  })
}
