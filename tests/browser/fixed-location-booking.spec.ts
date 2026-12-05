import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { sequenceOptionKey } from "../../lib/public-booking-picker.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("staff publish fixed location hours and concurrent client bookings share the provider", async ({ page, context, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Fixed location browser QA needs a base URL.")
  test.setTimeout(150_000)

  const run = randomUUID()
  const owner = { id: `fixed-provider-${run}`, name: "Synthetic provider", email: `fixed-provider-${run}@example.invalid`, authSessionVersion: 0 }
  const practiceId = `fixed-${run}`
  const otherPracticeId = `private-${run}`
  const variantId = `fixed-service-${run}`
  const foreignLocationId = `foreign-venue-${run}`
  const settingsPath = `/calendar/booking?practice=${practiceId}&tab=locations`
  const start = new Date()
  start.setUTCDate(start.getUTCDate() + 2)
  start.setUTCHours(15, 0, 0, 0)
  const date = start.toISOString().slice(0, 10)
  const day = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(start)
  const westZone = "America/Los_Angeles"
  const westHour = (value: Date) => new Intl.DateTimeFormat("en-GB", {
    timeZone: westZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit",
  }).format(value)
  const westOpen = westHour(start)
  const westClose = westHour(new Date(+start + 60 * 60_000))
  const westStartNumber = Number(westOpen.slice(0, 2))
  const westTime = new RegExp(`^${westStartNumber}:00\\sAM–${westStartNumber}:30\\sAM$`)
  const eastTime = /^3:00\sPM–3:30\sPM$/
  const guests = await Promise.all([0, 1].map(() => browser.newContext({
    viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC",
  })))

  async function hydrated(locator: Locator) {
    await expect.poll(() => locator.evaluate((node) =>
      Object.keys(node).some((name) => name.startsWith("__reactProps")),
    )).toBe(true)
  }

  async function addVenue(name: string, address: string, timezone: string, open: string, close: string) {
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Add location", exact: true }) })
    await form.getByLabel("Location name").fill(name)
    await form.getByLabel("Time zone").fill(timezone)
    await form.getByLabel("Public address (optional)").fill(address)
    await form.getByLabel(`${day} opens`).fill(open)
    await form.getByLabel(`${day} closes`).fill(close)
    await form.getByRole("button", { name: "Add location", exact: true }).click()
    await expect(page.getByRole("status").filter({ hasText: "Location saved." })).toBeVisible()
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
  }

  async function chooseTime(client: Page, venue: string, timezone: string, time: RegExp, blocked: RegExp, index: number) {
    await client.goto(`/book/${practiceId}`)
    const locationPicker = client.getByLabel("Booking location", { exact: true })
    await hydrated(locationPicker)
    await locationPicker.selectOption({ label: venue })
    await expect(client.getByText(`Time zone · ${timezone}`)).toBeVisible()
    await client.getByText("Published hours", { exact: true }).click()
    await expect(client.getByRole("listitem").filter({ hasText: day })).toBeVisible()
    await expect(client.getByText("Private clinic title")).toHaveCount(0)
    await client.getByRole("button", { name: "Continue", exact: true }).click()
    await client.getByLabel("Name", { exact: true }).fill(`Synthetic client ${index}`)
    await client.getByLabel("Email", { exact: true }).fill(`fixed-client-${index}-${run}@example.invalid`)
    await client.getByLabel("Phone", { exact: true }).fill("202-555-0100")
    await client.getByRole("button", { name: "Choose time", exact: true }).click()
    const dayColumn = client.locator(`[data-public-booking-day="${date}"]`)
    const datePicker = client.getByRole("button", { name: "Choose availability date" })
    await expect(datePicker).toBeVisible()
    if (!(await dayColumn.isVisible())) {
      await datePicker.click()
      await client.locator(`[role="gridcell"][data-day="${date}"] button`).click()
    }
    await expect(dayColumn).toBeVisible()
    await expect(client.getByRole("button", { name: blocked })).toHaveCount(0)
    await client.getByRole("button", { name: time }).click()
  }

  try {
    await prisma.$transaction([
      prisma.user.create({ data: { ...owner, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
          documentKey: document.key, documentVersion: document.version,
        })) },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } }),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic appointment practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM", enabled: true } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: start.getUTCDay(), startMinute: 900, endMinute: 960, timezone: "UTC" } },
      } }),
      prisma.practice.create({ data: {
        id: otherPracticeId, slug: otherPracticeId, name: "Private clinic title", timezone: "UTC",
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        fixedLocations: { create: { id: foreignLocationId, name: "Private location title", timezone: "UTC", weeklyHours: [], published: true } },
      } }),
      prisma.serviceType.create({ data: {
        practiceId, name: "Synthetic massage", durationMinutes: 30,
        variants: { create: { id: variantId, name: "Synthetic session", durationMinutes: 30, priceCents: 5500 } },
      } }),
      prisma.calendarEvent.create({ data: {
        practiceId: otherPracticeId, ownerUserId: owner.id, title: "Private provider appointment", kind: "PERSONAL",
        startsAt: new Date(+start + 30 * 60_000), endsAt: new Date(+start + 60 * 60_000),
        blocksAvailability: true, status: "ACTIVE", visibility: "PRIVATE", timezone: "UTC",
      } }),
    ])
    await installSignedInSessionCookie(context, baseURL, owner)
    await page.goto(settingsPath)
    await addVenue("East studio", "10 East Street", "UTC", "15:00", "16:00")
    await addVenue("West studio", "20 West Street", westZone, westOpen, westClose)

    const [east, west] = await Promise.all(guests.map((guest) => guest.newPage()))
    const response = await east.request.post(`/api/book/${practiceId}/sequence-options`, {
      data: { primaryServiceVariantId: variantId, requestedPressureLevel: 3, fixedLocationId: foreignLocationId },
    })
    expect(response.status()).toBe(400)
    expect(await response.text()).not.toMatch(/Private (?:clinic|provider|location)/)
    await Promise.all([
      chooseTime(east, "East studio", "UTC", eastTime, /^3:30\sPM–4:00\sPM$/, 0),
      chooseTime(west, "West studio", westZone, westTime,
        new RegExp(`^${westStartNumber}:30\\sAM–${westStartNumber + 1}:00\\sAM$`), 1),
    ])
    await Promise.all([east, west].map((client) => client.getByRole("button", { name: "Book selected time" }).click()))
    const results = await Promise.all([east, west].map(async (client, index) => {
      const receipt = client.getByRole("status").filter({ hasText: "Appointment confirmed" })
      const conflict = client.getByText(/no longer available|choose another time/i).filter({ visible: true })
      await expect(receipt.or(conflict).first()).toBeVisible()
      return { client, receipt, confirmed: await receipt.isVisible(),
        venue: index === 0 ? "East studio" : "West studio", timezone: index === 0 ? "UTC" : westZone }
    }))
    const [winner] = results.filter(({ confirmed }) => confirmed)
    expect(results.filter(({ confirmed }) => confirmed)).toHaveLength(1)
    await expect(winner.receipt.getByText(winner.venue, { exact: true })).toBeVisible()
    await expect(winner.receipt.getByText(`Time zone · ${winner.timezone}`)).toBeVisible()
    await winner.receipt.getByText("Published hours", { exact: true }).click()
    await expect(winner.receipt.getByRole("listitem").filter({ hasText: day })).toBeVisible()

    await winner.receipt.getByRole("link", { name: "Manage booking" }).click()
    await expect(winner.client).toHaveURL(/\/book\/manage\/guest#/)
    await expect(winner.client.getByText(winner.venue, { exact: true })).toBeVisible()
    const venueForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Save location", exact: true }) })
      .filter({ has: page.getByLabel("Location name").and(page.locator(`[value="${winner.venue}"]`)) })
    await venueForm.getByLabel("Location name").fill("Renamed location")
    await venueForm.getByRole("button", { name: "Save location", exact: true }).click()
    await expect(page.getByText("Renamed location", { exact: true }).first()).toBeVisible()
    await winner.client.reload()
    await expect(winner.client.getByText(winner.venue, { exact: true })).toBeVisible()
  } finally {
    await Promise.all(guests.map((guest) => guest.close()))
    await prisma.practice.deleteMany({ where: { id: { in: [practiceId, otherPracticeId] } } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: owner.id } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: owner.id } })
  }
})

