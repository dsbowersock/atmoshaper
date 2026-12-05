import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("a couples visit reserves both therapists and a shared room from a pool, then staff review it together", async ({ page, browser, baseURL }) => {
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  const secret = process.env.ATMO_APPOINTMENT_NOTICE_SWEEP_SECRET
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox || !secret,
    "Requires disposable PostgreSQL and the loopback SMTP fixture.")
  if (!baseURL || !mailbox || !secret) throw new Error("Missing the couples booking fixture.")
  test.setTimeout(240_000)

  const run = randomUUID()
  const practiceId = `couples-practice-${run}`
  const roomId = `couples-room-${run}`
  const poolId = `couples-room-pool-${run}`
  const serviceId = `couples-service-${run}`
  const variantId = `couples-variant-${run}`
  const roomOnlyVariantId = `room-check-variant-${run}`
  const user = (label: string, name: string) => ({ id: `${label}-${run}`, name, email: `${label}-${run}@example.invalid`, authSessionVersion: 0 })
  const owner = user("owner", "Synthetic First Therapist")
  const second = user("second", "Synthetic Second Therapist")
  const third = user("third", "Synthetic Extra Therapist")
  const buyers = [user("buyer-one", "First Purchaser"), user("buyer-two", "Second Purchaser")]
  const companion = user("companion", "Companion Account Name")
  const staff = user("staff", "Synthetic Reception Staff")
  const replacementGuestEmail = `lead-guest-${run}@example.invalid`
  const users = [owner, second, third, ...buyers, companion, staff]
  const start = new Date(Date.now() + 86_400_000)
  start.setUTCHours(15, 0, 0, 0)
  const day = start.toISOString().slice(0, 10)
  const bookingPath = `/book/${practiceId}`
  const requestsPath = `/calendar/requests?practice=${practiceId}`
  const servicePath = `/calendar/services/${serviceId}?practice=${practiceId}`
  const viewport = page.viewportSize()
  const isMobile = test.info().project.name === "mobile-chromium"
  const contexts = await Promise.all([1, 2, 3, 4].map(() =>
    browser.newContext({ viewport, locale: "en-US", timezoneId: "UTC", isMobile, hasTouch: isMobile })))
  const [firstPage, secondPage, guestPage, staffPage] = await Promise.all(contexts.map((context) => context.newPage()))

  async function availableFor(target: Page, serviceVariantId: string, couplesBooking = false) {
    const response = await target.request.post(`/api/book/${practiceId}/sequence-options`, {
      data: { primaryServiceVariantId: serviceVariantId, requestedPressureLevel: 3, ...(couplesBooking && { couplesBooking }) },
    })
    expect(response.ok()).toBeTruthy()
    return (await response.json()).options as { startsAt: string }[]
  }

  async function chooseCouplesTime(target: Page, companionName: string, other: "guest" | "dependent" = "guest") {
    await target.goto(bookingPath)
    await expect(target.getByRole("button", { name: /Synthetic Couples Massage/ })).toHaveAttribute("aria-pressed", "true")
    await target.getByRole("checkbox", { name: /Book a couples visit/ }).check()
    await target.getByRole("button", { name: "Continue", exact: true }).click()
    await target.getByRole("button", { name: "Choose time", exact: true }).click()
    const bookingDay = target.locator(`[data-public-booking-day="${day}"]`)
    const datePicker = target.getByRole("button", { name: "Choose availability date" })
    await expect(datePicker).toBeVisible()
    if (!(await bookingDay.isVisible())) {
      await datePicker.click()
      await target.locator(`[role="gridcell"][data-day="${day}"] button`).click()
    }
    await expect(bookingDay).toBeVisible()
    await target.getByRole("button", { name: /^3:00\sPM–3:30\sPM$/ }).click()
    await expect(target.getByText(/Your appointment · Synthetic Couples Massage/)).toBeVisible()
    await expect(target.getByText(/Companion appointment · Synthetic Couples Massage/)).toBeVisible()
    await target.getByRole("radio", { name: other === "guest" ? "A guest" : "My dependent" }).check()
    await target.getByLabel("Attendee name").fill(companionName)
    if (other === "guest") await target.getByLabel("Attendee email").fill(companion.email)
    await target.getByRole("checkbox", { name: /permission to book/ }).check()
    await target.getByRole("radio", { name: "Email messages" }).check()
  }

  try {
    await prisma.$transaction(async (tx) => {
      for (const identity of users) {
        await tx.user.create({ data: { ...identity, emailVerified: new Date(),
          legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
            documentKey: key, documentVersion: version,
          })) },
        } })
      }
      await tx.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic couples practice", timezone: "UTC",
        publicLocationLabel: "Synthetic shared office",
        bookingPolicy: { create: { approvalMode: "MANUAL", confirmationDelayMinutes: 0, allowBookingForOthers: true } },
        memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: staff.id, role: "STAFF" },
          ...[second, third].map(({ id }) => ({ userId: id, role: "THERAPIST" as const }))] },
        availabilityRules: { create: [owner, second, third].map(({ id }) => ({
          therapistId: id, dayOfWeek: start.getUTCDay(), startMinute: 14 * 60 + 45, endMinute: 16 * 60, timezone: "UTC",
        })) },
      } })
      await tx.calendarResource.create({ data: { id: roomId, name: "Synthetic shared room", practiceId } })
      await tx.calendarResourcePool.create({ data: {
        id: poolId, practiceId, name: "Shared room pool", nameKey: "shared room pool",
        members: { create: { resourceId: roomId } },
      } })
      await tx.serviceType.create({ data: {
        id: serviceId, name: "Synthetic Couples Massage", durationMinutes: 30, practiceId,
        eligibleProviderIds: [owner.id, second.id],
        variants: { create: { id: variantId, name: "Synthetic paired visit", durationMinutes: 30, bufferBeforeMinutes: 5,
          bufferAfterMinutes: 5, priceCents: 6500,
        } },
      } })
      await tx.serviceType.create({ data: {
        name: "Synthetic Room Check", durationMinutes: 30, practiceId, eligibleProviderIds: [third.id],
        variants: { create: { id: roomOnlyVariantId, name: "Room check", durationMinutes: 30,
          resourceRequirements: { create: { resourceId: roomId } },
        } },
      } })
      await tx.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-couples-sub-${run}`, stripeCustomerId: `synthetic-couples-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } })
    })
    await installSignedInSessionCookie(page.context(), baseURL, owner)
    await Promise.all([
      installSignedInSessionCookie(contexts[0], baseURL, buyers[0]),
      installSignedInSessionCookie(contexts[1], baseURL, buyers[1]),
      installSignedInSessionCookie(contexts[2], baseURL, companion),
      installSignedInSessionCookie(contexts[3], baseURL, staff),
    ])

    await page.goto(servicePath)
    const couplesSetting = page.getByRole("checkbox", { name: /Offer a couples visit/ })
    await expect(couplesSetting).not.toBeChecked()
    await couplesSetting.check()
    await page.getByRole("checkbox", { name: "Shared room pool", exact: true }).check()
    await page.getByRole("button", { name: "Update service", exact: true }).click()
    await expect(couplesSetting).toBeChecked()
    await expect.poll(async () => (await availableFor(firstPage, variantId, true))[0]?.startsAt).toBe(start.toISOString())
    expect((await availableFor(firstPage, roomOnlyVariantId)).some((option) => option.startsAt === start.toISOString())).toBeTruthy()

    const racePages = [firstPage, secondPage]
    await Promise.all(racePages.map((target, index) => chooseCouplesTime(target, `Companion ${index + 1}`)))
    await Promise.all(racePages.map((target) => target.getByRole("button", { name: "Request selected time" }).click()))
    await expect.poll(async () => (await Promise.all(racePages.map((target) =>
      target.getByRole("heading", { name: "Couples visit requested" }).isVisible()))).filter(Boolean).length).toBe(1)
    const firstWon = await firstPage.getByRole("heading", { name: "Couples visit requested" }).isVisible()
    const winner = firstWon ? firstPage : secondPage
    const loser = firstWon ? secondPage : firstPage
    const winnerIdentity = buyers[firstWon ? 0 : 1]
    const companionName = firstWon ? "Companion 1" : "Companion 2"
    await expect(loser.getByText(/appointment is no longer available/).first()).toBeVisible()
    await loser.goto("/calendar/my-bookings")
    await expect(loser.locator("main:visible").getByText("You have no upcoming bookings.")).toBeVisible()
    const bookingReceipt = winner.locator("main:visible")
    const managementPath = (await bookingReceipt.getByRole("link", { name: "Manage booking" }).getAttribute("href"))!

    await page.goto(requestsPath)
    await expect(page.getByText("Couples visit", { exact: true })).toHaveCount(1)
    await expect(page.getByText(new RegExp(companionName + " with Synthetic"))).toBeVisible()
    await expect(page.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(1)
    await page.getByRole("button", { name: "Confirm", exact: true }).click()
    await expect(page.getByText("No open appointment requests.")).toBeVisible()
    await page.goto(`/calendar?practice=${practiceId}&date=${day}`)
    await page.getByRole("button", { name: "View Only me" }).click()
    await page.getByRole("menuitem", { name: "Combined" }).click()
    await expect(page.getByText(companionName, { exact: true }).first()).toBeVisible()
    await expect(page.getByText(winnerIdentity.name, { exact: true }).first()).toBeVisible()
    await expect(page.getByText("Couples visit", { exact: true })).toHaveCount(2)
    await expect(page.locator('.fc-event [title="Synthetic shared room"]:visible')).toHaveCount(2)

    expect((await availableFor(winner, roomOnlyVariantId)).some((option) => option.startsAt === start.toISOString())).toBeFalsy()
    await winner.goto(managementPath)
    await expect(bookingReceipt.getByText("Your appointment", { exact: true })).toBeVisible()
    await expect(bookingReceipt.getByText(`For ${companionName}`, { exact: true })).toBeVisible()
    await expect(bookingReceipt.getByText("Confirmed by the practice", { exact: true })).toHaveCount(2)
    await expect(winner.getByRole("link", { name: "Reschedule booking" })).toHaveCount(0)
    await guestPage.goto(managementPath)
    await expect(guestPage.getByText("This booking is unavailable")).toBeVisible()

    const sweep = () => page.request.post("/api/appointments/notices/deliver", {
      headers: { authorization: "Bearer " + secret },
    })
    expect((await sweep()).ok()).toBeTruthy()
    expect((await sweep()).ok()).toBeTruthy()
    const messages = (await readFile(mailbox, "utf8")).trim().split("\n")
      .map((line) => JSON.parse(line) as { recipient: string, data: string })
      .filter(({ recipient }) => [companion.email, ...buyers.map(({ email }) => email)].includes(recipient))
    expect(messages.map(({ recipient }) => recipient).sort()).toEqual([companion.email, winnerIdentity.email].sort())
    expect(messages.find(({ recipient }) => recipient === winnerIdentity.email)?.data).toContain(managementPath)
    const guestMail = messages.find(({ recipient }) => recipient === companion.email)?.data
    const attendanceLink = guestMail?.match(/https?:\/\/\S+\/book\/attendance#[\w.-]+/)?.[0]
    expect(attendanceLink).toBeTruthy()
    expect(guestMail).not.toContain(managementPath)
    await guestPage.context().clearCookies()
    await guestPage.goto(attendanceLink!)
    await expect(guestPage.getByRole("heading", { name: "Appointment attendance" })).toBeVisible()
    await expect(guestPage.getByText("Synthetic Couples Massage", { exact: true })).toHaveCount(1)
    await expect(guestPage.getByText(/\$65|payment|Purchaser/i)).toHaveCount(0)

    // The new guest receives a new capability, including when the inbox stays the same.
    await page.getByRole("button", { name: /Appointment (progress|details) for Synthetic Couples Massage/ })
      .filter({ hasText: companionName }).click()
    const companionLink = page.getByRole("dialog").getByRole("link", { name: `Change couples booking for ${companionName}` })
    await expect(companionLink).toBeVisible()
    const companionEditor = (await companionLink.getAttribute("href"))!
    await staffPage.goto(companionEditor)
    await expect(staffPage.getByRole("heading", { name: "Change couples booking" })).toBeVisible()
    const staffMember = { practiceId_userId: { practiceId, userId: staff.id } }
    await prisma.practiceMembership.update({
      where: staffMember, data: { calendarAccessOverride: { change: { allLocations: false, locationIds: [], unassigned: false } } },
    })
    await staffPage.getByLabel("Attendee name").fill("Unapproved edit")
    await staffPage.getByRole("checkbox", { name: /permission/ }).check()
    await staffPage.getByRole("button", { name: "Save attendee" }).click()
    await expect(staffPage.getByRole("alert").filter({ hasText: "unavailable for changes" })).toBeVisible()
    await staffPage.reload()
    await expect(staffPage.getByRole("heading", { name: "Couples booking unavailable" })).toBeVisible()

    await companionLink.click()
    await expect(page.getByRole("heading", { name: "Change couples booking" })).toBeVisible()
    await expect(page.getByText(`Attendee: ${companionName}`)).toBeVisible()
    await page.getByLabel("Attendee name").fill("Updated Guest")
    await page.getByLabel("Attendee email").fill(companion.email)
    await page.getByRole("checkbox", { name: /permission/ }).check()
    await page.getByRole("button", { name: "Save attendee" }).click()
    await expect(page.getByRole("status")).toContainText("Attendee updated")
    await expect(page.getByText("Attendee: Updated Guest")).toBeVisible()
    await guestPage.reload()
    await expect(guestPage.getByText("This attendance link is unavailable")).toBeVisible()
    expect((await sweep()).ok()).toBeTruthy()
    const latestGuestMessage = (await readFile(mailbox, "utf8")).trim().split("\n")
      .map((line) => JSON.parse(line) as { recipient: string, data: string })
      .filter(({ recipient }) => recipient === companion.email).at(-1)?.data
    const updatedLink = latestGuestMessage?.match(/https?:\/\/\S+\/book\/attendance#[\w.-]+/)?.[0]
    expect(updatedLink).toBeTruthy()
    expect(updatedLink).not.toBe(attendanceLink)
    expect(latestGuestMessage).not.toContain(managementPath)
    await guestPage.goto(updatedLink!)
    await expect(guestPage.getByRole("heading", { name: "Appointment attendance" })).toBeVisible()
    await expect(guestPage.getByText("Synthetic Couples Massage", { exact: true })).toHaveCount(1)
    await winner.reload()
    await expect(bookingReceipt.getByText("Your appointment", { exact: true })).toBeVisible()
    await expect(bookingReceipt.getByText("For Updated Guest", { exact: true })).toBeVisible()
    await expect(bookingReceipt.getByText("Confirmed by the practice", { exact: true })).toHaveCount(2)

    const pair = () => prisma.appointment.findMany({
      where: { practiceId }, orderBy: { bookingGroupOrder: "asc" },
      include: { event: { include: { resourceBookings: true } } },
    })
    const beforeDeparture = await pair()
    expect(beforeDeparture).toHaveLength(2)
    expect(beforeDeparture.map(({ event }) => event.resourceBookings.map(({ resourceId }) => resourceId))).toEqual([[roomId], [roomId]])
    const departing = beforeDeparture.find((appointment) => appointment.therapistId === second.id)!
    const retained = beforeDeparture.find((appointment) => appointment.therapistId === owner.id)!
    const coverageEditor = `/calendar/couples/${departing.eventId}?practice=${practiceId}`

    // A venue edit and a team departure must never split the couple into independent handoffs.
    await prisma.practice.update({ where: { id: practiceId }, data: { publicLocationLabel: "Synthetic new office" } })
    await page.goto(`/calendar/handoffs?practice=${practiceId}`)
    await expect(page.getByRole("button", { name: /Ask client to confirm/ })).toHaveCount(0)
    await page.goto(`/calendar/team?practice=${practiceId}`)
    await page.getByRole("listitem").filter({ hasText: second.name }).getByRole("button", { name: "Remove member" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Assign coverage for linked visits in Calendar" })).toBeVisible()
    expect(await pair()).toEqual(beforeDeparture)
    expect(await prisma.practiceAppointmentDeparture.count({ where: { appointmentId: departing.id } })).toBe(0)
    await page.goto(coverageEditor)

    await page.getByLabel("Therapist", { exact: true }).selectOption({ label: third.name })
    await page.getByRole("button", { name: "Save therapist" }).click()
    await expect(page.getByRole("alert").filter({ hasText: "no longer eligible" })).toBeVisible()
    await prisma.serviceType.update({ where: { id: serviceId }, data: { eligibleProviderIds: [owner.id, third.id] } })
    await prisma.calendarResource.update({ where: { id: roomId }, data: { active: false } })
    await page.getByLabel("Therapist", { exact: true }).selectOption({ label: third.name })
    await page.getByRole("button", { name: "Save therapist" }).click()
    await expect(page.getByRole("alert").filter({ hasText: "shared room is no longer available" })).toBeVisible()
    await prisma.calendarResource.update({ where: { id: roomId }, data: { active: true } })
    const prepBlock = await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: third.id, kind: "PERSONAL", title: "Synthetic prep conflict",
      startsAt: new Date(+start - 5 * 60_000), endsAt: start, timezone: "UTC",
    } })
    await page.getByLabel("Therapist", { exact: true }).selectOption({ label: third.name })
    await page.getByRole("button", { name: "Save therapist" }).click()
    await expect(page.getByRole("alert").filter({ hasText: "calendar time is no longer available" })).toBeVisible()
    expect(await pair()).toEqual(beforeDeparture)
    await prisma.calendarEvent.delete({ where: { id: prepBlock.id } })

    const secondEditor = await page.context().newPage()
    await secondEditor.goto(coverageEditor)
    await Promise.all([page, secondEditor].map(async (target) => {
      await target.getByLabel("Therapist", { exact: true }).selectOption({ label: third.name })
      await target.getByRole("button", { name: "Save therapist" }).click()
    }))
    await expect.poll(async () => (await Promise.all([page, secondEditor].map((target) =>
      target.getByText("Therapist updated.", { exact: true }).isVisible()))).filter(Boolean).length).toBe(1)
    await expect.poll(async () => (await Promise.all([page, secondEditor].map((target) =>
      target.getByRole("alert").filter({ hasText: /changed|different attendee or therapist/ }).isVisible()))).filter(Boolean).length).toBe(1)
    await secondEditor.close()

    const reassigned = await pair()
    const changed = reassigned.find((appointment) => appointment.id === departing.id)!
    expect(reassigned.find((appointment) => appointment.id === retained.id)).toEqual(retained)
    const stableTerms = ({
      id, bookingGroupId, bookingGroupOrder, practiceClientId, bookingLocation, startsAt, endsAt, servicePriceCents,
      originalMerchantLabel, originalMerchantPracticeId, originalSquareMerchantId, originalStripeMerchantId, event,
    }: typeof changed) => ({
      id, bookingGroupId, bookingGroupOrder, practiceClientId, bookingLocation, startsAt, endsAt, servicePriceCents,
      originalMerchantLabel, originalMerchantPracticeId, originalSquareMerchantId, originalStripeMerchantId,
      resourceBookings: event.resourceBookings, reservedFrom: event.startsAt, reservedUntil: event.endsAt,
    })
    expect(changed.therapistId).toBe(third.id)
    expect(changed.event.ownerUserId).toBe(third.id)
    expect(stableTerms(changed)).toEqual(stableTerms(departing))

    // The purchaser remains the manager even when they stop attending their own place in the pair.
    const lead = reassigned[0]
    await page.goto(`/calendar/couples/${lead.eventId}?practice=${practiceId}`)
    await page.getByLabel("Attendee", { exact: true }).selectOption("GUEST")
    await page.getByLabel("Attendee name").fill("Replacement Lead Guest")
    await page.getByLabel("Attendee email").fill(replacementGuestEmail)
    await page.getByRole("checkbox", { name: /permission/ }).check()
    await page.getByRole("button", { name: "Save attendee" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Attendee updated" })).toBeVisible()
    await winner.reload()
    await expect(bookingReceipt.getByText("For Replacement Lead Guest", { exact: true }).first()).toBeVisible()
    await expect(bookingReceipt.getByText("For Updated Guest", { exact: true })).toBeVisible()
    await expect(bookingReceipt.getByText("Confirmed by the practice", { exact: true })).toHaveCount(2)
    expect((await sweep()).ok()).toBeTruthy()
    const leadGuestMail = (await readFile(mailbox, "utf8")).trim().split("\n")
      .map((line) => JSON.parse(line) as { recipient: string, data: string })
      .filter(({ recipient }) => recipient === replacementGuestEmail)
    expect(leadGuestMail).toHaveLength(1)
    expect(leadGuestMail[0].data).not.toContain(managementPath)
    const leadGuestLink = leadGuestMail[0].data.match(/https?:\/\/\S+\/book\/attendance#[\w.-]+/)?.[0]
    await guestPage.goto(leadGuestLink!)
    await expect(guestPage.getByText("Synthetic Couples Massage", { exact: true })).toHaveCount(1)
    await expect(guestPage.getByText(/Updated Guest|Purchaser|payment/i)).toHaveCount(0)

    await winner.getByRole("button", { name: "Cancel booking", exact: true }).click()
    await winner.getByRole("button", { name: "Yes, cancel booking" }).click()
    await expect(bookingReceipt.getByText("Your booking was cancelled.", { exact: true })).toBeVisible()
    await guestPage.reload()
    await expect(guestPage.getByText("This attendance link is unavailable")).toBeVisible()
    expect((await availableFor(winner, roomOnlyVariantId)).some((option) => option.startsAt === start.toISOString())).toBeTruthy()

    await chooseCouplesTime(loser, "Avery Dependent", "dependent")
    await loser.getByRole("button", { name: "Request selected time" }).click()
    await expect(loser.getByRole("heading", { name: "Couples visit requested" })).toBeVisible()
    await page.goto(requestsPath)
    await page.getByRole("button", { name: "Decline", exact: true }).click()
    await expect(page.getByText("No open appointment requests.")).toBeVisible()
    expect((await availableFor(winner, variantId, true)).some((option) => option.startsAt === start.toISOString())).toBeTruthy()
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    const userIds = users.map(({ id }) => id)
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  }
})
