import { type NextRequest, NextResponse } from "next/server"
import { getCurrentSession } from "@/auth"
import { getSiteUrl } from "@/lib/auth-env"
import { getExternalCalendarSyncAccess } from "@/lib/calendar-sync-access"
import { createOutlookCalendarAdapter } from "@/lib/outlook-calendar-adapter"
import { getOutlookCalendarConfig } from "@/lib/outlook-calendar-config"
import { connectOutlookCalendar } from "@/lib/outlook-calendar-connection"
import { OUTLOOK_STATE_COOKIE, OUTLOOK_STATE_COOKIE_PATH, readOutlookCalendarState } from "@/lib/outlook-calendar-state"

/** Only a verified attempt may consume its state cookie at the original callback path. */
function finish(baseUrl: string, status: string, consumeVerifiedState = false) {
  const response = NextResponse.redirect(new URL(status === "login" ? "/login" : `/calendar/sync?outlook=${status}`, baseUrl))
  if (consumeVerifiedState) {
    const secure = new URL(baseUrl).protocol === "https:"
    response.cookies.set(OUTLOOK_STATE_COOKIE, "", { httpOnly: true, sameSite: "lax", secure, path: OUTLOOK_STATE_COOKIE_PATH, maxAge: 0 })
  }
  response.headers.set("Referrer-Policy", "no-referrer")
  return response
}

/** Verify the browser and app account before exchanging a one-use Microsoft authorization code. */
export async function GET(request: NextRequest) {
  const baseUrl = getSiteUrl()
  const session = await getCurrentSession()
  if (!session?.user?.id) return finish(baseUrl, "login")
  const config = getOutlookCalendarConfig()
  if (!config || new URL(config.redirectUri).origin !== new URL(baseUrl).origin) return finish(baseUrl, "unavailable")
  try {
    if (!(await getExternalCalendarSyncAccess(session.user.id)).allowed) return finish(baseUrl, "access")
  } catch {
    return finish(baseUrl, "unavailable")
  }

  const code = request.nextUrl.searchParams.get("code")
  const state = request.nextUrl.searchParams.get("state") ?? ""
  const verifier = readOutlookCalendarState(request.cookies.get(OUTLOOK_STATE_COOKIE)?.value, state, session.user.id)
  if (!verifier) return finish(baseUrl, "expired")
  if (!code || code.length > 4096 || request.nextUrl.searchParams.has("error")) return finish(baseUrl, "expired", true)

  try {
    const adapter = createOutlookCalendarAdapter()
    const token = await adapter.exchangeCode(config, code, verifier)
    await connectOutlookCalendar({ userId: session.user.id, token, adapter })
    return finish(baseUrl, "connected", true)
  } catch {
    return finish(baseUrl, "connect-error", true)
  }
}
