import { randomUUID } from "node:crypto"
import { devices, expect, test, type BrowserContext, type Locator, type Page, type Route } from "@playwright/test"
import { hashPassword } from "../../lib/auth-security.js"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

const main = (page: Page) => page.locator("main:visible")

/** A populated disposable practice drives the production staff and client routes. */
async function bookingPolicyPractice(ownerPage: Page, baseURL: string, initialHours = true) {
  const device = test.info().project.use.hasTouch ? "phone" : "desktop"
  const id = `booking-policy-${device}-${randomUUID()}`
  const [owner, newcomer, returning] = ["owner", "new", "returning"].map((role) => ({
    id: `${id}-${role}`, name: `Synthetic ${role}`, email: `${id}-${role}@example.invalid`, authSessionVersion: 0,
  }))
  const day = new Date(Date.now() + 2 * 86_400_000)
  const date = day.toISOString().slice(0, 10)
  const start = new Date(`${date}T10:00:00Z`)
  const end = new Date(`${date}T10:30:00Z`)
  const variantId = `${id}-variant`
  const settingsPath = `/calendar/booking?practice=${id}`

  async function cleanup() {
    const userIds = [owner.id, newcomer.id, returning.id]
    // Setup may have stopped before some of these rows existed.
    await prisma.$transaction([
      prisma.practice.deleteMany({ where: { id } }),
      prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } }),
      prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } }),
      prisma.user.deleteMany({ where: { id: { in: userIds } } }),
    ])
  }

  async function seed() {
    await prisma.$transaction([
      ...[owner, newcomer, returning].map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(), legalAcceptances: {
          create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({ documentKey: key, documentVersion: version })),
        },
      } })),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: id, stripeCustomerId: id, membershipLevel: "SUPPORTER", status: "active",
        currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } }),
      prisma.practice.create({ data: {
        id, slug: id, name: "Synthetic policy studio", timezone: "UTC", publicLocationLabel: "Main studio",
        bookingPolicy: { create: { enabled: true, approvalMode: "AUTO_CONFIRM" } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        ...(initialHours && { availabilityRules: { create: {
          therapistId: owner.id, dayOfWeek: day.getUTCDay(), startMinute: 600, endMinute: 690, timezone: "UTC",
        } } }),
      } }),
    ])
    const service = await prisma.serviceType.create({ data: {
      practiceId: id, name: "Policy massage", durationMinutes: 30,
      variants: { create: { id: variantId, name: "Standard", durationMinutes: 30, priceCents: 5500 } },
    } })
    // Older guest appointments are identified through the client’s verified account address.
    const practiceClient = await prisma.practiceClient.create({ data: { practiceId: id, email: returning.email.toUpperCase() } })
    await installSignedInSessionCookie(ownerPage.context(), baseURL, owner)
    return { service, practiceClient }
  }

  const { service, practiceClient } = await seed().catch(async (setupError: unknown) => {
    try {
      await cleanup()
    } catch (cleanupError) {
      throw new AggregateError([setupError, cleanupError], "Booking policy setup and cleanup failed")
    }
    throw setupError
  })

  async function appointment(startsAt: Date, endsAt: Date, status: "CONFIRMED" | "COMPLETED", title: string) {
    await prisma.calendarEvent.create({ data: {
      practiceId: id, ownerUserId: owner.id, title, kind: "APPOINTMENT", visibility: "PRACTICE", timezone: "UTC",
      startsAt, endsAt, status, blocksAvailability: true,
      appointment: { create: {
        practiceId: id, therapistId: owner.id, practiceClientId: practiceClient.id, serviceTypeId: service.id,
        serviceVariantId: variantId, serviceName: title, startsAt, endsAt, status, requestedPressureLevel: 3,
        massageCapacityMinutes: 30,
      } },
    } })
  }

  return {
    id, date, start, end, owner, newcomer, returning, variantId, settingsPath, appointment,
    async times(client: Page) {
      const response = await client.request.post(`/api/book/${id}/sequence-options`, {
        data: { primaryServiceVariantId: variantId, requestedPressureLevel: 3 },
      })
      expect(response.ok()).toBeTruthy()
      const result = await response.json() as { options: { startsAt: string }[] }
      return result.options.map(({ startsAt }) => startsAt)
    },
    cleanup,
  }
}

async function chooseFirstTime(page: Page, practiceId: string, date: string) {
  await page.goto(`/book/${practiceId}`)
  await chooseFirstTimeOnCurrentPage(page, date)
}

async function showTimesOnCurrentPage(page: Page, date: string) {
  const chooseTime = main(page).getByRole("button", { name: "Choose time", exact: true })
  await expect(async () => {
    if (!await chooseTime.isVisible()) await main(page).getByRole("button", { name: "Continue", exact: true }).click()
    await expect(chooseTime).toBeVisible({ timeout: 800 })
  }).toPass()
  await chooseTime.click()
  const datePicker = main(page).getByRole("button", { name: "Choose availability date" })
  await expect(datePicker).toBeVisible()
  if (!await main(page).locator(`[data-public-booking-day="${date}"]`).isVisible()) {
    await datePicker.click()
    await page.locator(`[role="gridcell"][data-day="${date}"] button`).click()
  }
}

async function chooseFirstTimeOnCurrentPage(page: Page, date: string) {
  await showTimesOnCurrentPage(page, date)
  await main(page).getByRole("button", { name: /^10:00\sAM–10:30\sAM$/ }).click()
}

