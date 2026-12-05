import { randomUUID } from "node:crypto"
import { expect, test, type BrowserContext, type Page } from "@playwright/test"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

async function createPractice() {
  const practiceId = `walk-in-${randomUUID()}`
  const owner = { id: `owner-${practiceId}`, name: "Synthetic owner", email: `${practiceId}@example.invalid`, authSessionVersion: 0 }
  const staff = { id: `staff-${practiceId}`, name: "Synthetic reception", email: `staff-${practiceId}@example.invalid`, authSessionVersion: 0 }
  await prisma.$transaction([
    ...[owner, staff].map((user) => prisma.user.create({ data: {
      ...user, emailVerified: new Date(),
      legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
        documentKey: key, documentVersion: version,
      })) },
    } })),
    prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Synthetic walk-in practice", timezone: "UTC",
      memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: staff.id, role: "STAFF" }] },
    } }),
  ])
  return {
    practiceId, owner, staff,
    path: `/calendar/walk-ins?practice=${practiceId}`,
    async cleanUp() {
      await prisma.practice.delete({ where: { id: practiceId } })
      await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
      await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, staff.id] } } })
      await prisma.user.deleteMany({ where: { id: { in: [owner.id, staff.id] } } })
    },
  }
}

async function addWalkIn(page: Page, name: string, countdown?: string, location?: string) {
  const form = page.locator("main:visible").getByRole("form", { name: "Add walk-in" })
  await form.getByLabel("Client name").fill(name)
  if (countdown) await form.getByLabel("Countdown (minutes)").fill(countdown)
  if (location) await form.getByLabel("Arrival location").selectOption({ label: location })
  await form.getByRole("button", { name: "Add walk-in" }).click()
  const row = page.locator("main:visible").getByRole("article", { name, exact: true })
  await expect(row).toBeVisible()
  return row
}

