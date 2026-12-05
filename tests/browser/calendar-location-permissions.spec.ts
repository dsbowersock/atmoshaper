import { randomUUID } from "node:crypto"
import { expect, test, type BrowserContext, type Locator } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { withBrowserFixtureCleanup } from "./browser-fixture-cleanup"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

async function selectLocations(form: Locator, capability: string, location?: string) {
  const group = form.getByRole("group", { name: capability })
  await group.getByLabel("Access").selectOption("selected")
  if (location) await group.getByLabel(location, { exact: true }).check()
}

test("owner defaults and explicit staff grants scope Calendar, requests, counts and stale mutations", async ({ page, context, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Calendar permissions QA needs a base URL.")
  test.setTimeout(160_000)
  const run = randomUUID()
  const practiceId = `permissions-${run}`
  const otherPracticeId = `other-${run}`
  const east = `east-${run}`
  const west = `west-${run}`
  const serviceId = `service-${run}`
  const clientId = `client-${run}`
  const owner = { id: `owner-${run}`, name: "Synthetic owner", email: `owner-${run}@example.invalid`, authSessionVersion: 0 }
  const frontDesk = { id: `staff-${run}`, name: "Synthetic front desk", email: `staff-${run}@example.invalid`, authSessionVersion: 0 }
  const start = new Date()
  start.setUTCDate(start.getUTCDate() + 2)
  start.setUTCHours(12, 0, 0, 0)
  const date = start.toISOString().slice(0, 10)
  const contexts: BrowserContext[] = []
  const permissionsPath = `/calendar/team/permissions?practice=${practiceId}`
  const requestsPath = `/calendar/requests?practice=${practiceId}`
  const calendarPath = `/calendar?practice=${practiceId}&date=${date}`
  const eastRequestId = `east-request-${run}`
  const classEvent = `class-${run}`
  const openHours = [{ dayOfWeek: start.getUTCDay(), startMinute: 540, endMinute: 1080 }]

  await withBrowserFixtureCleanup(async () => {
    const staffContext = await browser.newContext({ viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC",
      isMobile: test.info().project.use.isMobile, hasTouch: test.info().project.use.hasTouch })
    contexts.push(staffContext)
    for (const user of [owner, frontDesk]) {
      await prisma.user.create({ data: {
        ...user, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
          documentKey: document.key, documentVersion: document.version,
        })) },
      } })
    }
    await prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Synthetic locations practice", timezone: "UTC",
      memberships: { create: [{ userId: owner.id, role: "OWNER" }, { userId: frontDesk.id, role: "STAFF" }] },
      fixedLocations: { create: [
        { id: east, name: "East studio", timezone: "UTC", weeklyHours: openHours, published: true },
        { id: west, name: "West studio", timezone: "UTC", weeklyHours: openHours, published: true },
      ] },
      availabilityRules: { create: { therapistId: owner.id, dayOfWeek: start.getUTCDay(), startMinute: 540, endMinute: 1080, timezone: "UTC" } },
      serviceTypes: { create: { id: serviceId, name: "Synthetic massage", durationMinutes: 30, variants: {
        create: { name: "Initial", durationMinutes: 30, priceCents: 5500 },
      } } },
      clients: { create: { id: clientId, displayName: "Synthetic appointment client" } },
    } })
    await prisma.practice.create({ data: {
      id: otherPracticeId, slug: otherPracticeId, name: "Other private practice", timezone: "UTC",
      memberships: { create: { userId: owner.id, role: "OWNER" } },
      fixedLocations: { create: { name: "Foreign private studio", timezone: "UTC", weeklyHours: openHours } },
    } })
    for (const [index, row] of [
      { id: eastRequestId, location: east, venue: "East studio", title: "East appointment" },
      { id: `west-request-${run}`, location: west, venue: "West studio", title: "West appointment" },
      { id: `legacy-request-${run}`, location: null, venue: null, title: "Unassigned appointment" },
    ].entries()) {
      const startsAt = new Date(+start + index * 60 * 60_000)
      const endsAt = new Date(+startsAt + 30 * 60_000)
      await prisma.calendarEvent.create({ data: {
        practiceId, ownerUserId: owner.id, kind: "APPOINTMENT", title: row.title, startsAt, endsAt, timezone: "UTC", status: "REQUESTED",
        appointment: { create: {
          id: row.id, practiceId, therapistId: owner.id, practiceClientId: clientId, serviceTypeId: serviceId,
          startsAt, endsAt, status: "REQUESTED", fixedLocationId: row.location, bookingLocation: row.venue,
        } },
      } })
    }
    await prisma.calendarEvent.create({ data: {
      id: classEvent, practiceId, ownerUserId: owner.id, kind: "CLASS", title: "Unassigned class",
      startsAt: new Date(+start + 3 * 60 * 60_000), endsAt: new Date(+start + 4 * 60 * 60_000), timezone: "UTC", status: "CONFIRMED",
      class: { create: { instructorId: owner.id, capacity: 6 } },
    } })

    await installSignedInSessionCookie(context, baseURL, owner)
    await installSignedInSessionCookie(staffContext, baseURL, frontDesk)
    const staff = await staffContext.newPage()
    const staffMain = staff.locator("main:visible")
    await staff.goto(requestsPath)
    await expect(staffMain.getByText("East studio", { exact: true })).toBeVisible()
    await expect(staffMain.getByText("West studio", { exact: true })).toBeVisible()
    expect(await (await staff.request.get("/api/calendar/sidebar-context")).json()).toMatchObject({ pendingAppointmentRequestCount: 3 })
    await staff.goto(permissionsPath)
    await expect(staffMain.getByRole("button", { name: "Save permissions" })).toHaveCount(0)
    await expect(staffMain.getByText("West studio", { exact: true })).toHaveCount(0)
    await staff.goto(`/calendar?practice=${otherPracticeId}`)
    await expect(staffMain.getByText("Other private practice", { exact: true })).toHaveCount(0)

    await page.goto(permissionsPath)
    const defaults = page.getByRole("form", { name: "Staff defaults" })
    await expect(page.getByText("Foreign private studio", { exact: true })).toHaveCount(0)
    await selectLocations(defaults, "Calendar visibility", "East studio")
    await selectLocations(defaults, "Booking changes")
    await defaults.getByRole("button", { name: "Save permissions" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Calendar permissions saved." })).toBeVisible()

    await staff.goto(requestsPath)
    await expect(staffMain.getByText("East studio", { exact: true })).toBeVisible()
    await expect(staffMain.getByText("West studio", { exact: true })).toHaveCount(0)
    await expect(staffMain.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(0)
    expect(await (await staff.request.get("/api/calendar/sidebar-context")).json()).toMatchObject({ pendingAppointmentRequestCount: 1 })
    await staff.goto(calendarPath)
    await expect(staffMain.getByText("East appointment", { exact: true }).first()).toBeVisible()
    await expect(staffMain.getByText("West appointment", { exact: true })).toHaveCount(0)
    await expect(staffMain.getByText("Unassigned appointment", { exact: true })).toHaveCount(0)
    await staff.goto(`/calendar/classes/${classEvent}`)
    await expect(staffMain.getByRole("heading", { name: "Class roster unavailable" })).toBeVisible()

    const explicit = page.getByRole("form", { name: "Synthetic front desk" })
    await selectLocations(explicit, "Calendar visibility", "West studio")
    await selectLocations(explicit, "Booking changes", "West studio")
    await explicit.getByRole("button", { name: "Save permissions" }).click()
    await expect(page).toHaveURL(/saved=2$/)
    await expect(page.getByRole("status").filter({ hasText: "Calendar permissions saved." })).toBeVisible()
    await staff.goto(requestsPath)
    await expect(staffMain.getByText("West studio", { exact: true })).toBeVisible()
    await expect(staffMain.getByText("East studio", { exact: true })).toHaveCount(0)
    await expect(staffMain.getByRole("button", { name: "Confirm", exact: true })).toBeVisible()
    await staff.goto(`/calendar/new/appointment?practice=${practiceId}&startsAt=${date}T16:30`)
    await expect(staffMain.getByLabel("Appointment location")).toHaveValue(west)
    await expect(staffMain.getByLabel("Appointment location").locator("option")).toHaveText(["West studio"])
    await staffMain.getByRole("button", { name: "Create appointment", exact: true }).click()
    await expect(staff).toHaveURL(/\/calendar\?practice=/)
    expect(await prisma.appointment.count({ where: { practiceId, fixedLocationId: west, status: "CONFIRMED" } })).toBe(1)

    await staff.goto(`/calendar/new/appointment?practice=${practiceId}&startsAt=${date}T17:30`)
    const staleForm = staffMain.getByRole("button", { name: "Create appointment", exact: true })
    await expect(staleForm).toBeVisible()
    await explicit.getByRole("group", { name: "Calendar visibility" }).getByLabel("Access").selectOption("inherit")
    await explicit.getByRole("group", { name: "Booking changes" }).getByLabel("Access").selectOption("inherit")
    await explicit.getByRole("button", { name: "Save permissions" }).click()
    await expect(page).toHaveURL(/saved=3$/)
    await expect(page.getByRole("status").filter({ hasText: "Calendar permissions saved." })).toBeVisible()
    await staleForm.click()
    await expect(staffMain.getByText("You do not have permission to change bookings at this location.")).toBeVisible()
    expect(await prisma.appointment.count({
      where: { practiceId, fixedLocationId: west, startsAt: new Date(`${date}T17:30:00.000Z`) },
    })).toBe(0)
    expect(await prisma.appointment.count({ where: { practiceId, fixedLocationId: west, status: "CONFIRMED" } })).toBe(1)
    expect(await (await staff.request.get("/api/calendar/sidebar-context")).json()).toMatchObject({ pendingAppointmentRequestCount: 1 })
  }, () => contexts, async () => {
    await prisma.practice.deleteMany({ where: { id: { in: [practiceId, otherPracticeId] } } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [owner.id, frontDesk.id] } } })
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, frontDesk.id] } } })
  })
})