test("Massage Lab booking identity keeps each practice and practitioner address attached to the existing record", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Booking identity browser QA needs a base URL.")
  test.setTimeout(120_000)
  const practice = await bookingPolicyPractice(page, baseURL)
  const collisionId = `${practice.id}-collision`
  const guest = await browser.newContext({ baseURL, viewport: page.viewportSize() })
  const businessName = main(page).getByRole("textbox", { name: "Business name" })
  const practiceAddress = main(page).getByRole("textbox", { name: "Main booking URL name" })
  const practitionerName = main(page).getByRole("textbox", { name: "Practitioner public name" })
  const practitionerAddress = main(page).getByRole("textbox", { name: "Practitioner URL name" })
  try {
    await prisma.$transaction([
      prisma.user.update({ where: { id: practice.owner.id }, data: { name: "Derrick Bowersock" } }),
      prisma.practice.update({ where: { id: practice.id }, data: {
        name: "AtmoShaper Studio", slug: "atmoshaper-studio", bookingPaymentMode: "FULL_PREPAYMENT",
        publicBookingStateSlug: "new-york", publicBookingSlug: "separate-studio",
      } }),
      prisma.bookingPolicy.update({ where: { practiceId: practice.id }, data: { publicRosterConfigured: true } }),
      prisma.providerBookingPolicy.create({ data: {
        practiceId: practice.id, providerUserId: practice.owner.id, displayLabel: "Massage Lab",
        practitionerSlug: "massage-lab", minRestMinutes: 7, publiclyBookable: true,
      } }),
      prisma.providerBookingPolicy.create({ data: {
        practiceId: practice.id, providerUserId: practice.newcomer.id, practitionerSlug: "former-provider", publiclyBookable: false,
      } }),
      prisma.practiceStripeMerchant.create({ data: {
        practiceId: practice.id, kind: "EXISTING_STANDARD", accountId: "acct_synthetic_booking_identity", livemode: false,
        sellerConfirmedById: practice.owner.id, sellerIdentityKey: "synthetic-booking-identity",
      } }),
      prisma.practice.create({ data: {
        id: collisionId, name: "Other practice", slug: collisionId, primaryBookingSlug: "reserved-lab",
        memberships: { create: { userId: practice.owner.id, role: "OWNER" } },
        bookingPolicy: { create: { enabled: true } },
      } }),
    ])
    await prisma.practice.update({ where: { id: collisionId }, data: { primaryBookingSlug: "other-lab" } })
    await prisma.providerBookingPolicy.delete({
      where: { practiceId_providerUserId: { practiceId: practice.id, providerUserId: practice.newcomer.id } },
    })
    await practice.appointment(practice.start, practice.end, "CONFIRMED", "Existing synthetic appointment")
    const providerKey = { practiceId_providerUserId: { practiceId: practice.id, providerUserId: practice.owner.id } }
    const before = await prisma.providerBookingPolicy.findUniqueOrThrow({ where: providerKey })

    await page.goto(`/calendar?practice=${practice.id}`)
    await page.getByRole("link", { name: "Practice details" }).click()
    await expect(page.getByRole("tab", { name: "Practice details" })).toHaveAttribute("aria-selected", "true")
    await expect(businessName).toHaveValue("AtmoShaper Studio")
    await expect(practiceAddress).toHaveValue("atmoshaper-studio")
    await expect(main(page).getByText(/Old links redirect here for at least 90 days/i)).toBeVisible()
    await businessName.fill("Massage Lab")
    await practiceAddress.fill("reserved-lab")
    await page.getByRole("button", { name: "Save practice details" }).click()
    await expect(main(page).getByRole("alert")).toContainText("90-day hold")
    await expect(businessName).toHaveValue("Massage Lab")
    await expect.poll(async () => (await prisma.practice.findUnique({ where: { id: practice.id } }))?.name).toBe("AtmoShaper Studio")
    await practiceAddress.fill("massage-lab")
    await page.getByRole("button", { name: "Save practice details" }).click()
    await expect(main(page).getByRole("status").filter({ hasText: "Practice details saved." })).toBeVisible()
    const former = await prisma.practiceBookingAddress.findUniqueOrThrow({ where: { slug: "atmoshaper-studio" } })
    expect(former.practiceId).toBe(practice.id)
    expect(Math.abs(former.claimableAt!.valueOf() - (Date.now() + 90 * 86_400_000))).toBeLessThan(60_000)

    await page.getByRole("tab", { name: "Providers" }).click()
    await expect(practitionerName).toHaveValue("Massage Lab")
    await expect(practitionerAddress).toHaveValue("massage-lab")
    await practitionerName.fill("Derrick Bowersock")
    await practitionerAddress.fill("former-provider")
    await page.getByRole("button", { name: "Save practitioner details" }).click()
    await expect(main(page).getByRole("alert")).toContainText("reserved by another practitioner")
    await practitionerAddress.fill("derrick-bowersock")
    await page.getByRole("button", { name: "Save practitioner details" }).click()
    await expect(main(page).getByRole("status").filter({ hasText: "Practitioner details saved." })).toBeVisible()
    await page.getByRole("tab", { name: "Public page" }).click()
    await expect(page.getByRole("group", { name: "Public roster" }).getByRole("checkbox", { name: "Derrick Bowersock" })).toBeChecked()
    await expect(page.getByRole("link", { name: "Open main booking link" })).toHaveAttribute("href", "/book/massage-lab")
    await expect(page.getByRole("link", { name: "Open Derrick Bowersock's booking page" })).toHaveAttribute("href", "/book/massage-lab/derrick-bowersock")

    const visitor = await guest.newPage()
    const query = new URLSearchParams([
      ["service", practice.variantId], ["source", "social"], ["utm_campaign", "fall launch"], ["ref", "instagram"], ["ref", "profile"],
    ])
    for (const { oldAddress, currentAddress, publicName } of [
      { oldAddress: "/book/atmoshaper-studio", currentAddress: "/book/massage-lab", publicName: "Massage Lab" },
      { oldAddress: "/book/atmoshaper-studio/therapists/massage-lab", currentAddress: "/book/massage-lab/derrick-bowersock", publicName: "Derrick Bowersock" },
      { oldAddress: "/book/massage-lab/therapists/derrick-bowersock", currentAddress: "/book/massage-lab/derrick-bowersock", publicName: "Derrick Bowersock" },
    ]) {
      expect((await visitor.goto(currentAddress))?.ok()).toBe(true)
      await expect(main(visitor).getByRole("heading", { name: publicName, exact: true })).toBeVisible()
      // Next can stream a redirect after the root loading shell starts.
      await visitor.goto(`${oldAddress}?${query}`, { waitUntil: "commit" })
      await expect(visitor).toHaveURL((url) => url.pathname === currentAddress)
      expect([...new URL(visitor.url()).searchParams]).toEqual([...query])
      await expect(main(visitor).getByRole("heading", { name: publicName, exact: true })).toBeVisible()
      const embed = await guest.request.get(oldAddress.replace("/book/", "/api/booking-embed/"))
      expect(embed.ok()).toBe(true)
      expect(await embed.text()).toContain(`href="${currentAddress}?`)
    }
    expect((await visitor.goto("/book/new-york/separate-studio"))?.ok()).toBe(true)
    await expect(main(visitor).getByRole("heading", { name: "Massage Lab", exact: true })).toBeVisible()

    const existing = await prisma.practice.findUniqueOrThrow({
      where: { id: practice.id },
      include: { appointments: true, availabilityRules: true, serviceTypes: { include: { variants: true } }, stripeMerchant: true },
    })
    expect(existing).toMatchObject({ slug: "atmoshaper-studio", primaryBookingSlug: "massage-lab", bookingPaymentMode: "FULL_PREPAYMENT" })
    expect(existing.appointments).toEqual([expect.objectContaining({ therapistId: practice.owner.id, serviceVariantId: practice.variantId })])
    expect(existing.availabilityRules).toEqual([expect.objectContaining({ therapistId: practice.owner.id })])
    expect(existing.serviceTypes[0].variants[0].id).toBe(practice.variantId)
    expect(existing.stripeMerchant?.accountId).toBe("acct_synthetic_booking_identity")
    expect(await prisma.providerBookingPolicy.findUniqueOrThrow({ where: providerKey })).toMatchObject({
      id: before.id, minRestMinutes: 7, publiclyBookable: true,
      displayLabel: "Derrick Bowersock", practitionerSlug: "derrick-bowersock",
    })

    await page.getByRole("tab", { name: "Providers" }).click()
    await practitionerAddress.fill("derrick")
    await page.getByRole("button", { name: "Save practitioner details" }).click()
    await expect(main(page).getByRole("status").filter({ hasText: "Practitioner details saved." })).toBeVisible()
    const shortPath = "/book/massage-lab/derrick"
    await visitor.goto("/book/massage-lab/derrick-bowersock", { waitUntil: "commit" })
    await expect(visitor).toHaveURL((url) => url.pathname === shortPath)
    const venueHours = [{ dayOfWeek: practice.start.getUTCDay(), startMinute: 600, endMinute: 690 }]
    const downtown = await prisma.practiceFixedLocation.create({ data: {
      practiceId: practice.id, name: "Downtown", timezone: "UTC", published: true, weeklyHours: venueHours,
    } })
    await page.goto(`/calendar/booking?practice=${practice.id}&tab=public-page`)
    await expect(page.getByRole("link", { name: "Open Derrick Bowersock's booking page", exact: true })).toHaveAttribute("href", shortPath)
    const west = await prisma.practiceFixedLocation.create({ data: {
      practiceId: practice.id, name: "West Side", timezone: "UTC", published: true, weeklyHours: venueHours,
    } })
    await page.reload()
    for (const { name, bookingSlug } of [downtown, west]) {
      const path = `/book/massage-lab/${bookingSlug}/derrick`
      await expect(page.getByRole("link", { name: `Open Derrick Bowersock's booking page · ${name}` })).toHaveAttribute("href", path)
      await visitor.goto(path)
      await expect(main(visitor).getByRole("heading", { name: "Derrick Bowersock", exact: true })).toBeVisible()
      await expect(main(visitor).getByText(name, { exact: true })).toBeVisible()
    }
    const downtownPath = "/book/massage-lab/downtown/derrick"
    await visitor.goto(`/book/atmoshaper-studio/therapists/massage-lab?location=${downtown.id}&ref=instagram`, { waitUntil: "commit" })
    await expect(visitor).toHaveURL((url) => url.pathname === downtownPath && url.searchParams.get("ref") === "instagram")
    await visitor.goto(`${downtownPath}?location=${west.id}`)
    await expect(main(visitor).getByText("Downtown", { exact: true })).toBeVisible()
    await expect(main(visitor).getByText("West Side", { exact: true })).toHaveCount(0)
    const pinnedEmbed = await guest.request.get(`/api/booking-embed/massage-lab/downtown/derrick?location=${west.id}`)
    const embedMarkup = await pinnedEmbed.text()
    expect(pinnedEmbed.ok()).toBe(true)
    expect(embedMarkup).toContain(`href="${downtownPath}?`)
    expect(embedMarkup).toContain(`location=${downtown.id}`)
    expect(embedMarkup).not.toContain(west.id)
    await prisma.practiceFixedLocation.update({ where: { id: downtown.id }, data: { name: "Downtown Studio" } })
    await visitor.goto(downtownPath)
    await expect(main(visitor).getByText("Downtown Studio", { exact: true })).toBeVisible()

    // Advance just this synthetic address to the end of its hold.
    await prisma.practiceBookingAddress.update({
      where: { slug: "atmoshaper-studio" }, data: { claimableAt: new Date(Date.now() - 60_000) },
    })
    await visitor.goto("/book/atmoshaper-studio", { waitUntil: "commit" })
    await expect(visitor).toHaveURL((url) => url.pathname === "/book/massage-lab")
    await page.goto(`/calendar/booking?practice=${collisionId}&tab=locations`)
    await expect(practiceAddress).toHaveValue("other-lab")
    await practiceAddress.fill("atmoshaper-studio")
    await page.getByRole("button", { name: "Save practice details" }).click()
    await expect(main(page).getByRole("status").filter({ hasText: "Practice details saved." })).toBeVisible()
    await visitor.goto("/book/atmoshaper-studio")
    await expect(main(visitor).getByRole("heading", { name: "Other practice", exact: true })).toBeVisible()
    await expect(visitor).toHaveURL((url) => url.pathname === "/book/atmoshaper-studio")
  } finally {
    await guest.close()
    await prisma.practiceStripeMerchant.deleteMany({ where: { practiceId: practice.id } })
    await prisma.practice.deleteMany({ where: { id: collisionId } })
    await practice.cleanup()
  }
})