test("staff enter a venue-local time and check the provider's practice-local hours", async ({ page, context, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Fixed location browser QA needs a base URL.")
  test.setTimeout(120_000)
  const run = randomUUID()
  const practiceId = `fixed-staff-${run}`
  const venueId = `fixed-staff-venue-${run}`
  const owner = { id: `fixed-staff-owner-${run}`, name: "Synthetic owner", email: `fixed-staff-${run}@example.invalid`, authSessionVersion: 0 }
  const day = new Date(Date.now() + 2 * 86_400_000)
  day.setUTCHours(12, 0, 0, 0)
  const date = day.toISOString().slice(0, 10)
  const practiceZone = "America/New_York"
  const venueZone = "America/Los_Angeles"
  const calendarPath = `/calendar/new/appointment?practice=${practiceId}`
  const main = page.locator("main:visible")

  async function openAppointmentForm() {
    await page.goto(calendarPath)
    const location = main.getByLabel("Appointment location")
    await expect.poll(() => location.evaluate((element) =>
      Object.keys(element).some((name) => name.startsWith("__reactProps")),
    )).toBe(true)
    await location.selectOption(venueId)
    await expect(main.getByText(`Enter the appointment time in ${venueZone}.`)).toBeVisible()
  }

  try {
    await prisma.user.create({ data: {
      ...owner, emailVerified: new Date(),
      legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
        documentKey: key, documentVersion: version,
      })) },
    } })
    await prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Synthetic bi-coastal practice", timezone: practiceZone,
      memberships: { create: { userId: owner.id, role: "OWNER" } },
      fixedLocations: { create: { id: venueId, name: "West studio", timezone: venueZone, published: true,
        weeklyHours: [{ dayOfWeek: day.getUTCDay(), startMinute: 540, endMinute: 1080 }] } },
      availabilityRules: { create: {
        therapistId: owner.id, dayOfWeek: day.getUTCDay(), startMinute: 540, endMinute: 1020, timezone: practiceZone,
      } },
      serviceTypes: { create: { name: "Synthetic massage", durationMinutes: 30,
        variants: { create: { name: "Standard", durationMinutes: 30 } } } },
      clients: { create: { displayName: "Synthetic appointment client" } },
    } })
    await installSignedInSessionCookie(context, baseURL, owner)
    await openAppointmentForm()

    // 4 pm in Los Angeles is already 7 pm in New York, outside the provider's 9–5 day.
    await main.getByLabel("Date and time").fill(`${date}T16:00`)
    await main.getByRole("button", { name: "Create appointment", exact: true }).click()
    await expect(main.getByRole("button", { name: "Create outside availability" })).toBeVisible()
    expect(await prisma.appointment.count({ where: { practiceId } })).toBe(0)
    // Changing the time clears the override. The new venue-local time is covered by the provider.
    await main.getByLabel("Date and time").fill(`${date}T10:00`)
    await main.getByRole("button", { name: "Create appointment", exact: true }).click()
    await expect(page).toHaveURL(/\/calendar\?practice=/)
    const saved = await prisma.appointment.findFirstOrThrow({ where: { practiceId }, include: { event: true } })
    expect(saved).toMatchObject({ fixedLocationId: venueId, bookingTimezone: venueZone, event: { timezone: venueZone } })
    expect(new Intl.DateTimeFormat("en-GB", { timeZone: venueZone, hour: "2-digit", minute: "2-digit" }).format(saved.startsAt)).toBe("10:00")

    await openAppointmentForm()
    await main.getByLabel("Date and time").fill(`${date}T16:00`)
    await main.getByRole("button", { name: "Create appointment", exact: true }).click()
    await main.getByRole("button", { name: "Create outside availability" }).click()
    await expect(page).toHaveURL(/\/calendar\?practice=/)
    const localTime = new Intl.DateTimeFormat("en-GB", { timeZone: venueZone, hour: "2-digit", minute: "2-digit" })
    await expect.poll(async () => (await prisma.appointment.findMany({ where: { practiceId }, orderBy: { startsAt: "asc" } }))
      .map(({ startsAt, fixedLocationId }) => [localTime.format(startsAt), fixedLocationId]), { timeout: 5000 })
      .toEqual([["10:00", venueId], ["16:00", venueId]])
  } finally {
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: owner.id } })
  }
})

