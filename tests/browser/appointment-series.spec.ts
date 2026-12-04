import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { calendarDateParts } from "../../lib/calendar-availability.js"
import { resolveClassLocalStart } from "../../lib/class-recurrence.js"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("staff create, move and cancel selected series occurrences with locked conflict and access checks", async ({ page, baseURL, context, browser }, testInfo) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Appointment series Browser-QA needs a base URL.")
  test.setTimeout(200_000)

  const run = randomUUID()
  const practiceId = `series-${run}`
  const otherPracticeId = `series-private-${run}`
  const locationId = `venue-${run}`
  const restrictedLocationId = `alternate-venue-${run}`
  const owner = { id: `owner-${run}`, name: "Synthetic series provider", email: `owner-${run}@example.invalid`, authSessionVersion: 0 }
  const rival = { id: `rival-${run}`, name: "Synthetic rival provider", email: `rival-${run}@example.invalid`, authSessionVersion: 0 }
  const client = { id: `client-${run}`, name: "Synthetic appointment customer", email: `client-${run}@example.invalid` }
  const staff = { id: `staff-${run}`, name: "Synthetic restricted scheduler", email: `staff-${run}@example.invalid`, authSessionVersion: 0 }
  const timezone = "America/Los_Angeles"
  const first = new Date(Date.now() + 2 * 86_400_000)
  first.setUTCHours(19, 0, 0, 0)
  const dates = Array.from({ length: 8 }, (_, index) => new Date(+first + index * 7 * 86_400_000).toISOString().slice(0, 10))
  const historicalDate = new Date(+first - 7 * 86_400_000).toISOString().slice(0, 10)
  const dayOfWeek = first.getUTCDay()
  const roomId = `room-${run}`
  const finishId = `finish-${run}`
  const warmerId = `warmer-${run}`
  const startPoolId = `start-pool-${run}`
  const finishPoolId = `finish-pool-${run}`
  const variantId = `series-variant-${run}`
  const rivalVariantId = `rival-variant-${run}`
  const serviceName = "Series room move"

  async function occupyRoom(date: string, time = "08:55") {
    const other = await context.newPage()
    try {
      await other.goto(`/calendar/new/appointment?practice=${practiceId}`)
      const therapist = other.getByLabel("Therapist")
      await therapist.click()
      await other.getByRole("option", { name: rival.name }).click()
      await other.getByLabel("Appointment location").selectOption(locationId)
      await other.getByLabel("Date and time").fill(`${date}T${time}`)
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
      for (const user of [owner, rival, client, staff]) await tx.user.create({ data: {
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
        memberships: { create: [
          { userId: owner.id, role: "OWNER" }, { userId: rival.id, role: "THERAPIST" },
          { userId: staff.id, role: "STAFF" },
        ] },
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
    await page.getByLabel("Number of appointments").fill("7")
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
    const selectedIndices = [0, 2, 4, 5, 6]
    for (const index of selectedIndices) await occurrence(dates[index]).check()

    const post = page.waitForRequest((request) => request.method() === "POST" && request.url().includes("/calendar/new/appointment"))
    await save.click()
    const original = await post
    await expect(page).toHaveURL(/\/calendar\/appointment-series\//)
    const seriesUrl = page.url()
    await expect(page.getByRole("heading", { name: "Appointment series" })).toBeVisible()
    const links = page.getByRole("link", { name: "View on Calendar", exact: true })
    await expect(links).toHaveCount(selectedIndices.length)
    await expect(links.first()).toHaveAttribute("href", new RegExp(dates[0]))
    await expect(links.last()).toHaveAttribute("href", new RegExp(dates[6]))
    await expect(page.getByText(/9:00 AM.*9:45 AM/)).toHaveCount(selectedIndices.length)

    // Replay the exact hydrated form request using the same signed-in session.
    const sent = await original.allHeaders()
    const replay = await page.request.post(original.url(), {
      headers: { "next-action": sent["next-action"], "content-type": sent["content-type"], "accept": sent.accept },
      data: original.postDataBuffer()!,
    })
    expect(replay.headers()["x-action-redirect"]).toContain(new URL(seriesUrl).pathname)
    await page.reload()
    await expect(links).toHaveCount(selectedIndices.length)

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
    await page.getByRole("button", { name: new RegExp(`Appointment (progress|details) for ${serviceName}`) }).first().click()
    const seriesLink = page.getByRole("dialog").getByRole("link", { name: "Appointment series" })
    await expect(seriesLink).toBeVisible()
    await seriesLink.click()

    // Seed historical and settled relationships that the staff form does not create.
    const ordered = await prisma.appointment.findMany({
      where: { practiceId, seriesId: { not: null } }, orderBy: { seriesPosition: "asc" },
    })
    const [checkout, prepared, settled, alternate, history] = ordered
    await prisma.$transaction(async (tx) => {
      await tx.practiceFixedLocation.create({ data: {
        id: restrictedLocationId, practiceId, name: "Restricted series location", timezone,
        weeklyHours: [{ dayOfWeek, startMinute: 480, endMinute: 720 }],
      } })
      await tx.appointment.update({ where: { id: alternate.id }, data: {
        fixedLocationId: restrictedLocationId, bookingLocation: "Restricted series location",
      } })
      const historyStart = resolveClassLocalStart(`${historicalDate}T09:00`, timezone)!
      const offset = +historyStart - +history.startsAt
      const historicalEvent = await tx.calendarEvent.findUniqueOrThrow({ where: { id: history.eventId }, include: { resourceBookings: true } })
      await tx.calendarEvent.update({ where: { id: history.eventId }, data: {
        status: "COMPLETED", blocksAvailability: false,
        startsAt: new Date(+historicalEvent.startsAt + offset), endsAt: new Date(+historicalEvent.endsAt + offset),
      } })
      await tx.appointment.update({ where: { id: history.id }, data: {
        status: "COMPLETED", startsAt: historyStart, endsAt: new Date(+history.endsAt + offset),
      } })
      for (const reservation of historicalEvent.resourceBookings) {
        await tx.calendarResourceBooking.update({ where: { id: reservation.id }, data: {
          startsAt: new Date(+reservation.startsAt + offset), endsAt: new Date(+reservation.endsAt + offset),
        } })
      }
      await tx.appointment.update({ where: { id: settled.id }, data: { cardReserveOriginalStart: settled.startsAt } })
      await tx.appointmentStripePayment.create({ data: {
        appointmentId: settled.id, merchantAccountId: `synthetic-series-merchant-${run}`, currency: "usd",
        amountCents: 7500, livemode: false, paymentIntentId: `pi_synthetic_series_${run}`, paidAt: new Date(),
      } })
      await tx.serviceVariant.update({ where: { id: variantId }, data: { priceCents: 9000 } })
    })

    const manage = (at: typeof page, date: string) => at.getByText(`Manage appointment on ${date}`, { exact: true })
    const formFor = (at: typeof page, date: string) => at.locator("details").filter({ has: manage(at, date) })
    const rowFor = (at: typeof page, date: string) => at.getByRole("listitem").filter({ hasText: date, has: at.getByRole("link", { name: "View on Calendar" }) })
    const restricted = await browser.newContext({ baseURL, viewport: page.viewportSize(), isMobile, hasTouch: isMobile })
    try {
      await installSignedInSessionCookie(restricted, baseURL, staff)
      const staffPage = await restricted.newPage()
      await staffPage.goto(seriesUrl)
      await manage(staffPage, dates[0]).click()
      const staffForm = formFor(staffPage, dates[0])
      await staffForm.getByLabel("Apply to").selectOption("series")
      await staffForm.getByLabel("New date and time", { exact: false }).fill(`${dates[0]}T09:15`)
      const venueOnly = { allLocations: false, locationIds: [locationId], unassigned: false }
      await prisma.practiceMembership.update({ where: { practiceId_userId: { practiceId, userId: staff.id } }, data: {
        calendarAccessOverride: { view: venueOnly, change: venueOnly },
      } })
      await staffForm.getByRole("button", { name: "Save change" }).click()
      await expect(staffPage.getByRole("alert").filter({ hasText: "permission to change every selected appointment" })).toBeVisible()
      await staffPage.reload()
      await expect(staffPage.getByText("Restricted series location")).toHaveCount(0)
      await manage(staffPage, dates[0]).click()
      await expect(formFor(staffPage, dates[0]).getByLabel("Apply to").locator("option")).toHaveText(["This appointment (1)"])
    } finally {
      await restricted.close()
    }

    async function move(at: typeof page, date: string, scope: string, target: string) {
      const form = formFor(at, date)
      if (!(await form.getByLabel("Apply to").isVisible())) await manage(at, date).click()
      await form.getByLabel("Apply to").selectOption(scope)
      await form.getByLabel("New date and time", { exact: false }).fill(target)
      await form.getByRole("button", { name: "Save change" }).click()
    }

    async function cancel(at: typeof page, date: string, scope: string) {
      const form = formFor(at, date)
      if (!(await form.getByLabel("Apply to").isVisible())) await manage(at, date).click()
      await form.getByLabel("Apply to").selectOption(scope)
      await form.getByRole("combobox", { name: "Change", exact: true }).selectOption("cancel")
      await form.getByRole("button", { name: /^Cancel appointments?$/ }).click()
    }

    await page.reload()
    const stale = await context.newPage()
    await stale.goto(seriesUrl)
    await manage(stale, dates[2]).click()
    await page.bringToFront()
    await move(page, dates[0], "one", `${dates[7]}T09:15`)
    await expect(rowFor(page, dates[7])).toContainText(/9:15 AM.*10:00 AM/)
    expect((await publicStarts()).some(({ minute }) => minute === 9 * 60)).toBe(true)
    await stale.bringToFront()
    await move(stale, dates[2], "series", `${dates[2]}T09:15`)
    await expect(stale.getByRole("alert").filter({ hasText: "selected appointments changed" })).toBeVisible()
    await stale.close()

    await occupyRoom(dates[4], "09:25")
    await move(page, dates[2], "following", `${dates[2]}T09:30`)
    await expect(page.getByRole("alert").filter({ hasText: /required room or resource/ })).toContainText(dates[4])
    await expect(rowFor(page, dates[2])).toContainText(/9:00 AM.*9:45 AM/)
    const busyStart = resolveClassLocalStart(`${dates[5]}T11:40`, timezone)!
    const busy = await prisma.calendarEvent.create({ data: {
      practiceId: otherPracticeId, ownerUserId: owner.id, kind: "PERSONAL", status: "CONFIRMED", title: "Another private commitment",
      startsAt: busyStart, endsAt: new Date(+busyStart + 20 * 60_000),
    } })
    await move(page, dates[2], "following", `${dates[2]}T10:50`)
    await expect(page.getByRole("alert").filter({ hasText: /calendar time is no longer available/ })).toContainText(dates[5])
    await expect(page.getByText(busy.title, { exact: true })).toHaveCount(0)
    await expect(rowFor(page, dates[4])).toContainText(/9:00 AM.*9:45 AM/)
    await move(page, dates[2], "following", `${dates[2]}T10:15`)
    await expect(rowFor(page, dates[4])).toContainText(/10:15 AM.*11:00 AM/)
    await expect(rowFor(page, dates[5])).toContainText(/10:15 AM.*11:00 AM/)
    await expect(rowFor(page, dates[7])).toContainText(/9:15 AM.*10:00 AM/)
    await expect(rowFor(page, historicalDate)).toContainText(/9:00 AM.*9:45 AM.*completed/i)

    await move(page, dates[2], "series", `${dates[2]}T10:30`)
    await expect(rowFor(page, dates[7])).toContainText(/9:30 AM.*10:15 AM/)
    await expect(rowFor(page, dates[4])).toContainText(/10:30 AM.*11:15 AM/)

    // The earlier move takes the later occurrence's old slot. Only the final slots should block the provider.
    await move(page, dates[4], "following", `${dates[5]}T10:30`)
    await expect(rowFor(page, dates[4])).toHaveCount(0)
    await expect(rowFor(page, dates[5])).toContainText(/10:30 AM.*11:15 AM.*confirmed/i)
    await expect(rowFor(page, dates[6])).toContainText(/10:30 AM.*11:15 AM.*confirmed/i)

    const stripeAttemptData = { returnUrl: "https://checkout.example.invalid/return", sellerName: "Synthetic Stripe seller" }
    const stripePaymentData = { merchantAccountId: `synthetic-series-merchant-${run}`, currency: "usd", amountCents: 7500, livemode: false }
    await prisma.appointmentStripePayment.create({ data: {
      ...stripePaymentData, appointmentId: checkout.id, attempts: { create: stripeAttemptData },
    } })
    const waitlistEntry = await prisma.bookingWaitlistEntry.create({ data: {
      practiceId, practiceClientId: checkout.practiceClientId, primaryServiceVariantId: variantId,
      requestedPressureLevel: 3, emailNotices: false,
    } })
    const stripeAttemptKey = { appointmentId_sequence: { appointmentId: checkout.id, sequence: 1 } }
    const affectedEventIds = ordered.slice(0, 4).map(({ eventId }) => eventId)
    async function cancellationEffects() {
      const appointments = await prisma.appointment.findMany({
        where: { eventId: { in: affectedEventIds } }, orderBy: { id: "asc" },
        select: {
          id: true, status: true, cardReserveCancelledAt: true, updatedAt: true,
          event: { select: {
            status: true, blocksAvailability: true, updatedAt: true, resourceBookings: { orderBy: { id: "asc" } },
          } },
        },
      })
      const [audits, notices, releases] = await Promise.all([
        prisma.calendarAuditLog.count({ where: { eventId: { in: affectedEventIds } } }),
        prisma.calendarNotificationIntent.count({ where: { eventId: { in: affectedEventIds } } }),
        prisma.bookingWaitlistCancellationRelease.count({ where: { practiceId } }),
      ])
      return { appointments, audits, notices, releases }
    }

    await test.step("a checkout claim committed while staff cancellation waits protects the whole series", async () => {
      // A synthetic checkout claims dispatch with the same lock order used by the payment service.
      const before = await cancellationEffects()
      const dispatched = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR NO KEY UPDATE`
        await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${checkout.id} FOR UPDATE`
        await cancel(page, dates[2], "series")
        await expect.poll(async () => {
          const [row] = await tx.$queryRaw<{ waiting: boolean }[]>`
            SELECT EXISTS (
              SELECT 1 FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
            ) AS waiting
          `
          return row.waiting
        }, { timeout: 8_000 }).toBe(true)
        return tx.appointmentStripeCheckoutAttempt.update({
          where: stripeAttemptKey, data: { dispatchStartedAt: new Date() },
        })
      }, { timeout: 15_000 })
      await expect(formFor(page, dates[2]).getByRole("alert")).toContainText("payment checkout is still unresolved")
      expect(await cancellationEffects()).toEqual(before)
      expect(await prisma.appointmentStripeCheckoutAttempt.findUniqueOrThrow({ where: stripeAttemptKey })).toEqual(dispatched)

      const pending = await prisma.appointmentStripeCheckoutAttempt.update({
        where: stripeAttemptKey, data: { state: "PENDING", sessionId: `cs_test_synthetic_series_${run}` },
      })
      await page.reload()
      await cancel(page, dates[2], "series")
      await expect(formFor(page, dates[2]).getByRole("alert")).toContainText("payment checkout is still unresolved")
      expect(await cancellationEffects()).toEqual(before)
      expect(await prisma.appointmentStripeCheckoutAttempt.findUniqueOrThrow({ where: stripeAttemptKey })).toEqual(pending)
    })
    const expired = await prisma.appointmentStripeCheckoutAttempt.update({ where: stripeAttemptKey, data: { state: "EXPIRED" } })

    const squareMerchant = await prisma.practiceSquareMerchant.create({ data: {
      practiceId, mode: "sandbox", applicationId: `synthetic-series-app-${run}`, merchantId: `synthetic-square-merchant-${run}`,
      locationId: `synthetic-square-location-${run}`, sellerName: "Synthetic Square seller",
    } })
    await prisma.appointment.update({ where: { id: alternate.id }, data: {
      originalSquareMerchantId: squareMerchant.id, originalMerchantPracticeId: practiceId, originalMerchantLabel: squareMerchant.sellerName,
    } })
    const unresolvedSquare = await prisma.appointmentSquarePayment.create({ data: {
      appointmentId: alternate.id, merchantRef: squareMerchant.id, merchantId: squareMerchant.merchantId!,
      locationId: squareMerchant.locationId!, mode: squareMerchant.mode, sellerName: squareMerchant.sellerName!,
      amountCents: 7500, currency: "USD", dispatchStartedAt: new Date(),
    } })
    await test.step("unresolved Square dispatch protects the whole series until cancellation is verified", async () => {
      await page.reload()
      const before = await cancellationEffects()
      await cancel(page, dates[2], "following")
      await expect(formFor(page, dates[2]).getByRole("alert")).toContainText("payment checkout is still unresolved")
      expect(await cancellationEffects()).toEqual(before)
      expect(await prisma.appointmentSquarePayment.findUniqueOrThrow({ where: { appointmentId: alternate.id } })).toEqual(unresolvedSquare)
    })
    const canceledSquare = await prisma.appointmentSquarePayment.update({
      where: { appointmentId: alternate.id }, data: { orderId: `synthetic-square-order-${run}`, orderCanceledAt: new Date() },
    })
    await prisma.bookingWaitlistEntry.update({ where: { id: waitlistEntry.id }, data: { status: "CANCELLED" } })
    await prisma.appointmentStripePayment.create({ data: {
      ...stripePaymentData, appointmentId: prepared.id, attempts: { create: stripeAttemptData },
    } })

    await cancel(page, dates[2], "one")
    await expect(rowFor(page, dates[2])).toContainText("cancelled")
    await expect(rowFor(page, dates[5])).toContainText("confirmed")
    expect(await prisma.appointmentStripeCheckoutAttempt.findUniqueOrThrow({
      where: { appointmentId_sequence: { appointmentId: prepared.id, sequence: 1 } },
    })).toMatchObject({ state: "VOIDED", dispatchStartedAt: null, sessionId: null })
    await cancel(page, dates[6], "following")
    await expect(rowFor(page, dates[6])).toContainText("cancelled")
    await expect(rowFor(page, dates[7])).toContainText("confirmed")
    await cancel(page, dates[7], "series")
    await expect(rowFor(page, dates[5])).toContainText("cancelled")
    await expect(rowFor(page, dates[7])).toContainText("cancelled")
    await expect(rowFor(page, historicalDate)).toContainText(/9:00 AM.*9:45 AM.*completed/i)
    expect(await prisma.appointmentStripeCheckoutAttempt.findUniqueOrThrow({ where: stripeAttemptKey })).toEqual(expired)
    expect(await prisma.appointmentSquarePayment.findUniqueOrThrow({ where: { appointmentId: alternate.id } })).toEqual(canceledSquare)
    expect(await prisma.appointment.findUniqueOrThrow({ where: { id: alternate.id } })).toMatchObject({
      status: "CANCELLED", originalSquareMerchantId: squareMerchant.id, originalMerchantPracticeId: practiceId,
      originalMerchantLabel: squareMerchant.sellerName,
    })

    const final = await prisma.appointment.findUniqueOrThrow({ where: { id: settled.id }, include: {
      stripePayment: true, serviceItems: true, event: { include: { resourceBookings: true, notificationIntents: true } },
    } })
    expect(final).toMatchObject({
      status: "CANCELLED", servicePriceCents: 7500, seriesPosition: 5, cardReserveOriginalStart: settled.startsAt,
      stripePayment: { appointmentId: settled.id, amountCents: 7500, livemode: false, paymentIntentId: `pi_synthetic_series_${run}` },
      serviceItems: [{ servicePriceCents: 7500 }], event: { blocksAvailability: false, resourceBookings: [] },
    })
    expect(final.cardReserveFeeRevokedAt).toBeInstanceOf(Date)
    expect(final.cardReserveCancelledAt).toBeInstanceOf(Date)
    expect(final.event.notificationIntents.map(({ action }) => action)).toEqual(expect.arrayContaining([
      "calendar.event.reschedule", "calendar.appointment.cancel",
    ]))
  } finally {
    await prisma.appointmentStripeCheckoutAttempt.deleteMany({ where: { payment: { appointment: { practiceId } } } })
    await prisma.appointmentStripePayment.deleteMany({ where: { appointment: { practiceId } } })
    await prisma.appointmentSquarePayment.deleteMany({ where: { appointment: { practiceId } } })
    await prisma.calendarEvent.deleteMany({ where: { practiceId: { in: [practiceId, otherPracticeId] } } })
    await prisma.practiceSquareMerchant.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: { in: [practiceId, otherPracticeId] } } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, rival.id, client.id, staff.id] } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, rival.id, client.id, staff.id] } } })
  }
})
