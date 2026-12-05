"use server"

import { headers } from "next/headers"
import { after } from "next/server"
import { authRequestNetworkIdentifier } from "@/lib/auth-request"
import { recoverGuestBookingLink } from "@/lib/guest-booking-recovery"

const acknowledgement = "If this booking is eligible, we’ll email a new link to the address already on the booking."

/** Accept an explicit POST and keep lookup and delivery results out of the response. */
export async function requestGuestBookingRecovery(_state: string, form: FormData) {
  if (!(form instanceof FormData)) return acknowledgement
  const token = form.get("token")
  if (typeof token === "string" && token.length <= 138) {
    const network = authRequestNetworkIdentifier({ headers: await headers() })
    after(async () => {
      try {
        await recoverGuestBookingLink(token, network)
      } catch {
        // A transport or data failure must not expose the booking or credential.
      }
    })
  }
  return acknowledgement
}