test("selected practice Booking rules keep role controls and independent saves", async ({ page, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Booking policy browser QA needs a base URL.")
  test.setTimeout(120_000)
  const practice = await bookingPolicyPractice(page, baseURL)
  const context = page.context()
  const policy = "Practice booking policy"
  const payment = "Booking payment"
  const credit = "Credit after cancellation"
  const form = (name: string, target = page) => main(target).getByRole("form", { name, exact: true })
  const notice = "Notice for ordinary cancellation (hours)"

  // Hold the framework request long enough to inspect this form's own pending
  // state before its action reports the outcome.
  async function savePolicyWithFeedback(name: string, buttonName: string, outcome: string) {
    const settingsUrl = (url: URL) => url.pathname === "/calendar/booking" && url.searchParams.get("practice") === practice.id
    let release: () => void = () => undefined
    const pending = new Promise<void>((resolve) => { release = resolve })
    const holdAction = async (route: Route) => {
      if (route.request().method() === "POST" && route.request().headers()["next-action"]) await pending
      await route.continue()
    }

    await page.route(settingsUrl, holdAction)
    const controls = form(name)
    try {
      await submitPublicPageAction(controls.getByRole("button", { name: buttonName }))
      await expect(controls.getByRole("button", { name: "Saving…" })).toBeDisabled()
      release()

      const saved = controls.getByRole("status").and(controls.getByText(outcome, { exact: true }))
      await expect(saved).toBeInViewport()
      await expect(controls.getByRole("button", { name: buttonName })).toBeEnabled()
    } finally {
      release()
      await page.unroute(settingsUrl, holdAction)
    }
  }

  async function openBookingRules(role: "Owner" | "Staff" | "Therapist") {
    await page.goto(`/calendar?practice=${practice.id}&view=agenda`)
    const practiceNavigation = main(page).getByRole("navigation", { name: "Selected practice management" })
    await openServiceAction(page, practiceNavigation.getByRole("link", { name: "Booking settings", exact: true }))
    await expect(page).toHaveURL(`${baseURL}${practice.settingsPath}`)
    await expect(main(page).getByRole("tab", { name: "Booking rules" })).toHaveAttribute("aria-selected", "true")
    const rules = main(page).getByRole("tabpanel", { name: "Booking rules" })
    await expect(rules.getByRole("heading", { name: "Synthetic policy studio", exact: true })).toBeVisible()
    await expect(rules.getByText(role, { exact: true })).toBeVisible()
    await expect(main(page).getByRole("link", { name: "Calendar", exact: true })
      .and(page.locator('a[href^="/calendar?practice="]'))).toHaveAttribute("href", `/calendar?practice=${practice.id}`)
    await expect.poll(() => page.evaluate(() => {
      const viewport = document.documentElement
      return viewport.scrollWidth <= viewport.clientWidth
    })).toBe(true)
  }

  try {
    const readback = await context.newPage()
    async function expectSavedValues(eligibility: string, paymentMode: string, cancellationHours: string) {
      await readback.goto(practice.settingsPath)
      await expect(form(policy, readback).getByLabel("Online appointment eligibility")).toHaveValue(eligibility)
      await expect(form(payment, readback).getByLabel("Payment required when booking")).toHaveValue(paymentMode)
      await expect(form(credit, readback).getByLabel(notice)).toHaveValue(cancellationHours)
    }

    await prisma.$transaction([
      prisma.practice.update({ where: { id: practice.id }, data: { bookingPaymentMode: "FULL_PREPAYMENT" } }),
      prisma.practiceMembership.create({ data: { practiceId: practice.id, userId: practice.newcomer.id, role: "STAFF" } }),
      prisma.practiceMembership.create({ data: { practiceId: practice.id, userId: practice.returning.id, role: "THERAPIST" } }),
    ])

    await openBookingRules("Owner")
    await expect(form(policy).getByLabel("Opening release mode")).toBeVisible()
    await expect(form(policy).getByRole("combobox", { name: "Approval mode" })).toBeVisible()
    await expect(form(policy).getByRole("combobox", { name: "Staff visibility" })).toBeVisible()
    await form(policy).getByLabel("Online appointment eligibility").selectOption("RETURNING_CLIENTS")
    await form(payment).getByLabel("Payment required when booking").selectOption("PAY_AT_APPOINTMENT")
    await form(credit).getByLabel(notice).fill("31")
    await expectSavedValues("ANY_CLIENT", "FULL_PREPAYMENT", "24")

    await submitPublicPageAction(form(payment).getByRole("button", { name: "Save payment policy" }))
    await expect(form(payment).getByRole("status")).toHaveText("Booking payment policy saved.")
    await expectSavedValues("ANY_CLIENT", "PAY_AT_APPOINTMENT", "24")

    await form(policy).getByLabel("Online appointment eligibility").selectOption("RETURNING_CLIENTS")
    await savePolicyWithFeedback(policy, "Save booking policy", "Booking policy saved.")
    await expectSavedValues("RETURNING_CLIENTS", "PAY_AT_APPOINTMENT", "24")
    await expect(form(policy).getByLabel("Online appointment eligibility")).toHaveValue("RETURNING_CLIENTS")
    await readback.goto(practice.settingsPath + "&policy=saved")
    await expect(form(policy, readback).getByText("Booking policy saved.", { exact: true })).toHaveCount(0)

    const advanceDays = form(policy).getByLabel("Max advance days")
    const category = form(policy).getByLabel("Category-only waitlist requests")
    const savedCategory = await category.inputValue()
    const savedAdvanceDays = await advanceDays.inputValue()
    // A stale category choice reaches the server-side validation and is rejected.
    await category.evaluate((select) => {
      (select as HTMLSelectElement).add(new Option("Stale category", "STALE_CATEGORY"))
    })
    await category.selectOption("STALE_CATEGORY")
    await advanceDays.fill("30")
    await submitPublicPageAction(form(policy).getByRole("button", { name: "Save booking policy" }))
    await expect(form(policy).getByRole("alert")).toContainText("The save could not be confirmed.")
    await expect(advanceDays).toHaveValue("30")
    await expect(category).toHaveValue("STALE_CATEGORY")
    await readback.reload()
    await expect(form(policy, readback).getByLabel("Max advance days")).toHaveValue(savedAdvanceDays)

    await category.selectOption(savedCategory)
    await savePolicyWithFeedback(policy, "Save booking policy", "Booking policy saved.")
    await readback.reload()
    await expect(form(policy, readback).getByLabel("Max advance days")).toHaveValue("30")

    await form(credit).getByLabel(notice).fill("31")
    await savePolicyWithFeedback(credit, "Save credit cancellation policy", "Credit cancellation policy saved.")
    await expectSavedValues("RETURNING_CLIENTS", "PAY_AT_APPOINTMENT", "31")
    await readback.close()

    await context.clearCookies()
    await installSignedInSessionCookie(context, baseURL, practice.newcomer)
    await openBookingRules("Staff")
    await expect(form(policy).getByRole("button", { name: "Save booking policy" })).toBeVisible()
    await expect(form(policy).getByLabel("Opening release mode")).toHaveCount(0)
    await expect(form(payment)).toHaveCount(0)
    await expect(form(credit)).toHaveCount(0)

    await context.clearCookies()
    await installSignedInSessionCookie(context, baseURL, practice.returning)
    await openBookingRules("Therapist")
    await expect(main(page).getByRole("heading", { name: "Provider settings only" })).toBeVisible()
    await expect(form(policy)).toHaveCount(0)
    await expect(form(payment)).toHaveCount(0)
    await expect(form(credit)).toHaveCount(0)
    await main(page).getByRole("tab", { name: "Providers", exact: true }).click()
    const saves = main(page).getByRole("button", { name: "Save provider policy" })
    await expect(saves.and(page.locator(":enabled"))).toHaveCount(1)
  } finally {
    await practice.cleanup()
  }
})

test("client eligibility filters current public times and invalidates a stale selection", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Booking policy browser QA needs a base URL.")
  test.setTimeout(150_000)
  const practice = await bookingPolicyPractice(page, baseURL)
  const contexts: BrowserContext[] = []
  const clientPage = async (user?: typeof practice.newcomer) => {
    const context = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
    contexts.push(context)
    if (user) await installSignedInSessionCookie(context, baseURL, user)
    return context.newPage()
  }

  async function saveEligibility(label: string, clientEligibility: "NEW_CLIENTS" | "RETURNING_CLIENTS") {
    await page.goto(practice.settingsPath)
    await main(page).getByLabel("Online appointment eligibility").selectOption({ label }, { timeout: 5_000 })
    const saved = page.waitForResponse((response) => response.url().includes(practice.settingsPath) && response.request().method() === "POST")
    await main(page).getByRole("button", { name: "Save booking policy" }).press("Enter")
    // A Next action can continue streaming after the booking policy commits.
    expect((await saved).ok()).toBeTruthy()
    await expect.poll(async () => (await prisma.bookingPolicy.findUnique({ where: { practiceId: practice.id } }))?.clientEligibility)
      .toBe(clientEligibility)
    await page.reload()
    await expect(main(page).getByLabel("Online appointment eligibility").locator("option:checked")).toHaveText(label)
  }

  await withBrowserFixtureCleanup(async () => {
    const firstVisit = await clientPage(practice.newcomer)
    const returningVisit = await clientPage(practice.returning)
    const guest = await clientPage()
    const previousStart = new Date(Date.now() - 3 * 86_400_000)
    await practice.appointment(previousStart, new Date(+previousStart + 30 * 60_000), "COMPLETED", "Synthetic completed visit")
    await practice.appointment(new Date(+practice.start + 60 * 60_000), new Date(+practice.end + 60 * 60_000), "CONFIRMED", "Retained policy visit")
    await chooseFirstTime(firstVisit, practice.id, practice.date)
    await saveEligibility("Returning clients only", "RETURNING_CLIENTS")
    const sharedPath = `/book/${practice.id}?service=${practice.variantId}`
    const embed = await guest.request.get(`/api/booking-embed/${practice.id}?service=${practice.variantId}`)
    expect(embed.ok()).toBeTruthy()
    const embedHtml = await embed.text()
    expect(embedHtml).toContain("Continue to booking and sign in to see available times.")
    expect(embedHtml).toContain(`href="${sharedPath}"`)
    await guest.goto(sharedPath)
    await expect(main(guest).getByText("This practice accepts online appointments from returning clients only.", { exact: false })).toBeVisible()
    const signIn = await main(guest).getByRole("link", { name: "Sign in", exact: true }).getAttribute("href")
    expect(new URL(signIn ?? "", baseURL).searchParams.get("callbackUrl")).toBe(sharedPath)
    const guestAvailability = await guest.request.post(`/api/book/${practice.id}/sequence-options`, {
      data: { primaryServiceVariantId: practice.variantId, requestedPressureLevel: 3 },
    })
    expect(guestAvailability.status()).toBe(401)
    expect(guestAvailability.headers()["cache-control"]).toBe("private, no-store")
    expect(await practice.times(firstVisit)).toEqual([])
    expect(await practice.times(returningVisit)).toContain(practice.start.toISOString())
    await returningVisit.goto(sharedPath)
    await expect(main(returningVisit).getByRole("button", { name: /^(Continue|Choose time)$/ }).first()).toBeVisible()
    await main(firstVisit).getByRole("button", { name: "Book selected time" }).click()
    await expect(main(firstVisit).getByRole("button", { name: "Refresh times" })).toBeVisible()

    await saveEligibility("New clients only", "NEW_CLIENTS")
    expect(await practice.times(returningVisit)).toEqual([])
    expect(await practice.times(firstVisit)).toContain(practice.start.toISOString())
    await chooseFirstTime(firstVisit, practice.id, practice.date)
    await main(firstVisit).getByRole("button", { name: "Book selected time" }).click()
    await expect(main(firstVisit).getByRole("heading", { name: "Appointment confirmed" })).toBeVisible()
    await page.goto(`/calendar?practice=${practice.id}&date=${practice.date}&view=agenda`)
    await expect(main(page).getByText("Retained policy visit", { exact: true }).first()).toBeVisible()
  }, () => contexts, practice.cleanup)
})

