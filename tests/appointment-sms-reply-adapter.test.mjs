import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const load = createCompiledModuleLoader(import.meta.url)
const smsTransport = load(readFileSync(new URL("../lib/booking-waitlist-sms.ts", import.meta.url), "utf8"),
  "booking-waitlist-sms.ts", { "server-only": {}, "@/lib/public-product-identity.js": {} })
const { controlledAppointmentSmsReplySecret, verifyControlledAppointmentSmsReply } = load(
  readFileSync(new URL("../lib/appointment-sms-reply-adapter.ts", import.meta.url), "utf8"),
  "appointment-sms-reply-adapter.ts", { "server-only": {}, "@/lib/booking-waitlist-sms": smsTransport },
)

const secret = "synthetic-key-for-local-adapter-tests"
const envelope = { eventId: "test-provider-event", from: "+12025550123", text: "CONFIRM 0123456789abcdef01234567" }

function environment(t) {
  const keys = ["NODE_ENV", "VERCEL_ENV", "ATMO_WAITLIST_SMS_TEST_URL", "ATMO_APPOINTMENT_SMS_REPLY_TEST_SECRET"]
  const original = keys.map((key) => [key, process.env[key]])
  t.after(() => {
    for (const [key, value] of original) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  process.env.NODE_ENV = "development"
  process.env.VERCEL_ENV = "development"
  process.env.ATMO_WAITLIST_SMS_TEST_URL = "http://127.0.0.1:31256/waitlist-sms"
  process.env.ATMO_APPOINTMENT_SMS_REPLY_TEST_SECRET = secret
}

function signedRequest(body, signed = body, timestamp = Math.floor(Date.now() / 1000)) {
  const signature = createHmac("sha256", secret).update(`appointment-sms-reply:v1:${timestamp}:`).update(signed).digest("hex")
  return new Request("http://127.0.0.1/api/appointments/notices/sms-reply", {
    method: "POST", body, headers: { "x-atmo-sms-timestamp": String(timestamp), "x-atmo-sms-signature": signature },
  })
}

test("the synthetic reply adapter only opens with its dedicated secret and a development loopback sink", (t) => {
  environment(t)
  assert.equal(controlledAppointmentSmsReplySecret(), secret)
  process.env.ATMO_APPOINTMENT_SMS_REPLY_TEST_SECRET = ""
  assert.equal(controlledAppointmentSmsReplySecret(), null)
  process.env.ATMO_APPOINTMENT_SMS_REPLY_TEST_SECRET = secret
  process.env.ATMO_WAITLIST_SMS_TEST_URL = "http://192.0.2.1:31256/waitlist-sms"
  assert.equal(controlledAppointmentSmsReplySecret(), null)
  process.env.ATMO_WAITLIST_SMS_TEST_URL = "http://127.0.0.1:31256/waitlist-sms"
  process.env.VERCEL_ENV = "preview"
  assert.equal(controlledAppointmentSmsReplySecret(), null)
  process.env.VERCEL_ENV = "development"
  process.env.NODE_ENV = "production"
  assert.equal(controlledAppointmentSmsReplySecret(), null)
})

test("the synthetic reply adapter accepts only fresh signatures for bounded fictional SMS envelopes", async (t) => {
  environment(t)
  const original = JSON.stringify(envelope)
  assert.deepEqual(await verifyControlledAppointmentSmsReply(signedRequest(original), secret), envelope)
  assert.equal(await verifyControlledAppointmentSmsReply(signedRequest(original + " ", original), secret), null)
  assert.equal(await verifyControlledAppointmentSmsReply(signedRequest(original, original, 1_780_000_000), secret), null)
  assert.equal(await verifyControlledAppointmentSmsReply(signedRequest(original + " ".repeat(1024)), secret), null)
  assert.equal(await verifyControlledAppointmentSmsReply(signedRequest("{"), secret), null)
  const untrustedSender = JSON.stringify({ ...envelope, from: "+12025550223" })
  assert.equal(await verifyControlledAppointmentSmsReply(signedRequest(untrustedSender), secret), null)
})
