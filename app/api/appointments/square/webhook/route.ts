import { boundedWebhookBody } from "@/lib/practice-payments/bounded-webhook-body"
import { NextResponse } from "next/server"
import { readSquareEvent } from "@/lib/practice-payments/square-appointment-contract"
import { SQUARE_WEBHOOK_PATH, squareConfig } from "@/lib/practice-payments/square-appointment-provider"
import { reconcileSquareAppointmentEvent } from "@/lib/practice-payments/square-appointment-service"
import { reconcileSquareFeeEvent } from "@/lib/practice-payments/no-show-fee-square"

export const runtime = "nodejs"

/** Verify against the registered URL, never a request-supplied host or URL. */
export async function POST(request: Request) {
  const config = squareConfig()
  if (!config) return new NextResponse(null, { status: 404 })
  const signature = request.headers.get("x-square-hmacsha256-signature")
  if (!signature) return new NextResponse(null, { status: 400 })
  const raw = await boundedWebhookBody(request).catch(() => null)
  const signal = raw && readSquareEvent(raw, signature, config.origin + SQUARE_WEBHOOK_PATH, config.signingKey)
  if (!signal) return new NextResponse(null, { status: 400 })
  try {
    if (!await reconcileSquareFeeEvent(config, signal)) await reconcileSquareAppointmentEvent(config, signal)
    return new NextResponse(null, { status: 204 })
  } catch {
    return new NextResponse(null, { status: 503 })
  }
}
