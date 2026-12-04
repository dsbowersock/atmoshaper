import { randomUUID } from "node:crypto"
import { devices, expect, test, type Locator, type Page, type Route } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { classSeller, startClassGroupPaymentFixture } from "./class-group-payment-fixture"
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
  const accounts = await Promise.all([ada, lin, visitor, owner].map(() =>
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
        clients: { create: [ada, lin, visitor].map(({ id, name }) => ({ userId: id, displayName: name })) },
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
    await Promise.all(accounts.map((account, index) => installSignedInSessionCookie(account, baseURL, [ada, lin, visitor, owner][index])))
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
    await page.getByRole("link", { name: new RegExp(classTitle) }).press("Enter")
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
    const submitted = new Set<Page>()
    let release: () => void = () => {}
    const bothSubmitted = new Promise<void>((resolve) => { release = resolve })
    await Promise.all([first, second].map((client) => client.route(`**${bookingPath}`, async (route) => {
      if (route.request().method() === "POST") {
        submitted.add(client)
        if (submitted.size === 2) release()
        await bothSubmitted
      }
      await route.continue()
    })))
    await Promise.all([first, second].map((client) => reserve(client).click()))
    const outcomes = await Promise.all([first, second].map(async (client) => {
      const accepted = client.getByText("Your seat is reserved.", { exact: true }).filter({ visible: true })
      const full = client.getByText("This class is full.", { exact: true }).filter({ visible: true })
      await expect(accepted.or(full)).toBeVisible()
      return accepted.isVisible()
    }))
    expect(outcomes.filter(Boolean)).toHaveLength(1)

    const winner = [first, second][outcomes.indexOf(true)]
    await winner.reload()
    await expect(winner.getByText("Your seat is reserved.", { exact: true }).filter({ visible: true })).toBeVisible()

    await page.goto(rosterPath)
    await expect(rosterContent.getByText("1 of 1 seats reserved", { exact: true })).toBeVisible()
    await expect(rosterContent.getByText(outcomes[0] ? ada.name : lin.name, { exact: true })).toBeVisible()
    await expect(rosterContent.getByText(outcomes[0] ? lin.name : ada.name, { exact: true })).toHaveCount(0)
    await rosterContent.getByLabel("Attendance").selectOption("ATTENDED")
    await rosterContent.getByRole("button", { name: "Save attendance" }).click()
    await expect(rosterContent.getByText("Attendance saved.", { exact: true })).toBeVisible()
    await page.reload()
    await expect(rosterContent.getByLabel("Attendance")).toHaveValue("ATTENDED")

    const ownerPage = await accounts[3].newPage()
    await ownerPage.goto(`/calendar/team/permissions?practice=${practiceId}`)
    const grants = ownerPage.getByRole("form", { name: staff.name, exact: true })
    const capacityGrant = grants.getByRole("group", { name: "Override class capacity" })
    const override = (target: Page) => target.getByRole("button", { name: "Reserve additional seat", exact: true })
    async function allowOverride(allowed: boolean) {
      const previous = new URL(ownerPage.url()).searchParams.get("saved")
      await capacityGrant.getByRole("combobox").selectOption(allowed ? "selected" : "inherit")
      if (allowed) await capacityGrant.getByLabel("Include items without a fixed location").check()
      await grants.getByRole("button", { name: "Save permissions" }).click()
      await expect.poll(() => new URL(ownerPage.url()).searchParams.get("saved")).toBe(String(Number(previous) + 1))
    }
    const loser = outcomes[0] ? lin : ada
    async function chooseOverride(target: Page) {
      await target.locator('select[name="clientId"]').selectOption({ label: loser.name })
      await target.getByLabel("Override reason").selectOption({ label: "Room setup verified" })
    }
    await expect(override(page)).toHaveCount(0)
    await allowOverride(true)

    const recentClients = Array.from({ length: 100 }, (_, index) => ({
      id: `${practiceId}-capacity-client-${index}`, practiceId, displayName: `Recent practice client ${index + 1}`,
    }))
    await prisma.practiceClient.createMany({ data: recentClients })
    await page.reload()
    await expect(page.locator('select[name="clientId"] option').filter({ hasText: loser.name })).toHaveCount(0)
    await page.getByRole("link", { name: "More clients" }).click()
    await chooseOverride(page)

    // A stale roster submission cannot read the room reservation after access is revoked.
    await allowOverride(false)
    const eventId = decodeURIComponent(rosterPath.split("/").at(-1)!)
    const { id: reservationId } = await prisma.calendarResourceBooking.findFirstOrThrow({ where: { eventId, resourceId: roomId } })
    const reservation = await prisma.calendarResourceBooking.delete({ where: { id: reservationId } })
    await override(page).click()
    await expect(page.getByText("This class capacity override is unavailable.")).toBeVisible()
    await expect(rosterContent.getByText("1 of 1 seats reserved", { exact: true })).toBeVisible()
    await prisma.practiceClient.deleteMany({ where: { practiceId, id: { in: recentClients.map(({ id }) => id) } } })
    await prisma.calendarResourceBooking.create({ data: reservation })
    await allowOverride(true)
    await page.goto(rosterPath)
    await chooseOverride(page)

    await prisma.calendarResource.update({ where: { id: roomId }, data: { active: false } })
    await override(page).click()
    await expect(page.getByText("The instructor or a required resource is unavailable for this session.")).toBeVisible()
    await prisma.calendarResource.update({ where: { id: roomId }, data: { active: true } })

    const unavailable = await prisma.calendarAvailabilityOverride.create({ data: {
      practiceId, therapistId: instructor.id, date: new Date(date), timezone: "UTC", kind: "CLOSED",
    } })
    await page.reload()
    await chooseOverride(page)
    await override(page).click()
    await expect(page.getByText("The instructor or a required resource is unavailable for this session.")).toBeVisible()
    await prisma.calendarAvailabilityOverride.delete({ where: { id: unavailable.id } })

    // Two submitted copies of one exception hold a single seat and one audit entry.
    const duplicate = await context.newPage()
    await Promise.all([page.reload(), duplicate.goto(rosterPath)])
    await Promise.all([chooseOverride(page), chooseOverride(duplicate)])
    await Promise.all([override(page).click(), override(duplicate).click()])
    await Promise.all([page, duplicate].map((target) => expect(
      target.getByText(/Additional seat reserved|This participant already has a seat/),
    ).toBeVisible()))
    await page.reload()
    await expect(rosterContent.getByText("2 reserved · published capacity 1", { exact: true })).toBeVisible()
    await expect(rosterContent.getByText(loser.name, { exact: true })).toBeVisible()
    await expect(rosterContent.getByLabel("Attendance").nth(0)).toHaveValue("ATTENDED")
    await expect(rosterContent.getByLabel("Attendance").nth(1)).toHaveValue("RESERVED")
    const exceptions = await prisma.calendarAuditLog.findMany({ where: { practiceId, action: "CLASS_CAPACITY_OVERRIDDEN" } })
    expect(exceptions).toHaveLength(1)
    expect(exceptions[0]).toMatchObject({ actorUserId: staff.id, metadata: { capacity: 1, reservedAfter: 2, reason: "room-setup-verified" } })
    await outside.goto(bookingPath)
    await expect(outside.getByText("This class is full.", { exact: true }).filter({ visible: true })).toBeVisible()
    await expect(outside.getByText("Room setup verified", { exact: true })).toHaveCount(0)
  } finally {
    await Promise.all(accounts.map((account) => account.close()))
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: identities.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: identities.map(({ id }) => id) } } })
  }
})

