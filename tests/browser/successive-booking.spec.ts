import { randomUUID } from "node:crypto"
import { expect, test, type Page } from "@playwright/test"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("clients review one successive itinerary and staff confirm all its reservations together", async ({ page, browser, baseURL }, testInfo) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Successive booking Browser-QA requires a base URL.")
  test.setTimeout(180_000)

  const id = randomUUID()
  const practiceId = `successive-${id}`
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
  const guest = await browser.newContext({
    viewport: page.viewportSize(), isMobile: mobile, hasTouch: mobile, locale: "en-US", timezoneId: "UTC",
    extraHTTPHeaders: { "x-forwarded-for": "192.0.2.200" },
  })
  const bookingPage = await guest.newPage()

  async function reviewVisit(visitor: Page) {
    await visitor.goto(`/book/${practiceId}`)
    await visitor.getByRole("button", { name: /^Massage 30 minutes/ }).click()
    await visitor.getByLabel("Next service").selectOption(stretch)
    await visitor.getByRole("button", { name: "Add service", exact: true }).click()
    await visitor.getByRole("button", { name: "Continue", exact: true }).click()
    const massageProvider = visitor.getByRole("combobox", { name: "Massage · 30 minutes" })
    const stretchProvider = visitor.getByRole("combobox", { name: "Stretch · 20 minutes" })
    await expect(massageProvider.getByRole("option")).toHaveText(["Choose a provider", "Massage provider"])
    await expect(stretchProvider.getByRole("option")).toHaveText(["Choose a provider", "Stretch provider"])
    await visitor.getByLabel("Name", { exact: true }).fill("Successive client")
    await visitor.getByLabel("Email", { exact: true }).fill(`visit-client-${id}@example.invalid`)
    await visitor.getByLabel("Phone", { exact: true }).fill("202-555-0100")
    await massageProvider.selectOption(providers[0].id)
    const chooseTime = visitor.getByRole("button", { name: "Choose time", exact: true })
    await expect(chooseTime).toBeDisabled()
    await stretchProvider.selectOption(providers[1].id)
    await chooseTime.click()
    const day = visitor.locator(`[data-public-booking-day="${date}"]`)
    const picker = visitor.getByRole("button", { name: "Choose availability date" })
    await expect(picker).toBeVisible()
    if (!(await day.isVisible())) {
      await picker.click()
      await visitor.locator(`[role="gridcell"][data-day="${date}"] button`).click()
    }
    await expect(day).toBeVisible()
    await visitor.getByRole("button", { name: /^3:00\sPM–4:05\sPM$/ }).click()
  }

  try {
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
        id: practiceId, slug: practiceId, name: "Successive visits practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "MANUAL", enabled: true } },
        memberships: { create: providers.map((provider, index) => ({ userId: provider.id, role: index === 0 ? "OWNER" : "THERAPIST" })) },
        providerBookingPolicies: { create: { providerUserId: providers[2].id, publiclyBookable: false } },
        availabilityRules: { create: providers.map((provider) => ({
          therapistId: provider.id, dayOfWeek: weekday, startMinute: 885, endMinute: 1005, timezone: "UTC",
        })) },
        fixedLocations: { create: { id: locationId, name: "Successive visits office", timezone: "UTC", published: true,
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
          bufferAfterMinutes: 5, priceCents: 3500, resourceRequirements: { create: { resourceId: rooms[1].id } } } },
      } })
    })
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
      successiveServices: [{ serviceVariantId: stretch, providerId: providers[1].id }],
    } })
    expect(availability.ok()).toBe(true)
    const options = await availability.json() as { options: { startsAt: string }[] }
    expect(options.options.map(({ startsAt }) => startsAt)).toContain(start.toISOString())
    expect(JSON.stringify(options)).not.toContain("resourceIds")

    await reviewVisit(bookingPage)
    await expect(bookingPage.getByText("Visit total $105.00", { exact: true })).toBeVisible()
    await bookingPage.getByRole("button", { name: "Request selected time" }).click()
    const receipt = bookingPage.getByRole("status").filter({ hasText: "Multi-service visit requested" })
    await expect(receipt).toBeVisible()
    const management = await receipt.getByRole("link", { name: "Manage booking" }).getAttribute("href")
    if (!management) throw new Error("Expected one management link for the visit.")

    await installSignedInSessionCookie(page.context(), baseURL, providers[0])
    await page.goto(`/calendar/requests?practice=${practiceId}`)
    const visit = page.getByText("Multi-service visit", { exact: true })
    await expect(visit).toBeVisible()
    await expect(page.getByText(/Stretch with Stretch provider/)).toBeVisible()
    await expect(page.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(1)
    await page.getByRole("button", { name: "Confirm", exact: true }).press("Enter")
    await expect(visit).toHaveCount(0)

    await bookingPage.goto(management)
    await expect(bookingPage.getByText("Multi-service visit", { exact: true })).toBeVisible()
    const bookedMassage = bookingPage.locator("li").filter({ hasText: "Massage · 30 minutes" })
    const bookedStretch = bookingPage.locator("li").filter({ hasText: "Stretch · 20 minutes" })
    await expect(bookedMassage).toContainText("Confirmed")
    await expect(bookedMassage).toContainText("3:30")
    await expect(bookedStretch).toContainText("Confirmed")
    await expect(bookedStretch).toContainText("3:45")
    await expect(bookedStretch).toContainText("$40.00")

    await page.goto(`/calendar?practice=${practiceId}&date=${date}`)
    await page.getByRole("button", { name: "View Only me" }).click()
    await page.getByRole("menuitem", { name: "Combined" }).click()
    await expect(page.locator(".fc-event").filter({ hasText: "Massage room" })).toBeVisible()
    await expect(page.locator(".fc-event").filter({ hasText: "Stretch room" })).toBeVisible()
  } finally {
    await guest.close()
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: providers.map((provider) => provider.id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: providers[0].id } })
    await prisma.user.deleteMany({ where: { id: { in: providers.map((provider) => provider.id) } } })
  }
})
