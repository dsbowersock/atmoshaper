import { getAuthSecret } from "./auth-env.ts"
import { decryptSecret, encryptSecret } from "./auth-security.js"
import { validPracticeInviteToken } from "./practice-invitations.ts"

export const PRACTICE_INVITATION_PATH = "/calendar/invitation"
export const PRACTICE_INVITATION_LOGIN_PATH = `/login?callbackUrl=${encodeURIComponent(PRACTICE_INVITATION_PATH)}`
const COOKIE_NAME = "practice-invitation-handoff"
const LIFETIME_SECONDS = 10 * 60

type InvitationCookies = {
  get(name: string): { value: string } | undefined
  set(name: string, value: string, options: {
    httpOnly: boolean; secure: boolean; sameSite: "lax"; path: string; maxAge: number
  }): unknown
}

/** Uses the auth secret with an invitation-specific scope and no default key. */
function handoffKey() {
  const secret = getAuthSecret()
  return secret ? `practice-invitation-handoff:${secret}` : null
}

function setHandoffCookie(cookies: InvitationCookies, value: string, maxAge: number) {
  cookies.set(COOKIE_NAME, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: PRACTICE_INVITATION_PATH,
    maxAge,
  })
}

/** Carries the invitation across authentication without including it in the callback URL. */
export function writePracticeInvitationHandoff(cookies: InvitationCookies, token: string, now = Date.now()) {
  const key = handoffKey()
  if (!key || !validPracticeInviteToken(token)) return false
  setHandoffCookie(cookies, encryptSecret(JSON.stringify({ token, expiresAt: now + LIFETIME_SECONDS * 1000 }), key), LIFETIME_SECONDS)
  return true
}

/** Reads the protected handoff without consuming it, including during GET requests. */
export function readPracticeInvitationHandoff(cookies: Pick<InvitationCookies, "get">, now = Date.now()): string | null {
  const value = cookies.get(COOKIE_NAME)?.value
  const key = handoffKey()
  if (!value || !key) return null
  try {
    const { token, expiresAt } = JSON.parse(decryptSecret(value, key))
    return typeof token === "string" && validPracticeInviteToken(token)
      && Number.isSafeInteger(expiresAt) && expiresAt > now ? token : null
  } catch {
    return null
  }
}

export function clearPracticeInvitationHandoff(cookies: InvitationCookies) {
  setHandoffCookie(cookies, "", 0)
}
