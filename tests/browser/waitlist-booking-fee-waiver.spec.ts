import { randomUUID } from "node:crypto"
import { expect, test, type Page } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { sequenceOptionKey, type SequenceOptionLike } from "../../lib/public-booking-picker"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

const waivedCopy = "Late cancellation and no-show fees are waived for this waitlist booking ($0.00)."

// The app retains hidden page content during navigation.
const visiblePage = (target: Page) => target.locator("main:visible")

test("the accepted waiver belongs to a verified waitlist claim and survives payment policy edits", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || process.env.ATMO_WAITLIST_FEE_WAIVER_QA !== "1",
    "Requires disposable PostgreSQL and an inert Stripe configuration.")
  if (!baseURL) throw new Error("The card reservation fixture needs a base URL.")
  test.setTimeout(150_000)
  const run = randomUUID()
  const practiceId = `fee-waiver-${run}`
  const [owner, buyer, staff] = ["owner", "buyer", "staff"].map((role) => ({
    id: `fee-waiver-${role}-${run}`, email: `fee-waiver-${role}-${run}@example.invalid`,
    name: `Fee waiver ${role}`, authSessionVersion: 0,
  }))
  const bookingDate = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const openingStart = new Date(`${bookingDate}T10:00:00Z`)
  const openingEnd = new Date(`${bookingDate}T10:30:00Z`)
  const contexts = await Promise.all([buyer, staff].map(async (user) => {
    const context = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
    await installSignedInSessionCookie(context, baseURL, user)
    return context
  }))
  const [client, reception] = await Promise.all(contexts.map((context) => context.newPage()))
  const ordinary = await contexts[0].newPage()
  const settingsPath = `/calendar/booking?practice=${practiceId}`
  const feePath = (appointmentId: string) => `/calendar/no-show-fees?practice=${practiceId}&appointment=${appointmentId}`

  async function savePolicy(waive: boolean, fee = "25.00") {
    await page.goto(settingsPath)
    await visiblePage(page).getByLabel("Maximum fee in US dollars").fill(fee)
    const checkbox = visiblePage(page).getByRole("checkbox", { name: /Waive late cancellation and no-show fees/ })
    await checkbox.setChecked(waive)
    const [saved] = await Promise.all([
      page.waitForResponse((response) => response.url().includes(settingsPath) && response.request().method() === "POST"),
      visiblePage(page).getByRole("button", { name: "Save payment policy" }).press("Enter"),
    ])
    expect(await saved.finished()).toBeNull()
    await page.reload()
    if (waive) await expect(checkbox).toBeChecked()
    else await expect(checkbox).not.toBeChecked()
    await expect(visiblePage(page).getByLabel("Maximum fee in US dollars")).toHaveValue(fee)
  }

  async function submitReservation(target: Page) {
    await visiblePage(target).locator('input[name="cardReserveAccepted"]').check()
    await visiblePage(target).getByRole("button", { name: "Request selected time", exact: true }).click()
  }

  async function chooseOrdinaryTime(time: RegExp) {
    await ordinary.goto(`/book/${practiceId}`)
    const chooseTime = visiblePage(ordinary).getByRole("button", { name: "Choose time", exact: true })
    await expect(async () => {
      if (!await chooseTime.isVisible()) await visiblePage(ordinary).getByRole("button", { name: "Continue", exact: true }).click()
      await expect(chooseTime).toBeVisible({ timeout: 800 })
    }).toPass()
    await chooseTime.click()
    const day = visiblePage(ordinary).locator(`[data-public-booking-day="${bookingDate}"]`)
    if (!await day.isVisible()) {
      await visiblePage(ordinary).getByRole("button", { name: "Choose availability date" }).click()
      await ordinary.locator(`[role="gridcell"][data-day="${bookingDate}"] button`).click()
    }
    await visiblePage(ordinary).locator(`[data-public-booking-times="${bookingDate}"]`).getByRole("button", { name: time }).first().click()
  }

  function receiptAppointmentId(target: Page) {
    const id = new URL(target.url()).searchParams.get("appointment")
    if (!id) throw new Error("The buyer receipt needs an appointment.")
    return id
  }

  /** Continue at the persisted settlement boundary so browser QA never sends a processor request. */
  async function loadVerifiedReservation(appointmentId: string) {
    const appointment = await prisma.appointment.findUniqueOrThrow({ where: { id: appointmentId } })
    const bookingGroupId = appointment.bookingGroupId!
    const verifiedAt = new Date()
    await prisma.$transaction([
      prisma.bookingPrepayment.update({ where: { bookingGroupId }, data: { state: "CONFIRMED" } }),
      prisma.bookingCardConsent.update({ where: { bookingGroupId }, data: {
        verifiedAt, authorizedAt: verifiedAt, sellerName: "Synthetic waiver studio", statementDescriptor: "SYNTHETIC STUDIO",
        customerId: "cus_waiverFixture", paymentMethodId: "pm_waiverFixture", setupIntentId: `seti_${randomUUID().replaceAll("-", "")}`,
      } }),
      prisma.bookingGroup.update({ where: { id: bookingGroupId }, data: { status: "CONFIRMED" } }),
      prisma.appointment.update({ where: { id: appointmentId }, data: { status: "CONFIRMED" } }),
      prisma.calendarEvent.update({ where: { id: appointment.eventId }, data: { status: "CONFIRMED" } }),
    ])
    return appointment
  }

  try {
    await prisma.$transaction([
      ...[owner, buyer, staff].map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(), legalAcceptances: {
          create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({ documentKey: key, documentVersion: version })),
        },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic waiver studio", timezone: "UTC", publicLocationLabel: "Main studio",
        bookingPaymentMode: "CARD_TO_RESERVE", cardReserveFeeCents: 2500, cardReserveCancelHours: 72, cardReserveGraceMinutes: 10,
        bookingPolicy: { create: { approvalMode: "MANUAL", staffVisibility: "PUBLIC_LABELS" } },
        memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: staff.id, role: "STAFF" }] },
        availabilityRules: { create: {
          therapistId: owner.id, dayOfWeek: openingStart.getUTCDay(), startMinute: 9 * 60, endMinute: 18 * 60, timezone: "UTC",
        } },
        stripeMerchant: { create: {
          kind: "EXISTING_STANDARD", accountId: `acct_${run.replaceAll("-", "")}`, livemode: false,
          sellerConfirmedById: owner.id, sellerIdentityKey: "synthetic-waiver-seller",
        } },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-waiver-${run}`, stripeCustomerId: `synthetic-waiver-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } }),
    ])
    const service = await prisma.serviceType.create({ data: {
      practiceId, name: "Synthetic waiver massage", durationMinutes: 30,
      variants: { create: { name: "Restorative", durationMinutes: 30, priceCents: 8000 } },
    }, include: { variants: true } })
    const variantId = service.variants[0].id
    const practiceClient = await prisma.practiceClient.create({ data: { practiceId, userId: buyer.id, email: buyer.email } })
    const entry = await prisma.bookingWaitlistEntry.create({ data: {
      practiceId, practiceClientId: practiceClient.id, createdById: buyer.id, primaryServiceVariantId: variantId,
      requestedPressureLevel: 3, preferredProviderId: owner.id, providerPreference: "REQUIRED",
      requestWindows: [{ startsAt: openingStart.toISOString(), endsAt: openingEnd.toISOString() }],
      requestTimeZone: "UTC", expiresAt: openingEnd,
    } })
    const options = await client.request.post(`/api/book/${practiceId}/sequence-options`, {
      data: { primaryServiceVariantId: variantId, requestedPressureLevel: 3, preferredProviderId: owner.id },
    })
    expect(options.ok()).toBeTruthy()
    const opening = (await options.json() as { options: SequenceOptionLike[] }).options.find(({ startsAt }) => startsAt === openingStart.toISOString())
    if (!opening) throw new Error("The released appointment must resolve to a current public option.")
    const notice = await prisma.bookingWaitlistOpeningNotice.create({ data: {
      releaseEventId: randomUUID(), entryId: entry.id, recipientEmail: buyer.email,
      startsAt: openingStart, providerUserId: owner.id, primaryServiceVariantId: variantId, optionKey: sequenceOptionKey(opening),
    } })
    const openingPath = `/appointment-waitlist/openings/${notice.id}`
    await installSignedInSessionCookie(page.context(), baseURL, owner)
    await savePolicy(true)

    await reception.goto(openingPath)
    await expect(visiblePage(reception).getByText("This waitlist opening is unavailable.", { exact: true })).toBeVisible()
    await client.goto(openingPath)
    await expect(visiblePage(client).getByText(waivedCopy, { exact: true })).toBeVisible()
    await expect(visiblePage(client).getByLabel(/accept the waitlist booking terms/)).toBeVisible()
    const waivedTerms = await visiblePage(client).locator('input[name="cardReserveTerms"]').inputValue()
    await savePolicy(false)
    await submitReservation(client)
    await expect(visiblePage(client).getByRole("button", { name: "Refresh times" })).toBeVisible()

    // Reject waiver terms copied to an ordinary booking, even when that buyer has a valid open waitlist entry.
    await savePolicy(true)
    await chooseOrdinaryTime(/10:00 AM.*10:30 AM/)
    await expect(visiblePage(ordinary).getByText(/Fee up to \$25\.00/)).toBeVisible()
    const termsInput = visiblePage(ordinary).locator('input[name="cardReserveTerms"]')
    await termsInput.evaluate((input: HTMLInputElement, terms) => { input.value = terms }, waivedTerms)
    await submitReservation(ordinary)
    await expect(visiblePage(ordinary).getByRole("button", { name: "Refresh times" })).toBeVisible()

    await client.goto(openingPath)
    await submitReservation(client)
    await expect(visiblePage(client).getByText("The practice needs to approve your request before card setup opens.")).toBeVisible()
    await expect(visiblePage(client).getByText(waivedCopy, { exact: true })).toBeVisible()
    const appointmentId = receiptAppointmentId(client)
    await chooseOrdinaryTime(/11:00 AM.*11:30 AM/)
    await expect(visiblePage(ordinary).getByText(/Fee up to \$25\.00/)).toBeVisible()
    await submitReservation(ordinary)
    await expect(visiblePage(ordinary).getByText("The practice needs to approve your request before card setup opens.")).toBeVisible()
    await expect(visiblePage(ordinary).getByText(waivedCopy, { exact: true })).toHaveCount(0)
    const ordinaryAppointmentId = receiptAppointmentId(ordinary)
    await savePolicy(false, "40.00")
    await client.goto(openingPath)
    await expect(visiblePage(client).getByText(waivedCopy, { exact: true })).toBeVisible()
    expect(receiptAppointmentId(client)).toBe(appointmentId)
    await client.context().close()

    const appointment = await loadVerifiedReservation(appointmentId)
    await page.goto(feePath(appointmentId))
    await expect(visiblePage(page).getByText("Booking source · Waitlist opening")).toBeVisible()
    await expect(visiblePage(page).getByText(waivedCopy, { exact: true })).toBeVisible()
    await visiblePage(page).getByRole("button", { name: "Record client cancellation" }).press("Enter")
    await expect(visiblePage(page).getByText("Appointment outcome recorded.", { exact: true })).toBeVisible()
    await expect(visiblePage(page).getByText("Recorded outcome · Client cancellation")).toBeVisible()
    await expect(visiblePage(page).getByRole("button", { name: /Charge|Waive fee/ })).toHaveCount(0)
    await reception.goto(feePath(appointmentId))
    await expect(visiblePage(reception).getByText("Fee review requires authority for the original collecting business and unchanged booking terms.")).toBeVisible()
    await expect(visiblePage(reception).getByRole("button", { name: /Charge|Waive fee/ })).toHaveCount(0)

    await loadVerifiedReservation(ordinaryAppointmentId)
    await page.goto(feePath(ordinaryAppointmentId))
    await expect(visiblePage(page).getByText(/Accepted fee up to \$25\.00/)).toBeVisible()
    await expect(visiblePage(page).getByText("Booking source · Waitlist opening")).toHaveCount(0)
    // The staff input records whole seconds, so use an occurrence after the verified consent.
    const cancellationTime = new Date(Math.ceil(Date.now() / 1000) * 1000)
    await expect.poll(Date.now).toBeGreaterThanOrEqual(+cancellationTime)
    await visiblePage(page).getByLabel(/When the client canceled/).fill(cancellationTime.toISOString().slice(0, 19))
    await visiblePage(page).getByRole("button", { name: "Record client cancellation" }).press("Enter")
    await expect(visiblePage(page).getByRole("button", { name: "Charge $25.00", exact: true })).toBeVisible()
    await reception.goto(feePath(ordinaryAppointmentId))
    await expect(visiblePage(reception).getByRole("button", { name: "Waive fee", exact: true })).toHaveCount(0)
    await reception.context().close()
    await visiblePage(page).getByRole("button", { name: "Waive fee", exact: true }).press("Enter")
    await expect(visiblePage(page).getByText("Fee waived.", { exact: true })).toBeVisible()

    // Persisted evidence remains useful after the waitlist notice is no longer available.
    await prisma.bookingWaitlistOpeningNotice.delete({ where: { id: notice.id } })
    await page.goto(feePath(appointmentId), { waitUntil: "domcontentloaded" })
    await expect(visiblePage(page).getByText("Booking source · Waitlist opening")).toBeVisible()
    await expect(visiblePage(page).getByText(waivedCopy, { exact: true })).toBeVisible()
    const audit = await prisma.calendarAuditLog.findFirstOrThrow({
      where: { practiceId, eventId: appointment.eventId, metadata: { path: ["waitlistOpeningId"], equals: notice.id } },
    })
    expect(audit.metadata).toMatchObject({ waitlistOpeningId: notice.id, waitlistFeeWaived: true })
    expect(await prisma.appointmentNoShowFee.count({ where: { appointmentId } })).toBe(0)
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
    await prisma.$transaction([
      prisma.appointmentNoShowFee.deleteMany({ where: { appointment: { practiceId } } }),
      prisma.bookingPrepayment.deleteMany({ where: { bookingGroup: { practiceId } } }),
      prisma.practiceStripeMerchant.deleteMany({ where: { practiceId } }),
      prisma.practice.deleteMany({ where: { id: practiceId } }),
      prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, buyer.id, staff.id] } } }),
      prisma.user.deleteMany({ where: { id: { in: [owner.id, buyer.id, staff.id] } } }),
    ])
  }
})