test("staff waitlist conversion uses the recipient’s verified visit history", async ({ page, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Booking policy browser QA needs a base URL.")
  test.setTimeout(90_000)
  const practice = await bookingPolicyPractice(page, baseURL)
  try {
    const previousStart = new Date(Date.now() - 3 * 86_400_000)
    await practice.appointment(previousStart, new Date(+previousStart + 30 * 60_000), "COMPLETED", "Earlier guest visit")
    // The recipient signed up after their guest visit. The owner submitting the form has no visit history.
    const recipient = await prisma.practiceClient.create({ data: { practiceId: practice.id, userId: practice.returning.id } })
    const entry = await prisma.bookingWaitlistEntry.create({ data: {
      practiceId: practice.id, practiceClientId: recipient.id, createdById: practice.returning.id,
      primaryServiceVariantId: practice.variantId, requestedPressureLevel: 3,
    } })
    const requestsPath = `/calendar/requests?practice=${practice.id}`
    for (const [clientEligibility, expectedStatus] of [["NEW_CLIENTS", "OPEN"], ["RETURNING_CLIENTS", "BOOKED"]] as const) {
      await prisma.bookingPolicy.update({ where: { practiceId: practice.id }, data: { clientEligibility } })
      await page.goto(requestsPath)
      await main(page).getByLabel("Confirmed start").fill(`${practice.date}T10:00`)
      const submitted = page.waitForResponse((response) => response.url().includes(requestsPath) && response.request().method() === "POST")
      await main(page).getByRole("button", { name: "Convert to appointment", exact: true }).press("Enter")
      expect((await submitted).ok()).toBeTruthy()
      await expect.poll(() => prisma.bookingWaitlistEntry.findUniqueOrThrow({
        where: { id: entry.id }, select: { status: true, convertedBookingGroup: { select: { practiceClientId: true, status: true } } },
      })).toEqual({
        status: expectedStatus,
        convertedBookingGroup: expectedStatus === "OPEN" ? null : { practiceClientId: recipient.id, status: "CONFIRMED" },
      })
      if (expectedStatus === "OPEN") {
        await expect(main(page).getByText("This waitlist entry could not be converted. Review the booking rules, time, and provider.")).toBeVisible()
      }
    }
  } finally {
    await practice.cleanup()
  }
})

test("staff schedule, notice, advance, and massage workload settings stay in sync with booking", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Booking policy browser QA needs a base URL.")
  test.setTimeout(150_000)
  const practice = await bookingPolicyPractice(page, baseURL, false)
  const availabilityPath = `/calendar/availability?practice=${practice.id}`
  const contexts: BrowserContext[] = []

  async function saveWindow(noticeMinutes: string, advanceDays: string) {
    await page.goto(practice.settingsPath)
    await main(page).getByLabel("Minimum notice minutes").fill(noticeMinutes)
    await main(page).getByLabel("Max advance days").fill(advanceDays)
    await submitSettings("Save booking policy")
    await expect.poll(() => prisma.bookingPolicy.findUnique({
      where: { practiceId: practice.id }, select: { minNoticeMinutes: true, maxAdvanceDays: true },
    })).toEqual({ minNoticeMinutes: Number(noticeMinutes), maxAdvanceDays: Number(advanceDays) })
  }

  async function submitSettings(label: string) {
    const saved = page.waitForResponse((response) => response.url().includes("/calendar/") && response.request().method() === "POST")
    await main(page).getByRole("button", { name: label, exact: true }).press("Enter")
    expect((await saved).ok()).toBeTruthy()
  }

  async function rejectSelectedTime(client: Page) {
    await main(client).getByRole("button", { name: "Book selected time" }).click()
    await expect(main(client).getByRole("button", { name: "Refresh times" })).toBeVisible()
  }

  await withBrowserFixtureCleanup(async () => {
    const clientContext = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
    contexts.push(clientContext)
    await installSignedInSessionCookie(clientContext, baseURL, practice.newcomer)
    const client = await clientContext.newPage()
    expect(await practice.times(client)).toEqual([])
    await page.goto(availabilityPath)
    const recurring = main(page).locator("form").filter({ has: page.getByRole("button", { name: "Add weekly hours" }) })
    await recurring.getByRole("combobox").filter({ hasText: "Monday" }).click()
    const day = practice.start.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })
    await page.getByRole("option", { name: day, exact: true }).click()
    await recurring.getByLabel("Start", { exact: true }).fill("10:00")
    await recurring.getByLabel("End", { exact: true }).fill("11:30")
    await submitSettings("Add weekly hours")
    await expect.poll(() => practice.times(client)).toContain(practice.start.toISOString())

    await chooseFirstTime(client, practice.id, practice.date)
    await saveWindow("5760", "7")
    expect(await practice.times(client)).toEqual([])
    await rejectSelectedTime(client)
    await saveWindow("0", "1")
    expect(await practice.times(client)).toEqual([])
    await saveWindow("0", "7")
    expect(await practice.times(client)).toContain(practice.start.toISOString())

    await practice.appointment(new Date(+practice.start + 60 * 60_000), new Date(+practice.end + 60 * 60_000), "CONFIRMED", "Existing workload visit")
    await chooseFirstTime(client, practice.id, practice.date)
    await main(page).getByRole("tab", { name: "Capacity" }).click()
    await main(page).locator('input[name="capacityMaxMinutes0"]').fill("30")
    await submitSettings("Save capacity rules")
    await expect.poll(() => practice.times(client)).toEqual([])
    await rejectSelectedTime(client)
    await page.goto(practice.settingsPath)
    await main(page).getByRole("tab", { name: "Capacity" }).click()
    await main(page).locator('input[name="capacityMaxMinutes0"]').clear()
    await submitSettings("Save capacity rules")
    await expect.poll(() => practice.times(client)).toContain(practice.start.toISOString())

    await chooseFirstTime(client, practice.id, practice.date)
    await page.goto(availabilityPath)
    await main(page).getByRole("tab", { name: "Overrides" }).click()
    await main(page).getByLabel("Date", { exact: true }).fill(practice.date)
    await main(page).getByRole("combobox").filter({ hasText: "Open interval" }).click()
    await page.getByRole("option", { name: "Closed", exact: true }).click()
    await submitSettings("Add override")
    await expect.poll(() => practice.times(client)).toEqual([])
    await rejectSelectedTime(client)
  }, () => contexts, practice.cleanup)
})

