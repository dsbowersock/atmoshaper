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

test("a verified SMS cancellation dispatches the committed waitlist release once and keeps the same reply", async (t) => {
  environment(t)
  const cancelledEventIds = ["synthetic-first-event", "synthetic-second-event"]
  const exports = []
  const afterResponse = []
  const releases = []
  const receipt = new Set()
  const expiresAt = new Date(Date.now() + 60_000)
  const appointmentId = "synthetic-appointment"
  const replyPath = "../lib/appointment-sms-replies.ts"
  const { applyAppointmentSmsReply } = load(readFileSync(new URL(replyPath, import.meta.url), "utf8"), replyPath, {
    "server-only": {},
    "@/lib/auth-env": {},
    "@/lib/client-booking-access": {},
    "@/lib/appointment-sms-reply-scope": {
      appointmentSmsReplyDigest: (kind, value) => `${kind}:${value}`,
      appointmentSmsReplyScope: () => ({ anchorId: appointmentId, expiresAt, phone: envelope.from, digest: "scope" }),
    },
    "@/lib/prisma": { prisma: { appointmentNoticeDelivery: { async findUnique() {
      return { deliveredAt: new Date(), smsReplyExpiresAt: expiresAt, smsReplyScope: "scope", kind: "CONFIRMATION",
        appointmentId, appointment: { id: appointmentId, practiceClient: { userId: "synthetic-account" } } }
    } } } },
    "@/lib/client-bookings": {
      getClientBooking: async () => ({ revision: "current" }),
      async updateClientBooking(_credential, revision, action, guard) {
        assert.equal(revision, "current")
        assert.equal(action, "cancel")
        const tx = { appointmentSmsReplyReceipt: { async createMany({ data }) {
          if (receipt.has(data.providerEventDigest)) return { count: 0 }
          receipt.add(data.providerEventDigest)
          return { count: 1 }
        } } }
        if (!await guard(tx, new Date(), [])) return { changed: false }
        return { changed: true, practiceSlug: "synthetic-practice", cancelledEventIds, waitlistReleaseEventId: "synthetic-release" }
      },
    },
  })
  const routePath = "../app/api/appointments/notices/sms-reply/route.ts"
  const { POST } = load(readFileSync(new URL(routePath, import.meta.url), "utf8"), routePath, {
    "next/cache": { revalidatePath() {} },
    "next/server": { after: (callback) => afterResponse.push(callback) },
    "@/lib/booking-waitlist-mail": { dispatchWaitlistCancellationReleases: async (ids) => releases.push(...ids) },
    "@/app/calendar/actions/revalidation": { revalidateCalendarRoutes() {} },
    "@/lib/appointment-sms-reply-adapter": { controlledAppointmentSmsReplySecret, verifyControlledAppointmentSmsReply },
    "@/lib/appointment-sms-replies": { applyAppointmentSmsReply },
    "@/lib/calendar-sync-service": { async pushCalendarEventToGoogleBestEffort(eventId) {
      assert.ok(receipt.has(`event:${envelope.eventId}`))
      exports.push(eventId)
      return { pushed: eventId !== cancelledEventIds[0] }
    } },
  })

  const cancellation = JSON.stringify({ ...envelope, text: "CANCEL 0123456789abcdef01234567" })
  const accepted = await POST(signedRequest(cancellation))
  assert.equal(accepted.status, 200)
  assert.deepEqual(await accepted.json(), { reply: "Booking cancelled." })
  const replay = await POST(signedRequest(cancellation))
  assert.equal(replay.status, 200)
  assert.deepEqual(await replay.json(), { reply: "This reply could not be applied. Open your booking link for available actions." })
  assert.deepEqual(exports, cancelledEventIds)
  assert.deepEqual(releases, [])
  for (const run of afterResponse) await run()
  assert.deepEqual(releases, ["synthetic-release"])
})

test("a verified arrival checks in the later appointment addressed by the SMS", async () => {
  const path = "../lib/appointment-sms-replies.ts"
  const earlierId = "first-appointment"
  const appointmentId = "texted-appointment"
  const expiresAt = new Date(Date.now() + 60_000)
  const writes = []
  const receipts = new Set()
  const { applyAppointmentSmsReply } = load(readFileSync(new URL(path, import.meta.url), "utf8"), path, {
    "server-only": {},
    "@/lib/auth-env": {},
    "@/lib/client-booking-access": {},
    "@/lib/appointment-sms-reply-scope": {
      appointmentSmsReplyDigest: (kind, value) => `${kind}:${value}`,
      appointmentSmsReplyScope: () => ({ anchorId: appointmentId, expiresAt, phone: envelope.from, digest: "scope" }),
    },
    "@/lib/prisma": { prisma: { appointmentNoticeDelivery: { async findUnique() {
      return { deliveredAt: new Date(), smsReplyExpiresAt: expiresAt, smsReplyScope: "scope", kind: "REMINDER",
        appointmentId, appointment: { id: appointmentId, practiceClient: { userId: "synthetic-account" } } }
    } } } },
    "@/lib/client-bookings": {
      getClientBooking: async () => ({ revision: "current", appointments: [{ id: earlierId }, { id: appointmentId }] }),
      async checkInClientBooking(credential, revision, target, guard) {
        assert.deepEqual(credential, { userId: "synthetic-account", appointmentId })
        assert.equal(revision, "current")
        const tx = { appointmentSmsReplyReceipt: { async createMany({ data }) {
          assert.equal(data.appointmentId, appointmentId)
          if (receipts.has(data.providerEventDigest)) return { count: 0 }
          receipts.add(data.providerEventDigest)
          return { count: 1 }
        } } }
        if (!await guard(tx, new Date(), [])) return { changed: false }
        writes.push(target)
        return { changed: true }
      },
    },
  })

  const reply = { ...envelope, text: "ARRIVED 0123456789abcdef01234567" }
  assert.equal((await applyAppointmentSmsReply({ ...reply, from: "+12025550223" })).changed, undefined)
  assert.deepEqual(await applyAppointmentSmsReply(reply), { response: { reply: "Your arrival was recorded." }, changed: true })
  assert.equal((await applyAppointmentSmsReply(reply)).changed, undefined)
  assert.deepEqual(writes, [appointmentId])
})
