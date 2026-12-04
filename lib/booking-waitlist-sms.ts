import "server-only"

import { PUBLIC_PRODUCT_IDENTITY } from "@/lib/public-product-identity.js"

const syntheticNumber = /^\+1[2-9]\d{2}55501\d{2}$/

/** Local QA takes a fixed-origin capture endpoint and accepts only reserved fictional numbers. */
function controlledWaitlistSmsEndpoint() {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV !== "development") return null
  const value = process.env.ATMO_WAITLIST_SMS_TEST_URL
  if (!value || !/^http:\/\/127\.0\.0\.1:\d{4,5}\/waitlist-sms$/.test(value)) return null
  try {
    return new URL(value)
  } catch {
    return null
  }
}

export function hasWaitlistSmsDelivery() {
  return controlledWaitlistSmsEndpoint() !== null
}

export function acceptsWaitlistSmsNumber(phone: string) {
  return hasWaitlistSmsDelivery() && syntheticNumber.test(phone)
}

/** Completion means the local capture accepted the notice. An ambiguous attempt stays fenced. */
export async function sendWaitlistOpeningSms(input: {
  noticeId: string
  phone: string
  openingUrl: string
  leaveUrl: string
  timed: boolean
}): Promise<"DELIVERED" | "NOT_ATTEMPTED" | "AMBIGUOUS"> {
  const message = `${PUBLIC_PRODUCT_IDENTITY.name}: A waitlist opening is ${input.timed ? "reserved for you" : "available"}. View the opening: ${input.openingUrl}\nLeave waitlist: ${input.leaveUrl}`
  return sendWaitlistSms(input.phone, message, `waitlist-opening:${input.noticeId}:sms`)
}

/** The withdrawal has an independent delivery identity and omits the staff reason. */
export async function sendWaitlistWithdrawalSms(noticeId: string, phone: string, leaveUrl: string) {
  const message = `${PUBLIC_PRODUCT_IDENTITY.name}: The appointment opening is no longer available. Your waitlist entry remains active.\nLeave waitlist: ${leaveUrl}`
  return sendWaitlistSms(phone, message, `waitlist-withdrawal:${noticeId}:sms`)
}

async function sendWaitlistSms(phone: string, message: string, idempotencyKey: string): Promise<"DELIVERED" | "NOT_ATTEMPTED" | "AMBIGUOUS"> {
  const endpoint = controlledWaitlistSmsEndpoint()
  if (!endpoint || !syntheticNumber.test(phone)) return "NOT_ATTEMPTED"
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": idempotencyKey },
      body: JSON.stringify({ to: phone, message }),
      redirect: "error",
      signal: AbortSignal.timeout(3_000),
    })
    return response.ok ? "DELIVERED" : "AMBIGUOUS"
  } catch {
    return "AMBIGUOUS"
  }
}