test("staff authorize refunds only for a visible, settled receipt from an entitled original merchant", async ({ page, context, browser, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized() || process.env.ATMO_REFUND_AUTHORIZATION_QA !== "1",
    "Requires disposable Browser-QA PostgreSQL and synthetic Stripe and Square receipt configuration.")
  if (!baseURL) throw new Error("Refund authorization QA needs a base URL.")
  test.setTimeout(120_000)
  const run = randomUUID().replaceAll("-", "")
  const [owner, staff, buyer] = ["Owner", "Reception", "Buyer"].map((name) => ({
    id: `refund-${name}-${run}`, name: `Synthetic ${name}`, email: `refund-${name}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const practiceId = `refund-${run}`
  const north = `north-${run}`
  const south = `south-${run}`
  const serviceTypeId = `service-${run}`
  const practiceClientId = `client-${run}`
  const membershipId = `reception-${run}`
  const stripeMerchantRef = `stripe-merchant-${run}`
  const squareMerchantRef = `square-merchant-${run}`
  const stripeAccountId = `acct_${run}`
  const squareSellerId = `seller-${run}`
  const squareLocationId = `square-location-${run}`
  const stripePaymentIntent = `pi_${run}`
  const squarePaymentId = `sq-payment-${run}`
  const stripeAppointmentId = `stripe-appointment-${run}`
  const squareAppointmentId = `square-appointment-${run}`
  const stripePath = `/calendar/reception-payments?practice=${practiceId}&appointment=${stripeAppointmentId}`
  const squarePath = `/calendar/square-appointment-payment?practice=${practiceId}&appointment=${squareAppointmentId}`
  const contexts: BrowserContext[] = []
  const tomorrow = Date.now() + 24 * 60 * 60_000
  const users = [owner, staff, buyer]

  await withBrowserFixtureCleanup(async () => {
    for (const identity of [staff, buyer]) {
      const roleContext = await browser.newContext({
        viewport: page.viewportSize(), locale: "en-US", timezoneId: "UTC",
        isMobile: test.info().project.use.isMobile, hasTouch: test.info().project.use.hasTouch,
      })
      contexts.push(roleContext)
      await installSignedInSessionCookie(roleContext, baseURL, identity)
    }
    const refundAuditCount = (provider: "stripe" | "square") => prisma.calendarAuditLog.count({
      where: { practiceId, action: "APPOINTMENT_REFUND_AUTHORIZED", metadata: { path: ["provider"], equals: provider } },
    })
    await prisma.$transaction([
      ...users.map((user) => prisma.user.create({ data: {
        ...user, emailVerified: new Date(), legalAcceptances: { create: requiredLegalDocumentsForEvent("registration")
          .map((document) => ({ documentKey: document.key, documentVersion: document.version })) },
      } })),
      prisma.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Synthetic refund practice", timezone: "UTC",
        memberships: { create: [{ userId: owner.id, role: "OWNER" }, { id: membershipId, userId: staff.id, role: "STAFF" }] },
        fixedLocations: { create: [{ id: north, name: "North studio", timezone: "UTC", weeklyHours: [] },
          { id: south, name: "South studio", timezone: "UTC", weeklyHours: [] }] },
        clients: { create: { id: practiceClientId, userId: buyer.id, displayName: buyer.name } },
        serviceTypes: { create: { id: serviceTypeId, name: "Synthetic service", durationMinutes: 30 } },
        stripeMerchant: { create: {
          id: stripeMerchantRef, accountId: stripeAccountId, livemode: false, kind: "EXISTING_STANDARD", collectionEnabled: false,
        } },
        squareMerchant: { create: {
          id: squareMerchantRef, merchantId: squareSellerId, mode: "sandbox", applicationId: "synthetic-refund-app",
          locationId: squareLocationId, locationName: "Synthetic Square location", sellerName: "Original Square business",
        } },
      } }),
      prisma.practiceStripeReceptionGrant.create({ data: { membershipId, merchantId: stripeMerchantRef } }),
      prisma.practiceSquareReceptionGrant.create({ data: { membershipId, merchantId: squareMerchantRef } }),
      ...([
        { id: stripeAppointmentId, fixedLocationId: north, stripe: true, seller: "Original Stripe business" },
        { id: squareAppointmentId, fixedLocationId: south, stripe: false, seller: "Original Square business" },
      ].map(({ id, fixedLocationId, stripe, seller }, index) => {
        const startsAt = new Date(tomorrow + index * 60 * 60_000)
        const endsAt = new Date(+startsAt + 30 * 60_000)
        return prisma.calendarEvent.create({ data: {
          id: `event-${id}`, practiceId, ownerUserId: owner.id, kind: "APPOINTMENT", title: "Synthetic paid appointment",
          startsAt, endsAt, timezone: "UTC", status: "CONFIRMED",
          appointment: { create: {
            id, practiceId, therapistId: owner.id, practiceClientId, serviceTypeId, startsAt, endsAt, status: "CONFIRMED",
            fixedLocationId, originalMerchantPracticeId: practiceId, originalMerchantLabel: seller, servicePriceCents: 5500, serviceCurrency: "USD",
            ...(stripe ? {
              originalStripeMerchantId: stripeMerchantRef, stripePayment: { create: {
                merchantAccountId: stripeAccountId, livemode: false, amountCents: 5500, currency: "usd",
                paymentIntentId: stripePaymentIntent, paidAt: new Date(), sellerName: seller,
              } },
            } : {
              originalSquareMerchantId: squareMerchantRef, squarePayment: { create: {
                merchantRef: squareMerchantRef, merchantId: squareSellerId, locationId: squareLocationId, mode: "sandbox",
                amountCents: 5500, currency: "USD", orderId: `sq-order-${run}`, paymentId: squarePaymentId, paidAt: new Date(), sellerName: seller,
              } },
            }),
          } },
        } })
      })),
    ])

    await installSignedInSessionCookie(context, baseURL, owner)
    const staffPage = await contexts[0].newPage()
    const buyerPage = await contexts[1].newPage()
    const authorize = (target: typeof page) => target.getByRole("button", { name: "Authorize refund", exact: true })
    const amount = (target: typeof page) => target.getByRole("spinbutton", { name: "Refund amount (USD)", exact: true })
    const status = (target: typeof page, message: string) =>
      target.getByRole("status").filter({ hasText: message, visible: true })
    const authorized = (target: typeof page, business: string) => status(target, `$12.50 authorized for ${business}.`)
    const denied = (target: typeof page) =>
      target.getByRole("alert").filter({ hasText: "This refund authorization is unavailable", visible: true })

    await staffPage.goto(stripePath)
    await expect(status(staffPage, "Stripe confirmed payment to Original Stripe business.")).toBeVisible()
    await expect(authorize(staffPage)).toHaveCount(0)
    await page.goto(`/calendar/team/permissions?practice=${practiceId}`)
    const form = page.getByRole("form", { name: staff.name, exact: true })
    const refundGrant = form.getByRole("group", { name: "Authorize refunds", exact: true })
    const refundScope = refundGrant.getByRole("combobox")
    await selectLocations(form, "Booking changes")
    await selectLocations(form, "Authorize refunds", "North studio")
    await form.getByRole("button", { name: "Save permissions" }).click()
    await expect(page).toHaveURL(/saved=1$/)
    await staffPage.goto(squarePath)
    await expect(status(staffPage, "Square confirmed payment to Original Square business.")).toBeVisible()
    await expect(authorize(staffPage)).toHaveCount(0)

    await staffPage.goto(stripePath)
    await amount(staffPage).fill("12.50")
    await refundScope.selectOption("inherit")
    await form.getByRole("button", { name: "Save permissions" }).click()
    await expect(page).toHaveURL(/saved=2$/)
    await authorize(staffPage).click()
    await expect(denied(staffPage)).toBeVisible()
    expect(await refundAuditCount("stripe")).toBe(0)

    await selectLocations(form, "Authorize refunds", "North studio")
    await refundGrant.getByLabel("South studio", { exact: true }).check()
    await form.getByRole("button", { name: "Save permissions" }).click()
    await expect(page).toHaveURL(/saved=3$/)

    const retry = await contexts[0].newPage()
    await Promise.all([staffPage.goto(stripePath), retry.goto(stripePath)])
    await Promise.all([staffPage, retry].map((target) => amount(target).fill("12.50")))
    await Promise.all([staffPage, retry].map((target) => authorize(target).click()))
    await Promise.all([staffPage, retry].map((target) => expect(authorized(target, "Original Stripe business")).toBeVisible()))
    await expect(staffPage.getByText(stripePaymentIntent, { exact: true }).filter({ visible: true })).toBeVisible()
    await expect(staffPage.getByText("$55.00", { exact: true }).filter({ visible: true })).toBeVisible()

    await staffPage.goto(squarePath)
    await amount(staffPage).fill("12.50")
    await prisma.practiceSquareReceptionGrant.delete({ where: { membershipId_merchantId: { membershipId, merchantId: squareMerchantRef } } })
    await authorize(staffPage).click()
    await expect(denied(staffPage)).toBeVisible()
    expect(await refundAuditCount("square")).toBe(0)
    await prisma.practiceSquareReceptionGrant.create({ data: { membershipId, merchantId: squareMerchantRef } })
    await staffPage.goto(squarePath)
    await amount(staffPage).fill("12.50")
    await authorize(staffPage).click()
    await expect(authorized(staffPage, "Original Square business")).toBeVisible()
    await expect(staffPage.getByText(squarePaymentId, { exact: true }).filter({ visible: true })).toBeVisible()

    await buyerPage.goto(`/calendar/square-appointment-payment?appointment=${squareAppointmentId}`)
    await expect(status(buyerPage, "Square confirmed payment to Original Square business.")).toBeVisible()
    await expect(buyerPage.getByRole("heading", { name: "Refund authorization" })).toHaveCount(0)
    await expect(buyerPage.getByText(squarePaymentId, { exact: true })).toHaveCount(0)

    const audit = await prisma.calendarAuditLog.findMany({ where: { practiceId, action: "APPOINTMENT_REFUND_AUTHORIZED" } })
    expect(audit).toHaveLength(2)
    const expectedRefunds = [
      { provider: "stripe", eventId: `event-${stripeAppointmentId}`, merchantRef: stripeMerchantRef },
      { provider: "square", eventId: `event-${squareAppointmentId}`, merchantRef: squareMerchantRef },
    ]
    expect(audit).toEqual(expect.arrayContaining(expectedRefunds.map(({ provider, eventId, merchantRef }) => expect.objectContaining({
      eventId, actorUserId: staff.id,
      metadata: expect.objectContaining({ provider, merchantRef, amountCents: 1250, paidAmountCents: 5500, currency: "USD" }),
    }))))
    expect(await prisma.appointmentStripePayment.findUnique({ where: { appointmentId: stripeAppointmentId } }))
      .toMatchObject({ merchantAccountId: stripeAccountId, amountCents: 5500, currency: "usd", paymentIntentId: stripePaymentIntent, paidAt: expect.any(Date) })
    expect(await prisma.appointmentSquarePayment.findUnique({ where: { appointmentId: squareAppointmentId } }))
      .toMatchObject({ merchantId: squareSellerId, locationId: squareLocationId, amountCents: 5500, currency: "USD", paymentId: squarePaymentId, paidAt: expect.any(Date) })
  }, () => contexts, async () => {
    await prisma.appointmentStripePayment.deleteMany({ where: { appointmentId: stripeAppointmentId } })
    await prisma.appointmentSquarePayment.deleteMany({ where: { appointmentId: squareAppointmentId } })
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practiceStripeMerchant.deleteMany({ where: { practiceId } })
    await prisma.practiceSquareMerchant.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } })
    await prisma.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } })
  })
})
