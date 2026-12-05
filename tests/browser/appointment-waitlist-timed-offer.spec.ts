import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type BrowserContext, type Page } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"
import { submitOverlappingWaitlistClaims } from "./waitlist-claim-race"

async function cancelBooking(page: Page, appointmentId: string) {
  await page.goto(`/calendar/my-bookings?appointment=${appointmentId}`)
  const cancel = page.getByRole("button", { name: "Cancel booking", exact: true })
  const confirm = page.getByRole("button", { name: "Yes, cancel booking" })
  await expect(async () => {
    if (!(await confirm.isVisible())) await cancel.click()
    await expect(confirm).toBeVisible({ timeout: 500 })
  }).toPass()
  await confirm.click()
  await expect(page.getByText("Your booking was cancelled.")).toBeVisible()
}

test("only the timed recipient can claim, and an expired unclaimed opening returns to ordinary booking", async ({ page, browser, baseURL }) => {
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox, "Requires a disposable database and the loopback SMTP fixture.")
  if (!baseURL || !mailbox) throw new Error("Waitlist browser QA needs a base URL and fixture mailbox.")
  test.setTimeout(120_000)

  const run = randomUUID()
  const practiceId = `timed-waitlist-${run}`
  const [owner, customer, recipient, other, secondProvider] = ["owner", "customer", "recipient", "other", "second-provider"].map((name) => ({
    id: `timed-${name}-${run}`, name: `Timed ${name}`, email: `timed-${name}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const users = [owner, customer, recipient, other, secondProvider]
  const staff = page
  const contexts: BrowserContext[] = []
  const startsAt = new Date(Date.now() + 2 * 86_400_000)
  startsAt.setUTCHours(14, 0, 0, 0)
  const minute = 60_000
  const endsAt = new Date(+startsAt + 30 * minute)
  const occupiedStartsAt = new Date(+startsAt - 15 * minute)
  const date = startsAt.toISOString().slice(0, 10)

  await withBrowserFixtureCleanup(async () => {
    for (const user of [customer, recipient, other]) {
      const context = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
      contexts.push(context)
      await installSignedInSessionCookie(context, baseURL, user)
    }
    await prisma.$transaction([
      ...users.map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic timed offer practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "MANUAL", publicRosterConfigured: true } },
        memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: secondProvider.id, role: "THERAPIST" }] },
        availabilityRules: { create: [owner, secondProvider].map(({ id }) => ({
          therapistId: id, dayOfWeek: startsAt.getUTCDay(), startMinute: 9 * 60, endMinute: 18 * 60, timezone: "UTC",
        })) },
        providerBookingPolicies: { create: [owner, secondProvider].map(({ id, name }) => ({
          providerUserId: id, displayLabel: name, practitionerSlug: id,
        })) },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * minute),
      } }),
    ])

    await installSignedInSessionCookie(staff.context(), baseURL, owner)
    await staff.goto(`/calendar/booking?practice=${practiceId}`)
    await expect(staff.getByLabel("Timed offer minutes")).toHaveValue("15")
    const mode = staff.getByLabel("Opening release mode")
    await expect(mode).toHaveValue("FIRST_COME")
    await mode.selectOption("TIMED")
    await staff.getByLabel("Timed offer minutes").fill("12")
    await Promise.all([
      staff.waitForResponse((response) => response.url().includes("/calendar/booking?") && response.request().method() === "POST"),
      staff.getByRole("button", { name: "Save booking policy" }).click(),
    ])
    await staff.reload()
    await expect(mode).toHaveValue("TIMED")
    await expect(staff.getByLabel("Timed offer minutes")).toHaveValue("12")

    const room = await prisma.calendarResource.create({ data: { practiceId, name: "Shared treatment room" } })
    const service = await prisma.serviceType.create({ data: {
      practiceId, name: "Synthetic timed massage", durationMinutes: 30,
      variants: { create: { name: "Restorative", durationMinutes: 30, bufferBeforeMinutes: 15,
        resourceRequirements: { create: { resourceId: room.id } },
      } },
    }, include: { variants: true } })
    const [cancellingClient, intendedClient, otherClient] = await prisma.$transaction([customer, recipient, other].map((user) => (
      prisma.practiceClient.create({ data: { practiceId, userId: user.id } })
    )))
    const laterStart = new Date(+startsAt + 2 * 60 * minute)
    const laterEnd = new Date(+endsAt + 2 * 60 * minute)
    const lastStart = new Date(+startsAt + 3 * 60 * minute)
    const lastEnd = new Date(+endsAt + 3 * 60 * minute)
    const recipientEntries = await prisma.$transaction([
      { startsAt, endsAt }, { startsAt: laterStart, endsAt: laterEnd }, { startsAt: lastStart, endsAt: lastEnd },
    ].map((window) => prisma.bookingWaitlistEntry.create({ data: {
      practiceId, practiceClientId: intendedClient.id, createdById: recipient.id,
      primaryServiceVariantId: service.variants[0].id, requestedPressureLevel: 3,
      preferredProviderId: owner.id, providerPreference: "REQUIRED",
      requestWindows: [{ startsAt: window.startsAt.toISOString(), endsAt: window.endsAt.toISOString() }],
      expiresAt: window.endsAt, requestTimeZone: "UTC",
    } })))
    await prisma.bookingWaitlistEntry.create({ data: {
      practiceId, practiceClientId: otherClient.id, createdById: other.id,
      primaryServiceVariantId: service.variants[0].id, requestedPressureLevel: 3,
      preferredProviderId: owner.id, providerPreference: "REQUIRED",
      requestWindows: [{ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() }],
      expiresAt: endsAt, requestTimeZone: "UTC",
    } })
    const appointments = await prisma.$transaction(async (tx) => {
      const appointments = []
      for (const start of [startsAt, laterStart, lastStart]) {
        const prep = new Date(+start - 15 * minute)
        const end = new Date(+start + 30 * minute)
        const event = await tx.calendarEvent.create({ data: {
          practiceId, ownerUserId: owner.id, title: service.name, startsAt: prep, endsAt: end,
          kind: "APPOINTMENT", status: "CONFIRMED", timezone: "UTC",
          resourceBookings: { create: { resourceId: room.id, startsAt: prep, endsAt: end } },
        } })
        appointments.push(await tx.appointment.create({ data: {
          practiceId, therapistId: owner.id, practiceClientId: cancellingClient.id, eventId: event.id, serviceTypeId: service.id,
          serviceVariantId: service.variants[0].id, startsAt: start, endsAt: end, status: "CONFIRMED",
        } }))
      }
      return appointments
    })
    const [canceller, claimant, outsider] = await Promise.all(contexts.map((context) => context.newPage()))
    async function messages() {
      return (await readFile(mailbox!, "utf8")).trim().split("\n").filter(Boolean)
        .map((line) => JSON.parse(line) as { recipient: string; data: string })
        .filter(({ recipient: address }) => address.includes(run))
    }
    await cancelBooking(canceller, appointments[0].id)
    await expect.poll(async () => (await messages()).map(({ recipient: address }) => address),
      { timeout: 10_000 }).toEqual([recipient.email])
    const link = (await messages())[0].data.match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)?.[0]
    expect(link).toBeTruthy()

    await cancelBooking(canceller, appointments[1].id)
    await expect.poll(() => prisma.bookingWaitlistCancellationRelease.count({
      where: { id: appointments[1].eventId, practiceId, processedAt: { not: null } },
    })).toBe(1)
    expect(await prisma.bookingWaitlistTimedOffer.count({
      where: { practiceId, recipientUserId: recipient.id, notice: { releaseEventId: appointments[1].eventId } },
    })).toBe(0)
    expect(await messages()).toHaveLength(1)
    await outsider.goto(link!)
    await expect(outsider.getByRole("main").getByText("This waitlist opening is unavailable.", { exact: true })).toBeVisible()
    await claimant.goto(link!)
    await expect(claimant.getByRole("main").getByText(/Reserved for you until/)).toBeVisible()
    await expect(claimant.getByRole("button", { name: "Request selected time" })).toBeEnabled()

    const prepProbe = await prisma.serviceType.create({ data: {
      practiceId, name: "Shared room probe", durationMinutes: 15, eligibleProviderIds: [secondProvider.id],
      variants: { create: { name: "15 minutes", durationMinutes: 15, resourceRequirements: { create: { resourceId: room.id } } } },
    }, include: { variants: true } })
    const available = async () => {
      const result = await outsider.request.post(`/api/book/${practiceId}/sequence-options`, { data: {
        primaryServiceVariantId: prepProbe.variants[0].id, requestedPressureLevel: 3, preferredProviderId: secondProvider.id,
      } })
      expect(result.ok()).toBeTruthy()
      return (await result.json() as { options: Array<{ startsAt: string }> }).options.map((option) => option.startsAt)
    }
    // The other provider cannot promise the shared room during the held prep time.
    expect(await available()).not.toContain(occupiedStartsAt.toISOString())
    await staff.goto(`/calendar?practice=${practiceId}&date=${date}`)
    await expect(staff.getByText("Waitlist hold", { exact: true }).first()).toBeVisible()
    async function createRoomProbe() {
      await staff.goto(`/calendar/new/appointment?practice=${practiceId}`)
      await staff.getByRole("combobox").first().click()
      await staff.getByRole("option", { name: secondProvider.name }).click()
      await staff.getByRole("button", { name: /Shared room probe.*Resources/ }).click()
      await staff.getByLabel("Date and time").fill(`${date}T13:45`)
      await staff.getByRole("button", { name: "Create appointment", exact: true }).click()
    }
    await createRoomProbe()
    await expect(staff.getByText("A required room or resource is no longer available.")).toBeVisible()

    const persisted = await prisma.bookingWaitlistTimedOffer.findFirstOrThrow({
      where: { notice: { entryId: recipientEntries[0].id } },
    })
    const issuance = await prisma.bookingWaitlistCancellationRelease.findUniqueOrThrow({
      where: { id: appointments[0].eventId, practiceId, currentOfferNoticeId: persisted.noticeId },
      select: { processedAt: true },
    })
    expect(issuance.processedAt).not.toBeNull()
    expect(+persisted.expiresAt - +issuance.processedAt!).toBe(12 * minute)
    await prisma.bookingWaitlistTimedOffer.update({ where: { noticeId: persisted.noticeId }, data: { expiresAt: new Date(Date.now() - minute) } })
    await claimant.reload()
    await expect(claimant.getByRole("main").getByText("This waitlist opening is unavailable.", { exact: true })).toBeVisible()
    expect(await available()).toContain(occupiedStartsAt.toISOString())
    await createRoomProbe()
    await expect(staff).toHaveURL(new RegExp(`/calendar\\?practice=${practiceId}$`))
    await claimant.goto(`/appointment-waitlist/${recipientEntries[0].id}`)
    await expect(claimant.getByRole("main").getByText("Active", { exact: true })).toBeVisible()

    await cancelBooking(canceller, appointments[2].id)
    await expect.poll(async () => (await messages()).map(({ recipient: address }) => address)).toEqual([recipient.email, recipient.email])
    const lastLink = (await messages())[1].data.match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)?.[0]
    expect(lastLink).toBeTruthy()
    const duplicate = await claimant.context().newPage()
    const claimants = [claimant, duplicate]
    await Promise.all(claimants.map(async (tab) => {
      await tab.goto(lastLink!)
      await expect(tab.getByRole("button", { name: "Request selected time" })).toBeEnabled()
    }))
    await submitOverlappingWaitlistClaims(owner.id, claimants.map((tab) => tab.getByRole("button", { name: "Request selected time" })))
    const receipts = claimants.map((tab) => tab.getByText("Appointment request sent", { exact: true }))
    await expect.poll(async () => (await Promise.all(receipts.map((receipt) => receipt.isVisible()))).filter(Boolean).length).toBe(1)
    const declined = (await receipts[0].isVisible()) ? duplicate : claimant
    await expect(declined.getByText(/The selected appointment is no longer available/)).toBeVisible()
    const noticeId = new URL(lastLink!).pathname.split("/").at(-1)!
    const groups = await prisma.bookingGroup.findMany({
      where: { practiceId, practiceClientId: intendedClient.id, appointments: { some: { startsAt: lastStart } } },
      select: { waitlistOpeningClaim: { select: { id: true, entryId: true } } },
    })
    expect(groups).toEqual([{ waitlistOpeningClaim: { id: noticeId, entryId: recipientEntries[2].id } }])
    await prisma.bookingWaitlistTimedOffer.update({ where: { noticeId }, data: { expiresAt: new Date(Date.now() - minute) } })
    await claimant.reload()
    await expect(claimant.getByRole("link", { name: "Manage booking" })).toBeVisible()
    await expect(claimant.getByRole("button", { name: "Request selected time" })).toHaveCount(0)
    expect(await available()).not.toContain(lastStart.toISOString())
    expect(await messages()).toHaveLength(2)
  }, () => contexts, async () => {
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } })
  })
})
