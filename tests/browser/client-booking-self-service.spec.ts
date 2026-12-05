import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type BrowserContext, type Locator, type Page, type Route } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { getAuthSecret } from "../../lib/auth-env"
import { createAttendanceToken } from "../../lib/booking-attendee"
import { accountClientBookingHref, createClientBookingToken } from "../../lib/client-booking-access"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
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
  const secret = getAuthSecret()
  if (!secret) throw new Error("Booking self-service browser QA needs a configured signing key.")
  const contexts: BrowserContext[] = []

  await withBrowserFixtureCleanup(async () => {
    const contextOptions = { viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC" }
    const anonymous = await browser.newContext(contextOptions)
    contexts.push(anonymous)
    const account = await browser.newContext(contextOptions)
    contexts.push(account)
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
      status: "CONFIRMED", timezone: "UTC", visibility: "PRACTICE", blocksAvailability: true,
    } })
    await prisma.appointment.create({ data: {
      practiceId, therapistId: owner.id, practiceClientId: practiceClient.id, eventId: pastEvent.id, serviceTypeId, serviceVariantId: followupId,
      startsAt: pastStart, endsAt: pastEnd, status: "CONFIRMED", serviceName: "Past synthetic massage", servicePriceCents: 6500,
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

    async function showBookingDay(target: Page) {
      const day = target.locator(`[data-public-booking-day="${bookingDate}"]`)
      const next = target.getByRole("button", { name: "Next available dates" })
      await expect(next).toBeVisible()
      for (let index = 0; index < 7 && !(await day.isVisible()); index += 1) await next.click()
      await expect(day).toBeVisible()
    }

    async function openBookingTimes(target: Page, email: string) {
      await target.goto(bookingPath)
      await target.getByRole("button", { name: /Introductory massage/ }).click()
      await target.getByRole("button", { name: "Continue", exact: true }).click()
      await target.getByLabel("Name", { exact: true }).fill("Synthetic booking guest")
      await target.getByLabel("Email", { exact: true }).fill(email)
      await target.getByLabel("Phone", { exact: true }).fill("202-555-0100")
      await target.getByRole("button", { name: "Choose time", exact: true }).click()
      await showBookingDay(target)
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
    const expired = createClientBookingToken(guestBooking, new Date(Date.now() - 1), secret, `guest-${run}@example.invalid`)
    await guest.evaluate((token) => { window.location.hash = token }, expired)
    await expect(guest.getByText("This booking link is unavailable")).toBeVisible()
    await expect(guest.getByRole("button", { name: "Cancel booking", exact: true })).toHaveCount(0)
    await guest.getByRole("button", { name: "Email me a new link" }).click()
    await expect(guest.getByRole("status")).toHaveText(/If this booking is eligible, we’ll email a new link/)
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
    await buyerPage.getByRole("button", { name: "Continue", exact: true }).click()
    await buyerPage.getByRole("button", { name: "Choose time", exact: true }).click()
    await showBookingDay(buyerPage)
    await buyerPage.getByRole("button", { name: appointmentTime }).click()
    await buyerPage.getByRole("button", { name: "Book selected time" }).click()
    await expect(buyerPage.getByRole("heading", { name: "Appointment confirmed" })).toBeVisible()

    await page.goto(`/calendar/reports?practice=${practiceId}&from=${bookingDate}&through=${bookingDate}`)
    const repeats = page.locator("main:visible dt").filter({ hasText: /^Rebookings$/ }).locator("..").locator("dd")
    await expect(repeats).toHaveText("2")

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
  }, () => contexts, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, buyer.id] } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, buyer.id] } } })
  })
})

function calendarButton(page: Page) {
  return page.getByRole("button", { name: "Add to calendar", exact: true })
}

/** A visible SSR button can precede the action handler during a cold navigation. */
async function readyCalendarButton(button: Locator) {
  await expect(button).toBeVisible()
  await expect.poll(() => button.evaluate((node) =>
    Object.keys(node).some((property) => property.startsWith("__reactProps")),
  )).toBe(true)
}

async function downloadAppointment(page: Page) {
  const button = calendarButton(page)
  await readyCalendarButton(button)
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()])
  expect(download.suggestedFilename()).toBe("appointment.ics")
  return (await readFile(await download.path(), "utf8")).replaceAll("\r\n ", "")
}

