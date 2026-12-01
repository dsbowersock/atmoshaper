import "server-only"

import { getSiteUrl } from "@/lib/auth-env"
import { isPracticeInvitationMailConfigured, sendPracticeInvitationEmail } from "@/lib/auth-mail"

/** Invitation delivery is opt-in and uses the trusted application auth origin. */
export function getPracticeInvitationDelivery(actorId: string) {
  if (process.env.PRACTICE_INVITATION_EMAIL_ENABLED !== "1" || !isPracticeInvitationMailConfigured()) return undefined

  let origin: URL
  try {
    origin = new URL(getSiteUrl())
  } catch {
    return undefined
  }
  if (origin.protocol !== "https:" || origin.username || origin.password) return undefined

  return async (email: string, token: string) => {
    const invitation = new URL("/calendar/invitation", origin)
    invitation.searchParams.set("token", token)
    return (await sendPracticeInvitationEmail(email, invitation.href, actorId)).delivered
  }
}
