import { createHash, timingSafeEqual } from "node:crypto"
import { deliverImportEmails } from "@/app/calendar/import/import-notice-delivery"
import { sweepAppointmentNotices } from "@/lib/appointment-notice-delivery"

export const runtime = "nodejs"
export const maxDuration = 120

const hash = (value: string) => createHash("sha256").update(value).digest()

/** A configured scheduler can poll for due notices and sees only delivery totals. */
export async function POST(request: Request) {
  const secret = process.env.ATMO_APPOINTMENT_NOTICE_SWEEP_SECRET
  if (!secret) return new Response(null, { status: 404 })
  if (!timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash("Bearer " + secret))) {
    return new Response(null, { status: 401 })
  }
  try {
    const [appointments, imports] = await Promise.allSettled([sweepAppointmentNotices(), deliverImportEmails()])
    if (appointments.status === "rejected" || imports.status === "rejected") return new Response(null, { status: 503 })
    const result = appointments.value
    result.delivered += imports.value.delivered
    result.deferred += imports.value.deferred
    result.uncertain += imports.value.uncertain
    result.failed += imports.value.failed
    return Response.json(result, { status: result.failed ? 503 : 200 })
  } catch {
    return new Response(null, { status: 503 })
  }
}
