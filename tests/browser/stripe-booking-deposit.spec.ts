import { randomUUID } from "node:crypto"
import { devices, expect, test, type Page, type Route } from "@playwright/test"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"
import { startSoloPracticePaymentFixture } from "./solo-practice-switch-payment"

const remainingAtVisit = "Remaining balance at the appointment"
const serviceName = "Synthetic deposit massage"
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

test("Stripe deposits freeze the quote and reconcile checkout returns, failure, retries, and the original refund receipt", async ({
  page, browser, baseURL, isMobile,
}) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !process.env.ATMO_SOLO_SWITCH_STRIPE_PORT,
    "Requires a disposable Browser-QA database and the loopback Stripe fixture.")
  if (!baseURL) throw new Error("Deposit QA requires the loopback browser base URL.")
  test.setTimeout(210_000)
  const id = "stripe-deposit-" + randomUUID()
  const [owner, buyer, other] = ["owner", "buyer", "other"].map((role) => ({
    id: id + "-" + role, email: id + "-" + role + "@example.invalid", name: "Synthetic deposit " + role, authSessionVersion: 0,
  }))
  const day = new Date(Date.now() + 2 * 86_400_000)
  const date = day.toISOString().slice(0, 10)
  const settingsPath = "/calendar/booking?practice=" + id
  const bookingPath = "/book/" + id
  const profile = { ...devices[isMobile ? "Pixel 7" : "Desktop Chrome"], locale: "en-US", timezoneId: "UTC", baseURL }
  const resources: { close(): Promise<unknown> }[] = []
  const actors = [owner, buyer, other]
  const userIds = actors.map(({ id }) => id)

  async function saveDeposit(kind: string, value: string) {
    await page.goto(settingsPath)
    await main(page).getByLabel("Payment required when booking").selectOption("DEPOSIT")
    await main(page).getByLabel("Deposit type").selectOption(kind)
    await main(page).getByLabel("Deposit value").fill(value)
    await main(page).getByRole("button", { name: "Save payment policy" }).press("Enter")
    await expect(main(page).getByRole("status").filter({ hasText: "Booking payment policy saved." })).toBeVisible()
    // Read the saved policy independently of the owner tab's streamed form response.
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

  await withBrowserFixtureCleanup(async () => {
    const payments = await startSoloPracticePaymentFixture(new Map([
      [2000, remainingAtVisit + " $52.00"], [2400, remainingAtVisit + " $48.00"],
    ]))
    if (!payments) throw new Error("Deposit QA requires the loopback Stripe fixture.")
    resources.push(payments)
    const customer = await browser.newContext(profile)
    resources.push(customer)
    const otherCustomer = await browser.newContext(profile)
    resources.push(otherCustomer)
    const client = await customer.newPage()
    const stale = await otherCustomer.newPage()

    async function openStripe(button = "Pay deposit with Stripe") {
      await main(client).getByRole("button", { name: button }).click()
      await expect(client).toHaveURL(/^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_/)
      return client.url()
    }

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
        id, slug: id, name: "Synthetic deposit studio", timezone: "UTC", publicLocationLabel: "Studio",
        bookingPolicy: { create: { enabled: true, approvalMode: "AUTO_CONFIRM" } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: day.getUTCDay(), startMinute: 600, endMinute: 720, timezone: "UTC" } },
        stripeMerchant: { create: {
          kind: "EXISTING_STANDARD", accountId: payments.accountId, livemode: false,
          sellerConfirmedById: owner.id, sellerIdentityKey: payments.sellerIdentityKey,
        } },
        serviceTypes: { create: { name: serviceName, durationMinutes: 30,
          variants: { create: { name: "Standard", durationMinutes: 30, priceCents: 7200 } },
        } },
      } }),
    ])
    await installSignedInSessionCookie(page.context(), baseURL, owner)
    await installSignedInSessionCookie(customer, baseURL, buyer)
    await installSignedInSessionCookie(otherCustomer, baseURL, other)
    await payments.routeBuyerCheckout(client, baseURL)

    await page.goto(settingsPath)
    const paymentMode = main(page).getByLabel("Payment required when booking")
    const savePolicy = main(page).getByRole("button", { name: "Save payment policy" })
    await paymentMode.selectOption("FULL_PREPAYMENT")
    await expect(main(page).getByLabel("Cancellation notice in hours")).toHaveCount(0)
    await expect(main(page).getByLabel("No-show grace in minutes")).toHaveCount(0)
    const settingsUrl = new URL(settingsPath, baseURL).href
    async function interruptSave(route: Route) {
      if (route.request().method() === "POST") await route.abort("connectionreset")
      else await route.fallback()
    }
    await page.route(settingsUrl, interruptSave)
    try {
      await savePolicy.click()
      await expect(main(page).getByRole("alert").filter({ hasText: "The save could not be confirmed." })).toBeVisible()
      await expect(paymentMode).toHaveValue("FULL_PREPAYMENT")
    } finally {
      await page.unroute(settingsUrl, interruptSave)
    }
    await savePolicy.click()
    await expect(main(page).getByRole("status").filter({ hasText: "Booking payment policy saved." })).toBeVisible()
    await expect(paymentMode).toHaveValue("FULL_PREPAYMENT")
    await paymentMode.selectOption("DEPOSIT")
    const depositInput = main(page).getByLabel("Deposit value")
    await depositInput.fill("0.25")
    await savePolicy.click()
    await expect(main(page).getByRole("alert").filter({ hasText: "Enter a fixed deposit of at least $0.50" })).toBeVisible()
    await expect(depositInput).toHaveValue("0.25")
    await expect(paymentMode).toHaveValue("DEPOSIT")

    await saveDeposit("fixed", "20.00")
    await selectAppointment(stale, bookingPath, date)
    await selectAppointment(client, bookingPath, date)
    await expect(main(client).getByText("Pay the deposit to confirm your appointment.", { exact: true })).toBeVisible()
    await expect(main(client).getByText("Deposit $20.00", { exact: true })).toBeVisible()
    await expect(main(client).getByText(remainingAtVisit + " $52.00", { exact: true })).toBeVisible()
    await main(client).getByRole("button", { name: "Continue to payment" }).click()
    await expect(client).toHaveURL(/\/calendar\/appointment-payments\?appointment=/)
    const fixedPaymentPath = client.url()
    await expect(main(client).getByText(remainingAtVisit, { exact: true })).toBeVisible()
    await expect(main(client).getByText("$52.00", { exact: true })).toBeVisible()
    await page.goto(`/calendar/requests?practice=${id}`)
    await expect(main(page).getByRole("status").filter({ hasText: /^Awaiting deposit$/ })).toBeVisible()

    await saveDeposit("percent", "33.33")
    await client.reload()
    await expect(main(client).getByText("$20.00", { exact: true })).toBeVisible()
    await expect(main(client).getByText("$52.00", { exact: true })).toBeVisible()
    payments.loseNextCreateResponse()
    await main(client).getByRole("button", { name: "Pay deposit with Stripe" }).click()
    await expect(main(client).getByText("Stripe Checkout could not be opened.", { exact: false })).toBeVisible()
    const firstCheckout = await openStripe()
    await expect(client.getByText(remainingAtVisit + " $52.00")).toBeVisible()
    await client.getByRole("button", { name: "Return without paying" }).click()
    await expect(client).toHaveURL(fixedPaymentPath)
    expect(await openStripe("Return to Stripe Checkout")).toBe(firstCheckout)
    expect(payments.checkoutCount()).toBe(1)
    await payments.notifyCheckout(client, firstCheckout, "failed")
    await payments.notifyCheckout(client, firstCheckout, "failed")
    await client.goto(fixedPaymentPath)
    await expect(main(client).getByText("Stripe reported that payment failed.")).toBeVisible()
    await expect(main(client).getByText("This appointment was canceled.")).toBeVisible()
    await expect(main(client).getByText("Original remaining balance")).toBeVisible()
    await expect(main(client).getByText("$52.00", { exact: true })).toBeVisible()
    await expect(main(client).getByText("Stripe confirmed a deposit", { exact: false })).toHaveCount(0)
    await main(stale).getByRole("button", { name: "Continue to payment" }).click()
    await expect(main(stale).getByRole("button", { name: "Refresh times" })).toBeVisible()

    await selectAppointment(client, bookingPath, date)
    await expect(main(client).getByText("Deposit $24.00", { exact: true })).toBeVisible()
    await expect(main(client).getByText(remainingAtVisit + " $48.00", { exact: true })).toBeVisible()
    await main(client).getByRole("button", { name: "Continue to payment" }).click()
    await expect(client).toHaveURL(/\/calendar\/appointment-payments\?appointment=/)
    const percentagePaymentPath = client.url()
    expect(percentagePaymentPath).not.toBe(fixedPaymentPath)
    const receiptId = new URL(percentagePaymentPath).searchParams.get("appointment")
    if (!receiptId) throw new Error("Expected the percentage deposit appointment.")
    const deposit = () => prisma.appointment.findUniqueOrThrow({
      where: { id: receiptId, practiceId: id },
      select: { status: true, bookingGroup: { select: { prepayment: { select: { state: true } } } },
        stripePayment: { select: { paidAt: true, paymentIntentId: true } } },
    })
    await stale.goto(percentagePaymentPath)
    await expect(stale.getByText("This page could not be found.", { exact: true })).toBeVisible()
    await expect(main(stale).getByRole("button", { name: "Pay deposit with Stripe" })).toHaveCount(0)
    const secondCheckout = await openStripe()
    await expect(client.getByText(remainingAtVisit + " $48.00")).toBeVisible()
    await payments.notifyCheckout(client, secondCheckout, "paid", false)
    await expect(deposit()).resolves.toEqual({ status: "REQUESTED", bookingGroup: { prepayment: { state: "AWAITING_PAYMENT" } },
      stripePayment: { paidAt: null, paymentIntentId: null } })
    const unconfirmedReceipt = await client.request.get(percentagePaymentPath)
    expect(await unconfirmedReceipt.text()).not.toContain("Stripe confirmed a deposit of")
    await client.getByRole("button", { name: "Pay deposit $24.00" }).click()
    await expect(main(client).getByText("Stripe confirmed a deposit of $24.00 to Synthetic Solo Checkout.", { exact: false })).toBeVisible()
    await expect(main(client).getByText("Your booking is confirmed.")).toBeVisible()
    await expect(deposit()).resolves.toEqual({ status: "CONFIRMED", bookingGroup: { prepayment: { state: "CONFIRMED" } },
      stripePayment: { paidAt: expect.any(Date), paymentIntentId: expect.stringMatching(/^pi_/) } })
    await payments.notifyCheckout(client, secondCheckout, "paid")
    expect(payments.checkoutCount()).toBe(2)

    const calendarPath = `/calendar?practice=${id}&date=${date}&view=agenda`
    await page.goto(calendarPath)
    await expect(main(page).getByText(buyer.name, { exact: false }).first()).toBeVisible()
    await main(client).getByRole("link", { name: "Manage booking" }).click()
    const confirmCancellation = main(client).getByRole("button", { name: "Yes, cancel booking" })
    await expect(async () => {
      if (!await confirmCancellation.isVisible()) await main(client).getByRole("button", { name: "Cancel booking", exact: true }).click()
      await expect(confirmCancellation).toBeVisible({ timeout: 500 })
    }).toPass()
    await confirmCancellation.click()
    await expect(main(client).getByText("Your booking was cancelled.", { exact: true })).toBeVisible()
    const reception = `/calendar/reception-payments?practice=${id}&appointment=${receiptId}`
    await page.goto(reception)
    await expect(main(page).getByText("Deposit paid", { exact: true })).toBeVisible()
    await expect(main(page).getByText("Original remaining balance", { exact: true })).toBeVisible()
    const refund = main(page).getByLabel("Refund amount (USD)")
    await expect(refund).toHaveAttribute("max", "24.00")
    await refund.fill("12.00")
    await main(page).getByRole("button", { name: "Authorize refund" }).click()
    await expect(main(page).getByText("$12.00 authorized for Synthetic Solo Checkout.")).toBeVisible()
    await expect(main(page).getByText(/Stripe payment reference pi_/)).toBeVisible()
    await client.goto(percentagePaymentPath)
    await expect(main(client).getByText("This appointment was canceled.")).toBeVisible()
    await expect(main(client).getByText("Stripe confirmed a deposit of $24.00 to Synthetic Solo Checkout.", { exact: false })).toBeVisible()
    await expect(main(client).getByText("$48.00", { exact: true })).toBeVisible()
  }, () => resources, async () => {
    await prisma.appointmentStripeCheckoutAttempt.deleteMany({ where: { payment: { appointment: { practiceId: id } } } })
    await prisma.appointmentStripePayment.deleteMany({ where: { appointment: { practiceId: id } } })
    await prisma.bookingPrepayment.deleteMany({ where: { bookingGroup: { practiceId: id } } })
    await prisma.calendarEvent.deleteMany({ where: { practiceId: id } })
    await prisma.practiceStripeMerchant.deleteMany({ where: { practiceId: id } })
    await prisma.practice.deleteMany({ where: { id } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })
})