test("reception can record an arrival, recover its countdown, and mark it left", async ({ page, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Walk-in browser QA requires a base URL.")
  test.setTimeout(90_000)
  const fixture = await createPractice()
  await withBrowserFixtureCleanup(async () => {
    await installSignedInSessionCookie(page.context(), baseURL, fixture.staff)
    await page.clock.install()
    await page.goto(`/calendar?practice=${fixture.practiceId}`)
    const link = page.locator("main:visible").getByRole("link", { name: "Walk-in queue" })
    await expect(link).toHaveAttribute("href", fixture.path)
    await expect(async () => {
      if (!page.url().includes("/calendar/walk-ins")) await link.click({ timeout: 1_000 })
      await expect(page).toHaveURL(new RegExp("/calendar/walk-ins"), { timeout: 2_000 })
    }).toPass({ timeout: 15_000 })

    const form = page.locator("main:visible").getByRole("form", { name: "Add walk-in" })
    await form.getByLabel("Client name").fill("Synthetic arriving client")
    await form.getByLabel("Countdown (minutes)").fill("241")
    await form.evaluate((element) => { (element as HTMLFormElement).noValidate = true })
    await form.getByRole("button", { name: "Add walk-in" }).click()
    await expect(form.getByRole("alert")).toHaveText("Choose a countdown from 1 to 240 minutes.")
    await expect(form.getByLabel("Client name")).toHaveValue("Synthetic arriving client")
    await expect(form.getByLabel("Countdown (minutes)")).toHaveValue("241")
    await form.evaluate((element) => { (element as HTMLFormElement).noValidate = false })

    const row = await addWalkIn(page, "Synthetic arriving client", "15.0")
    await expect(form.getByLabel("Client name")).toHaveValue("")
    await expect(form.getByLabel("Countdown (minutes)")).toHaveValue("")
    await expect(row.getByText("Waiting", { exact: true })).toBeVisible()
    const countdown = row.getByRole("timer")
    await expect(countdown).toHaveText(/(?:15:00|14:[0-5]\d) remaining/)
    const first = await countdown.textContent()
    await expect(countdown).not.toHaveText(first ?? "")
    await page.reload()
    await expect(countdown).toHaveText(/14:[0-5]\d remaining/)
    await page.clock.setSystemTime(Date.now() + 16 * 60_000)
    await page.clock.runFor(1_000)
    await expect(countdown).toHaveText(/14:[0-5]\d remaining/)
    await page.clock.fastForward(16 * 60_000)
    await expect(countdown).toHaveText("Countdown ended")
    await expect(row.getByText("Waiting", { exact: true })).toBeVisible()
    await page.clock.setSystemTime(Date.now())

    await row.getByLabel("Update countdown (minutes)").fill("25.0")
    await row.getByRole("button", { name: "Set countdown" }).click()
    await expect(countdown).toHaveText(/(?:25:00|24:[0-5]\d) remaining/)
    await row.getByLabel("Update countdown (minutes)").fill("")
    await row.getByRole("button", { name: "Clear countdown" }).click()
    await expect(countdown).toHaveCount(0)

    const secondArrival = await addWalkIn(page, "Synthetic arrival without a timer")
    await expect(secondArrival.getByRole("timer")).toHaveCount(0)
    await secondArrival.getByRole("button", { name: "Mark left" }).click()
    await expect(secondArrival.getByText("Left", { exact: true })).toBeVisible()
    await page.reload()
    await expect(secondArrival.getByText("Left", { exact: true })).toBeVisible()
    await expect(secondArrival.getByRole("link", { name: "Book appointment" })).toHaveCount(0)
    await expect(row.getByText("Waiting", { exact: true })).toBeVisible()
  }, () => [], fixture.cleanUp)
})

test("private walk-in booking checks the opening and a repeated submission creates one appointment", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Walk-in browser QA requires a base URL.")
  test.setTimeout(150_000)
  const fixture = await createPractice()
  const { owner, staff, practiceId } = fixture
  const contexts: BrowserContext[] = []
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const dayOfWeek = new Date(date).getUTCDay()
  const start = (time: string) => new Date(`${date}T${time}:00Z`)
  const waitingClient = "Synthetic East arrival"
  const otherClient = "Synthetic West arrival"
  const waitlistClient = "Synthetic advance request"
  const visibleMain = (tab: Page) => tab.locator("main:visible")

  await withBrowserFixtureCleanup(async () => {
    const ownerContext = await browser.newContext({ viewport: page.viewportSize() })
    contexts.push(ownerContext)
    const visitorContext = await browser.newContext({ viewport: page.viewportSize() })
    contexts.push(visitorContext)
    const [east, west, namedResource, busyRoom, freeRoom] = await prisma.$transaction([
      prisma.practiceFixedLocation.create({ data: { practiceId, name: "East studio", timezone: "UTC", published: true,
        weeklyHours: [{ dayOfWeek, startMinute: 540, endMinute: 990 }] } }),
      prisma.practiceFixedLocation.create({ data: { practiceId, name: "West studio", timezone: "UTC", published: true,
        weeklyHours: [{ dayOfWeek, startMinute: 540, endMinute: 1080 }] } }),
      prisma.calendarResource.create({ data: { practiceId, name: "Named warmer" } }),
      prisma.calendarResource.create({ data: { practiceId, name: "Occupied room" } }),
      prisma.calendarResource.create({ data: { practiceId, name: "Available room" } }),
      prisma.bookingPolicy.create({ data: { practiceId, approvalMode: "AUTO_CONFIRM", publicRosterConfigured: true } }),
      prisma.providerBookingPolicy.create({ data: { practiceId, providerUserId: owner.id, displayLabel: owner.name, practitionerSlug: "synthetic-provider" } }),
      prisma.membershipSubscription.create({ data: { userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${practiceId}`,
        stripeCustomerId: `synthetic-customer-${practiceId}`, membershipLevel: "SUPPORTER", status: "active",
        currentPeriodEnd: new Date(Date.now() + 60 * 60_000) } }),
      prisma.therapistAvailabilityRule.create({ data: { practiceId, therapistId: owner.id, dayOfWeek, startMinute: 600, endMinute: 1080, timezone: "UTC" } }),
    ])
    await prisma.practiceMembership.update({ where: { practiceId_userId: { practiceId, userId: staff.id } }, data: { calendarAccessOverride: {
      view: { allLocations: false, locationIds: [east.id], unassigned: false },
      change: { allLocations: false, locationIds: [east.id], unassigned: false },
    } } })
    const pool = await prisma.calendarResourcePool.create({ data: { practiceId, name: "Rooms", nameKey: "rooms",
      members: { create: [busyRoom, freeRoom].map(({ id }) => ({ resourceId: id })) } } })
    const service = await prisma.serviceType.create({ data: { practiceId, name: "Synthetic massage", durationMinutes: 30,
      eligibleProviderIds: [owner.id], variants: { create: { name: "Standard", durationMinutes: 30, bufferAfterMinutes: 15,
        resourceRequirements: { create: { resourceId: namedResource.id } },
        resourcePoolRequirements: { create: { poolId: pool.id } } } } }, include: { variants: true } })
    const waitlist = await prisma.bookingWaitlistEntry.create({ data: { practiceId, createdById: owner.id,
      practiceClientId: (await prisma.practiceClient.create({ data: { practiceId, displayName: waitlistClient } })).id,
      primaryServiceVariantId: service.variants[0].id, requestedPressureLevel: 3, preferredLocationId: east.id } })
    await prisma.$transaction([
      prisma.calendarEvent.create({ data: { practiceId, ownerUserId: owner.id, kind: "PERSONAL", visibility: "PRIVATE",
        title: "Synthetic busy time", startsAt: start("11:00"), endsAt: start("11:30") } }),
      prisma.calendarEvent.create({ data: { practiceId, ownerUserId: staff.id, kind: "PERSONAL", title: "Synthetic room reservation",
        startsAt: start("12:00"), endsAt: start("12:30"),
        resourceBookings: { create: { resourceId: namedResource.id, startsAt: start("12:00"), endsAt: start("12:30") } } } }),
      prisma.calendarEvent.create({ data: { practiceId, ownerUserId: staff.id, kind: "PERSONAL", title: "Occupied pooled room",
        startsAt: start("12:45"), endsAt: start("15:00"),
        resourceBookings: { create: { resourceId: busyRoom.id, startsAt: start("12:45"), endsAt: start("15:00") } } } }),
    ])

    await installSignedInSessionCookie(page.context(), baseURL, staff)
    await installSignedInSessionCookie(ownerContext, baseURL, owner)
    const ownerPage = await ownerContext.newPage()
    await ownerPage.goto(fixture.path)
    const hiddenRow = await addWalkIn(ownerPage, otherClient, undefined, "West studio")
    const foreignComposer = await hiddenRow.getByRole("link", { name: "Book appointment" }).getAttribute("href")

    await page.goto(fixture.path)
    await expect(visibleMain(page).getByText(otherClient)).toHaveCount(0)
    await expect(visibleMain(page).getByText(west.name, { exact: true })).toHaveCount(0)
    await page.goto(foreignComposer!)
    await expect(visibleMain(page).getByText("Return to the queue to view the current status.", { exact: true })).toBeVisible()
    await expect(visibleMain(page).getByText(otherClient)).toHaveCount(0)
    await expect(visibleMain(page).getByRole("button", { name: "Create appointment" })).toHaveCount(0)
    await page.goto(fixture.path)
    const row = await addWalkIn(page, waitingClient)
    const bookingLink = await row.getByRole("link", { name: "Book appointment" }).getAttribute("href")
    await row.getByRole("link", { name: "Book appointment" }).click()
    await expect(visibleMain(page).getByText(waitingClient, { exact: true })).toBeVisible()

    const book = () => visibleMain(page).getByRole("button", { name: "Book walk-in" })
    const reject = async (time: string, message: RegExp) => {
      await page.getByLabel("Date and time").fill(`${date}T${time}`)
      await book().click()
      await expect(visibleMain(page).getByText(message)).toBeVisible()
      await expect(visibleMain(page).getByRole("button", { name: "Create outside availability" })).toHaveCount(0)
      expect(await prisma.practiceWalkIn.count({ where: { practiceId, status: "WAITING", appointmentId: null } })).toBe(2)
    }
    await reject("09:00", /outside the provider/i)
    await reject("11:00", /calendar time is no longer available/i)
    await reject("11:45", /required room or resource.*no longer available/i)
    await reject("16:00", /location is closed/i)

    const retry = await page.context().newPage()
    await retry.goto(bookingLink!)
    // Different open times would both succeed if the server failed to serialize the arrival.
    await page.getByLabel("Date and time").fill(`${date}T13:00`)
    await retry.getByLabel("Date and time").fill(`${date}T14:00`)
    await Promise.all([book().click(), visibleMain(retry).getByRole("button", { name: "Book walk-in" }).click()])
    for (const tab of [page, retry]) {
      await expect(tab).toHaveURL(new RegExp(`/calendar/walk-ins\\?practice=${practiceId}$`))
      await expect(visibleMain(tab).getByRole("article", { name: waitingClient }).getByText("Booked", { exact: true })).toBeVisible()
    }
    const appointments = await prisma.appointment.findMany({ where: { practiceId }, include: {
      practiceClient: true, event: { include: { resourceBookings: true } },
    } })
    expect(appointments).toHaveLength(1)
    expect(appointments[0]).toMatchObject({ fixedLocationId: east.id, therapistId: owner.id, status: "CONFIRMED",
      practiceClient: { displayName: waitingClient, email: null, phone: null, userId: null } })
    expect(appointments[0].event.resourceBookings.map(({ resourceId }) => resourceId).sort()).toEqual([namedResource.id, freeRoom.id].sort())
    expect(await prisma.bookingWaitlistEntry.findUniqueOrThrow({ where: { id: waitlist.id } })).toMatchObject({ status: "OPEN" })
    expect(await prisma.bookingWaitlistOpeningNotice.count({ where: { entryId: waitlist.id } })).toBe(0)

    const visitor = await visitorContext.newPage()
    await visitor.goto(fixture.path)
    await expect(visibleMain(visitor).getByText("Sign in to use the walk-in queue")).toBeVisible()
    await expect(visibleMain(visitor).getByText(waitingClient)).toHaveCount(0)
    await visitor.goto(`/book/${practiceId}`)
    await expect(visibleMain(visitor).getByText("Synthetic massage", { exact: true }).first()).toBeVisible()
    await expect(visibleMain(visitor).getByText(/Synthetic (East|West) arrival/)).toHaveCount(0)
  }, () => contexts, fixture.cleanUp)
})
