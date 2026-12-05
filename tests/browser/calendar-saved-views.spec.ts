import { randomUUID } from "node:crypto"
import { expect, test, type BrowserContext } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("staff reopen all four Calendar ranges with live practice and venue permissions", async ({ page, context, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Saved Calendar view QA needs a base URL.")
  test.setTimeout(150_000)
  const run = randomUUID()
  const [owner, provider, staff] = ["Owner", "Therapist", "Reception"].map((name) => ({
    id: `${name}-${run}`, name: `Synthetic ${name}`, email: `${name}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const practiceId = `saved-views-${run}`
  const otherPracticeId = `other-views-${run}`
  const east = `east-${run}`
  const west = `west-${run}`
  const room = `room-${run}`
  const otherRoom = `other-room-${run}`
  const clientId = `client-${run}`
  const serviceId = `service-${run}`
  const start = new Date()
  start.setUTCHours(11, 0, 0, 0)
  const date = start.toISOString().slice(0, 10)
  const calendarPath = `/calendar?practice=${practiceId}&date=${date}`
  const contexts: BrowserContext[] = []

  await withBrowserFixtureCleanup(async () => {
    const staffContext = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC",
      isMobile: test.info().project.use.isMobile, hasTouch: test.info().project.use.hasTouch })
    contexts.push(staffContext)
    for (const user of [owner, provider, staff]) {
      await prisma.user.create({ data: { ...user, emailVerified: new Date(), legalAcceptances: { create:
        requiredLegalDocumentsForEvent("registration").map((document) => ({ documentKey: document.key, documentVersion: document.version })),
      } } })
    }
    await prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Saved views practice", timezone: "UTC",
      memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: provider.id, role: "THERAPIST" }, { userId: staff.id, role: "STAFF" }] },
      fixedLocations: { create: [
        { id: east, name: "East studio", timezone: "UTC", weeklyHours: [] },
        { id: west, name: "West studio", timezone: "UTC", weeklyHours: [] },
      ] },
      calendarResources: { create: [{ id: room, name: "Treatment room" }, { id: otherRoom, name: "Other room" }] },
      serviceTypes: { create: { id: serviceId, name: "Synthetic service", durationMinutes: 30 } },
      clients: { create: { id: clientId, displayName: "Synthetic visitor" } },
    } })
    await prisma.practice.create({ data: {
      id: otherPracticeId, slug: otherPracticeId, name: "Other saved views practice", timezone: "UTC",
      memberships: { create: { userId: staff.id, role: "STAFF" } },
    } })
    async function book(title: string, locationId: string, therapistId: string, resourceId: string, offset: number) {
      const startsAt = new Date(+start + offset * 60 * 60_000)
      const endsAt = new Date(+startsAt + 30 * 60_000)
      return prisma.calendarEvent.create({ data: {
        practiceId, kind: "APPOINTMENT", title, ownerUserId: therapistId, startsAt, endsAt, timezone: "UTC", status: "CONFIRMED",
        appointment: { create: { practiceId, therapistId, practiceClientId: clientId, serviceTypeId: serviceId, startsAt, endsAt,
          status: "CONFIRMED", fixedLocationId: locationId, bookingLocation: locationId === east ? "East studio" : "West studio" } },
        resourceBookings: { create: { resourceId, startsAt, endsAt } },
      } })
    }
    const booking = await book("Matching appointment", west, provider.id, room, 0)
    await book("Wrong staff", west, owner.id, room, 1)
    await book("Wrong location", east, provider.id, room, 2)
    await book("Wrong resource", west, provider.id, otherRoom, 3)

    await installSignedInSessionCookie(context, baseURL, owner)
    await installSignedInSessionCookie(staffContext, baseURL, staff)
    const staffPage = await staffContext.newPage()
    const controls = staffPage.getByRole("button", { name: "Saved views" })
    const viewName = staffPage.getByLabel("View name")
    async function openViews() {
      // The signed-in shell can display the trigger before its client handler is ready.
      await expect(async () => {
        if (!(await viewName.isVisible())) await controls.click()
        await expect(viewName).toBeVisible({ timeout: 1_000 })
      }).toPass({ timeout: 8_000 })
    }
    const appointment = (title: string) => staffPage.locator("main:visible").getByText(title, { exact: true })
    const savedPaths = new Map<string, string>()
    for (const range of ["Day", "Week", "Month", "Agenda"]) {
      await staffPage.goto(calendarPath)
      await openViews()
      await viewName.fill(`${range} treatment`)
      await staffPage.getByLabel("Saved view range").selectOption({ label: range })
      await staffPage.getByLabel("Staff", { exact: true }).selectOption({ label: provider.name })
      await staffPage.getByLabel("Location", { exact: true }).selectOption({ label: "West studio" })
      await staffPage.getByLabel("Resource", { exact: true }).selectOption({ label: "Treatment room" })
      await staffPage.getByRole("button", { name: "Save view", exact: true }).click()
      await expect(staffPage).toHaveURL(/savedView=/)
      await expect(appointment("Matching appointment").first()).toBeVisible()
      for (const title of ["Wrong staff", "Wrong location", "Wrong resource"]) await expect(appointment(title)).toHaveCount(0)
      savedPaths.set(range, new URL(staffPage.url()).pathname + new URL(staffPage.url()).search)
    }
    await prisma.calendarEvent.update({ where: { id: booking.id }, data: { title: "Updated matching appointment" } })
    for (const [range, path] of savedPaths) {
      await staffPage.goto(calendarPath)
      await openViews()
      await staffPage.getByRole("button", { name: `${range} treatment`, exact: true }).click()
      await expect(staffPage).toHaveURL(new URL(path, baseURL).href)
      await expect(staffPage.getByRole("button", { name: `Range ${range}`, exact: true })).toBeVisible()
      await expect(appointment("Updated matching appointment").first()).toBeVisible()
      for (const title of ["Wrong staff", "Wrong location", "Wrong resource"]) await expect(appointment(title)).toHaveCount(0)
    }
    await expect(staffPage.getByRole("list", { name: "Calendar agenda" })).toBeVisible()
    const agendaPath = savedPaths.get("Agenda")!
    await page.goto(agendaPath)
    await expect(page.getByText("Agenda treatment", { exact: true })).toHaveCount(0)
    await staffPage.goto(agendaPath.replace(practiceId, otherPracticeId))
    await expect(appointment("Updated matching appointment")).toHaveCount(0)
    await expect(staffPage.getByText("Agenda treatment", { exact: true })).toHaveCount(0)

    await staffPage.goto(calendarPath)
    await openViews()
    await viewName.fill("Stale venue view")
    await staffPage.getByLabel("Location", { exact: true }).selectOption({ label: "West studio" })
    await page.goto(`/calendar/team/permissions?practice=${practiceId}`)
    const grants = page.getByRole("form", { name: "Staff defaults" }).getByRole("group", { name: "Calendar visibility" })
    await grants.getByLabel("Access").selectOption("selected")
    await grants.getByLabel("East studio", { exact: true }).check()
    await page.getByRole("form", { name: "Staff defaults" }).getByRole("button", { name: "Save permissions" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Calendar permissions saved." })).toBeVisible()
    await staffPage.getByRole("button", { name: "Save view", exact: true }).click()
    await expect(staffPage.getByRole("status").filter({ hasText: "Choose filters from the locations and resources you can currently view." })).toBeVisible()
    await staffPage.goto(agendaPath)
    const unavailableFilters = staffPage.getByRole("status").filter({
      hasText: "Some filters in this saved view are no longer available.", visible: true,
    })
    await expect(unavailableFilters.first()).toBeVisible()
    for (const title of ["Updated matching appointment", "Wrong staff", "Wrong location", "Wrong resource"]) await expect(appointment(title)).toHaveCount(0)

    // Jump past the loaded range while the saved filters remain unavailable.
    const historicalAgenda = new URL(agendaPath, baseURL)
    historicalAgenda.searchParams.set("date", "2000-06-10")
    await staffPage.goto(historicalAgenda.href)
    const historicalRange = staffPage.getByRole("button", { name: /^Date .*\b2000\b/ })
    await expect(historicalRange).toBeVisible()
    await expect(async () => {
      if (await historicalRange.isVisible()) await staffPage.getByRole("button", { name: "Today", exact: true }).click()
      await expect(historicalRange).toHaveCount(0, { timeout: 1_000 })
    }).toPass({ timeout: 8_000 })
    const today = await staffPage.evaluate(() => new Date().toLocaleDateString("en-US", { timeZone: "UTC" }))
    await staffPage.getByRole("button", { name: /^Date / }).click()
    await expect(staffPage.locator('[data-slot="calendar"] [data-selected-single="true"]')).toHaveAttribute("data-day", today)
    await staffPage.keyboard.press("Escape")
    await expect(unavailableFilters.first()).toBeVisible()
    await expect(staffPage.getByText("Loading practice schedule for this date…")).toHaveCount(0)

    await prisma.practiceMembership.delete({ where: { practiceId_userId: { practiceId, userId: staff.id } } })
    await staffPage.goto(agendaPath)
    await expect(appointment("Calendar is temporarily unavailable")).toBeVisible()
    await expect(controls).toHaveCount(0)
  }, () => contexts, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: { in: [practiceId, otherPracticeId] } } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, provider.id, staff.id] } } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, provider.id, staff.id] } } })
  })
})
