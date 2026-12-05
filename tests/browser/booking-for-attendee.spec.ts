import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type BrowserContext, type Page } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("staff approve ordinary guest and dependent bookings before scoped notices and attendance are available", async ({ page, browser, baseURL }) => {
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  const secret = process.env.ATMO_APPOINTMENT_NOTICE_SWEEP_SECRET
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox || !secret,
    "Requires disposable PostgreSQL and the loopback SMTP fixture.")
  if (!baseURL || !mailbox || !secret) throw new Error("Missing the attendee booking fixture.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const practiceId = `attendee-practice-${run}`
  const owner = { id: `staff-${run}`, name: "Synthetic Provider", email: `staff-${run}@example.invalid`, authSessionVersion: 0 }
  const buyer = { id: `purchaser-${run}`, name: "Synthetic Purchaser", email: `purchaser-${run}@example.invalid`, authSessionVersion: 0 }
  const guest = { id: `attending-${run}`, name: "Guest Account Name", email: `attending-${run}@example.invalid`, authSessionVersion: 0 }
  const users = [owner, buyer, guest]
  const guestName = "Avery Guest"
  const childName = "Riley Dependent"
  const start = new Date(Date.now() + 86_400_000)
  start.setUTCHours(15, 0, 0, 0)
  const day = start.toISOString().slice(0, 10)
  const bookingPath = `/book/${practiceId}`
  const policyPath = `/calendar/booking?practice=${practiceId}`
  const requestsPath = `/calendar/requests?practice=${practiceId}`
  const isMobile = test.info().project.name === "mobile-chromium"
  const contexts: BrowserContext[] = []

  async function chooseTime(target: Page, time: RegExp, withAddOn = false) {
    await target.goto(bookingPath)
    const serviceChoice = target.getByRole("button", { name: /Synthetic attendee service/ })
    await expect(async () => {
      if (await serviceChoice.getAttribute("aria-pressed") !== "true") await serviceChoice.click()
      await expect(serviceChoice).toHaveAttribute("aria-pressed", "true", { timeout: 500 })
    }).toPass({ timeout: 8000 })
    if (withAddOn) await target.getByRole("button", { name: /Synthetic attendee add-on.*Extra time/ }).click()
    await target.getByRole("button", { name: "Continue", exact: true }).click()
    await target.getByRole("button", { name: "Choose time", exact: true }).click()
    const bookingDay = target.locator(`[data-public-booking-day="${day}"]`)
    const datePicker = target.getByRole("button", { name: "Choose availability date" })
    await expect(datePicker).toBeVisible()
    if (!(await bookingDay.isVisible())) {
      await datePicker.click()
      await target.locator(`[role="gridcell"][data-day="${day}"] button`).click()
    }
    await expect(bookingDay).toBeVisible()
    await target.getByRole("button", { name: time }).click()
  }

  async function notices() {
    const lines = (await readFile(mailbox!, "utf8")).trim().split("\n").filter(Boolean)
    return lines.map((line) => JSON.parse(line) as { recipient: string; data: string })
      .filter(({ recipient }) => recipient === guest.email || recipient === buyer.email)
  }

  const sweep = () => page.request.post("/api/appointments/notices/deliver", {
    headers: { authorization: "Bearer " + secret },
  })

  async function confirmRequest(service: string, remaining: number) {
    const request = page.locator("div").filter({ hasText: service }).filter({
      has: page.getByRole("button", { name: "Confirm", exact: true }),
    }).last()
    await request.getByRole("button", { name: "Confirm", exact: true }).click()
    await expect(page.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(remaining)
  }

  await withBrowserFixtureCleanup(async () => {
    async function openPage() {
      const context = await browser.newContext({
        viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC", isMobile, hasTouch: isMobile,
      })
      contexts.push(context)
      return context.newPage()
    }
    const purchaserPage = await openPage()
    const guestPage = await openPage()
    const guestBookingUnavailable = guestPage.locator("main:visible").getByText("This booking is unavailable", { exact: true })
    await prisma.$transaction([
      ...users.map((user) => prisma.user.create({ data: { ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic attendee practice", timezone: "UTC",
        publicLocationLabel: "Synthetic Office",
        bookingPolicy: { create: { approvalMode: "MANUAL", confirmationDelayMinutes: 0, reminderLeadMinutes: 2880 } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: start.getUTCDay(), startMinute: 15 * 60,
          endMinute: 17 * 60, timezone: "UTC" } },
        serviceTypes: { create: [
          { name: "Synthetic attendee service", durationMinutes: 30,
            variants: { create: { name: "Synthetic attendee visit", durationMinutes: 30, priceCents: 6500 } } },
          { name: "Synthetic attendee add-on", durationMinutes: 15, bookingRole: "ADD_ON",
            variants: { create: { name: "Extra time", durationMinutes: 15 } } },
        ] },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-attendee-sub-${run}`, stripeCustomerId: `synthetic-attendee-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } }),
    ])
    await installSignedInSessionCookie(page.context(), baseURL, owner)
    await installSignedInSessionCookie(contexts[0], baseURL, buyer)
    await installSignedInSessionCookie(contexts[1], baseURL, guest)

    await page.goto(policyPath)
    const permission = page.getByRole("checkbox", { name: "Allow booking for guests and dependents" })
    await expect(permission).not.toBeChecked({ timeout: 10_000 })
    await permission.check()
    const saved = page.waitForResponse((response) => response.url().endsWith(policyPath) && response.request().method() === "POST")
    await page.getByRole("button", { name: "Save booking policy", exact: true }).click()
    expect((await saved).ok()).toBeTruthy()
    await expect(permission).toBeChecked()

    await chooseTime(purchaserPage, /^3:00\sPM–3:45\sPM$/, true)
    await purchaserPage.getByRole("radio", { name: "A guest" }).check()
    await purchaserPage.getByLabel("Attendee name").fill(guestName)
    await purchaserPage.getByLabel("Attendee email").fill(guest.email)
    await purchaserPage.getByRole("checkbox", { name: /permission to book/ }).check()
    await purchaserPage.getByRole("button", { name: "Request selected time" }).click()
    const receipt = purchaserPage.locator("main:visible").getByRole("link", { name: "Manage booking" })
    await expect(receipt).toBeVisible()
    const managementPath = (await receipt.getAttribute("href"))!
    await purchaserPage.goto(managementPath)
    await expect(purchaserPage.getByText(`For ${guestName}`, { exact: true }).first()).toBeVisible()
    await expect(purchaserPage.getByRole("button", { name: "Cancel booking" })).toBeVisible()
    await expect(purchaserPage.getByRole("button", { name: "Save message preferences" })).toHaveCount(0)

    await guestPage.goto(managementPath)
    await expect(guestBookingUnavailable).toBeVisible()
    await guestPage.goto("/calendar/appointment-payments")
    await expect(guestPage.getByText(/Synthetic attendee (service|practice)/)).toHaveCount(0)

    await chooseTime(purchaserPage, /^3:45\sPM–4:15\sPM$/)
    await expect(purchaserPage.getByRole("button", { name: /^3:00\sPM–3:30\sPM$/ })).toHaveCount(0)
    await purchaserPage.getByRole("radio", { name: "My dependent" }).check()
    await purchaserPage.getByLabel("Attendee name").fill(childName)
    await expect(purchaserPage.getByLabel("Attendee email")).toHaveCount(0)
    await purchaserPage.getByRole("checkbox", { name: /permission to book/ }).check()
    await purchaserPage.getByRole("radio", { name: "Email messages" }).check()
    await purchaserPage.getByRole("button", { name: "Request selected time" }).click()
    await expect(receipt).toBeVisible()
    const dependentPath = (await receipt.getAttribute("href"))!
    await guestPage.goto(dependentPath)
    await expect(guestBookingUnavailable).toBeVisible()

    await page.goto(`/calendar?practice=${practiceId}&date=${day}`)
    await expect(page.getByText(guestName, { exact: true }).first()).toBeVisible()
    await expect(page.getByText(childName, { exact: true }).first()).toBeVisible()
    await expect(page.getByText(buyer.name, { exact: true })).toHaveCount(0)

    await page.goto(requestsPath)
    await expect(page.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(3)
    expect((await sweep()).ok()).toBeTruthy()
    expect(await notices()).toHaveLength(0)

    // The main service is independently reviewable, but its notices wait for the full itinerary.
    await page.getByRole("button", { name: "Confirm", exact: true }).first().click()
    await expect(page.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(2)
    expect((await sweep()).ok()).toBeTruthy()
    expect(await notices()).toHaveLength(0)
    await confirmRequest("Synthetic attendee add-on", 1)
    await confirmRequest("Synthetic attendee service", 0)

    const responses = await Promise.all([sweep(), sweep()])
    expect(responses.every((response) => response.ok())).toBeTruthy()
    const delivered = await notices()
    for (const [recipient, subject] of [[guest.email, "visit"], [buyer.email, "booking"]]) {
      const messages = delivered.filter((message) => message.recipient === recipient)
      expect(messages).toHaveLength(2)
      expect(messages.some(({ data }) => data.includes(`Your ${subject} is confirmed.`))).toBeTruthy()
      expect(messages.some(({ data }) => data.includes(`This is a reminder about your ${subject}.`))).toBeTruthy()
    }
    expect((await sweep()).ok()).toBeTruthy()
    expect(await notices()).toHaveLength(4)
    const attendanceHref = /https?:\/\/\S+\/book\/attendance#[\w.-]+/
    const guestNotices = delivered.filter(({ recipient }) => recipient === guest.email)
    for (const { data } of guestNotices) {
      expect(data).toMatch(attendanceHref)
      expect(data).not.toContain("/calendar/my-bookings")
      expect(data).not.toContain(buyer.email)
    }
    for (const { data } of delivered.filter(({ recipient }) => recipient === buyer.email)) {
      expect(data).toContain(dependentPath)
      expect(data).not.toContain(guest.email)
    }
    const confirmation = guestNotices.find(({ data }) => data.includes("Your visit is confirmed."))
    const attendanceLink = confirmation?.data.match(attendanceHref)?.[0]
    expect(attendanceLink).toBeTruthy()
    await guestPage.context().clearCookies()
    await guestPage.goto(attendanceLink!)
    await expect(guestPage.getByRole("heading", { name: "Appointment attendance" })).toBeVisible()
    await expect(guestPage.getByText("Synthetic attendee service", { exact: true })).toBeVisible()
    await expect(guestPage.getByText("Synthetic attendee add-on", { exact: true })).toBeVisible()
    await expect(guestPage.getByText("Synthetic Office", { exact: true })).toBeVisible()
    await expect(guestPage.getByText(/65\.00|payment|refund|Purchaser|Riley Dependent/i)).toHaveCount(0)
    for (const role of ["button", "link"] as const) {
      await expect(guestPage.getByRole(role, { name: /cancel|reschedule/i })).toHaveCount(0)
    }

    await guestPage.goto("/book/manage/guest" + new URL(attendanceLink!).hash)
    await expect(guestPage.getByText("This booking link is unavailable")).toBeVisible()

    await purchaserPage.goto(managementPath)
    await purchaserPage.getByRole("button", { name: "Cancel booking", exact: true }).click()
    await purchaserPage.getByRole("button", { name: "Yes, cancel booking" }).click()
    await expect(purchaserPage.getByText("Your booking was cancelled.", { exact: true })).toBeVisible()
    await guestPage.goto(attendanceLink!)
    await expect(guestPage.getByText("This attendance link is unavailable")).toBeVisible()
  }, () => contexts, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    const userIds = users.map(({ id }) => id)
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })
})
