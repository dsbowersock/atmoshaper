import { createHash, randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type BrowserContext, type Page } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"
import { submitOverlappingWaitlistClaims } from "./waitlist-claim-race"
import { startWaitlistSmsCapture } from "./waitlist-sms-capture"

async function continueToBookingDetails(page: Page) {
  const next = page.getByRole("button", { name: "Choose time", exact: true })
  await expect(async () => {
    if (!(await next.isVisible())) await page.getByRole("button", { name: "Continue", exact: true }).click()
    await expect(next).toBeVisible({ timeout: 800 })
  }).toPass()
}

async function showBookingDate(page: Page, date: string) {
  const day = page.locator(`[data-public-booking-day="${date}"]`)
  const datePicker = page.getByRole("button", { name: "Choose availability date" })
  await expect(datePicker).toBeVisible()
  if (!(await day.isVisible())) {
    await datePicker.click()
    await page.locator(`[role="gridcell"][data-day="${date}"] button`).click()
  }
  await expect(day).toBeVisible()
}

async function leaveWaitlist(page: Page) {
  const leave = page.getByRole("main").getByRole("button", { name: "Leave waitlist", exact: true })
  await expect(async () => {
    if (await leave.isVisible()) await leave.click()
    await expect(waitlistStatus(page, "Left waitlist")).toBeVisible({ timeout: 1000 })
  }).toPass()
}

function waitlistStatus(page: Page, status: "Active" | "Booked" | "Expired" | "Left waitlist") {
  return page.getByRole("main").getByText(status, { exact: true })
}

