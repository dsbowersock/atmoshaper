import { createHmac, timingSafeEqual } from "node:crypto"

type BookingOwner = { id: string; practiceId: string; practiceClientId: string }
type BookingSlot = { startsAt: Date; occupiedFrom: Date; status: string; clientConfirmed: boolean; cardNoticeApplies?: boolean }
const bookingIdPattern = /^[a-zA-Z0-9_-]{1,80}$/
const tokenPattern = /^([a-zA-Z0-9_-]{1,80})\.([0-9]{13})\.([a-zA-Z0-9_-]{43})$/
const guestLinkGraceMs = 7 * 24 * 60 * 60_000

/** Book again accepts an ended confirmed appointment even if attendance never received a separate outcome. */
export const PAST_VISIT_STATUSES = ["CONFIRMED", "COMPLETED"] as const

export function isClientBookingId(value: string) {
  return bookingIdPattern.test(value)
}

export function clientBookingTokenId(token: string) {
  return token.length <= 138 ? token.match(tokenPattern)?.[1] ?? null : null
}

/** The signature binds an expiry to the appointment and its current practice and client identities. */
export function createClientBookingToken(owner: BookingOwner, expiresAt: Date, secret: string) {
  if (!isClientBookingId(owner.id) || !secret || !Number.isFinite(+expiresAt)) return ""
  const expires = expiresAt.getTime()
  const signature = createHmac("sha256", secret)
    .update(JSON.stringify(["client-booking:v1", owner.id, owner.practiceId, owner.practiceClientId, expires]))
    .digest("base64url")
  return `${owner.id}.${expires}.${signature}`
}

export function verifyClientBookingToken(token: string, owner: BookingOwner, secret: string, now: Date) {
  if (clientBookingTokenId(token) !== owner.id || !secret) return false
  const expiry = Number(token.split(".")[1])
  if (now.getTime() >= expiry) return false
  return timingSafeEqual(Buffer.from(token), Buffer.from(createClientBookingToken(owner, new Date(expiry), secret)))
}

export function accountClientBookingHref(appointmentId: string) {
  return `/calendar/my-bookings?appointment=${encodeURIComponent(appointmentId)}`
}

/** Keep the guest capability out of requests, access logs, and referrers. */
export function guestClientBookingHref(owner: BookingOwner, endsAt: Date, secret: string) {
  const token = createClientBookingToken(owner, new Date(+endsAt + guestLinkGraceMs), secret)
  return token ? `/book/manage/guest#${token}` : undefined
}

/** Client acknowledgement leaves staff approval and payment settlement authoritative. */
export function clientBookingActions(slots: [BookingSlot, ...BookingSlot[]], { now, cancelHours }: {
  now: Date; cancelHours: number | null
}) {
  const startsAt = Math.min(...slots.map((slot) => +slot.startsAt))
  const occupiedFrom = Math.min(...slots.map((slot) => +slot.occupiedFrom))
  const noticeSlots = slots.filter((slot) => slot.cardNoticeApplies !== false)
  const noticeBy = cancelHours === null || noticeSlots.length === 0 ? null
    : Math.min(...noticeSlots.map((slot) => +slot.startsAt)) - cancelHours * 60 * 60_000
  return {
    confirmBy: new Date(startsAt),
    cancelBy: new Date(Math.min(occupiedFrom, noticeBy ?? occupiedFrom)),
    canConfirm: +now < startsAt && slots.every((slot) => slot.status === "CONFIRMED")
      && slots.some((slot) => !slot.clientConfirmed),
    canCancel: +now < occupiedFrom && (noticeBy === null || +now <= noticeBy)
      && slots.every((slot) => slot.status === "REQUESTED" || slot.status === "CONFIRMED"),
  }
}
