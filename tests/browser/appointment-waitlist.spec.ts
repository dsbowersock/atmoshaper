import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("a guest finds a better window, manages it privately, and staff see the entry lifecycle", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an approved disposable Browser QA database.")
  if (!baseURL) throw new Error("Waitlist browser QA requires a base URL.")

  const run = randomUUID()
  const owner = { id: `waitlist-owner-${run}`, name: "Synthetic Waitlist Provider", email: `waitlist-owner-${run}@example.invalid`, authSessionVersion: 0 }
  const account = { id: `waitlist-client-${run}`, name: "Synthetic Waitlist Client", email: `waitlist-client-${run}@example.invalid`, authSessionVersion: 0 }
  const practiceId = `waitlist-${run}`
  const windowDate = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const staff = await browser.newContext({ viewport: page.viewportSize() })
  const client = await browser.newContext({ viewport: page.viewportSize() })

  try {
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
      prisma.therapistAvailabilityRule.createMany({
        data: Array.from({ length: 7 }, (_, dayOfWeek) => ({
          practiceId, therapistId: owner.id, dayOfWeek, startMinute: 540, endMinute: 720, timezone: "UTC",
        })),
      }),
    ])
    const [service] = await Promise.all([
      prisma.serviceType.create({
        data: { practiceId, name: "Synthetic Massage", durationMinutes: 60,
          variants: { create: { name: "Restorative", durationMinutes: 60 } } },
        include: { variants: true },
      }),
      prisma.serviceType.create({ data: { practiceId, name: "Synthetic Stretch", bookingRole: "ADD_ON", durationMinutes: 15,
        variants: { create: { name: "15 minutes", durationMinutes: 15 } } } }),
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
    await page.getByRole("button", { name: "Continue", exact: true }).click()
    await page.getByLabel("Name", { exact: true }).fill("Synthetic Guest")
    await page.getByLabel("Email", { exact: true }).fill(`waitlist-guest-${run}@example.invalid`)
    await page.getByLabel("Phone", { exact: true }).fill("555-0100")
    await page.getByRole("button", { name: "Choose time", exact: true }).click()
    const slot = page.getByRole("button", { name: /9:00 AM.*10:15 AM/ }).first()
    const today = page.getByRole("button", { name: "Today", exact: true })
    await today.click()
    if (!(await slot.isVisible())) await page.getByRole("button", { name: "Next available dates" }).click()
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
    await expect(clientPage.getByText("Expired", { exact: true })).toBeVisible()
    await expect(clientPage.getByRole("button", { name: "Leave waitlist" })).toHaveCount(0)
    await clientPage.goto(`/appointment-waitlist/${legacy.id}`)
    await expect(clientPage.getByText("Active", { exact: true })).toBeVisible()
    await expect(clientPage.getByText("Preferred provider Synthetic Waitlist Provider")).toBeVisible()
    await clientPage.getByRole("button", { name: "Leave waitlist" }).click()
    await expect(clientPage.getByText("Left waitlist", { exact: true })).toBeVisible()

    await installSignedInSessionCookie(staff, baseURL, owner)
    const staffPage = await staff.newPage()
    await staffPage.goto(`/calendar/requests?practice=${practiceId}`)
    const staffRequests = staffPage.getByRole("main")
    await expect(staffRequests.getByText("Client: Synthetic Guest")).toBeVisible()
    await expect(staffRequests.getByText("Requested windows (UTC)")).toBeVisible()
    await expect(staffRequests.getByText("Required provider Synthetic Waitlist Provider")).toBeVisible()
    await expect(staffRequests.getByText("Pressure preference: 4")).toHaveCount(0)
    await page.getByRole("button", { name: "Leave waitlist" }).click()
    await expect(page.getByText("Left waitlist", { exact: true })).toBeVisible()
    await staffPage.reload()
    await expect(staffRequests.getByText("No open waitlist entries.", { exact: true })).toBeVisible()
  } finally {
    await Promise.all([staff.close(), client.close()])
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, account.id] } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, account.id] } } })
  }
})