test("staff publish a recurring class and manage each occurrence independently", async ({ page, browser, context, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Recurring class QA needs a base URL.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const [owner, guest, otherGuest] = ["Teacher", "Avery", "Riley"].map((name, index) => ({
    id: `recurring-class-${index}-${run}`, name: `Synthetic ${name}`, email: `recurring-class-${index}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const practiceId = `class-series-${run}`
  const roomId = `class-series-room-${run}`
  const variantId = `class-series-variant-${run}`
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + 2)
  const dates = [0, 7, 14].map((days) => {
    const occurrence = new Date(date)
    occurrence.setUTCDate(date.getUTCDate() + days)
    return occurrence.toISOString().slice(0, 10)
  })
  const accounts = [owner, guest, otherGuest]
  const clientContexts = await Promise.all([guest, otherGuest].map(() =>
    browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })))

  try {
    await prisma.$transaction([
      ...accounts.map((identity) => prisma.user.create({ data: {
        ...identity, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic recurring class practice", timezone: "UTC",
        bookingPolicy: { create: { enabled: true, approvalMode: "AUTO_CONFIRM" } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: {
          therapistId: owner.id, dayOfWeek: date.getUTCDay(), startMinute: 9 * 60, endMinute: 12 * 60, timezone: "UTC",
        } },
      } }),
      prisma.calendarResource.create({ data: { id: roomId, practiceId, name: "Synthetic studio" } }),
      prisma.serviceType.create({ data: {
        practiceId, name: "Synthetic series service", durationMinutes: 30, classEligible: true,
        variants: { create: { id: variantId, name: "Workshop", durationMinutes: 30, bufferBeforeMinutes: 10, bufferAfterMinutes: 5 } },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
      } }),
    ])
    await installSignedInSessionCookie(context, baseURL, owner)
    await Promise.all(clientContexts.map((account, index) => installSignedInSessionCookie(account, baseURL, [guest, otherGuest][index])))

    const title = "Synthetic weekly workshop"
    async function startClass(name: string, startsAt: string) {
      await page.goto(`/calendar/new/class?practice=${practiceId}&startsAt=${startsAt}`)
      await page.getByLabel("Class title").fill(name)
      await page.getByLabel("Service", { exact: true }).selectOption(variantId)
      await page.getByLabel("Room or resource").selectOption(roomId)
      await page.getByLabel("Capacity").fill("1")
      await page.getByLabel("Client-facing class").check()
    }
    const main = page.getByRole("main")
    const roster = main.getByRole("heading", { name: "Class roster" })
    const classOnCalendar = (name: string) => page.getByRole("link", { name: new RegExp(name) })
    const calendarDatePath = (date: string) => `/calendar?practice=${practiceId}&date=${date}`

    await startClass("Conflicting single session", `${dates[1]}T10:00`)
    await page.getByRole("button", { name: "Create class" }).click()
    await expect(roster).toBeVisible()

    async function createSeries(starts: string) {
      await startClass(title, `${dates[0]}T${starts}`)
      await page.getByLabel("Repeat", { exact: true }).selectOption({ label: "Weekly" }, { timeout: 5000 })
      await page.getByLabel("Number of sessions").fill("3")
      await page.getByRole("button", { name: "Create 3 sessions" }).click()
    }
    await createSeries("10:00")
    await expect(main.getByRole("alert")).toContainText(dates[1])
    await page.goto(calendarDatePath(dates[0]))
    await expect(classOnCalendar(title)).toHaveCount(0)

    await createSeries("11:00")
    await expect(roster).toBeVisible()
    const rosterPaths = []
    for (const day of dates) {
      await page.goto(calendarDatePath(day))
      await expect(classOnCalendar(title)).toBeVisible()
      await classOnCalendar(title).press("Enter")
      await expect(roster).toBeVisible()
      await expect(main.getByText("0 of 1 seats reserved", { exact: true })).toBeVisible()
      rosterPaths.push(new URL(page.url()).pathname)
    }
    expect(new Set(rosterPaths).size).toBe(3)

    const bookingPath = `/book/${practiceId}`
    const [firstClient, secondClient] = await Promise.all(clientContexts.map((account) => account.newPage()))
    const sessionCards = (client: Page) => client.getByRole("listitem").filter({
      has: client.getByRole("heading", { name: title, exact: true }),
    })
    await Promise.all([firstClient, secondClient].map((client) => client.goto(bookingPath)))
    await expect(sessionCards(firstClient)).toHaveCount(3)
    await sessionCards(firstClient).nth(0).getByRole("button", { name: "Reserve a seat" }).click()
    await expect(sessionCards(firstClient).nth(0).getByText("Your seat is reserved.")).toBeVisible()
    await expect(sessionCards(firstClient).nth(1).getByRole("button", { name: "Reserve a seat" })).toBeVisible()
    await sessionCards(secondClient).nth(1).getByRole("button", { name: "Reserve a seat" }).click()
    await expect(sessionCards(secondClient).nth(1).getByText("Your seat is reserved.")).toBeVisible()
    await expect(sessionCards(secondClient).nth(2).getByRole("button", { name: "Reserve a seat" })).toBeVisible()

    await page.goto(rosterPaths[0])
    await expect(main.getByRole("listitem").getByText(guest.name, { exact: true })).toBeVisible()
    await expect(main.getByRole("listitem").getByText(otherGuest.name, { exact: true })).toHaveCount(0)
    await expect(main.getByRole("button", { name: "Move this session" })).toHaveCount(0)
    await main.getByLabel("Attendance").selectOption("ATTENDED")
    await main.getByRole("button", { name: "Save attendance" }).click()
    await expect(main.getByText("Attendance saved.", { exact: true })).toBeVisible()

    const seriesNav = main.getByRole("navigation", { name: "Class sessions", exact: true })
    await seriesNav.getByRole("link", { name: /^Session 2 ·/ }).click()
    await expect(main.getByRole("listitem").getByText(otherGuest.name, { exact: true })).toBeVisible()
    await expect(main.getByRole("listitem").getByText(guest.name, { exact: true })).toHaveCount(0)
    await expect(main.getByLabel("Attendance")).toHaveValue("RESERVED")
    await seriesNav.getByRole("link", { name: /^Session 3 ·/ }).click()
    await expect(main.getByText("0 of 1 seats reserved", { exact: true })).toBeVisible()

    await main.getByLabel("New session start").fill(`${dates[1]}T10:00`)
    await main.getByRole("button", { name: "Move this session" }).click()
    await expect(main.getByText("That calendar time is no longer available.", { exact: true })).toBeVisible()
    await main.getByLabel("New session start").fill(`${dates[2]}T10:45`)
    await main.getByRole("button", { name: "Move this session" }).click()
    await expect(main.getByText("Session time updated.", { exact: true })).toBeVisible()
    await expect(main.locator("dl").getByText(/10:45.*11:15/)).toBeVisible()

    await sessionCards(secondClient).nth(2).getByRole("button", { name: "Reserve a seat" }).click()
    await expect(sessionCards(secondClient).nth(2).getByText(/The class time changed/)).toBeVisible()
    await secondClient.reload()
    await expect(sessionCards(secondClient).nth(2).getByText(/10:45.*11:15/)).toBeVisible()
    await expect(sessionCards(secondClient).nth(1).getByText("Your seat is reserved.")).toBeVisible()

    await page.goto(calendarDatePath(dates[2]))
    await classOnCalendar(title).press("Enter")
    await expect(main.locator("dl").getByText(/10:45.*11:15/)).toBeVisible()
    await seriesNav.getByRole("link", { name: /^Session 1 ·/ }).click()
    await expect(main.locator("dl").getByText(/11:00.*11:30/)).toBeVisible()
    await expect(main.getByLabel("Attendance")).toHaveValue("ATTENDED")
  } finally {
    await Promise.all(clientContexts.map((account) => account.close()))
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: accounts.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: accounts.map(({ id }) => id) } } })
  }
})

test("class checkout reserves and settles the whole named group through one original-seller payment", async ({ page, browser, context, baseURL, isMobile }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !process.env.ATMO_SOLO_SWITCH_STRIPE_PORT,
    "Requires the approved local Browser-QA database and inert Stripe listener.")
  if (!baseURL) throw new Error("Group class QA needs a base URL.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const owner = { id: "class-owner-" + run, name: "Synthetic class owner", email: "class-owner-" + run + "@example.invalid", authSessionVersion: 0 }
  const buyers = ["A", "B"].map((label) => ({
    id: `class-buyer-${label}-${run}`, name: "Synthetic payer " + label, email: `class-buyer-${label}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const users = [owner, ...buyers]
  const practiceId = "group-class-" + run
  const roomId = "group-room-" + run
  const classTitle = "Synthetic group mobility"
  const bookedDate = new Date()
  bookedDate.setUTCDate(bookedDate.getUTCDate() + 2)
  bookedDate.setUTCHours(9, 0, 0, 0)
  const date = bookedDate.toISOString().slice(0, 10)
  const bookingPath = "/book/" + practiceId
  const profile = { ...devices[isMobile ? "Pixel 7" : "Desktop Chrome"], timezoneId: "UTC", locale: "en-US" }
  const customerContexts = await Promise.all(buyers.map(() => browser.newContext(profile)))
  const payments = await startClassGroupPaymentFixture()

  try {
    await prisma.$transaction([
      ...users.map((actor) => prisma.user.create({ data: {
        ...actor, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({ documentKey: key, documentVersion: version })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic class studio", timezone: "UTC",
        bookingPolicy: { create: { allowBookingForOthers: true } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: bookedDate.getUTCDay(), startMinute: 540, endMinute: 720, timezone: "UTC" } },
        stripeMerchant: { create: {
          accountId: payments.accountId, sellerIdentityKey: payments.sellerIdentityKey, sellerConfirmedById: owner.id,
          kind: "EXISTING_STANDARD", livemode: false,
        } },
      } }),
      prisma.calendarResource.create({ data: { id: roomId, practiceId, name: "Synthetic class room" } }),
      prisma.serviceType.create({ data: {
        practiceId, name: "Synthetic mobility", durationMinutes: 30, classEligible: true, clientVisible: false,
        variants: { create: { name: "Class", durationMinutes: 30, priceCents: 1500, currency: "USD" } },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: "synthetic-class-sub-" + run, stripeCustomerId: "synthetic-class-customer-" + run,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
      } }),
    ])
    await installSignedInSessionCookie(context, baseURL, owner)
    await Promise.all(customerContexts.map((account, index) => installSignedInSessionCookie(account, baseURL, buyers[index])))
    const clients = await Promise.all(customerContexts.map((account) => account.newPage()))
    await Promise.all(clients.map((client) => payments.intercept(client)))
    await page.goto(`/calendar/new/class?practice=${practiceId}&startsAt=${date}T09:00`)
    await page.getByLabel("Class title").fill(classTitle)
    await page.getByLabel("Room or resource").selectOption(roomId)
    await page.getByLabel("Client-facing class").check()
    const organizerPayment = page.getByRole("radio", { name: "Collect the service price per seat through one Stripe checkout for each group." })
    await organizerPayment.check()
    await page.getByLabel("Repeat", { exact: true }).selectOption("weekly")
    const courseEnrollment = page.getByLabel("Offer enrollment for the full course")
    await courseEnrollment.check()
    await expect(organizerPayment).toHaveCount(0)
    await courseEnrollment.uncheck()
    await expect(organizerPayment).toBeChecked()
    await page.getByLabel("Repeat", { exact: true }).selectOption("none")
    const create = page.getByRole("button", { name: "Create class" })
    await page.getByLabel("Capacity").fill("2147483648")
    await create.click()
    await expect(page.getByRole("alert").filter({ hasText: "Enter a valid seat capacity." })).toBeVisible()
    await expect(organizerPayment).toBeChecked()
    await page.getByLabel("Capacity").fill("3")
    await create.click()
    await expect(page.getByRole("heading", { name: "Class roster" })).toBeVisible()
    const rosterUrl = page.url()

    const names = [["Synthetic Attendee A1", "Synthetic Attendee A2"], ["Synthetic Attendee B1", "Synthetic Attendee B2"]]
    async function fillGroup(client: Page, attendees: string[]) {
      const firstName = client.getByLabel("Attendee 1 name")
      const secondName = client.getByLabel("Attendee 2 name")
      // A streamed page can replace a disclosure opened before hydration.
      await expect(async () => {
        if (!await firstName.isVisible()) await client.getByText("Book class seats", { exact: true }).click()
        await expect(firstName).toBeVisible({ timeout: 500 })
      }).toPass({ timeout: 10_000 })
      await expect(async () => {
        if (!await secondName.isVisible()) await client.getByRole("button", { name: "Add attendee" }).click()
        await expect(secondName).toBeVisible({ timeout: 500 })
      }).toPass({ timeout: 10_000 })
      await firstName.fill(attendees[0])
      await secondName.fill(attendees[1])
      await client.getByLabel("I have each attendee’s permission", { exact: false }).check()
      await expect(client.getByText("Group total $30.00 USD")).toBeVisible()
    }
    const review = (client: Page) => client.getByRole("button", { name: "Review group checkout" })
    await Promise.all(clients.map(async (client, index) => {
      await client.goto(bookingPath)
      await expect(client.getByRole("button", { name: "Reserve a seat", exact: true })).toHaveCount(0)
      await fillGroup(client, names[index])
    }))
    await Promise.all(clients.map((client) => review(client).click()))
    await expect.poll(async () => (await Promise.all(clients.map(async (client) => (
      await client.getByRole("heading", { name: "Review class checkout" }).isVisible()
        || await client.getByText("There are not enough seats for this group.", { exact: false }).isVisible()
    )))).every(Boolean)).toBe(true)
    const winner = clients.findIndex((client) => client.url().includes("/book/class-group/"))
    expect(winner).toBeGreaterThanOrEqual(0)
    const organizer = clients[winner]
    const other = clients[1 - winner]
    const organizerNames = names[winner]
    const receiptUrl = organizer.url()
    await expect(other.getByText("No seats were reserved and no payment was collected.", { exact: false })).toBeVisible()
    await expect(organizer.getByText(classSeller, { exact: true })).toBeVisible()
    await expect(organizer.getByText("$30.00 USD", { exact: true })).toBeVisible()
    expect(payments.checkouts.size).toBe(0)

    await other.goto(receiptUrl)
    await expect(other.getByRole("heading", { name: "Class checkout unavailable" })).toBeVisible()
    await expect(other.getByText(organizerNames[0], { exact: true })).toHaveCount(0)
    await page.reload()
    await expect(page.getByText("0 of 3 seats reserved", { exact: true })).toBeVisible()
    await expect(page.getByText("2 seats held for group checkout.", { exact: true })).toBeVisible()
    await expect(page.getByText(organizerNames[0], { exact: true })).toHaveCount(0)

    const openCheckout = (client: Page) => client.getByRole("button", { name: "Open Stripe Checkout" })
    await openCheckout(organizer).click()
    await expect(organizer.getByText("Stripe could not verify the checkout.", { exact: false })).toBeVisible()
    expect(payments.checkouts.size).toBe(1)
    await page.reload()
    await expect(page.getByText("2 seats held for group checkout.", { exact: true })).toBeVisible()
    const duplicate = await organizer.context().newPage()
    await duplicate.goto(receiptUrl)
    await Promise.all([organizer, duplicate].map((client) => openCheckout(client).click()))
    await Promise.all([organizer, duplicate].map((client) => expect(client.getByRole("heading", { name: "Pay $30.00" })).toBeVisible()))
    expect(payments.checkouts.size).toBe(1)
    expect(organizer.url()).toBe(duplicate.url())

    const firstCheckout = [...payments.checkouts.values()][0]
    expect((await payments.deliver(page, firstCheckout, "checkout.session.completed")).status()).toBe(503)
    await organizer.goto(receiptUrl)
    await organizer.getByRole("button", { name: "Cancel checkout" }).click()
    await expect(organizer.getByText("No payment was collected and these seats are available to book again.")).toBeVisible()
    expect(firstCheckout.status).toBe("expired")
    expect((await payments.deliver(page, firstCheckout, "checkout.session.expired")).status()).toBe(204)
    await page.reload()
    await expect(page.getByText("0 of 3 seats reserved", { exact: true })).toBeVisible()
    await expect(page.getByText(/seats held for group checkout/)).toHaveCount(0)

    await other.goto(bookingPath)
    await fillGroup(other, names[1 - winner])
    await review(other).click()
    await other.getByRole("button", { name: "Open Stripe Checkout" }).click()
    await expect(other.getByRole("heading", { name: "Pay $30.00" })).toBeVisible()
    expect(payments.checkouts.size).toBe(2)
    const current = [...payments.checkouts.values()][1]
    current.status = "paid"
    current.amountReceived = 3000
    expect((await payments.deliver(page, current, "checkout.session.completed", "acct_AnotherMerchant")).status()).toBe(204)
    await page.reload()
    await expect(page.getByText("0 of 3 seats reserved", { exact: true })).toBeVisible()

    current.amountReceived = 1500
    expect((await payments.deliver(page, current, "checkout.session.completed")).status()).toBe(503)
    expect((await payments.deliver(page, firstCheckout, "checkout.session.completed")).status()).toBe(204)
    await page.reload()
    await expect(page.getByText("0 of 3 seats reserved", { exact: true })).toBeVisible()

    current.amountReceived = 3000
    const results = await Promise.all([
      payments.deliver(page, current, "checkout.session.completed"),
      payments.deliver(page, current, "checkout.session.completed"),
      other.goto(new URL(current.returnPath, baseURL).href),
    ])
    expect(results.slice(0, 2).map((response) => response?.status())).toEqual([204, 204])
    await expect(other.getByRole("heading", { name: "Class group receipt" })).toBeVisible()
    await expect(other.getByRole("status").filter({ hasText: "Payment confirmed. All 2 seats are reserved." })).toBeVisible()
    await expect(other.getByText("$30.00 USD", { exact: true }).filter({ visible: true })).toBeVisible()
    await page.goto(rosterUrl)
    await expect(page.getByText("2 of 3 seats reserved", { exact: true })).toBeVisible()
    await expect(page.getByRole("combobox", { name: "Attendance", exact: true })).toHaveCount(2)
    for (const attendee of names[1 - winner]) await expect(page.getByText(attendee, { exact: true })).toBeVisible()
    for (const attendee of organizerNames) await expect(page.getByText(attendee, { exact: true })).toHaveCount(0)
    for (const buyer of buyers) await expect(page.getByText(buyer.name, { exact: true })).toHaveCount(0)
    await expect(page.getByText("$30.00 USD", { exact: true })).toHaveCount(0)
    const firstAttendance = page.getByRole("listitem").filter({ hasText: names[1 - winner][0] })
    const attendance = firstAttendance.getByRole("combobox", { name: "Attendance", exact: true })
    await expect(async () => {
      await attendance.selectOption("ATTENDED")
      await expect(attendance).toHaveValue("ATTENDED", { timeout: 500 })
    }).toPass({ timeout: 10_000 })
    await firstAttendance.getByRole("button", { name: "Save attendance" }).click()
    await expect(firstAttendance.getByText("Attendance saved.", { exact: true })).toBeVisible()
    await page.reload()
    await expect(attendance).toHaveValue("ATTENDED")
  } finally {
    // A failed browser close must still allow payment and database teardown.
    const teardown = await Promise.allSettled([...customerContexts.map((account) => account.close()), payments.close()])
    const errors = teardown.flatMap((result) => result.status === "rejected" ? [result.reason] : [])
    try {
      await prisma.calendarClassGroupOrder.deleteMany({ where: { calendarClass: { event: { practiceId } } } })
      await prisma.practiceStripeMerchant.deleteMany({ where: { practiceId } })
      await prisma.practice.deleteMany({ where: { id: practiceId } })
      const userIds = users.map(({ id }) => id)
      await prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } })
      await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
      await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    } catch (error) {
      errors.push(error)
    }
    if (errors.length) throw new AggregateError(errors, "Class group fixture cleanup failed.")
  }
})

test("course enrollment reserves a place in each session and gives staff a separate roster for each date", async ({ page, browser, context, baseURL, isMobile }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Course enrollment QA needs a base URL.")
  test.setTimeout(240_000)

  const run = randomUUID()
  const identities = ["Course owner", "Course participant", "Drop-in participant", "Other participant"].map((name, index) => ({
    id: `course-${index}-${run}`, name: `Synthetic ${name}`, email: `course-${index}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const [owner, participant, dropIn, other] = identities
  const practiceId = `course-${run}`
  const roomId = `course-room-${run}`
  const serviceId = `course-service-${run}`
  const day = new Date()
  day.setUTCDate(day.getUTCDate() + 2)
  day.setUTCHours(10, 0, 0, 0)
  const date = day.toISOString().slice(0, 10)
  const title = "Synthetic mobility course"
  const bookingPath = `/book/${practiceId}`
  const profile = { ...devices[isMobile ? "Pixel 7" : "Desktop Chrome"], timezoneId: "UTC", locale: "en-US" }
  const accounts = await Promise.all([participant, dropIn, other].map(() => browser.newContext(profile)))

  try {
    await prisma.$transaction([
      ...identities.map((identity) => prisma.user.create({ data: {
        ...identity, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic course practice", timezone: "UTC",
        bookingPolicy: { create: { enabled: true, approvalMode: "AUTO_CONFIRM" } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: {
          therapistId: owner.id, dayOfWeek: day.getUTCDay(), startMinute: 9 * 60, endMinute: 12 * 60, timezone: "UTC",
        } },
      } }),
      prisma.calendarResource.create({ data: { id: roomId, practiceId, name: "Synthetic course room" } }),
      prisma.serviceType.create({ data: {
        practiceId, name: "Synthetic course service", durationMinutes: 30, classEligible: true, clientVisible: false,
        variants: { create: { id: serviceId, name: "Workshop", durationMinutes: 30 } },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-course-sub-${run}`, stripeCustomerId: `synthetic-course-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
      } }),
    ])
    await installSignedInSessionCookie(context, baseURL, owner)
    await Promise.all(accounts.map((account, index) => installSignedInSessionCookie(account, baseURL, [participant, dropIn, other][index])))

    async function publishCourse(name: string, startsAt: string, capacity: string, dropIns: boolean) {
      await page.goto(`/calendar/new/class?practice=${practiceId}&startsAt=${date}T${startsAt}`)
      await page.getByLabel("Class title").fill(name)
      await page.getByLabel("Room or resource").selectOption(roomId)
      await page.getByLabel("Repeat", { exact: true }).selectOption({ label: "Weekly" })
      await page.getByLabel("Number of sessions").fill("3")
      await page.getByLabel("Capacity").fill(capacity)
      await page.getByLabel("Client-facing class").check()
      await page.getByLabel("Offer enrollment for the full course").check()
      if (dropIns) await page.getByLabel("Allow drop-ins for individual sessions").check()
      await page.getByRole("button", { name: "Create 3 sessions" }).click()
      await expect(page.getByRole("heading", { name: "Class roster" })).toBeVisible()
      return page.url()
    }

    const [student, visitor, challenger] = await Promise.all(accounts.map((account) => account.newPage()))
    const course = (client: Page, name = title) => client.getByRole("region", { name, exact: true })
    const enroll = (client: Page, name = title) => course(client, name).getByRole("button", { name: "Enroll in course" })
    const dropInButtons = (client: Page, name = title) => course(client, name).getByRole("button", { name: "Reserve a drop-in seat" })
    const confirmed = (client: Page, name = title) => course(client, name).getByRole("status").filter({ hasText: "Your place in all 3 sessions is reserved." })
    const roster = page.getByRole("main")
    const nav = roster.getByRole("navigation", { name: "Class sessions" })
    const sessionLink = (number: number) => nav.getByRole("link", { name: new RegExp(`^Session ${number} ·`) })
    const seatCount = (count: string) => roster.getByText(count, { exact: true })
    const participantRow = (name: string) => roster.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) })
    async function submitAndExpect(button: Locator, outcome: Locator, prepare?: () => Promise<void>) {
      // A streamed form can appear before its action is ready.
      await expect(async () => {
        if (!await outcome.isVisible()) {
          await prepare?.()
          await button.click({ timeout: 2_000 })
        }
        await expect(outcome).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 20_000 })
    }

    const firstRoster = await publishCourse(title, "10:00", "2", true)
    const retry = await student.context().newPage()
    await Promise.all([student, retry].map((client) => client.goto(bookingPath)))
    await Promise.all([student, retry].map((client) => submitAndExpect(enroll(client), confirmed(client))))
    await retry.close()
    await student.reload()
    await expect(confirmed(student)).toBeVisible()

    await Promise.all([visitor, challenger].map((client) => client.goto(bookingPath)))
    await expect(enroll(challenger)).toBeVisible()
    const reservedDropIn = course(visitor).getByRole("status").filter({ hasText: /^Your seat is reserved/ })
    await submitAndExpect(dropInButtons(visitor).nth(1), reservedDropIn)
    const laterSessionFull = course(challenger).getByRole("alert").filter({ hasText: "At least one session is full. No additional seats were reserved." })
    await submitAndExpect(enroll(challenger), laterSessionFull)

    await page.goto(firstRoster)
    await expect(participantRow(participant.name).getByText("Course enrollment", { exact: true })).toBeVisible()
    await expect(seatCount("1 of 2 seats reserved")).toBeVisible()
    await sessionLink(2).click()
    await expect(participantRow(participant.name)).toBeVisible()
    await expect(participantRow(dropIn.name)).toBeVisible()
    await expect(participantRow(dropIn.name).getByText("Course enrollment", { exact: true })).toHaveCount(0)
    await expect(seatCount("2 of 2 seats reserved")).toBeVisible()
    await sessionLink(3).click()
    await expect(participantRow(participant.name)).toBeVisible()
    await expect(seatCount("1 of 2 seats reserved")).toBeVisible()

    await visitor.reload()
    await submitAndExpect(enroll(visitor), confirmed(visitor))
    await sessionLink(2).click()
    await expect(participantRow(dropIn.name).getByText("Course enrollment", { exact: true })).toBeVisible()
    await expect(seatCount("2 of 2 seats reserved")).toBeVisible()

    const courseOnly = "Synthetic course without drop-ins"
    await publishCourse(courseOnly, "09:00", "1", false)
    await student.reload()
    await expect(enroll(student, courseOnly)).toBeVisible()
    await expect(dropInButtons(student, courseOnly)).toHaveCount(0)

    const raceCourse = "Synthetic last-seat course"
    const raceRoster = await publishCourse(raceCourse, "11:00", "1", true)
    await Promise.all([student, challenger].map((client) => client.goto(bookingPath)))
    await expect(enroll(student, raceCourse)).toBeVisible()

    await sessionLink(3).click()
    await expect(sessionLink(3)).toHaveCount(0)
    const laterDate = new Date(+day + 14 * 86_400_000).toISOString().slice(0, 10)
    await submitAndExpect(roster.getByRole("button", { name: "Move this session" }), roster.locator("dl").getByText(/11:10.*11:40/),
      () => roster.getByLabel("New session start").fill(`${laterDate}T11:10`))
    const changed = course(student, raceCourse).getByRole("alert").filter({ hasText: "The course schedule changed. Refresh the page and review all sessions." })
    await submitAndExpect(enroll(student, raceCourse), changed)
    await expect(seatCount("0 of 1 seats reserved")).toBeVisible()
    await sessionLink(1).click()
    await expect(seatCount("0 of 1 seats reserved")).toBeVisible()

    // Use a course permission change in the disposable fixture to challenge an already-rendered drop-in action.
    const raceEventId = decodeURIComponent(new URL(raceRoster).pathname.split("/").at(-1)!)
    const { seriesId } = await prisma.calendarClass.findUniqueOrThrow({ where: { eventId: raceEventId }, select: { seriesId: true } })
    if (!seriesId) throw new Error("Expected a course series in the local fixture.")
    const allowDropIns = (allowed: boolean) => prisma.calendarClassSeries.update({
      where: { id: seriesId }, data: { courseDropInAllowed: allowed },
    })
    await expect(dropInButtons(challenger, raceCourse)).toHaveCount(3)
    await allowDropIns(false)
    const unavailable = course(challenger, raceCourse).getByRole("alert").filter({ hasText: "This class is unavailable." })
    await submitAndExpect(dropInButtons(challenger, raceCourse).first(), unavailable)
    await allowDropIns(true)

    await Promise.all([student, challenger].map((client) => client.reload()))
    // Release both submissions only after Chromium has dispatched the overlapping requests.
    const competingClients = [student, challenger]
    const bookingRoute = `**${bookingPath}`
    const submissions = new Set<Page>()
    let release!: () => void
    const bothSubmitted = new Promise<void>((resolve) => { release = resolve })
    const holdSubmission = async (route: Route) => {
      if (route.request().method() === "POST") {
        submissions.add(route.request().frame().page())
        if (submissions.size === competingClients.length) release()
        await bothSubmitted
      }
      await route.continue()
    }
    await Promise.all(competingClients.map((client) => client.route(bookingRoute, holdSubmission)))
    try {
      await Promise.all([
        submitAndExpect(enroll(student, raceCourse), confirmed(student, raceCourse).or(
          course(student, raceCourse).getByRole("alert").filter({ hasText: "At least one session is full." }),
        )),
        submitAndExpect(dropInButtons(challenger, raceCourse).last(), course(challenger, raceCourse).getByRole("status")
          .filter({ hasText: /This class is full\.|Your seat is reserved\./ })),
      ])
      expect(submissions.size).toBe(2)
    } finally {
      release()
      await Promise.all(competingClients.map((client) => client.unroute(bookingRoute, holdSubmission)))
    }
    const courseWon = await confirmed(student, raceCourse).isVisible()
    await expect(course(challenger, raceCourse).getByRole("status")
      .filter({ hasText: courseWon ? "This class is full." : "Your seat is reserved." })).toBeVisible()

    await page.goto(raceRoster)
    await expect(seatCount(`${courseWon ? 1 : 0} of 1 seats reserved`)).toBeVisible()
    await sessionLink(2).click()
    await expect(seatCount(`${courseWon ? 1 : 0} of 1 seats reserved`)).toBeVisible()
    await sessionLink(3).click()
    await expect(seatCount("1 of 1 seats reserved")).toBeVisible()
    await expect(participantRow(courseWon ? participant.name : other.name)).toBeVisible()
  } finally {
    await Promise.all(accounts.map((account) => account.close()))
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: identities.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: identities.map(({ id }) => id) } } })
  }
})
