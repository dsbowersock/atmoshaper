import { randomUUID } from "node:crypto"
import { expect, test, type BrowserContext, type Page } from "@playwright/test"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("staff choose whether to release a room and public times respect both rooms and the therapist", async ({ page, browser, baseURL }, testInfo) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Room move Browser-QA requires a base URL.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const practiceId = `room-move-${run}`
  const days = [2, 3].map((offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10))
  const dateTime = (date: string, time: string) => new Date(`${date}T${time}:00Z`)
  const roomIds = [`start-${run}`, `finish-${run}`]
  const providerIds = ["phased", "first", "second"].map((role) => `${role}-provider-${run}`)
  const services = ["Move and release", "Move and retain", "First room visit", "Second room visit", "Therapist visit", "Rival room visit"].map((name, index) => ({
    id: `room-move-service-${index}-${run}`, variantId: `room-move-variant-${index}-${run}`, name,
  }))
  const providerFor = [0, 0, 1, 2, 0, 2]
  const isMobile = testInfo.project.name === "mobile-chromium"
  const guests: BrowserContext[] = []

  async function chooseTime(visitor: Page, index: number, date: string, slot: RegExp) {
    await visitor.goto(`/book/${practiceId}`)
    await visitor.getByRole("button", { name: new RegExp(services[index].name) }).click()
    await visitor.getByRole("button", { name: "Continue", exact: true }).click()
    await visitor.getByLabel("Name", { exact: true }).fill(`Synthetic room move client ${index}`)
    await visitor.getByLabel("Email", { exact: true }).fill(`room-move-client-${index}-${run}@example.invalid`)
    await visitor.getByLabel("Phone", { exact: true }).fill("202-555-0100")
    await visitor.getByRole("button", { name: "Choose time", exact: true }).click()
    const column = visitor.locator(`[data-public-booking-day="${date}"]`)
    await expect(visitor.getByRole("button", { name: "Choose availability date" })).toBeVisible()
    if (!(await column.isVisible())) {
      await visitor.getByRole("button", { name: "Choose availability date" }).click()
      await visitor.locator(`[role="gridcell"][data-day="${date}"] button`).click()
    }
    await visitor.locator(`[data-public-booking-times="${date}"]`).getByRole("button", { name: slot }).click()
  }

  async function times(visitor: Page, index: number) {
    const response = await visitor.request.post(`/api/book/${practiceId}/sequence-options`, {
      data: { primaryServiceVariantId: services[index].variantId, requestedPressureLevel: 3 },
    })
    expect(response.ok()).toBe(true)
    const result = await response.json() as { options: { startsAt: string }[] }
    expect(JSON.stringify(result)).not.toContain("resourceBookings")
    return result.options.map(({ startsAt }) => startsAt)
  }

  await withBrowserFixtureCleanup(async () => {
    for (const index of [0, 1, 2, 3]) {
      guests.push(await browser.newContext({
        baseURL, viewport: page.viewportSize(), isMobile, hasTouch: isMobile, locale: "en-US", timezoneId: "UTC",
        extraHTTPHeaders: { "x-forwarded-for": `192.0.2.${index + 30}` },
      }))
    }
    const visitors = await Promise.all(guests.map((guest) => guest.newPage()))
    await prisma.$transaction(async (tx) => {
      for (const [index, id] of providerIds.entries()) await tx.user.create({ data: {
        id, email: `${id}@example.invalid`, name: `Synthetic therapist ${index}`, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })
      await tx.membershipSubscription.create({ data: {
        userId: providerIds[0], stripeSubscriptionId: `synthetic-room-move-sub-${run}`, stripeCustomerId: `synthetic-room-move-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } })
      await tx.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic room move practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM", enabled: true, maxAdvanceDays: 6 } },
        memberships: { create: providerIds.map((userId, index) => ({ userId, role: index === 0 ? "OWNER" : "THERAPIST" })) },
        availabilityRules: { create: providerIds.flatMap((therapistId) => days.map((day) => ({
          therapistId, dayOfWeek: dateTime(day, "15:00").getUTCDay(), startMinute: 870, endMinute: 1020, timezone: "UTC",
        }))) },
      } })
      await tx.calendarResource.createMany({ data: roomIds.map((id, index) => ({
        id, practiceId, name: index === 0 ? "Starting room" : "Finishing room",
      })) })
      for (const [index, service] of services.entries()) {
        await tx.serviceType.create({ data: { id: service.id, practiceId, name: service.name, durationMinutes: index < 2 ? 45 : 15,
          active: index < 3, eligibleProviderIds: [providerIds[providerFor[index]]],
          variants: { create: { id: service.variantId, name: index < 2 ? "45 minutes" : "15 minutes",
            durationMinutes: index < 2 ? 45 : 15,
            ...(index < 2 ? { bufferBeforeMinutes: 5, bufferAfterMinutes: 5, processingMinutes: 10 } : {}),
            ...([2, 3, 5].includes(index) && { resourceRequirements: { create: { resourceId: roomIds[index === 3 ? 1 : 0] } } }),
          } },
        } })
      }
      await tx.calendarEvent.create({ data: {
        practiceId, ownerUserId: providerIds[0], kind: "PERSONAL", title: "Unavailable time",
        timezone: "UTC", status: "CONFIRMED", blocksAvailability: true,
        startsAt: dateTime(days[0], "16:15"), endsAt: dateTime(days[0], "16:30"),
      } })
    })
    await installSignedInSessionCookie(page.context(), baseURL, {
      id: providerIds[0], authSessionVersion: 0, email: `${providerIds[0]}@example.invalid`, name: "Synthetic therapist 0",
    })

    for (const [index, mode] of ["release", "retain"].entries()) {
      const service = services[index]
      await page.goto(`/calendar/services/${service.id}?practice=${practiceId}`)
      const modeField = page.getByLabel("First room after the move")
      await expect.poll(() => modeField.evaluate((node) =>
        Object.keys(node).some((property) => property.startsWith("__reactProps")))).toBe(true)
      await modeField.selectOption(mode)
      await page.getByLabel("Move minutes after the appointment starts").fill("15")
      await page.getByLabel("First room", { exact: true }).selectOption(`room:${roomIds[0]}`)
      await page.getByLabel("Second room", { exact: true }).selectOption(`room:${roomIds[1]}`)
      const saved = page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes(service.id))
      await page.getByRole("button", { name: "Update service", exact: true }).click()
      const response = await saved
      expect(response.ok()).toBe(true)
      await page.reload()
      await expect(page.getByLabel("First room after the move")).toHaveValue(mode)
    }

    await prisma.serviceType.updateMany({ where: { practiceId, active: false }, data: { active: true } })
    const book = (visitor: Page) => visitor.getByRole("button", { name: "Book selected time" }).click()
    const receipt = (visitor: Page) => visitor.getByRole("status").filter({ hasText: "Appointment confirmed" })
    for (const [index, date] of days.entries()) {
      const visitor = visitors[index]
      await chooseTime(visitor, index, date, /^3:00\sPM–3:45\sPM$/)
      await book(visitor)
      await expect(receipt(visitor)).toBeVisible()
    }

    const firstRoomTimes = await times(visitors[0], 2)
    expect(firstRoomTimes).not.toContain(dateTime(days[0], "15:00").toISOString())
    expect(firstRoomTimes).toContain(dateTime(days[0], "15:15").toISOString())
    expect(firstRoomTimes).not.toContain(dateTime(days[1], "15:15").toISOString())
    expect(firstRoomTimes).toContain(dateTime(days[1], "16:00").toISOString())

    const secondRoomTimes = await times(visitors[0], 3)
    expect(secondRoomTimes).toContain(dateTime(days[0], "15:00").toISOString())
    expect(secondRoomTimes).not.toContain(dateTime(days[0], "15:15").toISOString())
    expect(secondRoomTimes).toContain(dateTime(days[0], "16:00").toISOString())

    const providerTimes = await times(visitors[0], 4)
    expect(providerTimes).not.toContain(dateTime(days[0], "15:45").toISOString())
    expect(providerTimes).toContain(dateTime(days[0], "16:00").toISOString())
    expect(providerTimes).not.toContain(dateTime(days[0], "16:15").toISOString())

    await page.goto(`/calendar?practice=${practiceId}&date=${days[0]}`)
    const event = page.locator(".fc-event").filter({ hasText: services[0].name })
    await expect(event).toContainText("Finishing room")
    await expect(event).toContainText("Starting room")

    // Both therapists are free, but only one visitor can claim the released room.
    const contenders = visitors.slice(2)
    for (const [index, visitor] of contenders.entries()) {
      await chooseTime(visitor, index === 0 ? 2 : 5, days[0], /^3:15\sPM–3:30\sPM$/)
    }
    await Promise.all(contenders.map(book))
    await expect.poll(async () => (await Promise.all(contenders.map((visitor) => receipt(visitor).isVisible()))).filter(Boolean).length).toBe(1)
    const loser = await receipt(contenders[0]).isVisible() ? contenders[1] : contenders[0]
    await expect(loser.getByText(/appointment is no longer available/).first()).toBeVisible()
  }, () => guests, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: providerIds } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: providerIds[0] } })
    await prisma.user.deleteMany({ where: { id: { in: providerIds } } })
  })
})
