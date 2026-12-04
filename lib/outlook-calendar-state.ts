import { timingSafeEqual } from "node:crypto"
import { generateRandomToken } from "./auth-security.js"
import { decryptCalendarSyncSecret, encryptCalendarSyncSecret } from "./calendar-sync-secrets.ts"
import { OUTLOOK_CALLBACK_PATH } from "./outlook-calendar-config.ts"

export const OUTLOOK_STATE_COOKIE = "atmoshaper_outlook_calendar_state"
export const OUTLOOK_STATE_COOKIE_PATH = OUTLOOK_CALLBACK_PATH
export const OUTLOOK_STATE_SECONDS = 10 * 60

/** The short-lived encrypted cookie binds the PKCE verifier and opaque state to the signed-in account. */
export function createOutlookCalendarState(userId: string, now = Date.now()) {
  const state = generateRandomToken()
  const verifier = generateRandomToken(32)
  return {
    state,
    verifier,
    cookie: encryptCalendarSyncSecret(JSON.stringify({
      purpose: "outlook-calendar-oauth-v1",
      userId,
      verifier,
      state,
      expiresAt: now + OUTLOOK_STATE_SECONDS * 1000,
    })),
  }
}

export function readOutlookCalendarState(cookie: string | undefined, presentedState: string, userId: string, now = Date.now()) {
  if (!cookie || cookie.length > 2000 || !/^[a-zA-Z0-9_-]{43}$/.test(presentedState)) return null
  try {
    const entry = JSON.parse(decryptCalendarSyncSecret(cookie))
    if (entry.purpose !== "outlook-calendar-oauth-v1" || entry.userId !== userId
      || typeof entry.expiresAt !== "number" || entry.expiresAt <= now
      || typeof entry.state !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(entry.state)
      || typeof entry.verifier !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(entry.verifier)
      || !timingSafeEqual(Buffer.from(entry.state), Buffer.from(presentedState))) return null
    return entry.verifier as string
  } catch {
    return null
  }
}
