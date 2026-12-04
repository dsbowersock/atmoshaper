import { NextResponse } from "next/server"
import { getCurrentSession } from "@/auth"
import { getSiteUrl } from "@/lib/auth-env"
import { getExternalCalendarSyncAccess } from "@/lib/calendar-sync-access"
import { outlookAuthorizationUrl } from "@/lib/outlook-calendar-adapter"
import { getOutlookCalendarConfig } from "@/lib/outlook-calendar-config"
import { createOutlookCalendarState, OUTLOOK_STATE_COOKIE, OUTLOOK_STATE_COOKIE_PATH, OUTLOOK_STATE_SECONDS } from "@/lib/outlook-calendar-state"

/** Begin a provider-only Outlook consent flow with a browser-bound PKCE challenge. */
export async function GET() {
  const baseUrl = getSiteUrl()
  const session = await getCurrentSession()
  if (!session?.user?.id) return NextResponse.redirect(new URL("/login", baseUrl))
  const config = getOutlookCalendarConfig()
  if (!config || new URL(config.redirectUri).origin !== new URL(baseUrl).origin) {
    return NextResponse.redirect(new URL("/calendar/sync?outlook=unavailable", baseUrl))
  }
  if (!(await getExternalCalendarSyncAccess(session.user.id)).allowed) {
    return NextResponse.redirect(new URL("/calendar/sync?outlook=access", baseUrl))
  }

  const { state, verifier, cookie } = createOutlookCalendarState(session.user.id)
  const response = NextResponse.redirect(outlookAuthorizationUrl(config, state, verifier))
  response.cookies.set(OUTLOOK_STATE_COOKIE, cookie, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.redirectUri.startsWith("https:"),
    path: OUTLOOK_STATE_COOKIE_PATH,
    maxAge: OUTLOOK_STATE_SECONDS,
  })
  return response
}
