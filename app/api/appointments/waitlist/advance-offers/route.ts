import { createHash, timingSafeEqual } from "node:crypto"
import { sweepDueWaitlistOffers } from "@/lib/booking-waitlist-mail"

export const runtime = "nodejs"
export const maxDuration = 120

const hash = (value: string) => createHash("sha256").update(value).digest()

/** The scheduler advances due openings and receives aggregate counts only. */
export async function POST(request: Request) {
  const secret = process.env.ATMO_APPOINTMENT_WAITLIST_SWEEP_SECRET
  if (!secret) return new Response(null, { status: 404 })
  const submitted = request.headers.get("authorization") ?? ""
  if (!timingSafeEqual(hash(submitted), hash("Bearer " + secret))) return new Response(null, { status: 401 })

  try {
    const result = await sweepDueWaitlistOffers()
    return Response.json(result, { status: result.failed ? 503 : 200 })
  } catch {
    return new Response(null, { status: 503 })
  }
}
