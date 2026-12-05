import "server-only"

import { getAuthSecret, getSiteUrl } from "@/lib/auth-env"
import { appointmentSmsReplyDigest, appointmentSmsReplyScope } from "@/lib/appointment-sms-reply-scope"
import { accountClientBookingHref, createClientBookingToken, guestClientBookingHref } from "@/lib/client-booking-access"
import { checkInClientBooking, getClientBooking, updateClientBooking, type ClientBookingActionGuard } from "@/lib/client-bookings"
import { prisma } from "@/lib/prisma"

const unavailable = { reply: "This reply could not be applied. Open your booking link for available actions." }

/** Consume only signed replies backed by a delivered SMS and its still-current booking scope. */
export async function applyAppointmentSmsReply({ eventId, from, text }: { eventId: string; from: string; text: string }) {
  const match = /^(confirm|cancel|reschedule|arrived)[ \t]+([a-f0-9]{24})$/i.exec(text.trim())
  if (!match) return { response: unavailable }

  const action = match[1].toLowerCase()
  const smsReplyDigest = appointmentSmsReplyDigest("code", match[2].toLowerCase())
  const delivery = await prisma.appointmentNoticeDelivery.findUnique({
    where: { smsReplyDigest },
    include: { appointment: {
      select: { id: true, practiceId: true, practiceClientId: true, practiceClient: { select: { userId: true, email: true } } },
    } },
  })
  const expiresAt = delivery?.smsReplyExpiresAt
  if (!delivery?.deliveredAt || !expiresAt || expiresAt <= new Date()) {
    return { response: unavailable }
  }

  const owner = delivery.appointment
  const userId = owner.practiceClient.userId
  // Guest access uses the existing signed credential and account access still resolves its exact owner.
  const credential = userId ? { userId, appointmentId: owner.id }
    : { token: createClientBookingToken(owner, expiresAt, getAuthSecret()) }
  const guard: ClientBookingActionGuard = async (tx, now, context) => {
    const scope = appointmentSmsReplyScope(...context)
    if (scope?.anchorId !== owner.id || scope.phone !== from || scope.expiresAt <= now
      || scope.digest !== delivery.smsReplyScope || +scope.expiresAt !== +expiresAt) return false
    const receipt = await tx.appointmentSmsReplyReceipt.createMany({
      data: {
        providerEventDigest: appointmentSmsReplyDigest("event", eventId),
        appointmentId: delivery.appointmentId, kind: delivery.kind, occurrenceAt: delivery.occurrenceAt,
      },
      skipDuplicates: true,
    })
    return receipt.count === 1
  }

  if (action === "reschedule") {
    const booking = await getClientBooking(credential, guard)
    if (!booking?.reschedulePath) return { response: unavailable }
    const bookingEnd = new Date(Math.max(...booking.appointments.map(({ endsAt }) => Date.parse(endsAt))))
    const path = userId ? accountClientBookingHref(owner.id) : guestClientBookingHref(owner, bookingEnd, getAuthSecret(), owner.practiceClient.email)
    return path
      ? { response: { reply: "Open your booking to review rescheduling options.", url: new URL(path, getSiteUrl()).href } }
      : { response: unavailable }
  }

  const booking = await getClientBooking(credential)
  if (!booking) return { response: unavailable }
  if (action === "arrived") {
    // A delivery anchors arrival to its own appointment, even within a larger booking.
    const result = await checkInClientBooking(credential, booking.revision, owner.id, guard)
    return result?.changed ? { response: { reply: "Your arrival was recorded." }, changed: true } : { response: unavailable }
  }

  const result = await updateClientBooking(credential, booking.revision, action === "confirm" ? "confirm" : "cancel", guard)
  if (!result?.changed) return { response: unavailable }
  return {
    response: { reply: action === "confirm" ? "Attendance confirmed." : "Booking cancelled." },
    changed: true, practiceSlug: result.practiceSlug, cancelledEventIds: result.cancelledEventIds,
    waitlistReleaseEventId: result.waitlistReleaseEventId,
  }
}
