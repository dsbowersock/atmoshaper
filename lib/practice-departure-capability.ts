import { createHmac, timingSafeEqual } from "node:crypto"

const validId = /^[a-z0-9]{20,40}$/
const validSignature = /^[a-zA-Z0-9_-]{43}$/
const accessLifetimeMs = 7 * 24 * 60 * 60 * 1000

/** Bind a guest link to one notice and revision without persisting a reusable raw token. */
export function departureAccessToken(noticeId: string, revision: number, createdAt: Date, secret: string) {
  if (!validId.test(noticeId) || !Number.isSafeInteger(revision) || revision < 1 || !secret) return ""
  const signature = createHmac("sha256", secret)
    .update(`practice-handoff:v1:${noticeId}:${revision}:${createdAt.toISOString()}`)
    .digest("base64url")
  return `${noticeId}.${signature}`
}

export function departureNoticeTokenId(token: string) {
  if (token.length > 85) return null
  const [id = "", signature = "", extra] = token.split(".")
  return extra === undefined && validId.test(id) && validSignature.test(signature) ? id : null
}

export function validDepartureAccessToken(token: string, notice: { id: string; revision: number; createdAt: Date }, secret: string, now: Date) {
  if (departureNoticeTokenId(token) !== notice.id || !departureNoticeUnexpired(notice.createdAt, now)) return false
  const expected = departureAccessToken(notice.id, notice.revision, notice.createdAt, secret)
  return expected.length === token.length && timingSafeEqual(Buffer.from(expected), Buffer.from(token))
}

/** Use the guest link lifetime for both capability reads and manual notice recovery. */
export function departureNoticeUnexpired(createdAt: Date, now: Date) {
  return now >= createdAt && now.getTime() - createdAt.getTime() < accessLifetimeMs
}
