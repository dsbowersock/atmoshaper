import "server-only"

import { createHash } from "node:crypto"

type Consent = {
  id: string
  practiceId: string
  practiceClientId: string
  practiceClient: { userId: string | null }
  noticeChannel: string | null
  noticeSmsPhone: string | null
  noticePreferenceAt: Date | null
}

type Slot = {
  id: string
  startsAt: Date
  endsAt: Date
  status: string
  therapistId: string
  serviceVariantId: string | null
  serviceCancellationPolicy: string | null
  servicePriceCents: number | null
  serviceCurrency: string | null
  eventId: string
  event: { kind: string; practiceId: string | null; updatedAt: Date }
}

/** Bind a reply to one consent generation, owner, and the schedule originally present in the notice. */
export function appointmentSmsReplyScope(anchor: Consent | undefined, slots: [Slot, ...Slot[]]) {
  if (anchor?.noticeChannel !== "SMS" || !anchor.noticeSmsPhone || !anchor.noticePreferenceAt
    || slots.some(({ event }) => event.kind !== "APPOINTMENT" || event.practiceId !== anchor.practiceId)) return null
  const [first] = slots
  const digest = createHash("sha256").update(JSON.stringify([
    "appointment-sms-scope:v1", anchor.id, anchor.practiceId, anchor.practiceClientId, anchor.practiceClient.userId,
    anchor.noticeSmsPhone, anchor.noticePreferenceAt, slots.map((slot) => [
      slot.id, slot.startsAt, slot.endsAt, slot.status, slot.therapistId, slot.eventId, slot.event.updatedAt,
      slot.serviceVariantId, slot.serviceCancellationPolicy, slot.servicePriceCents, slot.serviceCurrency,
    ]),
  ])).digest("hex")
  return { anchorId: anchor.id, phone: anchor.noticeSmsPhone, expiresAt: first.endsAt, digest }
}

/** Keep both the reply code and the verified provider event ID out of durable records. */
export function appointmentSmsReplyDigest(kind: "code" | "event", value: string) {
  return createHash("sha256").update(`appointment-sms-reply:v1:${kind}:${value}`).digest("hex")
}