test("earlier visits still use the provider’s workload allowance", async ({ request }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  const id = `policy-red-${randomUUID()}`
  const owner = { id, name: "Policy RED", email: `${id}@example.invalid`, authSessionVersion: 0 }
  await prisma.user.create({ data: { ...owner, emailVerified: new Date(), legalAcceptances: {
    create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({ documentKey: key, documentVersion: version })),
  } } })
  try {
    await prisma.membershipSubscription.create({ data: { userId: id, stripeSubscriptionId: id, stripeCustomerId: id,
      membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3600000) } })
    const now = new Date()
    // Keep the earlier visit and the next two local hours away from midnight.
    const timezone = now.getUTCHours() >= 22 || now.getUTCHours() < 2 ? "America/Los_Angeles" : "UTC"
    const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", hourCycle: "h23" }).format(now))
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short" }).format(now)
    const bookableStart = new Date(now)
    bookableStart.setUTCHours(now.getUTCHours() + 1, 30, 0, 0)
    await prisma.practice.create({ data: { id, slug: id, name: "Policy RED studio", timezone,
      bookingPolicy: { create: { enabled: true, approvalMode: "AUTO_CONFIRM" } },
      memberships: { create: { userId: id, role: "OWNER" } },
      availabilityRules: { create: { therapistId: id, dayOfWeek: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday),
        timezone, startMinute: (h + 1) * 60, endMinute: (h + 2) * 60 } },
    } })
    const client = await prisma.practiceClient.create({ data: { practiceId: id, userId: id } })
    const service = await prisma.serviceType.create({ data: { practiceId: id, name: "Policy RED massage", durationMinutes: 30,
      variants: { create: { id, name: "Standard", durationMinutes: 30 } } } })
    const end = new Date(+now - 15 * 60_000)
    const startsAt = new Date(+end - 30 * 60_000)
    await prisma.calendarEvent.create({ data: { practiceId: id, ownerUserId: id, title: "Earlier visit", kind: "APPOINTMENT",
      visibility: "PRACTICE", timezone, startsAt, endsAt: end, status: "CONFIRMED", blocksAvailability: true,
      appointment: { create: { practiceId: id, therapistId: id, practiceClientId: client.id, serviceTypeId: service.id,
        serviceVariantId: id, startsAt, endsAt: end, status: "CONFIRMED", massageCapacityMinutes: 30 } } } })

    async function availableTimes() {
      const availability = await request.post(`/api/book/${id}/sequence-options`, {
        data: { primaryServiceVariantId: id, requestedPressureLevel: 3 },
      })
      expect(availability.ok()).toBeTruthy()
      const result = await availability.json() as { options: { startsAt: string }[] }
      return result.options.map(({ startsAt }) => startsAt)
    }

    expect(await availableTimes()).toContain(bookableStart.toISOString())
    await prisma.providerBookingPolicy.create({ data: { practiceId: id, providerUserId: id, dailyAppointmentLimit: 1 } })
    expect(await availableTimes()).not.toContain(bookableStart.toISOString())
  } finally {
    await prisma.practice.deleteMany({ where: { id } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: id } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: id } })
    await prisma.user.deleteMany({ where: { id } })
  }
})

