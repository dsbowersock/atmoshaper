import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("a guest finds a better window, manages it privately, and staff see the entry lifecycle", async ({ page, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an approved disposable Browser QA database.")
  if (!baseURL) throw new Error("Waitlist browser QA requires a base URL.")

  const run = randomUUID()
  const owner = { id: `waitlist-owner-${run}`, name: "Synthetic Waitlist Provider", email: `waitlist-owner-${run}@example.invalid`, authSessionVersion: 0 }
  const account = { id: `waitlist-client-${run}`, name: "Synthetic Waitlist Client", email: `waitlist-client-${run}@example.invalid`, authSessionVersion: 0 }
  const practiceId = `waitlist-${run}`
  const windowDate = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const staff = await browser.newContext({ viewport: page.viewportSize() })
  const client = await browser.newContext({ viewport: page.viewportSize() })

  try {
    await prisma.$transaction([
      ...[owner, account].map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
          documentKey: document.key, documentVersion: document.version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic Waitlist Studio", timezone: "UTC",
        publicLocationLabel: "Studio A",
        bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM", publicRosterConfigured: true } },
      } }),
      prisma.practiceMembership.create({ data: { practiceId, userId: owner.id, role: "OWNER" } }),
      prisma.providerBookingPolicy.create({ data: { practiceId, providerUserId: owner.id,
        displayLabel: owner.name, practitionerSlug: "synthetic-provider" } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
      } }),
      prisma.therapistAvailabilityRule.createMany({
        data: Array.from({ length: 7 }, (_, dayOfWeek) => ({
          practiceId, therapistId: owner.id, dayOfWeek, startMinute: 540, endMinute: 720, timezone: "UTC",
        })),
      }),
    ])
    const [service] = await Promise.all([
      prisma.serviceType.create({
        data: { practiceId, name: "Synthetic Massage", durationMinutes: 60,
          variants: { create: { name: "Restorative", durationMinutes: 60 } } },
        include: { variants: true },
      }),
      prisma.serviceType.create({ data: { practiceId, name: "Synthetic Stretch", bookingRole: "ADD_ON", durationMinutes: 15,
        variants: { create: { name: "15 minutes", durationMinutes: 15 } } } }),
    ])
    const practiceClient = await prisma.practiceClient.create({ data: { practiceId, userId: account.id } })
    const legacy = await prisma.bookingWaitlistEntry.create({ data: { practiceId, practiceClientId: practiceClient.id, createdById: account.id,
      primaryServiceVariantId: service.variants[0].id, preferredProviderId: owner.id, requestedPressureLevel: 2 } })
    const expired = await prisma.bookingWaitlistEntry.create({ data: { practiceId, practiceClientId: practiceClient.id, createdById: account.id,
      primaryServiceVariantId: service.variants[0].id, requestedPressureLevel: 4, expiresAt: new Date(0) } })

    await page.goto(`/book/${practiceId}`)
    const addOn = page.getByRole("button", { name: /Synthetic Stretch/ })
    await expect(async () => {
      if (await addOn.getAttribute("aria-pressed") !== "true") await addOn.click()
      await expect(addOn).toHaveAttribute("aria-pressed", "true", { timeout: 500 })
    }).toPass()
    await page.getByRole("button", { name: "Continue", exact: true }).click()
    await page.getByLabel("Name", { exact: true }).fill("Synthetic Guest")
    await page.getByLabel("Email", { exact: true }).fill(`waitlist-guest-${run}@example.invalid`)
    await page.getByLabel("Phone", { exact: true }).fill("555-0100")
    await page.getByRole("button", { name: "Choose time", exact: true }).click()
    const slot = page.getByRole("button", { name: /9:00 AM.*10:15 AM/ }).first()
    const today = page.getByRole("button", { name: "Today", exact: true })
    await today.click()
    if (!(await slot.isVisible())) await page.getByRole("button", { name: "Next available dates" }).click()
    await expect(slot).toBeVisible()
    await page.getByLabel("Window 1 starts").fill(`${windowDate}T14:00`)
    await page.getByLabel("Window 1 ends").fill(`${windowDate}T17:00`)
    await page.getByLabel("Waitlist provider").selectOption(owner.id)
    await page.getByLabel("Provider preference", { exact: true }).selectOption("REQUIRED")
    await page.getByLabel("Location preference").selectOption("PREFERRED")
    await page.getByRole("button", { name: "Join waitlist" }).click()

    await expect(page).toHaveURL(/\/appointment-waitlist\//)
    const guestLink = page.url()
    const managementCookies = (await page.context().cookies(guestLink)).filter(({ name }) => name.startsWith("atmo-waitlist-"))
    expect(managementCookies.map(({ httpOnly, path }) => ({ httpOnly, path }))).toEqual([
      { httpOnly: true, path: new URL(guestLink).pathname },
    ])
    await expect(page.getByText("Synthetic Massage · Restorative", { exact: true })).toBeVisible()
    await expect(page.getByText(/Synthetic Stretch · 15 minutes/)).toBeVisible()
    await expect(page.getByText("Required provider Synthetic Waitlist Provider")).toBeVisible()
    await expect(page.getByText("Preferred location Studio A")).toBeVisible()
    await page.reload()
    await expect(page.getByRole("button", { name: "Leave waitlist" })).toBeVisible()

    await installSignedInSessionCookie(client, baseURL, account)
    const clientPage = await client.newPage()
    await clientPage.goto(guestLink)
    await expect(clientPage.getByText("This waitlist entry is unavailable.")).toBeVisible()
    await clientPage.goto(`/appointment-waitlist/${expired.id}`)
    await expect(clientPage.getByText("Expired", { exact: true })).toBeVisible()
    await expect(clientPage.getByRole("button", { name: "Leave waitlist" })).toHaveCount(0)
    await clientPage.goto(`/appointment-waitlist/${legacy.id}`)
    await expect(clientPage.getByText("Active", { exact: true })).toBeVisible()
    await expect(clientPage.getByText("Preferred provider Synthetic Waitlist Provider")).toBeVisible()
    await clientPage.getByRole("button", { name: "Leave waitlist" }).click()
    await expect(clientPage.getByText("Left waitlist", { exact: true })).toBeVisible()

    await installSignedInSessionCookie(staff, baseURL, owner)
    const staffPage = await staff.newPage()
    await staffPage.goto(`/calendar/requests?practice=${practiceId}`)
    await expect(staffPage.getByText("Client: Synthetic Guest")).toBeVisible()
    await expect(staffPage.getByText("Requested windows (UTC)")).toBeVisible()
    await expect(staffPage.getByText("Required provider Synthetic Waitlist Provider")).toBeVisible()
    await expect(staffPage.getByText("Pressure preference: 4")).toHaveCount(0)
    await page.getByRole("button", { name: "Leave waitlist" }).click()
    await expect(page.getByText("Left waitlist", { exact: true })).toBeVisible()
    await staffPage.reload()
    await expect(staffPage.getByRole("main").getByText("No open waitlist entries.", { exact: true })).toBeVisible()
  } finally {
    await Promise.all([staff.close(), client.close()])
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, account.id] } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, account.id] } } })
  }
})
