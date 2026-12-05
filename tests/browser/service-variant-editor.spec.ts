import { randomUUID } from "node:crypto"
import { expect, test, type BrowserContext, type Page } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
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

test("provider-specific service offers keep the accepted price and timing after a catalog edit", async ({ page, browser, baseURL }, testInfo) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Service offers browser QA needs a base URL.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const practiceId = `service-offers-${run}`
  const people = ["Alex Provider", "Casey Provider"].map((name, index) => ({
    id: `offer-provider-${index}-${run}`, email: `offer-provider-${index}-${run}@example.invalid`, name, authSessionVersion: 0,
  }))
  const [alex, casey] = people
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const dayOfWeek = new Date(`${date}T15:00:00Z`).getUTCDay()
  const mobile = testInfo.project.name === "mobile-chromium"
  const visitors: BrowserContext[] = []

  const variant = (index: number) => page.getByRole("group", { name: `Variant ${index}`, exact: true })
  const offer = async (index: number, name: string, minutes: string, price: string, provider: string) => {
    const row = variant(index)
    await row.getByLabel("Variant name", { exact: true }).fill(name)
    const duration = row.getByRole("group", { name: "Service duration" })
    await duration.getByLabel("Hours").fill("0")
    await duration.getByLabel("Minutes").fill(minutes)
    await row.getByLabel("Price (USD)", { exact: true }).fill(price)
    const providers = row.getByRole("group", { name: "Providers for this variant" })
    await providers.getByRole("checkbox", { name: provider }).check()
  }
  async function selectTime(buyer: Page, label: RegExp) {
    const picker = buyer.getByRole("button", { name: "Choose availability date" })
    const day = buyer.locator(`[data-public-booking-day="${date}"]`)
    const dateChoice = buyer.locator(`[role="gridcell"][data-day="${date}"] button`)
    const slot = buyer.locator(`[data-public-booking-times="${date}"]`).getByRole("button", { name: label })
    await expect(async () => {
      // Refreshing available times can replace the active mobile day and its buttons.
      if (!await day.isVisible()) {
        if (!await dateChoice.isVisible()) await picker.click({ timeout: 1_000 })
        await dateChoice.click({ timeout: 1_000 })
      }
      await expect(slot).toBeVisible({ timeout: 1_000 })
      if (await slot.getAttribute("aria-pressed") !== "true") await slot.click({ timeout: 1_000 })
      await expect(slot).toHaveAttribute("aria-pressed", "true", { timeout: 1_000 })
    }).toPass({ timeout: 12_000 })
  }

  await withBrowserFixtureCleanup(async () => {
    const visitor = await browser.newContext({ viewport: page.viewportSize(), isMobile: mobile, hasTouch: mobile, locale: "en-US", timezoneId: "UTC" })
    visitors.push(visitor)
    const buyer = await visitor.newPage()
    await prisma.$transaction(async (tx) => {
      for (const person of people) await tx.user.create({ data: {
        ...person, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })
      await tx.membershipSubscription.create({ data: {
        userId: alex.id, stripeSubscriptionId: `offer-sub-${run}`, stripeCustomerId: `offer-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } })
      await tx.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Service offers practice", timezone: "UTC",
        bookingPolicy: { create: {
          enabled: false, approvalMode: "AUTO_CONFIRM", publicRosterConfigured: true, teamSequencingEnabled: false, anyProviderEnabled: false,
        } },
        memberships: { create: [{ userId: alex.id, role: "OWNER" }, { userId: casey.id, role: "THERAPIST" }] },
        providerBookingPolicies: { create: people.map(({ id, name }, index) => ({
          providerUserId: id, displayLabel: name, practitionerSlug: index === 0 ? "alex" : "casey", publiclyBookable: true,
        })) },
        availabilityRules: { create: people.map(({ id }) => ({
          therapistId: id, dayOfWeek, startMinute: 900, endMinute: 1080, timezone: "UTC",
        })) },
      } })
    })

    await installSignedInSessionCookie(page.context(), baseURL, alex)
    const newService = `/calendar/services/new?practice=${practiceId}`
    await page.goto(newService)
    await page.getByLabel("Service name", { exact: true }).fill("Therapeutic massage")
    await page.getByRole("searchbox", { name: "Category (optional)" }).fill("Bodywork")
    await page.getByRole("button", { name: "Create category “Bodywork”" }).click()
    await offer(1, "Focused", "30", "65", alex.name)
    await page.getByRole("button", { name: "Add variant", exact: true }).click()
    await offer(2, "Extended", "45", "85", casey.name)
    await page.getByRole("button", { name: "Create service" }).click()
    await expect(page.getByRole("button", { name: "Update service" })).toBeVisible()
    const massageEditor = page.url()

    await page.goto(newService)
    await page.getByLabel("Service name", { exact: true }).fill("Assisted stretch")
    await page.getByRole("searchbox", { name: "Category (optional)" }).fill("Bodywork")
    await page.getByRole("list", { name: "Category suggestions" }).getByRole("button", { name: "Bodywork", exact: true }).click()
    await page.getByLabel("Booking role").selectOption("ADD_ON")
    await offer(1, "Stretch finish", "15", "12", casey.name)
    await page.getByRole("button", { name: "Add variant", exact: true }).click()
    await offer(2, "Private stretch", "15", "20", casey.name)
    await variant(2).getByRole("checkbox", { name: "Hide from client booking" }).check()
    await page.getByRole("button", { name: "Create service" }).click()
    await expect(page.getByRole("status").filter({ hasText: /^Bodywork$/ })).toBeVisible()

    await page.goto(`/calendar/booking?practice=${practiceId}&tab=public-page`)
    await page.getByRole("button", { name: "Publish booking page", exact: true }).click()
    await expect(page.getByRole("button", { name: "Unpublish booking page" })).toBeVisible()

    await buyer.goto(`/book/${practiceId}/therapists/alex`)
    await expect(buyer.getByRole("button", { name: /Focused · 30 min · \$65.00/ })).toBeVisible()
    await expect(buyer.getByRole("button", { name: /Extended · 45 min/ })).toHaveCount(0)
    await expect(buyer.getByRole("button", { name: /Stretch finish/ })).toHaveCount(0)

    const ordinaryBooking = async (email: string) => {
      await buyer.goto(`/book/${practiceId}`)
      await buyer.getByRole("button", { name: /Focused · 30 min · \$65.00/ }).click()
      await expect(buyer.getByRole("button", { name: /Stretch finish/ })).toHaveCount(0)
      await buyer.getByRole("button", { name: /Extended · 45 min · \$85.00/ }).click()
      await expect(buyer.getByRole("button", { name: /Private stretch/ })).toHaveCount(0)
      await buyer.getByRole("button", { name: /Stretch finish.*15 min · \$12.00/ }).click()
      await buyer.getByRole("button", { name: "Continue", exact: true }).click()
      await buyer.getByLabel("Name", { exact: true }).fill("Service offer visitor")
      await buyer.getByLabel("Email", { exact: true }).fill(email)
      await buyer.getByLabel("Phone", { exact: true }).fill("202-555-0100")
      await buyer.getByRole("button", { name: "Choose time", exact: true }).click()
    }

    await ordinaryBooking(`offer-buyer-${run}@example.invalid`)
    await selectTime(buyer, /^3:00\sPM–4:00\sPM$/)
    await expect(buyer.getByText("Casey Provider · $85.00", { exact: true })).toBeVisible()
    await expect(buyer.getByText("Visit total $97.00", { exact: true })).toBeVisible()
    await buyer.getByRole("button", { name: "Book selected time" }).click()
    const receipt = buyer.getByRole("status").filter({ hasText: "Appointment confirmed" })
    await expect(receipt).toBeVisible()
    const management = await receipt.getByRole("link", { name: "Manage booking" }).getAttribute("href")
    if (!management) throw new Error("Expected the accepted visit to have a management link.")

    await ordinaryBooking(`offer-second-buyer-${run}@example.invalid`)
    await selectTime(buyer, /^4:00\sPM–5:00\sPM$/)
    await expect(buyer.getByText("Visit total $97.00", { exact: true })).toBeVisible()

    await page.goto(massageEditor)
    const extended = variant(2)
    await expect(extended.getByRole("checkbox", { name: casey.name })).toBeChecked()
    await extended.getByLabel("Price (USD)", { exact: true }).fill("105")
    const editorPost = page.waitForResponse((response) => response.request().method() === "POST"
      && new URL(response.url()).pathname === new URL(massageEditor).pathname)
    await page.getByRole("button", { name: "Update service" }).click()
    expect((await editorPost).ok()).toBe(true)
    await expect(extended.getByLabel("Price (USD)", { exact: true })).toHaveValue("105")

    // The same available time is rejected until the buyer reviews the new price.
    await buyer.getByRole("button", { name: "Book selected time" }).click()
    await expect(buyer.getByText(/selected appointment is no longer available/).first()).toBeVisible()
    await buyer.getByRole("button", { name: "Refresh times" }).click()
    await selectTime(buyer, /^4:00\sPM–5:00\sPM$/)
    await expect(buyer.getByText("Visit total $117.00", { exact: true })).toBeVisible()
    await buyer.getByRole("button", { name: "Book selected time" }).click()
    await expect(receipt).toBeVisible()

    await page.goto(massageEditor)
    await extended.getByLabel("Variant name", { exact: true }).fill("Revised extended")
    await extended.getByRole("group", { name: "Service duration" }).getByLabel("Minutes").fill("50")
    const timingPost = page.waitForResponse((response) => response.request().method() === "POST"
      && new URL(response.url()).pathname === new URL(massageEditor).pathname)
    await page.getByRole("button", { name: "Update service" }).click()
    expect((await timingPost).ok()).toBe(true)
    await page.reload()
    await expect(extended.getByLabel("Variant name", { exact: true })).toHaveValue("Revised extended")
    await expect(extended.getByRole("group", { name: "Service duration" }).getByLabel("Minutes")).toHaveValue("50")

    await buyer.goto(management)
    const accepted = buyer.locator("li").filter({ hasText: "Therapeutic massage · Extended" })
    await expect(accepted).toContainText("$85.00")
    await expect(accepted).toContainText(/Finish .*3:45/)
    await expect(buyer.locator("li").filter({ hasText: "Assisted stretch · Stretch finish" })).toContainText("$12.00")

    await page.goto(`/calendar?practice=${practiceId}&date=${date}`)
    await page.getByRole("button", { name: "View Only me" }).click()
    await page.getByRole("menuitem", { name: "Combined" }).click()
    await expect(page.locator(".fc-event").filter({ hasText: "Therapeutic massage" })).toHaveCount(2)
    await expect(page.locator(".fc-event").filter({ hasText: "Assisted stretch" })).toHaveCount(2)
  }, () => visitors, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: people.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: alex.id } })
    await prisma.user.deleteMany({ where: { id: { in: people.map(({ id }) => id) } } })
  })
})
