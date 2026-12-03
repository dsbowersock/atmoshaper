import { createHash, timingSafeEqual } from "node:crypto"
import { squareConfig } from "@/lib/practice-payments/square-appointment-provider"
import { expireSquareBookingPrepayments } from "@/lib/practice-payments/square-appointment-service"

export const runtime = "nodejs"
export const maxDuration = 120

const hash = (value: string) => createHash("sha256").update(value).digest()

/** The scheduler processes due holds for this Square application with no request-selected payment scope. */
export async function POST(request: Request) {
  const secret = process.env.ATMO_APPOINTMENT_SQUARE_EXPIRY_SECRET
  const config = squareConfig()
  if (!secret || !config) return new Response(null, { status: 404 })
  const submitted = request.headers.get("authorization") ?? ""
  if (!timingSafeEqual(hash(submitted), hash("Bearer " + secret))) return new Response(null, { status: 401 })

  try {
    const result = await expireSquareBookingPrepayments(config)
    return Response.json(result, { status: result.failed ? 503 : 200 })
  } catch {
    return new Response(null, { status: 503 })
  }
}
