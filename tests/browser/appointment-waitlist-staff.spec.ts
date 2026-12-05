import { createHash, randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test, type BrowserContext } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { availabilityIntervalBounds } from "../../lib/calendar.js"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { startWaitlistSmsCapture } from "./waitlist-sms-capture"

test("staff-only mode stops automatic openings while reception can alert, hold, and withdraw", async ({ page, browser, baseURL }) => {
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox, "Requires a disposable database and loopback SMTP.")
  if (!baseURL || !mailbox) throw new Error("Waitlist browser fixture is incomplete.")
  test.setTimeout(120_000)

  const smsUrl = process.env.ATMO_WAITLIST_SMS_TEST_URL
  const smsPhone = "+12125550186"
  const sweepSecret = process.env.ATMO_APPOINTMENT_WAITLIST_SWEEP_SECRET
  const run = randomUUID()
  const practiceId = `staff-waitlist-${run}`
  const [owner, staff, oldest, selected, other] = ["owner", "staff", "oldest", "selected", "other"].map((name) => ({
    id: `staff-waitlist-${name}-${run}`, name: `Waitlist ${name}`, email: `${name}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const users = [owner, staff, oldest, selected, other]
  const ids = users.map(({ id }) => id)
  const minute = 60_000
  const start = new Date(Date.now() + 2 * 86_400_000)
  start.setUTCHours(14, 0, 0, 0)
  const end = new Date(+start + 30 * minute)
  const second = new Date(+start + 120 * minute)
  const secondEnd = new Date(+second + 30 * minute)
  const closeResources: (() => Promise<void>)[] = []
  const failures: unknown[] = []
  const openContext = async () => {
    const context = await browser.newContext({ viewport: page.viewportSize(), timezoneId: "UTC" })
    closeResources.push(() => context.close())
    return context
  }

  try {
    const sms = smsUrl ? await startWaitlistSmsCapture(smsUrl) : null
    if (sms) closeResources.push(() => sms.close())
    const clientContext = await openContext()
    const ownerContext = await openContext()
    const outsiderContext = await openContext()
    await prisma.$transaction([
      ...users.map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({ documentKey: key, documentVersion: version })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic staff waitlist", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "MANUAL", publicRosterConfigured: true,
          waitlistTimedOffers: true, waitlistCategoryRanking: "LONGEST_DURATION" } },
        memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: staff.id, role: "STAFF" }] },
        fixedLocations: { create: { name: "Fixed studio", timezone: "UTC", weeklyHours: [], published: false } },
        availabilityRules: { create: { therapistId: owner.id, dayOfWeek: start.getUTCDay(), startMinute: 9 * 60, endMinute: 18 * 60, timezone: "UTC" } },
        providerBookingPolicies: { create: { providerUserId: owner.id, displayLabel: owner.name, practitionerSlug: owner.id } },
      } }),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `staff-waitlist-subscription-${run}`, stripeCustomerId: `staff-waitlist-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 60 * minute),
      } }),
    ])
    const category = await prisma.serviceCategory.create({ data: {
      practiceId, name: "Massage", nameKey: createHash("sha256").update("massage").digest("hex"),
    } })
    const service = await prisma.serviceType.create({ data: {
      practiceId, categoryId: category.id, name: "Synthetic massage", durationMinutes: 30,
      variants: { create: [{ name: "Standard", durationMinutes: 30, priceCents: 6000, bufferAfterMinutes: 15 }] },
    }, include: { variants: true } })
    const [variant] = service.variants
    const entries = await prisma.$transaction(async (tx) => {
      const entries = []
      for (const [index, user] of [oldest, selected, other].entries()) {
        const client = await tx.practiceClient.create({ data: { practiceId, userId: user.id, displayName: user.name } })
        entries.push(await tx.bookingWaitlistEntry.create({ data: {
          practiceId, practiceClientId: client.id, createdById: user.id,
          ...(user === other ? { primaryServiceVariantId: variant.id } : { requestedCategoryId: category.id }),
          requestedPressureLevel: 3,
          requestWindows: [{ startsAt: start.toISOString(), endsAt: end.toISOString() }, { startsAt: second.toISOString(), endsAt: secondEnd.toISOString() }],
          expiresAt: secondEnd, requestTimeZone: "UTC",
          createdAt: new Date(Date.now() - (3 - index) * minute),
          ...(sms && index === 0 ? { smsConsentPhone: smsPhone, smsConsentedAt: new Date() } : {}),
        } }))
      }
      return entries
    })
    await installSignedInSessionCookie(page.context(), baseURL, staff)
    await installSignedInSessionCookie(clientContext, baseURL, selected)
    await installSignedInSessionCookie(outsiderContext, baseURL, other)
    await installSignedInSessionCookie(ownerContext, baseURL, owner)
    const ownerPage = await ownerContext.newPage()
    const clientPage = await clientContext.newPage()
    const outsiderPage = await outsiderContext.newPage()
    const requests = `/calendar/requests?practice=${practiceId}`
    const messages = async () => (await readFile(mailbox, "utf8")).trim().split("\n").filter(Boolean)
      .map((line) => JSON.parse(line) as { recipient: string; data: string }).filter(({ recipient }) => recipient.includes(run))
    const linkFrom = (message: string) => message.match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)![0]

    const automaticReleaseId = `synthetic-automatic-${run}`
    const opened = await prisma.bookingWaitlistOpeningNotice.create({ data: {
      releaseEventId: automaticReleaseId, entryId: entries[0].id, recipientEmail: oldest.email,
      startsAt: second, optionKey: "synthetic-issued-option", providerUserId: owner.id,
      primaryServiceVariantId: variant.id, deliveryAttemptedAt: new Date(), withdrawnAt: new Date(),
      withdrawalEmailAttemptedAt: new Date(), withdrawalEmailDeliveredAt: new Date(),
    } })
    const pending = await prisma.bookingWaitlistOpeningNotice.create({ data: {
      releaseEventId: automaticReleaseId, entryId: entries[1].id, recipientEmail: selected.email,
      startsAt: second, optionKey: "synthetic-pending-option", providerUserId: owner.id,
      primaryServiceVariantId: variant.id,
      timedOffer: { create: { practiceId, recipientUserId: selected.id, expiresAt: new Date(Date.now() + 15 * minute) } },
    } })
    await prisma.bookingWaitlistCancellationRelease.create({ data: {
      id: automaticReleaseId, practiceId, reservations: [], expiresAt: secondEnd,
      processedAt: new Date(), currentOfferNoticeId: pending.id, nextAttemptAt: new Date(),
    } })
    const settings = `/calendar/booking?practice=${practiceId}`
    await ownerPage.goto(settings)
    const releaseMode = ownerPage.getByLabel("Opening release mode")
    await expect(releaseMode).toHaveValue("TIMED")
    await releaseMode.selectOption("STAFF_ONLY")
    await Promise.all([
      ownerPage.waitForResponse((response) => response.url().includes("/calendar/booking?") && response.request().method() === "POST"),
      ownerPage.getByRole("button", { name: "Save booking policy" }).click(),
    ])
    await ownerPage.reload()
    await expect(releaseMode).toHaveValue("STAFF_ONLY")
    expect(await prisma.bookingWaitlistOpeningNotice.findUnique({ where: { id: pending.id } })).toBeNull()
    expect(await prisma.bookingWaitlistOpeningNotice.findUnique({ where: { id: opened.id } })).not.toBeNull()
    expect(await prisma.bookingWaitlistCancellationRelease.findUnique({ where: { id: automaticReleaseId },
      select: { nextAttemptAt: true, currentOfferNoticeId: true } })).toEqual({ nextAttemptAt: null, currentOfferNoticeId: null })

    const appointmentEvent = await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: owner.id, title: "Synthetic booking to cancel", kind: "APPOINTMENT", status: "CONFIRMED",
      startsAt: start, endsAt: new Date(+end + 15 * minute), timezone: "UTC", blocksAvailability: true,
    } })
    const appointment = await prisma.appointment.create({ data: {
      practiceId, therapistId: owner.id, practiceClientId: entries[1].practiceClientId, eventId: appointmentEvent.id,
      serviceTypeId: service.id, serviceVariantId: variant.id, startsAt: start, endsAt: end, status: "CONFIRMED",
    } })
    await clientPage.goto(`/calendar/my-bookings?appointment=${appointment.id}`)
    const cancel = clientPage.getByRole("button", { name: "Cancel booking", exact: true })
    await expect.poll(() => cancel.evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactProps")))).toBe(true)
    await cancel.click()
    await clientPage.getByRole("button", { name: "Yes, cancel booking" }).click()
    await expect(clientPage.getByText("Your booking was cancelled.")).toBeVisible()
    expect(await prisma.bookingWaitlistCancellationRelease.findUnique({ where: { id: appointmentEvent.id } })).toBeNull()
    expect(await messages()).toHaveLength(0)
    if (sms) expect(sms.texts).toHaveLength(0)

    let permissionRevision = 0
    async function setStaffScope(mode: "selected" | "inherit") {
      await ownerPage.goto(`/calendar/team/permissions?practice=${practiceId}`)
      const form = ownerPage.getByRole("form", { name: staff.name })
      for (const capability of ["Calendar visibility", "Booking changes"]) {
        const group = form.getByRole("group", { name: capability })
        await group.getByLabel("Access").selectOption(mode)
        if (mode === "selected") await group.getByLabel("Fixed studio", { exact: true }).check()
      }
      await form.getByRole("button", { name: "Save permissions" }).click()
      permissionRevision += 1
      await expect(ownerPage).toHaveURL(new RegExp(`saved=${permissionRevision}$`))
    }

    const queue = async (client: string, startsAt: Date, mode: string, available = true) => {
      await page.goto(requests)
      const form = page.getByRole("form", { name: `Send opening to ${client}` })
      await form.getByLabel("Opening start").fill(startsAt.toISOString().slice(0, 16))
      await form.getByLabel("Opening type").selectOption(mode)
      await form.getByLabel("Selection reason").fill("Client requested a callback from reception")
      await form.getByRole("button", { name: "Send opening" }).click()
      await expect(page.getByText(available ? "Waitlist opening queued." : /Check the entry, time, and provider/)).toBeVisible()
    }
    await outsiderPage.goto(requests)
    await expect(outsiderPage.getByRole("form", { name: /Send opening/ })).toHaveCount(0)

    await page.goto(requests)
    const staleSend = page.getByRole("form", { name: `Send opening to ${selected.name}` })
    await staleSend.getByLabel("Opening start").fill(start.toISOString().slice(0, 16))
    await staleSend.getByLabel("Selection reason").fill("Client requested a callback from reception")
    await setStaffScope("selected")
    await staleSend.getByRole("button", { name: "Send opening" }).click()
    await expect(page.locator("main:visible").getByText(/Check the entry, time, and provider/)).toBeVisible()
    await expect(page.getByRole("form", { name: /Send opening/ })).toHaveCount(0)
    expect(await prisma.calendarAuditLog.count({ where: { practiceId, action: "WAITLIST_STAFF_RELEASED" } })).toBe(0)
    await setStaffScope("inherit")

    await queue(selected.name, new Date(+start - minute), "ALERT", false)
    await queue(selected.name, start, "ALERT")
    await expect.poll(async () => (await messages()).map(({ recipient }) => recipient)).toEqual([selected.email])
    const [alert] = await messages()
    expect(alert.data).not.toContain("Client requested a callback")
    const alertLink = linkFrom(alert.data)
    await clientPage.goto(alertLink)
    await expect(clientPage.getByRole("main").getByRole("button", { name: "Request selected time", exact: true })).toBeVisible()
    await outsiderPage.goto(alertLink)
    await expect(outsiderPage.locator("main:visible").getByText("This waitlist opening is unavailable.", { exact: true })).toBeVisible()

    const audits = await prisma.calendarAuditLog.findMany({ where: { practiceId, action: "WAITLIST_STAFF_RELEASED" } })
    expect(audits.map(({ actorUserId, metadata }) => ({ actorUserId, metadata }))).toEqual([{
      actorUserId: staff.id,
      metadata: { noticeId: new URL(alertLink).pathname.split("/").at(-1), entryId: entries[1].id, mode: "ALERT", reason: "Client requested a callback from reception" },
    }])

    await installSignedInSessionCookie(clientContext, baseURL, oldest)
    const availableStarts = async () => {
      const response = await clientPage.request.post(`/api/book/${practiceId}/sequence-options`, { data: {
        primaryServiceVariantId: variant.id, requestedPressureLevel: 3, preferredProviderId: owner.id,
      } })
      expect(response.ok()).toBeTruthy()
      return (await response.json() as { options: { startsAt: string }[] }).options.map(({ startsAt }) => startsAt)
    }
    expect(await availableStarts()).toEqual(expect.arrayContaining([start.toISOString(), second.toISOString()]))

    await queue(oldest.name, start, "TIMED")
    await queue(oldest.name, second, "TIMED", false)
    await queue(other.name, second, "TIMED")
    await expect.poll(async () => (await messages()).map(({ recipient }) => recipient).sort())
      .toEqual([selected.email, oldest.email, other.email].sort())
    const offers = await messages()
    const firstLink = linkFrom(offers.find(({ recipient }) => recipient === oldest.email)!.data)
    const firstNoticeId = new URL(firstLink).pathname.split("/").at(-1)!
    const secondLink = linkFrom(offers.find(({ recipient }) => recipient === other.email)!.data)
    const secondNoticeId = new URL(secondLink).pathname.split("/").at(-1)!
    await clientPage.goto(firstLink)
    await expect(clientPage.getByRole("main").getByText(/Reserved for you until/)).toBeVisible()
    await outsiderPage.goto(secondLink)
    await expect(outsiderPage.getByRole("main").getByText(/Reserved for you until/)).toBeVisible()
    const whileHeld = await availableStarts()
    expect(whileHeld).not.toContain(start.toISOString())
    expect(whileHeld).not.toContain(second.toISOString())
    const held = await prisma.bookingWaitlistTimedOffer.findUniqueOrThrow({ where: { noticeId: firstNoticeId }, include: { reservations: true } })
    expect(held.reservations.map(({ startsAt, endsAt }) => [+startsAt, +endsAt])).toEqual([[+start, +end + 15 * minute]])
    expect(+held.expiresAt - Date.now()).toBeGreaterThan(13 * minute)

    // A conflicting schedule change makes just the first held opening unavailable.
    const blockingEvent = await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: owner.id, title: "Synthetic busy event", kind: "PERSONAL",
      status: "ACTIVE", blocksAvailability: true, startsAt: start, endsAt: end, timezone: "UTC",
    } })
    const firstWithdrawal = page.getByRole("form", { name: new RegExp(`Withdraw timed offer.*for ${oldest.name}`) })
    const firstReason = "Provider schedule changed unexpectedly"
    await firstWithdrawal.getByLabel("Withdrawal reason").fill(firstReason)
    await setStaffScope("selected")
    await firstWithdrawal.getByRole("button", { name: "Withdraw opening" }).click()
    await expect(page.locator("main:visible").getByText(/Check the entry, time, and provider/)).toBeVisible()
    await expect(firstWithdrawal).toHaveCount(0)
    expect((await prisma.bookingWaitlistOpeningNotice.findUniqueOrThrow({ where: { id: firstNoticeId } })).withdrawnAt).toBeNull()
    await setStaffScope("inherit")
    await page.goto(requests)
    await firstWithdrawal.getByLabel("Withdrawal reason").fill(firstReason)
    await firstWithdrawal.getByRole("button", { name: "Withdraw opening" }).click()
    await expect(page.getByText("Opening withdrawn. The waitlist entry is still active.")).toBeVisible()
    await expect(firstWithdrawal).toHaveCount(0)
    await expect.poll(async () => (await messages()).length).toBe(4)
    const withdrawal = (await messages()).at(-1)!
    expect(withdrawal.recipient).toBe(oldest.email)
    expect(withdrawal.data).toContain("The appointment opening is no longer available.")
    expect(withdrawal.data).not.toContain(firstReason)
    expect(withdrawal.data).not.toContain(service.name)
    if (sms) {
      await expect.poll(() => sms.texts.length).toBe(2)
      expect(sms.texts).toEqual([
        expect.objectContaining({ to: smsPhone, key: `waitlist-opening:${firstNoticeId}:sms` }),
        expect.objectContaining({ to: smsPhone, key: `waitlist-withdrawal:${firstNoticeId}:sms`,
          message: expect.stringContaining("Your waitlist entry remains active.") }),
      ])
      expect(sms.texts[1].message).not.toContain(firstReason)
    }
    if (sweepSecret) {
      const sweep = () => page.request.post("/api/appointments/waitlist/advance-offers", { headers: { authorization: `Bearer ${sweepSecret}` } })
      for (const result of await Promise.all([sweep(), sweep()])) expect(result.ok()).toBeTruthy()
      expect(await messages()).toHaveLength(4)
      if (sms) expect(sms.texts).toHaveLength(2)
    }
    await prisma.calendarEvent.delete({ where: { id: blockingEvent.id } })
    await clientPage.reload()
    await expect(clientPage.getByRole("main").getByText("This waitlist opening is unavailable.", { exact: true })).toBeVisible()
    const afterWithdrawal = await availableStarts()
    expect(afterWithdrawal).toContain(start.toISOString())
    expect(afterWithdrawal).not.toContain(second.toISOString())
    expect((await prisma.bookingWaitlistEntry.findUniqueOrThrow({ where: { id: entries[0].id } })).status).toBe("OPEN")
    const audit = await prisma.calendarAuditLog.findFirstOrThrow({ where: { practiceId, action: "WAITLIST_OPENING_WITHDRAWN" } })
    expect(audit.actorUserId).toBe(staff.id)
    expect(audit.metadata).toEqual({ noticeId: firstNoticeId, entryId: entries[0].id, reason: firstReason })

    const secondWithdrawal = page.getByRole("form", { name: new RegExp(`Withdraw timed offer.*for ${other.name}`) })
    await secondWithdrawal.getByLabel("Withdrawal reason").fill("Provider needs to move this opening")
    const withdrawalUrl = page.url()
    const claimUrl = outsiderPage.url()
    // Observe both POSTs, then verify the committed outcome and losing page below.
    const [withdrawalResponse, claimResponse] = await Promise.all([
      page.waitForResponse((response) => response.url() === withdrawalUrl && response.request().method() === "POST"),
      outsiderPage.waitForResponse((response) => response.url() === claimUrl && response.request().method() === "POST"),
      secondWithdrawal.getByRole("button", { name: "Withdraw opening" }).click(),
      outsiderPage.getByRole("button", { name: "Request selected time" }).click(),
    ])
    expect([200, 303]).toContain(withdrawalResponse.status())
    expect(claimResponse.status()).toBe(200)
    const outcomes = () => prisma.bookingWaitlistOpeningNotice.findUniqueOrThrow({
      where: { id: secondNoticeId }, select: { withdrawnAt: true, claimedBookingGroupId: true },
    })
    await expect.poll(async () => Object.values(await outcomes()).filter(Boolean).length).toBe(1)
    const race = await outcomes()
    const updated = await availableStarts()
    if (race.withdrawnAt) {
      await expect(page.locator("main:visible").getByText("Opening withdrawn. The waitlist entry is still active.")).toBeVisible()
      await expect(outsiderPage.locator("main:visible").getByRole("alert"))
        .toHaveText(/The selected appointment is no longer available/)
      expect(updated).toContain(second.toISOString())
    } else {
      await expect(page.locator("main:visible").getByText(/Check the entry, time, and provider/)).toBeVisible()
      expect(updated).not.toContain(second.toISOString())
    }
  } catch (error) {
    failures.push(error)
  } finally {
    const closes = await Promise.allSettled(closeResources.map(async (close) => close()))
    for (const result of closes) if (result.status === "rejected") failures.push(result.reason)
    try {
      await prisma.practice.deleteMany({ where: { id: practiceId } })
      await prisma.legalAcceptance.deleteMany({ where: { userId: { in: ids } } })
      await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
      await prisma.user.deleteMany({ where: { id: { in: ids } } })
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length === 1) throw failures[0]
  if (failures.length > 1) throw new AggregateError(failures, "Staff waitlist test and cleanup failures.")
})