test("public discovery is an owner opt-in and retains its source through the existing booking flow", async ({ page, browser, baseURL }, testInfo) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Practice discovery browser QA needs a base URL.")
  test.setTimeout(150_000)
  const practice = await bookingPolicyPractice(page, baseURL)
  const settings = `${practice.settingsPath}&tab=public-page`
  const studio = `Synthetic discovery studio ${practice.id}`
  const fixtureSearch = `/find-a-practice?${new URLSearchParams({ q: studio })}`
  const brandedPath = `/book/ohio/${practice.id}`
  const discoveryPath = `${brandedPath}?source=discovery`
  const selectedPath = `${brandedPath}?service=${practice.variantId}&source=discovery`
  const contexts: BrowserContext[] = []

  await withBrowserFixtureCleanup(async () => {
    const clientContext = await browser.newContext({
      ...(testInfo.project.name === "mobile-chromium" ? devices["Pixel 7"] : devices["Desktop Chrome"]),
      viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC",
    })
    contexts.push(clientContext)
    const client = await clientContext.newPage()
    const bookingLink = client.locator(`a[href="${discoveryPath}"]`)
    const listing = main(client).locator('section[aria-label="Bookable practices"] > *').filter({ has: bookingLink })
    await prisma.practice.update({ where: { id: practice.id }, data: {
      name: studio, publicBookingStateSlug: "ohio", publicBookingSlug: practice.id,
      bookingPolicy: { update: { requireClientAccount: true, staffVisibility: "HIDE_STAFF" } },
    } })
    await prisma.practiceMembership.create({ data: { practiceId: practice.id, userId: practice.returning.id, role: "STAFF" } })
    await prisma.serviceType.createMany({ data: [
      { practiceId: practice.id, name: "Private intake", durationMinutes: 30, clientVisible: false },
      { practiceId: practice.id, name: "Unstaffed consultation", durationMinutes: 30, eligibleProviderIds: [practice.newcomer.id] },
      { practiceId: practice.id, name: "Internal add-on", durationMinutes: 30, bookingRole: "ADD_ON" },
    ] })
    const excluded = await prisma.serviceType.findMany({ where: { practiceId: practice.id, name: { not: "Policy massage" } } })
    await prisma.serviceVariant.createMany({ data: excluded.map(({ id }) => ({
      serviceTypeId: id, name: "Excluded offer", durationMinutes: 30,
    })) })

    await client.goto("/")
    await client.getByRole("link", { name: "Find a practice" }).click()
    await expect(main(client).getByRole("heading", { name: "Find a practice" })).toBeVisible()
    await client.goto(fixtureSearch)
    await expect(bookingLink).toHaveCount(0)
    await installSignedInSessionCookie(clientContext, baseURL, practice.returning)
    await client.goto(settings)
    await expect(main(client).getByRole("button", { name: "List in discovery" })).toHaveCount(0)
    await clientContext.clearCookies()

    await page.goto(settings)
    await expect(main(page).getByText("Discovery is off.")).toBeVisible()
    await main(page).getByRole("button", { name: "List in discovery" }).click()
    await expect(main(page).getByText("Practice discovery enabled.", { exact: true })).toBeVisible()

    await client.goto(fixtureSearch)
    await expect(listing.getByRole("heading", { name: studio, exact: true })).toBeVisible()
    await expect(listing).not.toContainText(/Private intake|Unstaffed consultation|Internal add-on|Synthetic owner/)
    await main(client).getByLabel("Practice, location, or service").fill("Private intake")
    await main(client).getByRole("button", { name: "Search" }).click()
    await expect(client).toHaveURL((url) => url.searchParams.get("q") === "Private intake")
    await expect(bookingLink).toHaveCount(0)
    await main(client).getByLabel("Practice, location, or service").fill("policy MASSAGE")
    await main(client).getByRole("button", { name: "Search" }).click()
    const offer = listing.getByRole("link", { name: "Policy massage · Standard · 30 min", exact: true })
    await expect(offer).toHaveAttribute("href", selectedPath)
    await main(client).getByLabel("Practice, location, or service").fill("policy MASSAGE · Standard")
    await main(client).getByRole("button", { name: "Search" }).click()
    await expect(client).toHaveURL((url) => url.searchParams.get("q") === "policy MASSAGE · Standard")
    await expect(offer).toHaveAttribute("href", selectedPath)
    await offer.click()
    const signIn = main(client).getByRole("link", { name: "Sign in" })
    const callback = new URL((await signIn.getAttribute("href"))!, baseURL).searchParams.get("callbackUrl")
    expect(callback).toBe(selectedPath)

    await installSignedInSessionCookie(clientContext, baseURL, practice.newcomer)
    await client.goto(callback!)
    await expect(main(client).getByRole("heading", { name: studio })).toBeVisible()
    await chooseFirstTimeOnCurrentPage(client, practice.date)
    await main(client).getByRole("button", { name: "Book selected time" }).click()
    await expect(main(client).getByRole("heading", { name: "Appointment confirmed" })).toBeVisible()
    await main(client).getByRole("link", { name: "Manage booking" }).click()
    await expect(client).toHaveURL(/\/calendar\/my-bookings\?appointment=/)
    await expect(main(client).getByText(/Arrival.*10:00\sAM/)).toBeVisible()
    await expect(prisma.bookingGroup.findFirstOrThrow({ where: { practiceId: practice.id }, select: { entryChannel: true } }))
      .resolves.toEqual({ entryChannel: "DISCOVERY" })

    await page.goto(`/calendar?practice=${practice.id}&view=practice&date=${practice.date}`)
    await expect(main(page).locator(".fc-event").filter({ hasText: practice.newcomer.name })).toBeVisible()

    await page.goto(`/calendar/reports?practice=${practice.id}&from=${practice.date}&through=${practice.date}`)
    const discoverySource = main(page).locator("dl > div").filter({ has: page.getByText("Practice discovery", { exact: true }) })
    await expect(discoverySource.locator("dd")).toHaveText("1")

    await page.goto(settings)
    await main(page).getByRole("button", { name: "Remove from discovery" }).click()
    await expect(main(page).getByText("Practice removed from discovery.", { exact: true })).toBeVisible()
    await client.goto(fixtureSearch)
    await expect(bookingLink).toHaveCount(0)
    await client.goto(selectedPath)
    await expect(main(client).getByRole("heading", { name: studio })).toBeVisible()

    await main(page).getByRole("button", { name: "List in discovery" }).click()
    await expect(main(page).getByText("Practice discovery enabled.", { exact: true })).toBeVisible()
    await main(page).getByRole("button", { name: "Unpublish booking page" }).click()
    await expect(main(page).getByText("Booking page returned to draft.", { exact: true })).toBeVisible()
    await expect(main(page).getByText("Discovery is off.")).toBeVisible()
    await expect(main(page).getByRole("button", { name: "List in discovery" })).toBeDisabled()
    await client.goto(fixtureSearch)
    await expect(bookingLink).toHaveCount(0)
    await client.goto(selectedPath)
    await expect(main(client).getByRole("heading", { name: studio })).toHaveCount(0)
  }, () => contexts, practice.cleanup)
})

