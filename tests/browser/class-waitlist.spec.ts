import { randomUUID } from "node:crypto"
import { expect, test, type BrowserContext, type Locator, type Page, type Route } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("a full class waitlist admits participants after a real release", async ({ page, browser, context, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Class waitlist QA needs a base URL.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const [owner, seated, first, second, otherTherapist] = ["Owner", "Seated", "Ada", "Lin", "Other instructor"].map((name, index) => ({
    id: `class-waitlist-${index}-${run}`, name: `Synthetic ${name}`, email: `class-waitlist-${index}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const identities = [owner, seated, first, second, otherTherapist]
  const practiceId = `class-waitlist-${run}`
  const roomId = `studio-${run}`
  const bookedDate = new Date()
  bookedDate.setUTCDate(bookedDate.getUTCDate() + 1)
  bookedDate.setUTCHours(9, 0, 0, 0)
  const date = bookedDate.toISOString().slice(0, 10)
  const bookingPath = `/book/${practiceId}`
  const title = "Synthetic seated mobility"
  const accounts: BrowserContext[] = []
  const roster = page.getByRole("main")
  const seats = (count: number) => roster.getByText(`${count} of 1 seats reserved`, { exact: true })
  const rosterRow = (name: string) => roster.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) })
  const classCard = (target: Page) => target.getByRole("listitem").filter({ has: target.getByRole("heading", { name: title, exact: true }) })
  const join = (target: Page) => classCard(target).getByRole("button", { name: "Join class waitlist", exact: true })
  const accept = (target: Page) => classCard(target).getByRole("button", { name: "Accept available seat", exact: true })
  const waiting = (target: Page) => classCard(target).getByText("You are on the class waitlist.", { exact: true })
  const reserved = (target: Page) => classCard(target).getByText("Your seat is reserved.", { exact: true })

  async function submit(button: Locator, outcome: Locator) {
    // A streamed form can appear before its action is ready.
    await expect(async () => {
      if (!await outcome.isVisible()) await button.click({ timeout: 2_000 })
      await expect(outcome).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 25_000 })
  }

  await withBrowserFixtureCleanup(async () => {
    for (let index = 1; index < identities.length; index++) {
      accounts.push(await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" }))
    }
    await prisma.$transaction([
      ...identities.map((identity) => prisma.user.create({ data: {
        ...identity, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic Waitlist Studio", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM" } },
        memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: otherTherapist.id, role: "THERAPIST" }] },
        clients: { create: [{ userId: first.id }] },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: bookedDate.getUTCDay(), startMinute: 540, endMinute: 720, timezone: "UTC" } },
      } }),
      prisma.calendarResource.create({ data: { id: roomId, practiceId, name: "Synthetic studio" } }),
      prisma.serviceType.create({ data: {
        practiceId, name: "Synthetic mobility", durationMinutes: 30, classEligible: true, clientVisible: false,
        variants: { create: { name: "Workshop", durationMinutes: 30 } },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-sub-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
      } }),
    ])
    const appointmentService = await prisma.serviceType.create({
      data: { practiceId, name: "Synthetic Massage", durationMinutes: 60,
        variants: { create: { name: "Restorative", durationMinutes: 60 } } }, include: { variants: true },
    })
    const { id: clientId } = await prisma.practiceClient.findUniqueOrThrow({
      where: { practiceId_userId: { practiceId, userId: first.id } },
    })
    const appointmentEntry = await prisma.bookingWaitlistEntry.create({ data: {
      practiceId, practiceClientId: clientId, createdById: first.id, requestedPressureLevel: 2,
      primaryServiceVariantId: appointmentService.variants[0].id,
    } })
    await installSignedInSessionCookie(context, baseURL, owner)
    await Promise.all(accounts.map((account, index) => installSignedInSessionCookie(account, baseURL, identities[index + 1])))
    const [holder, ada, lin, outsider] = await Promise.all(accounts.map((account) => account.newPage()))

    await page.goto(`/calendar/new/class?practice=${practiceId}&startsAt=${date}T09:00`)
    await page.getByLabel("Class title").fill(title)
    await page.getByLabel("Room or resource").selectOption(roomId)
    await page.getByLabel("Instructor", { exact: true }).selectOption(owner.id)
    await page.getByLabel("Capacity").fill("1")
    await page.getByLabel("Client-facing class").check()
    await submit(page.getByRole("button", { name: "Create class" }), roster.getByRole("heading", { name: "Class roster" }))
    const rosterPath = new URL(page.url()).pathname

    await Promise.all([holder, ada, lin].map((target) => target.goto(bookingPath)))
    await submit(classCard(holder).getByRole("button", { name: "Reserve a seat", exact: true }), reserved(holder))
    await holder.close()
    await ada.reload()
    await expect(classCard(ada).getByText("This class is full.")).toBeVisible()
    await expect(join(ada)).toHaveCount(0)

    await page.goto(`/calendar/booking?practice=${practiceId}`)
    await page.getByLabel("Enable class waitlists").check()
    await page.getByRole("button", { name: "Save booking policy" }).click()
    await expect.poll(async () => {
      await page.reload()
      return page.getByLabel("Enable class waitlists").isChecked()
    }).toBe(true)

    await page.goto(rosterPath)
    await expect(seats(1)).toBeVisible()
    await ada.reload()
    await expect(classCard(ada).getByText("This class is full.")).toBeVisible()
    await expect(join(ada)).toHaveCount(0)
    await submit(roster.getByRole("button", { name: "Enable waitlist for this class" }), roster.getByText("Class waitlist enabled.", { exact: true }))

    await Promise.all([ada, lin].map((target) => target.reload()))
    const retry = await ada.context().newPage()
    await retry.goto(bookingPath)
    await Promise.all([ada, retry, lin].map((target) => submit(join(target), waiting(target))))
    await retry.close()
    await expect(accept(ada)).toHaveCount(0)
    await expect(accept(lin)).toHaveCount(0)

    await outsider.goto(rosterPath)
    await expect(outsider.getByText("Class roster unavailable")).toBeVisible()
    await page.reload()
    const waitlist = roster.getByRole("region", { name: "Class waitlist" })
    await expect(waitlist.getByText(first.name, { exact: true })).toHaveCount(1)
    await expect(waitlist.getByText(second.name, { exact: true })).toHaveCount(1)
    await expect(waitlist.getByRole("button", { name: "Place in available seat" })).toHaveCount(0)

    // The capacity exception satisfies this participant's waitlist entry while the other client continues waiting.
    await roster.getByRole("combobox", { name: "Participant", exact: true }).selectOption({ label: first.name })
    await roster.getByRole("combobox", { name: "Override reason", exact: true }).selectOption("room-setup-verified")
    await submit(roster.getByRole("button", { name: "Reserve additional seat" }), roster.getByText("Additional seat reserved.", { exact: true }))
    await expect(roster.getByText("2 reserved · published capacity 1", { exact: true })).toBeVisible()
    await expect(waitlist.getByText(first.name, { exact: true })).toHaveCount(0)
    await expect(waitlist.getByText(second.name, { exact: true })).toHaveCount(1)
    await submit(rosterRow(first.name).getByRole("button", { name: "Release seat" }), seats(1))
    await ada.reload()
    await submit(join(ada), waiting(ada))
    await page.reload()
    await submit(rosterRow(seated.name).getByRole("button", { name: "Release seat" }), seats(0))
    await outsider.goto(bookingPath)
    await expect(classCard(outsider).getByRole("button", { name: "Reserve a seat", exact: true })).toBeVisible()
    await expect(join(outsider)).toHaveCount(0)
    await outsider.close()

    await Promise.all([ada, lin].map((target) => target.reload()))
    // Hold the browser POSTs until both waiters have submitted for the same last seat.
    const submissions = new Set<Page>()
    let release!: () => void
    const bothSubmitted = new Promise<void>((resolve) => { release = resolve })
    const bookingRoute = (url: URL) => url.pathname === bookingPath
    const contenders = [ada, lin]
    const holdSubmission = (target: Page) => async (route: Route) => {
      if (route.request().method() === "POST") {
        submissions.add(target)
        if (submissions.size === 2) release()
        await bothSubmitted
      }
      await route.continue()
    }
    const unavailable = (target: Page) => classCard(target).getByText("This class is full.", { exact: true })
    await Promise.all(contenders.map((target) => target.route(bookingRoute, holdSubmission(target))))
    try {
      await Promise.all(contenders.map((target) => expect(async () => {
        // Retry only until this tab dispatches, even while its response is held.
        if (!submissions.has(target)) await accept(target).click({ timeout: 1_000 })
        await expect.poll(() => submissions.has(target), { timeout: 1_000 }).toBe(true)
      }).toPass({ timeout: 20_000 })))
      await Promise.all(contenders.map((target) => expect(reserved(target).or(unavailable(target))).toBeVisible()))
    } finally {
      release()
      await Promise.all(contenders.map((target) => target.unrouteAll({ behavior: "wait" })))
    }
    const adaWon = await reserved(ada).isVisible()
    const winner = adaWon ? first : second
    const remaining = adaWon ? second : first
    await expect(reserved(adaWon ? ada : lin)).toBeVisible()
    await expect(waiting(adaWon ? lin : ada)).toBeVisible()

    await page.reload()
    await expect(seats(1)).toBeVisible()
    await expect(rosterRow(winner.name)).toBeVisible()
    await expect(waitlist.getByText(winner.name)).toHaveCount(0)
    await submit(rosterRow(winner.name).getByRole("button", { name: "Release seat" }), seats(0))
    await submit(waitlist.getByRole("button", { name: "Place in available seat" }), seats(1))
    await expect(rosterRow(remaining.name)).toBeVisible()
    await expect(waitlist.getByText(remaining.name)).toHaveCount(0)

    // Submit the same participant's claim from two tabs after a second release.
    const winnerPage = adaWon ? ada : lin
    await winnerPage.reload()
    await submit(join(winnerPage), waiting(winnerPage))
    await page.reload()
    await submit(rosterRow(remaining.name).getByRole("button", { name: "Release seat" }), seats(0))
    const claimRetry = await winnerPage.context().newPage()
    await Promise.all([winnerPage.reload(), claimRetry.goto(bookingPath)])
    await Promise.all([winnerPage, claimRetry].map((target) => submit(accept(target), reserved(target))))
    await claimRetry.close()
    await page.reload()
    await expect(seats(1)).toBeVisible()
    await expect(rosterRow(winner.name)).toHaveCount(1)

    await ada.goto(`/appointment-waitlist/${appointmentEntry.id}`)
    await expect(ada.getByRole("main").getByText("Active", { exact: true })).toBeVisible()
    await expect(ada.getByRole("main").getByText(title, { exact: true })).toHaveCount(0)
  }, () => accounts, async () => {
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: identities.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: identities.map(({ id }) => id) } } })
  })
})