test("an individual waitlist keeps required venues and offers a bookable alternative for a preferred venue", async ({ page, browser, baseURL }) => {
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox, "Requires disposable PostgreSQL and loopback SMTP.")
  if (!baseURL || !mailbox) throw new Error("Fixed venue waitlist browser QA needs a base URL and mailbox.")
  test.setTimeout(120_000)

  const run = randomUUID()
  const practiceId = `waitlist-venues-${run}`
  const eastId = `east-${run}`
  const westId = `west-${run}`
  const owner = { id: `venue-provider-${run}`, name: "Synthetic waitlist provider", email: `venue-provider-${run}@example.invalid`, authSessionVersion: 0 }
  const guest = (role: string) => ({ name: `Waitlist ${role}`, email: `venue-${role}-${run}@example.invalid` })
  const strictGuest = guest("required")
  const flexibleGuest = guest("flexible")
  const preferredGuest = guest("preferred")
  const early = new Date(Date.now() + 2 * 86_400_000)
  early.setUTCHours(14, 0, 0, 0)
  const finish = new Date(+early + 30 * 60_000)
  const date = early.toISOString().slice(0, 10)
  const dayOfWeek = early.getUTCDay()
  const strictContext = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US" })
  const flexibleContext = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US" })
  const [strictPage, flexiblePage] = await Promise.all([strictContext.newPage(), flexibleContext.newPage()])

  const openingMessages = async () => (await readFile(mailbox, "utf8")).trim().split("\n").filter(Boolean)
    .map((line) => JSON.parse(line) as { recipient: string; data: string })
    .filter(({ recipient, data }) => recipient.includes(run) && data.includes("/appointment-waitlist/openings/"))
  const linkFrom = (message: string) => message.match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)?.[0]

  async function join(target: Page, who: { name: string; email: string }, preference: "REQUIRED" | "PREFERRED") {
    await target.goto(`/book/${practiceId}`)
    const detailsButton = target.getByRole("button", { name: "Choose time", exact: true })
    await expect(async () => {
      if (!(await detailsButton.isVisible())) await target.getByRole("button", { name: "Continue", exact: true }).click()
      await expect(detailsButton).toBeVisible({ timeout: 600 })
    }).toPass()
    await target.getByLabel("Name", { exact: true }).fill(who.name)
    await target.getByLabel("Email", { exact: true }).fill(who.email)
    await target.getByLabel("Phone", { exact: true }).fill("202-555-0101")
    await detailsButton.click()
    await target.getByLabel("Window 1 starts").fill(`${date}T14:00`)
    await target.getByLabel("Window 1 ends").fill(`${date}T14:30`)
    await target.getByLabel("Waitlist location").selectOption(eastId)
    await target.getByLabel("Location preference").selectOption(preference)
    await target.getByRole("button", { name: "Join waitlist" }).click()
    await expect(target.getByText(`${preference === "REQUIRED" ? "Required" : "Preferred"} location East studio`)).toBeVisible()
  }

  async function reviewGuestClaim(target: Page, who: { name: string; email: string }) {
    await target.getByLabel("Name", { exact: true }).fill(who.name)
    await target.getByLabel("Email", { exact: true }).fill(who.email)
    await target.getByLabel("Phone", { exact: true }).fill("202-555-0101")
    await target.getByRole("button", { name: "Review booking", exact: true }).click()
    await expect(target.getByRole("button", { name: "Book selected time" })).toBeEnabled()
  }

  async function cancelBooking(appointmentId: string) {
    await page.goto(`/calendar/my-bookings?appointment=${appointmentId}`)
    const confirmCancel = page.getByRole("button", { name: "Yes, cancel booking" })
    await expect(async () => {
      if (!(await confirmCancel.isVisible())) await page.getByRole("button", { name: "Cancel booking", exact: true }).click()
      await expect(confirmCancel).toBeVisible({ timeout: 600 })
    }).toPass()
    await confirmCancel.click()
    await expect(page.getByText("Your booking was cancelled.")).toBeVisible()
  }

  try {
    await prisma.user.create({ data: { ...owner, emailVerified: new Date(),
      legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
        documentKey: key, documentVersion: version,
      })) },
    } })
    await prisma.membershipSubscription.create({ data: {
      userId: owner.id, stripeSubscriptionId: `venue-subscription-${run}`, stripeCustomerId: `venue-customer-${run}`,
      membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
    } })
    await prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Synthetic venue waitlist practice", timezone: "UTC", publicLocationLabel: "Original studio",
      bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM", enabled: true } },
      memberships: { create: { userId: owner.id, role: "OWNER" } },
      availabilityRules: { create: { therapistId: owner.id, dayOfWeek, startMinute: 840, endMinute: 1080, timezone: "UTC" } },
      fixedLocations: { create: [
        { id: eastId, name: "East studio", address: "10 East Street", timezone: "UTC", published: true,
          weeklyHours: [{ dayOfWeek, startMinute: 900, endMinute: 1080 }] },
        { id: westId, name: "West studio", address: "20 West Street", timezone: "UTC", published: true,
          weeklyHours: [{ dayOfWeek, startMinute: 840, endMinute: 1080 }] },
      ] },
    } })
    const service = await prisma.serviceType.create({
      data: { practiceId, name: "Synthetic venue massage", durationMinutes: 30,
        variants: { create: { name: "Standard", durationMinutes: 30 } } },
      include: { variants: true },
    })
    const [variant] = service.variants
    const ownerClient = await prisma.practiceClient.create({ data: { practiceId, userId: owner.id } })
    const blockedBooking = (startsAt: Date, endsAt: Date, fixedLocationId: string) => prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: owner.id, kind: "APPOINTMENT", status: "CONFIRMED", title: "Synthetic existing appointment",
      startsAt, endsAt, blocksAvailability: true, timezone: "UTC",
      appointment: { create: { practiceId, therapistId: owner.id, practiceClientId: ownerClient.id, serviceTypeId: service.id,
        serviceVariantId: variant.id, fixedLocationId, startsAt, endsAt, status: "CONFIRMED" } },
    }, include: { appointment: true } })
    const cancelled = await blockedBooking(early, finish, westId)

    await join(strictPage, strictGuest, "REQUIRED")
    await join(flexiblePage, flexibleGuest, "PREFERRED")
    const strictManagement = strictPage.url()
    const flexibleManagement = flexiblePage.url()

    await installSignedInSessionCookie(page.context(), baseURL, owner)
    await cancelBooking(cancelled.appointment!.id)
    await expect.poll(async () => {
      const notices = await prisma.bookingWaitlistOpeningNotice.findMany({
        where: { entry: { practiceId }, startsAt: early },
        select: { recipientEmail: true, fixedLocationId: true },
      })
      return notices
    }).toEqual([{ recipientEmail: flexibleGuest.email, fixedLocationId: westId }])
    await expect.poll(async () => (await openingMessages()).map(({ recipient }) => recipient)).toEqual([flexibleGuest.email])

    const opening = linkFrom((await openingMessages())[0].data)
    expect(opening).toBeTruthy()
    await flexiblePage.goto(opening!)
    await reviewGuestClaim(flexiblePage, flexibleGuest)
    await expect(flexiblePage.getByText("20 West Street", { exact: true }).first()).toBeVisible()
    await expect(flexiblePage.getByText("10 East Street", { exact: true })).toHaveCount(0)
    await flexiblePage.locator('input[name="fixedLocationId"]').evaluate((input: HTMLInputElement, venueId) => {
      input.value = venueId
    }, eastId)
    await flexiblePage.getByRole("button", { name: "Book selected time" }).click()
    await expect(flexiblePage.getByText(/The selected appointment is no longer available/)).toBeVisible()
    await flexiblePage.goto(opening!)
    await reviewGuestClaim(flexiblePage, flexibleGuest)
    await flexiblePage.getByRole("button", { name: "Book selected time" }).click()
    await expect(flexiblePage.locator("main:visible").getByText("Appointment confirmed", { exact: true })).toBeVisible()
    await expect(flexiblePage.locator("main:visible").getByText("West studio", { exact: true })).toBeVisible()

    await flexiblePage.goto(flexibleManagement)
    await expect(flexiblePage.locator("main:visible").getByText("Booked", { exact: true })).toBeVisible()
    await strictPage.goto(strictManagement)
    await expect(strictPage.locator("main:visible").getByText("Active", { exact: true })).toBeVisible()

    // Both venues now fit. The requested venue wins even though East sorts first
    // and the released provider was previously scheduled there.
    const laterStart = new Date(`${date}T15:00:00Z`)
    const laterEnd = new Date(`${date}T15:30:00Z`)
    const earlierBooking = await blockedBooking(laterStart, laterEnd, eastId)
    const preferredClient = await prisma.practiceClient.create({ data: { practiceId, email: preferredGuest.email } })
    await prisma.bookingWaitlistEntry.create({ data: {
      practiceId, practiceClientId: preferredClient.id, requestedPressureLevel: 3, primaryServiceVariantId: variant.id,
      preferredLocationId: westId, locationPreference: "PREFERRED",
      requestWindows: [{ startsAt: laterStart.toISOString(), endsAt: laterEnd.toISOString() }], expiresAt: laterEnd,
    } })
    await cancelBooking(earlierBooking.appointment!.id)
    const findPreferredMessage = async () => (await openingMessages()).find(({ recipient }) => recipient === preferredGuest.email)
    await expect.poll(findPreferredMessage).toBeTruthy()
    await flexiblePage.goto(linkFrom((await findPreferredMessage())!.data)!)
    await reviewGuestClaim(flexiblePage, preferredGuest)
    await expect(flexiblePage.getByText("20 West Street", { exact: true }).first()).toBeVisible()

    // Pre-migration keys have no venue suffix, even when a practice later publishes fixed venues.
    const legacyStart = new Date(`${date}T16:00:00Z`)
    const legacyEnd = new Date(`${date}T16:30:00Z`)
    const legacyGuest = guest("legacy")
    const legacyClient = await prisma.practiceClient.create({ data: { practiceId, email: legacyGuest.email } })
    const legacyEntry = await prisma.bookingWaitlistEntry.create({ data: {
      practiceId, practiceClientId: legacyClient.id, requestedPressureLevel: 3, primaryServiceVariantId: variant.id,
      preferredLocationId: practiceId, locationPreference: "REQUIRED",
    } })
    const legacyNotice = await prisma.bookingWaitlistOpeningNotice.create({ data: {
      releaseEventId: `legacy-${run}`, entryId: legacyEntry.id, recipientEmail: legacyGuest.email,
      startsAt: legacyStart, providerUserId: owner.id,
      optionKey: sequenceOptionKey({ startsAt: legacyStart.toISOString(), items: [{
        providerUserId: owner.id, serviceVariantId: variant.id, startsAt: legacyStart.toISOString(), endsAt: legacyEnd.toISOString(),
      }] }),
    } })
    await flexiblePage.goto(`/appointment-waitlist/openings/${legacyNotice.id}`)
    await reviewGuestClaim(flexiblePage, legacyGuest)
    await expect(flexiblePage.getByText(/East Street|West Street/)).toHaveCount(0)
    await flexiblePage.getByRole("button", { name: "Book selected time" }).click()
    await expect(flexiblePage.locator("main:visible").getByText("Appointment confirmed", { exact: true })).toBeVisible()
    await expect(flexiblePage.locator("main:visible").getByText("Original studio", { exact: true })).toBeVisible()
  } finally {
    await Promise.all([strictContext.close(), flexibleContext.close()])
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: owner.id } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: owner.id } })
  }
})