test("published social links carry the selected service and current booking terms through sign-in and reporting", async ({ page, browser, baseURL }, testInfo) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Social booking link Browser QA needs a base URL.")
  test.setTimeout(150_000)
  const practice = await bookingPolicyPractice(page, baseURL)
  const socialServiceId = `${practice.id}-social-service`
  const password = `synthetic-${randomUUID()}!`
  const settings = `${practice.settingsPath}&tab=public-page`
  const brandedPath = `/book/ohio/${practice.id}`
  const practicePath = `${brandedPath}?source=social`
  const servicePath = `${brandedPath}?service=${socialServiceId}&source=social`
  const copyName = "Copy social booking link"
  const destinationLabel = "Social link destination"
  const mobile = testInfo.project.name === "mobile-chromium"
  const device = {
    ...(mobile ? devices["Pixel 7"] : devices["Desktop Chrome"]),
    viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC",
  }
  let actorContext = page.context()

  // Switch identities in fresh contexts while keeping only one renderer active.
  async function switchActor() {
    await actorContext.close()
    actorContext = await browser.newContext(device)
    return actorContext.newPage()
  }

  async function openSocialDetails(card: Locator) {
    const disclosure = card.getByText("Social booking link", { exact: true })
    // Hydration and font loading can move the two adjacent disclosures on narrow screens.
    await expect(card.getByRole("button", { name: "Copy", exact: true })).toBeEnabled()
    await card.page().evaluate(() => document.fonts.ready.then(() => undefined))
    await disclosure.scrollIntoViewIfNeeded()
    await expect(disclosure).toBeInViewport({ ratio: 1 })
    if (mobile) await disclosure.tap()
    else await disclosure.click()
    await expect(card.getByLabel(destinationLabel)).toBeVisible()
  }

  await withBrowserFixtureCleanup(async () => {
    await prisma.practice.update({ where: { id: practice.id }, data: {
      publicBookingStateSlug: "ohio", publicBookingSlug: practice.id,
      bookingPolicy: { update: { requireClientAccount: true } },
      memberships: { create: { userId: practice.returning.id, role: "STAFF" } },
    } })
    const service = await prisma.serviceType.create({ data: {
      practiceId: practice.id, name: "Social massage", durationMinutes: 30, cancellationPolicy: "Original cancellation terms.",
      variants: { create: { id: socialServiceId, name: "Restorative session", durationMinutes: 30, priceCents: 7500 } },
    } })
    await prisma.serviceType.create({ data: {
      practiceId: practice.id, name: "Internal intake", durationMinutes: 30, clientVisible: false,
      variants: { create: { name: "Hidden intake offer", durationMinutes: 30 } },
    } })
    await prisma.serviceType.create({ data: {
      practiceId: practice.id, name: "Unstaffed consultation", durationMinutes: 30, eligibleProviderIds: [practice.newcomer.id],
      variants: { create: { name: "Ineligible consultation offer", durationMinutes: 30 } },
    } })
    await prisma.user.update({ where: { id: practice.newcomer.id }, data: {
      passwordCredential: { create: { passwordHash: await hashPassword(password) } },
    } })

    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL })
    await page.goto(settings)
    const card = main(page).getByRole("region", { name: "Public booking page", exact: true })
    await openSocialDetails(card)
    const destination = card.getByLabel(destinationLabel)
    const copy = card.getByRole("button", { name: copyName })
    await expect(destination.locator("option")).toHaveText([
      "Practice booking page", "Policy massage · Standard · 30 min", "Social massage · Restorative session · 30 min",
    ])
    await copy.click()
    await expect(card.getByRole("status")).toHaveText("Social booking link copied.")
    const copiedPracticeUrl = await page.evaluate(() => navigator.clipboard.readText())
    expect(copiedPracticeUrl).toBe(`${baseURL}${practicePath}`)
    await destination.selectOption({ label: "Social massage · Restorative session · 30 min" })
    await copy.click()
    await expect(card.getByRole("status")).toHaveText("Social booking link copied.")
    const copiedUrl = await page.evaluate(() => navigator.clipboard.readText())
    expect(copiedUrl).toBe(`${baseURL}${servicePath}`)

    const staff = await switchActor()
    await installSignedInSessionCookie(actorContext, baseURL, practice.returning)
    await actorContext.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL })
    await staff.goto(settings)
    const staffCard = main(staff).getByRole("region", { name: "Public booking page", exact: true })
    await openSocialDetails(staffCard)
    await staffCard.getByRole("button", { name: copyName }).click()
    await expect(staffCard.getByRole("status")).toHaveText("Social booking link copied.")
    expect(await staff.evaluate(() => navigator.clipboard.readText())).toBe(copiedPracticeUrl)
    await prisma.practiceMembership.updateMany({ where: { practiceId: practice.id, userId: practice.returning.id }, data: {
      calendarAccessOverride: { change: { allLocations: false, locationIds: [], unassigned: true } },
    } })
    await staff.reload()
    await expect(staffCard).toBeVisible()
    await expect(main(staff).getByText("Social booking link", { exact: true })).toHaveCount(0)
    const client = await switchActor()
    const signIn = main(client).getByRole("link", { name: "Sign in", exact: true })
    await client.goto(copiedPracticeUrl)
    await expect(signIn).toHaveAttribute("href", `/login?callbackUrl=${encodeURIComponent(practicePath)}`)

    await prisma.$transaction([
      prisma.bookingPolicy.update({ where: { practiceId: practice.id }, data: { approvalMode: "MANUAL" } }),
      prisma.serviceType.update({ where: { id: service.id }, data: { cancellationPolicy: "Give 24 hours’ notice." } }),
      prisma.therapistAvailabilityRule.updateMany({ where: { practiceId: practice.id }, data: { startMinute: 615 } }),
    ])
    await client.goto(copiedUrl)
    await expect(signIn).toHaveAttribute("href", `/login?callbackUrl=${encodeURIComponent(servicePath)}`)
    await signIn.click()
    const submit = client.getByRole("button", { name: "Sign in with email" })
    await expect.poll(() => submit.evaluate((node) =>
      Object.keys(node).some((property) => property.startsWith("__reactProps")),
    )).toBe(true)
    await client.getByLabel("Email", { exact: true }).fill(practice.newcomer.email)
    await client.getByLabel("Password", { exact: true }).fill(password)
    await submit.click()
    await expect(client).toHaveURL(copiedUrl)
    await expect(main(client).getByRole("button", { name: /Social massage/ })).toHaveAttribute("aria-pressed", "true")
    await showTimesOnCurrentPage(client, practice.date)
    await expect(main(client).getByRole("button", { name: /^10:00\sAM–10:30\sAM$/ })).toHaveCount(0)
    await main(client).getByRole("button", { name: /^10:15\sAM–10:45\sAM$/ }).click()
    await expect(main(client).getByText(/Social massage cancellation policy\. Give 24 hours’ notice\./)).toBeVisible()
    await main(client).getByRole("button", { name: "Request selected time" }).click()
    await expect(main(client).getByRole("heading", { name: "Appointment request sent" })).toBeVisible()
    await main(client).getByRole("link", { name: "Manage booking" }).click()
    await expect(client).toHaveURL(/\/calendar\/my-bookings\?appointment=/)
    await expect(main(client).getByText(/Arrival.*10:15\sAM/)).toBeVisible()
    await expect(prisma.bookingGroup.findFirstOrThrow({ where: { practiceId: practice.id }, select: { entryChannel: true } }))
      .resolves.toEqual({ entryChannel: "SOCIAL_LINK" })

    await prisma.serviceType.update({ where: { id: service.id }, data: { clientVisible: false } })
    await actorContext.clearCookies()
    await client.goto(copiedUrl)
    await expect(signIn).toHaveAttribute("href", `/login?callbackUrl=${encodeURIComponent(practicePath)}`)

    const owner = await switchActor()
    await installSignedInSessionCookie(actorContext, baseURL, practice.owner)
    await owner.goto(`/calendar/reports?practice=${practice.id}&from=${practice.date}&through=${practice.date}`)
    const socialSource = main(owner).locator("dl > div").filter({ has: owner.getByText("Social booking link", { exact: true }) })
    await expect(socialSource.locator("dd")).toHaveText("1")

    await owner.goto(settings)
    const latestShareCard = main(owner).getByRole("region", { name: "Public booking page", exact: true })
    await openSocialDetails(latestShareCard)
    await expect(latestShareCard.getByLabel(destinationLabel).locator("option"))
      .toHaveText(["Practice booking page", "Policy massage · Standard · 30 min"])
    await owner.getByRole("button", { name: "Unpublish booking page" }).click()
    await expect(main(owner).getByText("Booking page returned to draft.", { exact: true })).toBeVisible()
    await expect(main(owner).getByText("Social booking link", { exact: true })).toHaveCount(0)
    const visitor = await switchActor()
    await visitor.goto(copiedUrl)
    await expect(main(visitor).getByText("Online booking is temporarily unavailable", { exact: true })).toBeVisible()
  }, () => [actorContext], practice.cleanup)
})

async function submitPublicPageAction(button: Locator) {
  await expect.poll(() => button.evaluate((node) =>
    Object.keys(node.closest("form") ?? node).some((name) => name.startsWith("__reactProps")),
  )).toBe(true)
  if (test.info().project.use.hasTouch) await button.tap()
  else await button.click()
}

async function publishServiceAction(page: Page, settingsPath: string, service: string, action: "Book" | "Request" | "Call", phone?: string) {
  const controls = main(page).getByRole("form", { name: `Public action for ${service}`, exact: true })
  const choice = controls.getByRole("combobox", { name: "Public action", exact: true })
  await choice.selectOption({ label: action })
  if (phone !== undefined) await controls.getByLabel("Public phone number for Call").fill(phone)
  const [saved] = await Promise.all([
    page.waitForResponse((response) => response.url().includes(settingsPath) && response.request().method() === "POST"),
    submitPublicPageAction(controls.getByRole("button", { name: "Save public action" })),
  ])
  // Next can keep streaming the redirect after a successful POST. The visible
  // confirmation and the subsequent public route checks verify completion.
  expect(saved.ok()).toBeTruthy()
  await expect(main(page).getByText("Public service action saved.", { exact: true })).toBeVisible()
  await expect(choice.locator("option:checked")).toHaveText(action)
}

async function openServiceAction(page: Page, action: Locator) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await action.scrollIntoViewIfNeeded()
  await expect(action).toBeInViewport({ ratio: 1 })
  if (test.info().project.use.hasTouch) await action.tap()
  else await action.click()
}

function serviceActionAvailability(page: Page, practiceId: string, serviceId: string) {
  return page.request.post(`/api/book/${practiceId}/sequence-options`, {
    data: { primaryServiceVariantId: serviceId, requestedPressureLevel: 3 },
  })
}

async function expectOwnedActionAttribution(page: Page, baseURL: string, practice: Awaited<ReturnType<typeof bookingPolicyPractice>>) {
  await page.context().clearCookies()
  await installSignedInSessionCookie(page.context(), baseURL, practice.owner)
  await page.goto(`/calendar/reports?practice=${practice.id}&from=${practice.date}&through=${practice.date}`)
  const source = main(page).locator("dl > div").filter({ has: page.getByText("Practice booking action", { exact: true }) })
  await expect(source.locator("dd")).toHaveText("1")
}

