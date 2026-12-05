import { randomUUID } from "node:crypto"
import type { AppointmentStatus } from "@prisma/client"
import { expect, test, type BrowserContext, type Page } from "@playwright/test"
import { dateAtMinute, calendarDateParts } from "../../lib/calendar"
import { CALENDAR_APPOINTMENT_IMPORT_ACTION } from "../../lib/calendar-import-notices"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie, type SignedInSessionIdentity } from "./signed-in-session-cookie"

test("staff Calendar reports reconcile visible appointments, reserved time, outcomes, and booking sources", async ({ page, context, browser, baseURL, isMobile, hasTouch }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Booking report QA needs a base URL.")
  const origin = baseURL
  test.setTimeout(150_000)

  const run = randomUUID()
  const identities = ["Owner", "Therapist", "Staff", "Outsider"].map((name) => ({
    id: `${name}-${run}`, name: `Synthetic ${name}`, email: `${name}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const [owner, therapist, staff, outsider] = identities
  const timeZone = "America/New_York"
  const today = calendarDateParts(new Date(), timeZone).date
  const future = offsetDay(today, 2)
  const past = offsetDay(today, -2)
  const history = offsetDay(today, -10)
  const dayOfWeek = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()
  const at = (date: string, minute: number) => dateAtMinute(date, minute, timeZone)
  const minutes = (hour: number, minute = 0) => hour * 60 + minute

  const practiceId = `report-${run}`
  const foreign = `foreign-${run}`
  const east = `east-${run}`
  const west = `west-${run}`
  const service = `service-${run}`
  const contacts = ["Private repeat contact", "Private hidden-history contact", "Private report contact", "Private imported contact"].map((displayName, index) => ({
    id: `private-${index}-${run}`, displayName, email: `private-${index}-${run}@example.invalid`,
  }))
  const [repeat, hidden, fresh, importedContact] = contacts
  const reportPath = `/calendar/reports?practice=${practiceId}&from=${past}&through=${future}`
  const calendarPath = `/calendar?practice=${practiceId}&date=${future}`
  const scopedView = (id: string) => ({ allLocations: false, unassigned: false, locationIds: [id] })
  const noLocations = { allLocations: false, unassigned: false, locationIds: [] }
  const contexts: BrowserContext[] = []

  async function openForRole(identity: SignedInSessionIdentity, path: string) {
    const roleContext = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC", isMobile, hasTouch })
    contexts.push(roleContext)
    const rolePage = await roleContext.newPage()
    await installSignedInSessionCookie(roleContext, origin, identity)
    await rolePage.goto(path)
    return rolePage
  }

  await withBrowserFixtureCleanup(async () => {
    for (const identity of identities) await prisma.user.create({ data: {
      ...identity, emailVerified: new Date(), legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
        documentKey: document.key, documentVersion: document.version,
      })) },
    } })
    await prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Synthetic report practice", timezone: timeZone,
      calendarRoleDefaults: { STAFF: { view: scopedView(east), change: noLocations } },
      memberships: { create: [
        { userId: owner.id, role: "OWNER" }, { userId: staff.id, role: "STAFF" },
        { userId: therapist.id, role: "THERAPIST", calendarAccessOverride: { view: scopedView(west) } },
      ] },
      fixedLocations: { create: [{ id: east, name: "East report venue", timezone: timeZone, weeklyHours: [] },
        { id: west, name: "Hidden west report venue", timezone: timeZone, weeklyHours: [] }] },
      providerBookingPolicies: { create: { providerUserId: therapist.id, publiclyBookable: false } },
      serviceTypes: { create: { id: service, name: "Private fixture service", durationMinutes: 30 } },
      clients: { create: contacts },
      availabilityRules: { create: [
        { therapistId: owner.id, dayOfWeek: dayOfWeek(future), startMinute: minutes(8), endMinute: minutes(18), timezone: timeZone },
        { therapistId: therapist.id, dayOfWeek: dayOfWeek(past), startMinute: minutes(9), endMinute: minutes(10), timezone: timeZone },
      ] },
      availabilitySchedules: { create: {
        therapistId: owner.id, name: "Named provider hours", timezone: timeZone,
        intervals: { create: [
          { dayOfWeek: dayOfWeek(future), startMinute: minutes(9), endMinute: minutes(12) },
          { dayOfWeek: dayOfWeek(future), startMinute: minutes(11, 30), endMinute: minutes(13) },
        ] },
      } },
      availabilityOverrides: { create: [
        { therapistId: therapist.id, date: at(past, 0), kind: "HOLIDAY", timezone: timeZone },
        { therapistId: therapist.id, date: at(future, 0), kind: "OPEN", timezone: timeZone,
          intervals: { create: { startMinute: minutes(15), endMinute: minutes(16) } } },
      ] },
    } })
    await prisma.practice.create({ data: {
      id: foreign, slug: foreign, name: "Hidden foreign practice",
      memberships: { create: { userId: outsider.id, role: "OWNER" } },
    } })

    async function book({ title, date, start, status, client = fresh.id, venue = east, before = 0, after = 0, staffCreated = false,
      group }: { title: string; date: string; start: number; status: AppointmentStatus; client?: string; venue?: string | null;
        before?: number; after?: number; staffCreated?: boolean; group?: string }) {
      return prisma.calendarEvent.create({ data: {
        practiceId, ownerUserId: owner.id, title, timezone: timeZone, kind: "APPOINTMENT", status,
        startsAt: at(date, start - before), endsAt: at(date, start + 30 + after),
        blocksAvailability: status === "REQUESTED" || status === "CONFIRMED",
        appointment: { create: {
          practiceId, therapistId: owner.id, practiceClientId: client, serviceTypeId: service, fixedLocationId: venue,
          startsAt: at(date, start), endsAt: at(date, start + 30), status,
          source: staffCreated ? "THERAPIST_CREATED" : "CLIENT_REQUEST", bookingGroupId: group,
          notes: "Private report appointment note", serviceName: "Private frozen service",
        } },
      }, select: { id: true, appointment: { select: { id: true } } } })
    }

    const pastVisit = await book({ title: "Private first repeat visit", date: history, start: minutes(9), status: "COMPLETED", client: repeat.id })
    await book({ title: "Private prior west visit", date: history, start: minutes(10), status: "CONFIRMED", client: hidden.id, venue: west })
    const imported = await book({ title: "Private imported appointment", date: past, start: minutes(9, 10), status: "COMPLETED",
      before: 10, after: 10, staffCreated: true, client: importedContact.id })
    await prisma.calendarAuditLog.create({ data: { practiceId, eventId: imported.id, action: CALENDAR_APPOINTMENT_IMPORT_ACTION } })
    await book({ title: "Private missed appointment", date: past, start: minutes(10), status: "NO_SHOW" })
    const moved = await book({ title: "Private cancelled appointment", date: future, start: minutes(8), status: "CANCELLED",
      staffCreated: true, client: repeat.id })
    await book({ title: "Private requested appointment", date: future, start: minutes(9, 30), status: "REQUESTED", before: 10, after: 10 })
    const waitlistGroup = await prisma.bookingGroup.create({ data: {
      practiceId, practiceClientId: repeat.id, requestedPressureLevel: 3, status: "CONFIRMED",
      convertedWaitlistEntry: { create: { practiceId, practiceClientId: repeat.id, requestedPressureLevel: 3, status: "BOOKED" } },
    } })
    await book({ title: "Private confirmed waitlist appointment", date: future, start: minutes(10, 30), status: "CONFIRMED",
      before: 10, after: 10, client: repeat.id, group: waitlistGroup.id })
    const walkIn = await book({ title: "Private walk-in appointment", date: future, start: minutes(12, 45), status: "CONFIRMED",
      before: 5, after: 5, client: hidden.id, staffCreated: true })
    await prisma.practiceWalkIn.create({ data: { practiceId, fixedLocationId: east, clientName: "Private walk-in identity",
      status: "BOOKED", appointmentId: walkIn.appointment!.id } })
    const replacement = await prisma.bookingGroup.create({ data: {
      practiceId, practiceClientId: repeat.id, requestedPressureLevel: 3, status: "CONFIRMED",
      replacement: { create: { originalAppointmentId: moved.appointment!.id, originalRevision: "prior", replacementRevision: "next" } },
    } })
    await book({ title: "Private replacement appointment", date: future, start: minutes(17), status: "CONFIRMED", client: repeat.id, group: replacement.id })
    await book({ title: "Private west appointment", date: future, start: minutes(11, 30), status: "CONFIRMED",
      before: 5, after: 5, venue: west, staffCreated: true })
    await book({ title: "Private late unassigned appointment", date: future, start: minutes(23, 50), status: "CONFIRMED",
      before: 10, venue: null, staffCreated: true })

    await installSignedInSessionCookie(context, baseURL, owner)
    await page.goto(calendarPath)
    await expect(page.locator("main:visible").getByText("Private confirmed waitlist appointment", { exact: true }).first()).toBeVisible()
    await page.getByRole("link", { name: "Booking reports", exact: true }).click()
    await expect(page.getByRole("heading", { name: "Booking reports", exact: true })).toBeVisible()
    await page.getByLabel("From", { exact: true }).fill(past)
    await page.getByLabel("Through", { exact: true }).fill(future)
    await page.getByRole("button", { name: "Update report" }).click()
    await expect(page).toHaveURL(new URL(reportPath, baseURL).href)
    await expectTotals(page, { "Total appointments": 9, "Future bookings": 6, Confirmed: 5, Requested: 1, Completed: 1,
      Cancellations: 1, "No-shows": 1, Rebookings: 2, "Reserved minutes": 280, "Scheduled minutes": 300,
      "Reserved within scheduled hours": 160, Utilization: "53.3%", "Client booking": 3, "Staff booking": 3, Waitlist: 1, "Walk-in": 1, Imported: 1 })
    const timeline = page.getByRole("list", { name: "Upcoming appointments" })
    await expect(timeline.getByRole("listitem")).toHaveCount(6)
    await expect(timeline.getByRole("listitem").first()).toContainText("Requested · Client booking")
    await expect(timeline.getByRole("listitem").last().locator("time")).toHaveAttribute("datetime", at(future, minutes(23, 50)).toISOString())
    const body = await page.content()
    for (const marker of ["Private confirmed waitlist appointment", "Private repeat contact", "Private report appointment note",
      "Private frozen service", repeat.id, repeat.email, pastVisit.id, hidden.id, hidden.email]) expect(body).not.toContain(marker)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)

    await page.getByLabel("Through", { exact: true }).fill(history)
    await page.getByRole("button", { name: "Update report" }).click()
    await expect(page.locator("main:visible").getByRole("alert")).toContainText("Choose a valid range")
    await expect(page.getByRole("heading", { name: "Appointment outcomes" })).toHaveCount(0)

    const staffPage = await openForRole(staff, calendarPath)
    await expect(staffPage.getByRole("link", { name: "Booking reports" })).toBeVisible()
    await staffPage.goto(reportPath)
    await expectTotals(staffPage, { "Total appointments": 7, "Future bookings": 4, Rebookings: 1, "Reserved minutes": 220, "Staff booking": 1 })
    await expect(staffPage.getByText("Scheduled minutes", { exact: true })).toHaveCount(0)
    await expect(staffPage.getByText("Hidden west report venue")).toHaveCount(0)
    await expect(staffPage.getByRole("list", { name: "Upcoming appointments" }).getByRole("listitem")).toHaveCount(4)

    await prisma.practiceMembership.update({ where: { practiceId_userId: { practiceId, userId: staff.id } },
      data: { calendarAccessOverride: { view: noLocations } } })
    await staffPage.reload()
    await expect(staffPage.getByRole("heading", { name: "Booking reports unavailable" })).toBeVisible()
    await expect(staffPage.getByText("Total appointments")).toHaveCount(0)

    const therapistPage = await openForRole(therapist, reportPath)
    await expectTotals(therapistPage, { "Total appointments": 1, "Future bookings": 1, Rebookings: 0, "Reserved minutes": 40 })
    const outsiderPage = await openForRole(outsider, reportPath)
    await expect(outsiderPage.getByRole("heading", { name: "Booking reports unavailable" })).toBeVisible()
    await expect(outsiderPage.getByText("Synthetic report practice")).toHaveCount(0)
  }, () => contexts, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: { in: [practiceId, foreign] } } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: identities.map(({ id }) => id) } } })
    await prisma.user.deleteMany({ where: { id: { in: identities.map(({ id }) => id) } } })
  })
})

/** Shift calendar labels rather than elapsed practice hours, keeping event days stable near DST. */
function offsetDay(date: string, days: number) {
  return new Date(+new Date(`${date}T00:00:00Z`) + days * 24 * 60 * 60_000).toISOString().slice(0, 10)
}

async function expectTotals(page: Page, totals: Record<string, number | string>) {
  for (const [label, value] of Object.entries(totals)) {
    const metric = page.locator("main:visible dt").filter({ hasText: new RegExp(`^${label}$`) }).locator("..").locator("dd:visible")
    await expect.poll(() => metric.allTextContents()).toEqual([String(value)])
  }
}
