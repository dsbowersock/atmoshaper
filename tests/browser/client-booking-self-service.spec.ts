import { randomUUID } from "node:crypto"
import { expect, test, type Page, type Route } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { createClientBookingToken } from "../../lib/client-booking-access"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("booking self-service protects access, releases Calendar capacity, and rebooks at the current price", async ({ page, context, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Booking self-service browser QA needs a base URL.")
  test.setTimeout(120_000)

  const run = randomUUID()
  const owner = { id: `operator-${run}`, name: "Synthetic operator", email: `operator-${run}@example.invalid`, authSessionVersion: 0 }
  const buyer = { id: `client-${run}`, name: "Synthetic client", email: `client-${run}@example.invalid`, authSessionVersion: 0 }
  const practiceId = `self-service-${run}`
  const serviceTypeId = `service-${run}`
  const followupId = `followup-${run}`
  const roomId = `room-${run}`
  const bookedDate = new Date()
  bookedDate.setUTCDate(bookedDate.getUTCDate() + 1)
  bookedDate.setUTCHours(9, 0, 0, 0)
  const pastStart = new Date(+bookedDate - 2 * 24 * 60 * 60_000)
  const pastEnd = new Date(+pastStart + 30 * 60_000)
  const anonymous = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })
  const account = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" })

  try {
    await prisma.$transaction([
      ...[owner, buyer].map((identity) => prisma.user.create({ data: {
        ...identity, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
          documentKey: document.key, documentVersion: document.version,
        })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic self-service practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM" } },
        memberships: { create: { userId: owner.id, role: "OWNER" } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: bookedDate.getUTCDay(), startMinute: 9 * 60,
          endMinute: 12 * 60, timezone: "UTC" } },
      } }),
      prisma.calendarResource.create({ data: { id: roomId, practiceId, name: "Synthetic room" } }),
      prisma.serviceType.create({ data: {
        id: serviceTypeId, practiceId, name: "Synthetic massage", durationMinutes: 30, cancellationPolicy: "Please contact the practice about changes.",
        variants: { create: [
          { name: "Introductory massage", durationMinutes: 30, priceCents: 5500, sortOrder: 0,
            resourceRequirements: { create: { resource: { connect: { id: roomId } } } } },
          { id: followupId, name: "Follow-up massage", durationMinutes: 30, priceCents: 9500, sortOrder: 1 },
        ] },
      } }),
      prisma.userPreference.create({ data: { userId: owner.id, calendarPreferences: { showCancelledEvents: true } } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * 60_000),
      } }),
    ])
    const practiceClient = await prisma.practiceClient.create({ data: { practiceId, userId: buyer.id } })
    const pastEvent = await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: owner.id, kind: "APPOINTMENT", title: "Past synthetic massage", startsAt: pastStart, endsAt: pastEnd,
      status: "COMPLETED", timezone: "UTC", visibility: "PRACTICE", blocksAvailability: false,
    } })
    await prisma.appointment.create({ data: {
      practiceId, therapistId: owner.id, practiceClientId: practiceClient.id, eventId: pastEvent.id, serviceTypeId, serviceVariantId: followupId,
      startsAt: pastStart, endsAt: pastEnd, status: "COMPLETED", serviceName: "Past synthetic massage", servicePriceCents: 6500,
      serviceCancellationPolicy: "Policy for the previous visit.",
    } })
    const upcomingStart = new Date(+bookedDate + 2 * 60 * 60_000)
    const upcomingEnd = new Date(+upcomingStart + 30 * 60_000)
    const upcomingEvent = await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: owner.id, kind: "APPOINTMENT", title: "Upcoming synthetic massage",
      startsAt: upcomingStart, endsAt: upcomingEnd, status: "CONFIRMED", timezone: "UTC",
      visibility: "PRACTICE", blocksAvailability: true,
    } })
    const upcoming = await prisma.appointment.create({ data: {
      practiceId, therapistId: owner.id, practiceClientId: practiceClient.id, eventId: upcomingEvent.id,
      serviceTypeId, serviceVariantId: followupId, startsAt: upcomingStart, endsAt: upcomingEnd,
      status: "CONFIRMED", serviceName: "Upcoming synthetic massage",
    } })
    await installSignedInSessionCookie(context, baseURL, owner)
    await installSignedInSessionCookie(account, baseURL, buyer)
    const guest = await anonymous.newPage()
    const buyerPage = await account.newPage()
    const bookingDate = bookedDate.toISOString().slice(0, 10)
    const calendarPath = `/calendar?practice=${practiceId}&date=${bookingDate}`
    const bookingPath = `/book/${practiceId}`
    const appointmentTime = /^9:00\sAM–9:30\sAM$/

    async function openBookingTimes(target: Page, email: string) {
      await target.goto(bookingPath)
      await target.getByRole("button", { name: /Introductory massage/ }).click()
      await target.getByRole("button", { name: "Continue", exact: true }).click()
      await target.getByLabel("Name", { exact: true }).fill("Synthetic booking guest")
      await target.getByLabel("Email", { exact: true }).fill(email)
      await target.getByLabel("Phone", { exact: true }).fill("202-555-0100")
      await target.getByRole("button", { name: "Choose time", exact: true }).click()
      const day = target.locator(`[data-public-booking-day="${bookingDate}"]`)
      const next = target.getByRole("button", { name: "Next available dates" })
      await expect(next).toBeVisible()
      for (let index = 0; index < 7 && !(await day.isVisible()); index += 1) await next.click()
      await expect(day).toBeVisible()
    }

    await openBookingTimes(guest, `guest-${run}@example.invalid`)
    await guest.getByRole("button", { name: appointmentTime }).click()
    await expect(guest.getByText(/Please contact the practice about changes/)).toBeVisible()
    await guest.getByRole("button", { name: "Book selected time" }).click()
    const manage = guest.getByRole("link", { name: "Manage booking" })
    await expect(manage).toBeVisible()
    await prisma.serviceType.update({
      where: { id: serviceTypeId }, data: { cancellationPolicy: "Policy for future bookings." },
    })
    const href = await manage.getAttribute("href")
    expect(href).toMatch(/^\/book\/manage\/guest#/)
    await manage.click()
    await expect(guest.getByText(/Online cancellation deadline/)).toBeVisible()
    await expect(guest.getByText("Please contact the practice about changes.")).toBeVisible()
    const managementAction = async (route: Route) => {
      if (route.request().method() === "POST") await route.abort("failed")
      else await route.continue()
    }
    await guest.route("**/book/manage/guest", managementAction)
    await guest.getByRole("button", { name: "Confirm attendance" }).click()
    await expect(guest.getByText("This booking action could not be completed. Try again.")).toBeVisible()
    await guest.unroute("**/book/manage/guest", managementAction)
    await guest.getByRole("button", { name: "Confirm attendance" }).click()
    await expect(guest.getByText("Your confirmation was saved.")).toBeVisible()

    await page.goto(calendarPath)
    await expect(page.getByText("Client confirmed attendance")).toBeVisible()

    const guestBooking = await prisma.appointment.findFirstOrThrow({ where: { practiceId, startsAt: bookedDate } })
    await buyerPage.goto(`/calendar/my-bookings?appointment=${guestBooking.id}`)
    await expect(buyerPage.getByText("This booking is unavailable")).toBeVisible()
    const expired = createClientBookingToken(guestBooking, new Date(Date.now() - 1), process.env.AUTH_SECRET ?? "")
    await guest.evaluate((token) => { window.location.hash = token }, expired)
    await expect(guest.getByText("This booking link is unavailable")).toBeVisible()
    await expect(guest.getByRole("button", { name: "Cancel booking", exact: true })).toHaveCount(0)
    await guest.goBack()
    await expect(guest.getByText("You confirmed you’ll attend.")).toBeVisible()
    await expect(guest.getByText("Your confirmation was saved.")).toHaveCount(0)

    await guest.getByRole("button", { name: "Cancel booking", exact: true }).click()
    await guest.getByRole("button", { name: "Yes, cancel booking" }).click()
    await expect(guest.getByText("Your booking was cancelled.")).toBeVisible()
    await page.reload()
    await expect(page.getByText("Cancelled", { exact: true })).toBeVisible()
    await expect(page.getByText("Client confirmed attendance")).toHaveCount(0)
    await openBookingTimes(guest, `another-${run}@example.invalid`)
    await expect(guest.getByRole("button", { name: appointmentTime })).toBeVisible()

    await buyerPage.goto("/calendar/my-bookings")
    await buyerPage.getByRole("link", { name: /Past synthetic massage/ }).click()
    await expect(buyerPage.getByText("Policy for the previous visit.")).toBeVisible()
    await buyerPage.getByRole("link", { name: "Book again" }).click()
    await expect(buyerPage.getByRole("button", { name: /Follow-up massage.*\$95\.00/ })).toHaveAttribute("aria-pressed", "true")
    await expect(buyerPage.getByRole("button", { name: "Book selected time" })).toHaveCount(0)

    await buyerPage.goto(`/calendar/my-bookings?appointment=${upcoming.id}`)
    await buyerPage.getByRole("button", { name: "Confirm attendance" }).click()
    await expect(buyerPage.getByText("Your confirmation was saved.")).toBeVisible()
    await expect(buyerPage.getByText("You confirmed you’ll attend.")).toBeVisible()
    await prisma.appointment.update({
      where: { id: upcoming.id }, data: { serviceName: "Updated synthetic massage", clientConfirmedAt: null },
    })
    await buyerPage.getByRole("link", { name: /Upcoming synthetic massage/ }).click()
    await expect(buyerPage.getByRole("link", { name: /Updated synthetic massage/ })).toBeVisible()
    await expect(buyerPage.getByRole("button", { name: "Confirm attendance" })).toBeVisible()
    await expect(buyerPage.getByText("Your confirmation was saved.")).toHaveCount(0)

    const rebookPath = `${bookingPath}?service=${followupId}`
    const unrelatedQuery = "callbackUrl=https%3A%2F%2Fexample.invalid&reschedule=invalid%2Fid"
    async function expectBookingCallbacks(expectedPath: string) {
      await expect(guest.getByRole("link", { name: "Sign in", exact: true }))
        .toHaveAttribute("href", `/login?callbackUrl=${encodeURIComponent(expectedPath)}`)
      await expect(guest.getByRole("link", { name: "Create free account", exact: true }))
        .toHaveAttribute("href", `/register?callbackUrl=${encodeURIComponent(expectedPath)}`)
    }

    await guest.goto(`${rebookPath}&callbackUrl=https%3A%2F%2Fexample.invalid#unused`)
    await guest.getByRole("button", { name: "Continue", exact: true }).click()
    await guest.getByRole("button", { name: "Sign in or create account" }).click()
    await expectBookingCallbacks(rebookPath)

    await guest.goto(bookingPath)
    await guest.getByRole("button", { name: /Follow-up massage/ }).click()
    await guest.getByRole("button", { name: "Continue", exact: true }).click()
    await guest.getByRole("button", { name: "Sign in or create account" }).click()
    await expectBookingCallbacks(bookingPath)

    await prisma.bookingPolicy.update({ where: { practiceId }, data: { requireClientAccount: true } })
    await guest.goto(`${rebookPath}&${unrelatedQuery}#unused`)
    await expectBookingCallbacks(rebookPath)
    await guest.goto(`${bookingPath}?service=unavailable&${unrelatedQuery}`)
    await expectBookingCallbacks(bookingPath)
  } finally {
    await anonymous.close()
    await account.close()
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, buyer.id] } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, buyer.id] } } })
  }
})