test("clients manage private waitlist entries and matching public and staff bookings close them", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an approved disposable Browser QA database.")
  if (!baseURL) throw new Error("Waitlist browser QA requires a base URL.")
  test.setTimeout(120_000)

  const run = randomUUID()
  const owner = { id: `waitlist-owner-${run}`, name: "Synthetic Waitlist Provider", email: `waitlist-owner-${run}@example.invalid`, authSessionVersion: 0 }
  const account = { id: `waitlist-client-${run}`, name: "Synthetic Waitlist Client", email: `waitlist-client-${run}@example.invalid`, authSessionVersion: 0 }
  const practiceId = `waitlist-${run}`
  const windowDate = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const contexts: BrowserContext[] = []

  await withBrowserFixtureCleanup(async () => {
    const staff = await browser.newContext({ viewport: page.viewportSize() })
    contexts.push(staff)
    const client = await browser.newContext({ viewport: page.viewportSize() })
    contexts.push(client)
    await prisma.$transaction([
      ...[owner, account].map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
          documentKey: document.key, documentVersion: document.version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic Waitlist Studio", timezone: "UTC",
        publicLocationLabel: "Studio A",
        bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM", publicRosterConfigured: true } },
      } }),
      prisma.practiceMembership.create({ data: { practiceId, userId: owner.id, role: "OWNER" } }),
      prisma.providerBookingPolicy.create({ data: { practiceId, providerUserId: owner.id,
        displayLabel: owner.name, practitionerSlug: "synthetic-provider" } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
      } }),
      prisma.therapistAvailabilityRule.create({
        data: { practiceId, therapistId: owner.id, dayOfWeek: new Date(windowDate).getUTCDay(),
          startMinute: 540, endMinute: 720, timezone: "UTC" },
      }),
    ])
    const [service, addOnService] = await prisma.$transaction([
      prisma.serviceType.create({
        data: { practiceId, name: "Synthetic Massage", durationMinutes: 60,
          variants: { create: { name: "Restorative", durationMinutes: 60 } } },
        include: { variants: true },
      }),
      prisma.serviceType.create({ data: { practiceId, name: "Synthetic Stretch", bookingRole: "ADD_ON", durationMinutes: 15,
        variants: { create: { name: "15 minutes", durationMinutes: 15 } } }, include: { variants: true } }),
    ])
    const practiceClient = await prisma.practiceClient.create({ data: { practiceId, userId: account.id } })
    const legacy = await prisma.bookingWaitlistEntry.create({ data: { practiceId, practiceClientId: practiceClient.id, createdById: account.id,
      primaryServiceVariantId: service.variants[0].id, preferredProviderId: owner.id, requestedPressureLevel: 2 } })
    const expired = await prisma.bookingWaitlistEntry.create({ data: { practiceId, practiceClientId: practiceClient.id, createdById: account.id,
      primaryServiceVariantId: service.variants[0].id, requestedPressureLevel: 4, expiresAt: new Date(0) } })

    await page.goto(`/book/${practiceId}`)
    const addOn = page.getByRole("button", { name: /Synthetic Stretch/ })
    await expect(async () => {
      if (await addOn.getAttribute("aria-pressed") !== "true") await addOn.click()
      await expect(addOn).toHaveAttribute("aria-pressed", "true", { timeout: 500 })
    }).toPass()
    await continueToBookingDetails(page)
    await page.getByLabel("Name", { exact: true }).fill("Synthetic Guest")
    await page.getByLabel("Email", { exact: true }).fill(`waitlist-guest-${run}@example.invalid`)
    await page.getByLabel("Phone", { exact: true }).fill("555-0100")
    await page.getByRole("button", { name: "Choose time", exact: true }).click()
    const slot = page.getByRole("button", { name: /9:00 AM.*10:15 AM/ }).first()
    await showBookingDate(page, windowDate)
    await expect(slot).toBeVisible()
    await page.getByLabel("Window 1 starts").fill(`${windowDate}T14:00`)
    await page.getByLabel("Window 1 ends").fill(`${windowDate}T17:00`)
    await page.getByLabel("Waitlist provider").selectOption(owner.id)
    await page.getByLabel("Provider preference", { exact: true }).selectOption("REQUIRED")
    await page.getByLabel("Location preference").selectOption("PREFERRED")
    await page.getByRole("button", { name: "Join waitlist" }).click()

    await expect(page).toHaveURL(/\/appointment-waitlist\//)
    const guestLink = page.url()
    const managementCookies = (await page.context().cookies(guestLink)).filter(({ name }) => name.startsWith("atmo-waitlist-"))
    expect(managementCookies.map(({ httpOnly, path }) => ({ httpOnly, path }))).toEqual([
      { httpOnly: true, path: new URL(guestLink).pathname },
    ])
    await expect(page.getByText("Synthetic Massage · Restorative", { exact: true })).toBeVisible()
    await expect(page.getByText(/Synthetic Stretch · 15 minutes/)).toBeVisible()
    await expect(page.getByText("Required provider Synthetic Waitlist Provider")).toBeVisible()
    await expect(page.getByText("Preferred location Studio A")).toBeVisible()
    await page.reload()
    await expect(page.getByRole("button", { name: "Leave waitlist" })).toBeVisible()

    await installSignedInSessionCookie(client, baseURL, account)
    const clientPage = await client.newPage()
    await clientPage.goto(guestLink)
    await expect(clientPage.getByText("This waitlist entry is unavailable.")).toBeVisible()
    await clientPage.goto(`/appointment-waitlist/${expired.id}`)
    await expect(waitlistStatus(clientPage, "Expired")).toBeVisible()
    await expect(clientPage.getByRole("button", { name: "Leave waitlist" })).toHaveCount(0)
    await clientPage.goto(`/appointment-waitlist/${legacy.id}`)
    await expect(waitlistStatus(clientPage, "Active")).toBeVisible()
    await expect(clientPage.getByText("Preferred provider Synthetic Waitlist Provider")).toBeVisible()
    await leaveWaitlist(clientPage)

    await installSignedInSessionCookie(staff, baseURL, owner)
    const staffPage = await staff.newPage()
    await staffPage.goto(`/calendar/requests?practice=${practiceId}`)
    const staffRequests = staffPage.getByRole("main")
    await expect(staffRequests.getByText("Client: Synthetic Guest")).toBeVisible()
    await expect(staffRequests.getByText("Requested windows (UTC)")).toBeVisible()
    await expect(staffRequests.getByText("Required provider Synthetic Waitlist Provider")).toBeVisible()
    await expect(staffRequests.getByText("Pressure preference: 4")).toHaveCount(0)
    await leaveWaitlist(page)
    await staffPage.reload()
    await expect(staffRequests.getByText("No open waitlist entries.", { exact: true })).toBeVisible()

    const entries = await prisma.$transaction([
      { start: "09:00", end: "10:00", addOns: [] },
      { start: "09:00", end: "10:15", addOns: [addOnService.variants[0].id] },
      { start: "10:30", end: "11:45", addOns: [addOnService.variants[0].id] },
    ].map(({ start, end, addOns }) => prisma.bookingWaitlistEntry.create({ data: {
      practiceId, practiceClientId: practiceClient.id, createdById: account.id,
      primaryServiceVariantId: service.variants[0].id, addOnServiceVariantIds: addOns, requestedPressureLevel: 2,
      providerPreference: "REQUIRED", preferredProviderId: owner.id,
      locationPreference: "REQUIRED", preferredLocationId: practiceId,
      requestWindows: [{ startsAt: `${windowDate}T${start}:00.000Z`, endsAt: `${windowDate}T${end}:00.000Z` }],
      requestTimeZone: "UTC", expiresAt: new Date(`${windowDate}T${end}:00Z`),
    } })))

    await clientPage.goto(`/book/${practiceId}`)
    await continueToBookingDetails(clientPage)
    await clientPage.getByRole("button", { name: "Choose time", exact: true }).click()
    await showBookingDate(clientPage, windowDate)
    await clientPage.getByRole("button", { name: /9:00 AM.*10:00 AM/ }).first().click()
    await clientPage.getByRole("button", { name: "Book selected time" }).click()
    await expect(clientPage.getByRole("link", { name: "Manage booking" })).toBeVisible()
    await clientPage.goto(`/appointment-waitlist/${entries[0].id}`)
    await expect(waitlistStatus(clientPage, "Booked")).toBeVisible()
    await clientPage.goto(`/appointment-waitlist/${entries[1].id}`)
    await expect(waitlistStatus(clientPage, "Active")).toBeVisible()

    await staffPage.goto(`/calendar/new/appointment?practice=${practiceId}`)
    await expect(staffPage.getByText(account.name, { exact: true }).first()).toBeVisible()
    await staffPage.getByRole("button", { name: /Synthetic Stretch/ }).click()
    await staffPage.getByLabel("Date and time").fill(`${windowDate}T10:30`)
    await staffPage.getByRole("button", { name: "Create appointment", exact: true }).click()
    await expect(staffPage).toHaveURL(new RegExp(`/calendar\\?practice=${practiceId}$`))
    await clientPage.goto(`/appointment-waitlist/${entries[2].id}`)
    await expect(waitlistStatus(clientPage, "Booked")).toBeVisible()
    await clientPage.goto(`/appointment-waitlist/${entries[1].id}`)
    await expect(waitlistStatus(clientPage, "Active")).toBeVisible()
  }, () => contexts, async () => {
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, account.id] } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, account.id] } } })
  })
})

