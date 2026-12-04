import { createHash, randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
const minute = 60_000

async function withScheduleFixture(
  page: Page, browser: Browser, baseURL: string,
  runTest: (fixture: Awaited<ReturnType<typeof prepareScheduleFixture>>) => Promise<void>, minNoticeMinutes = 0,
) {
  const run = randomUUID()
  const practiceId = `hours-${run}`
  const [owner, recipient] = ["owner", "recipient"].map((name) => ({
    id: `hours-${name}-${run}`, name: `Synthetic ${name}`, email: `hours-${name}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const contexts: BrowserContext[] = []

  await withBrowserFixtureCleanup(async () => {
    const context = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
    contexts.push(context)
    const fixture = await prepareScheduleFixture(page, context, baseURL, { run, practiceId, owner, recipient, minNoticeMinutes })
    await runTest(fixture)
  }, () => contexts, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, recipient.id] } } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, recipient.id] } } })
  })
}

async function prepareScheduleFixture(page: Page, context: BrowserContext, baseURL: string, {
  run, practiceId, owner, recipient, minNoticeMinutes,
}: {
  run: string
  practiceId: string
  owner: { id: string; name: string; email: string; authSessionVersion: number }
  recipient: { id: string; name: string; email: string; authSessionVersion: number }
  minNoticeMinutes: number
}) {
  const startsAt = new Date(Date.now() + 2 * 86_400_000)
  startsAt.setUTCHours(14, 0, 0, 0)
  if (startsAt.getUTCDay() === 1) startsAt.setUTCDate(startsAt.getUTCDate() + 1)
  const date = startsAt.toISOString().slice(0, 10)
  await prisma.$transaction([
    ...[owner, recipient].map((user) => prisma.user.create({ data: {
      ...user, emailVerified: new Date(),
      legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
        documentKey: key, documentVersion: version,
      })) },
    } })),
    prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Synthetic hours practice", timezone: "UTC",
      bookingPolicy: { create: { minNoticeMinutes, approvalMode: "AUTO_CONFIRM", publicRosterConfigured: true,
        waitlistCategoryRanking: "SHORTEST_DURATION" } },
      memberships: { create: { userId: owner.id, role: "OWNER" } },
      providerBookingPolicies: { create: { providerUserId: owner.id, practitionerSlug: "synthetic-owner" } },
    } }),
    prisma.membershipSubscription.create({ data: {
      userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
      membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
    } }),
  ])
  const room = await prisma.calendarResource.create({ data: { practiceId, name: "Synthetic treatment room" } })
  const category = await prisma.serviceCategory.create({ data: {
    practiceId, name: "Synthetic massage", nameKey: createHash("sha256").update("synthetic massage").digest("hex"),
  } })
  const service = await prisma.serviceType.create({ data: {
    practiceId, name: "Synthetic session", durationMinutes: 30, categoryId: category.id,
    variants: { create: { name: "Restorative", durationMinutes: 30, resourceRequirements: { create: { resourceId: room.id } } } },
  }, include: { variants: true } })
  const recipientClient = await prisma.practiceClient.create({ data: { practiceId, userId: recipient.id } })
  await installSignedInSessionCookie(page.context(), baseURL, owner)
  await installSignedInSessionCookie(context, baseURL, recipient)
  return {
    startsAt, date, practiceId, owner, recipient, room, context,
    async waitForWindow(start: Date, selection: "variant" | "category" = "variant") {
      const end = new Date(+start + 30 * minute)
      return prisma.bookingWaitlistEntry.create({ data: {
        practiceId, practiceClientId: recipientClient.id, createdById: recipient.id,
        ...(selection === "category" ? { requestedCategoryId: category.id } : { primaryServiceVariantId: service.variants[0].id }),
        requestedPressureLevel: 3,
        preferredProviderId: owner.id, providerPreference: "REQUIRED",
        requestWindows: [{ startsAt: start.toISOString(), endsAt: end.toISOString() }],
        expiresAt: end, requestTimeZone: "UTC",
      } })
    },
    async messages() {
      return (await readFile(mailbox!, "utf8")).trim().split("\n").filter(Boolean)
        .map((line) => JSON.parse(line) as { recipient: string; data: string })
        .filter((message) => message.recipient === recipient.email)
    },
  }
}

async function selectTab(page: Page, name: string) {
  const tab = page.getByRole("tab", { name, exact: true })
  await expect(async () => {
    if (await tab.getAttribute("aria-selected") !== "true") await tab.click()
    await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 500 })
  }).toPass()
}

function openingLink(message: { data: string }) {
  const link = message.data.match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)?.[0]
  if (!link) throw new Error("The fixture email must contain the exact waitlist opening link.")
  return link
}

test("added hours release an exact opening for a practice with only a category request", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox, "Requires the disposable database and SMTP fixture.")
  if (!baseURL) throw new Error("Waitlist browser QA needs a base URL.")
  test.setTimeout(120_000)
  await withScheduleFixture(page, browser, baseURL, async (fixture) => {
    const entry = await fixture.waitForWindow(fixture.startsAt, "category")
    await page.goto(`/calendar/availability?practice=${fixture.practiceId}`)
    await selectTab(page, "Overrides")
    await page.getByLabel("Date", { exact: true }).fill(fixture.date)
    await page.getByLabel("Open start").fill("14:00")
    await page.getByLabel("Open end").fill("14:30")
    await Promise.all([
      page.waitForResponse((response) => response.url().includes("/calendar/availability?") && response.request().method() === "POST"),
      page.getByRole("button", { name: "Add override" }).click(),
    ])
    await expect.poll(() => prisma.bookingWaitlistCancellationRelease.count({ where: { practiceId: fixture.practiceId } })).toBe(1)
    await expect.poll(() => prisma.bookingWaitlistOpeningNotice.count({ where: { entryId: entry.id, startsAt: fixture.startsAt } })).toBe(1)
    await expect.poll(async () => (await fixture.messages()).length, { timeout: 10_000 }).toBe(1)
    const claimant = await fixture.context.newPage()
    await claimant.goto(openingLink((await fixture.messages())[0]))
    await expect(claimant.locator("main:visible").getByText(/Arrival .*2:00 PM/)).toBeVisible()
    await expect(claimant.getByRole("button", { name: "Book selected time" })).toBeEnabled()
  })
})

test("imported working hours trigger one exact waitlist opening", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox, "Requires the disposable database and SMTP fixture.")
  if (!baseURL) throw new Error("Waitlist browser QA needs a base URL.")
  test.setTimeout(120_000)
  await withScheduleFixture(page, browser, baseURL, async (fixture) => {
    const { practiceId, owner, date, startsAt } = fixture
    const entry = await fixture.waitForWindow(startsAt, "category")
    await page.goto(`/calendar/import?practice=${practiceId}`)
    await page.getByLabel("Record type").selectOption("schedules")
    await page.getByLabel("CSV file").setInputFiles({
      name: "schedule.csv", mimeType: "text/csv",
      buffer: Buffer.from(`provider_email,date,start_time,end_time\n${owner.email},${date},14:00,14:30`),
    })
    const preview = page.getByRole("button", { name: "Preview import" })
    await preview.click()
    await expect(page.getByRole("table", { name: "Import preview" }).getByText("Ready", { exact: true })).toBeVisible()
    expect(await prisma.bookingWaitlistCancellationRelease.count({ where: { practiceId } })).toBe(0)
    await page.getByRole("button", { name: "Import ready rows" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Imported 1 staff shift" })).toBeVisible()
    await expect.poll(() => prisma.bookingWaitlistCancellationRelease.count({ where: { practiceId } })).toBe(1)
    await expect.poll(() => prisma.bookingWaitlistOpeningNotice.count({ where: { entryId: entry.id, startsAt } })).toBe(1)
    await expect.poll(async () => (await fixture.messages()).length, { timeout: 10_000 }).toBe(1)
    const claimant = await fixture.context.newPage()
    await claimant.goto(openingLink((await fixture.messages())[0]))
    await expect(claimant.locator("main:visible").getByText(/Arrival .*2:00 PM/)).toBeVisible()
    await expect(claimant.getByRole("button", { name: "Book selected time" })).toBeEnabled()

    await preview.click()
    await expect(page.getByText("Already in this practice's dated schedule.")).toBeVisible()
    await expect(page.getByRole("button", { name: "Import ready rows" })).toHaveCount(0)
    expect(await prisma.bookingWaitlistCancellationRelease.count({ where: { practiceId } })).toBe(1)
  })
})

test("a named schedule can reveal bookable weekly hours on a different weekday", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox, "Requires the disposable database and SMTP fixture.")
  if (!baseURL) throw new Error("Waitlist browser QA needs a base URL.")
  test.setTimeout(120_000)
  await withScheduleFixture(page, browser, baseURL, async (fixture) => {
    const { practiceId, owner, startsAt } = fixture
    const dayOfWeek = startsAt.getUTCDay()
    await fixture.waitForWindow(startsAt)
    await prisma.$transaction([
      prisma.therapistAvailabilityRule.create({ data: {
        practiceId, therapistId: owner.id, dayOfWeek, startMinute: 14 * 60, endMinute: 14 * 60 + 30,
      } }),
      prisma.calendarAvailabilitySchedule.create({ data: {
        practiceId, therapistId: owner.id, name: "Synthetic prior schedule", timezone: "UTC",
        intervals: { create: { dayOfWeek, startMinute: 9 * 60, endMinute: 10 * 60 } },
      } }),
    ])
    await page.goto(`/calendar/availability?practice=${practiceId}`)
    await Promise.all([
      page.waitForResponse((response) => response.url().includes("/calendar/availability?") && response.request().method() === "POST"),
      page.getByRole("button", { name: "Add schedule interval" }).click(),
    ])
    await expect.poll(async () => (await fixture.messages()).length, { timeout: 10_000 }).toBe(1)
    const claimant = await fixture.context.newPage()
    await claimant.goto(openingLink((await fixture.messages())[0]))
    await expect(claimant.locator("main:visible").getByText(/Arrival .*2:00 PM/)).toBeVisible()
  })
})

test("overlapping working-hours releases offer only the new fixed venue slot", async ({ page, browser, baseURL }) => {
  const sweepSecret = process.env.ATMO_APPOINTMENT_WAITLIST_SWEEP_SECRET
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox || !sweepSecret,
    "Requires the disposable database, loopback SMTP, and the synthetic sweep secret.")
  if (!baseURL) throw new Error("Waitlist browser QA needs a base URL.")
  test.setTimeout(120_000)
  await withScheduleFixture(page, browser, baseURL, async (fixture) => {
    const { practiceId, owner, date, startsAt } = fixture
    const dayOfWeek = startsAt.getUTCDay()
    const existing = new Date(`${date}T14:05:00Z`)
    const opening = new Date(`${date}T14:50:00Z`)
    const window = (start: Date) => ({
      startsAt: start.toISOString(), endsAt: new Date(+start + 30 * minute).toISOString(),
    })
    const venue = await prisma.practiceFixedLocation.create({ data: {
      practiceId, name: "Synthetic fixed venue", timezone: "UTC", published: true,
      weeklyHours: [{ dayOfWeek, startMinute: 14 * 60 + 5, endMinute: 16 * 60 }],
    } })
    const entry = await fixture.waitForWindow(existing)
    await prisma.bookingWaitlistEntry.update({ where: { id: entry.id }, data: {
      requestWindows: [window(existing), window(opening)], expiresAt: new Date(window(opening).endsAt),
      preferredLocationId: venue.id, locationPreference: "REQUIRED",
    } })
    await prisma.therapistAvailabilityRule.create({ data: {
      practiceId, therapistId: owner.id, dayOfWeek, startMinute: 14 * 60, endMinute: 16 * 60, timezone: "UTC",
    } })
    // Queue both committed edits before the worker matches their snapshots
    // against current hours. The venue's first slot fit before either edit.
    const expiresAt = new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000)
    const edits = [15 * 60, 15 * 60 + 10].map((endMinute) => ({
      id: randomUUID(), practiceId, expiresAt,
      reservations: [{
        practiceId, ownerUserId: owner.id, startsAt: `${date}T00:00:00.000Z`, endsAt: expiresAt.toISOString(),
        practiceClientId: null, resourceBookings: [],
        previousHours: { date, timeZone: "UTC", intervals: [{ startMinute: 14 * 60, endMinute }] },
      }],
    }))
    await prisma.bookingWaitlistCancellationRelease.createMany({ data: edits })
    const response = await page.request.post("/api/appointments/waitlist/advance-offers", {
      headers: { authorization: `Bearer ${sweepSecret}` },
    })
    await expect(response).toBeOK()
    expect(await prisma.bookingWaitlistOpeningNotice.findMany({
      where: { entryId: entry.id }, select: { startsAt: true, fixedLocationId: true },
    })).toEqual([{ startsAt: opening, fixedLocationId: venue.id }])
    await expect.poll(async () => (await fixture.messages()).length).toBe(1)
    const claimant = await fixture.context.newPage()
    await claimant.goto(openingLink((await fixture.messages())[0]))
    await expect(claimant.locator("main:visible").getByText(/Arrival .*2:50 PM/)).toBeVisible()
  })
})

test("block removal needs an available room and uses the shorter notice only for waitlist claims", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox, "Requires the disposable database and SMTP fixture.")
  if (!baseURL) throw new Error("Waitlist browser QA needs a base URL.")
  test.setTimeout(120_000)
  await withScheduleFixture(page, browser, baseURL, async (fixture) => {
    const { practiceId, owner, room, startsAt } = fixture
    await prisma.therapistAvailabilityRule.create({ data: {
      practiceId, therapistId: owner.id, dayOfWeek: startsAt.getUTCDay(), startMinute: 14 * 60, endMinute: 17 * 60,
    } })
    const blockIds = new Map<string, string>()
    for (const [index, reason] of ["Normal notice", "Occupied room", "Short waitlist notice"].entries()) {
      const start = new Date(+startsAt + index * 60 * minute)
      const end = new Date(+start + 30 * minute)
      await fixture.waitForWindow(start)
      const block = await prisma.calendarEvent.create({ data: {
        practiceId, ownerUserId: owner.id, title: reason, kind: "PERSONAL",
        timezone: "UTC", status: "ACTIVE", startsAt: start, endsAt: end, blocksAvailability: true,
        personalBlock: { create: { practiceId, therapistId: owner.id, startsAt: start, endsAt: end, reason } },
      } })
      blockIds.set(reason, block.id)
      if (index === 1) await prisma.calendarEvent.create({ data: {
        practiceId, title: "Synthetic competing room reservation", kind: "PERSONAL", timezone: "UTC",
        status: "ACTIVE", startsAt: start, endsAt: end, blocksAvailability: true,
        resourceBookings: { create: { resourceId: room.id, startsAt: start, endsAt: end } },
      } })
    }

    async function removeBlock(reason: string) {
      const releaseId = blockIds.get(reason)
      if (!releaseId) throw new Error(`No fixture block for ${reason}.`)
      await page.goto(`/calendar/availability?practice=${practiceId}`)
      await selectTab(page, "Blocked time")
      const block = page.locator("form").filter({ has: page.getByRole("button", { name: "Cancel block", exact: true }) })
        .locator("..").filter({ hasText: reason })
      await block.getByRole("button", { name: "Cancel block", exact: true }).click()
      await expect(page.getByText("Blocked time cancelled.", { exact: true })).toBeVisible()
      await expect.poll(() => prisma.bookingWaitlistCancellationRelease.count({
        where: { id: releaseId, practiceId, processedAt: { not: null } },
      })).toBe(1)
    }

    await page.goto(`/calendar/booking?practice=${practiceId}`)
    await expect(page.getByLabel("Waitlist minimum notice (minutes)")).toHaveValue("")
    await removeBlock("Normal notice")
    expect(await fixture.messages()).toHaveLength(0)

    await page.goto(`/calendar/booking?practice=${practiceId}`)
    await page.getByLabel("Waitlist minimum notice (minutes)").fill("30")
    await Promise.all([
      page.waitForResponse((response) => response.url().includes("/calendar/booking?") && response.request().method() === "POST"),
      page.getByRole("button", { name: "Save booking policy" }).click(),
    ])
    await page.reload()
    await expect(page.getByLabel("Waitlist minimum notice (minutes)")).toHaveValue("30")
    await expect(page.getByLabel("Minimum notice minutes", { exact: true })).toHaveValue("5760")
    await removeBlock("Occupied room")
    await removeBlock("Short waitlist notice")
    await expect.poll(async () => (await fixture.messages()).length, { timeout: 10_000 }).toBe(1)

    const claimant = await fixture.context.newPage()
    await claimant.goto(`/book/${practiceId}`)
    const service = claimant.getByRole("button", { name: /Synthetic session/ })
    const booking = claimant.locator("main:visible")
    const continueToDetails = booking.getByRole("button", { name: "Continue", exact: true })
    await expect(async () => {
      if (!(await continueToDetails.isEnabled())) await service.click()
      await expect(continueToDetails).toBeEnabled({ timeout: 500 })
    }).toPass()
    const chooseTime = booking.getByRole("button", { name: "Choose time", exact: true })
    const noTimes = booking.getByText("No available time fits these services, pressure preference, provider rules, and current capacity.")
    // Static controls can render before the mobile wizard responds to a step change.
    await expect(async () => {
      if (await continueToDetails.isVisible()) await continueToDetails.click()
      if (await chooseTime.isVisible()) await chooseTime.click()
      await expect(noTimes).toBeVisible({ timeout: 1000 })
    }).toPass({ timeout: 15_000 })

    await claimant.goto(openingLink((await fixture.messages())[0]))
    await expect(claimant.locator("main:visible").getByText(/Arrival .*4:00 PM/)).toBeVisible()
    await claimant.getByRole("button", { name: "Book selected time" }).click()
    await expect(claimant.getByRole("link", { name: "Manage booking" })).toBeVisible()
    expect(await fixture.messages()).toHaveLength(1)
  }, 4 * 1440)
})
