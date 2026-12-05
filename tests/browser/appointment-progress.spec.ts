import { randomUUID } from "node:crypto"
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test"
import { accountClientBookingHref, createClientBookingToken } from "../../lib/client-booking-access"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test.use({ timezoneId: "UTC" })

/** Server-rendered controls can become visible before their React handlers are attached. */
async function clickInteractive(button: Locator) {
  await expect.poll(() => button.evaluate((node) =>
    Object.keys(node).some((property) => property.startsWith("__reactProps")),
  )).toBe(true)
  await button.click()
}

test("account, guest and staff check-ins preserve the reservation and respect Calendar scope", async ({ browser, page, context, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Appointment progress browser QA needs a base URL.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const person = (role: string) => ({
    id: `${role}-${run}`, name: `Synthetic ${role}`, email: `${role}-${run}@example.invalid`, authSessionVersion: 0,
  })
  const owner = person("owner")
  const provider = person("provider")
  const alternate = person("alternate")
  const frontDesk = person("staff")
  const buyer = person("buyer")
  const practiceId = `visit-${run}`
  const privatePracticeId = `private-${run}`
  const identities = [owner, provider, alternate, frontDesk, buyer]
  const calendarPreferences = { defaultRange: "month", providerViewMode: "combined", showStatusBadges: true }
  const contexts: BrowserContext[] = []

  await withBrowserFixtureCleanup(async () => {
    for (let index = 0; index < 4; index++) {
      contexts.push(await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" }))
    }
    const [account, guest, colleague, outside] = contexts
    await prisma.$transaction([
      ...identities.map((identity) => prisma.user.create({ data: {
        ...identity, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
          documentKey: document.key, documentVersion: document.version,
        })) },
        preference: { create: { calendarPreferences } },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Progress practice", timezone: "UTC",
        memberships: { create: [
          { role: "OWNER", userId: owner.id }, { role: "THERAPIST", userId: provider.id },
          { role: "THERAPIST", userId: alternate.id }, { role: "STAFF", userId: frontDesk.id },
        ] },
      } }),
      prisma.practice.create({ data: {
        id: privatePracticeId, slug: privatePracticeId, name: "Other progress practice", timezone: "UTC",
        memberships: { create: [
          { role: "OWNER", userId: alternate.id }, { role: "THERAPIST", userId: provider.id },
        ] },
      } }),
    ])
    const room = await prisma.calendarResource.create({ data: { practiceId, name: "Progress room" } })
    const studio = await prisma.practiceFixedLocation.create({ data: {
      practiceId, name: "Progress studio", timezone: "UTC", weeklyHours: [],
    } })
    const now = Date.now()
    async function visit(title: string, workspace: string, offsetMinutes: number, userId?: string, reserveRoom = false,
      status: "CONFIRMED" | "REQUESTED" = "CONFIRMED", fixedLocationId?: string) {
      const startsAt = new Date(now + offsetMinutes * 60_000)
      const endsAt = new Date(+startsAt + 6 * 60_000)
      const reservationStart = new Date(+startsAt - 60_000)
      const reservationEnd = new Date(+endsAt + 60_000)
      const [practiceClient, serviceType, event] = await prisma.$transaction([
        userId ? prisma.practiceClient.upsert({
          where: { practiceId_userId: { practiceId: workspace, userId } }, update: {},
          create: { practiceId: workspace, userId, displayName: "Account client" },
        }) : prisma.practiceClient.create({ data: { practiceId: workspace, displayName: `Client for ${title}` } }),
        prisma.serviceType.create({ data: { practiceId: workspace, name: title, durationMinutes: 6 } }),
        prisma.calendarEvent.create({ data: {
          title, kind: "APPOINTMENT", status, visibility: "PRACTICE", blocksAvailability: true,
          practiceId: workspace, ownerUserId: provider.id, timezone: "UTC", startsAt: reservationStart, endsAt: reservationEnd,
          ...(reserveRoom && { resourceBookings: { create: { resourceId: room.id, startsAt: reservationStart, endsAt: reservationEnd } } }),
        }, include: { resourceBookings: true } }),
      ])
      const appointment = await prisma.appointment.create({ data: {
        startsAt, endsAt, status, practiceId: workspace, therapistId: provider.id, serviceName: title, fixedLocationId,
        practiceClientId: practiceClient.id, serviceTypeId: serviceType.id, eventId: event.id,
      } })
      return { ...appointment, event }
    }
    const signedInVisit = await visit("Account arrival", practiceId, 1, buyer.id, true)
    const guestVisit = await visit("Guest arrival", practiceId, 9)
    const staffVisit = await visit("Staff arrival", practiceId, 17, undefined, false, "CONFIRMED", studio.id)
    const readOnlyVisit = await visit("Read-only arrival", practiceId, 25, undefined, false, "CONFIRMED", studio.id)
    const requestedVisit = await visit("Unapproved arrival", practiceId, 33, buyer.id, false, "REQUESTED")
    const privateVisit = await visit("Private other-practice arrival", privatePracticeId, 41)
    const calendarDate = signedInVisit.event.startsAt.toISOString().slice(0, 10)
    const calendarPath = `/calendar?practice=${practiceId}&date=${calendarDate}`
    const bookingPath = accountClientBookingHref(signedInVisit.id)

    await Promise.all([
      installSignedInSessionCookie(context, baseURL, frontDesk),
      installSignedInSessionCookie(account, baseURL, buyer),
      installSignedInSessionCookie(colleague, baseURL, alternate),
      installSignedInSessionCookie(outside, baseURL, owner),
    ])
    const [accountPage, guestPage, guestRetry, otherProvider, otherPractice] = await Promise.all([
      account.newPage(), guest.newPage(), guest.newPage(), colleague.newPage(), outside.newPage(),
    ])

    const secret = process.env.AUTH_SECRET!
    const guestToken = createClientBookingToken(guestVisit, new Date(now + 60 * 60_000), secret)
    const guestPath = `/book/manage/guest#${guestToken}`
    await accountPage.goto(bookingPath)
    await clickInteractive(accountPage.getByRole("button", { name: "Check in", exact: true }))
    await expect(accountPage.getByText("Your check-in was recorded.")).toBeVisible()
    await expect(accountPage.getByText("Checked in", { exact: true })).toBeVisible()

    await page.goto(calendarPath)
    async function openAppointment(target: Page, title: string) {
      // FullCalendar owns the event element, so its readiness is observable through the dialog.
      await target.getByRole("button", { name: `Appointment progress for ${title}`, exact: true }).click()
      const dialog = target.getByRole("dialog", { name: "Appointment progress" })
      await expect(dialog).toBeVisible()
      return dialog
    }
    async function closeAppointment(target: Page) {
      await target.getByRole("dialog", { name: "Appointment progress" }).getByRole("button", { name: "Close" }).click()
    }

    const accountProgress = await openAppointment(page, signedInVisit.serviceName!)
    await expect(accountProgress.getByText("Checked in", { exact: true })).toBeVisible()
    await accountProgress.getByRole("button", { name: "Start service" }).click()
    await expect(accountProgress.getByRole("status")).toHaveText("In service")
    await expect(accountProgress.getByRole("button", { name: "Start service" })).toHaveCount(0)
    await closeAppointment(page)
    await expect(page.getByText("In service", { exact: true })).toBeVisible()
    await accountPage.reload()
    await expect(accountPage.getByText("In service", { exact: true })).toBeVisible()

    await Promise.all([guestPage.goto(guestPath), guestRetry.goto(guestPath)])
    const bothCheckInButtons = [guestPage, guestRetry].map((target) => target.getByRole("button", { name: "Check in", exact: true }))
    await Promise.all(bothCheckInButtons.map((button) => expect(button).toBeVisible()))
    await Promise.all(bothCheckInButtons.map(clickInteractive))
    for (const target of [guestPage, guestRetry]) {
      await expect(target.getByText("Your check-in was recorded.")).toBeVisible()
      await expect(target.getByText("Checked in", { exact: true })).toBeVisible()
      await expect(target.getByRole("button", { name: "Start service" })).toHaveCount(0)
    }

    const staffProgress = await openAppointment(page, staffVisit.serviceName!)
    await expect(staffProgress.getByRole("button", { name: "Start service" })).toHaveCount(0)
    await staffProgress.getByRole("button", { name: "Check in", exact: true }).click()
    await expect(staffProgress.getByRole("button", { name: "Start service" })).toBeVisible()

    const permissionsPage = await outside.newPage()
    const permissionsPath = `/calendar/team/permissions?practice=${practiceId}`
    async function allowUnassignedOnly(capability: string, revision: number) {
      await permissionsPage.goto(permissionsPath)
      const form = permissionsPage.getByRole("form", { name: frontDesk.name })
      const section = form.getByRole("group", { name: capability })
      await section.getByLabel("Access").selectOption("selected")
      await section.getByLabel("Include items without a fixed location").check()
      await clickInteractive(form.getByRole("button", { name: "Save permissions" }))
      await expect(permissionsPage).toHaveURL(new RegExp(`saved=${revision}$`))
    }
    // Revoke location changes while the previously authorized dialog is open.
    await allowUnassignedOnly("Booking changes", 1)
    await clickInteractive(staffProgress.getByRole("button", { name: "Start service" }))
    await expect(staffProgress.getByRole("alert")).toHaveText("Appointment progress is unavailable. Refresh Calendar and try again.")
    await page.reload()
    const readOnlyProgress = await openAppointment(page, staffVisit.serviceName!)
    await expect(readOnlyProgress.getByRole("status")).toHaveText("Checked in")
    await expect(readOnlyProgress.getByRole("button", { name: "Start service" })).toHaveCount(0)
    await closeAppointment(page)
    const scheduledProgress = await openAppointment(page, readOnlyVisit.serviceName!)
    await expect(scheduledProgress.getByRole("status")).toHaveText("Scheduled")
    await expect(scheduledProgress.getByRole("button", { name: "Check in" })).toHaveCount(0)
    await closeAppointment(page)
    const staffEntry = page.getByRole("button", { name: `Appointment progress for ${staffVisit.serviceName}`, exact: true })
    await expect(staffEntry.getByText("Checked in", { exact: true })).toBeVisible()
    await expect(page.getByText(privateVisit.serviceName!, { exact: true })).toHaveCount(0)
    await expect(page.getByText("Busy", { exact: true }).first()).toBeVisible()
    await expect(page.getByRole("button", { name: `Appointment progress for ${requestedVisit.serviceName}` })).toHaveCount(0)
    await allowUnassignedOnly("Calendar visibility", 2)
    await page.reload()
    await expect(page.getByText(staffVisit.serviceName!, { exact: true })).toHaveCount(0)

    await otherProvider.goto(calendarPath)
    await expect(otherProvider.getByText(signedInVisit.serviceName!, { exact: true })).toBeVisible()
    await expect(otherProvider.getByRole("button", { name: /Appointment progress/ })).toHaveCount(0)
    await expect(otherProvider.getByText("In service", { exact: true })).toHaveCount(0)
    await otherPractice.goto(`/calendar?practice=${privatePracticeId}&date=${calendarDate}`)
    await expect(otherPractice.getByText(privateVisit.serviceName!, { exact: true })).toHaveCount(0)

    await accountPage.goto(accountClientBookingHref(requestedVisit.id))
    const requestedReceipt = accountPage.locator("main:visible")
    await expect(requestedReceipt.getByText("Awaiting approval or booking setup", { exact: true })).toBeVisible()
    await expect(requestedReceipt.getByRole("button", { name: "Check in", exact: true })).toHaveCount(0)
    await otherPractice.goto(bookingPath)
    await expect(otherPractice.getByRole("main").getByText("This booking is unavailable", { exact: true })).toBeVisible()
    await guestPage.goto(`/book/manage/guest#${guestToken.slice(0, -1)}!`)
    await expect(guestPage.getByRole("main").getByText("This booking link is unavailable", { exact: true })).toBeVisible()

    const stored = await prisma.appointment.findUniqueOrThrow({
      where: { id: signedInVisit.id }, include: { event: { include: { resourceBookings: true } } },
    })
    expect(stored.status).toBe("CONFIRMED")
    expect(stored.clientConfirmedAt).toBeNull()
    expect(stored.checkedInAt).not.toBeNull()
    expect(stored.serviceStartedAt).not.toBeNull()
    expect(stored.event).toEqual(signedInVisit.event)
    expect(await prisma.calendarAuditLog.count({
      where: { eventId: guestVisit.eventId, action: "calendar.appointment.check_in" },
    })).toBe(1)
    expect(await prisma.calendarAuditLog.count({
      where: { eventId: staffVisit.eventId, action: "calendar.appointment.start_service" },
    })).toBe(0)
  }, () => contexts, async () => {
    await prisma.practice.deleteMany({ where: { id: { in: [practiceId, privatePracticeId] } } })
    const userIds = identities.map(({ id }) => id)
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })
})
