import { randomUUID } from "node:crypto"
import { expect, test, type Locator } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

async function selectLocations(form: Locator, capability: string, location?: string) {
  const group = form.getByRole("group", { name: capability })
  await group.getByLabel("Access").selectOption("selected")
  if (location) await group.getByLabel(location, { exact: true }).check()
}

test("owner defaults and explicit staff grants scope Calendar, requests, counts and stale mutations", async ({ page, context, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Calendar permissions QA needs a base URL.")
  test.setTimeout(160_000)
  const run = randomUUID()
  const practiceId = `permissions-${run}`
  const otherPracticeId = `other-${run}`
  const east = `east-${run}`
  const west = `west-${run}`
  const serviceId = `service-${run}`
  const clientId = `client-${run}`
  const owner = { id: `owner-${run}`, name: "Synthetic owner", email: `owner-${run}@example.invalid`, authSessionVersion: 0 }
  const frontDesk = { id: `staff-${run}`, name: "Synthetic front desk", email: `staff-${run}@example.invalid`, authSessionVersion: 0 }
  const start = new Date()
  start.setUTCDate(start.getUTCDate() + 2)
  start.setUTCHours(12, 0, 0, 0)
  const date = start.toISOString().slice(0, 10)
  const staffContext = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC",
    isMobile: test.info().project.use.isMobile, hasTouch: test.info().project.use.hasTouch })
  const permissionsPath = `/calendar/team/permissions?practice=${practiceId}`
  const requestsPath = `/calendar/requests?practice=${practiceId}`
  const calendarPath = `/calendar?practice=${practiceId}&date=${date}`
  const eastRequestId = `east-request-${run}`
  const classEvent = `class-${run}`
  const openHours = [{ dayOfWeek: start.getUTCDay(), startMinute: 540, endMinute: 1080 }]

  try {
    for (const user of [owner, frontDesk]) {
      await prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
          documentKey: document.key, documentVersion: document.version,
        })) },
      } })
    }
    await prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Synthetic locations practice", timezone: "UTC",
      memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: frontDesk.id, role: "STAFF" }] },
      fixedLocations: { create: [
        { id: east, name: "East studio", timezone: "UTC", weeklyHours: openHours, published: true },
        { id: west, name: "West studio", timezone: "UTC", weeklyHours: openHours, published: true },
      ] },
      availabilityRules: { create: { therapistId: owner.id, dayOfWeek: start.getUTCDay(), startMinute: 540, endMinute: 1080, timezone: "UTC" } },
      serviceTypes: { create: { id: serviceId, name: "Synthetic massage", durationMinutes: 30, variants: {
        create: { name: "Initial", durationMinutes: 30, priceCents: 5500 },
      } } },
      clients: { create: { id: clientId, displayName: "Synthetic appointment client" } },
    } })
    await prisma.practice.create({ data: {
      id: otherPracticeId, slug: otherPracticeId, name: "Other private practice", timezone: "UTC",
      memberships: { create: { userId: owner.id, role: "OWNER" } },
      fixedLocations: { create: { name: "Foreign private studio", timezone: "UTC", weeklyHours: openHours } },
    } })
    for (const [index, row] of [
      { id: eastRequestId, location: east, venue: "East studio", title: "East appointment" },
      { id: `west-request-${run}`, location: west, venue: "West studio", title: "West appointment" },
      { id: `legacy-request-${run}`, location: null, venue: null, title: "Unassigned appointment" },
    ].entries()) {
      const startsAt = new Date(+start + index * 60 * 60_000)
      const endsAt = new Date(+startsAt + 30 * 60_000)
      await prisma.calendarEvent.create({ data: {
        practiceId, ownerUserId: owner.id, kind: "APPOINTMENT", title: row.title, startsAt, endsAt, timezone: "UTC", status: "REQUESTED",
        appointment: { create: {
          id: row.id, practiceId, therapistId: owner.id, practiceClientId: clientId, serviceTypeId: serviceId,
          startsAt, endsAt, status: "REQUESTED", fixedLocationId: row.location, bookingLocation: row.venue,
        } },
      } })
    }
    await prisma.calendarEvent.create({ data: {
      id: classEvent, practiceId, ownerUserId: owner.id, kind: "CLASS", title: "Unassigned class",
      startsAt: new Date(+start + 3 * 60 * 60_000), endsAt: new Date(+start + 4 * 60 * 60_000), timezone: "UTC", status: "CONFIRMED",
      class: { create: { instructorId: owner.id, capacity: 6 } },
    } })

    await installSignedInSessionCookie(context, baseURL, owner)
    await installSignedInSessionCookie(staffContext, baseURL, frontDesk)
    const staff = await staffContext.newPage()
    const staffMain = staff.locator("main:visible")
    await staff.goto(requestsPath)
    await expect(staffMain.getByText("East studio", { exact: true })).toBeVisible()
    await expect(staffMain.getByText("West studio", { exact: true })).toBeVisible()
    expect(await (await staff.request.get("/api/calendar/sidebar-context")).json()).toMatchObject({ pendingAppointmentRequestCount: 3 })
    await staff.goto(permissionsPath)
    await expect(staffMain.getByRole("button", { name: "Save permissions" })).toHaveCount(0)
    await expect(staffMain.getByText("West studio", { exact: true })).toHaveCount(0)
    await staff.goto(`/calendar?practice=${otherPracticeId}`)
    await expect(staffMain.getByText("Other private practice", { exact: true })).toHaveCount(0)

    await page.goto(permissionsPath)
    const defaults = page.getByRole("form", { name: "Staff defaults" })
    await expect(page.getByText("Foreign private studio", { exact: true })).toHaveCount(0)
    await selectLocations(defaults, "Calendar visibility", "East studio")
    await selectLocations(defaults, "Booking changes")
    await defaults.getByRole("button", { name: "Save permissions" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Calendar permissions saved." })).toBeVisible()

    await staff.goto(requestsPath)
    await expect(staffMain.getByText("East studio", { exact: true })).toBeVisible()
    await expect(staffMain.getByText("West studio", { exact: true })).toHaveCount(0)
    await expect(staffMain.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(0)
    expect(await (await staff.request.get("/api/calendar/sidebar-context")).json()).toMatchObject({ pendingAppointmentRequestCount: 1 })
    await staff.goto(calendarPath)
    await expect(staffMain.getByText("East appointment", { exact: true }).first()).toBeVisible()
    await expect(staffMain.getByText("West appointment", { exact: true })).toHaveCount(0)
    await expect(staffMain.getByText("Unassigned appointment", { exact: true })).toHaveCount(0)
    await staff.goto(`/calendar/classes/${classEvent}`)
    await expect(staffMain.getByRole("heading", { name: "Class roster unavailable" })).toBeVisible()

    const explicit = page.getByRole("form", { name: "Synthetic front desk" })
    await selectLocations(explicit, "Calendar visibility", "West studio")
    await selectLocations(explicit, "Booking changes", "West studio")
    await explicit.getByRole("button", { name: "Save permissions" }).click()
    await expect(page).toHaveURL(/saved=2$/)
    await expect(page.getByRole("status").filter({ hasText: "Calendar permissions saved." })).toBeVisible()
    await staff.goto(requestsPath)
    await expect(staffMain.getByText("West studio", { exact: true })).toBeVisible()
    await expect(staffMain.getByText("East studio", { exact: true })).toHaveCount(0)
    await expect(staffMain.getByRole("button", { name: "Confirm", exact: true })).toBeVisible()
    await staff.goto(`/calendar/new/appointment?practice=${practiceId}&startsAt=${date}T16:30`)
    await expect(staffMain.getByLabel("Appointment location")).toHaveValue(west)
    await expect(staffMain.getByLabel("Appointment location").locator("option")).toHaveText(["West studio"])
    await staffMain.getByRole("button", { name: "Create appointment", exact: true }).click()
    await expect(staff).toHaveURL(/\/calendar\?practice=/)
    expect(await prisma.appointment.count({ where: { practiceId, fixedLocationId: west, status: "CONFIRMED" } })).toBe(1)

    await staff.goto(`/calendar/new/appointment?practice=${practiceId}&startsAt=${date}T17:30`)
    const staleForm = staffMain.getByRole("button", { name: "Create appointment", exact: true })
    await expect(staleForm).toBeVisible()
    await explicit.getByRole("group", { name: "Calendar visibility" }).getByLabel("Access").selectOption("inherit")
    await explicit.getByRole("group", { name: "Booking changes" }).getByLabel("Access").selectOption("inherit")
    await explicit.getByRole("button", { name: "Save permissions" }).click()
    await expect(page).toHaveURL(/saved=3$/)
    await expect(page.getByRole("status").filter({ hasText: "Calendar permissions saved." })).toBeVisible()
    await staleForm.click()
    await expect(staffMain.getByText("You do not have permission to change bookings at this location.")).toBeVisible()
    expect(await prisma.appointment.count({ where: { practiceId, fixedLocationId: west, status: "CONFIRMED" } })).toBe(1)
    expect(await (await staff.request.get("/api/calendar/sidebar-context")).json()).toMatchObject({ pendingAppointmentRequestCount: 1 })
  } finally {
    await staffContext.close()
    await prisma.practice.deleteMany({ where: { id: { in: [practiceId, otherPracticeId] } } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, frontDesk.id] } } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, frontDesk.id] } } })
  }
})
