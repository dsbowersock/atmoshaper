import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type BrowserContext } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { cleanUpWaitlistFixtures } from "./waitlist-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("timed waitlist advances after decline and expiry, and staff can prioritize service price", async ({ page, browser, baseURL }) => {
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  const sweepSecret = process.env.ATMO_APPOINTMENT_WAITLIST_SWEEP_SECRET
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox || !sweepSecret, "Requires a disposable database, loopback SMTP and a local scheduler credential.")
  if (!baseURL || !mailbox || !sweepSecret) throw new Error("Waitlist browser fixture is incomplete.")
  test.setTimeout(120_000)

  const run = randomUUID()
  const practiceId = `advancing-waitlist-${run}`
  const [owner, canceller, oldest, higherPrice, higherPriceLater] = ["owner", "canceller", "oldest", "higher", "later"].map((name) => ({
    id: `advance-${name}-${run}`, name: `Advance ${name}`, email: `advance-${name}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const users = [owner, canceller, oldest, higherPrice, higherPriceLater]
  const contexts: BrowserContext[] = []
  const minute = 60_000
  const first = new Date(Date.now() + 2 * 86_400_000)
  first.setUTCHours(14, 0, 0, 0)
  const second = new Date(+first + 120 * minute)

  try {
    for (const user of users.slice(1)) {
      const context = await browser.newContext({ viewport: page.viewportSize(), timezoneId: "UTC" })
      contexts.push(context)
      await installSignedInSessionCookie(context, baseURL, user)
    }
    await prisma.$transaction([
      ...users.map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({ documentKey: key, documentVersion: version })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic waitlist advancement", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "MANUAL", publicRosterConfigured: true, waitlistTimedOffers: true } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: first.getUTCDay(), startMinute: 9 * 60, endMinute: 18 * 60, timezone: "UTC" } },
        providerBookingPolicies: { create: { providerUserId: owner.id, displayLabel: owner.name, practitionerSlug: owner.id } },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * minute),
      } }),
    ])
    const service = await prisma.serviceType.create({ data: {
      practiceId, name: "Synthetic massage", durationMinutes: 30,
      variants: { create: [{ name: "Standard", durationMinutes: 30, priceCents: 6000 }, { name: "Premium", durationMinutes: 30, priceCents: 9000 }] },
    }, include: { variants: true } })
    const standard = service.variants.find(({ name }) => name === "Standard")!
    const premium = service.variants.find(({ name }) => name === "Premium")!
    const clients = await Promise.all(users.slice(1).map(({ id }) => prisma.practiceClient.create({ data: { practiceId, userId: id } })))
    const windows = [first, second].map((start) => ({
      startsAt: start.toISOString(), endsAt: new Date(+start + (start === second ? 60 : 30) * minute).toISOString(),
    }))
    const entries = await Promise.all(clients.slice(1).map((client, index) => prisma.bookingWaitlistEntry.create({ data: {
      practiceId, practiceClientId: client.id, createdById: client.userId,
      primaryServiceVariantId: index ? premium.id : standard.id, requestedPressureLevel: 3,
      requestWindows: windows, expiresAt: new Date(windows[1].endsAt), requestTimeZone: "UTC",
      createdAt: new Date(Date.now() - (3 - index) * minute),
    } })))
    const appointments = await Promise.all([first, second].map(async (startsAt) => {
      const endsAt = new Date(startsAt === second ? windows[1].endsAt : windows[0].endsAt)
      const event = await prisma.calendarEvent.create({ data: {
        practiceId, ownerUserId: owner.id, title: service.name, startsAt, endsAt,
        kind: "APPOINTMENT", status: "CONFIRMED", timezone: "UTC",
      } })
      return prisma.appointment.create({ data: {
        practiceId, therapistId: owner.id, practiceClientId: clients[0].id, eventId: event.id, serviceTypeId: service.id,
        serviceVariantId: standard.id, startsAt, endsAt, status: "CONFIRMED",
      } })
    }))
    const [client, firstRecipient, secondRecipient, thirdRecipient] = await Promise.all(contexts.map((context) => context.newPage()))
    const messages = async () => (await readFile(mailbox, "utf8")).trim().split("\n").filter(Boolean)
      .map((line) => JSON.parse(line) as { recipient: string; data: string }).filter(({ recipient }) => recipient.includes(run))
    const recipients = async () => (await messages()).map(({ recipient }) => recipient)
    const openingLink = async (index: number) => (await messages())[index].data.match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)![0]
    const expireOffer = async (index: number, link: string) => {
      const noticeId = new URL(link).pathname.split("/").at(-1)!
      const releaseId = appointments[index].eventId
      const [offer, release] = await prisma.$transaction([
        prisma.bookingWaitlistTimedOffer.findUniqueOrThrow({ where: { noticeId }, select: { expiresAt: true } }),
        prisma.bookingWaitlistCancellationRelease.findUniqueOrThrow({
          where: { id: releaseId }, select: { currentOfferNoticeId: true, nextAttemptAt: true },
        }),
      ])
      expect(release.currentOfferNoticeId).toBe(noticeId)
      expect(release.nextAttemptAt).toEqual(offer.expiresAt)
      const past = new Date(Date.now() - minute)
      await prisma.$transaction([
        prisma.bookingWaitlistTimedOffer.update({ where: { noticeId }, data: { expiresAt: past } }),
        prisma.bookingWaitlistCancellationRelease.update({ where: { id: releaseId }, data: { nextAttemptAt: past } }),
      ])
    }
    const cancel = async (index: number) => {
      await client.goto(`/calendar/my-bookings?appointment=${appointments[index].id}`)
      const confirm = client.getByRole("button", { name: "Yes, cancel booking" })
      await expect(async () => {
        if (!await confirm.isVisible()) await client.getByRole("button", { name: "Cancel booking", exact: true }).click()
        await expect(confirm).toBeVisible({ timeout: 500 })
      }).toPass()
      await confirm.click()
      await expect(client.getByText("Your booking was cancelled.")).toBeVisible()
    }

    await installSignedInSessionCookie(page.context(), baseURL, owner)
    const settings = `/calendar/booking?practice=${practiceId}`
    await page.goto(settings)
    await expect(page.getByLabel("Timed offer priority")).toHaveValue("LONGEST_WAITING", { timeout: 5_000 })

    await cancel(0)
    await expect.poll(recipients).toEqual([oldest.email])
    const firstLink = await openingLink(0)
    await firstRecipient.goto(firstLink)
    await firstRecipient.getByRole("button", { name: "Decline this offer" }).click()
    await expect(firstRecipient.getByText("Active", { exact: true }).first()).toBeVisible({ timeout: 30_000 })
    await expect.poll(recipients, { timeout: 15_000 }).toEqual([oldest.email, higherPrice.email])
    const secondLink = await openingLink(1)
    await secondRecipient.goto(secondLink)
    await expect(secondRecipient.getByRole("main").getByText(/Reserved for you until/)).toBeVisible()

    await expireOffer(0, secondLink)
    const sweepPath = "/api/appointments/waitlist/advance-offers"
    expect((await page.request.post(sweepPath)).status()).toBe(401)
    const sweep = () => page.request.post(sweepPath, { headers: { authorization: `Bearer ${sweepSecret}` } })
    for (const response of await Promise.all([sweep(), sweep()])) expect(response.ok()).toBeTruthy()
    await expect.poll(recipients).toEqual([oldest.email, higherPrice.email, higherPriceLater.email])
    await secondRecipient.reload()
    await expect(secondRecipient.getByRole("main").getByText("This waitlist opening is unavailable.", { exact: true })).toBeVisible()

    await thirdRecipient.goto(await openingLink(2))
    await thirdRecipient.getByRole("button", { name: "Decline this offer" }).click()
    await expect(thirdRecipient.getByText("Active", { exact: true }).first()).toBeVisible()
    const availability = await client.request.post(`/api/book/${practiceId}/sequence-options`, { data: {
      primaryServiceVariantId: standard.id, requestedPressureLevel: 3, preferredProviderId: owner.id,
    } })
    expect(availability.ok()).toBeTruthy()
    expect((await availability.json()).options.map(({ startsAt }: { startsAt: string }) => startsAt)).toContain(first.toISOString())
    expect((await prisma.bookingWaitlistEntry.findMany({ where: { id: { in: entries.map(({ id }) => id) } } })).map(({ status }) => status)).toEqual(["OPEN", "OPEN", "OPEN"])

    await page.getByLabel("Timed offer priority").selectOption("HIGHEST_SERVICE_PRICE")
    await Promise.all([
      page.waitForResponse((response) => response.url().includes("/calendar/booking?") && response.request().method() === "POST"),
      page.getByRole("button", { name: "Save booking policy" }).click(),
    ])
    await page.reload()
    await expect(page.getByLabel("Timed offer priority")).toHaveValue("HIGHEST_SERVICE_PRICE")
    await cancel(1)
    await expect.poll(recipients).toEqual([oldest.email, higherPrice.email, higherPriceLater.email, higherPrice.email])

    // A new booking takes the original offer while a different start in the same cancellation remains open.
    await expireOffer(1, await openingLink(3))
    await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: owner.id, title: "Reserved by staff", kind: "PERSONAL", status: "ACTIVE", blocksAvailability: true,
      startsAt: second, endsAt: new Date(+second + 30 * minute), timezone: "UTC",
    } })
    expect((await sweep()).ok()).toBeTruthy()
    expect(await recipients()).toEqual([oldest.email, higherPrice.email, higherPriceLater.email, higherPrice.email])
    const stillOpen = await client.request.post(`/api/book/${practiceId}/sequence-options`, { data: {
      primaryServiceVariantId: standard.id, requestedPressureLevel: 3, preferredProviderId: owner.id,
    } })
    expect(stillOpen.ok()).toBeTruthy()
    expect((await stillOpen.json()).options.map(({ startsAt }: { startsAt: string }) => startsAt))
      .toContain(new Date(+second + 30 * minute).toISOString())
    expect(await prisma.bookingWaitlistCancellationRelease.findUnique({
      where: { id: appointments[1].eventId }, select: { nextAttemptAt: true, currentOfferNoticeId: true },
    })).toEqual({ nextAttemptAt: null, currentOfferNoticeId: null })
  } finally {
    await cleanUpWaitlistFixtures(contexts, async () => {
      await prisma.practice.deleteMany({ where: { id: practiceId } })
      await prisma.legalAcceptance.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } })
      await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
      await prisma.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } })
    })
  }
})
