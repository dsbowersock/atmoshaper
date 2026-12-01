import { type NextRequest, NextResponse } from "next/server"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { finishSquareOAuth, squareOAuthInput } from "@/lib/practice-payments/square-appointment-merchant"
import { SQUARE_SETUP_PATH, squareConfig } from "@/lib/practice-payments/square-appointment-provider"

export const runtime = "nodejs"

/** The browser callback conveys a single-use OAuth code, never a readiness claim. */
export async function GET(request: NextRequest) {
  const config = squareConfig()
  if (!config?.enabled) return new NextResponse(null, { status: 404 })
  const userId = (await getCurrentRscSession())?.user?.id
  const input = squareOAuthInput(request.url)
  if (!userId || !input) return new NextResponse(null, { status: 400 })
  const result = await finishSquareOAuth(config, userId, input)
  if (!result) return new NextResponse(null, { status: 400 })
  const url = new URL(SQUARE_SETUP_PATH, config.origin)
  url.searchParams.set("practice", result.practiceId)
  url.searchParams.set("status", result.status)
  return NextResponse.redirect(url, { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } })
}