test("guest booking approval requires proof from the joining browser before resolving its waitlist entry", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an approved disposable Browser QA database.")
  if (!baseURL) throw new Error("Waitlist browser QA requires a base URL.")
  test.setTimeout(120_000)

  const run = randomUUID()
  const owner = { id: `manual-waitlist-owner-${run}`, name: "Waitlist Staff", email: `manual-waitlist-owner-${run}@example.invalid`, authSessionVersion: 0 }
  const guestEmail = `manual-waitlist-guest-${run}@example.invalid`
  const practiceId = `manual-waitlist-${run}`
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const path = `/book/${practiceId}`
  const contexts: BrowserContext[] = []

  async function openBooking(target: Page) {
    await target.goto(path)
    await continueToBookingDetails(target)
    await target.getByLabel("Name", { exact: true }).fill("Waitlist Guest")
    await target.getByLabel("Email", { exact: true }).fill(guestEmail)
    await target.getByLabel("Phone", { exact: true }).fill("202-555-0100")
    await target.getByRole("button", { name: "Choose time", exact: true }).click()
    await showBookingDate(target, date)
  }

  async function requestTime(target: Page, time: RegExp) {
    await openBooking(target)
    await target.getByRole("button", { name: time }).first().click()
    await target.getByRole("button", { name: "Request selected time" }).click()
    await expect(target.getByRole("link", { name: "Manage booking" })).toBeVisible()
  }

  await withBrowserFixtureCleanup(async () => {
    const staff = await browser.newContext({ viewport: page.viewportSize() })
    contexts.push(staff)
    const elsewhere = await browser.newContext({ viewport: page.viewportSize() })
    contexts.push(elsewhere)
    await prisma.user.create({ data: { ...owner, emailVerified: new Date(),
      legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
        documentKey: key, documentVersion: version,
      })) },
    } })
    await prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Guest Approval Practice", timezone: "UTC",
      bookingPolicy: { create: { approvalMode: "MANUAL" } },
      memberships: { create: { userId: owner.id, role: "OWNER" } },
      availabilityRules: { create: { therapistId: owner.id, dayOfWeek: new Date(date).getUTCDay(),
        startMinute: 540, endMinute: 720, timezone: "UTC" } },
      serviceTypes: { create: { name: "Guest Massage", durationMinutes: 60,
        variants: { create: { name: "One hour", durationMinutes: 60 } } } },
    } })
    await prisma.membershipSubscription.create({ data: {
      userId: owner.id, stripeSubscriptionId: `guest-approval-subscription-${run}`, stripeCustomerId: `guest-approval-customer-${run}`,
      membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
    } })

    await openBooking(page)
    await page.getByLabel("Window 1 starts").fill(`${date}T09:00`)
    await page.getByLabel("Window 1 ends").fill(`${date}T12:00`)
    await page.getByRole("button", { name: "Join waitlist" }).click()
    await expect(page).toHaveURL(/\/appointment-waitlist\//)
    const guestLink = page.url()
    const bookingCookies = (await page.context().cookies(new URL(path, baseURL).href)).filter(({ name }) => name.includes("waitlist-"))
    expect(bookingCookies.map(({ name, httpOnly, path }) => ({ prefix: name.startsWith("atmo-book-waitlist-"), httpOnly, path })))
      .toEqual([{ prefix: true, httpOnly: true, path: "/book" }])

    await installSignedInSessionCookie(staff, baseURL, owner)
    const staffPage = await staff.newPage()
    const requestsPath = `/calendar/requests?practice=${practiceId}`
    await requestTime(await elsewhere.newPage(), /9:00 AM.*10:00 AM/)
    await staffPage.goto(requestsPath)
    await staffPage.getByRole("button", { name: "Confirm", exact: true }).click()
    await expect(staffPage.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(0)
    await page.goto(guestLink)
    await expect(waitlistStatus(page, "Active")).toBeVisible()

    // Existing management links may predate the separately scoped booking cookie.
    await page.context().clearCookies({ name: bookingCookies[0].name })
    await page.getByRole("button", { name: "Back to booking", exact: true }).click()
    await expect(page).toHaveURL(new URL(path, baseURL).href)
    await requestTime(page, /10:00 AM.*11:00 AM/)
    await page.goto(guestLink)
    await expect(waitlistStatus(page, "Active")).toBeVisible()
    await staffPage.reload()
    await staffPage.getByRole("button", { name: "Decline", exact: true }).click()
    await expect(staffPage.getByRole("button", { name: "Decline", exact: true })).toHaveCount(0)
    await page.reload()
    await expect(waitlistStatus(page, "Active")).toBeVisible()

    await requestTime(page, /11:00 AM.*12:00 PM/)
    await staffPage.reload()
    await staffPage.getByRole("button", { name: "Confirm", exact: true }).click()
    await expect(staffPage.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(0)
    await page.goto(guestLink)
    await expect(waitlistStatus(page, "Booked")).toBeVisible()
  }, () => contexts, async () => {
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: owner.id } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: owner.id } })
  })
})

