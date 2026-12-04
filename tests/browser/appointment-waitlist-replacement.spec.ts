import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { guestClientBookingHref } from "../../lib/client-booking-access"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

for (const [actor, decision, mode] of [
  ["account", "Confirm", "first-come"], ["guest", "Confirm", "first-come"], ["guest", "Decline", "first-come"],
  ["account", "Confirm", "timed"], ["guest", "Confirm", "timed"], ["guest", "Decline", "timed"],
] as const) {
  test(decision === "Confirm" ? `a verified ${actor} can move to an exact ${mode} waitlist opening`
    : `a verified guest keeps the original when staff declines the ${mode} waitlist move`, async ({ page, browser, baseURL }) => {
    const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
    test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox, "Requires disposable PostgreSQL and loopback SMTP.")
    if (!baseURL || !mailbox || !process.env.AUTH_SECRET) throw new Error("The offer fixture needs a base URL, mailbox and synthetic auth secret.")
    test.setTimeout(150_000)

    const run = randomUUID()
    const practiceId = `offer-move-${run}`
    const [owner, recipient, cancellingUser] = ["owner", "recipient", "cancelling"].map((role) => ({
      id: `offer-move-${role}-${run}`, name: `Offer move ${role}`, email: `offer-move-${role}-${run}@example.invalid`,
      authSessionVersion: 0,
    }))
    const users = [owner, recipient, cancellingUser]
    const clientContext = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
    const claimant = await clientContext.newPage()
    const competing = await clientContext.newPage()
    const originalPage = await clientContext.newPage()
    const openingTime = new Date(Date.now() + 2 * 86_400_000)
    openingTime.setUTCHours(10, 0, 0, 0)
    const slotMinutes = 30
    const practiceName = "Synthetic waitlist move practice"
    const newVenueId = `new-location-${run}`
    const originalVenueId = `old-location-${run}`

    async function messages() {
      return (await readFile(mailbox!, "utf8")).trim().split("\n").filter(Boolean)
        .map((line) => JSON.parse(line) as { recipient: string; data: string })
        .filter((item) => item.recipient === recipient.email)
    }

    async function clickInteractive(locator: Locator) {
      await expect.poll(() => locator.evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactProps")))).toBe(true)
      await locator.click()
    }

    try {
      await prisma.$transaction([
        ...users.map((user) => prisma.user.create({ data: {
          ...user, emailVerified: new Date(),
          legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
            documentKey: key, documentVersion: version,
          })) },
        } })),
        prisma.practice.create({ data: {
          id: practiceId, slug: practiceId, name: practiceName, timezone: "UTC", publicLocationLabel: "New studio",
          bookingPolicy: { create: { approvalMode: "MANUAL", waitlistTimedOffers: mode === "timed", staffVisibility: "PUBLIC_LABELS" } },
          memberships: { create: { userId: owner.id, role: "OWNER" } },
          fixedLocations: { create: [[newVenueId, "New studio"], [originalVenueId, "Old studio"]].map(([id, name]) => ({
            id, name, timezone: "UTC", published: true,
            weeklyHours: [{ dayOfWeek: openingTime.getUTCDay(), startMinute: 9 * 60, endMinute: 18 * 60 }],
          })) },
          availabilityRules: { create: {
            therapistId: owner.id, dayOfWeek: openingTime.getUTCDay(), startMinute: 9 * 60, endMinute: 18 * 60, timezone: "UTC",
          } },
        } }),
        prisma.membershipSubscription.create({ data: {
          userId: owner.id, stripeSubscriptionId: `synthetic-move-sub-${run}`, stripeCustomerId: `synthetic-move-customer-${run}`,
          membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
        } }),
        prisma.userPreference.create({ data: { userId: owner.id, calendarPreferences: { showCancelledEvents: true } } }),
      ])
      const service = await prisma.serviceType.create({ data: {
        practiceId, name: "Synthetic massage", durationMinutes: slotMinutes, cancellationPolicy: "New cancellation terms.",
        variants: { create: { name: "Earlier session", durationMinutes: slotMinutes, priceCents: 7500 } },
      }, include: { variants: true } })
      const variantId = service.variants[0].id
      const originalVariant = await prisma.serviceVariant.create({
        data: { serviceTypeId: service.id, name: "Original session", durationMinutes: slotMinutes, priceCents: 5500 },
      })
      const [client, canceller, unrelated] = await Promise.all([
        prisma.practiceClient.create({ data: {
          practiceId, ...(actor === "account" && { userId: recipient.id }), email: recipient.email, displayName: recipient.name,
        } }),
        prisma.practiceClient.create({ data: { practiceId, userId: cancellingUser.id } }),
        prisma.practiceClient.create({ data: { practiceId, email: recipient.email, displayName: "Separate client" } }),
      ])

      async function book(practiceClientId: string, hour: number, label: string) {
        const startsAt = new Date(openingTime)
        startsAt.setUTCHours(hour, 0, 0, 0)
        const endsAt = new Date(+startsAt + slotMinutes * 60_000)
        const event = await prisma.calendarEvent.create({ data: {
          practiceId, ownerUserId: owner.id, title: label, startsAt, endsAt,
          kind: "APPOINTMENT", status: "CONFIRMED", timezone: "UTC", blocksAvailability: true,
        } })
        return prisma.appointment.create({ data: {
          practiceId, therapistId: owner.id, practiceClientId, eventId: event.id,
          serviceTypeId: service.id, serviceVariantId: hour === 10 ? variantId : originalVariant.id,
          startsAt, endsAt, status: "CONFIRMED", serviceName: label, servicePriceCents: 5500, serviceCurrency: "USD",
          fixedLocationId: hour === 10 ? newVenueId : originalVenueId,
          bookingLocation: hour === 10 ? "New studio" : "Old studio", bookingTimezone: "UTC", serviceCancellationPolicy: "Old cancellation terms.",
        } })
      }
      const [released, original, otherOriginal, earlier, staffManaged] = await Promise.all([
        book(canceller.id, 10, "Appointment released"),
        book(client.id, 13, "Original appointment"),
        book(unrelated.id, 14, "Unrelated original"),
        book(client.id, 9, "Previously scheduled earlier appointment"),
        book(client.id, 16, "Staff-managed appointment"),
      ])

      await prisma.appointment.update({
        where: { id: staffManaged.id }, data: { cardReserveOriginalStart: staffManaged.startsAt },
      })
      const guestLink = (appointment: typeof original) => new URL(
        guestClientBookingHref(appointment, appointment.endsAt, process.env.AUTH_SECRET!)!, baseURL,
      ).href
      const originalLink = actor === "account" ? `/calendar/my-bookings?appointment=${original.id}` : guestLink(original)
      async function originalStatus(status: string) {
        // A repeated hash-based guest link can be a same-document navigation.
        const target = new URL(originalLink, baseURL).href
        if (originalPage.url() === target) await originalPage.reload()
        else await originalPage.goto(target)
        const receipt = originalPage.locator("main:visible")
        await expect(receipt.getByText(status, { exact: true })).toBeVisible()
        await expect(receipt.getByText("Old cancellation terms.", { exact: true })).toBeVisible()
      }
      await prisma.bookingWaitlistEntry.create({ data: {
        practiceId, practiceClientId: client.id, primaryServiceVariantId: variantId, requestedPressureLevel: 3,
        preferredProviderId: owner.id, providerPreference: "REQUIRED",
        preferredLocationId: newVenueId, locationPreference: "REQUIRED",
        requestWindows: [{ startsAt: openingTime.toISOString(), endsAt: released.endsAt.toISOString() }],
        expiresAt: released.endsAt, requestTimeZone: "UTC",
      } })
      await installSignedInSessionCookie(page.context(), baseURL, cancellingUser)
      await page.goto(`/calendar/my-bookings?appointment=${released.id}`)
      await clickInteractive(page.getByRole("button", { name: "Cancel booking", exact: true }))
      await page.getByRole("button", { name: "Yes, cancel booking" }).click()
      await expect(page.getByText("Your booking was cancelled.")).toBeVisible()
      await expect.poll(async () => (await messages()).length, { timeout: 15_000 }).toBe(1)
      const openingLink = (await messages())[0].data.match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)?.[0]
      expect(openingLink).toBeTruthy()

      await page.goto(`${openingLink}?reschedule=${original.id}`)
      await expect(page.getByText("Old cancellation terms.")).toHaveCount(0)
      if (actor === "account") {
        await installSignedInSessionCookie(clientContext, baseURL, recipient)
        await claimant.goto(`${openingLink}?reschedule=${otherOriginal.id}`)
        await expect(claimant.getByText("This booking cannot be moved online")).toBeVisible()
        await claimant.goto(openingLink!)
        await expect(claimant.getByRole("link", { name: /Move Original appointment/ })).toBeVisible()
        await expect(claimant.getByRole("link", { name: /Previously scheduled earlier appointment|Staff-managed appointment/ })).toHaveCount(0)
      } else {
        if (mode === "timed") {
          await claimant.goto(`${openingLink}?reschedule=guest`)
          await expect(claimant.getByLabel("Original booking link")).toHaveCount(0)
          await clickInteractive(claimant.getByRole("button", { name: "Send verification code" }))
          await expect.poll(async () => (await messages()).length).toBe(2)
          const code = (await messages())[1].data.match(/\r?\n([A-Za-z0-9_-]{12})\r?\n/)?.[1]
          expect(code).toBeTruthy()
          await claimant.getByLabel("Verification code").fill(code!)
          await claimant.getByRole("button", { name: "Verify email" }).click()
        } else {
          await claimant.goto(openingLink!)
          await expect(claimant.getByRole("button", { name: "Send verification code" })).toHaveCount(0)
        }
        await expect(claimant.getByRole("link", { name: "Move an existing booking" })).toBeVisible()
        await claimant.getByRole("link", { name: "Move an existing booking" }).click()
        for (const unavailable of [earlier, otherOriginal, staffManaged]) {
          await claimant.getByLabel("Original booking link").fill(guestLink(unavailable))
          await clickInteractive(claimant.getByRole("button", { name: "Review replacement" }))
          await expect(claimant.getByText("This booking cannot be moved online")).toBeVisible()
          await expect(claimant.getByRole("button", { name: "Review replacement" })).toBeEnabled()
          await expect(claimant.getByText("Old cancellation terms.")).toHaveCount(0)
        }
      }
      await originalStatus("Confirmed by the practice")

      async function review(target: Page) {
        await target.goto(openingLink!)
        const move = target.getByRole("link", { name: actor === "account" ? /Move Original appointment/ : "Move an existing booking" })
        await clickInteractive(move)
        if (actor === "guest") {
          await target.getByLabel("Original booking link").fill(guestLink(original))
          await clickInteractive(target.getByRole("button", { name: "Review replacement" }))
        }
        await expect(target.locator("main:visible").getByText("Old cancellation terms.", { exact: true })).toBeVisible()
        await expect(target.getByText("New studio", { exact: true }).first()).toBeVisible()
        await expect(target.getByText(/Synthetic massage cancellation policy. New cancellation terms./)).toBeVisible()
        await expect(target.getByText(/\$75\.00/).first()).toBeVisible()
        await expect(target.getByText(/Arrival .*10:00 AM/)).toBeVisible()
        await expect(target.getByRole("button", { name: "Request replacement" })).toBeEnabled()
      }

      await Promise.all([review(claimant), review(competing)])
      const noticeId = new URL(openingLink!).pathname.split("/").at(-1)!
      const offer = await prisma.bookingWaitlistTimedOffer.findUnique({ where: { noticeId } })
      expect(Boolean(offer)).toBe(mode === "timed")
      const busy = offer ? null : await prisma.calendarEvent.create({ data: {
        practiceId, ownerUserId: owner.id, title: "Synthetic competing reservation",
        kind: "PERSONAL", status: "ACTIVE", blocksAvailability: true, timezone: "UTC",
        startsAt: openingTime, endsAt: released.endsAt,
      } })
      if (offer) await prisma.bookingWaitlistTimedOffer.update({ where: { noticeId }, data: { expiresAt: new Date(Date.now() - 60_000) } })
      await claimant.getByRole("button", { name: "Request replacement" }).click()
      await expect(claimant.getByText(/The selected appointment is no longer available/)).toBeVisible()
      await originalStatus("Confirmed by the practice")
      if (offer) await prisma.bookingWaitlistTimedOffer.update({ where: { noticeId }, data: { expiresAt: offer.expiresAt } })
      if (busy) await prisma.calendarEvent.delete({ where: { id: busy.id } })
      await review(claimant)
      await Promise.all([claimant, competing].map((target) => target.getByRole("button", { name: "Request replacement" }).click()))
      const receipts = [claimant, competing].map((target) => target.getByText("Replacement requested", { exact: true }))
      await expect.poll(async () => (await Promise.all(receipts.map((receipt) => receipt.isVisible()))).filter(Boolean).length).toBe(1)
      const winner = await receipts[0].isVisible() ? claimant : competing
      const loser = winner === claimant ? competing : claimant
      await expect(loser.getByText(/The selected appointment is no longer available/)).toBeVisible()
      await originalStatus("Confirmed by the practice")

      await installSignedInSessionCookie(page.context(), baseURL, owner)
      await page.goto(`/calendar/requests?practice=${practiceId}`)
      await clickInteractive(page.getByRole("button", { name: decision, exact: true }))
      await expect(page.getByText("No open appointment requests.")).toBeVisible()
      await originalStatus(decision === "Decline" ? "Confirmed by the practice" : "Cancelled")
      const visibleOpening = winner.locator("main:visible")
      await winner.goto(openingLink!)
      if (decision === "Confirm") {
        await expect(page.getByText("No open waitlist entries.", { exact: true })).toBeVisible()
        await expect(visibleOpening.getByText("Replacement confirmed", { exact: true })).toBeVisible()
        await visibleOpening.getByRole("link", { name: "Manage booking" }).click()
        await expect(visibleOpening.getByText("Confirmed by the practice", { exact: true })).toBeVisible()
        await expect(visibleOpening.getByText("New cancellation terms.", { exact: true })).toBeVisible()
        await page.goto(`/calendar?practice=${practiceId}&date=${openingTime.toISOString().slice(0, 10)}`)
        await expect(page.getByText("Cancelled", { exact: true }).first()).toBeVisible()
      } else {
        await expect(visibleOpening.getByText("Replacement no longer active", { exact: true })).toBeVisible()
      }
    } finally {
      await clientContext.close()
      await prisma.calendarEvent.deleteMany({ where: { practiceId } })
      await prisma.practice.deleteMany({ where: { id: practiceId } })
      const userIds = users.map(({ id }) => id)
      await prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } })
      await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
      await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    }
  })
}
