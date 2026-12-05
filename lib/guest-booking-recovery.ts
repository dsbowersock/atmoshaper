import "server-only"

import { getAuthSecret, getSiteUrl } from "@/lib/auth-env"
import { sendGuestBookingRecoveryEmail } from "@/lib/auth-mail"
import { isPublicAccountEmail } from "@/lib/auth-request"
import { clientBookingTokenId, guestClientBookingRecoveryHref, signedClientBookingTokenExpiry } from "@/lib/client-booking-access"
import { consumeOperationalRateLimit } from "@/lib/operational-rate-limit"
import { appointmentPilotBookingAccess } from "@/lib/practice-payments/pilot-access"
import { prisma } from "@/lib/prisma"

/** Authorize delivery to the currently saved unlinked guest for the exact signed booking. */
async function readGuestRecoveryRecipient(id: string, token: string, secret: string, now: Date) {
  const statuses = ["REQUESTED", "CONFIRMED"] as const
  const appointment = await prisma.appointment.findFirst({
    where: {
      id, source: "CLIENT_REQUEST", createdById: null, startsAt: { gt: now }, status: { in: [...statuses] },
      event: { kind: "APPOINTMENT", startsAt: { gt: now }, blocksAvailability: true, status: { in: [...statuses] } },
      practiceClient: { userId: null },
    },
    select: {
      id: true, practiceId: true, practiceClientId: true, createdAt: true,
      practiceClient: { select: { practiceId: true, email: true, updatedAt: true } },
      event: { select: { practiceId: true } },
    },
  })
  if (!appointment || appointment.practiceClient.practiceId !== appointment.practiceId
    || appointment.event.practiceId !== appointment.practiceId) return
  const client = appointment.practiceClient
  const email = client.email
  if (!email || !isPublicAccountEmail(email)) return

  // Older links did not sign the email. Only use their recorded guest identity
  // when its contact has not changed since the appointment was created.
  const signedExpiry = signedClientBookingTokenExpiry(token, appointment, secret, email)
    ?? (client.updatedAt <= appointment.createdAt ? signedClientBookingTokenExpiry(token, appointment, secret) : null)
  if (!signedExpiry || signedExpiry > now) return
  if (await appointmentPilotBookingAccess(prisma, appointment.practiceId, null) !== "public") return
  return { id, practiceId: appointment.practiceId, practiceClientId: appointment.practiceClientId, email }
}

/** Recover only an upcoming booking to its existing guest inbox. The expired
 * credential supplies no access, and the new capability never returns to the requester.
 */
export async function recoverGuestBookingLink(token: string, networkIdentifier: string) {
  const id = clientBookingTokenId(token)
  const secret = getAuthSecret()
  if (!id || !secret) return

  const ingress = await consumeOperationalRateLimit({ operation: "BOOKING_GUEST_RECOVERY_INGRESS", networkIdentifier })
  if (!ingress.allowed) return

  const recipient = await readGuestRecoveryRecipient(id, token, secret, new Date())
  if (!recipient) return

  const delivery = await consumeOperationalRateLimit({ operation: "BOOKING_GUEST_RECOVERY_DELIVERY", appointmentId: id })
  if (!delivery.allowed) return

  const path = guestClientBookingRecoveryHref(recipient, new Date(), secret, recipient.email)
  if (!path) return
  await sendGuestBookingRecoveryEmail(recipient.email, new URL(path, getSiteUrl()).href, recipient.practiceId, async () => {
    // SMTP's own quota check can wait. Recheck the booking at its existing transport fence.
    const current = await readGuestRecoveryRecipient(id, token, secret, new Date())
    return current?.email === recipient.email && current.practiceId === recipient.practiceId
      && current.practiceClientId === recipient.practiceClientId
  })
}
