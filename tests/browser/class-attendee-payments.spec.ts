import { randomUUID } from "node:crypto"
import { writeFileSync } from "node:fs"
import { devices, expect as baseExpect, test, type Page } from "@playwright/test"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { classSeller, startClassGroupPaymentFixture } from "./class-group-payment-fixture"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

// The first visit compiles both scoped receipt routes in the fixture dev server.
const expect = baseExpect.configure({ timeout: 25_000 })

test("each class attendee pays their own held share and verified expiry releases just that share", async ({ page, browser, context, baseURL, isMobile }) => {
  const clock = process.env.ATMO_SOLO_SWITCH_CLOCK
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !process.env.ATMO_SOLO_SWITCH_STRIPE_PORT || !clock,
    "Requires the approved local Browser-QA database, clock and inert Stripe listener.")
  if (!baseURL || !clock) throw new Error("Expected the class test origin and clock.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const users = ["owner", "organizer", "competitor", "ada", "lin", "sam"].map((label) => ({
    id: `share-${label}-${run}`, name: "Synthetic account " + label,
    email: `share-${label}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const [owner, , , ada, lin, sam] = users
  const recipients = ["Synthetic Attendee Ada", "Synthetic Attendee Lin", "Synthetic Attendee Sam"]
  const practiceId = "attendee-class-" + run
  const roomId = "attendee-room-" + run
  const date = new Date(Date.now() + 2 * 86_400_000)
  date.setUTCHours(9, 0, 0, 0)
  const profiles = { ...devices[isMobile ? "Pixel 7" : "Desktop Chrome"], timezoneId: "UTC", locale: "en-US" }
  const resources: { close(): Promise<unknown> }[] = [{ close: async () => { writeFileSync(clock, "0") } }]

  await withBrowserFixtureCleanup(async () => {
    writeFileSync(clock, "0")
    const payments = await startClassGroupPaymentFixture()
    resources.push(payments)
    const clientContexts = []
    for (let index = 1; index < users.length; index++) {
      const client = await browser.newContext(profiles)
      resources.push(client)
      clientContexts.push(client)
    }
    await prisma.$transaction([
      ...users.map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({ documentKey: key, documentVersion: version })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic attendee studio", timezone: "UTC",
        bookingPolicy: { create: { allowBookingForOthers: true } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: date.getUTCDay(), startMinute: 540, endMinute: 720, timezone: "UTC" } },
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
        userId: owner.id, stripeSubscriptionId: "synthetic-share-sub-" + run, stripeCustomerId: "synthetic-share-customer-" + run,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 86_400_000),
      } }),
    ])
    await installSignedInSessionCookie(context, baseURL, owner)
    await Promise.all(clientContexts.map((client, index) => installSignedInSessionCookie(client, baseURL, users[index + 1])))
    const [organizer, competitor, first, second, third] = await Promise.all(clientContexts.map((client) => client.newPage()))
    await Promise.all([first, second, third].map((client) => payments.intercept(client)))

    await page.goto(`/calendar/new/class?practice=${practiceId}&startsAt=${date.toISOString().slice(0, 10)}T09:00`)
    await page.getByLabel("Class title").fill("Synthetic attendee mobility")
    await page.getByLabel("Room or resource").selectOption(roomId)
    await page.getByLabel("Capacity").fill("2")
    await page.getByLabel("Client-facing class").check()
    await page.getByLabel("Let each named attendee pay for their own seat.").check()
    await page.getByRole("button", { name: "Create class" }).click()
    await expect(page.getByRole("heading", { name: "Class roster" })).toBeVisible()
    const rosterUrl = page.url()

    const fillInvitations = async (client: Page, attendees: { name: string; email: string }[]) => {
      await client.goto("/book/" + practiceId)
      const firstName = client.getByLabel("Attendee 1 name")
      await expect(async () => {
        if (!await firstName.isVisible()) await client.getByText("Book class seats", { exact: true }).click()
        await expect(firstName).toBeVisible({ timeout: 500 })
      }).toPass({ timeout: 10_000 })
      for (const [index, recipient] of attendees.entries()) {
        const name = client.getByLabel(`Attendee ${index + 1} name`)
        if (index > 0) await expect(async () => {
          if (!await name.isVisible()) await client.getByRole("button", { name: "Add attendee" }).click()
          await expect(name).toBeVisible({ timeout: 500 })
        }).toPass({ timeout: 10_000 })
        await name.fill(recipient.name)
        await client.getByLabel(`Attendee ${index + 1} email`).fill(recipient.email)
      }
      await client.getByLabel("I have each attendee’s permission", { exact: false }).check()
    }
    const invite = (client: Page) => client.getByRole("button", { name: "Create payment invitations" })
    const pathFor = async (client: Page, name: string) => new URL(await client.getByLabel("Payment link for " + name).inputValue()).pathname
    const rosterPayments = page.getByRole("region", { name: "Attendee payment commitments" })
    const rosterSeats = (count: number) => page.getByRole("main").getByText(`${count} of 2 seats reserved`, { exact: true })
    const paymentRow = (client: Page, name: string) => client.getByRole("listitem").filter({ hasText: name })
    await fillInvitations(organizer, [{ name: recipients[0], email: ada.email.toUpperCase() }, { name: recipients[1], email: lin.email }])
    await fillInvitations(competitor, [{ name: recipients[2], email: sam.email }])
    await invite(organizer).click()
    await expect(organizer.getByRole("heading", { name: "Class attendee payments", exact: true })).toBeVisible()
    const organizerUrl = organizer.url()
    const firstPath = await pathFor(organizer, recipients[0])
    const secondPath = await pathFor(organizer, recipients[1])
    await expect(paymentRow(organizer, recipients[0]).getByText("Pending payment")).toBeVisible()
    await expect(paymentRow(organizer, recipients[1]).getByText("Pending payment")).toBeVisible()
    await expect(organizer.getByText(ada.email, { exact: true })).toHaveCount(0)
    expect(payments.checkouts.size).toBe(0)

    await invite(competitor).click()
    await expect(competitor.getByText(/There are not enough seats for this group/)).toBeVisible()
    await page.reload()
    await expect(rosterPayments.getByText("2 seats held for attendee payment.")).toBeVisible()
    await expect(rosterPayments.getByText("Pending payment", { exact: true })).toHaveCount(2)
    await expect(rosterSeats(0)).toBeVisible()

    await organizer.goto(firstPath)
    await expect(organizer.getByRole("heading", { name: "Class share unavailable" })).toBeVisible()
    await expect(organizer.getByText(recipients[0], { exact: true })).toHaveCount(0)
    await second.goto(firstPath)
    await expect(second.getByRole("heading", { name: "Class share unavailable" })).toBeVisible()
    await first.goto(organizerUrl)
    await expect(first.getByRole("heading", { name: "Class attendee payments unavailable" })).toBeVisible()
    await first.goto(firstPath)
    const firstReceipt = first.getByRole("main")
    await expect(firstReceipt.getByText(recipients[0], { exact: true })).toBeVisible()
    await expect(first.getByText(recipients[1], { exact: true })).toHaveCount(0)
    await expect(firstReceipt.getByText("$15.00 USD", { exact: true })).toBeVisible()
    await expect(firstReceipt.getByText(classSeller, { exact: true })).toBeVisible()

    await first.getByRole("button", { name: "Open Stripe Checkout" }).click()
    await expect(first.getByText(/Stripe could not verify the checkout/)).toBeVisible()
    expect(payments.checkouts.size).toBe(1)
    const originalCheckout = [...payments.checkouts.values()][0]
    const invitationAdvanceMs = 31 * 60_000
    writeFileSync(clock, String(invitationAdvanceMs))
    await expect(async () => {
      await page.reload()
      await expect(rosterPayments.getByText("1 seat held for attendee payment.")).toBeVisible({ timeout: 500 })
      await expect(rosterPayments.getByText(recipients[1], { exact: true })).toHaveCount(0)
    }).toPass({ timeout: 10_000 })
    await organizer.goto(organizerUrl)
    await expect(paymentRow(organizer, recipients[1]).getByText("Expired", { exact: true })).toBeVisible()

    // Reallocation of the undispatched invitation cannot release the ambiguous Stripe share.
    await fillInvitations(competitor, [{ name: recipients[2], email: sam.email }])
    await invite(competitor).click()
    await expect(competitor.getByRole("heading", { name: "Class attendee payments", exact: true })).toBeVisible()
    const thirdPath = await pathFor(competitor, recipients[2])
    await Promise.all([first.goto(firstPath), second.goto(secondPath), third.goto(thirdPath)])
    await second.getByRole("button", { name: "Retry payment" }).click()
    await expect(second.getByText("This class is full. No payment was collected.")).toBeVisible()

    expect(Date.now() + invitationAdvanceMs).toBeLessThan(originalCheckout.expiresAt * 1000)
    const duplicate = await first.context().newPage()
    await duplicate.goto(firstPath)
    await Promise.all([first, duplicate].map((client) => client.getByRole("button", { name: "Retry payment" }).click()))
    await Promise.all([first, duplicate].map((client) => expect(client.getByRole("heading", { name: "Pay $15.00" })).toBeVisible()))
    expect(first.url()).toBe(duplicate.url())
    expect(payments.checkouts.size).toBe(1)
    await duplicate.close()

    await third.getByRole("button", { name: "Open Stripe Checkout" }).click()
    await expect(third.getByRole("heading", { name: "Pay $15.00" })).toBeVisible()
    const failed = [...payments.checkouts.values()][1]
    expect(failed.id).not.toBe(originalCheckout.id)
    expect((await payments.deliver(page, originalCheckout, "checkout.session.completed", "acct_OtherClassSeller")).status()).toBe(204)
    expect((await payments.deliver(page, originalCheckout, "checkout.session.completed")).status()).toBe(503)
    originalCheckout.status = "paid"
    originalCheckout.amountReceived = 3000
    expect((await payments.deliver(page, originalCheckout, "checkout.session.completed")).status()).toBe(503)
    const originalAttempt = await prisma.calendarClassAttendeeAttempt.findUniqueOrThrow({
      where: { id: originalCheckout.orderId },
      select: { status: true, paidAt: true, paymentIntentId: true,
        share: { select: { attendeeName: true, enrollment: { select: { id: true } } } } },
    })
    expect(originalAttempt).toEqual({ status: "PENDING", paidAt: null, paymentIntentId: null,
      share: { attendeeName: recipients[0], enrollment: null } })

    // A disabled merchant can still reconcile its original attested transaction.
    await prisma.practiceStripeMerchant.update({ where: { practiceId }, data: { collectionEnabled: false } })
    originalCheckout.amountReceived = 1500
    const settled = await Promise.all([
      payments.deliver(page, originalCheckout, "checkout.session.completed"),
      payments.deliver(page, originalCheckout, "checkout.session.completed"),
      first.goto(originalCheckout.returnPath),
    ])
    expect(settled.slice(0, 2).map((response) => response?.status())).toEqual([204, 204])
    await expect(first.getByRole("heading", { name: "Class share receipt", exact: true })).toBeVisible()
    await expect(firstReceipt.getByRole("status").filter({ hasText: "Payment confirmed. Your seat is reserved." })).toBeVisible()

    await organizer.reload()
    await expect(paymentRow(organizer, recipients[0]).getByText("Paid", { exact: true })).toBeVisible()
    await expect(paymentRow(organizer, recipients[1]).getByText("Expired", { exact: true })).toBeVisible()
    await page.reload()
    await expect(rosterPayments.getByText("Paid", { exact: true })).toHaveCount(1)
    await expect(rosterPayments.getByText("Pending payment", { exact: true })).toHaveCount(1)
    await expect(rosterSeats(1)).toBeVisible()

    await third.goto(thirdPath)
    await third.getByRole("button", { name: "Cancel checkout" }).click()
    await expect(third.getByText(/Your hold ended/)).toBeVisible()
    expect(failed.status).toBe("expired")
    expect((await payments.deliver(page, failed, "checkout.session.expired")).status()).toBe(204)
    expect((await payments.deliver(page, failed, "checkout.session.completed")).status()).toBe(204)
    await prisma.practiceStripeMerchant.update({ where: { practiceId }, data: { collectionEnabled: true } })

    // Both expired links may retry, but only one can acquire the last seat.
    await second.reload()
    await Promise.all([second, third].map((client) => client.getByRole("button", { name: "Retry payment" }).click()))
    await expect.poll(() => payments.checkouts.size).toBe(3)
    const retry = [...payments.checkouts.values()][2]
    expect(retry.id).not.toBe(failed.id)
    const retryPath = new URL(retry.returnPath, baseURL).pathname
    expect([secondPath, thirdPath]).toContain(retryPath)
    const retryOwner = retryPath === secondPath ? second : third
    const other = retryOwner === second ? third : second
    await expect(retryOwner.getByRole("heading", { name: "Pay $15.00", exact: true })).toBeVisible()
    await expect(other.getByText("This class is full. No payment was collected.", { exact: true })).toBeVisible()
    expect(payments.checkouts.size).toBe(3)
    retry.status = "paid"
    expect((await payments.deliver(page, retry, "checkout.session.completed")).status()).toBe(204)
    await retryOwner.goto(retry.returnPath)
    await expect(retryOwner.getByRole("heading", { name: "Class share receipt", exact: true })).toBeVisible()
    await other.goto(retry.returnPath)
    await expect(other.getByRole("heading", { name: "Class share unavailable" })).toBeVisible()
    await page.goto(rosterUrl)
    await expect(rosterSeats(2)).toBeVisible()
    await expect(rosterPayments.getByText("Paid", { exact: true })).toHaveCount(2)
    const attendanceRow = paymentRow(page, recipients[0]).filter({ has: page.getByLabel("Attendance") })
    await expect(async () => {
      await attendanceRow.getByLabel("Attendance").selectOption("ATTENDED")
      await expect(attendanceRow.getByLabel("Attendance")).toHaveValue("ATTENDED", { timeout: 500 })
    }).toPass({ timeout: 10_000 })
    await attendanceRow.getByRole("button", { name: "Save attendance" }).click()
    await expect(attendanceRow.getByText("Attendance saved.", { exact: true })).toBeVisible()
  }, () => resources, async () => {
    const classScope = { calendarClass: { event: { practiceId } } }
    await prisma.calendarClassEnrollment.deleteMany({ where: classScope })
    await prisma.calendarClassAttendeeGroup.deleteMany({ where: classScope })
    await prisma.practiceStripeMerchant.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } })
  })
})
