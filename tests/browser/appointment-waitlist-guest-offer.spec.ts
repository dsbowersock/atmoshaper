import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"
import { startWaitlistSmsCapture } from "./waitlist-sms-capture"

test("a guest verifies the recorded email before seeing or claiming a timed opening", async ({ page, browser, baseURL }) => {
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  const smsEndpoint = process.env.ATMO_WAITLIST_SMS_TEST_URL
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox, "Requires disposable PostgreSQL and loopback SMTP.")
  if (!baseURL || !mailbox) throw new Error("The guest offer fixture needs a base URL and mailbox.")
  test.setTimeout(120_000)

  const run = randomUUID()
  const practiceId = `guest-timed-${run}`
  const guestEmail = `guest-timed-${run}@example.invalid`
  const users = ["owner", "customer"].map((name) => ({
    id: `guest-timed-${name}-${run}`, name: `Guest offer ${name}`, email: `guest-timed-${name}-${run}@example.invalid`,
    authSessionVersion: 0,
  }))
  const [owner, customer] = users
  const contexts = await Promise.all([1, 2, 3].map(() => browser.newContext({
    viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC",
  })))
  const [canceller, claimant, forwarded] = await Promise.all(contexts.map((context) => context.newPage()))
  const startsAt = new Date(Date.now() + 2 * 86_400_000)
  startsAt.setUTCHours(14, 0, 0, 0)
  const endsAt = new Date(+startsAt + 30 * 60_000)
  const occupiedStart = new Date(+startsAt - 15 * 60_000)
  const practiceName = "Synthetic guest offer practice"
  const venueId = `guest-offer-venue-${run}`
  const otherVenueId = `other-guest-offer-venue-${run}`
  const venueName = "Synthetic guest offer venue"

  async function messages() {
    return (await readFile(mailbox!, "utf8")).trim().split("\n").filter(Boolean)
      .map((line) => JSON.parse(line) as { recipient: string; data: string })
      .filter(({ recipient }) => recipient === guestEmail)
  }

  const smsCapture = smsEndpoint ? await startWaitlistSmsCapture(smsEndpoint) : null
  const guestPhone = "+12025550168"
  const openingEmailCount = smsCapture ? 0 : 1
  try {
    await prisma.$transaction([
      ...users.map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: practiceName, timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "MANUAL", waitlistTimedOffers: true } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        fixedLocations: { create: [[venueId, venueName], [otherVenueId, "Alternative guest offer venue"]].map(([id, name]) => ({
          id, name, timezone: "UTC", published: true,
          weeklyHours: [{ dayOfWeek: startsAt.getUTCDay(), startMinute: 9 * 60, endMinute: 18 * 60 }],
        })) },
        availabilityRules: { create: {
          therapistId: owner.id, dayOfWeek: startsAt.getUTCDay(), startMinute: 9 * 60, endMinute: 18 * 60, timezone: "UTC",
        } },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-guest-sub-${run}`, stripeCustomerId: `synthetic-guest-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } }),
    ])
    const room = await prisma.calendarResource.create({ data: { practiceId, name: "Guest offer treatment room" } })
    const service = await prisma.serviceType.create({ data: {
      practiceId, name: "Synthetic private guest massage", durationMinutes: 30,
      cancellationPolicy: "Contact the practice to arrange cancellation.",
      variants: { create: { name: "Restorative", durationMinutes: 30, bufferBeforeMinutes: 15,
        resourceRequirements: { create: { resourceId: room.id } },
      } },
    }, include: { variants: true } })
    const [cancellingClient, guest] = await Promise.all([
      prisma.practiceClient.create({ data: { practiceId, userId: customer.id } }),
      prisma.practiceClient.create({ data: { practiceId, email: guestEmail, displayName: "Synthetic Waitlist Guest", phone: "555-0101" } }),
    ])
    await prisma.bookingWaitlistEntry.create({ data: {
      practiceId, practiceClientId: guest.id, primaryServiceVariantId: service.variants[0].id, requestedPressureLevel: 3,
      preferredProviderId: owner.id, providerPreference: "REQUIRED",
      preferredLocationId: venueId, locationPreference: "REQUIRED",
      requestWindows: [{ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() }],
      expiresAt: endsAt, requestTimeZone: "UTC",
      ...(smsCapture ? { emailNotices: false, smsConsentPhone: guestPhone, smsConsentedAt: new Date() } : {}),
    } })
    const event = await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: owner.id, title: service.name, startsAt: occupiedStart, endsAt,
      kind: "APPOINTMENT", status: "CONFIRMED", timezone: "UTC",
      resourceBookings: { create: { resourceId: room.id, startsAt: occupiedStart, endsAt } },
    } })
    const appointment = await prisma.appointment.create({ data: {
      practiceId, therapistId: owner.id, practiceClientId: cancellingClient.id, eventId: event.id, serviceTypeId: service.id,
      serviceVariantId: service.variants[0].id, startsAt, endsAt, status: "CONFIRMED", fixedLocationId: venueId,
    } })

    await installSignedInSessionCookie(canceller.context(), baseURL, customer)
    await canceller.goto(`/calendar/my-bookings?appointment=${appointment.id}`)
    const cancel = canceller.getByRole("button", { name: "Cancel booking", exact: true })
    const confirm = canceller.getByRole("button", { name: "Yes, cancel booking" })
    await expect(async () => {
      if (!(await confirm.isVisible())) await cancel.click()
      await expect(confirm).toBeVisible({ timeout: 500 })
    }).toPass()
    await confirm.click()
    await expect(canceller.getByText("Your booking was cancelled.")).toBeVisible()
    if (smsCapture) await expect.poll(() => smsCapture.texts.map(({ to }) => to), { timeout: 15_000 }).toEqual([guestPhone])
    await expect.poll(async () => (await messages()).length, { timeout: 15_000 }).toBe(openingEmailCount)
    const openingMessage = smsCapture ? smsCapture.texts[0].message : (await messages())[0].data
    const link = openingMessage.match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)?.[0]
    expect(link).toBeTruthy()
    await forwarded.goto(link!)
    await expect(forwarded.getByRole("button", { name: "Send verification code" })).toBeVisible()
    await expect(forwarded.getByRole("main").getByText(practiceName)).toHaveCount(0)
    await expect(forwarded.getByText(venueName, { exact: true })).toHaveCount(0)
    await expect(forwarded.getByText(/Reserved for you until/)).toHaveCount(0)
    await expect(forwarded.getByRole("button", { name: "Request selected time" })).toHaveCount(0)
    await expect.poll(async () => (await messages()).length).toBe(openingEmailCount)
    const publicAvailability = await forwarded.request.post(`/api/book/${practiceId}/sequence-options`, {
      data: { primaryServiceVariantId: service.variants[0].id, requestedPressureLevel: 3, fixedLocationId: otherVenueId },
    })
    expect(publicAvailability.ok()).toBeTruthy()
    expect((await publicAvailability.json() as { options: Array<{ startsAt: string }> }).options.map(({ startsAt }) => startsAt))
      .not.toContain(startsAt.toISOString())

    await claimant.goto(link!)
    const staleVerification = await claimant.context().newPage()
    await staleVerification.goto(link!)
    await claimant.getByRole("button", { name: "Send verification code" }).click()
    await expect(claimant.getByText(/a code will be sent/)).toBeVisible()
    await expect.poll(async () => (await messages()).length).toBe(openingEmailCount + 1)
    const verificationCode = (await messages())[openingEmailCount].data.match(/\r?\n([A-Za-z0-9_-]{12})\r?\n/)?.[1]
    expect(verificationCode).toBeTruthy()

    async function submitCode(page: Page) {
      await page.getByLabel("Verification code").fill(verificationCode!)
      await Promise.all([
        page.waitForResponse((response) => response.url() === link && response.request().method() === "POST"),
        page.getByRole("button", { name: "Verify email" }).click(),
      ])
    }
    async function expectDenied(page: Page) {
      await expect(page.getByRole("button", { name: "Verify email" })).toBeEnabled()
      await expect(page.getByText(/This code is invalid or has expired/)).toBeVisible()
      await expect(page.getByRole("main").getByText(practiceName)).toHaveCount(0)
    }
    await submitCode(forwarded)
    await expectDenied(forwarded)

    // A code delivered before policy or deadline changes must still recheck the offer.
    const noticeId = new URL(link!).pathname.split("/").at(-1)!
    const { expiresAt } = await prisma.bookingWaitlistTimedOffer.findUniqueOrThrow({ where: { noticeId } })
    await prisma.bookingWaitlistTimedOffer.update({ where: { noticeId }, data: { expiresAt: new Date(Date.now() - 60_000) } })
    await submitCode(claimant)
    await expectDenied(claimant)
    await prisma.bookingWaitlistTimedOffer.update({ where: { noticeId }, data: { expiresAt } })
    await prisma.bookingPolicy.update({ where: { practiceId }, data: { requireClientAccount: true } })
    await submitCode(claimant)
    await expectDenied(claimant)
    await prisma.bookingPolicy.update({ where: { practiceId }, data: { requireClientAccount: false } })
    await prisma.practice.update({ where: { id: practiceId }, data: { bookingPaymentMode: "FULL_PREPAYMENT" } })
    await submitCode(claimant)
    await expectDenied(claimant)
    await prisma.practice.update({ where: { id: practiceId }, data: { bookingPaymentMode: "PAY_AT_APPOINTMENT" } })
    await prisma.practiceClient.update({ where: { id: guest.id }, data: { email: "new-contact@example.invalid" } })
    await submitCode(claimant)
    await expectDenied(claimant)
    await prisma.practiceClient.update({ where: { id: guest.id }, data: { email: guestEmail } })

    await submitCode(claimant)
    await expect(claimant.getByRole("main").getByRole("heading", { name: practiceName })).toBeVisible()
    await expect(claimant.getByLabel("Email", { exact: true })).toHaveValue(guestEmail)
    await expect(claimant.getByLabel("Email", { exact: true })).toHaveAttribute("readonly", "")
    await submitCode(staleVerification)
    await expect(staleVerification.getByText(/This code is invalid or has expired/)).toBeVisible()

    // Keep the booking attached to the exact guest client on the entry.
    await prisma.practiceClient.create({ data: { practiceId, email: guestEmail, displayName: "Separate imported client" } })
    async function prepareClaim(page: Page) {
      await page.getByLabel("Name", { exact: true }).fill("Verified Waitlist Guest")
      await page.getByLabel("Phone", { exact: true }).fill("202-555-0101")
      await page.getByRole("button", { name: "Review booking", exact: true }).click()
      await expect(page.getByText(/Reserved for you until/)).toBeVisible()
      await expect(page.getByText(venueName, { exact: true }).first()).toBeVisible()
      await expect(page.getByText(/Contact the practice to arrange cancellation/)).toBeVisible()
      await expect(page.getByRole("button", { name: "Request selected time" })).toBeEnabled()
    }
    await prepareClaim(claimant)
    await claimant.locator('input[type="hidden"][name="guestEmail"]').evaluate((input: HTMLInputElement) => {
      input.value = "wrong@example.invalid"
    })
    await claimant.getByRole("button", { name: "Request selected time" }).click()
    await expect(claimant.getByText(/The selected appointment is no longer available/)).toBeVisible()

    const race = await claimant.context().newPage()
    await Promise.all([claimant, race].map(async (page) => {
      await page.goto(link!)
      await prepareClaim(page)
    }))
    await Promise.all([claimant, race].map((page) => page.getByRole("button", { name: "Request selected time" }).click()))
    const receipts = [claimant, race].map((page) => page.getByText("Appointment request sent", { exact: true }))
    await expect.poll(async () => (await Promise.all(receipts.map((receipt) => receipt.isVisible()))).filter(Boolean).length).toBe(1)
    const winner = await receipts[0].isVisible() ? claimant : race
    const other = winner === claimant ? race : claimant
    await expect(other.getByText(/The selected appointment is no longer available/)).toBeVisible()
    await expect(winner.getByRole("link", { name: "Manage booking" })).toBeVisible()
    await forwarded.reload()
    await expect(forwarded.getByRole("main").getByText(practiceName)).toHaveCount(0)
    await expect(forwarded.getByRole("link", { name: "Manage booking" })).toHaveCount(0)

    await installSignedInSessionCookie(page.context(), baseURL, owner)
    const requestsPath = `/calendar/requests?practice=${practiceId}`
    await page.goto(requestsPath)
    await expect(page.getByRole("main").getByText(/Verified Waitlist Guest/).first()).toBeVisible()
    await expect(page.getByRole("main").getByText(/Separate imported client/)).toHaveCount(0)
    await page.getByRole("button", { name: "Confirm", exact: true }).click()
    await expect(page.getByRole("main").getByText("No open waitlist entries.", { exact: true })).toBeVisible()
    await winner.goto(link!)
    const receipt = winner.getByRole("main")
    await expect(receipt.getByText("Appointment confirmed", { exact: true })).toBeVisible()
    await receipt.getByRole("link", { name: "Manage booking" }).click()
    await expect(winner.getByRole("main").getByText("Confirmed by the practice", { exact: true })).toBeVisible()
  } finally {
    await smsCapture?.close()
    await Promise.all(contexts.map((context) => context.close()))
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } })
  }
})
