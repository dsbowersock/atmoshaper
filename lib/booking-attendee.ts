import { createHmac, timingSafeEqual } from "node:crypto"
import { clientBookingTokenId, isClientBookingId } from "./client-booking-access.ts"

export type BookingAttendee = {
  attendeeKind: "GUEST" | "DEPENDENT"
  attendeeName: string
  attendeeEmail: string | null
}

type AttendanceOwner = { id: string; practiceId: string; practiceClientId: string; attendeeEmail: string | null; attendeeRevision?: Date | null }
type AccountPolicy = { requireClientAccount: boolean }
type AttendeePolicy = AccountPolicy & { allowBookingForOthers: boolean }

/** Collect only scheduling identity. The purchaser's account supplies payment and management identity. */
export function parseBookingAttendee(form: FormData): BookingAttendee | null {
  const kind = form.get("attendeeKind")
  const name = form.get("attendeeName")
  const email = form.get("attendeeEmail")
  const permission = form.get("attendeePermission")
  if ((kind === null || kind === "SELF") && name === null && email === null && permission === null) return null
  const attendeeName = typeof name === "string" ? name.trim() : ""
  const attendeeEmail = typeof email === "string" ? email.trim().toLowerCase() : null
  if ((kind !== "GUEST" && kind !== "DEPENDENT") || permission !== "yes"
    || !attendeeName || attendeeName.length > 191 || /[\p{Cc}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(attendeeName)
    || (kind === "GUEST" ? !attendeeEmail || attendeeEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(attendeeEmail)
      || /[\p{Cc}\p{Cf}]/u.test(attendeeEmail) : email !== null)) {
    throw new Error("Enter the attendee's details and confirm your permission to book for them.")
  }
  return { attendeeKind: kind, attendeeName, attendeeEmail }
}

/** Require a purchaser account and honor policies requiring the actual attendee to have an account. */
export function attendeeBookingAllowed(purchaserId: string | null, practice: AttendeePolicy | null, providers: readonly AccountPolicy[]) {
  return Boolean(purchaserId && practice?.allowBookingForOthers && !practice.requireClientAccount
    && providers.every(({ requireClientAccount }) => !requireClientAccount))
}

/** Scope attendance to the exact guest contact and a separate purpose from a guest management link. */
export function createAttendanceToken(owner: AttendanceOwner, expiresAt: Date, secret: string) {
  const expires = +expiresAt
  if (!isClientBookingId(owner.id) || !owner.attendeeEmail || !secret || !Number.isFinite(expires)) return ""
  // Keep links issued before the first staff attendee change valid.
  const scope = ["appointment-attendance:v1", owner.id, owner.practiceId, owner.practiceClientId, owner.attendeeEmail, expires]
  if (owner.attendeeRevision) scope.push(owner.attendeeRevision.toISOString())
  const signature = createHmac("sha256", secret)
    .update(JSON.stringify(scope))
    .digest("base64url")
  return `${owner.id}.${expires}.${signature}`
}

export function verifyAttendanceToken(token: string, owner: AttendanceOwner, secret: string, now: Date) {
  if (clientBookingTokenId(token) !== owner.id) return false
  const expires = Number(token.split(".")[1])
  if (+now >= expires) return false
  const expected = createAttendanceToken(owner, new Date(expires), secret)
  return Boolean(expected) && timingSafeEqual(Buffer.from(token), Buffer.from(expected))
}

/** Use a fragment so link secrets never travel in a request URL or referrer. */
export function bookingAttendanceHref(owner: AttendanceOwner, endsAt: Date, secret: string) {
  const token = createAttendanceToken(owner, endsAt, secret)
  return token ? `/book/attendance#${token}` : undefined
}
