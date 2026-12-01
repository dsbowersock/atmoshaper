import "server-only"
import type { Prisma } from "@prisma/client"
import { appointmentCheckoutAttemptId, stripeMerchantId } from "./stripe-appointment-checkout"
import { appointmentStripeCreationConfig, verifyStripeMerchant } from "./stripe-appointment-provider"

type Config = NonNullable<ReturnType<typeof appointmentStripeCreationConfig>>

export function appointmentStripeAttemptState(request: Request) {
  const params = new URL(request.url).searchParams
  const state = params.get("state")
  const code = params.get("code")
  const declined = params.get("error") === "access_denied"
  if (!state || !appointmentCheckoutAttemptId(state) || params.getAll("state").length !== 1
    || (!declined && (!code || !/^ac_[a-zA-Z0-9]{1,220}$/.test(code) || params.getAll("code").length !== 1))) return null
  return { state, code: declined ? null : code }
}

/** Commit the one-shot claim before Stripe can consume the OAuth code. A lost reply cannot replay it. */
export async function claimAppointmentStripeOAuth(
  tx: Prisma.TransactionClient, livemode: boolean, practiceId: string, userId: string, state: string,
) {
  const claim = await tx.practiceStripeMerchant.updateMany({
    where: { practiceId, oauthState: state, oauthOwnerId: userId, accountId: null, oauthClaimedAt: null,
      oauthExpiresAt: { gt: new Date() }, kind: "EXISTING_STANDARD", livemode },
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
  const state = await verifyStripeMerchant(config.stripe, {
    accountId: reply.stripe_user_id, livemode: config.livemode, kind: "EXISTING_STANDARD",
  }, config.livemode)
  if (state === "INCOMPATIBLE") throw new Error("Stripe returned an incompatible existing account.")
  await tx.practiceStripeMerchant.update({
    where: { practiceId },
    data: { accountId: reply.stripe_user_id, oauthState: null, oauthOwnerId: null, oauthExpiresAt: null, oauthClaimedAt: null },
  })
}
