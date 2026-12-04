import { randomUUID } from "node:crypto"
import { devices, expect, test, type Page } from "@playwright/test"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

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
    await expect(outsider.getByRole("heading", { name: "Passes and packages" })).toHaveCount(0)

    await Promise.all([reviewAppointment(first, bookPath, date, 9), reviewAppointment(second, bookPath, date, 10)])
    for (const tab of [first, second]) {
      const choice = tab.getByRole("combobox", { name: "Appointment pass or package", exact: true })
      await choice.selectOption({ label: "Recovery package · 1 unit remaining" })
      await expect(tab.getByText("$0.00 due for this service. 0 units remaining after booking.", { exact: true })).toBeVisible()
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

    await page.goto(`/calendar/classes/${classEventId}`)
    const staffCalendar = page.getByRole("main")
    await expect(staffCalendar.getByText("1 of 1 seats reserved", { exact: true }).filter({ visible: true })).toBeVisible()
    await expect(staffCalendar.getByText("Pass applied · Synthetic Credit Practice", { exact: true }).filter({ visible: true })).toBeVisible()
    await page.goto(creditsPath)
    await expect(page.getByRole("main").getByText("0 of 1 units remaining", { exact: true }).filter({ visible: true })).toHaveCount(2)
  } finally {
    await Promise.all([buyerContext.close(), visitorContext.close()])
    await prisma.practiceStripeMerchant.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    const users = [owner.id, buyer.id, visitor.id]
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: users } } })
    await prisma.user.deleteMany({ where: { id: { in: users } } })
  }
})
