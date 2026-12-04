import { randomUUID } from "node:crypto"
import { devices, expect, test, type BrowserContext, type Page, type Request } from "@playwright/test"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"
import { startSoloPracticePaymentFixture } from "./solo-practice-switch-payment"

test.use({ timezoneId: "UTC", locale: "en-US" })

async function reviewAppointment(page: Page, path: string, date: string, hour: number) {
  await page.goto(path)
  const service = page.getByRole("button", { name: /Recovery visit/ })
  await expect(service).toBeVisible()
  await expect.poll(() => service.evaluate((node) =>
    Object.keys(node).some((property) => property.startsWith("__reactProps")),
  )).toBe(true)
  await service.click()
  await page.getByRole("button", { name: "Continue", exact: true }).click()
  await page.getByRole("button", { name: "Choose time", exact: true }).click()
  const day = page.locator(`[data-public-booking-day="${date}"]`)
  const calendar = page.getByRole("button", { name: "Choose availability date" })
  await expect(calendar).toBeVisible()
  if (!(await day.isVisible())) {
    await calendar.click()
    await page.locator(`[role="gridcell"][data-day="${date}"] button`).click()
  }
  await expect(day).toBeVisible()
  const dayIndex = await day.evaluate((header) => Array.from(header.parentElement!.children).indexOf(header))
  const slots = day.locator("..").locator("xpath=following-sibling::div[1]").locator(":scope > div").nth(dayIndex)
  await slots.getByRole("button", { name: new RegExp(`^${hour}:00\\sAM–${hour}:45\\sAM$`) }).click()
}

async function setCreditCancellationPolicy(page: Page, practiceId: string, checked: { ordinary: boolean; late: boolean; noShow: boolean }) {
  await page.goto(`/calendar/booking?practice=${practiceId}`)
  const main = page.locator("main:visible")
  await expect(main.getByRole("heading", { name: "Credit after cancellation" })).toBeVisible()
  await main.getByLabel("Notice for ordinary cancellation (hours)").fill("24")
  await main.getByRole("checkbox", { name: "Restore after ordinary cancellation" }).setChecked(checked.ordinary)
  await main.getByRole("checkbox", { name: "Restore after late cancellation" }).setChecked(checked.late)
  await main.getByRole("checkbox", { name: "Restore after no-show" }).setChecked(checked.noShow)
  await main.getByRole("button", { name: "Save credit cancellation policy" }).click()
  await expect(main.getByText("Credit cancellation policy saved.")).toBeVisible()
}

/** Replay a captured mutation without issuing a different booking or relying on UI response order. */
async function replayCreditAction(page: Page, request: Request) {
  const headers = await request.allHeaders()
  return page.request.post(request.url(), {
    headers: { "next-action": headers["next-action"], "content-type": headers["content-type"], "accept": headers.accept },
    data: request.postDataBuffer()!,
  })
}