test("a cancellation sends exact openings to category and exact entries and concurrent claims create one approval request", async ({ page, browser, baseURL }) => {
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox, "Requires a disposable database and the loopback SMTP fixture.")
  if (!baseURL || !mailbox) throw new Error("Waitlist browser QA needs a base URL and fixture mailbox.")
  test.setTimeout(120_000)

  const run = randomUUID()
  const identity = (name: string) => ({
    id: `${name}-${run}`, name: `Synthetic ${name}`, email: `${name}-${run}@example.invalid`, authSessionVersion: 0,
  })
  const [owner, customer, first, second, excluded] = ["owner", "cancel", "first", "second", "excluded"].map(identity)
  const users = [owner, customer, first, second, excluded]
  const practiceId = `opening-${run}`
  const startsAt = new Date(Date.now() + 2 * 86_400_000)
  startsAt.setUTCHours(14, 0, 0, 0)
  const endsAt = new Date(+startsAt + 45 * 60_000)
  const contexts: BrowserContext[] = []

  await withBrowserFixtureCleanup(async () => {
    for (const user of [customer, first, second]) {
      const context = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
      contexts.push(context)
      await installSignedInSessionCookie(context, baseURL, user)
    }
    await prisma.$transaction([
      ...users.map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
          documentKey: document.key, documentVersion: document.version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic cancellation practice", timezone: "UTC", publicLocationLabel: "Studio A",
        bookingPolicy: { create: { minNoticeMinutes: 30, approvalMode: "MANUAL", publicRosterConfigured: true, waitlistCategoryRanking: "HIGHEST_PRICE" } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: startsAt.getUTCDay(),
          startMinute: 9 * 60, endMinute: 15 * 60, timezone: "UTC" } },
        providerBookingPolicies: { create: { providerUserId: owner.id, displayLabel: owner.name, practitionerSlug: "synthetic-provider" } },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
      } }),
    ])
    const category = await prisma.serviceCategory.create({ data: {
      practiceId, name: "Massage", nameKey: createHash("sha256").update("massage").digest("hex"),
    } })
    const [primary, addOn] = await prisma.$transaction([
      prisma.serviceType.create({ data: { practiceId, categoryId: category.id, name: "Synthetic massage", durationMinutes: 30,
        cancellationPolicy: "Contact the practice before changing your appointment.",
        variants: { create: [
          { name: "Restorative", durationMinutes: 30, bufferBeforeMinutes: 15, priceCents: 6000 },
          { name: "Premium", durationMinutes: 30, bufferBeforeMinutes: 15, priceCents: 9000 },
        ] } }, include: { variants: true } }),
      prisma.serviceType.create({ data: { practiceId, name: "Synthetic stretch", durationMinutes: 15, bookingRole: "ADD_ON",
        variants: { create: { name: "Stretch", durationMinutes: 15 } } }, include: { variants: true } }),
    ])
    const standard = primary.variants.find(({ name }) => name === "Restorative")!
    const practiceClient = await prisma.practiceClient.create({ data: { practiceId, userId: customer.id } })
    const event = await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: owner.id, title: "Synthetic massage", startsAt: new Date(+startsAt - 15 * 60_000), endsAt,
      kind: "APPOINTMENT", status: "CONFIRMED", timezone: "UTC", visibility: "PRACTICE", blocksAvailability: true,
    } })
    const appointment = await prisma.appointment.create({ data: {
      practiceId, therapistId: owner.id, practiceClientId: practiceClient.id, eventId: event.id, serviceTypeId: primary.id,
      serviceVariantId: standard.id, startsAt, endsAt, status: "CONFIRMED",
    } })
    for (const user of [first, second, excluded]) {
      const client = await prisma.practiceClient.create({ data: { practiceId, userId: user.id } })
      const window = user === excluded
        ? { startsAt: new Date(+startsAt - 90 * 60_000), endsAt: new Date(+startsAt - 45 * 60_000) }
        : { startsAt, endsAt }
      await prisma.bookingWaitlistEntry.createMany({ data: Array.from({ length: user === first ? 2 : 1 }, () => ({
        practiceId, practiceClientId: client.id, createdById: user.id,
        ...(user === first ? { requestedCategoryId: category.id } : { primaryServiceVariantId: standard.id }),
        addOnServiceVariantIds: [addOn.variants[0].id], requestedPressureLevel: 3,
        preferredProviderId: owner.id, providerPreference: user === first ? "REQUIRED" : "PREFERRED",
        preferredLocationId: practiceId, locationPreference: "REQUIRED",
        requestWindows: [{ startsAt: window.startsAt.toISOString(), endsAt: window.endsAt.toISOString() }],
        expiresAt: window.endsAt, requestTimeZone: "UTC",
      })) })
    }

    const [canceller, claimantOne, claimantTwo, replay] = await Promise.all([...contexts, contexts[0]].map((context) => context.newPage()))
    const bookingPath = `/calendar/my-bookings?appointment=${appointment.id}`
    await Promise.all([canceller, replay].map(async (tab) => {
      await tab.goto(bookingPath)
      const cancel = tab.getByRole("button", { name: "Cancel booking", exact: true })
      const confirmCancel = tab.getByRole("button", { name: "Yes, cancel booking" })
      await expect(async () => {
        if (!(await confirmCancel.isVisible())) await cancel.click()
        await expect(confirmCancel).toBeVisible({ timeout: 400 })
      }).toPass()
    }))
    await canceller.getByRole("button", { name: "Yes, cancel booking" }).click()
    await expect(canceller.getByText("Your booking was cancelled.")).toBeVisible()
    await replay.getByRole("button", { name: "Yes, cancel booking" }).click()
    await expect(replay.getByText("Cancelled", { exact: true })).toBeVisible()

    async function readMessages() {
      const contents = await readFile(mailbox!, "utf8")
      return contents.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line) as { recipient: string; data: string })
        .filter(({ recipient }) => recipient.includes(run))
    }

    await expect.poll(async () => (await readMessages()).map(({ recipient }) => recipient).sort()).toEqual([first.email, second.email])
    const messages = await readMessages()
    const opening = (recipient: string) => messages.find((message) => message.recipient === recipient)?.data
      .match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)?.[0]
    expect(opening(first.email)).toBeTruthy()
    expect(opening(second.email)).toBeTruthy()

    await claimantTwo.goto(opening(first.email)!)
    await expect(claimantTwo.getByText("This waitlist opening is unavailable.")).toBeVisible()
    await Promise.all([claimantOne.goto(opening(first.email)!), claimantTwo.goto(opening(second.email)!)])
    await expect(claimantOne.getByRole("main").getByText(/Synthetic massage · Premium/)).toBeVisible()
    await expect(claimantTwo.getByRole("main").getByText(/Synthetic massage · Restorative/)).toBeVisible()
    for (const claimant of [claimantOne, claimantTwo]) {
      await expect(claimant.getByText(/2:00 PM/).first()).toBeVisible()
      await expect(claimant.getByText("Synthetic stretch", { exact: false }).first()).toBeVisible()
      await expect(claimant.getByText(/Contact the practice before changing/)).toBeVisible()
      await expect(claimant.getByRole("button", { name: "Request selected time" })).toBeEnabled()
    }
    await submitOverlappingWaitlistClaims(owner.id, [claimantOne, claimantTwo].map((claimant) => (
      claimant.getByRole("button", { name: "Request selected time" })
    )))
    const claimants = [claimantOne, claimantTwo]
    const requested = claimants.map((claimant) => claimant.getByText("Appointment request sent", { exact: true }))
    const unavailable = claimants.map((claimant) => claimant.getByText(/The selected appointment is no longer available/))
    await expect.poll(async () => (await Promise.all(requested.map((result) => result.isVisible()))).filter(Boolean).length).toBe(1)
    await expect.poll(async () => (await Promise.all(unavailable.map((result) => result.isVisible()))).filter(Boolean).length).toBe(1)
    const winner = (await requested[0].isVisible()) ? claimantOne : claimantTwo
    const other = winner === claimantOne ? claimantTwo : claimantOne
    await winner.getByRole("link", { name: "Manage booking" }).click()
    await expect(winner.getByText("Awaiting approval or booking setup", { exact: true }).first()).toBeVisible()
    await winner.goto("/appointment-waitlist")
    await expect(waitlistStatus(winner, "Active").first()).toBeVisible()

    await installSignedInSessionCookie(page.context(), baseURL, owner)
    await page.goto(`/calendar/requests?practice=${practiceId}`)
    const confirm = page.getByRole("main").getByRole("button", { name: "Confirm", exact: true })
    await expect(confirm).toHaveCount(2)
    await confirm.first().click()
    await expect(confirm).toHaveCount(1)
    await winner.reload()
    await expect(waitlistStatus(winner, "Active").first()).toBeVisible()
    await confirm.click()
    await expect(confirm).toHaveCount(0)
    await winner.reload()
    await expect(waitlistStatus(winner, "Booked").first()).toBeVisible()
    await expect(waitlistStatus(winner, "Active")).toHaveCount(0)
    await other.goto("/appointment-waitlist")
    await expect(waitlistStatus(other, "Active").first()).toBeVisible()
    await winner.goto(opening((winner === claimantOne ? first : second).email)!)
    await expect(winner.getByRole("link", { name: "Manage booking" })).toBeVisible()
    await expect(winner.getByRole("button", { name: "Request selected time" })).toHaveCount(0)
    expect(await readMessages()).toHaveLength(2)
  }, () => contexts, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } })
  })
})