test("confirmed buyers and verified guests can save the accepted appointment, with access checked again before export", async ({ browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Appointment calendar Browser QA needs a base URL.")
  test.setTimeout(150_000)

  const run = randomUUID()
  const practiceId = `calendar-export-${run}`
  const person = (role: string) => ({ id: `${role}-${run}`, name: `Synthetic ${role}`, email: `${role}-${run}@example.invalid`, authSessionVersion: 0 })
  const buyer = person("buyer")
  const owner = person("owner")
  const expires = new Date(Date.now() + 60 * 60_000)
  const startsAt = new Date("2030-11-03T05:30:00.000Z")
  const endsAt = new Date("2030-11-03T06:30:00.000Z")
  const timezone = "America/New_York"
  const serviceName = "Synthetic sensitive service"
  const practiceName = "Synthetic private practice"
  const attendeeEmail = `guest-${run}@example.invalid`
  const secret = getAuthSecret()
  if (!secret) throw new Error("Appointment calendar browser QA needs a configured signing key.")
  const contexts: BrowserContext[] = []
  await withBrowserFixtureCleanup(async () => {
    const accountContext = await browser.newContext({ timezoneId: "America/Los_Angeles" })
    contexts.push(accountContext)
    const guestContext = await browser.newContext()
    contexts.push(guestContext)
    const staffContext = await browser.newContext()
    contexts.push(staffContext)
    await prisma.$transaction([
      ...[buyer, owner].map((user) => prisma.user.create({ data: { ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })),
      prisma.practice.create({ data: { id: practiceId, slug: practiceId, name: practiceName, timezone,
        memberships: { create: { userId: owner.id, role: "OWNER" } },
      } }),
    ])
    const [service, accountClient, guestClient] = await prisma.$transaction([
      prisma.serviceType.create({ data: { practiceId, name: serviceName, durationMinutes: 60 } }),
      prisma.practiceClient.create({ data: { practiceId, userId: buyer.id, displayName: buyer.name } }),
      prisma.practiceClient.create({ data: { practiceId, email: attendeeEmail, displayName: "Synthetic guest" } }),
    ])
    const group = await prisma.bookingGroup.create({ data: {
      practiceId, practiceClientId: accountClient.id, requestedPressureLevel: 1, status: "CONFIRMED",
    } })

    async function createVisit(practiceClientId: string, status: "CONFIRMED" | "REQUESTED", dayOffset: number, attendee = false) {
      const offset = dayOffset * 86_400_000
      const arrival = new Date(+startsAt + offset)
      const finish = new Date(+endsAt + offset)
      const event = await prisma.calendarEvent.create({ data: {
        practiceId, ownerUserId: owner.id, kind: "APPOINTMENT", status, title: serviceName, timezone,
        startsAt: new Date(+arrival - 20 * 60_000), endsAt: new Date(+finish + 15 * 60_000),
      } })
      return prisma.appointment.create({ data: {
        practiceId, practiceClientId, therapistId: owner.id, serviceTypeId: service.id, eventId: event.id,
        startsAt: arrival, endsAt: finish,
        updatedAt: new Date("2030-10-01T18:00:00.000Z"),
        bookingTimezone: timezone, status, notes: "Synthetic private visit notes",
        servicePriceCents: 17235, serviceCurrency: "USD", bookingLocation: "Synthetic private location",
        ...(attendee && { attendeeKind: "GUEST", attendeeName: "Synthetic named attendee", attendeeEmail,
          bookingGroupId: group.id, bookingGroupOrder: 0 }),
      } })
    }

    const confirmed = await createVisit(accountClient.id, "CONFIRMED", 0, true)
    const requested = await createVisit(accountClient.id, "REQUESTED", 1)
    const guest = await createVisit(guestClient.id, "CONFIRMED", 2)
    const confirmedPath = accountClientBookingHref(confirmed.id)
    await installSignedInSessionCookie(accountContext, baseURL, buyer)
    const page = await accountContext.newPage()
    await installSignedInSessionCookie(staffContext, baseURL, owner)
    const guestPage = await guestContext.newPage()
    const staffPage = await staffContext.newPage()

    await page.goto(confirmedPath)
    await expect(page.getByRole("main").getByText(/Arrival .*1:30 AM EDT/)).toBeVisible()
    await expect(page.getByRole("main").getByText(/Finish .*1:30 AM EST/)).toBeVisible()
    const file = await downloadAppointment(page)
    expect(file).toContain("DTSTART:20301103T053000Z\r\nDTEND:20301103T063000Z\r\n")
    expect(file).toContain("DTSTAMP:20301001T180000Z\r\n")
    expect(file).toContain("SUMMARY:Appointment\r\n")
    expect(file).not.toMatch(/Synthetic|17235|172\.35|example\.invalid|20301103T051000Z|20301103T064500Z/)

    const guestToken = createClientBookingToken(guest, expires, secret)
    await guestPage.goto(`/book/manage/guest#${guestToken}`)
    expect(await downloadAppointment(guestPage)).toContain("DTSTART:20301105T053000Z\r\n")

    const attendanceToken = createAttendanceToken(confirmed, expires, secret)
    await guestPage.goto(`/book/attendance#${attendanceToken}`)
    const uid = /\r\nUID:[^\r\n]+/
    expect(await downloadAppointment(guestPage)).toBe(file)

    const expired = createClientBookingToken(guest, new Date(Date.now() - 1000), secret)
    await guestPage.goto(`/book/manage/guest#${expired}`)
    await expect(guestPage.getByRole("main").getByText("This booking link is unavailable")).toBeVisible()
    await expect(calendarButton(guestPage)).toHaveCount(0)

    await staffPage.goto(confirmedPath)
    await expect(staffPage.getByRole("main").getByText("This booking is unavailable")).toBeVisible()
    await expect(calendarButton(staffPage)).toHaveCount(0)

    await page.goto(accountClientBookingHref(requested.id))
    await expect(page.getByRole("main").getByText("Awaiting approval or booking setup").first()).toBeVisible()
    await expect(calendarButton(page)).toHaveCount(0)

    await page.goto(confirmedPath)
    await readyCalendarButton(calendarButton(page))
    const movedStartsAt = new Date("2030-11-04T15:30:00.000Z")
    const movedEndsAt = new Date("2030-11-04T16:30:00.000Z")
    const movedTimezone = "America/Chicago"
    await prisma.$transaction([
      prisma.appointment.update({ where: { id: confirmed.id }, data: {
        startsAt: movedStartsAt, endsAt: movedEndsAt, bookingTimezone: movedTimezone,
        bookingLocation: "Synthetic alternate venue", updatedAt: new Date("2030-10-22T10:15:00.000Z"),
      } }),
      prisma.calendarEvent.update({ where: { id: confirmed.eventId }, data: {
        startsAt: new Date(+movedStartsAt - 20 * 60_000), endsAt: new Date(+movedEndsAt + 15 * 60_000),
        timezone: movedTimezone,
      } }),
    ])
    await expect(page.getByRole("main").getByText(/Arrival .*1:30 AM EDT/)).toBeVisible()
    const movedFile = await downloadAppointment(page)
    expect(movedFile).toContain("DTSTAMP:20301022T101500Z\r\nDTSTART:20301104T153000Z\r\nDTEND:20301104T163000Z\r\n")
    const originalUid = file.match(uid)?.[0]
    expect(originalUid).toBeTruthy()
    expect(movedFile.match(uid)?.[0]).toBe(originalUid)
    expect(movedFile).not.toContain("Synthetic")
    await guestPage.goto(`/book/attendance#${attendanceToken}`)
    expect(await downloadAppointment(guestPage)).toBe(movedFile)

    await prisma.$transaction([
      prisma.appointment.update({ where: { id: confirmed.id }, data: { status: "CANCELLED" } }),
      prisma.calendarEvent.update({ where: { id: confirmed.eventId }, data: { status: "CANCELLED", blocksAvailability: false } }),
    ])
    await calendarButton(page).click()
    await expect(page.getByRole("main").getByText("Calendar download is unavailable. Reopen your booking to review its status.")).toBeVisible()
    await page.reload()
    await expect(calendarButton(page)).toHaveCount(0)
  }, () => contexts, async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [buyer.id, owner.id] } } })
    await prisma.user.deleteMany({ where: { id: { in: [buyer.id, owner.id] } } })
  })
})
