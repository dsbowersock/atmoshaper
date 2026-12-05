import { randomUUID } from "node:crypto"
import { expect, test, type BrowserContext, type Page } from "@playwright/test"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("staff publish a compatible package and one client books both simultaneous reservations", async ({ page, browser, baseURL }, testInfo) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Concurrent package Browser-QA requires a base URL.")
  test.setTimeout(180_000)

  const id = randomUUID()
  const practiceId = `concurrent-${id}`
  const locationId = `office-${id}`
  const providers = ["Massage provider", "Stretch provider", "Unlisted provider"].map((name, index) => ({
    id: `visit-provider-${index}-${id}`, name, email: `visit-provider-${index}-${id}@example.invalid`, authSessionVersion: 0,
  }))
  const rooms = ["Massage room", "Stretch room"].map((name, index) => ({ id: `visit-room-${index}-${id}`, name, practiceId }))
  const massage = `visit-massage-${id}`
  const stretch = `visit-stretch-${id}`
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const start = new Date(`${date}T15:00:00Z`)
  const weekday = start.getUTCDay()
  const mobile = testInfo.project.name === "mobile-chromium"
  const contexts: BrowserContext[] = []

  async function reviewVisit(visitor: Page) {
    await visitor.goto(`/book/${practiceId}`)
    await visitor.getByRole("button", { name: /^Massage 30 minutes/ }).click()
    await visitor.getByRole("checkbox", { name: /Book Recovery pair/ }).check()
    await visitor.getByRole("button", { name: "Continue", exact: true }).click()
    await visitor.getByLabel("Name", { exact: true }).fill("Concurrent client")
    await visitor.getByLabel("Email", { exact: true }).fill(`visit-client-${id}@example.invalid`)
    await visitor.getByLabel("Phone", { exact: true }).fill("202-555-0100")
    await visitor.getByRole("button", { name: "Choose time", exact: true }).click()
    const day = visitor.locator(`[data-public-booking-day="${date}"]`)
    const picker = visitor.getByRole("button", { name: "Choose availability date" })
    await expect(picker).toBeVisible()
    if (!(await day.isVisible())) {
      await picker.click()
      await visitor.locator(`[role="gridcell"][data-day="${date}"] button`).click()
    }
    await expect(day).toBeVisible()
    await visitor.getByRole("button", { name: /^3:00\sPM–3:30\sPM$/ }).click()
  }

  await withBrowserFixtureCleanup(async () => {
    const guest = await browser.newContext({
      viewport: page.viewportSize(), isMobile: mobile, hasTouch: mobile, locale: "en-US", timezoneId: "UTC",
      extraHTTPHeaders: { "x-forwarded-for": "192.0.2.202" },
    })
    contexts.push(guest)
    const bookingPage = await guest.newPage()
    await prisma.$transaction(async (tx) => {
      for (const provider of providers) await tx.user.create({ data: {
        ...provider, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })
      await tx.membershipSubscription.create({ data: {
        userId: providers[0].id, stripeSubscriptionId: `visit-sub-${id}`, stripeCustomerId: `visit-customer-${id}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } })
      await tx.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Concurrent packages practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "MANUAL", enabled: true } },
        memberships: { create: providers.map((provider, index) => ({ userId: provider.id, role: index === 0 ? "OWNER" : "THERAPIST" })) },
        providerBookingPolicies: { create: { providerUserId: providers[2].id, publiclyBookable: false } },
        availabilityRules: { create: providers.map((provider) => ({
          therapistId: provider.id, dayOfWeek: weekday, startMinute: 885, endMinute: 1005, timezone: "UTC",
        })) },
        fixedLocations: { create: { id: locationId, name: "Concurrent packages office", timezone: "UTC", published: true,
          weeklyHours: [{ dayOfWeek: weekday, startMinute: 885, endMinute: 1005 }] } },
      } })
      await tx.calendarResource.createMany({ data: rooms })
      await tx.serviceType.create({ data: {
        practiceId, name: "Massage", durationMinutes: 30, eligibleProviderIds: [providers[0].id],
        variants: { create: { id: massage, name: "30 minutes", durationMinutes: 30, bufferBeforeMinutes: 5,
          bufferAfterMinutes: 10, priceCents: 6500, resourceRequirements: { create: { resourceId: rooms[0].id } } } },
      } })
      await tx.serviceType.create({ data: {
        practiceId, name: "Stretch", durationMinutes: 20, eligibleProviderIds: [providers[1].id, providers[2].id],
        variants: { create: { id: stretch, name: "20 minutes", durationMinutes: 20, bufferBeforeMinutes: 5,
          bufferAfterMinutes: 5, priceCents: 3500, resourceRequirements: { create: { resourceId: rooms[0].id } } } },
      } })
    })
    await installSignedInSessionCookie(page.context(), baseURL, providers[0])
    await page.goto(`/calendar/services?practice=${practiceId}`)
    await page.getByRole("link", { name: "Concurrent packages" }).click()
    const publish = async () => {
      await page.getByLabel("Package name").fill("Recovery pair")
      await page.getByLabel("Lead service").selectOption(massage)
      await page.getByLabel("Second service").selectOption(stretch)
      await page.getByRole("button", { name: "Publish package" }).click()
    }
    await publish()
    await expect(page.getByRole("alert").filter({ hasText: "compatible combination of resources" })).toBeVisible()
    await prisma.calendarResourcePool.create({ data: {
      id: `rooms-${id}`, practiceId, name: "Appointment rooms", nameKey: "appointment rooms",
      members: { create: rooms.map(({ id }) => ({ resourceId: id })) },
      variantRequirements: { create: { serviceVariantId: massage } },
    } })
    await prisma.serviceVariantResource.deleteMany({ where: { serviceVariantId: massage } })
    await publish()
    await expect(page.getByRole("link", { name: "Recovery pair" })).toBeVisible()

    await reviewVisit(bookingPage)
    await expect(bookingPage.getByText("Massage provider · $65.00", { exact: true })).toBeVisible()
    await expect(bookingPage.getByText("Stretch provider · $35.00", { exact: true })).toBeVisible()
    await expect(bookingPage.getByText("Visit total $100.00", { exact: true })).toBeVisible()

    // The later price changes after the client selects the itinerary.
    await prisma.serviceVariant.update({ where: { id: stretch }, data: { priceCents: 4000 } })
    await bookingPage.getByRole("button", { name: "Request selected time" }).click()
    await expect(bookingPage.getByText(/selected appointment is no longer available/)).toBeVisible()
    const availability = await bookingPage.request.post(`/api/book/${practiceId}/sequence-options`, { data: {
      primaryServiceVariantId: massage, preferredProviderId: providers[0].id, fixedLocationId: locationId, requestedPressureLevel: 3,
      concurrentServiceVariantIds: [stretch],
    } })
    expect(availability.ok()).toBe(true)
    const options = await availability.json() as { options: { startsAt: string }[] }
    expect(options.options.map(({ startsAt }) => startsAt)).toContain(start.toISOString())
    expect(JSON.stringify(options)).not.toContain("resourceIds")

    await reviewVisit(bookingPage)
    await expect(bookingPage.getByText("Visit total $105.00", { exact: true })).toBeVisible()
    await bookingPage.getByRole("button", { name: "Request selected time" }).click()
    const receipt = bookingPage.getByRole("status").filter({ hasText: "Concurrent package requested" })
    await expect(receipt).toBeVisible()
    const management = await receipt.getByRole("link", { name: "Manage booking" }).getAttribute("href")
    if (!management) throw new Error("Expected one management link for the visit.")

    await page.goto(`/calendar/requests?practice=${practiceId}`)
    const requests = page.locator("main:visible")
    const visit = requests.getByText("Recovery pair", { exact: true })
    const confirm = requests.getByRole("button", { name: "Confirm", exact: true })
    await expect(visit).toBeVisible()
    await expect(requests.getByText(/Stretch with Stretch provider/)).toBeVisible()
    await expect(confirm).toHaveCount(1)
    await confirm.press("Enter")
    await expect(visit).toHaveCount(0)

    await bookingPage.goto(management)
    await expect(bookingPage.getByText("Recovery pair", { exact: true })).toBeVisible()
    const bookedMassage = bookingPage.locator("li").filter({ hasText: "Massage · 30 minutes" })
    const bookedStretch = bookingPage.locator("li").filter({ hasText: "Stretch · 20 minutes" })
    await expect(bookedMassage).toContainText("Confirmed")
    await expect(bookedMassage).toContainText("3:30")
    await expect(bookedStretch).toContainText("Confirmed")
    await expect(bookedStretch).toContainText("3:20")
    await expect(bookedMassage).toContainText("3:00")
    await expect(bookedStretch).toContainText("3:00")
    await expect(bookedStretch).toContainText("$40.00")

    await page.goto(`/calendar?practice=${practiceId}&date=${date}`)
    await page.getByRole("button", { name: "View Only me" }).click()
    await page.getByRole("menuitem", { name: "Combined" }).click()
    const booked = page.locator(".fc-event").filter({ hasText: "Recovery pair" })
    await expect(booked.filter({ hasText: "Massage room" })).toBeVisible()
    await expect(booked.filter({ hasText: "Stretch room" })).toBeVisible()

    await page.goto(`/calendar/services/packages?practice=${practiceId}&lead=${massage}`)
    await page.getByRole("button", { name: "Withdraw package" }).click()
    await expect(page.getByRole("link", { name: "Recovery pair" })).toHaveCount(0)
    await bookingPage.goto(`/book/${practiceId}`)
    const lead = bookingPage.getByRole("button", { name: /^Massage 30 minutes/ })
    await expect(async () => {
      if (await lead.getAttribute("aria-pressed") !== "true") await lead.click()
      await expect(lead).toHaveAttribute("aria-pressed", "true", { timeout: 800 })
    }).toPass()
    await expect(bookingPage.getByRole("checkbox", { name: /Book Recovery pair/ })).toHaveCount(0)
    await bookingPage.goto(management)
    await expect(bookingPage.getByText("Recovery pair", { exact: true })).toBeVisible()
    await expect(bookingPage.getByText("$40.00", { exact: true })).toBeVisible()
  }, () => contexts, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: providers.map((provider) => provider.id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: providers[0].id } })
    await prisma.user.deleteMany({ where: { id: { in: providers.map((provider) => provider.id) } } })
  })
})