test("a cancellation emails the exact opening once and concurrent claims create one approval request", async ({ page, browser, baseURL }) => {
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
  const contexts = await Promise.all([customer, first, second].map(async (user) => {
    const context = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
    await installSignedInSessionCookie(context, baseURL, user)
    return context
  }))

  try {
    await prisma.$transaction([
      ...users.map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
          documentKey: document.key, documentVersion: document.version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic cancellation practice", timezone: "UTC", publicLocationLabel: "Studio A",
        bookingPolicy: { create: { minNoticeMinutes: 30, approvalMode: "MANUAL", publicRosterConfigured: true } },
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
    const [primary, addOn] = await Promise.all([
      prisma.serviceType.create({ data: { practiceId, name: "Synthetic massage", durationMinutes: 30,
        cancellationPolicy: "Contact the practice before changing your appointment.",
        variants: { create: { name: "Restorative", durationMinutes: 30, bufferBeforeMinutes: 15 } } }, include: { variants: true } }),
      prisma.serviceType.create({ data: { practiceId, name: "Synthetic stretch", durationMinutes: 15, bookingRole: "ADD_ON",
        variants: { create: { name: "Stretch", durationMinutes: 15 } } }, include: { variants: true } }),
    ])
    const practiceClient = await prisma.practiceClient.create({ data: { practiceId, userId: customer.id } })
    const event = await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: owner.id, title: "Synthetic massage", startsAt: new Date(+startsAt - 15 * 60_000), endsAt,
      kind: "APPOINTMENT", status: "CONFIRMED", timezone: "UTC", visibility: "PRACTICE", blocksAvailability: true,
    } })
    const appointment = await prisma.appointment.create({ data: {
      practiceId, therapistId: owner.id, practiceClientId: practiceClient.id, eventId: event.id, serviceTypeId: primary.id,
      serviceVariantId: primary.variants[0].id, startsAt, endsAt, status: "CONFIRMED",
    } })
    for (const user of [first, second, excluded]) {
      const client = await prisma.practiceClient.create({ data: { practiceId, userId: user.id } })
      const window = user === excluded
        ? { startsAt: new Date(+startsAt - 90 * 60_000), endsAt: new Date(+startsAt - 45 * 60_000) }
        : { startsAt, endsAt }
      await prisma.bookingWaitlistEntry.createMany({ data: Array.from({ length: user === first ? 2 : 1 }, () => ({
        practiceId, practiceClientId: client.id, createdById: user.id, primaryServiceVariantId: primary.variants[0].id,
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
    for (const claimant of [claimantOne, claimantTwo]) {
      await expect(claimant.getByText(/2:00 PM/).first()).toBeVisible()
      await expect(claimant.getByText("Synthetic stretch", { exact: false }).first()).toBeVisible()
      await expect(claimant.getByText(/Contact the practice before changing/)).toBeVisible()
      await expect(claimant.getByRole("button", { name: "Request selected time" })).toBeEnabled()
    }
    await Promise.all([claimantOne, claimantTwo].map((claimant) => claimant.getByRole("button", { name: "Request selected time" }).click()))
    const claimants = [claimantOne, claimantTwo]
    const requested = claimants.map((claimant) => claimant.getByText("Appointment request sent", { exact: true }))
    const unavailable = claimants.map((claimant) => claimant.getByText(/The selected appointment is no longer available/))
    await expect.poll(async () => (await Promise.all(requested.map((result) => result.isVisible()))).filter(Boolean).length).toBe(1)
    await expect.poll(async () => (await Promise.all(unavailable.map((result) => result.isVisible()))).filter(Boolean).length).toBe(1)
    const winner = (await requested[0].isVisible()) ? claimantOne : claimantTwo
    await winner.getByRole("link", { name: "Manage booking" }).click()
    await expect(winner.getByText("Awaiting approval or booking setup", { exact: true }).first()).toBeVisible()
    expect(await readMessages()).toHaveLength(2)
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } })
  }
})
