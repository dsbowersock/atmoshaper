import { randomUUID } from "node:crypto"
import { devices, expect, test, type Page } from "@playwright/test"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"
import { serveSquareDeposits, squareDepositLocation, squareDepositSeller } from "./square-deposit-fixture"

const remainingAtVisit = "Remaining balance at the appointment"
const main = (page: Page) => page.locator("main:visible")

async function selectAppointment(page: Page, bookingPath: string, date: string) {
  await page.goto(bookingPath)
  const time = main(page).getByRole("button", { name: "Choose time", exact: true })
  await expect(async () => {
    if (!await time.isVisible()) await main(page).getByRole("button", { name: "Continue", exact: true }).click()
    await expect(time).toBeVisible({ timeout: 800 })
  }).toPass()
  await time.click()
  const datePicker = main(page).getByRole("button", { name: "Choose availability date" })
  await expect(datePicker).toBeVisible()
  if (!await main(page).locator(`[data-public-booking-day="${date}"]`).isVisible()) {
    await datePicker.click()
    await page.locator(`[role="gridcell"][data-day="${date}"] button`).click()
  }
  await main(page).getByRole("button", { name: /^10:00\sAM–10:30\sAM$/ }).click()
}

test("Square fixed and percentage deposits preserve the accepted balance and the original receipt", async ({
  page, browser, baseURL, isMobile,
}) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !process.env.ATMO_SQUARE_DEPOSIT_FIXTURE_PORT,
    "Requires the disposable Browser QA database and loopback Square fixture.")
  if (!baseURL || new URL(baseURL).hostname !== "127.0.0.1") throw new Error("Square deposit QA requires loopback.")
  test.setTimeout(210_000)
  const id = "square-deposit-" + randomUUID()
  const actors = ["owner", "buyer", "other"].map((role) => ({
    id: id + "-" + role, email: id + "-" + role + "@example.invalid", name: "Synthetic Square deposit " + role, authSessionVersion: 0,
  }))
  const [owner, buyer, other] = actors
  const day = new Date(Date.now() + 2 * 86_400_000)
  const date = day.toISOString().slice(0, 10)
  const settingsPath = "/calendar/booking?practice=" + id
  const bookingPath = "/book/" + id
  const profile = { ...devices[isMobile ? "Pixel 7" : "Desktop Chrome"], locale: "en-US", timezoneId: "UTC", baseURL }
  const resources: { close(): Promise<unknown> }[] = []

  async function saveDeposit(kind: string, value: string) {
    await page.goto(settingsPath)
    await main(page).getByLabel("Payment required when booking").selectOption("DEPOSIT")
    await main(page).getByLabel("Deposit type").selectOption(kind)
    await main(page).getByLabel("Deposit value").fill(value)
    await main(page).getByRole("button", { name: "Save payment policy" }).press("Enter")
    // Verify a fresh read independent of the streamed form response.
    const saved = await page.context().newPage()
    try {
      await expect(async () => {
        await saved.goto(settingsPath, { waitUntil: "domcontentloaded" })
        await expect(main(saved).getByLabel("Payment required when booking")).toHaveValue("DEPOSIT", { timeout: 800 })
        await expect(main(saved).getByLabel("Deposit type")).toHaveValue(kind, { timeout: 800 })
        await expect(main(saved).getByLabel("Deposit value")).toHaveValue(value, { timeout: 800 })
      }).toPass({ timeout: 15_000 })
    } finally {
      await saved.close()
    }
  }

  async function continueToReceipt(client: Page) {
    await main(client).getByRole("button", { name: "Continue to payment" }).click()
    // A cold run compiles the shared receipt route and its Square destination.
    await expect(client).toHaveURL(/\/calendar\/square-appointment-payment\?appointment=/, { timeout: 25_000 })
    return client.url()
  }

  async function openSquare(client: Page, button = "Pay deposit with Square") {
    await main(client).getByRole("button", { name: button }).click()
    await expect(client).toHaveURL(/^https:\/\/sandbox\.square\.link\/u\//)
    return client.url()
  }

  await withBrowserFixtureCleanup(async () => {
    const payments = await serveSquareDeposits(id, new URL("/", baseURL).href)
    resources.push(payments)
    const customer = await browser.newContext(profile)
    resources.push(customer)
    const otherCustomer = await browser.newContext(profile)
    resources.push(otherCustomer)
    const client = await customer.newPage()
    const stale = await otherCustomer.newPage()
    await prisma.$transaction([
      ...actors.map((actor) => prisma.user.create({
        data: { ...actor, emailVerified: new Date(),
          legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
            documentKey: key, documentVersion: version,
          })) },
        },
      })),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: id, stripeCustomerId: id, membershipLevel: "SUPPORTER", status: "active",
        currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } }),
      prisma.userPreference.create({ data: { userId: owner.id, calendarPreferences: { showCancelledEvents: true } } }),
      prisma.practice.create({ data: {
        id, slug: id, name: "Synthetic Square deposit practice", timezone: "UTC", publicLocationLabel: "Studio",
        bookingPolicy: { create: { enabled: true, approvalMode: "AUTO_CONFIRM" } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: day.getUTCDay(), startMinute: 600, endMinute: 720, timezone: "UTC" } },
        squareMerchant: { create: { ...payments.merchant, confirmedById: owner.id } },
        serviceTypes: { create: { name: "Synthetic Square massage", durationMinutes: 30,
          variants: { create: { name: "Standard", durationMinutes: 30, priceCents: 7200 } },
        } },
      } }),
    ])
    await installSignedInSessionCookie(page.context(), baseURL, owner)
    await installSignedInSessionCookie(customer, baseURL, buyer)
    await installSignedInSessionCookie(otherCustomer, baseURL, other)
    await payments.routeCheckout(customer)

    await saveDeposit("fixed", "20.00")
    await selectAppointment(stale, bookingPath, date)
    await selectAppointment(client, bookingPath, date)
    await expect(main(client).getByText("Deposit $20.00", { exact: true })).toBeVisible()
    await expect(main(client).getByText(remainingAtVisit + " $52.00", { exact: true })).toBeVisible()
    const fixedReceipt = await continueToReceipt(client)
    await expect(main(client).getByText(squareDepositLocation, { exact: true })).toBeVisible()
    await page.goto(`/calendar/requests?practice=${id}`)
    await expect(main(page).getByRole("status").filter({ hasText: /^Awaiting deposit$/ })).toBeVisible()
    await saveDeposit("percent", "33.33")

    await client.reload()
    await expect(main(client).getByText("$20.00", { exact: true })).toBeVisible()
    await expect(main(client).getByText("$52.00", { exact: true })).toBeVisible()
    await main(client).getByRole("button", { name: "Pay deposit with Square" }).click()
    await expect(main(client).getByText("Square Checkout could not be opened.", { exact: false })).toBeVisible()
    await main(client).getByRole("button", { name: "Check for the original Square Checkout" }).click()
    const fixedCheckout = payments.latest()
    const fixedCheckoutUrl = await openSquare(client, "Return to Square Checkout")
    await expect(client.getByRole("heading", { name: "Square deposit $20.00" })).toBeVisible()
    await payments.signal(client.request, fixedCheckout, "failed")
    await payments.signal(client.request, fixedCheckout, "failed")
    await client.getByRole("link", { name: "Return to appointment" }).click()
    await expect(client).toHaveURL(fixedReceipt)
    await expect(main(client).getByText("Square has yet to confirm this payment.")).toBeVisible()
    expect(await openSquare(client, "Return to Square Checkout")).toBe(fixedCheckoutUrl)
    expect(payments.checkoutCount()).toBe(1)

    fixedCheckout.canceled = true
    await client.getByRole("link", { name: "Return to appointment" }).click()
    await main(client).getByRole("button", { name: "Check payment status" }).click()
    await expect(main(client).getByText("Square confirmed the original checkout was canceled without payment.")).toBeVisible()
    await expect(main(client).getByText("This appointment was canceled.")).toBeVisible()
    await expect(main(client).getByText("Original remaining balance")).toBeVisible()
    await main(stale).getByRole("button", { name: "Continue to payment" }).click()
    await expect(main(stale).getByRole("button", { name: "Refresh times" })).toBeVisible()

    await selectAppointment(client, bookingPath, date)
    await expect(main(client).getByText("Deposit $24.00", { exact: true })).toBeVisible()
    await expect(main(client).getByText(remainingAtVisit + " $48.00", { exact: true })).toBeVisible()
    const percentReceipt = await continueToReceipt(client)
    const appointmentId = new URL(percentReceipt).searchParams.get("appointment")
    if (!appointmentId) throw new Error("Expected the percentage deposit appointment.")
    await stale.goto(percentReceipt)
    await expect(stale.getByText("This page could not be found.", { exact: true })).toBeVisible()
    await openSquare(client)
    await expect(client.getByRole("heading", { name: "Square deposit $24.00" })).toBeVisible()
    const percentCheckout = payments.latest()
    await prisma.practiceSquareMerchant.update({ where: { practiceId: id }, data: {
      locationId: "fixture-deposit-new-location", locationName: "New Square Desk", sellerName: "Renamed Square Studio",
    } })
    percentCheckout.status = "COMPLETED"
    const deposit = () => prisma.appointment.findUniqueOrThrow({
      where: { id: appointmentId, practiceId: id },
      select: { status: true, bookingGroup: { select: { prepayment: { select: { state: true } } } },
        squarePayment: { select: { paidAt: true, paymentId: true } } },
    })
    const pendingDeposit = { status: "REQUESTED", bookingGroup: { prepayment: { state: "AWAITING_PAYMENT" } },
      squarePayment: { paidAt: null, paymentId: null } }
    await payments.signal(client.request, percentCheckout, "wrong-merchant", { merchantId: "wrong-square-merchant" })
    await expect(deposit()).resolves.toEqual(pendingDeposit)
    await payments.signal(client.request, percentCheckout, "wrong-location", { locationId: "fixture-deposit-new-location" })
    await expect(deposit()).resolves.toEqual(pendingDeposit)
    await payments.signal(client.request, percentCheckout, "paid")
    await expect(deposit()).resolves.toEqual({ status: "CONFIRMED", bookingGroup: { prepayment: { state: "CONFIRMED" } },
      squarePayment: { paidAt: expect.any(Date), paymentId: percentCheckout.paymentId } })
    await payments.signal(client.request, percentCheckout, "paid")
    await client.getByRole("link", { name: "Return to appointment" }).click()
    await expect(client).toHaveURL(percentReceipt)
    await expect(main(client).getByText("Your booking is confirmed.")).toBeVisible()
    await expect(main(client).getByText("Square confirmed a deposit of $24.00 to " + squareDepositSeller + ".")).toBeVisible()
    await expect(main(client).getByText(squareDepositLocation, { exact: true })).toBeVisible()
    expect(payments.checkoutCount()).toBe(2)

    await page.goto(`/calendar?practice=${id}&date=${date}&view=agenda`)
    await expect(main(page).getByText(buyer.name, { exact: false }).first()).toBeVisible()
    await main(client).getByRole("link", { name: "Manage booking" }).click()
    const cancel = main(client).getByRole("button", { name: "Yes, cancel booking" })
    await expect(async () => {
      if (!await cancel.isVisible()) await main(client).getByRole("button", { name: "Cancel booking", exact: true }).click()
      await expect(cancel).toBeVisible({ timeout: 500 })
    }).toPass()
    await cancel.click()
    await expect(main(client).getByText("Your booking was cancelled.", { exact: true })).toBeVisible()

    await page.goto(`/calendar/reception-payments?practice=${id}&appointment=${appointmentId}`)
    await expect(main(page).getByText("Deposit paid", { exact: true })).toBeVisible()
    await expect(main(page).getByText("Original remaining balance", { exact: true })).toBeVisible()
    const refund = main(page).getByLabel("Refund amount (USD)")
    await expect(refund).toHaveAttribute("max", "24.00")
    await refund.fill("12.00")
    await main(page).getByRole("button", { name: "Authorize refund" }).click()
    await expect(main(page).getByText("$12.00 authorized for " + squareDepositSeller + ".")).toBeVisible()
    await expect(main(page).getByText("Square payment reference " + percentCheckout.paymentId)).toBeVisible()
    await client.goto(percentReceipt)
    await expect(main(client).getByText("This appointment was canceled.")).toBeVisible()
    await expect(main(client).getByText("Your booking is confirmed.")).toHaveCount(0)
    await expect(main(client).getByText("Square confirmed a deposit of $24.00 to " + squareDepositSeller + ".")).toBeVisible()
    await expect(main(client).getByText("$48.00", { exact: true })).toBeVisible()
  }, () => resources, async () => {
    await prisma.appointmentSquareEvent.deleteMany({ where: { mode: "sandbox", eventId: { startsWith: id + "-" } } })
    await prisma.appointmentSquarePayment.deleteMany({ where: { appointment: { practiceId: id } } })
    await prisma.bookingPrepayment.deleteMany({ where: { bookingGroup: { practiceId: id } } })
    await prisma.calendarEvent.deleteMany({ where: { practiceId: id } })
    await prisma.practiceSquareMerchant.deleteMany({ where: { practiceId: id } })
    await prisma.practice.deleteMany({ where: { id } })
    const userIds = actors.map(({ id: userId }) => userId)
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })
})
