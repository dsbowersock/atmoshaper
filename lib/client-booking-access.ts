import { createHmac, timingSafeEqual } from "node:crypto"

type BookingOwner = { id: string; practiceId: string; practiceClientId: string }
type BookingSlot = { startsAt: Date; occupiedFrom: Date; status: string; clientConfirmed: boolean; cardNoticeApplies?: boolean }
const bookingIdPattern = /^[a-zA-Z0-9_-]{1,80}$/
const tokenPattern = /^([a-zA-Z0-9_-]{1,80})\.([0-9]{13})\.([a-zA-Z0-9_-]{43})$/
const guestLinkGraceMs = 7 * 24 * 60 * 60_000
const guestRecoveryLinkMs = 30 * 60_000

/** Book again accepts an ended confirmed appointment even if attendance never received a separate outcome. */
export const PAST_VISIT_STATUSES = ["CONFIRMED", "COMPLETED"] as const

export function isClientBookingId(value: string) {
  return bookingIdPattern.test(value)
}

export function clientBookingTokenId(token: string) {
  return token.length <= 138 ? token.match(tokenPattern)?.[1] ?? null : null
}

/** The signature binds an expiry to the appointment and its current practice and client identities. */
export function createClientBookingToken(owner: BookingOwner, expiresAt: Date, secret: string, guestEmail?: string | null) {
  if (!isClientBookingId(owner.id) || !secret || !Number.isFinite(+expiresAt)) return ""
  const expires = expiresAt.getTime()
  const identity = guestEmail ? ["client-booking:v2", guestEmail] : ["client-booking:v1"]
  const signature = createHmac("sha256", secret)
    .update(JSON.stringify([...identity, owner.id, owner.practiceId, owner.practiceClientId, expires]))
    .digest("base64url")
  return `${owner.id}.${expires}.${signature}`
}

/** Authenticate the signed fields without granting booking access or enforcing the expiration. */
export function signedClientBookingTokenExpiry(token: string, owner: BookingOwner, secret: string, guestEmail?: string | null) {
  if (clientBookingTokenId(token) !== owner.id || !secret) return null
  const expiry = new Date(Number(token.split(".")[1]))
  const expected = createClientBookingToken(owner, expiry, secret, guestEmail)
  return expected.length === token.length && timingSafeEqual(Buffer.from(token), Buffer.from(expected)) ? expiry : null
}

export function verifyClientBookingToken(token: string, owner: BookingOwner, secret: string, now: Date, guestEmail?: string | null) {
  const expiry = (guestEmail && signedClientBookingTokenExpiry(token, owner, secret, guestEmail))
    || signedClientBookingTokenExpiry(token, owner, secret)
  return expiry !== null && +now < +expiry
}

export function accountClientBookingHref(appointmentId: string) {
  return `/calendar/my-bookings?appointment=${encodeURIComponent(appointmentId)}`
}

/** Keep the guest capability out of requests, access logs, and referrers. */
export function guestClientBookingHref(owner: BookingOwner, endsAt: Date, secret: string, guestEmail?: string | null) {
  return guestBookingPath(owner, new Date(+endsAt + guestLinkGraceMs), secret, guestEmail)
}

/** A requested recovery grants the same appointment scope for a fresh, short interval. */
export function guestClientBookingRecoveryHref(owner: BookingOwner, now: Date, secret: string, guestEmail: string) {
  return guestBookingPath(owner, new Date(+now + guestRecoveryLinkMs), secret, guestEmail)
}

function guestBookingPath(owner: BookingOwner, expiry: Date, secret: string, guestEmail?: string | null) {
  const token = createClientBookingToken(owner, expiry, secret, guestEmail)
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
