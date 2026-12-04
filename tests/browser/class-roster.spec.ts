import { randomUUID } from "node:crypto"
import { expect, test, type Page } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("staff publish a class and concurrent client bookings fill only the available seats", async ({ page, browser, context, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Class roster QA needs a base URL.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const identities = ["Owner", "Instructor", "Staff", "Ada", "Lin", "Visiting client"].map((name, index) => ({
    id: `class-${index}-${run}`, name: `Synthetic ${name}`, email: `class-${index}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const [owner, instructor, staff, ada, lin, visitor] = identities
  const practiceId = `roster-${run}`
  const roomId = `studio-${run}`
  const otherRoomId = `other-room-${run}`
  const classVariantId = `mobility-${run}`
  const massageVariantId = `massage-${run}`
  const bookedDate = new Date()
  bookedDate.setUTCDate(bookedDate.getUTCDate() + 1)
  bookedDate.setUTCHours(9, 0, 0, 0)
  const date = bookedDate.toISOString().slice(0, 10)
  const calendarPath = `/calendar?practice=${practiceId}&date=${date}`
  const bookingPath = `/book/${practiceId}`
  const classTitle = "Synthetic mobility workshop"
  const accounts = await Promise.all([ada, lin, visitor].map(() =>
    browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })))

  try {
    await prisma.$transaction([
      ...identities.map((identity) => prisma.user.create({ data: {
        ...identity, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
          documentKey: document.key, documentVersion: document.version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic class practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM" } },
        memberships: { create: [
          { userId: owner.id, role: "OWNER" }, { userId: instructor.id, role: "THERAPIST" }, { userId: staff.id, role: "STAFF" },
        ] },
        availabilityRules: { create: [owner, instructor].map(({ id }) => ({
          therapistId: id, dayOfWeek: bookedDate.getUTCDay(), startMinute: 9 * 60, endMinute: 12 * 60, timezone: "UTC",
        })) },
      } }),
      prisma.calendarResource.create({ data: { id: roomId, practiceId, name: "Synthetic studio" } }),
      prisma.calendarResource.create({ data: { id: otherRoomId, practiceId, name: "Synthetic annex" } }),
      prisma.serviceType.create({ data: {
        practiceId, name: "Synthetic mobility", durationMinutes: 30, classEligible: true, clientVisible: false,
        variants: { create: { id: classVariantId, name: "Workshop", durationMinutes: 30 } },
      } }),
      prisma.serviceType.create({ data: {
        practiceId, name: "Synthetic massage", durationMinutes: 30,
        variants: { create: [
          { id: massageVariantId, name: "Studio massage", durationMinutes: 30,
            resourceRequirements: { create: { resourceId: roomId } } },
          { name: "Portable massage", durationMinutes: 30 },
        ] },
      } }),
      prisma.userPreference.create({ data: {
        userId: staff.id, calendarPreferences: { providerViewMode: "combined" },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
      } }),
    ])
    await installSignedInSessionCookie(context, baseURL, staff)
    await Promise.all(accounts.map((account, index) => installSignedInSessionCookie(account, baseURL, [ada, lin, visitor][index])))
    const [first, second, outside] = await Promise.all(accounts.map((account) => account.newPage()))

    async function fillClass(target: Page, title: string, starts: string, published = true, room = roomId, teacher = instructor.id) {
      await target.goto(`/calendar/new/class?practice=${practiceId}&startsAt=${date}T${starts}`)
      await target.getByLabel("Class title").fill(title)
      await target.getByLabel("Room or resource").selectOption(room)
      await target.getByLabel("Instructor", { exact: true }).selectOption(teacher)
      await target.getByLabel("Capacity").fill("1")
      if (published) await target.getByLabel("Client-facing class").check()
      await target.getByRole("button", { name: "Create class" }).click()
    }

    async function reviewAppointment(target: Page, massage: string, provider: string, time: RegExp) {
      await target.goto(bookingPath)
      const service = target.getByRole("button", { name: new RegExp(massage) })
      // Wait for the existing booking picker to install its selection handlers.
      await expect.poll(() => service.evaluate((node) =>
        Object.keys(node).some((property) => property.startsWith("__reactProps")),
      )).toBe(true)
      await service.click()
      await target.getByRole("button", { name: "Continue", exact: true }).click()
      await target.getByRole("button", { name: provider, exact: true }).click()
      await target.getByRole("button", { name: "Choose time", exact: true }).click()
      const day = target.locator(`[data-public-booking-day="${date}"]`)
      const datePicker = target.getByRole("button", { name: "Choose availability date" })
      await expect(datePicker).toBeVisible()
      if (!(await day.isVisible())) {
        await datePicker.click()
        await target.locator(`[role="gridcell"][data-day="${date}"] button`).click()
      }
      await expect(day).toBeVisible()
      await target.getByRole("button", { name: time }).click()
      await expect(target.getByRole("button", { name: "Book selected time" })).toBeEnabled()
    }

    // Review two old selections with either the same room or the same instructor.
    const firstTime = /^9:00\sAM–9:30\sAM$/
    await Promise.all([
      reviewAppointment(first, "Studio massage", owner.name, firstTime),
      reviewAppointment(second, "Portable massage", instructor.name, firstTime),
    ])
    await fillClass(page, classTitle, "09:00")
    const rosterContent = page.getByRole("main")
    const roster = rosterContent.getByRole("heading", { name: "Class roster" })
    await expect(roster).toBeVisible()
    const rosterPath = new URL(page.url()).pathname
    await expect(rosterContent.getByText("0 of 1 seats reserved", { exact: true })).toBeVisible()
    await expect(rosterContent.getByText("Synthetic studio", { exact: true })).toBeVisible()
    await outside.goto(rosterPath)
    await expect(outside.getByText("Class roster unavailable")).toBeVisible()

    await page.goto(calendarPath)
    await page.getByRole("link", { name: new RegExp(classTitle) }).click()
    await expect(roster).toBeVisible()
    for (const client of [first, second]) {
      await client.getByRole("button", { name: "Book selected time" }).click()
      await expect(client.getByText(/The selected appointment is no longer available/)).toBeVisible()
    }

    // Book an appointment first, then try to publish classes that share each resource separately.
    await reviewAppointment(first, "Studio massage", owner.name, /^10:00\sAM–10:30\sAM$/)
    await first.getByRole("button", { name: "Book selected time" }).click()
    await expect(first.getByRole("link", { name: "Manage booking" })).toBeVisible()
    await fillClass(page, "Conflicting room", "10:00")
    await expect(page.getByRole("alert").filter({ hasText: "A required room or resource is no longer available." })).toBeVisible()
    await fillClass(page, "Conflicting instructor", "10:00", true, otherRoomId, owner.id)
    await expect(page.getByRole("alert").filter({ hasText: "That calendar time is no longer available." })).toBeVisible()

    await fillClass(page, "Synthetic private workshop", "10:30", false)
    await expect(roster).toBeVisible()

    await Promise.all([first, second].map((client) => client.goto(bookingPath)))
    const reserve = (client: Page) => client.getByRole("button", { name: "Reserve a seat" })
    for (const client of [first, second]) {
      await expect(client.getByRole("heading", { name: classTitle })).toBeVisible()
      await expect(client.getByRole("heading", { name: "Synthetic private workshop" })).toHaveCount(0)
      await expect(reserve(client)).toBeVisible()
    }
    // Hold both browser POSTs at the boundary, then release them together.
    let submitted = 0
    let release: () => void = () => {}
    const bothSubmitted = new Promise<void>((resolve) => { release = resolve })
    await Promise.all([first, second].map((client) => client.route(`**${bookingPath}`, async (route) => {
      if (route.request().method() === "POST") {
        submitted += 1
        if (submitted === 2) release()
        await bothSubmitted
      }
      await route.continue()
    })))
    await Promise.all([first, second].map((client) => reserve(client).click()))
    const outcomes = await Promise.all([first, second].map(async (client) => {
      const accepted = client.getByText("Your seat is reserved.", { exact: true })
      const full = client.getByText("This class is full.", { exact: true })
      await expect(accepted.or(full)).toBeVisible()
      return accepted.isVisible()
    }))
    expect(outcomes.filter(Boolean)).toHaveLength(1)

    const winner = [first, second][outcomes.indexOf(true)]
    await winner.reload()
    await expect(winner.getByText("Your seat is reserved.", { exact: true })).toBeVisible()

    await page.goto(rosterPath)
    await expect(rosterContent.getByText("1 of 1 seats reserved", { exact: true })).toBeVisible()
    await expect(rosterContent.getByText(outcomes[0] ? ada.name : lin.name, { exact: true })).toBeVisible()
    await expect(rosterContent.getByText(outcomes[0] ? lin.name : ada.name, { exact: true })).toHaveCount(0)
    await rosterContent.getByLabel("Attendance").selectOption("ATTENDED")
    await rosterContent.getByRole("button", { name: "Save attendance" }).click()
    await expect(rosterContent.getByText("Attendance saved.", { exact: true })).toBeVisible()
    await page.reload()
    await expect(rosterContent.getByLabel("Attendance")).toHaveValue("ATTENDED")
  } finally {
    await Promise.all(accounts.map((account) => account.close()))
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: identities.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: identities.map(({ id }) => id) } } })
  }
})
