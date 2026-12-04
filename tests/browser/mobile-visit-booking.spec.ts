import { randomUUID } from "node:crypto"
import { expect, test, type BrowserContext, type Page } from "@playwright/test"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("mobile booking reserves travel around private commitments and keeps the address in authorized views", async ({ page, context, browser, baseURL }, testInfo) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Mobile visit Browser-QA requires a base URL.")
  test.setTimeout(150_000)

  const run = randomUUID()
  const owner = { id: `mobile-owner-${run}`, name: "Synthetic mobile provider", email: `mobile-owner-${run}@example.invalid`, authSessionVersion: 0 }
  const staff = { id: `mobile-staff-${run}`, name: "Synthetic office staff", email: `mobile-staff-${run}@example.invalid`, authSessionVersion: 0 }
  const practiceId = `mobile-${run}`
  const otherPracticeId = `mobile-other-${run}`
  const variantId = `mobile-service-${run}`
  const officeId = `mobile-office-${run}`
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const at = (time: string) => new Date(`${date}T${time}:00.000Z`)
  const day = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(at("15:00"))
  const bookingPath = `/book/${practiceId}`
  const availabilityPath = `/api/book/${practiceId}/sequence-options`
  const settingsPath = `/calendar/booking?practice=${practiceId}&tab=locations`
  const calendarPath = `/calendar?practice=${practiceId}&date=${date}`
  const destination = "123 Synthetic Avenue"
  const isMobile = testInfo.project.name === "mobile-chromium"
  const contexts: BrowserContext[] = []

  async function chooseVisit(visitor: Page, index: number, code: string | null) {
    await visitor.goto(bookingPath)
    const location = visitor.getByLabel("Booking location", { exact: true })
    await expect.poll(() => location.evaluate((node) =>
      Object.keys(node).some((property) => property.startsWith("__reactProps")),
    )).toBe(true)
    if (code) {
      await location.selectOption({ label: "Mobile visit" })
      await visitor.getByLabel("Visit ZIP code").fill(code)
    }
    await visitor.getByRole("button", { name: "Continue", exact: true }).click()
    await visitor.getByLabel("Name", { exact: true }).fill(`Synthetic mobile client ${index}`)
    await visitor.getByLabel("Email", { exact: true }).fill(`mobile-client-${index}-${run}@example.invalid`)
    await visitor.getByLabel("Phone", { exact: true }).fill("202-555-0100")
    await visitor.getByRole("button", { name: "Choose time", exact: true }).click()
  }

  async function showDay(visitor: Page) {
    const column = visitor.locator(`[data-public-booking-day="${date}"]`)
    const calendar = visitor.getByRole("button", { name: "Choose availability date" })
    await expect(calendar).toBeVisible()
    if (!(await column.isVisible())) {
      await calendar.click()
      await visitor.locator(`[role="gridcell"][data-day="${date}"] button`).click()
    }
    await expect(column).toBeVisible()
  }

  async function enterDestination(visitor: Page) {
    await visitor.getByLabel("Street address and unit").fill(destination)
    await visitor.getByLabel("City", { exact: true }).fill("Synthetic City")
    await visitor.getByLabel("State abbreviation").fill("OH")
  }

  await withBrowserFixtureCleanup(async () => {
    async function openGuest() {
      const guest = await browser.newContext({
        viewport: page.viewportSize(), isMobile, hasTouch: isMobile, locale: "en-US", timezoneId: "UTC",
      })
      contexts.push(guest)
      return guest.newPage()
    }
    const client = await openGuest()
    const racingMobile = await openGuest()
    const racingOffice = await openGuest()
    const restricted = await browser.newContext({ viewport: page.viewportSize() })
    contexts.push(restricted)
    const staffPage = await restricted.newPage()
    await prisma.$transaction(async (tx) => {
      for (const person of [owner, staff]) await tx.user.create({ data: { ...person, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })
      await tx.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } })
      await tx.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic mobile practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM", enabled: true } },
        memberships: { create: [
          { userId: owner.id, role: "OWNER" },
          { userId: staff.id, role: "STAFF", calendarAccessOverride: {
            view: { allLocations: true, locationIds: [], unassigned: false },
          } },
        ] },
        fixedLocations: { create: { id: officeId, name: "Synthetic office", timezone: "UTC", published: true,
          weeklyHours: [{ dayOfWeek: at("15:00").getUTCDay(), startMinute: 600, endMinute: 1080 }] } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: at("15:00").getUTCDay(), startMinute: 600, endMinute: 1080, timezone: "UTC" } },
        serviceTypes: { create: { name: "Synthetic massage", durationMinutes: 30,
          variants: { create: { id: variantId, name: "Synthetic session", durationMinutes: 30 } } } },
      } })
      await tx.practice.create({ data: {
        id: otherPracticeId, slug: otherPracticeId, name: "Private practice", timezone: "UTC",
        memberships: { create: { userId: owner.id, role: "OWNER" } },
      } })
      await tx.calendarEvent.createMany({ data: [["14:45", "15:00"], ["16:30", "16:45"]].map(([start, end]) => ({
        practiceId: otherPracticeId, ownerUserId: owner.id, title: "Private neighboring commitment", kind: "PERSONAL",
        startsAt: at(start), endsAt: at(end), blocksAvailability: true, status: "ACTIVE",
        visibility: "PRIVATE", timezone: "UTC",
      })) })
    })
    await installSignedInSessionCookie(context, baseURL, owner)
    await page.goto(settingsPath)
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Save mobile visit settings" }) })
    await form.getByLabel("Covered US ZIP codes").fill("44101")
    await form.getByLabel("Travel minutes each way").fill("30")
    await form.getByLabel(owner.name).check()
    await form.getByLabel("Synthetic massage · Synthetic session").check()
    await form.getByLabel(`${day} mobile opens`).fill("10:00")
    await form.getByLabel(`${day} mobile closes`).fill("18:00")
    await form.getByLabel("Offer mobile visits on the booking page").check()
    await form.getByRole("button", { name: "Save mobile visit settings" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Mobile visit settings saved." })).toBeVisible()

    let addressInRead = false
    client.on("request", (request) => {
      const { pathname, searchParams } = new URL(request.url())
      if (pathname !== availabilityPath) return
      if (request.postData()?.includes(destination)
        || Array.from(searchParams).some(([key, value]) => key.includes(destination) || value.includes(destination))) {
        addressInRead = true
      }
    })
    await chooseVisit(client, 0, "99999")
    await expect(client.getByRole("paragraph").filter({ hasText: "Mobile visits are unavailable in this service area." })).toBeVisible()
    await client.getByRole("button", { name: "Change ZIP code" }).click()
    await client.getByLabel("Visit ZIP code").fill("44101")
    await client.getByRole("button", { name: "Continue", exact: true }).click()
    await client.getByRole("button", { name: "Choose time", exact: true }).click()
    await showDay(client)
    await expect(client.getByRole("button", { name: /^3:15\sPM–3:45\sPM$/ })).toHaveCount(0)
    await expect(client.getByRole("button", { name: /^3:45\sPM–4:15\sPM$/ })).toHaveCount(0)
    await client.getByRole("button", { name: /^3:30\sPM–4:00\sPM$/ }).click()
    await enterDestination(client)
    await client.locator('input[name="mobilePostalCode"]').evaluate((input: HTMLInputElement) => { input.value = "99999" })
    await client.getByRole("button", { name: "Book selected time" }).click()
    await expect(client.getByText(/selected appointment is no longer available/i).filter({ visible: true })).toBeVisible()
    await expect(client.getByLabel("Street address and unit")).toHaveValue(destination)
    await expect(client.getByLabel("City", { exact: true })).toHaveValue("Synthetic City")
    await expect(client.getByLabel("State abbreviation")).toHaveValue("OH")
    expect(await prisma.appointment.count({ where: { practiceId } })).toBe(0)
    // Reopen from the public location screen to submit the same time with the supported ZIP.
    await chooseVisit(client, 0, "44101")
    await showDay(client)
    await client.getByRole("button", { name: /^3:30\sPM–4:00\sPM$/ }).click()
    await enterDestination(client)
    await client.getByRole("button", { name: "Book selected time" }).click()
    const receipt = client.getByRole("status").filter({ hasText: "Appointment confirmed" })
    await expect(receipt.getByText(/Arrival.*3:30 PM/)).toBeVisible()
    await expect(receipt.getByText(/Finish.*4:00 PM/)).toBeVisible()
    await expect(receipt.getByText(destination, { exact: false })).toBeVisible()
    expect(addressInRead).toBe(false)
    const booking = await prisma.appointment.findFirstOrThrow({ where: { practiceId, startsAt: at("15:30") }, include: { event: true } })
    expect(booking.endsAt).toEqual(at("16:00"))
    expect(booking.event.startsAt).toEqual(at("15:00"))
    expect(booking.event.endsAt).toEqual(at("16:30"))

    await receipt.getByRole("link", { name: "Manage booking" }).click()
    await expect(client.getByText(destination, { exact: false })).toBeVisible()
    await page.goto(calendarPath)
    const appointmentLabel = new RegExp(`Appointment (progress|details) for ${booking.event.title}`)
    const mobileEvent = `[data-calendar-appointment="${booking.eventId}"]`
    if (isMobile) {
      // The agenda exposes the appointment button without the time grid's sticky overlays.
      await page.getByRole("button", { name: /^Range / }).click()
      await page.getByRole("menuitem", { name: "Agenda", exact: true }).click()
      await expect(page.getByRole("list", { name: "Calendar agenda" })).toBeVisible()
    }
    await page.getByRole("button", { name: appointmentLabel }).and(page.locator(mobileEvent)).click()
    const details = page.getByRole("dialog")
    await expect(details.getByRole("heading", { name: "Mobile visit" })).toBeVisible()
    await expect(details.getByText(destination, { exact: false })).toBeVisible()
    await expect(details.getByText(/Arrival.*3:30 PM/)).toBeVisible()
    await expect(details.getByText(/Finish.*4:00 PM/)).toBeVisible()

    const officeAvailability = await racingOffice.request.post(availabilityPath, {
      data: { primaryServiceVariantId: variantId, requestedPressureLevel: 3, fixedLocationId: officeId },
    })
    expect(officeAvailability.ok()).toBe(true)
    const officeBody = await officeAvailability.text()
    expect(officeBody).not.toContain(destination)
    expect(officeBody).not.toContain("Private neighboring commitment")
    // The sequence endpoint uses the practice's booking window. Require an
    // offered time on the fixture day before checking the missing travel times.
    const { options } = JSON.parse(officeBody) as { options: { startsAt: string }[] }
    const officeStarts = options.map(({ startsAt }) => startsAt).filter((start) => start.startsWith(date))
    expect(officeStarts).toContain(at("12:30").toISOString())
    expect(officeStarts).not.toContain(at("15:00").toISOString())
    expect(officeStarts).not.toContain(at("16:00").toISOString())

    await Promise.all([chooseVisit(racingMobile, 1, "44101"), chooseVisit(racingOffice, 2, null)])
    await Promise.all([showDay(racingMobile), showDay(racingOffice)])
    await racingMobile.getByRole("button", { name: /^12:00\sPM–12:30\sPM$/ }).click()
    await racingOffice.getByRole("button", { name: /^12:30\sPM–1:00\sPM$/ }).click()
    await enterDestination(racingMobile)
    await Promise.all([racingMobile, racingOffice].map((visitor) => visitor.getByRole("button", { name: "Book selected time" }).click()))
    const confirmations = await Promise.all([racingMobile, racingOffice].map(async (visitor) => {
      const confirmed = visitor.getByRole("status").filter({ hasText: "Appointment confirmed" })
      const taken = visitor.getByText(/selected appointment is no longer available/i).filter({ visible: true })
      await expect(confirmed.or(taken).first()).toBeVisible()
      return confirmed.isVisible()
    }))
    expect(confirmations.filter(Boolean)).toHaveLength(1)
    expect(await prisma.appointment.count({ where: { practiceId } })).toBe(2)

    const officeTitle = "Synthetic office appointment"
    await prisma.$transaction(async (tx) => {
      const event = await tx.calendarEvent.create({ data: {
        practiceId, ownerUserId: owner.id, kind: "APPOINTMENT", title: officeTitle, status: "CONFIRMED",
        startsAt: at("17:00"), endsAt: at("17:30"), timezone: "UTC",
      } })
      await tx.appointment.create({ data: {
        eventId: event.id, practiceId, therapistId: owner.id, practiceClientId: booking.practiceClientId,
        serviceTypeId: booking.serviceTypeId, serviceVariantId: variantId, fixedLocationId: officeId,
        startsAt: event.startsAt, endsAt: event.endsAt, status: "CONFIRMED",
      } })
    })
    await installSignedInSessionCookie(restricted, baseURL, staff)
    await staffPage.goto(calendarPath)
    await expect(staffPage.locator(".fc-event").filter({ hasText: officeTitle })).toBeVisible()
    await expect(staffPage.locator(mobileEvent)).toHaveCount(0)
    expect(await staffPage.content()).not.toContain(destination)
  }, () => contexts, async () => {
    await prisma.practice.deleteMany({ where: { id: { in: [practiceId, otherPracticeId] } } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, staff.id] } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, staff.id] } } })
  })
})
