import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test"
import { hashPassword } from "../../lib/auth-security.js"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

for (const [actor, verifyNotice] of [["guest", false], ["account", false], ["guest", true], ["account", true]] as const) {
  const scenario = actor === "guest" ? "a guest reviews changed terms and moves to a confirmed replacement"
    : "failed replacements preserve an account booking and staff approval completes the move"
  test(scenario + (verifyNotice ? " and sends the exact waitlist opening" : ""), async ({ page, context, browser, baseURL }) => {
    test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
    const mailbox = verifyNotice ? process.env.ATMO_WAITLIST_QA_MAILBOX : undefined
    test.skip(verifyNotice && !mailbox, "Requires the disposable loopback waitlist mailbox.")
    if (!baseURL) throw new Error("Booking reschedule browser QA needs a base URL.")
    test.setTimeout(120_000)

    const run = randomUUID()
    const owner = { id: `operator-${run}`, name: "Synthetic provider", email: `operator-${run}@example.invalid`, authSessionVersion: 0 }
    const provider = { id: `provider-${run}`, name: "Replacement provider", email: `provider-${run}@example.invalid`, authSessionVersion: 0 }
    const buyer = { id: `buyer-${run}`, name: "Synthetic buyer", email: `buyer-${run}@example.invalid`, authSessionVersion: 0 }
    const buyerPassword = `synthetic-password-${run}!`
    const practiceId = `move-${run}`
    const serviceId = `service-${run}`
    const variantId = `variant-${run}`
    const start = new Date()
    start.setUTCDate(start.getUTCDate() + 2)
    start.setUTCHours(9, 0, 0, 0)
    const date = start.toISOString().slice(0, 10)
    const resources: BrowserContext[] = []
    await withBrowserFixtureCleanup(async () => {
      const anonymous = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
      resources.push(anonymous)
      const client = await anonymous.newPage()
      const clientMain = client.getByRole("main")
      const staffMain = page.getByRole("main")
      const bookingDetails = clientMain.getByRole("list").filter({ hasText: /Arrival /, visible: true })
      const originalTime = /^9:00\sAM–9:30\sAM$/
      const replacementTime = /^10:00\sAM–10:30\sAM$/

      // The visible server-rendered form can precede its interactive React state.
      async function waitForReactHydration(locator: Locator) {
        await expect.poll(() => locator.evaluate((node) =>
          Object.keys(node).some((property) => property.startsWith("__reactProps")),
        )).toBe(true)
      }

      async function clickInteractive(button: Locator) {
        await waitForReactHydration(button)
        await button.click()
      }

      async function showTimes(target: Page, enterGuestDetails = false) {
        await clickInteractive(target.getByRole("button", { name: /Synthetic session/ }))
        await target.getByRole("button", { name: "Continue", exact: true }).click()
        if (enterGuestDetails) {
          await target.getByLabel("Name", { exact: true }).fill("Synthetic booking guest")
          await target.getByLabel("Email", { exact: true }).fill(`guest-${run}@example.invalid`)
          await target.getByLabel("Phone", { exact: true }).fill("202-555-0100")
        }
        await target.getByRole("button", { name: "Choose time", exact: true }).click()
        const day = target.locator(`[data-public-booking-day="${date}"]`)
        const datePicker = target.getByRole("button", { name: "Choose availability date" })
        await expect(datePicker).toBeVisible()
        if (!(await day.isVisible())) {
          await datePicker.click()
          await target.locator(`[role="gridcell"][data-day="${date}"] button`).click()
        }
        await expect(day).toBeVisible()
      }

      await prisma.$transaction([
        ...[owner, provider, buyer].map((identity) => prisma.user.create({ data: { ...identity, emailVerified: new Date(),
          legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
            documentKey: document.key, documentVersion: document.version,
          })) },
        } })),
        prisma.practice.create({ data: {
          id: practiceId, slug: practiceId, name: "Synthetic reschedule practice", timezone: "UTC",
          publicLocationLabel: "Original studio",
          bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM", staffVisibility: "PUBLIC_LABELS" } },
          memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: provider.id, role: "THERAPIST" }] },
          availabilityRules: { create: [
            { therapistId: owner.id, dayOfWeek: start.getUTCDay(), startMinute: 9 * 60, endMinute: 9 * 60 + 30, timezone: "UTC" },
            { therapistId: provider.id, dayOfWeek: start.getUTCDay(), startMinute: 10 * 60, endMinute: 12 * 60, timezone: "UTC" },
          ] },
        } }),
        prisma.serviceType.create({ data: {
          id: serviceId, practiceId, name: "Synthetic massage", durationMinutes: 30,
          cancellationPolicy: "Old cancellation terms.",
          variants: { create: { id: variantId, name: "Synthetic session", durationMinutes: 30, priceCents: 5500 } },
        } }),
        prisma.serviceType.create({ data: {
          practiceId, name: "Synthetic add-on", durationMinutes: 15, bookingRole: "ADD_ON",
          variants: { create: { name: "Extra time", durationMinutes: 15, priceCents: 2000 } },
        } }),
        prisma.userPreference.create({ data: { userId: owner.id, calendarPreferences: { showCancelledEvents: true } } }),
        prisma.membershipSubscription.create({ data: {
          userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
          membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
        } }),
      ])
      if (mailbox) {
        const waiter = await prisma.practiceClient.create({ data: { practiceId, userId: owner.id } })
        const end = new Date(+start + 30 * 60_000)
        await prisma.bookingWaitlistEntry.create({ data: {
          practiceId, practiceClientId: waiter.id, createdById: owner.id, primaryServiceVariantId: variantId,
          requestedPressureLevel: 3, preferredProviderId: owner.id, providerPreference: "REQUIRED",
          requestWindows: [{ startsAt: start.toISOString(), endsAt: end.toISOString() }], expiresAt: end, requestTimeZone: "UTC",
        } })
      }
      async function openingMessages() {
        if (!mailbox) return []
        const contents = await readFile(mailbox, "utf8").catch((error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return ""
          throw error
        })
        return contents.trim().split("\n").filter(Boolean)
          .map((line) => JSON.parse(line) as { recipient: string; data: string })
          .filter((message) => message.recipient === owner.email && message.data.includes("/appointment-waitlist/openings/"))
      }
      if (actor === "account") {
        await prisma.user.update({ where: { id: buyer.id }, data: {
          passwordCredential: { create: { passwordHash: await hashPassword(buyerPassword) } },
        } })
      }
      await installSignedInSessionCookie(context, baseURL, owner)
      if (actor === "account") await installSignedInSessionCookie(anonymous, baseURL, buyer)
      await client.goto(`/book/${practiceId}`)
      await expect(client.getByRole("button", { name: /Synthetic session.*\$55\.00/ })).toBeVisible()
      await showTimes(client, actor === "guest")
      await client.getByRole("button", { name: originalTime }).first().click()
      await client.getByRole("button", { name: "Book selected time" }).click()
      await client.getByRole("link", { name: "Manage booking" }).click()
      await expect(client).toHaveURL(actor === "guest" ? /\/book\/manage\/guest#/ : /\/calendar\/my-bookings\?appointment=/)
      await expect(bookingDetails.getByText("Old cancellation terms.", { exact: true })).toBeVisible()
      const originalUrl = client.url()

      await prisma.$transaction([
        prisma.practice.update({ where: { id: practiceId }, data: { publicLocationLabel: "Replacement studio" } }),
        prisma.serviceType.update({ where: { id: serviceId }, data: { cancellationPolicy: "New cancellation terms." } }),
        prisma.serviceVariant.update({ where: { id: variantId }, data: { priceCents: 7500 } }),
      ])

      if (actor === "account") {
        const replacementLink = await client.getByRole("link", { name: "Reschedule booking" }).getAttribute("href")
        const appointmentId = new URL(originalUrl).searchParams.get("appointment")
        if (!replacementLink || !appointmentId) throw new Error("The account booking needs a replacement link.")
        const bookingPath = `/book/${practiceId}`
        const callback = `${bookingPath}?service=${variantId}&reschedule=${appointmentId}`
        const entry = `${replacementLink}&service=${variantId}&callbackUrl=https%3A%2F%2Fexample.invalid#unused`
        const signIn = client.getByRole("link", { name: "Sign in", exact: true })
        const register = client.getByRole("link", { name: "Create free account", exact: true })

        async function expectAccountCallbacks(destination: string) {
          await expect(signIn).toHaveAttribute("href", `/login?callbackUrl=${encodeURIComponent(destination)}`)
          await expect(register).toHaveAttribute("href", `/register?callbackUrl=${encodeURIComponent(destination)}`)
        }

        await prisma.bookingPolicy.update({ where: { practiceId }, data: { requireClientAccount: true } })
        await installSignedInSessionCookie(anonymous, baseURL, buyer, -60)
        await client.goto(replacementLink)
        await expectAccountCallbacks(`${bookingPath}?reschedule=${appointmentId}`)
        await client.goto(entry)
        await expectAccountCallbacks(callback)
        await client.goto(`${bookingPath}?reschedule=guest#synthetic-guest-capability`)
        await expect(clientMain.getByText("This replacement cannot be booked online", { exact: true })).toBeVisible()
        await expect(register).toHaveCount(0)

        await prisma.bookingPolicy.update({ where: { practiceId }, data: { requireClientAccount: false } })
        await prisma.providerBookingPolicy.createMany({ data: [owner.id, provider.id].map((providerUserId) => ({
          practiceId, providerUserId, requireClientAccount: true,
        })) })
        await anonymous.clearCookies()
        await client.goto(`${bookingPath}?reschedule=${"a".repeat(81)}`)
        await expectAccountCallbacks(bookingPath)
        await client.goto(`${bookingPath}?reschedule=guest#synthetic-guest-capability`)
        await expectAccountCallbacks(bookingPath)
        await client.goto(entry)
        await expectAccountCallbacks(callback)

        await page.goto(callback)
        await expect(staffMain.getByText("This booking cannot be moved online", { exact: true })).toBeVisible()

        await register.click()
        const signInInstead = client.getByRole("link", { name: "Sign in instead" })
        await expect(signInInstead).toHaveAttribute("href", `/login?callbackUrl=${encodeURIComponent(callback)}`)
        await signInInstead.click()
        const emailSubmit = client.getByRole("button", { name: "Sign in with email" })
        await waitForReactHydration(emailSubmit)
        await client.getByLabel("Email", { exact: true }).fill(buyer.email)
        await client.getByLabel("Password", { exact: true }).fill(buyerPassword)
        await emailSubmit.click()
        await expect(client).toHaveURL(new URL(callback, baseURL).href)
      }

      async function selectReplacementTime(withAddOn = false) {
        await expect(client.getByRole("button", { name: /Synthetic session.*\$75\.00/ })).toBeVisible()
        if (withAddOn) await client.getByRole("button", { name: /Synthetic add-on.*Extra time/ }).click()
        await showTimes(client)
        const interval = withAddOn ? /^10:00\sAM–10:45\sAM$/ : replacementTime
        await client.getByRole("button", { name: interval }).first().click()
        await expect(clientMain.getByText("Replacement studio", { exact: true })).toBeVisible()
        await expect(clientMain.getByText("Replacement provider", { exact: true })).toHaveCount(withAddOn ? 2 : 1)
        await expect(clientMain.getByText(/Synthetic massage cancellation policy. New cancellation terms./)).toBeVisible()
      }

      async function selectReplacement(withAddOn = false) {
        await client.evaluate(() => document.fonts.ready.then(() => undefined))
        await clickInteractive(client.getByRole("link", { name: "Reschedule booking" }))
        await expect(client).toHaveURL(/\?reschedule=/)
        await selectReplacementTime(withAddOn)
      }

      if (actor === "account") await selectReplacementTime()
      else await selectReplacement()
      if (actor === "account") {
        // Another client takes the selected time after this review opened.
        const conflictStart = new Date(+start + 60 * 60_000)
        const block = await prisma.calendarEvent.create({ data: {
          practiceId, ownerUserId: provider.id, kind: "PERSONAL", title: "Synthetic conflict",
          startsAt: conflictStart, endsAt: new Date(+conflictStart + 30 * 60_000),
          status: "CONFIRMED", timezone: "UTC", visibility: "PRACTICE", blocksAvailability: true,
        } })
        await client.getByRole("button", { name: "Confirm replacement" }).click()
        await expect(clientMain.getByText(/The selected appointment is no longer available/)).toBeVisible()
        await client.goto(originalUrl)
        await expect(bookingDetails.getByText("Confirmed by the practice", { exact: true })).toBeVisible()
        await expect(bookingDetails.getByText("Old cancellation terms.")).toBeVisible()
        await prisma.calendarEvent.delete({ where: { id: block.id } })
        await prisma.bookingPolicy.update({ where: { practiceId }, data: { approvalMode: "MANUAL" } })

        const requests = `/calendar/requests?practice=${practiceId}`
        const moveRequest = async () => {
          await selectReplacement(true)
          await client.getByRole("button", { name: "Request replacement" }).click()
          await expect(client.getByRole("heading", { name: "Replacement requested" })).toBeVisible()
          await client.getByRole("link", { name: "Manage booking" }).click()
          await expect(bookingDetails.getByText("Awaiting approval or booking setup", { exact: true })).toHaveCount(2)
          const replacementUrl = client.url()
          await client.goto(originalUrl)
          await expect(bookingDetails.getByText("Confirmed by the practice", { exact: true })).toBeVisible()
          await page.goto(requests)
          return replacementUrl
        }

        const declinedUrl = await moveRequest()
        await clickInteractive(page.getByRole("button", { name: "Decline", exact: true }))
        await expect(staffMain.getByText("No open appointment requests.")).toBeVisible()
        await client.goto(declinedUrl)
        await expect(bookingDetails.getByText("Cancelled", { exact: true })).toHaveCount(2)
        await client.goto(originalUrl)
        await expect(bookingDetails.getByText("Confirmed by the practice", { exact: true })).toBeVisible()
        await expect(bookingDetails.getByText("Old cancellation terms.")).toBeVisible()
        const approvedUrl = await moveRequest()
        if (verifyNotice) {
          const original = await prisma.appointment.findFirstOrThrow({ where: { practiceId, startsAt: start }, select: { eventId: true } })
          expect(await prisma.bookingWaitlistCancellationRelease.count({ where: {
            practiceId, reservations: { array_contains: [{ id: original.eventId }] },
          } })).toBe(0)
          expect(await openingMessages()).toHaveLength(0)
        }
        await clickInteractive(page.getByRole("button", { name: "Confirm", exact: true }))
        await expect(staffMain.getByText("No open appointment requests.")).toBeVisible()
        await client.goto(approvedUrl)
      } else {
        await client.getByRole("button", { name: "Confirm replacement" }).click()
        await client.getByRole("link", { name: "Manage booking" }).click()
      }
      await expect(bookingDetails.getByText("Confirmed by the practice", { exact: true })).toHaveCount(actor === "guest" ? 1 : 2)
      await expect(bookingDetails.getByText("New cancellation terms.")).toBeVisible()
      await expect(bookingDetails.getByText(/Arrival.*10:00/)).toBeVisible()

      await client.goto(originalUrl)
      await expect(bookingDetails.getByText("Cancelled", { exact: true })).toBeVisible()
      await expect(bookingDetails.getByText("Old cancellation terms.")).toBeVisible()
      await page.goto(`/calendar?practice=${practiceId}&date=${date}`)
      await expect(staffMain.getByText("Cancelled", { exact: true }).first()).toBeVisible()

      await client.goto(`/book/${practiceId}`)
      await showTimes(client, actor === "guest")
      await expect(client.getByRole("button", { name: originalTime }).first()).toBeVisible()
      if (mailbox) {
        await expect.poll(async () => (await openingMessages()).length, { timeout: 10_000 }).toBe(1)
        const link = (await openingMessages())[0].data.match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)?.[0]
        expect(link).toBeTruthy()
        await page.goto(link!)
        const opening = page.locator("main:visible")
        await expect(opening.getByText(/Arrival .*9:00 AM/)).toBeVisible()
        await expect(opening.getByRole("button", { name: actor === "guest" ? "Book selected time" : "Request selected time" })).toBeEnabled()
      }
    }, () => resources, async () => {
      await prisma.calendarEvent.deleteMany({ where: { practiceId } })
      await prisma.practice.deleteMany({ where: { id: practiceId } })
      const userIds = [owner.id, provider.id, buyer.id]
      await prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } })
      await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
      await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    })
  })
}
