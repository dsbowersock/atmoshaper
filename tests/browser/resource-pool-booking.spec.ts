import { randomUUID } from "node:crypto"
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"
import { submitOverlappingClaims } from "./waitlist-claim-race"

test("public contenders share the last pooled room and staff see the alternate room and required warmer", async ({ page, browser, baseURL }, testInfo) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Resource pool Browser-QA requires a base URL.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const practiceId = `resource-pools-${run}`
  const officeId = `pool-office-${run}`
  const resources = ["First room", "Alternate room", "Named warmer"].map((name, index) => ({
    id: `resource-${index}-${run}`, name, practiceId,
  }))
  const providers = ["First provider", "Second provider", "Third provider"].map((name, index) => ({
    id: `pool-provider-${index}-${run}`, name, email: `pool-provider-${index}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const services = ["First pool visit", "Second pool visit", "Room and warmer visit"].map((name, index) => ({
    id: `pool-service-${index}-${run}`, variantId: `pool-variant-${index}-${run}`, name,
  }))
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const start = new Date(`${date}T15:00:00Z`)
  const isMobile = testInfo.project.name === "mobile-chromium"
  const guests: BrowserContext[] = []
  const servicePath = (id: string) => `/calendar/services/${id}?practice=${practiceId}`

  async function checkHydrated(checkbox: Locator) {
    await expect.poll(() => checkbox.evaluate((node) =>
      Object.keys(node).some((property) => property.startsWith("__reactProps")))).toBe(true)
    await checkbox.check()
  }

  async function chooseTime(visitor: Page, index: number) {
    await visitor.goto(`/book/${practiceId}`)
    await visitor.getByRole("button", { name: new RegExp(services[index].name) }).click()
    await visitor.getByRole("button", { name: "Continue", exact: true }).click()
    await visitor.getByLabel("Name", { exact: true }).fill(`Synthetic resource client ${index}`)
    await visitor.getByLabel("Email", { exact: true }).fill(`resource-client-${index}-${run}@example.invalid`)
    await visitor.getByLabel("Phone", { exact: true }).fill("202-555-0100")
    await visitor.getByRole("button", { name: "Choose time", exact: true }).click()
    const column = visitor.locator(`[data-public-booking-day="${date}"]`)
    const picker = visitor.getByRole("button", { name: "Choose availability date" })
    await expect(picker).toBeVisible()
    if (!(await column.isVisible())) {
      await picker.click()
      await visitor.locator(`[role="gridcell"][data-day="${date}"] button`).click()
    }
    await expect(column).toBeVisible()
    await visitor.getByRole("button", { name: /^3:00\sPM–3:30\sPM$/ }).click()
  }

  await withBrowserFixtureCleanup(async () => {
    for (const [index] of services.entries()) {
      guests.push(await browser.newContext({
        viewport: page.viewportSize(), isMobile, hasTouch: isMobile, locale: "en-US", timezoneId: "UTC",
        // Separate synthetic network buckets keep quota writes out of the room race.
        extraHTTPHeaders: { "x-forwarded-for": `192.0.2.${index + 1}` },
      }))
    }
    const visitors = await Promise.all(guests.map((guest) => guest.newPage()))
    await prisma.$transaction(async (tx) => {
      for (const provider of providers) await tx.user.create({ data: { ...provider, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })
      await tx.membershipSubscription.create({ data: {
        userId: providers[0].id, stripeSubscriptionId: `synthetic-pools-sub-${run}`, stripeCustomerId: `synthetic-pools-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } })
      await tx.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic resources practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM", enabled: true } },
        memberships: { create: providers.map(({ id }, index) => ({ userId: id, role: index === 0 ? "OWNER" : "THERAPIST" })) },
        availabilityRules: { create: providers.map(({ id }) => ({
          therapistId: id, dayOfWeek: start.getUTCDay(), startMinute: 885, endMinute: 1005, timezone: "UTC",
        })) },
        fixedLocations: { create: { id: officeId, name: "Synthetic office", timezone: "UTC", published: true,
          weeklyHours: [{ dayOfWeek: start.getUTCDay(), startMinute: 885, endMinute: 960 }] } },
        serviceTypes: { create: services.map(({ id, name, variantId }, index) => ({
          id, name, durationMinutes: 30, eligibleProviderIds: [providers[index].id],
          variants: { create: { id: variantId, name: "30 minutes", durationMinutes: 30, bufferBeforeMinutes: 5, bufferAfterMinutes: 5 } },
        })) },
      } })
      await tx.calendarResource.createMany({ data: resources })
    })
    await installSignedInSessionCookie(page.context(), baseURL, providers[0])

    await page.goto(`/calendar/services/resource-pools?practice=${practiceId}`)
    const createPool = page.getByRole("button", { name: "Create pool", exact: true }).locator("xpath=ancestor::form")
    const makePool = async (name: string, members: string[]) => {
      await createPool.getByLabel("Pool name").fill(name)
      for (const member of members) await checkHydrated(createPool.getByRole("checkbox", { name: member, exact: true }))
      await createPool.getByRole("button", { name: "Create pool", exact: true }).click()
      await expect(page.getByText(name, { exact: true })).toBeVisible()
    }
    await makePool("Preferred room pool", ["First room"])
    await makePool("Flexible room pool", ["First room", "Alternate room"])
    const name = "Room and warmer visit"
    for (const [index, service] of services.entries()) {
      await page.goto(servicePath(service.id))
      const pool = page.getByRole("checkbox", { name: service.name === name ? "Flexible room pool" : "Preferred room pool", exact: true })
      await expect(pool).toBeVisible()
      await checkHydrated(pool)
      if (index === 2) await checkHydrated(page.getByRole("checkbox", { name: "Named warmer", exact: true }))
      const save = page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes(service.id))
      await page.getByRole("button", { name: "Update service", exact: true }).click()
      expect((await save).ok()).toBe(true)
      await page.reload()
      await expect(pool).toBeChecked()
    }

    const contenders = visitors.slice(0, 2)
    for (const [index, contender] of contenders.entries()) await chooseTime(contender, index)
    const receipt = (visitor: Page) => visitor.getByRole("status").filter({ hasText: "Appointment confirmed" })
    const submit = (visitor: Page) => visitor.getByRole("button", { name: "Book selected time" })
    await submitOverlappingClaims(contenders.map(submit), async (transaction) => {
      const [locker] = await transaction.$queryRaw<{ pid: number }[]>`
        SELECT pg_backend_pid() AS pid FROM "CalendarResource" WHERE id = ${resources[0].id} FOR UPDATE
      `
      if (!locker) throw new Error("Expected the fixture's only room in the preferred pool.")
      return locker.pid
    })
    await expect.poll(async () => (await Promise.all(contenders.map((visitor) => receipt(visitor).isVisible()))).filter(Boolean).length).toBe(1)
    const winner = await receipt(visitors[0]).isVisible() ? 0 : 1
    await expect(visitors[1 - winner].getByText(/appointment is no longer available/).first()).toBeVisible()
    const afterRace = await visitors[1 - winner].request.post(`/api/book/${practiceId}/sequence-options`, {
      data: { primaryServiceVariantId: services[1 - winner].variantId, requestedPressureLevel: 3, fixedLocationId: officeId },
    })
    expect(afterRace.ok()).toBe(true)
    const publicAvailability = await afterRace.json() as { options: { startsAt: string }[] }
    expect(publicAvailability.options.map(({ startsAt }) => startsAt)).not.toContain(start.toISOString())
    expect(JSON.stringify(publicAvailability)).not.toContain("resourceIds")

    await chooseTime(visitors[2], 2)
    await submit(visitors[2]).click()
    await expect(receipt(visitors[2])).toBeVisible()
    await page.goto(`/calendar?practice=${practiceId}&date=${date}`)
    await page.getByRole("button", { name: "View Only me" }).click()
    await page.getByRole("menuitem", { name: "Combined" }).click()
    const event = (label: string) => page.locator(".fc-event").filter({ hasText: label })
    await expect(event(services[winner].name)).toContainText("First room")
    await expect(event(services[1 - winner].name)).toHaveCount(0)
    await expect(event(name)).toContainText("Alternate room, Named warmer")
  }, () => guests, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    const userIds = providers.map(({ id }) => id)
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: providers[0].id } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })
})
