import type { OutlookOAuthConfig } from "./outlook-calendar-adapter.ts"

export const OUTLOOK_CALLBACK_PATH = "/api/calendar/outlook/callback"

/** Outlook stays disabled unless explicitly enabled with a complete dedicated credential set. */
export function getOutlookCalendarConfig(env: NodeJS.ProcessEnv = process.env): OutlookOAuthConfig | null {
  if (env.OUTLOOK_CALENDAR_ENABLED !== "true") return null
  const clientId = env.OUTLOOK_CALENDAR_CLIENT_ID?.trim()
  const clientSecret = env.OUTLOOK_CALENDAR_CLIENT_SECRET?.trim()
  const redirectUri = env.OUTLOOK_CALENDAR_REDIRECT_URI?.trim()
  if (!clientId || !clientSecret || !redirectUri || !env.CALENDAR_SYNC_ENCRYPTION_KEY?.trim()) return null
  // URL.search and URL.hash omit empty delimiters, but the registered callback is exact.
  if (/[?#]/.test(redirectUri)) return null
  try {
    const url = new URL(redirectUri)
    const loopback = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    if ((url.protocol !== "https:" && !loopback) || url.pathname !== OUTLOOK_CALLBACK_PATH
      || url.username || url.password) return null
    return { clientId, clientSecret, redirectUri }
  } catch {
    return null
  }
}
