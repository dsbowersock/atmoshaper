import "server-only"

import { createHmac, timingSafeEqual } from "node:crypto"
import { acceptsWaitlistSmsNumber, hasWaitlistSmsDelivery } from "@/lib/booking-waitlist-sms"

const signedBodyBytes = 1024
const clockToleranceSeconds = 5 * 60

/** Enable this synthetic adapter only alongside the existing development-only SMS sink. */
export function controlledAppointmentSmsReplySecret() {
  const secret = process.env.ATMO_APPOINTMENT_SMS_REPLY_TEST_SECRET
  return hasWaitlistSmsDelivery() && secret && secret.length >= 32 ? secret : null
}

async function readSignedBody(request: Request) {
  if (!request.body) return null
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return Buffer.concat(chunks, size)
      size += value.byteLength
      if (size > signedBodyBytes) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
}

type VerifiedAppointmentSmsReply = { eventId: string; from: string; text: string }

/** Verify the original signed bytes and timestamp before interpreting provider-supplied fields. */
export async function verifyControlledAppointmentSmsReply(request: Request, secret: string): Promise<VerifiedAppointmentSmsReply | null> {
  const timestamp = request.headers.get("x-atmo-sms-timestamp") ?? ""
  const signature = request.headers.get("x-atmo-sms-signature") ?? ""
  if (!/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(signature)
    || Math.abs(Date.now() / 1000 - Number(timestamp)) > clockToleranceSeconds) return null

  const body = await readSignedBody(request)
  if (!body) return null
  const expected = createHmac("sha256", secret).update(`appointment-sms-reply:v1:${timestamp}:`).update(body).digest()
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return null

  try {
    const input = JSON.parse(body.toString("utf8"))
    if (typeof input?.eventId !== "string" || !/^[\w-]{1,96}$/.test(input.eventId)
      || typeof input.from !== "string" || !acceptsWaitlistSmsNumber(input.from)
      || typeof input.text !== "string" || input.text.length > 160) return null
    return { eventId: input.eventId, from: input.from, text: input.text }
  } catch {
    return null
  }
}