test("staff release and withdraw at the actual venue using current grants", async ({ page, browser, baseURL }) => {
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || !mailbox, "Requires disposable PostgreSQL and loopback SMTP.")
  if (!baseURL || !mailbox) throw new Error("Staff venue waitlist QA needs a base URL and mailbox.")
  test.setTimeout(120_000)

  const run = randomUUID()
  const practiceId = `staff-venues-${run}`
  const eastId = `east-${run}`
  const westId = `west-${run}`
  const [owner, staff, client] = ["owner", "staff", "client"].map((role) => ({
    id: `venue-${role}-${run}`, name: `Venue waitlist ${role}`, email: `venue-${role}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const users = [owner, staff, client]
  const date = new Date(Date.now() + 2 * 86_400_000)
  const dayOfWeek = date.getUTCDay()
  const dateKey = date.toISOString().slice(0, 10)
  let guestContext: BrowserContext | undefined
  const requests = `/calendar/requests?practice=${practiceId}`

  const sendForm = () => page.getByRole("form", { name: `Send opening to ${client.name}` })
  const withdrawForm = () => page.getByRole("form", { name: /Withdraw first-come alert/ })
  const changeGrant = (locationIds: string[]) => prisma.practiceMembership.update({
    where: { practiceId_userId: { practiceId, userId: staff.id } },
    data: { calendarAccessOverride: {
      view: { allLocations: false, unassigned: false, locationIds: [eastId, westId] },
      change: { allLocations: false, unassigned: false, locationIds },
    } },
  })

  await withBrowserFixtureCleanup(async () => {
    guestContext = await browser.newContext({ viewport: page.viewportSize() })
    const clientPage = await guestContext.newPage()
    const clientMain = clientPage.getByRole("main")
    await prisma.$transaction(users.map((user) => prisma.user.create({ data: {
      ...user, emailVerified: new Date(),
      legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({ documentKey: key, documentVersion: version })) },
    } })))
    await prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Synthetic scoped waitlist", timezone: "UTC",
      bookingPolicy: { create: { approvalMode: "AUTO_CONFIRM", enabled: true, maxAdvanceDays: 365 } },
      memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: staff.id, role: "STAFF" }] },
      fixedLocations: { create: [
        { id: eastId, name: "East studio", published: true, timezone: "UTC", weeklyHours: [{ dayOfWeek, startMinute: 900, endMinute: 1020 }] },
        { id: westId, name: "West studio", published: true, timezone: "America/Phoenix", weeklyHours: [{ dayOfWeek, startMinute: 480, endMinute: 600 }] },
      ] },
      availabilityRules: { create: { therapistId: owner.id, dayOfWeek, startMinute: 900, endMinute: 1020, timezone: "UTC" } },
    } })
    await prisma.membershipSubscription.create({ data: {
      userId: owner.id, stripeSubscriptionId: `venue-staff-sub-${run}`, stripeCustomerId: `venue-staff-customer-${run}`,
      membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
    } })
    const service = await prisma.serviceType.create({ data: {
      practiceId, name: "Synthetic massage", durationMinutes: 30, variants: { create: { name: "Standard", durationMinutes: 30 } },
    }, include: { variants: true } })
    const practiceClient = await prisma.practiceClient.create({ data: { practiceId, userId: client.id, displayName: client.name } })
    await prisma.bookingWaitlistEntry.create({ data: {
      practiceId, practiceClientId: practiceClient.id, primaryServiceVariantId: service.variants[0].id, requestedPressureLevel: 3,
      preferredLocationId: eastId, locationPreference: "PREFERRED",
      createdById: client.id,
    } })
    await installSignedInSessionCookie(page.context(), baseURL, staff)
    await installSignedInSessionCookie(guestContext, baseURL, client)
    await changeGrant([eastId, westId])
    await page.goto(requests)
    await sendForm().getByLabel("Opening location").selectOption(westId)
    await sendForm().getByLabel("Opening start").fill(`${dateKey}T08:00`)
    await sendForm().getByLabel("Selection reason").fill("Client is available at either venue")
    await changeGrant([eastId])
    await sendForm().getByRole("button", { name: "Send opening" }).click()
    await expect(page.locator("main:visible").getByText(/Check the entry, time, and provider/)).toBeVisible()
    await expect(sendForm().getByLabel("Opening location")).toHaveCount(0)
    await expect(sendForm().getByText(/UTC at East studio/)).toBeVisible()

    await changeGrant([westId])
    await page.goto(requests)
    await expect(sendForm().getByText(/America\/Phoenix at West studio/)).toBeVisible()
    await sendForm().getByLabel("Opening start").fill(`${dateKey}T08:00`)
    await sendForm().getByLabel("Selection reason").fill("Client is available at either venue")
    await sendForm().getByRole("button", { name: "Send opening" }).click()
    await expect(page.locator("main:visible").getByText("Waitlist opening queued.")).toBeVisible()
    await expect(withdrawForm().getByText("West studio", { exact: true })).toBeVisible()

    const findLink = async () => (await readFile(mailbox, "utf8")).trim().split("\n").filter(Boolean)
      .map((line) => JSON.parse(line) as { recipient: string; data: string })
      .find(({ recipient, data }) => recipient === client.email && data.includes("/appointment-waitlist/openings/"))
      ?.data.match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)?.[0]
    await expect.poll(findLink).toBeTruthy()
    const opening = (await findLink())!
    await clientPage.goto(opening)
    await expect(clientMain.getByText("West studio", { exact: true }).first()).toBeVisible()
    await expect(clientMain.getByText("Time zone · America/Phoenix")).toBeVisible()
    await expect(clientPage.getByText("East studio", { exact: true })).toHaveCount(0)

    await withdrawForm().getByLabel("Withdrawal reason").fill("Venue unavailable")
    await changeGrant([eastId])
    await withdrawForm().getByRole("button", { name: "Withdraw opening" }).click()
    await expect(page.locator("main:visible").getByText(/Check the entry, time, and provider/)).toBeVisible()
    await expect(withdrawForm()).toHaveCount(0)
    await clientPage.reload()
    await expect(clientMain.getByText("West studio", { exact: true }).first()).toBeVisible()

    await prisma.practiceFixedLocation.update({ where: { id: westId }, data: { published: false } })
    await clientPage.reload()
    await expect(clientPage.locator("main:visible").getByText("This waitlist opening is unavailable.", { exact: true })).toBeVisible()
    await expect(clientPage.getByText("West studio", { exact: true })).toHaveCount(0)

    // Use the next fall-back in range even when one venue just changed its clocks.
    const repeated = Array.from({ length: 363 }, (_, index) =>
      new Date(Date.now() + (index + 2) * 86_400_000).toISOString().slice(0, 10))
      .flatMap((date) => ["America/New_York", "Europe/London"].map((timezone) => ({
        date, timezone, bounds: availabilityIntervalBounds(date, { startMinute: 90, endMinute: 91 }, timezone),
      })))
      .find(({ bounds }) => bounds.length === 2)
    if (!repeated) throw new Error("Expected a fixed-venue clock change within the booking horizon.")
    const [first, second] = repeated.bounds
    const repeatedDay = new Date(repeated.date).getUTCDay()
    await prisma.practiceFixedLocation.update({ where: { id: westId }, data: {
      published: true, timezone: repeated.timezone, weeklyHours: [{ dayOfWeek: repeatedDay, startMinute: 60, endMinute: 180 }],
    } })
    await prisma.therapistAvailabilityRule.create({ data: {
      practiceId, therapistId: owner.id, dayOfWeek: repeatedDay, startMinute: 0, endMinute: 480, timezone: "UTC",
    } })
    await prisma.calendarEvent.create({ data: {
      practiceId, ownerUserId: owner.id, title: "First occurrence booked", kind: "PERSONAL", status: "ACTIVE", blocksAvailability: true,
      startsAt: first.startsAt, endsAt: new Date(+first.startsAt + 30 * 60_000), timezone: "UTC",
    } })
    await changeGrant([eastId, westId])
    await page.goto(requests)
    const location = sendForm().getByLabel("Opening location")
    const occurrence = sendForm().getByLabel("Repeated opening time")
    await location.selectOption(westId)
    const startTime = sendForm().getByLabel("Opening start")
    await startTime.fill(repeated.timezone === "America/New_York" ? "2027-03-14T02:30" : "2027-03-28T01:30")
    await expect(startTime).toHaveAccessibleDescription(/This time does not occur in the selected time zone/)
    await expect(startTime).toHaveJSProperty("validationMessage", "This time does not occur in the selected time zone. Choose another start time.")
    await expect(occurrence).toHaveCount(0)
    await startTime.fill(`${repeated.date}T01:30`)
    await expect(startTime).toHaveJSProperty("validationMessage", "")
    await expect(occurrence.locator("option")).toHaveText([
      "Choose which occurrence", /First occurrence \(GMT/, /Second occurrence \(GMT/,
    ])
    await occurrence.selectOption(second.startsAt.toISOString())
    await location.selectOption(eastId)
    await expect(occurrence).toHaveCount(0)
    await location.selectOption(westId)
    await expect(occurrence).toHaveValue("")
    await occurrence.selectOption(second.startsAt.toISOString())
    await sendForm().getByLabel("Selection reason").fill("The later occurrence is open")
    await sendForm().getByRole("button", { name: "Send opening" }).click()
    await expect(page.locator("main:visible").getByText("Waitlist opening queued.")).toBeVisible()
    expect(await prisma.bookingWaitlistOpeningNotice.findFirst({
      where: { entry: { practiceId }, startsAt: second.startsAt }, select: { startsAt: true, fixedLocationId: true },
    })).toEqual({ startsAt: second.startsAt, fixedLocationId: westId })
  }, () => guestContext ? [guestContext] : [], async () => {
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } })
  })
})
