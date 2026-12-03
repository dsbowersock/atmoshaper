import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("a practice owner corrects an incomplete variant and reopens the saved service catalog choices", async ({ page, context, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Service editor browser QA needs a base URL.")

  const run = randomUUID()
  const owner = {
    id: `service-variants-${run}`,
    name: "Synthetic service owner",
    email: `service-variants-${run}@example.invalid`,
    authSessionVersion: 0,
  }

  const practiceId = `practice-${run}`
  const roomId = `room-${run}`
  const bookingDate = new Date()
  bookingDate.setUTCDate(bookingDate.getUTCDate() + 1)
  bookingDate.setUTCHours(9, 0, 0, 0)
  const buyerContext = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
  try {
    await prisma.$transaction([
      prisma.user.create({
        data: {
          ...owner,
          emailVerified: new Date(),
          legalAcceptances: {
            create: requiredLegalDocumentsForEvent("registration").map((document) => ({
              documentKey: document.key,
              documentVersion: document.version,
            })),
          },
        },
      }),
      prisma.practice.create({
        data: {
          id: practiceId,
          slug: practiceId,
          name: "Synthetic service practice",
          timezone: "UTC",
          bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM" } },
        },
      }),
      prisma.practiceMembership.create({ data: { practiceId, userId: owner.id, role: "OWNER" } }),
      prisma.membershipSubscription.create({
        data: {
          userId: owner.id,
          stripeSubscriptionId: `synthetic-subscription-${run}`,
          stripeCustomerId: `synthetic-customer-${run}`,
          membershipLevel: "SUPPORTER",
          status: "active",
          currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
        },
      }),
      prisma.calendarResource.create({ data: { id: roomId, practiceId, name: "Room 1" } }),
      prisma.therapistAvailabilityRule.create({
        data: {
          practiceId,
          therapistId: owner.id,
          dayOfWeek: bookingDate.getUTCDay(),
          startMinute: 9 * 60,
          endMinute: 13 * 60,
          timezone: "UTC",
        },
      }),
    ])
    await installSignedInSessionCookie(context, baseURL, owner)
    await page.goto(`/calendar/services/new?practice=${practiceId}`)
    await page.getByLabel("Service name", { exact: true }).fill("Synthetic massage")
    const category = page.getByRole("searchbox", { name: "Category (optional)" })
    const resources = page.getByRole("group", { name: "Required resources" })
    const resourceSearch = resources.getByLabel("Search resources")
    await category.fill("Massage")
    await page.getByRole("button", { name: "Create category “Massage”" }).press("Enter")
    await resourceSearch.fill(" room ")
    await resources.getByRole("checkbox", { name: "Room 1" }).press("Space")
    await resourceSearch.fill("Table warmer")
    await resources.getByRole("button", { name: "Create resource “Table warmer”" }).press("Enter")

    const variant = (index: number) => page.getByRole("group", { name: `Variant ${index}`, exact: true })
    const field = (index: number, label: string) => variant(index).getByLabel(label, { exact: true })
    const timing = (index: number, group: string, unit: string) =>
      variant(index).getByRole("group", { name: group, exact: true }).getByLabel(unit, { exact: true })
    const add = page.getByRole("button", { name: "Add variant", exact: true })

    await expect(field(1, "Variant name")).toHaveAttribute("aria-required", "true")
    await field(1, "Variant name").fill("30 minutes")
    await timing(1, "Service duration", "Hours").fill("0")
    await timing(1, "Service duration", "Minutes").fill("30")
    await timing(1, "Buffer after", "Minutes").fill("45")
    await field(1, "Price (USD)").fill("0")
    await add.click()
    await field(2, "Variant name").fill("60 minutes")
    await timing(2, "Service duration", "Hours").press("1")
    await field(2, "Currency code").fill("CAD")
    await field(2, "Price (CAD)").fill("85.75")
    await add.click()
    await field(3, "Variant name").fill("90 minutes")
    const save = page.getByRole("button", { name: "Create service" })
    await save.click()
    await expect(timing(3, "Service duration", "Minutes")).toBeFocused()
    await expect(timing(3, "Service duration", "Minutes")).toHaveAccessibleDescription(/Enter a service duration greater than zero/)
    await expect(field(2, "Price (CAD)")).toHaveValue("85.75")
    await expect(page.getByLabel("Service name", { exact: true })).toHaveValue("Synthetic massage")

    await variant(3).getByRole("button", { name: "Remove variant 3" }).click()
    await expect(variant(3)).toHaveCount(0)
    await add.click()
    await field(3, "Variant name").fill("90 minutes")
    await timing(3, "Service duration", "Hours").fill("1")
    await timing(3, "Service duration", "Minutes").fill("30")
    await field(3, "Hide from client booking").check()

    // A failed server-action connection must leave the hydrated editor intact.
    const servicePath = new URL(page.url()).pathname
    const abortSave = async (route: import("@playwright/test").Route) => {
      if (route.request().method() === "POST") await route.abort("failed")
      else await route.fallback()
    }
    const matchesServicePath = (url: URL) => url.pathname === servicePath
    await page.route(matchesServicePath, abortSave)
    await save.click()
    await expect(page.getByRole("alert").filter({ hasText: "The service could not be saved." })).toBeVisible()
    await expect(field(2, "Price (CAD)")).toHaveValue("85.75")
    await page.unroute(matchesServicePath, abortSave)

    await prisma.calendarResource.update({ where: { id: roomId }, data: { active: false } })
    await save.click()
    await expect(page.getByRole("alert").filter({ hasText: "Choose active required resources." })).toBeVisible()
    await expect(field(2, "Price (CAD)")).toHaveValue("85.75")
    await expect(field(3, "Variant name")).toHaveValue("90 minutes")
    expect(await prisma.serviceType.count({ where: { practiceId } })).toBe(0)
    await prisma.calendarResource.update({ where: { id: roomId }, data: { active: true } })

    await save.click()
    await expect(page.getByRole("button", { name: "Update service" })).toBeVisible()
    await page.reload()

    await expect(field(1, "Variant name")).toHaveValue("30 minutes")
    await expect(field(1, "Price (USD)")).toHaveValue("0")
    await expect(timing(1, "Buffer after", "Minutes")).toHaveValue("45")
    await expect(variant(1).getByText("Client appointment", { exact: true })).toBeVisible()
    await expect(variant(1).getByText("Calendar occupancy", { exact: true })).toBeVisible()
    await expect(field(2, "Variant name")).toHaveValue("60 minutes")
    await expect(field(2, "Price (CAD)")).toHaveValue("85.75")
    await expect(timing(2, "Service duration", "Hours")).toHaveValue("1")
    await expect(field(3, "Variant name")).toHaveValue("90 minutes")
    await expect(field(3, "Price (USD)")).toHaveValue("")
    await expect(timing(3, "Service duration", "Hours")).toHaveValue("1")
    await expect(timing(3, "Service duration", "Minutes")).toHaveValue("30")
    await expect(field(3, "Hide from client booking")).toBeChecked()
    await expect(page.getByRole("status").filter({ hasText: /^Massage$/ })).toBeVisible()
    await expect(resources.getByRole("checkbox", { name: "Room 1" })).toBeChecked()
    await expect(resources.getByRole("checkbox", { name: "Table warmer" })).toBeChecked()

    const room = await prisma.calendarResource.findFirstOrThrow({ where: { practiceId, name: "Room 1" } })
    const longVariant = await prisma.serviceVariant.findFirstOrThrow({
      where: { name: "90 minutes", serviceType: { practiceId } },
    })
    await prisma.serviceVariantResource.deleteMany({ where: { serviceVariantId: longVariant.id, resourceId: room.id } })
    await page.reload()
    const roomAssignment = resources.getByRole("combobox", { name: "Room 1" })
    await expect(roomAssignment).toHaveValue("some")
    await expect(roomAssignment.locator("option:checked")).toHaveText("Required for some variants")

    await category.fill("Sports")
    await page.getByRole("button", { name: "Create “Sports” under Massage" }).press("Enter")
    await add.click()
    await field(4, "Variant name").fill("Private follow-up")
    await timing(4, "Service duration", "Minutes").fill("15")
    await field(4, "Hide from client booking").check()
    const update = page.getByRole("button", { name: "Update service" })
    const submitUpdate = async () => {
      const saved = page.waitForResponse((response) =>
        response.request().method() === "POST" && new URL(response.url()).pathname === new URL(page.url()).pathname,
      )
      await update.click()
      expect((await saved).ok()).toBe(true)
    }
    await submitUpdate()
    await expect(page.getByRole("status").filter({ hasText: /^Massage \/ Sports$/ })).toBeVisible()
    await expect(roomAssignment).toHaveValue("some")
    expect(await prisma.serviceVariantResource.count({
      where: { serviceVariantId: longVariant.id, resourceId: room.id },
    })).toBe(0)

    await category.fill(" sports ")
    const suggestions = page.getByRole("list", { name: "Category suggestions" })
    await suggestions.getByRole("button", { name: "Massage / Sports" }).press("Enter")
    await page.getByLabel("Service name", { exact: true }).fill("Synthetic massage updated")
    await roomAssignment.selectOption({ label: "Apply to all variants" })
    await submitUpdate()
    await page.reload()
    await expect(page.getByLabel("Service name", { exact: true })).toHaveValue("Synthetic massage updated")
    await expect(field(4, "Variant name")).toHaveValue("Private follow-up")
    await expect(page.getByRole("status").filter({ hasText: /^Massage \/ Sports$/ })).toBeVisible()
    await expect(resources.getByRole("checkbox", { name: "Room 1" })).toBeChecked()
    await expect(resources.getByRole("checkbox", { name: "Table warmer" })).toBeChecked()
    expect(await prisma.serviceVariantResource.count({
      where: { serviceVariantId: longVariant.id, resourceId: room.id },
    })).toBe(1)

    const buyer = await buyerContext.newPage()
    const day = buyer.locator(`[data-public-booking-day="${bookingDate.toISOString().slice(0, 10)}"]`)
    const chooseTime = async (buyerName: string, buyerEmail: string) => {
      await buyer.goto(`/book/${practiceId}`)
      await expect(buyer.getByRole("button", { name: /60 minutes/ })).toBeVisible()
      await expect(buyer.getByRole("button", { name: /90 minutes/ })).toHaveCount(0)
      await buyer.getByRole("button", { name: /30 minutes/ }).click()
      await buyer.getByRole("button", { name: "Continue", exact: true }).click()
      await buyer.getByLabel("Name", { exact: true }).fill(buyerName)
      await buyer.getByLabel("Email", { exact: true }).fill(buyerEmail)
      await buyer.getByLabel("Phone", { exact: true }).fill("202-555-0100")
      await buyer.getByRole("button", { name: "Choose time", exact: true }).click()
      const nextDates = buyer.getByRole("button", { name: "Next available dates" })
      await expect(nextDates).toBeVisible()
      for (let pageIndex = 0; pageIndex < 7 && !(await day.isVisible()); pageIndex += 1) {
        await nextDates.click()
      }
      await expect(day).toBeVisible()
    }
    await chooseTime("Synthetic buyer", `buyer-${run}@example.invalid`)
    await buyer.getByRole("button", { name: /^9:00\sAM–9:30\sAM$/ }).click()
    await expect(buyer.getByText(/^Arrival .*9:00\sAM$/)).toBeVisible()
    await expect(buyer.getByText(/^Finish .*9:30\sAM$/)).toBeVisible()
    await buyer.getByRole("button", { name: "Book selected time" }).click()
    const confirmation = buyer.getByRole("status").filter({ hasText: "Appointment confirmed" })
    await expect(confirmation.getByText(/^Arrival .*9:00\sAM$/)).toBeVisible()
    await expect(confirmation.getByText(/^Finish .*9:30\sAM$/)).toBeVisible()

    const appointment = await prisma.appointment.findFirstOrThrow({
      where: { practiceId },
      include: { event: { include: { resourceBookings: { include: { resource: true } } } } },
    })
    const after = (minutes: number) => new Date(bookingDate.getTime() + minutes * 60_000)
    expect(appointment.startsAt).toEqual(bookingDate)
    expect(appointment.endsAt).toEqual(after(30))
    expect(appointment.event.startsAt).toEqual(bookingDate)
    expect(appointment.event.endsAt).toEqual(after(75))
    expect(appointment.event.resourceBookings.map(({ resource }) => resource.name).sort()).toEqual(["Room 1", "Table warmer"])
    for (const booking of appointment.event.resourceBookings) {
      expect(booking.startsAt).toEqual(bookingDate)
      expect(booking.endsAt).toEqual(after(75))
    }

    await chooseTime("Another synthetic buyer", `second-buyer-${run}@example.invalid`)
    await expect(buyer.getByRole("button", { name: /^10:15\sAM–10:45\sAM$/ })).toBeVisible()
    await expect(buyer.getByRole("button", { name: /^9:45\sAM–10:15\sAM$/ })).toHaveCount(0)
  } finally {
    await buyerContext.close()
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: owner.id } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: owner.id } })
  }
})
