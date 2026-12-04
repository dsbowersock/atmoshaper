import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { calendarDateParts } from "../../lib/calendar-availability.js"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("staff review and save selected appointments while stale room conflicts stay reserved", async ({ page, baseURL, context, browser }, testInfo) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Appointment series Browser-QA needs a base URL.")
  test.setTimeout(150_000)

  const run = randomUUID()
  const practiceId = `series-${run}`
  const otherPracticeId = `series-private-${run}`
  const locationId = `venue-${run}`
  const owner = { id: `owner-${run}`, name: "Synthetic series provider", email: `owner-${run}@example.invalid`, authSessionVersion: 0 }
  const rival = { id: `rival-${run}`, name: "Synthetic rival provider", email: `rival-${run}@example.invalid`, authSessionVersion: 0 }
  const client = { id: `client-${run}`, name: "Synthetic appointment customer", email: `client-${run}@example.invalid` }
  const timezone = "America/Los_Angeles"
  const first = new Date(Date.now() + 2 * 86_400_000)
  first.setUTCHours(19, 0, 0, 0)
  const dates = [0, 7, 14, 21, 28].map((days) => new Date(+first + days * 86_400_000).toISOString().slice(0, 10))
  const dayOfWeek = first.getUTCDay()
  const roomId = `room-${run}`
  const finishId = `finish-${run}`
  const warmerId = `warmer-${run}`
  const startPoolId = `start-pool-${run}`
  const finishPoolId = `finish-pool-${run}`
  const variantId = `series-variant-${run}`
  const rivalVariantId = `rival-variant-${run}`
  const serviceName = "Series room move"

  async function occupyRoom(date: string) {
    const other = await context.newPage()
    try {
      await other.goto(`/calendar/new/appointment?practice=${practiceId}`)
      const therapist = other.getByLabel("Therapist")
      await therapist.click()
      await other.getByRole("option", { name: rival.name }).click()
      await other.getByLabel("Appointment location").selectOption(locationId)
      await other.getByLabel("Date and time").fill(`${date}T08:55`)
      const booking = other.waitForResponse((response) =>
        response.request().method() === "POST" && response.url().includes("/calendar/new/appointment"),
      )
      await other.getByRole("button", { name: "Create appointment", exact: true }).click()
      const response = await booking
      expect(response.headers()["x-action-redirect"]).toContain(`/calendar?practice=${practiceId}`)
    } finally {
      await other.close()
    }
  }

  async function publicStarts() {
    const response = await page.request.post(`/api/book/${practiceId}/sequence-options`, {
      data: { primaryServiceVariantId: rivalVariantId, fixedLocationId: locationId, requestedPressureLevel: 3 },
    })
    expect(response.ok()).toBe(true)
    const result = await response.json() as { options: { startsAt: string }[] }
    return result.options.map(({ startsAt }) => calendarDateParts(new Date(startsAt), timezone)).filter(({ date }) => date === dates[0])
  }

  try {
    await prisma.$transaction(async (tx) => {
      for (const user of [owner, rival, client]) await tx.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })
      await tx.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-series-sub-${run}`, stripeCustomerId: `synthetic-series-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } })
      await tx.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic series practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM", enabled: true, maxAdvanceDays: 35 } },
        memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: rival.id, role: "THERAPIST" }] },
        clients: { create: { userId: client.id, displayName: client.name } },
        availabilityRules: { create: [owner, rival].map(({ id }) => ({
          therapistId: id, dayOfWeek, startMinute: 900, endMinute: 1200, timezone: "UTC",
        })) },
        fixedLocations: { create: {
          id: locationId, name: "Pacific practice room", timezone, published: true,
          weeklyHours: [{ dayOfWeek, startMinute: 480, endMinute: 720 }],
        } },
      } })
      await tx.practice.create({ data: {
        id: otherPracticeId, slug: otherPracticeId, name: "Synthetic private practice", timezone: "UTC",
        calendarEvents: { create: {
          ownerUserId: owner.id, kind: "PERSONAL", title: "Private diary title",
          status: "CONFIRMED", startsAt: new Date(`${dates[1]}T16:00:00Z`), endsAt: new Date(`${dates[1]}T18:00:00Z`),
        } },
      } })
      await tx.calendarResource.createMany({ data: [
        { id: roomId, practiceId, name: "Starting treatment room" },
        { id: finishId, practiceId, name: "Finishing treatment room" },
        { id: warmerId, practiceId, name: "Named warmer" },
      ] })
      for (const [id, resourceId] of [[startPoolId, roomId], [finishPoolId, finishId]]) {
        await tx.calendarResourcePool.create({ data: { id, practiceId, name: id, nameKey: id, members: { create: { resourceId } } } })
      }
      await tx.serviceType.create({ data: {
        practiceId, name: serviceName, durationMinutes: 45, eligibleProviderIds: [owner.id],
        roomMove: { create: { firstPoolId: startPoolId, secondPoolId: finishPoolId, minutesAfterStart: 15, retainFirstRoom: false } },
        variants: { create: {
          id: variantId, name: "Standard", durationMinutes: 45, processingMinutes: 10, bufferBeforeMinutes: 5, bufferAfterMinutes: 5,
          priceCents: 7500, resourceRequirements: { create: { resourceId: warmerId } },
        } },
      } })
      await tx.serviceType.create({ data: {
        practiceId, name: "Rival room service", durationMinutes: 15, eligibleProviderIds: [rival.id],
        variants: { create: {
          id: rivalVariantId, name: "Standard", durationMinutes: 15,
          resourceRequirements: { create: { resourceId: roomId } },
        } },
      } })
    })
    await installSignedInSessionCookie(context, baseURL, owner)

    await page.goto(`/calendar/new/appointment?practice=${practiceId}`)
    await page.getByRole("button", { name: /Series room move - Standard/ }).click()
    await page.getByRole("button", { name: /Remove Rival room service/ }).click()
    await page.getByLabel("Appointment location").selectOption(locationId)
    await page.getByLabel("Date and time").fill(`${dates[0]}T09:00`)
    await page.getByLabel("Repeat appointment").selectOption("weekly")
    await page.getByLabel("Number of appointments").fill("5")
    const review = page.getByRole("button", { name: "Preview series", exact: true })
    const occurrence = (date: string) => page.getByRole("checkbox", { name: new RegExp(date) })
    const save = page.getByRole("button", { name: "Save selected appointments" })
    await review.click()
    await expect(occurrence(dates[1])).toBeDisabled()
    await expect(page.getByText("Private diary title")).toHaveCount(0)
    await expect(save).toBeDisabled()
    await occurrence(dates[0]).check()
    await occurrence(dates[3]).check()

    const startsBefore = await publicStarts()
    expect(startsBefore.some(({ minute }) => minute === 9 * 60)).toBe(true)
    await occupyRoom(dates[3])
    await save.click()
    await expect(page.getByRole("alert").filter({ hasText: /could not be saved/ })).toContainText(dates[3])
    expect(await publicStarts()).toEqual(startsBefore)

    await review.click()
    await expect(occurrence(dates[3])).toBeDisabled()
    await expect(occurrence(dates[0])).not.toBeChecked()
    await occurrence(dates[0]).check()
    await occurrence(dates[4]).check()

    const post = page.waitForRequest((request) => request.method() === "POST" && request.url().includes("/calendar/new/appointment"))
    await save.click()
    const original = await post
    await expect(page).toHaveURL(/\/calendar\/appointment-series\//)
    const seriesUrl = page.url()
    await expect(page.getByRole("heading", { name: "Appointment series" })).toBeVisible()
    const links = page.getByRole("link", { name: "View on Calendar", exact: true })
    await expect(links).toHaveCount(2)
    await expect(links.first()).toHaveAttribute("href", new RegExp(dates[0]))
    await expect(links.last()).toHaveAttribute("href", new RegExp(dates[4]))
    await expect(page.getByText(/9:00 AM.*9:45 AM/)).toHaveCount(2)

    // Replay the exact hydrated form request using the same signed-in session.
    const sent = await original.allHeaders()
    const replay = await page.request.post(original.url(), {
      headers: { "next-action": sent["next-action"], "content-type": sent["content-type"], "accept": sent.accept },
      data: original.postDataBuffer()!,
    })
    expect(replay.headers()["x-action-redirect"]).toContain(new URL(seriesUrl).pathname)
    await page.reload()
    await expect(links).toHaveCount(2)

    const startsAfter = await publicStarts()
    expect(startsAfter.some(({ minute }) => minute === 9 * 60)).toBe(false)
    expect(startsAfter.some(({ minute }) => minute === 9 * 60 + 15)).toBe(true)
    const isMobile = testInfo.project.name === "mobile-chromium"
    const guest = await browser.newContext({
      baseURL, viewport: page.viewportSize(), isMobile, hasTouch: isMobile, locale: "en-US", timezoneId: "UTC",
    })
    try {
      const publicPage = await guest.newPage()
      await publicPage.goto(`/book/${practiceId}`)
      await publicPage.getByRole("button", { name: /Rival room service/ }).click()
      await publicPage.getByRole("button", { name: "Continue", exact: true }).click()
      await publicPage.getByLabel("Name", { exact: true }).fill("Synthetic public visitor")
      await publicPage.getByLabel("Email", { exact: true }).fill(`guest-${run}@example.invalid`)
      await publicPage.getByLabel("Phone", { exact: true }).fill("202-555-0100")
      await publicPage.getByRole("button", { name: "Choose time", exact: true }).click()
      const column = publicPage.locator(`[data-public-booking-day="${dates[0]}"]`)
      if (!(await column.isVisible())) {
        await publicPage.getByRole("button", { name: "Choose availability date" }).click()
        await publicPage.locator(`[data-day="${dates[0]}"] button`).click()
      }
      const slots = publicPage.locator(`[data-public-booking-times="${dates[0]}"]`)
      await expect(slots.getByRole("button", { name: /^9:15\sAM–9:30\sAM$/ })).toBeVisible()
      await expect(slots.getByRole("button", { name: /^9:00\sAM–9:15\sAM$/ })).toHaveCount(0)
    } finally {
      await guest.close()
    }

    await links.first().click()
    await expect(page.getByRole("link", { name: "Appointment series" })).toBeVisible()
  } finally {
    await prisma.calendarEvent.deleteMany({ where: { practiceId: { in: [practiceId, otherPracticeId] } } })
    await prisma.practice.deleteMany({ where: { id: { in: [practiceId, otherPracticeId] } } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, rival.id, client.id] } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, rival.id, client.id] } } })
  }
})