test("waitlist notices honor selected channels, replay once, and stop after withdrawal or leaving", async ({ page, browser, baseURL }) => {
  const smsEndpoint = process.env.ATMO_WAITLIST_SMS_TEST_URL
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  const sweepSecret = process.env.ATMO_APPOINTMENT_WAITLIST_SWEEP_SECRET
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !smsEndpoint || !mailbox || !sweepSecret,
    "Requires a disposable database and the controlled SMS, SMTP, and sweep fixtures.")
  if (!baseURL || !smsEndpoint || !mailbox || !sweepSecret) throw new Error("Waitlist SMS QA requires loopback fixtures.")
  test.setTimeout(120_000)

  const run = randomUUID()
  const identity = (name: string) => ({
    id: `sms-${name}-${run}`, name: `Synthetic SMS ${name}`, email: `sms-${name}-${run}@example.invalid`, authSessionVersion: 0,
  })
  const [owner, customer, both, emailOnly, smsOnly] = ["owner", "customer", "both", "email", "text"].map(identity)
  const users = [owner, customer, both, emailOnly, smsOnly]
  const practiceId = `sms-notice-${run}`
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const starts = [new Date(`${date}T14:00:00.000Z`), new Date(`${date}T15:00:00.000Z`)]
  const contexts: BrowserContext[] = []
  let smsCapture: Awaited<ReturnType<typeof startWaitlistSmsCapture>> | undefined

  await withBrowserFixtureCleanup(async () => {
    for (const user of users) {
      const context = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
      contexts.push(context)
      await installSignedInSessionCookie(context, baseURL, user)
    }
    smsCapture = await startWaitlistSmsCapture(smsEndpoint)
    const { texts } = smsCapture

    await prisma.$transaction([
      ...users.map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
          documentKey: document.key, documentVersion: document.version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic SMS practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM", publicRosterConfigured: true } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: starts[0].getUTCDay(),
          startMinute: 13 * 60, endMinute: 17 * 60, timezone: "UTC" } },
        providerBookingPolicies: { create: { providerUserId: owner.id, displayLabel: owner.name, practitionerSlug: "sms-provider" } },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-sms-sub-${run}`, stripeCustomerId: `synthetic-sms-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
      } }),
    ])
    const service = await prisma.serviceType.create({ data: {
      practiceId, name: "Synthetic SMS session", durationMinutes: 30,
      variants: { create: { name: "30 minutes", durationMinutes: 30 } },
    }, include: { variants: true } })
    const practiceClient = await prisma.practiceClient.create({ data: { practiceId, userId: customer.id } })
    const appointments = []
    for (const startsAt of starts) {
      const endsAt = new Date(+startsAt + 30 * 60_000)
      const event = await prisma.calendarEvent.create({ data: {
        practiceId, ownerUserId: owner.id, title: "Synthetic SMS appointment", startsAt, endsAt,
        kind: "APPOINTMENT", status: "CONFIRMED", timezone: "UTC", visibility: "PRACTICE", blocksAvailability: true,
      } })
      appointments.push(await prisma.appointment.create({ data: {
        practiceId, therapistId: owner.id, practiceClientId: practiceClient.id, eventId: event.id,
        serviceTypeId: service.id, serviceVariantId: service.variants[0].id, startsAt, endsAt, status: "CONFIRMED",
      } }))
    }
    const [staff, canceller, bothPage, emailPage, smsPage] = await Promise.all(contexts.map((context) => context.newPage()))

    const bothNumber = "+12025550166"
    const smsOnlyNumber = "+12025550167"
    const entrants = [
      { tab: emailPage, channel: "EMAIL", phone: "", label: "Email" },
      { tab: smsPage, channel: "SMS", phone: smsOnlyNumber, label: "SMS" },
      { tab: bothPage, channel: "BOTH", phone: bothNumber, label: "Email and SMS" },
    ]
    for (const { tab, channel, phone, label } of entrants) {
      await tab.goto(`/book/${practiceId}`)
      await continueToBookingDetails(tab)
      await tab.getByRole("button", { name: "Choose time", exact: true }).click()
      await showBookingDate(tab, date)
      await tab.getByLabel("Window 1 starts").fill(`${date}T14:00`)
      await tab.getByLabel("Window 1 ends").fill(`${date}T16:45`)
      await tab.getByRole("combobox", { name: "Opening notices" }).selectOption(channel)
      if (phone) {
        await tab.getByLabel("Mobile number for notices").fill(phone)
        await expect(tab.getByRole("checkbox", { name: /I agree to receive waitlist/ })).not.toBeChecked()
        await tab.getByRole("checkbox", { name: /I agree to receive waitlist/ }).check()
      }
      await tab.getByRole("button", { name: "Join waitlist" }).click()
      await expect(tab.getByText(`Opening notices ${label}`, { exact: true })).toBeVisible()
    }
    const bothEntry = bothPage.url()
    const smsEntry = smsPage.url()
    await staff.goto(`/calendar/requests?practice=${practiceId}`)
    for (const user of [both, emailOnly, smsOnly]) await expect(staff.getByText(`Client: ${user.name}`)).toBeVisible()

    async function cancel(appointmentId: string) {
      await canceller.goto(`/calendar/my-bookings?appointment=${appointmentId}`)
      const cancel = canceller.getByRole("button", { name: "Cancel booking", exact: true })
      const confirm = canceller.getByRole("button", { name: "Yes, cancel booking" })
      await expect(async () => {
        if (!(await confirm.isVisible())) await cancel.click()
        await expect(confirm).toBeVisible({ timeout: 400 })
      }).toPass()
      await confirm.click()
      await expect(canceller.getByText("Your booking was cancelled.")).toBeVisible()
    }
    async function emails() {
      const contents = await readFile(mailbox!, "utf8")
      return contents.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line) as { recipient: string; data: string })
        .filter(({ recipient, data }) => recipient.includes(run) && data.includes("/appointment-waitlist/openings/"))
    }
    await cancel(appointments[0].id)
    await expect.poll(async () => (await emails()).map(({ recipient }) => recipient).sort()).toEqual([both.email, emailOnly.email])
    await expect.poll(() => texts.map(({ to }) => to).sort()).toEqual([bothNumber, smsOnlyNumber])
    const text = texts.find(({ to }) => to === smsOnlyNumber)!
    const bothText = texts.find(({ to }) => to === bothNumber)!
    const opening = /https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[a-f0-9-]{36}\b/
    const leave = /https?:\/\/[^\s]+\/appointment-waitlist\/leave\/[a-f0-9-]{36}\.[a-f0-9]{64}\b/
    const bothMail = (await emails()).find(({ recipient }) => recipient === both.email)!.data.replace(/=\r?\n/g, "")
    for (const pattern of [opening, leave]) {
      const smsLink = bothText.message.match(pattern)?.[0]
      const emailLink = bothMail.match(pattern)?.[0]
      expect(smsLink, "BOTH recipient's SMS link").toBeDefined()
      expect(emailLink, "BOTH recipient's email link").toBeDefined()
      expect(smsLink).toBe(emailLink)
    }
    expect(text.key).toMatch(/^waitlist-opening:[a-f0-9-]+:sms$/)
    expect(text.message).not.toContain(smsOnly.name)
    expect(text.message).not.toContain("Synthetic SMS session")
    await smsPage.goto(text.message.match(opening)![0])
    await expect(smsPage.getByText(/2:00 PM/).first()).toBeVisible()

    for (const result of await Promise.all([1, 2].map(() => page.request.post("/api/appointments/waitlist/advance-offers", {
      headers: { authorization: `Bearer ${sweepSecret}` },
    })))) expect(result.ok()).toBeTruthy()
    expect(texts).toHaveLength(2)
    expect(await emails()).toHaveLength(2)

    await bothPage.goto(bothEntry)
    await bothPage.getByRole("button", { name: "Turn off SMS notices" }).click()
    await expect(bothPage.getByText("Opening notices Email", { exact: true })).toBeVisible()
    const leaveUrl = text.message.match(leave)![0]
    const alteredLeaveUrl = leaveUrl.slice(0, -1) + (leaveUrl.endsWith("0") ? "1" : "0")
    await page.goto(alteredLeaveUrl)
    await page.getByRole("button", { name: "Leave waitlist", exact: true }).click()
    await expect(page.getByText("If the entry was active, it is now closed and will stop receiving notices.")).toBeVisible()
    await page.goto(leaveUrl)
    await expect(page.getByRole("heading", { name: "Leave appointment waitlist" })).toBeVisible()
    await expect(page.getByText("Synthetic SMS practice")).toHaveCount(0)
    await smsPage.goto(smsEntry)
    await expect(waitlistStatus(smsPage, "Active")).toBeVisible()
    await page.getByRole("button", { name: "Leave waitlist", exact: true }).click()
    await expect(page.getByText("If the entry was active, it is now closed and will stop receiving notices.")).toBeVisible()
    await smsPage.reload()
    await expect(waitlistStatus(smsPage, "Left waitlist")).toBeVisible()

    await cancel(appointments[1].id)
    await expect.poll(async () => (await emails()).map(({ recipient }) => recipient).sort()).toEqual([
      both.email, both.email, emailOnly.email, emailOnly.email,
    ])
    // The committed release records its intended channels even while delivery is in flight.
    expect(await prisma.bookingWaitlistOpeningNotice.findMany({
      where: { releaseEventId: appointments[1].eventId },
      select: { recipientEmail: true, recipientSmsPhone: true },
      orderBy: { recipientEmail: "asc" },
    })).toEqual([
      { recipientEmail: both.email, recipientSmsPhone: null },
      { recipientEmail: emailOnly.email, recipientSmsPhone: null },
    ])
    expect(texts).toHaveLength(2)
    await staff.reload()
    await expect(staff.getByText(`Client: ${smsOnly.name}`)).toHaveCount(0)
  }, () => smsCapture ? [smsCapture, ...contexts] : contexts, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } })
  })
})

