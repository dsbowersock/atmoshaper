import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"
import { startWaitlistSmsCapture } from "./waitlist-sms-capture"

test("practice timing and client consent control scoped appointment notices", async ({ page, browser, baseURL }) => {
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  const smsEndpoint = process.env.ATMO_WAITLIST_SMS_TEST_URL
  const secret = process.env.ATMO_APPOINTMENT_NOTICE_SWEEP_SECRET
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox || !smsEndpoint || !secret,
    "Requires disposable PostgreSQL and controlled local message delivery.")
  if (!baseURL || !mailbox || !smsEndpoint || !secret) throw new Error("Missing the appointment notice fixture.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const practiceId = `notice-practice-${run}`
  const guestEmail = `notice-guest-${run}@example.invalid`
  const users = ["owner", "buyer"].map((label) => ({
    id: `notice-${label}-${run}`, name: `Synthetic notice ${label}`, email: `notice-${label}-${run}@example.invalid`,
    authSessionVersion: 0,
  }))
  const [owner, buyer] = users
  const start = new Date(Date.now() + 86_400_000)
  start.setUTCHours(15, 0, 0, 0)
  const dateKey = start.toISOString().slice(0, 10)
  const calendarPath = `/calendar?practice=${practiceId}&date=${dateKey}`
  const policyPath = `/calendar/booking?practice=${practiceId}`
  const bookingPath = `/book/${practiceId}`
  const phone = "+12025550123"
  const resources: { close(): Promise<unknown> }[] = []

  async function messages() {
    const lines = (await readFile(mailbox!, "utf8")).trim().split("\n").filter(Boolean)
    return lines.map((line) => JSON.parse(line) as { recipient: string; data: string })
      .filter(({ recipient }) => recipient === guestEmail)
  }

  async function sweep() {
    const response = await page.request.post("/api/appointments/notices/deliver", {
      headers: { authorization: "Bearer " + secret },
    })
    expect(response.status()).toBe(200)
    return response.json()
  }

  async function saveTiming(confirmation: string, reminder: string) {
    await page.goto(policyPath)
    await page.getByLabel("Confirmation delay (minutes)").fill(confirmation)
    await page.getByLabel("Reminder before arrival (minutes)").fill(reminder)
    const saved = page.waitForResponse((response) => response.url().endsWith(policyPath) && response.request().method() === "POST")
    await page.getByRole("button", { name: "Save booking policy", exact: true }).click()
    expect((await saved).ok()).toBeTruthy()
    await page.reload()
    await expect(page.getByLabel("Confirmation delay (minutes)")).toHaveValue(confirmation)
    await expect(page.getByLabel("Reminder before arrival (minutes)")).toHaveValue(reminder)
  }

  async function chooseTime(target: Page, time: RegExp, asGuest: boolean) {
    await target.goto(bookingPath)
    await target.getByRole("button", { name: /Synthetic notice service/ }).click()
    await target.getByRole("button", { name: "Continue", exact: true }).click()
    if (asGuest) {
      await target.getByLabel("Name", { exact: true }).fill("Synthetic guest")
      await target.getByLabel("Email", { exact: true }).fill(guestEmail)
      await target.getByLabel("Phone", { exact: true }).fill("202-555-0100")
    }
    await target.getByRole("button", { name: "Choose time", exact: true }).click()
    const day = target.locator(`[data-public-booking-day="${dateKey}"]`)
    const next = target.getByRole("button", { name: "Next available dates" })
    await expect(next).toBeVisible()
    for (let index = 0; index < 7 && !(await day.isVisible()); index += 1) await next.click()
    await expect(day).toBeVisible()
    await target.getByRole("button", { name: time }).click()
  }

  await withBrowserFixtureCleanup(async () => {
    const sms = await startWaitlistSmsCapture(smsEndpoint)
    resources.push(sms)
    async function openPage() {
      const context = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
      resources.push(context)
      return context.newPage()
    }
    const guest = await openPage()
    const account = await openPage()
    const opened = await openPage()
    await prisma.$transaction([
      ...users.map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic notice practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM" } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: start.getUTCDay(), startMinute: 15 * 60,
          endMinute: 17 * 60, timezone: "UTC" } },
        serviceTypes: { create: { name: "Synthetic notice service", durationMinutes: 30,
          variants: { create: { name: "Synthetic notice visit", durationMinutes: 30, priceCents: 6500 } } } },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-notice-sub-${run}`, stripeCustomerId: `synthetic-notice-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } }),
    ])
    await installSignedInSessionCookie(page.context(), baseURL, owner)
    await installSignedInSessionCookie(account.context(), baseURL, buyer)
    await saveTiming("10", "1")
    await chooseTime(guest, /^3:00\sPM–3:30\sPM$/, true)
    await guest.getByRole("radio", { name: "Email messages" }).check()
    await guest.getByRole("button", { name: "Book selected time" }).click()
    await expect(guest.getByRole("link", { name: "Manage booking" })).toBeVisible()
    expect((await page.request.post("/api/appointments/notices/deliver")).status()).toBe(401)
    expect((await sweep()).delivered).toBe(0)
    expect(await messages()).toHaveLength(0)

    // Advance the confirmation clock in the disposable fixture without moving the booked slot.
    await prisma.appointment.updateMany({
      where: { practiceId }, data: { noticeConfirmedAt: new Date(Date.now() - 11 * 60_000) },
    })
    await Promise.all([sweep(), sweep()])
    const first = await messages()
    expect(first).toHaveLength(1)
    expect(first[0].data).toContain("Your booking is confirmed.")
    expect(first[0].data).not.toMatch(/Synthetic notice service|Synthetic notice practice|\$65|3:00/)
    const guestLink = first[0].data.match(/https?:\/\/\S+\/book\/manage\/guest#[\w.-]+/)?.[0]
    expect(guestLink).toBeTruthy()
    await opened.goto(guestLink!)
    await expect(opened.getByRole("link", { name: "Reschedule booking" })).toBeVisible()
    await opened.getByRole("button", { name: "Confirm attendance" }).click()
    await expect(opened.getByText("Your confirmation was saved.")).toBeVisible()
    await page.goto(calendarPath)
    await expect(page.getByText("Client confirmed attendance")).toBeVisible()

    await saveTiming("0", "1")
    await chooseTime(account, /^4:00\sPM–4:30\sPM$/, false)
    await account.getByRole("radio", { name: "Text messages (SMS)" }).check()
    await account.getByLabel("Text message phone number").fill(phone)
    expect(await account.getByRole("checkbox", { name: /I agree to receive booking/ }).isChecked()).toBe(false)
    await account.getByRole("checkbox", { name: /I agree to receive booking/ }).check()
    await account.getByRole("button", { name: "Book selected time" }).click()
    await expect(account.getByRole("link", { name: "Manage booking" })).toBeVisible()
    await Promise.all([sweep(), sweep()])
    expect(sms.texts).toHaveLength(1)
    expect(sms.texts[0]).toMatchObject({ to: phone, message: expect.stringContaining("Your booking is confirmed.") })
    expect(sms.texts[0].message).not.toMatch(/Synthetic notice (service|practice)|\$65|4:00/)
    const accountLink = sms.texts[0].message.match(/https?:\/\/\S+\/calendar\/my-bookings\?appointment=[\w-]+/)?.[0]
    expect(accountLink).toBeTruthy()
    await page.goto(accountLink!)
    await expect(page.locator("main:visible").getByText("This booking is unavailable")).toBeVisible()
    // A later item now starts before the original anchor. Calendar still displays
    // the earlier item first, and withdrawal must apply to the whole booking.
    const anchor = await prisma.appointment.findFirstOrThrow({
      where: { practiceId, practiceClient: { userId: buyer.id }, bookingGroupOrder: 0 },
    })
    const earlierStart = new Date(+anchor.startsAt - 20 * 60_000)
    const earlierEnd = new Date(+earlierStart + 10 * 60_000)
    const event = await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: owner.id, kind: "APPOINTMENT", title: "Synthetic earlier item",
      startsAt: earlierStart, endsAt: earlierEnd, timezone: "UTC", status: "CONFIRMED",
      blocksAvailability: true, visibility: "PRACTICE",
    } })
    await prisma.appointment.create({ data: {
      practiceId, eventId: event.id, therapistId: anchor.therapistId, practiceClientId: anchor.practiceClientId,
      serviceTypeId: anchor.serviceTypeId, bookingGroupId: anchor.bookingGroupId, bookingGroupOrder: 1,
      startsAt: earlierStart, endsAt: earlierEnd, status: "CONFIRMED",
    } })
    await account.goto(accountLink!)
    await expect(account.getByRole("radio", { name: "Text messages (SMS)" })).toBeChecked()
    await account.getByRole("radio", { name: "No messages" }).check()
    await account.getByRole("button", { name: "Save message preferences" }).click()
    await expect(account.getByText("Your message preferences were saved.")).toBeVisible()

    await saveTiming("0", "2880")
    await Promise.all([sweep(), sweep()])
    const final = await messages()
    expect(final).toHaveLength(2)
    expect(final[1].data).toContain("This is a reminder about your booking.")
    expect(sms.texts).toHaveLength(1)
    await sweep()
    expect(await messages()).toHaveLength(2)
    expect(sms.texts).toHaveLength(1)
  }, () => resources, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    const userIds = users.map(({ id }) => id)
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })
})