test("published service actions let clients Book and show Call as a direct public contact", async ({ page, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Public service action Browser QA needs a base URL.")
  test.setTimeout(95_000)
  const practice = await bookingPolicyPractice(page, baseURL)
  const bookPath = `/book/${practice.id}`
  const settingsPath = `${practice.settingsPath}&tab=public-page`
  const callId = `${practice.id}-call`
  try {
    await prisma.serviceType.create({ data: {
      practiceId: practice.id, name: "Phone consultation", durationMinutes: 30,
      variants: { create: { id: callId, name: "Standard", durationMinutes: 30 } },
    } })
    await prisma.serviceType.create({ data: {
      practiceId: practice.id, name: "Private consultation", durationMinutes: 30, clientVisible: false,
      variants: { create: { name: "Standard", durationMinutes: 30 } },
    } })

    await page.goto(settingsPath)
    await expect(main(page).getByRole("form", { name: "Public action for Private consultation" })).toHaveCount(0)
    const bookSettings = main(page).getByRole("form", { name: "Public action for Policy massage" })
    await expect(bookSettings.getByRole("combobox", { name: "Public action", exact: true }).locator('option[value="REQUEST"]'))
      .toHaveAttribute("disabled", "")
    await publishServiceAction(page, settingsPath, "Policy massage", "Book")
    await publishServiceAction(page, settingsPath, "Phone consultation", "Call", "+1 (202) 555-0102")

    await page.context().clearCookies()
    await installSignedInSessionCookie(page.context(), baseURL, practice.newcomer)
    await page.goto(`${bookPath}?service=${callId}&source=owned-action`)
    await expect(main(page).getByRole("link", { name: "Call about Phone consultation" })).toHaveAttribute("href", "tel:+12025550102")
    await expect(main(page).getByRole("button", { name: /^(Choose time|Continue)$/ })).toHaveCount(0)
    expect((await serviceActionAvailability(page, practice.id, callId)).status()).toBe(400)
    const embed = await page.request.get(`/api/booking-embed/${practice.id}?service=${callId}`)
    expect(embed.ok()).toBeTruthy()
    expect(await embed.text()).not.toContain("Phone consultation")

    await page.goto(bookPath)
    const book = main(page).getByRole("link", { name: /Book Policy massage/ })
    await expect(book).toHaveAttribute("href", `${bookPath}?service=${practice.variantId}&source=owned-action`)
    await openServiceAction(page, book)
    await expect(page).toHaveURL(/source=owned-action$/)
    await expect(main(page).getByRole("button", { name: /Policy massage/ })).toHaveAttribute("aria-pressed", "true")
    await chooseFirstTimeOnCurrentPage(page, practice.date)
    await main(page).getByRole("button", { name: "Book selected time" }).click()
    await expect(page).toHaveURL(/booking=requested$/)
    await expect(main(page).getByRole("heading", { name: "Appointment confirmed" })).toBeVisible()
    await expectOwnedActionAttribution(page, baseURL, practice)
  } finally {
    await practice.cleanup()
  }
})

test("published service actions send Request through sign-in, current terms, and manual approval", async ({ page, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Public service action Browser QA needs a base URL.")
  test.setTimeout(95_000)
  const practice = await bookingPolicyPractice(page, baseURL)
  const bookPath = `/book/${practice.id}`
  const settingsPath = `${practice.settingsPath}&tab=public-page`
  const requestId = `${practice.id}-request`
  const requestPath = `${bookPath}?service=${requestId}&source=owned-action`
  const password = `synthetic-${randomUUID()}!`
  try {
    await prisma.bookingPolicy.update({ where: { practiceId: practice.id }, data: { approvalMode: "MANUAL", requireClientAccount: true } })
    const service = await prisma.serviceType.create({ data: {
      practiceId: practice.id, name: "Restorative massage", durationMinutes: 30, cancellationPolicy: "Original terms.",
      variants: { create: { id: requestId, name: "Standard", durationMinutes: 30, priceCents: 5800 } },
    } })
    await prisma.user.update({ where: { id: practice.newcomer.id }, data: {
      passwordCredential: { create: { passwordHash: await hashPassword(password) } },
    } })
    await page.goto(settingsPath)
    await publishServiceAction(page, settingsPath, "Restorative massage", "Request")

    await page.context().clearCookies()
    await page.goto(bookPath)
    const request = main(page).getByRole("link", { name: /Request Restorative massage/ })
    await expect(request).toHaveAttribute("href", requestPath)
    await openServiceAction(page, request)
    const signIn = main(page).getByRole("link", { name: "Sign in", exact: true })
    await expect(signIn).toHaveAttribute("href", `/login?callbackUrl=${encodeURIComponent(requestPath)}`)
    // These edits occur after the client follows the link and before the ordinary picker loads.
    await prisma.$transaction([
      prisma.serviceType.update({ where: { id: service.id }, data: { cancellationPolicy: "Give 24 hours’ notice." } }),
      prisma.therapistAvailabilityRule.updateMany({
        where: { practiceId: practice.id }, data: { startMinute: 645, endMinute: 720 },
      }),
    ])
    await signIn.click()
    const submit = page.getByRole("button", { name: "Sign in with email" })
    await expect.poll(() => submit.evaluate((node) =>
      Object.keys(node).some((property) => property.startsWith("__reactProps")),
    )).toBe(true)
    await page.getByLabel("Email", { exact: true }).fill(practice.newcomer.email)
    await page.getByLabel("Password", { exact: true }).fill(password)
    await submit.click()
    await expect(page).toHaveURL(`${baseURL}${requestPath}`)
    await expect(main(page).getByRole("button", { name: /Restorative massage/ })).toHaveAttribute("aria-pressed", "true")
    await showTimesOnCurrentPage(page, practice.date)
    await expect(main(page).getByRole("button", { name: /^10:00\sAM–10:30\sAM$/ })).toHaveCount(0)
    await main(page).getByRole("button", { name: /^10:45\sAM–11:15\sAM$/ }).click()
    await expect(main(page).getByText(/Restorative massage cancellation policy\. Give 24 hours’ notice\./)).toBeVisible()
    await main(page).getByRole("button", { name: "Request selected time" }).click()
    await expect(page).toHaveURL(/booking=requested$/)
    await expect(main(page).getByRole("heading", { name: "Appointment request sent" })).toBeVisible()
    await main(page).getByRole("link", { name: "Manage booking" }).click()
    await expect(main(page).getByText(/Arrival.*10:45\sAM/)).toBeVisible()

    await page.goto(requestPath)
    await showTimesOnCurrentPage(page, practice.date)
    await main(page).getByRole("button", { name: /^11:15\sAM–11:45\sAM$/ }).click()
    await prisma.bookingPolicy.update({ where: { practiceId: practice.id }, data: { approvalMode: "AUTO_CONFIRM" } })
    await main(page).getByRole("button", { name: "Request selected time" }).click()
    await expect(main(page).getByRole("button", { name: "Refresh times" })).toBeVisible()
    expect((await serviceActionAvailability(page, practice.id, requestId)).status()).toBe(400)
    await page.goto(requestPath)
    await expect(main(page).getByText("This service is currently unavailable for online booking.")).toBeVisible()
    await expect(main(page).getByRole("button", { name: /^(Choose time|Continue)$/ })).toHaveCount(0)
    await expect(prisma.bookingGroup.findMany({
      where: { practiceId: practice.id },
      select: { createdById: true, entryChannel: true, status: true },
    })).resolves.toEqual([{ createdById: practice.newcomer.id, entryChannel: "OWNED_ACTION", status: "REQUESTED" }])
  } finally {
    await practice.cleanup()
  }
})

test("published service actions can first publish, withdraw, and republish a Call-only page", async ({ page, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Public service action Browser QA needs a base URL.")
  test.setTimeout(65_000)
  const practice = await bookingPolicyPractice(page, baseURL, false)
  const bookPath = `/book/${practice.id}`
  const settingsPath = `${practice.settingsPath}&tab=public-page`
  const phoneHref = "tel:+12025550103"
  try {
    await prisma.bookingPolicy.update({ where: { practiceId: practice.id }, data: { enabled: false, requireClientAccount: true } })
    await page.goto(settingsPath)
    await submitPublicPageAction(main(page).getByRole("button", { name: "Save public page settings" }))
    await expect(main(page).getByText("Public page settings saved.", { exact: true })).toBeVisible()
    await publishServiceAction(page, settingsPath, "Policy massage", "Call", "+1 202 555 0103")
    const direct = await page.request.get(`${bookPath}?service=${practice.variantId}&source=owned-action`)
    expect(direct.ok()).toBeTruthy()
    expect(await direct.text()).not.toContain(phoneHref)

    await submitPublicPageAction(main(page).getByRole("button", { name: "Publish booking page", exact: true }))
    await expect(main(page).getByText("Booking page published.", { exact: true })).toBeVisible()
    await page.goto(bookPath)
    await expect(main(page).getByRole("link", { name: "Call about Policy massage" })).toHaveAttribute("href", phoneHref)

    await page.goto(settingsPath)
    await submitPublicPageAction(main(page).getByRole("button", { name: "Unpublish booking page" }))
    await expect(main(page).getByText("Booking page returned to draft.", { exact: true })).toBeVisible()
    await page.goto(bookPath)
    await expect(main(page).getByRole("link", { name: "Call about Policy massage" })).toHaveCount(0)

    await page.goto(settingsPath)
    await submitPublicPageAction(main(page).getByRole("button", { name: "Publish booking page", exact: true }))
    await expect(main(page).getByText("Booking page published.", { exact: true })).toBeVisible()
    expect((await serviceActionAvailability(page, practice.id, practice.variantId)).status()).toBe(400)
    await page.context().clearCookies()
    await page.goto(bookPath)
    await expect(main(page).getByRole("link", { name: "Call about Policy massage" })).toHaveAttribute("href", phoneHref)
    await expect(main(page).getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0)
    await expect(main(page).getByRole("button", { name: /^(Choose time|Continue)$/ })).toHaveCount(0)
  } finally {
    await practice.cleanup()
  }
})
