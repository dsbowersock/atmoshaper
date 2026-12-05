import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type Route } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("selected Outlook busy time blocks booking and generic appointment sync stays on the chosen calendar", async ({ baseURL, browser, context, page }) => {
  const tracePath = process.env.ATMO_OUTLOOK_FIXTURE_TRACE
  test.skip(!tracePath || !isBrowserQaDatabaseTargetAuthorized(), "Requires the authorized local Outlook fixture.")
  if (!baseURL || !tracePath) throw new Error("Missing local Outlook fixture.")
  test.setTimeout(145_000)
  const run = randomUUID()
  const owner = { id: `outlook-owner-${run}`, name: "Synthetic Outlook provider", email: `owner-${run}@example.invalid`, authSessionVersion: 0 }
  const other = { id: `other-owner-${run}`, name: "Synthetic unrelated provider", email: `other-${run}@example.invalid`, authSessionVersion: 0 }
  const practiceId = `outlook-${run}`
  const variantId = `variant-${run}`
  const start = new Date(Date.now() + 2 * 86_400_000)
  start.setUTCHours(15, 0, 0, 0)
  const date = start.toISOString().slice(0, 10)
  const guest = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC",
    isMobile: test.info().project.use.isMobile, hasTouch: test.info().project.use.hasTouch })
  const buyer = await guest.newPage()
  const trace = async () => (await readFile(tracePath, "utf8")).trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
  const traceBefore = (await trace()).length

  try {
    for (const user of [owner, other]) {
      await prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
        membershipSubscriptions: { create: {
          stripeSubscriptionId: `fixture-subscription-${user.id}`, stripeCustomerId: `fixture-customer-${user.id}`,
          membershipLevel: "PRACTICE", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
        } },
      } })
    }
    const unrelated = await prisma.calendarConnection.create({ data: {
      userId: other.id, provider: "OUTLOOK", providerAccountId: "other-fixture-account", encryptedRefreshToken: "opaque-fixture",
    } })
    await prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Synthetic Outlook practice", timezone: "UTC",
      memberships: { create: { userId: owner.id, role: "OWNER" } },
      bookingPolicy: { create: { enabled: true, approvalMode: "AUTO_CONFIRM" } },
      availabilityRules: { create: { therapistId: owner.id, dayOfWeek: start.getUTCDay(), startMinute: 900, endMinute: 960, timezone: "UTC" } },
      serviceTypes: { create: { name: "Synthetic booking service", durationMinutes: 30,
        variants: { create: { id: variantId, name: "Synthetic service option", durationMinutes: 30 } },
      } },
    } })
    await installSignedInSessionCookie(context, baseURL, owner)
    await context.route("https://login.microsoftonline.com/**", (route) => route.abort())
    // Exercise the local consent endpoint and replay its redirect with a
    // synthetic authorization code without sending Chromium to Microsoft.
    await context.route(`${baseURL}/api/calendar/outlook/connect*`, async (route) => {
      const response = await route.fetch({ maxRedirects: 0 })
      const provider = new URL(response.headers().location)
      expect(provider.origin).toBe("https://login.microsoftonline.com")
      expect(provider.pathname).toBe("/common/oauth2/v2.0/authorize")
      expect(provider.searchParams.get("code_challenge_method")).toBe("S256")
      const callback = new URL(provider.searchParams.get("redirect_uri")!)
      expect(callback.origin).toBe(new URL(baseURL).origin)
      callback.searchParams.set("state", provider.searchParams.get("state")!)
      callback.searchParams.set("code", provider.searchParams.get("code_challenge")!)
      await route.fulfill({ response, status: 302, headers: { ...response.headers(), location: callback.href } })
    })
    await page.goto("/calendar/sync")
    const consent = page.getByRole("link", { name: "Connect Outlook Calendar" })
    await expect(consent).toHaveAttribute("href", "/api/calendar/outlook/connect")
    // Chromium's emulated mobile viewport can drop a tap during shell layout.
    // Follow the rendered href directly on mobile so the whole callback still runs.
    if (test.info().project.use.isMobile) {
      const href = await consent.getAttribute("href")
      if (!href) throw new Error("The Outlook consent link is missing.")
      await page.goto(href)
    } else {
      await consent.click()
    }
    await expect(page).toHaveURL(/\/calendar\/sync\?outlook=connected$/, { timeout: 15_000 })
    await expect(page.getByRole("status").filter({ hasText: "Outlook Calendar is connected." })).toBeVisible()
    const connection = await prisma.calendarConnection.findFirstOrThrow({ where: { userId: owner.id, provider: "OUTLOOK" } })
    expect(connection.encryptedRefreshToken).not.toContain("fixture-refresh")

    const outlook = page.getByRole("main")
    await outlook.getByRole("checkbox", { name: "Synthetic personal calendar", exact: true }).check()
    const targets = outlook.getByRole("combobox", { name: /^Calendar for appointment exports\b/ })
    await expect(targets.locator("option")).toHaveCount(2)
    await targets.selectOption({ label: "Synthetic export calendar" })
    await page.getByRole("button", { name: "Save Outlook settings" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Outlook settings saved." })).toBeVisible()
    // Force only the synthetic token into its refresh window and verify its rotation.
    await prisma.calendarConnection.update({ where: { id: connection.id }, data: { accessTokenExpiresAt: new Date(0) } })
    await page.getByRole("button", { name: "Sync Outlook" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Outlook Calendar is up to date." })).toBeVisible()
    expect((await prisma.calendarConnection.findUniqueOrThrow({ where: { id: connection.id } })).encryptedRefreshToken)
      .not.toBe(connection.encryptedRefreshToken)

    await page.goto(`/calendar?practice=${practiceId}&date=${date}`)
    await expect(page.getByText("Outlook busy", { exact: true }).first()).toBeVisible()
    await expect(page.getByText("Synthetic private Outlook title")).toHaveCount(0)
    const blocks = await prisma.externalCalendarBusyBlock.findMany({ where: { connectionId: connection.id } })
    expect(blocks).toHaveLength(1)
    expect(JSON.stringify(blocks)).not.toMatch(/Synthetic private Outlook|synthetic-attendee/)

    await buyer.goto(`/book/${practiceId}`)
    const contactName = buyer.getByLabel("Name", { exact: true })
    await expect(async () => {
      if (!(await contactName.isVisible())) {
        await buyer.getByRole("button", { name: "Continue", exact: true }).dispatchEvent("click")
      }
      await expect(contactName).toBeVisible({ timeout: 1_000 })
    }).toPass({ timeout: 12_000 })
    await contactName.fill("Synthetic private customer")
    await buyer.getByLabel("Email", { exact: true }).fill(`buyer-${run}@example.invalid`)
    await buyer.getByLabel("Phone", { exact: true }).fill("202-555-0100")
    await buyer.getByRole("button", { name: "Choose time", exact: true }).click()
    const dayColumn = buyer.locator(`[data-public-booking-day="${date}"]`)
    const datePicker = buyer.getByRole("button", { name: "Choose availability date" })
    await expect(datePicker).toBeVisible()
    if (!(await dayColumn.isVisible())) {
      await datePicker.click()
      await buyer.locator(`[role="gridcell"][data-day="${date}"] button`).click()
    }
    const dayTimes = buyer.locator(`[data-public-booking-times="${date}"]`)
    const adjacent = dayTimes.getByRole("button", { name: /^3:30\sPM–4:00\sPM$/ })
    await expect(adjacent).toBeVisible()
    await expect(dayTimes.getByRole("button", { name: /^3:00\sPM–3:30\sPM$/ })).toHaveCount(0)
    await adjacent.click()
    await buyer.getByRole("button", { name: "Book selected time" }).click()
    await expect(buyer.getByRole("status").filter({ hasText: "Appointment confirmed" })).toBeVisible()

    await page.goto("/calendar/sync")
    await page.getByRole("button", { name: "Sync Outlook" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Some appointment exports need another sync." })).toBeVisible()
    await page.getByRole("button", { name: "Sync Outlook" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Outlook Calendar is up to date." })).toBeVisible()
    const firstExports = (await trace()).slice(traceBefore).filter(({ method }) => ["POST", "PATCH"].includes(method))
    expect(firstExports.map(({ method }) => method)).toEqual(["POST", "PATCH"])
    expect(firstExports[0].body.subject).toBe("AtmoShaper appointment")
    expect(JSON.stringify(firstExports)).not.toContain("Synthetic private customer")

    await buyer.getByRole("link", { name: "Manage booking" }).click()
    await expect(buyer).toHaveURL(/\/book\/manage\/guest#/)
    await buyer.getByRole("button", { name: "Cancel booking", exact: true }).click()
    await buyer.getByRole("button", { name: "Yes, cancel booking" }).click()
    await expect(buyer.getByText("Your booking was cancelled.")).toBeVisible()
    // The same status is visible from the prior sync until this server action returns.
    await Promise.all([
      page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/calendar/sync"),
      page.getByRole("button", { name: "Sync Outlook" }).click(),
    ])
    await expect(page.getByRole("status").filter({ hasText: "Outlook Calendar is up to date." })).toBeVisible()
    await expect.poll(async () => (await trace()).slice(traceBefore)
      .filter(({ method }) => method === "DELETE").map(({ pathname }) => pathname))
      .toEqual([firstExports[1].pathname])

    const disconnect = page.getByRole("button", { name: "Disconnect Outlook Calendar" })
    const syncRoute = "**/calendar/sync**"
    const forgeDisconnect = async (route: Route) => {
      if (route.request().method() !== "POST") return route.continue()
      const body = route.request().postData()
      if (!body?.includes(connection.id)) throw new Error("The disconnect request did not contain the owned connection ID.")
      return route.continue({ postData: body.replace(connection.id, unrelated.id) })
    }
    // Change the submitted connection ID after React has serialized the form.
    await page.route(syncRoute, forgeDisconnect)
    await disconnect.click()
    await expect(page.getByRole("status").filter({ hasText: "That Outlook Calendar connection could not be disconnected." })).toBeVisible()
    await page.unroute(syncRoute, forgeDisconnect)
    expect((await prisma.calendarConnection.findUniqueOrThrow({ where: { id: unrelated.id } })).status).toBe("ACTIVE")

    const remoteCalls = (await trace()).length
    await page.reload()
    await disconnect.click()
    await expect(page.getByRole("status").filter({ hasText: "Outlook Calendar was disconnected." })).toBeVisible()
    expect((await trace()).length).toBe(remoteCalls)
    expect(await prisma.externalCalendarBusyBlock.count({ where: { connectionId: connection.id } })).toBe(0)
    expect((await prisma.calendarConnection.findUniqueOrThrow({ where: { id: connection.id } })).encryptedRefreshToken).toBe("")
    await page.goto(`/calendar?practice=${practiceId}&date=${date}`)
    await expect(page.getByText("Outlook busy", { exact: true })).toHaveCount(0)
  } finally {
    await guest.close()
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, other.id] } } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, other.id] } } })
  }
})