test("prepaid appointment packages and class passes settle once and remain visible in Calendar", async ({ page, browser, context, baseURL, isMobile }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Booking credit QA needs a base URL.")
  test.setTimeout(180_000)

  const run = randomUUID()
  const practiceId = `credits-${run}`
  const [owner, buyer, visitor] = ["Owner", "Buyer", "Visitor"].map((name) => ({
    id: `credit-${name}-${run}`, name: `Synthetic Credit ${name}`,
    email: `credit-${name}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const appointmentVariantId = `appt-${run}`
  const classVariantId = `class-${run}`
  const classEventId = `class-event-${run}`
  const classTitle = "Synthetic prepaid class"
  const buyerClientId = `buyer-${run}`
  const roomId = `room-${run}`
  const startsAt = new Date()
  startsAt.setUTCDate(startsAt.getUTCDate() + 2)
  startsAt.setUTCHours(14, 0, 0, 0)
  const date = startsAt.toISOString().slice(0, 10)
  const bookPath = `/book/${practiceId}`
  const creditsPath = `/calendar/booking/credits?practice=${practiceId}`
  const browserOptions = { ...(isMobile ? devices["Pixel 7"] : devices["Desktop Chrome"]), locale: "en-US", timezoneId: "UTC" }
  const buyerContext = await browser.newContext(browserOptions)
  const visitorContext = await browser.newContext(browserOptions)

  try {
    await prisma.$transaction([
      ...[owner, buyer, visitor].map((identity) => prisma.user.create({ data: {
        ...identity, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((doc) => ({
          documentKey: doc.key, documentVersion: doc.version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic Credit Practice", timezone: "UTC", bookingPaymentMode: "FULL_PREPAYMENT",
        bookingPolicy: { create: { enabled: true, approvalMode: "AUTO_CONFIRM", anyProviderEnabled: true } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        clients: { create: { id: buyerClientId, userId: buyer.id, displayName: buyer.name } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: startsAt.getUTCDay(), startMinute: 9 * 60, endMinute: 12 * 60, timezone: "UTC" } },
        stripeMerchant: { create: { kind: "EXISTING_STANDARD", accountId: `acct_${run.replaceAll("-", "")}`, livemode: false,
          sellerIdentityKey: "synthetic-credit-seller", sellerConfirmedById: owner.id, collectionEnabled: false } },
      } }),
      prisma.calendarResource.create({ data: { id: roomId, practiceId, name: "Synthetic credit studio" } }),
      prisma.serviceType.create({ data: {
        practiceId, name: "Synthetic treatment", durationMinutes: 45,
        variants: { create: { id: appointmentVariantId, name: "Recovery visit", durationMinutes: 45, priceCents: 7200 } },
      } }),
      prisma.serviceType.create({ data: {
        practiceId, name: "Synthetic movement", durationMinutes: 30, classEligible: true, clientVisible: false,
        variants: { create: { id: classVariantId, name: "Class session", durationMinutes: 30 } },
      } }),
      prisma.calendarEvent.create({ data: {
        id: classEventId, practiceId, ownerUserId: owner.id, kind: "CLASS", title: classTitle, startsAt,
        endsAt: new Date(+startsAt + 1_800_000), timezone: "UTC", status: "CONFIRMED", visibility: "CLIENT_VISIBLE",
        class: { create: { instructorId: owner.id, capacity: 1, clientVisible: true,
          roomResourceId: roomId, roomResource: "Synthetic credit studio", serviceVariantId: classVariantId,
          groupSeatPriceCents: 1500, serviceCurrency: "USD" } },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `credit-synthetic-subscription-${run}`, stripeCustomerId: `credit-synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
      } }),
    ])
    await Promise.all([
      installSignedInSessionCookie(context, baseURL, owner),
      installSignedInSessionCookie(buyerContext, baseURL, buyer),
      installSignedInSessionCookie(visitorContext, baseURL, visitor),
    ])
    const [first, second, outsider] = await Promise.all([buyerContext.newPage(), buyerContext.newPage(), visitorContext.newPage()])
    await setCreditCancellationPolicy(page, practiceId, { ordinary: true, late: false, noShow: false })

    async function record(kind: "PASS" | "PACKAGE", scope: string, label: string, reference: string) {
      await page.goto(creditsPath)
      const clientChoice = page.getByRole("combobox", { name: "Client", exact: true })
      await clientChoice.selectOption(buyerClientId)
      await page.getByRole("combobox", { name: "Covered service", exact: true }).selectOption(scope)
      await page.getByRole("combobox", { name: "Purchase type", exact: true }).selectOption(kind)
      await page.getByLabel("Units purchased").fill("1")
      await page.getByLabel("Purchase name").fill(label)
      await page.getByLabel("Purchase reference").fill(reference)
      await page.getByRole("checkbox", { name: /purchase was already paid/ }).check()
      const submitted = page.waitForResponse((response) => response.request().method() === "POST"
        && new URL(response.url()).pathname === "/calendar/booking/credits")
      await page.getByRole("button", { name: "Record completed purchase" }).click()
      expect((await submitted).status()).toBeLessThan(400)
      await expect(page.getByText("Completed purchase recorded.")).toBeVisible()
    }

    await record("PACKAGE", `APPOINTMENT:${appointmentVariantId}`, "Recovery package", "recovery-receipt")
    await record("PACKAGE", `APPOINTMENT:${appointmentVariantId}`, "Recovery package", "recovery-receipt")
    await expect(page.getByText("Recovery package · Package", { exact: true })).toHaveCount(1)
    await record("PASS", `CLASS:${classVariantId}`, "Movement pass", "movement-receipt")
    await outsider.goto(creditsPath)
    await expect(outsider.getByRole("heading", { name: "Passes, packages and gift credit" })).toHaveCount(0)

    await Promise.all([reviewAppointment(first, bookPath, date, 9), reviewAppointment(second, bookPath, date, 10)])
    for (const tab of [first, second]) {
      await expect(tab.getByText("These times are confirmed after full payment.", { exact: true })).toBeVisible()
      const choice = tab.getByRole("combobox", { name: "Appointment pass or package", exact: true })
      await choice.selectOption({ label: "Recovery package · 1 unit remaining" })
      await expect(tab.getByText("$0.00 due for this service. 0 units remaining after booking.", { exact: true })).toBeVisible()
      await expect(tab.getByText("Your selected credit covers this booking. This time confirms immediately.", { exact: true })).toBeVisible()
    }

    await reviewAppointment(outsider, bookPath, date, 11)
    await expect(outsider.getByRole("combobox", { name: "Appointment pass or package", exact: true })).toHaveCount(0)
    const ownedQuote = await first.getByRole("combobox", { name: "Appointment pass or package", exact: true }).inputValue()
    const payment = outsider.getByRole("button", { name: "Continue to payment" })
    await payment.evaluate((button, quote) => {
      const form = button.closest("form")!
      const forged = document.createElement("input")
      forged.type = "hidden"
      forged.name = "bookingCredit"
      forged.value = quote
      form.append(forged)
      form.querySelector<HTMLInputElement>('input[name="prepaymentTotal"]')!.value = ""
    }, ownedQuote)
    await payment.click()
    await expect(outsider.getByRole("alert").filter({ hasText: /package is no longer available/ })).toBeVisible()

    // Compete across two open times. Only one can spend the last unit.
    await Promise.all([first, second].map((tab) => tab.getByRole("button", { name: "Book selected time" }).click()))
    const outcomes = await Promise.all([first, second].map(async (tab) => {
      const confirmed = tab.getByRole("heading", { name: "Appointment confirmed" })
      const denied = tab.getByRole("alert").filter({ hasText: /package is no longer available/ })
      await expect(confirmed.or(denied)).toBeVisible()
      return await confirmed.isVisible()
    }))
    expect(outcomes.filter(Boolean)).toHaveLength(1)
    const winner = outcomes[0] ? first : second
    await winner.getByRole("link", { name: "Manage booking" }).click()
    await expect(winner.getByRole("main").getByText(/Recovery package applied\. \$0\.00 due/)).toBeVisible()
    await second.close()

    // The class form retries the same seat if the server commits but the client loses the response.
    await first.goto(bookPath)
    const card = first.getByRole("listitem").filter({ has: first.getByRole("heading", { name: classTitle }) })
    await card.getByRole("combobox", { name: "Class pass or package", exact: true }).selectOption({ label: "Movement pass · 1 unit remaining" })
    let lostReply = false
    await first.route(`**${bookPath}`, async (route) => {
      if (!lostReply && route.request().method() === "POST" && route.request().headers()["next-action"]) {
        const committed = await route.fetch()
        const body = await committed.text()
        expect(committed.status()).toBe(200)
        expect(body).toContain('"status":"reserved"')
        lostReply = true
        await route.fulfill({ status: 503, contentType: "text/plain", body: "Synthetic response loss." })
      } else {
        await route.continue()
      }
    })
    await card.getByRole("button", { name: "Reserve with credit" }).click()
    await expect(card.getByText("Could not verify the seat. Try again.")).toBeVisible()
    await card.getByRole("button", { name: "Reserve with credit" }).click()
    await expect(card.getByText("Your seat is reserved.")).toBeVisible()
    await expect(card.getByText(/Movement pass applied\. \$0\.00 due/)).toBeVisible()
    await first.reload()
    await expect(card.getByText(/Movement pass applied\. \$0\.00 due/)).toBeVisible()
    await outsider.goto(bookPath)
    await expect(outsider.getByText(/Movement pass/)).toHaveCount(0)
    await outsider.close()

    await page.goto(`/calendar/classes/${classEventId}`)
    const staffCalendar = page.getByRole("main")
    await expect(staffCalendar.getByText("1 of 1 seats reserved", { exact: true }).filter({ visible: true })).toBeVisible()
    await expect(staffCalendar.getByText("Pass applied · Synthetic Credit Practice", { exact: true }).filter({ visible: true })).toBeVisible()
    await page.goto(creditsPath)
    await expect(page.getByRole("main").getByText("0 of 1 units remaining", { exact: true }).filter({ visible: true })).toHaveCount(2)

    await first.goto(bookPath)
    await card.getByRole("button", { name: "Cancel seat", exact: true }).click()
    const classCancel = first.waitForRequest((request) => request.method() === "POST" && Boolean(request.headers()["next-action"]))
    await card.getByRole("button", { name: "Confirm seat cancellation", exact: true }).click()
    const sentCancellation = await classCancel
    const classRetries = await Promise.all([replayCreditAction(first, sentCancellation), replayCreditAction(first, sentCancellation)])
    for (const response of classRetries) expect(await response.text()).toContain('"status":"saved"')
    await expect(card.getByText(/Seat cancelled. 1 unit returned./)).toBeVisible()
    await first.close()
    await page.goto(`/calendar/classes/${classEventId}`)
    await expect(staffCalendar.getByText("No seats have been reserved.", { exact: true })).toBeVisible()
    await page.goto(creditsPath)
    await expect(page.getByRole("main").getByText("1 of 1 units remaining", { exact: true }).filter({ visible: true })).toHaveCount(1)
    const cancelledSeat = await prisma.bookingCreditRedemption.findFirstOrThrow({
      where: { target: "CLASS", credit: { practiceId, purchaseReference: "movement-receipt" } },
      select: { commitmentId: true, classEnrollmentId: true, cancellationOutcome: true, creditRestoredAt: true },
    })
    expect(cancelledSeat.commitmentId).toBeTruthy()
    expect(cancelledSeat.classEnrollmentId).toBeNull()
    expect(cancelledSeat.cancellationOutcome).toBe("ORDINARY_CANCELLATION")
    expect(cancelledSeat.creditRestoredAt).toBeTruthy()
  } finally {
    await Promise.all([buyerContext.close(), visitorContext.close()])
    await prisma.practiceStripeMerchant.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    const users = [owner.id, buyer.id, visitor.id]
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: users } } })
    await prisma.user.deleteMany({ where: { id: { in: users } } })
  }
})