test("category requests offer a concrete eligible service through staff targeting and timed advancement", async ({ page, browser, baseURL }) => {
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox, "Requires a disposable database and the loopback SMTP fixture.")
  if (!baseURL || !mailbox) throw new Error("Waitlist category fixture is incomplete.")
  test.setTimeout(150_000)

  const run = randomUUID()
  const [owner, therapist, categoryClient, exactClient, originalClient] = ["owner", "therapist", "category", "exact", "original"].map((name) => ({
    id: `category-${name}-${run}`, name: `Category ${name}`, email: `category-${name}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const users = [owner, therapist, categoryClient, exactClient, originalClient]
  const practiceId = `category-${run}`
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const startsAt = new Date(`${date}T14:00:00Z`)
  const endsAt = new Date(`${date}T14:30:00Z`)
  const contexts: BrowserContext[] = []

  await withBrowserFixtureCleanup(async () => {
    for (const user of [owner, exactClient, originalClient]) {
      const context = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
      contexts.push(context)
      await installSignedInSessionCookie(context, baseURL, user)
    }
    await prisma.$transaction([
      ...users.map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({ documentKey: key, documentVersion: version })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic category practice", timezone: "UTC", publicLocationLabel: "Studio A",
        bookingPolicy: { create: { approvalMode: "MANUAL", publicRosterConfigured: true, waitlistTimedOffers: true } },
        memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: therapist.id, role: "THERAPIST" }] },
        providerBookingPolicies: { create: [owner, therapist].map(({ id, name }) => ({
          providerUserId: id, displayLabel: name, practitionerSlug: id,
        })) },
        availabilityRules: { create: [owner, therapist].map(({ id }) => ({
          therapistId: id, dayOfWeek: startsAt.getUTCDay(), startMinute: 9 * 60, endMinute: 18 * 60, timezone: "UTC",
        })) },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
      } }),
    ])
    const category = await prisma.serviceCategory.create({ data: {
      practiceId, name: "Massage", nameKey: createHash("sha256").update("massage").digest("hex"),
    } })
    const createService = (name: string, durationMinutes: number, priceCents: number, eligibleProviderIds: string[] = [], clientVisible = true) =>
      prisma.serviceType.create({ data: {
        practiceId, categoryId: category.id, name, durationMinutes, eligibleProviderIds, clientVisible,
        cancellationPolicy: `${name} cancellation terms`,
        variants: { create: { name: `${durationMinutes} minutes`, durationMinutes, priceCents } },
      }, include: { variants: true } })
    const [standard, , priorityMatch] = await prisma.$transaction([
      createService("Standard massage", 30, 7000),
      createService("Express massage", 15, 9000, [owner.id]),
      createService("Priority massage", 30, 8000, [owner.id]),
      createService("Long massage", 45, 25000),
      createService("Other provider massage", 15, 30000, [therapist.id]),
      createService("Internal massage", 15, 40000, [], false),
    ])
    const variant = standard.variants[0]
    const [exact, original] = await prisma.$transaction([exactClient, originalClient].map(({ id }) =>
      prisma.practiceClient.create({ data: { practiceId, userId: id } })))
    await prisma.bookingWaitlistEntry.create({ data: {
      practiceId, practiceClientId: exact.id, createdById: exactClient.id, primaryServiceVariantId: variant.id, requestedPressureLevel: 3,
      requestWindows: [{ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() }], expiresAt: endsAt, requestTimeZone: "UTC",
      createdAt: new Date(Date.now() - 60_000),
    } })
    const event = await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: owner.id, title: standard.name, kind: "APPOINTMENT", status: "CONFIRMED",
      blocksAvailability: true, startsAt, endsAt, timezone: "UTC",
    } })
    const appointment = await prisma.appointment.create({ data: {
      practiceId, therapistId: owner.id, practiceClientId: original.id, eventId: event.id, serviceTypeId: standard.id,
      serviceVariantId: variant.id, startsAt, endsAt, status: "CONFIRMED",
    } })

    await installSignedInSessionCookie(page.context(), baseURL, categoryClient)
    const [staff, exactPage, originalPage] = await Promise.all(contexts.map((context) => context.newPage()))
    const settings = `/calendar/booking?practice=${practiceId}`
    const requests = `/calendar/requests?practice=${practiceId}`
    const staffMain = staff.getByRole("main")
    const clientMain = page.getByRole("main")
    const categorySetting = staffMain.getByLabel("Category-only waitlist requests")
    const saveRank = async (rank: "HIGHEST_PRICE" | "LOWEST_PRICE") => {
      await staff.goto(settings)
      await categorySetting.selectOption(rank)
      await Promise.all([
        staff.waitForResponse((response) => response.url().includes("/calendar/booking?") && response.request().method() === "POST"),
        staffMain.getByRole("button", { name: "Save booking policy" }).click(),
      ])
      await staff.reload()
      await expect(categorySetting).toHaveValue(rank)
    }
    await staff.goto(settings)
    await expect(categorySetting).toHaveValue("")
    await saveRank("HIGHEST_PRICE")

    await page.goto(`/book/${practiceId}`)
    await continueToBookingDetails(page)
    await page.getByRole("button", { name: "Choose time", exact: true }).click()
    const categoryPicker = page.getByLabel("Waitlist service")
    await expect(categoryPicker).toBeVisible()
    await categoryPicker.selectOption({ label: "Any service in Massage" })
    await page.getByLabel("Window 1 starts").fill(`${date}T14:00`)
    await page.getByLabel("Window 1 ends").fill(`${date}T14:30`)
    await page.getByRole("button", { name: "Add a window" }).click()
    await page.getByLabel("Window 2 starts").fill(`${date}T16:00`)
    await page.getByLabel("Window 2 ends").fill(`${date}T16:30`)
    await page.getByLabel("Waitlist provider").selectOption(owner.id)
    await page.getByLabel("Provider preference", { exact: true }).selectOption("REQUIRED")
    await page.getByLabel("Location preference").selectOption("REQUIRED")
    await page.getByRole("button", { name: "Join waitlist" }).click()
    await expect(page).toHaveURL(/\/appointment-waitlist\//)
    const management = page.url()
    await expect(clientMain.getByText("Any service in Massage", { exact: true })).toBeVisible()
    await expect(clientMain.getByText("Required location Studio A", { exact: true })).toBeVisible()

    const messages = async () => (await readFile(mailbox, "utf8")).trim().split("\n").filter(Boolean)
      .map((line) => JSON.parse(line) as { recipient: string; data: string }).filter(({ recipient }) => recipient.includes(run))
    const recipients = async () => (await messages()).map(({ recipient }) => recipient)
    const openingLink = async (index: number) => (await messages())[index].data.match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)![0]
    const expectExpress = async () => {
      await expect(clientMain.getByText(/Express massage · 15 minutes.*\$90/)).toBeVisible()
      await expect(clientMain.getByText("Express massage cancellation policy. Express massage cancellation terms", { exact: true })).toBeVisible()
    }

    await staff.goto(requests)
    await expect(staffMain.getByText("Any service in Massage", { exact: true })).toBeVisible()
    const target = staffMain.getByRole("form", { name: `Send opening to ${categoryClient.name}` })
    await expect(target.getByLabel("Opening provider").locator("option")).toHaveCount(1)
    await target.getByLabel("Opening start").fill(`${date}T15:00`)
    await target.getByLabel("Selection reason").fill("Synthetic outside requested windows")
    await target.getByRole("button", { name: "Send opening" }).click()
    await expect(staffMain.getByText(/This waitlist opening is unavailable/)).toBeVisible()
    expect(await recipients()).toEqual([])
    await target.getByLabel("Opening start").fill(`${date}T16:00`)
    await target.getByLabel("Selection reason").fill("Synthetic matching category alert")
    await target.getByRole("button", { name: "Send opening" }).click()
    await expect.poll(recipients).toEqual([categoryClient.email])
    await page.goto(await openingLink(0))
    await expectExpress()
    const withdrawal = staffMain.getByRole("form", { name: /Withdraw first-come alert/ })
    await expect(withdrawal.getByText("Express massage · 15 minutes")).toBeVisible()
    await withdrawal.getByLabel("Withdrawal reason").fill("Synthetic staff withdrawal")
    await withdrawal.getByRole("button", { name: "Withdraw opening" }).click()
    await expect(staffMain.getByText(/Opening withdrawn/)).toBeVisible()
    await page.reload()
    await expect(clientMain.getByText("This waitlist opening is unavailable.")).toBeVisible()
    await page.goto(management)
    await expect(waitlistStatus(page, "Active")).toBeVisible()

    await originalPage.goto(`/calendar/my-bookings?appointment=${appointment.id}`)
    const confirmCancel = originalPage.getByRole("button", { name: "Yes, cancel booking" })
    await expect(async () => {
      if (!await confirmCancel.isVisible()) await originalPage.getByRole("button", { name: "Cancel booking", exact: true }).click()
      await expect(confirmCancel).toBeVisible({ timeout: 500 })
    }).toPass()
    await confirmCancel.click()
    await expect(originalPage.getByText("Your booking was cancelled.")).toBeVisible()
    // The withdrawal is a separate notice; it carries no claim link.
    const releases = async () => (await messages()).filter(({ data }) => /\/appointment-waitlist\/openings\//.test(data))
    await expect.poll(async () => (await releases()).map(({ recipient }) => recipient)).toEqual([categoryClient.email, exactClient.email])
    const latestLink = async () => (await releases()).at(-1)!.data.match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)![0]
    const heldOffer = async (link: string) => prisma.bookingWaitlistOpeningNotice.findUniqueOrThrow({
      where: { id: new URL(link).pathname.split("/").at(-1)! },
      select: {
        primaryServiceVariantId: true,
        timedOffer: { select: { reservations: { select: { ownerUserId: true, startsAt: true, endsAt: true } } } },
      },
    })
    const expectedHold = { reservations: [{ ownerUserId: owner.id, startsAt, endsAt }] }
    const exactLink = await latestLink()
    expect(await heldOffer(exactLink)).toEqual({ primaryServiceVariantId: variant.id, timedOffer: expectedHold })
    await exactPage.goto(exactLink)
    const exactMain = exactPage.getByRole("main")
    await expect(exactMain.getByRole("listitem").filter({ hasText: /Standard massage · 30 minutes/ })).toBeVisible()
    await exactMain.getByRole("button", { name: "Decline this offer" }).click()
    await expect.poll(async () => (await releases()).map(({ recipient }) => recipient)).toEqual([categoryClient.email, exactClient.email, categoryClient.email])

    // Timed advancement keeps the original hold, so only an equal-length
    // service can win the category ranking for this release.
    const advancedLink = await latestLink()
    const timedCategoryOffer = { primaryServiceVariantId: priorityMatch.variants[0].id, timedOffer: expectedHold }
    expect(await heldOffer(advancedLink)).toEqual(timedCategoryOffer)
    await saveRank("LOWEST_PRICE")
    expect(await heldOffer(advancedLink)).toEqual(timedCategoryOffer)
    await page.goto(advancedLink)
    await expect(clientMain.getByRole("listitem").filter({ hasText: /Priority massage · 30 minutes.*\$80/ })).toBeVisible()
    await expect(clientMain.getByText("Priority massage cancellation policy. Priority massage cancellation terms", { exact: true })).toBeVisible()
    await expect(clientMain.getByText(/Reserved for you until/)).toBeVisible()
    await page.getByRole("button", { name: "Request selected time" }).click()
    await expect(clientMain.getByText("Appointment request sent", { exact: true })).toBeVisible()
    await page.goto(management)
    await expect(waitlistStatus(page, "Active")).toBeVisible()
    await staff.goto(requests)
    await staffMain.getByRole("button", { name: "Confirm", exact: true }).click()
    await expect(staffMain.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(0)
    await page.reload()
    await expect(waitlistStatus(page, "Booked")).toBeVisible()
  }, () => contexts, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } })
  })
})
