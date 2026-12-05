import { createHmac, randomUUID } from "node:crypto"
import { expect, test, type APIRequestContext, type Locator } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"
import { startWaitlistSmsCapture } from "./waitlist-sms-capture"

test.use({ timezoneId: "UTC" })

/** Wait for React to own the radio before checking a server-rendered preference. */
async function chooseNoticeChannel(input: Locator) {
  await expect.poll(() => input.evaluate((node) =>
    Object.keys(node).some((property) => property.startsWith("__reactProps")),
  )).toBe(true)
  await input.check()
}

function signedReply(request: APIRequestContext, secret: string, text: string, from: string,
  eventId: string = randomUUID(), timestamp = Math.floor(Date.now() / 1000)) {
  const data = JSON.stringify({ eventId, from, text })
  const signature = createHmac("sha256", secret).update(`appointment-sms-reply:v1:${timestamp}:`).update(data).digest("hex")
  return request.post("/api/appointments/notices/sms-reply", {
    data, headers: { "content-type": "application/json", "x-atmo-sms-timestamp": String(timestamp), "x-atmo-sms-signature": signature },
  })
}

test("signed appointment SMS replies affect only the booking named by the delivered code", async ({ browser, page, baseURL }) => {
  const smsEndpoint = process.env.ATMO_WAITLIST_SMS_TEST_URL
  const sweepSecret = process.env.ATMO_APPOINTMENT_NOTICE_SWEEP_SECRET
  const replySecret = process.env.ATMO_APPOINTMENT_SMS_REPLY_TEST_SECRET
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !smsEndpoint || !sweepSecret || !replySecret,
    "Requires disposable PostgreSQL and controlled local SMS delivery and reply adapters.")
  if (!baseURL || !smsEndpoint || !sweepSecret || !replySecret) throw new Error("Missing the appointment SMS fixture.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const practiceId = `replies-${run}`
  const user = (role: string) => ({
    id: `replies-${role}-${run}`, name: `Synthetic SMS ${role}`, email: `replies-${role}-${run}@example.invalid`, authSessionVersion: 0,
  })
  const owner = user("owner")
  const buyer = user("buyer")
  const phone = "+12025550123"
  const resources: { close(): Promise<unknown> }[] = []
  await withBrowserFixtureCleanup(async () => {
    const sms = await startWaitlistSmsCapture(smsEndpoint)
    resources.push(sms)
    async function openPage() {
      const context = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
      resources.push(context)
      return context.newPage()
    }
    const account = await openPage()
    const guest = await openPage()
    await prisma.$transaction([
      ...[owner, buyer].map((identity) => prisma.user.create({ data: {
        ...identity, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic SMS practice", timezone: "UTC",
        bookingPolicy: { create: { enabled: true, approvalMode: "AUTO_CONFIRM", confirmationDelayMinutes: 0 } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
      } }),
    ])
    const client = await prisma.practiceClient.create({ data: { practiceId, userId: buyer.id, displayName: "SMS account client" } })
    const guestClient = await prisma.practiceClient.create({ data: { practiceId, displayName: "SMS guest client" } })
    const service = await prisma.serviceType.create({ data: { practiceId, name: "Synthetic reply service", durationMinutes: 30 } })
    const now = Date.now()
    async function visit(title: string, offset: number, practiceClientId = client.id) {
      const startsAt = new Date(now + offset * 60_000)
      const endsAt = new Date(+startsAt + 30 * 60_000)
      const event = await prisma.calendarEvent.create({ data: {
        practiceId, title, kind: "APPOINTMENT", status: "CONFIRMED", visibility: "PRACTICE", blocksAvailability: true,
        ownerUserId: owner.id, startsAt, endsAt, timezone: "UTC",
      } })
      return prisma.appointment.create({ data: {
        practiceId, therapistId: owner.id, eventId: event.id, practiceClientId,
        serviceTypeId: service.id, serviceName: title, status: "CONFIRMED", startsAt, endsAt,
        noticeChannel: "SMS", noticeSmsPhone: phone, noticePreferenceAt: new Date(now), noticeConfirmedAt: new Date(now),
      } })
    }
    const first = await visit("SMS reply appointment", 12)
    const second = await visit("Other SMS reply appointment", 80)
    const guestVisit = await visit("SMS guest reply appointment", 140, guestClient.id)
    const movedVisit = await visit("Moved SMS reply appointment", 200)
    const expiredVisit = await visit("Expired SMS reply appointment", 260)
    await Promise.all([
      installSignedInSessionCookie(page.context(), baseURL, owner),
      installSignedInSessionCookie(account.context(), baseURL, buyer),
    ])
    const sweep = await page.request.post("/api/appointments/notices/deliver", {
      headers: { authorization: "Bearer " + sweepSecret },
    })
    expect(sweep.status()).toBe(200)
    function deliveredCode(appointmentId: string) {
      const notice = sms.texts.find(({ message }) => message.includes(`appointment=${appointmentId}`)
        || message.includes(`/book/manage/guest#${appointmentId}.`))
      expect(notice?.to).toBe(phone)
      const code = notice?.message.match(/CONFIRM ([a-f0-9]{24})/)?.[1]
      expect(code).toBeTruthy()
      return code!
    }
    const firstCode = deliveredCode(first.id)
    const secondCode = deliveredCode(second.id)
    const guestCode = deliveredCode(guestVisit.id)
    const movedCode = deliveredCode(movedVisit.id)
    const expiredCode = deliveredCode(expiredVisit.id)
    expect(new Set([firstCode, secondCode, guestCode, movedCode, expiredCode]).size).toBe(5)
    const providerRetry = randomUUID()
    const noAction = { reply: "This reply could not be applied. Open your booking link for available actions." }
    async function reply(text: string, from = phone, eventId?: string) {
      const response = await signedReply(page.request, replySecret!, text, from, eventId)
      expect(response.status()).toBe(200)
      expect(response.headers()["cache-control"]).toBe("no-store")
      return response.json()
    }
    expect((await signedReply(page.request, "wrong-synthetic-secret-for-the-signed-reply", `CONFIRM ${firstCode}`, phone)).status()).toBe(401)
    expect((await signedReply(page.request, replySecret, `CONFIRM ${firstCode}`, phone, undefined,
      Math.floor(Date.now() / 1000) - 600)).status()).toBe(401)
    expect(await reply("CONFIRM")).toEqual(noAction)
    expect(await reply(`YES ${firstCode}`)).toEqual(noAction)
    expect(await reply("CONFIRM ffffffffffffffffffffffff")).toEqual(noAction)
    expect(await reply(`CONFIRM ${firstCode}`, "+12025550124")).toEqual(noAction)
    expect(await reply(`ARRIVED ${secondCode}`)).toEqual(noAction)

    const confirms = await Promise.all([reply(`CONFIRM ${firstCode}`, phone, providerRetry),
      reply(`confirm ${firstCode.toUpperCase()}`, phone, providerRetry)])
    expect(confirms).toEqual(expect.arrayContaining([{ reply: "Attendance confirmed." }, noAction]))
    expect(await reply(`CONFIRM ${firstCode}`)).toEqual(noAction)
    expect(await reply(`CANCEL ${secondCode}`, phone, providerRetry)).toEqual(noAction)
    await account.goto(`/calendar/my-bookings?appointment=${second.id}`)
    await expect(account.getByRole("button", { name: "Confirm attendance" })).toBeVisible()
    const secondBooking = account.locator("main:visible")
    const expectSecondConfirmed = async () => {
      const current = await prisma.appointment.findUniqueOrThrow({ where: { id: second.id }, select: { status: true } })
      expect(current.status).toBe("CONFIRMED")
    }
    const savePreferences = secondBooking.getByRole("button", { name: "Save message preferences" })
    await chooseNoticeChannel(secondBooking.getByRole("radio", { name: "No messages" }))
    await savePreferences.click()
    await expect(secondBooking.getByText("Your message preferences were saved.")).toBeVisible()
    expect(await reply(`CANCEL ${secondCode}`)).toEqual(noAction)
    await expectSecondConfirmed()
    await account.reload()
    await expect(secondBooking.getByRole("radio", { name: "No messages" })).toBeChecked()
    const smsRadio = secondBooking.getByRole("radio", { name: "Text messages (SMS)" })
    await chooseNoticeChannel(smsRadio)
    await secondBooking.getByLabel("Text message phone number").fill(phone)
    await secondBooking.getByRole("checkbox", { name: /I agree to receive booking/ }).check()
    const consentSaved = account.waitForResponse((response) => response.request().method() === "POST"
      && response.url().includes(`appointment=${second.id}`))
    await savePreferences.click()
    expect((await consentSaved).ok()).toBeTruthy()
    await expect(secondBooking.getByText("Your message preferences were saved.")).toBeVisible()
    await account.reload()
    await expect(smsRadio).toBeChecked()
    expect(await reply(`CANCEL ${secondCode}`)).toEqual(noAction)
    await expectSecondConfirmed()

    // Model a provider move and an expired reply window without waiting for a real appointment.
    await prisma.calendarEvent.update({ where: { id: movedVisit.eventId }, data: { endsAt: new Date(+movedVisit.endsAt + 60_000) } })
    await prisma.appointmentNoticeDelivery.updateMany({
      where: { appointmentId: expiredVisit.id }, data: { smsReplyExpiresAt: new Date(now - 60_000) },
    })
    expect(await reply(`CANCEL ${movedCode}`)).toEqual(noAction)
    expect(await reply(`CONFIRM ${expiredCode}`)).toEqual(noAction)

    expect(await reply(`ARRIVED ${firstCode}`)).toEqual({ reply: "Your arrival was recorded." })
    expect(await reply(`ARRIVED ${firstCode}`)).toEqual(noAction)
    await account.goto(`/calendar/my-bookings?appointment=${first.id}`)
    await expect(account.locator("main:visible").getByText("Checked in", { exact: true })).toBeVisible()
    await page.goto(`/calendar?practice=${practiceId}&date=${first.startsAt.toISOString().slice(0, 10)}`)
    const firstEntry = page.getByRole("button", { name: "Appointment progress for SMS reply appointment", exact: true })
    await expect(firstEntry.getByText("Client confirmed attendance", { exact: true })).toBeVisible()
    await expect(firstEntry.getByText("Checked in", { exact: true })).toBeVisible()

    const move = await reply(`RESCHEDULE ${guestCode}`)
    expect(move).toEqual({ reply: "Open your booking to review rescheduling options.",
      url: expect.stringContaining(`/book/manage/guest#${guestVisit.id}.`) })
    await guest.goto(move.url)
    const guestBooking = guest.getByRole("main")
    await expect(guestBooking.getByText("SMS guest reply appointment", { exact: true })).toBeVisible()
    await expect(guestBooking.getByRole("link", { name: "Reschedule booking" })).toBeVisible()
    await expect(guestBooking.getByRole("button", { name: "Cancel booking" })).toBeVisible()
    expect(await reply(`CANCEL ${guestCode}`)).toEqual({ reply: "Booking cancelled." })
    expect(await reply(`CANCEL ${guestCode}`)).toEqual(noAction)
    await guest.reload()
    await expect(guestBooking.getByRole("button", { name: "Cancel booking" })).toHaveCount(0)
    await expect(guestBooking.getByText("Cancelled", { exact: true })).toBeVisible()
  }, () => resources, async () => {
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    const userIds = [owner.id, buyer.id]
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })
})