function giftBookingCase(title: string, approvalMode: "AUTO_CONFIRM" | "MANUAL", calendarOutcomes = false) {
  test(title, async ({
    page, browser, context, baseURL, isMobile,
  }) => {
    test.skip(!isBrowserQaDatabaseTargetAuthorized() || !process.env.ATMO_SOLO_SWITCH_STRIPE_PORT,
      "Requires the explicitly approved disposable database and loopback Stripe fixture.")
    if (!baseURL) throw new Error("Gift credit QA requires a loopback browser URL.")
    test.setTimeout(300_000)
    const payment = await startSoloPracticePaymentFixture(undefined, 2200)
    if (!payment) throw new Error("Gift credit QA needs the loopback Stripe fixture.")
    const practiceId = "gift-" + randomUUID()
    const [owner, buyer, other] = ["owner", "buyer", "other"].map((role) => ({
      id: practiceId + "-" + role, email: practiceId + "-" + role + "@example.invalid",
      name: "Synthetic gift " + role, authSessionVersion: 0,
    }))
    const actors = [owner, buyer, other]
    const startsAt = new Date(Date.now() + 2 * 86_400_000)
    startsAt.setUTCHours(9, 0, 0, 0)
    const date = startsAt.toISOString().slice(0, 10)
    const profile = { ...devices[isMobile ? "Pixel 7" : "Desktop Chrome"], locale: "en-US", timezoneId: "UTC" }
    const contexts: BrowserContext[] = []
    try {
      const customer = await browser.newContext(profile)
      contexts.push(customer)
      const outsider = approvalMode === "AUTO_CONFIRM" && !calendarOutcomes ? await browser.newContext(profile) : null
      if (outsider) contexts.push(outsider)
      const client = await customer.newPage()
      const otherTab = await outsider?.newPage()
      const booking = "/book/" + practiceId
      const ledger = "/calendar/booking/credits?practice=" + practiceId
      const ownerMain = page.locator("main:visible")
      const clientMain = client.locator("main:visible")
      const creditLabel = "Birthday gift"

      async function recordGift(amount: string, label: string, reference: string) {
        await page.goto(ledger)
        const kind = ownerMain.getByRole("combobox", { name: "Purchase type", exact: true })
        await kind.selectOption("GIFT")
        await ownerMain.getByRole("combobox", { name: "Client", exact: true }).selectOption(buyer.id)
        await ownerMain.getByLabel("Gift credit amount (USD)").fill(amount)
        await ownerMain.getByLabel("Purchase name").fill(label)
        await ownerMain.getByLabel("Purchase reference").fill(reference)
        await ownerMain.getByRole("checkbox", { name: /purchase was already paid/ }).check()
        await ownerMain.getByRole("button", { name: "Record completed purchase" }).click()
        await expect(ownerMain.getByText("Completed purchase recorded.")).toBeVisible()
      }

      async function selectGift(hour: number, label: string, availability: string) {
        await reviewAppointment(client, booking, date, hour)
        await clientMain.getByRole("combobox", { name: "Gift credit", exact: true })
          .selectOption({ label: label + " · " + availability + " available" })
      }

      async function beginMixedPayment() {
        await clientMain.getByRole("button", { name: "Continue to payment" }).click()
        await expect(client).toHaveURL(/\/calendar\/appointment-payments\?appointment=/)
        await expect(clientMain.getByText("$50.00 from Birthday gift reserved. $22.00 due for this service. $0.00 gift credit remaining after booking.", { exact: true })).toBeVisible()
        await expect(clientMain.getByText("Pay $22.00 to Synthetic Solo Checkout", { exact: false })).toBeVisible()
        return client.url()
      }

      async function openStripe(name = "Pay with Stripe") {
        await clientMain.getByRole("button", { name, exact: true }).click()
        await expect(client).toHaveURL(/^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_/)
        return client.url()
      }

      await prisma.$transaction([
        ...actors.map((actor) => prisma.user.create({ data: {
          ...actor, emailVerified: new Date(),
          legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((doc) => ({
            documentKey: doc.key, documentVersion: doc.version,
          })) },
        } })),
        prisma.membershipSubscription.create({ data: {
          userId: owner.id, stripeSubscriptionId: practiceId, stripeCustomerId: practiceId,
          membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(+startsAt + 86_400_000),
        } }),
        prisma.practice.create({ data: {
          id: practiceId, slug: practiceId, name: "Synthetic gift practice", timezone: "UTC", bookingPaymentMode: "FULL_PREPAYMENT",
          bookingPolicy: { create: { enabled: true, approvalMode, anyProviderEnabled: true } },
          memberships: { create: { userId: owner.id, role: "OWNER" } },
          clients: { create: { id: buyer.id, userId: buyer.id, displayName: buyer.name } },
          availabilityRules: { create: {
            therapistId: owner.id, dayOfWeek: startsAt.getUTCDay(), startMinute: 540, endMinute: 720, timezone: "UTC",
          } },
          stripeMerchant: { create: {
            kind: "EXISTING_STANDARD", accountId: payment.accountId, livemode: false, collectionEnabled: true,
            sellerIdentityKey: payment.sellerIdentityKey, sellerConfirmedById: owner.id,
          } },
          serviceTypes: { create: { name: "Synthetic recovery", durationMinutes: 45,
            variants: { create: { name: "Recovery visit", durationMinutes: 45, priceCents: 7200 } } } },
        } }),
      ])
      await Promise.all([
        installSignedInSessionCookie(context, baseURL, owner),
        installSignedInSessionCookie(customer, baseURL, buyer),
        ...(outsider ? [installSignedInSessionCookie(outsider, baseURL, other)] : []),
      ])
      await payment.routeBuyerCheckout(client, baseURL)
      await setCreditCancellationPolicy(page, practiceId, { ordinary: true, late: false, noShow: true })

      if (approvalMode === "MANUAL") {
        await recordGift("28", "Manual gift", "synthetic-manual-gift")
        await installSignedInSessionCookie(customer, baseURL, buyer, 3 * 86_400)
        await selectGift(9, "Manual gift", "$28.00")
        await clientMain.getByRole("button", { name: "Request selected time", exact: true }).click()
        await expect(client).toHaveURL(/\/calendar\/appointment-payments\?appointment=/)
        const pendingBooking = client.url()
        await expect(clientMain.getByText("The practice needs to approve your request before payment opens.")).toBeVisible()
        await expect(clientMain.getByText("$28.00 from Manual gift reserved. $44.00 due for this service. $0.00 gift credit remaining after booking.")).toBeVisible()

        await payment.moveClockTo(new Date(+startsAt - 35 * 60_000))
        // The server clock updates asynchronously. Race two reads until both see the expired hold.
        async function seesExpiredHold() {
          const response = await client.request.get(pendingBooking)
          return response.ok() && (await response.text()).includes("This booking hold ended.")
        }
        await expect.poll(() => Promise.all([seesExpiredHold(), seesExpiredHold()])).toEqual([true, true])
        await client.goto(pendingBooking)
        await expect(clientMain.getByText("$28.00 returned to Manual gift.")).toBeVisible()
        const gift = await prisma.bookingCredit.findFirstOrThrow({
          where: { practiceId, purchaseReference: "synthetic-manual-gift" }, include: { redemptions: true },
        })
        expect(gift.remainingCents).toBe(2800)
        expect(gift.redemptions).toHaveLength(1)
        expect(gift.redemptions[0]).toMatchObject({ giftState: "RELEASED", cancellationOutcome: null, creditRestoredAt: null })
        expect(payment.checkoutCount()).toBe(0)
        return
      }

      if (calendarOutcomes) {
        await recordGift("100", "Full gift", "synthetic-full-gift")
        await selectGift(11, "Full gift", "$100.00")
        await clientMain.getByRole("button", { name: "Book selected time", exact: true }).click()
        await expect(clientMain.getByRole("heading", { name: "Appointment confirmed", exact: true })).toBeVisible()
        await setCreditCancellationPolicy(page, practiceId, { ordinary: false, late: true, noShow: true })
        await recordGift("72", "No-show gift", "synthetic-no-show-gift")
        await selectGift(9, "No-show gift", "$72.00")
        await clientMain.getByRole("button", { name: "Book selected time", exact: true }).click()
        await expect(clientMain.getByRole("heading", { name: "Appointment confirmed", exact: true })).toBeVisible()
        await client.close()
        await installSignedInSessionCookie(context, baseURL, owner, 4 * 86_400)
        await payment.moveClockTo(new Date(+startsAt + 60_000))
        const calendar = `/calendar?practice=${practiceId}&date=${date}&view=agenda`
        await page.goto(calendar)
        const progressButtons = ownerMain.getByRole("button", { name: /Synthetic recovery/ })
        await expect(progressButtons).toHaveCount(2)
        await expect.poll(() => progressButtons.first().evaluate((node) =>
          Object.keys(node).some((property) => property.startsWith("__reactProps")),
        )).toBe(true)
        await progressButtons.first().click()
        const progress = page.getByRole("dialog", { name: "Appointment progress" })
        await progress.getByRole("button", { name: "Record no-show" }).click()
        const noShow = page.waitForRequest((request) => request.method() === "POST" && Boolean(request.headers()["next-action"]))
        await progress.getByRole("button", { name: "Confirm no-show" }).click()
        const submittedNoShow = await noShow
        await expect(progress).toHaveCount(0)
        await replayCreditAction(page, submittedNoShow)
        await page.goto(ledger)
        await expect(ownerMain.getByText("$72.00 of $72.00 remaining", { exact: true })).toBeVisible()
        const noShowGift = await prisma.bookingCredit.findFirstOrThrow({
          where: { practiceId, purchaseReference: "synthetic-no-show-gift" }, include: { redemptions: true },
        })
        expect(noShowGift.redemptions).toHaveLength(1)
        expect(noShowGift.redemptions[0]).toMatchObject({ cancellationOutcome: "NO_SHOW", giftState: "APPLIED" })
        expect(noShowGift.redemptions[0].creditRestoredAt).toBeTruthy()

        await page.goto(calendar)
        await expect(progressButtons).toHaveCount(1)
        await expect.poll(() => progressButtons.evaluate((node) =>
          Object.keys(node).some((property) => property.startsWith("__reactProps")),
        )).toBe(true)
        await progressButtons.click()
        await progress.getByRole("button", { name: "Cancel appointment", exact: true }).click()
        await progress.getByRole("button", { name: "Confirm cancellation", exact: true }).click()
        await expect(progress).toHaveCount(0)
        const late = await prisma.bookingCredit.findFirstOrThrow({
          where: { practiceId, purchaseReference: "synthetic-full-gift" }, include: { redemptions: true },
        })
        expect(late.remainingCents).toBe(2800)
        expect(late.redemptions[0]).toMatchObject({ cancellationOutcome: "LATE_CANCELLATION", creditRestoredAt: null })
        expect(payment.checkoutCount()).toBe(0)
        return
      }

      if (!outsider || !otherTab) throw new Error("Mixed gift QA needs a separate client scope.")
      await recordGift("50.00", creditLabel, "synthetic-gift-receipt")
      await recordGift("50.00", creditLabel, "synthetic-gift-receipt")
      await expect(ownerMain.getByText("Birthday gift · Gift credit", { exact: true })).toHaveCount(1)
      await expect(ownerMain.getByText("$50.00 of $50.00 remaining", { exact: true })).toBeVisible()
      await reviewAppointment(otherTab, booking, date, 9)
      await expect(otherTab.getByRole("combobox", { name: "Gift credit", exact: true })).toHaveCount(0)
      await otherTab.close()

      await selectGift(9, creditLabel, "$50.00")
      await expect(clientMain.getByText("$22.00 due for this service. $0.00 gift credit remaining after booking.", { exact: true })).toBeVisible()
      const firstBooking = await beginMixedPayment()
      const firstCheckout = await openStripe()
      await client.getByRole("button", { name: "Return without paying" }).click()
      await expect(client).toHaveURL(firstBooking)
      expect(await openStripe("Return to Stripe Checkout")).toBe(firstCheckout)
      expect(payment.checkoutCount()).toBe(1)
      await payment.notifyCheckout(client, firstCheckout, "failed")
      await payment.notifyCheckout(client, firstCheckout, "failed")
      await client.goto(firstBooking)
      await expect(clientMain.getByText("$50.00 returned to Birthday gift.", { exact: true })).toBeVisible()
      await page.goto(ledger)
      await expect(ownerMain.getByText("$50.00 of $50.00 remaining", { exact: true })).toBeVisible()

      await selectGift(10, creditLabel, "$50.00")
      const secondBooking = await beginMixedPayment()
      const unrelatedPayment = await outsider.request.get(secondBooking)
      expect(await unrelatedPayment.text()).toContain("This page could not be found.")
      const secondCheckout = await openStripe()
      await payment.notifyCheckout(client, secondCheckout, "paid", false)
      expect(await (await client.request.get(secondBooking)).text()).not.toContain("Stripe confirmed a payment of $22.00")
      await client.getByRole("button", { name: "Pay $22.00", exact: true }).click()
      await expect(clientMain.getByText("Your booking is confirmed.", { exact: true })).toBeVisible()
      await expect(clientMain.getByText("$50.00 from Birthday gift applied. $22.00 paid. $0.00 gift credit remaining after booking.", { exact: true })).toBeVisible()
      await payment.notifyCheckout(client, secondCheckout, "paid")
      expect(payment.checkoutCount()).toBe(2)

      // Booking terms stay frozen even after the owner changes a policy.
      await setCreditCancellationPolicy(page, practiceId, { ordinary: false, late: true, noShow: true })
      const mixedId = new URL(secondBooking).searchParams.get("appointment")
      const mixedManage = `/calendar/my-bookings?appointment=${mixedId}`
      const unrelatedBooking = await outsider.request.get(new URL(mixedManage, baseURL).href)
      expect(await unrelatedBooking.text()).toContain("This booking is unavailable")
      await client.goto(mixedManage)
      await clientMain.getByRole("button", { name: "Cancel booking", exact: true }).click()
      await expect(clientMain.getByText("Cancellation at least 24 hours before the start: credit returned.")).toBeVisible()
      const cancellation = client.waitForRequest((request) => request.method() === "POST" && Boolean(request.headers()["next-action"]))
      await clientMain.getByRole("button", { name: "Yes, cancel booking", exact: true }).click()
      const submittedCancellation = await cancellation
      await expect(clientMain.getByText("$50.00 returned to Birthday gift.", { exact: true })).toBeVisible()
      await Promise.all([replayCreditAction(client, submittedCancellation), replayCreditAction(client, submittedCancellation)])
      await payment.notifyCheckout(client, secondCheckout, "paid")
      const mixed = await prisma.appointment.findUniqueOrThrow({
        where: { id: mixedId! },
        select: { status: true, originalStripeMerchantId: true, stripePayment: { select: { amountCents: true, merchantAccountId: true } },
          bookingGroup: { select: { creditRedemption: { select: { cancellationOutcome: true, giftState: true,
            creditRestoredAt: true, merchantRef: true, credit: { select: { remainingCents: true } } } } } } },
      })
      expect(mixed).toMatchObject({
        status: "CANCELLED", stripePayment: { amountCents: 2200, merchantAccountId: payment.accountId },
        bookingGroup: { creditRedemption: { cancellationOutcome: "ORDINARY_CANCELLATION", giftState: "APPLIED",
          merchantRef: mixed.originalStripeMerchantId, credit: { remainingCents: 5000 } } },
      })
      expect(mixed.bookingGroup?.creditRedemption?.creditRestoredAt).toBeTruthy()

      await recordGift("100", "Full gift", "synthetic-full-gift")
      await selectGift(11, "Full gift", "$100.00")
      await expect(clientMain.getByText("$0.00 due for this service. $28.00 gift credit remaining after booking.", { exact: true })).toBeVisible()
      const submitted = client.waitForRequest((request) => request.method() === "POST"
        && new URL(request.url()).pathname === booking && Boolean(request.headers()["next-action"]))
      await clientMain.getByRole("button", { name: "Book selected time", exact: true }).click()
      const original = await submitted
      await expect(clientMain.getByRole("heading", { name: "Appointment confirmed", exact: true })).toBeVisible()
      await expect(clientMain.getByText("$72.00 from Full gift applied. $0.00 due for this service. $28.00 gift credit remaining after booking.", { exact: true })).toBeVisible()
      const sent = await original.allHeaders()
      const replay = await client.request.post(original.url(), {
        headers: { "next-action": sent["next-action"], "content-type": sent["content-type"], "accept": sent.accept },
        data: original.postDataBuffer()!,
      })
      expect(await replay.text()).toContain('"status":"SUCCESS"')
      await client.close()
      await page.goto(ledger)
      await expect(ownerMain.getByText("$50.00 of $50.00 remaining", { exact: true })).toBeVisible()
      await expect(ownerMain.getByText("$28.00 of $100.00 remaining", { exact: true })).toBeVisible()
      await page.goto(`/calendar?practice=${practiceId}&date=${date}&view=agenda`)
      await expect(ownerMain.getByText("Gift credit applied", { exact: true })).toHaveCount(1)

      expect(payment.checkoutCount()).toBe(2)
    } finally {
      const closed = await Promise.allSettled(contexts.map((browserContext) => browserContext.close()))
      try {
        await prisma.appointmentStripeCheckoutAttempt.deleteMany({ where: { payment: { appointment: { practiceId } } } })
        await prisma.appointmentStripePayment.deleteMany({ where: { appointment: { practiceId } } })
        await prisma.bookingPrepayment.deleteMany({ where: { bookingGroup: { practiceId } } })
        await prisma.practiceStripeMerchant.deleteMany({ where: { practiceId } })
        await prisma.practice.deleteMany({ where: { id: practiceId } })
        await prisma.legalAcceptance.deleteMany({ where: { userId: { in: actors.map(({ id }) => id) } } })
        await prisma.user.deleteMany({ where: { id: { in: actors.map(({ id }) => id) } } })
      } finally {
        await payment.close()
      }
      const closeFailure = closed.find((result) => result.status === "rejected")
      if (closeFailure) throw closeFailure.reason
    }
  })
}

giftBookingCase("gift credit follows the purchaser and collecting business through a split payment and retry", "AUTO_CONFIRM")
giftBookingCase("an unapproved mixed gift request expires and restores credit once", "MANUAL")

giftBookingCase("Calendar records no-show restoration and honors the accepted late cancellation terms", "AUTO_CONFIRM", true)
