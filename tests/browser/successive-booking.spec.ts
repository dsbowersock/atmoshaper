import { randomUUID } from "node:crypto"
import { expect, test, type Page } from "@playwright/test"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("clients review one successive itinerary and staff confirm all its reservations together", async ({ page, browser, baseURL }, testInfo) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
  if (!baseURL) throw new Error("Successive booking Browser-QA requires a base URL.")
  test.setTimeout(180_000)

  const id = randomUUID()
  const practiceId = `successive-${id}`
  const locationId = `office-${id}`
  const providers = ["Massage provider", "Stretch provider", "Unlisted provider"].map((name, index) => ({
    id: `visit-provider-${index}-${id}`, name, email: `visit-provider-${index}-${id}@example.invalid`, authSessionVersion: 0,
  }))
  const rooms = ["Massage room", "Stretch room"].map((name, index) => ({ id: `visit-room-${index}-${id}`, name, practiceId }))
  const massage = `visit-massage-${id}`
  const stretch = `visit-stretch-${id}`
  const secondMassage = `visit-focus-${id}`
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  const start = new Date(`${date}T15:00:00Z`)
  const weekday = start.getUTCDay()
  const mobile = testInfo.project.name === "mobile-chromium"
  const guest = await browser.newContext({
    viewport: page.viewportSize(), isMobile: mobile, hasTouch: mobile, locale: "en-US", timezoneId: "UTC",
    extraHTTPHeaders: { "x-forwarded-for": "192.0.2.200" },
  })
  const bookingPage = await guest.newPage()

  async function reviewVisit(visitor: Page, checkAvailabilityRecovery = false) {
    await visitor.goto(`/book/${practiceId}`)
    const main = visitor.locator("main:visible")
    await visitor.getByRole("button", { name: /^Massage 30 minutes/ }).click()
    await main.getByLabel("Next service").filter({ visible: true }).selectOption(stretch)
    await visitor.getByRole("button", { name: "Add service", exact: true }).click()
    await visitor.getByRole("button", { name: "Continue", exact: true }).click()
    const massageProvider = visitor.getByRole("combobox", { name: "Massage · 30 minutes" })
    const stretchProvider = visitor.getByRole("combobox", { name: "Stretch · 20 minutes" })
    await expect(massageProvider.getByRole("option")).toHaveText(["Choose a provider", "Massage provider"])
    await expect(stretchProvider.getByRole("option")).toHaveText(["Choose a provider", "Stretch provider"])
    await visitor.getByLabel("Name", { exact: true }).fill("Successive client")
    await visitor.getByLabel("Email", { exact: true }).fill(`visit-client-${id}@example.invalid`)
    await visitor.getByLabel("Phone", { exact: true }).fill("202-555-0100")
    await massageProvider.selectOption(providers[0].id)
    const chooseTime = visitor.getByRole("button", { name: "Choose time", exact: true })
    await expect(chooseTime).toBeDisabled()
    if (checkAvailabilityRecovery) {
      await visitor.route(`**/api/book/${practiceId}/sequence-options`, (route) => route.fulfill({ status: 503 }), { times: 1 })
    }
    await stretchProvider.selectOption(providers[1].id)
    if (checkAvailabilityRecovery) {
      await chooseTime.click()
      await expect(visitor.getByRole("paragraph").filter({ hasText: "Booking availability is temporarily unavailable." })).toBeVisible()
      await visitor.getByRole("button", { name: "Back", exact: true }).click()
      await expect(stretchProvider).toHaveValue(providers[1].id)
      await visitor.getByRole("button", { name: "4", exact: true }).click()
    }
    await chooseTime.click()
    const day = visitor.locator(`[data-public-booking-day="${date}"]`)
    const picker = visitor.getByRole("button", { name: "Choose availability date" })
    await expect(picker).toBeVisible()
    if (!(await day.isVisible())) {
      await picker.click()
      await visitor.locator(`[role="gridcell"][data-day="${date}"] button`).click()
    }
    await expect(day).toBeVisible()
    await visitor.getByRole("button", { name: /^3:00\sPM–4:05\sPM$/ }).click()
  }

  try {
    await prisma.$transaction(async (tx) => {
      for (const provider of providers) await tx.user.create({ data: {
        ...provider, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
          documentKey: key, documentVersion: version,
        })) },
      } })
      await tx.membershipSubscription.create({ data: {
        userId: providers[0].id, stripeSubscriptionId: `visit-sub-${id}`, stripeCustomerId: `visit-customer-${id}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
      } })
      await tx.practice.create({ data: {
        id: practiceId, slug: practiceId, name: "Successive visits practice", timezone: "UTC",
        bookingPolicy: { create: { approvalMode: "MANUAL", enabled: true } },
        memberships: { create: providers.map((provider, index) => ({ userId: provider.id, role: index === 0 ? "OWNER" : "THERAPIST" })) },
        providerBookingPolicies: { create: { providerUserId: providers[2].id, publiclyBookable: false } },
        availabilityRules: { create: providers.map((provider) => ({
          therapistId: provider.id, dayOfWeek: weekday, startMinute: 885, endMinute: 1005, timezone: "UTC",
        })) },
        fixedLocations: { create: { id: locationId, name: "Successive visits office", timezone: "UTC", published: true,
          weeklyHours: [{ dayOfWeek: weekday, startMinute: 885, endMinute: 1005 }] } },
      } })
      await tx.calendarResource.createMany({ data: rooms })
      await tx.serviceType.create({ data: {
        practiceId, name: "Massage", durationMinutes: 30, eligibleProviderIds: [providers[0].id],
        variants: { create: { id: massage, name: "30 minutes", durationMinutes: 30, bufferBeforeMinutes: 5,
          bufferAfterMinutes: 10, priceCents: 6500, resourceRequirements: { create: { resourceId: rooms[0].id } } } },
      } })
      await tx.serviceType.create({ data: {
        practiceId, name: "Stretch", durationMinutes: 20, eligibleProviderIds: [providers[1].id, providers[2].id],
        variants: { create: { id: stretch, name: "20 minutes", durationMinutes: 20, bufferBeforeMinutes: 5,
          bufferAfterMinutes: 5, priceCents: 3500, resourceRequirements: { create: { resourceId: rooms[1].id } } } },
      } })
      await tx.serviceType.create({ data: {
        practiceId, name: "Focused massage", durationMinutes: 15, eligibleProviderIds: [providers[0].id],
        variants: { create: { id: secondMassage, name: "15 minutes", durationMinutes: 15, priceCents: 2500 } },
      } })
    })
    await prisma.bookingPolicy.update({ where: { practiceId }, data: { teamSequencingEnabled: false } })
    await bookingPage.goto(`/book/${practiceId}`)
    await bookingPage.getByRole("button", { name: /^Massage 30 minutes/ }).click()
    await bookingPage.locator("main:visible").getByLabel("Next service").filter({ visible: true }).selectOption(secondMassage)
    await bookingPage.getByRole("button", { name: "Add service", exact: true }).click()
    await bookingPage.getByRole("button", { name: /^Stretch 20 minutes/ }).click()
    const continueBooking = bookingPage.getByRole("button", { name: "Continue", exact: true })
    await expect(bookingPage.getByRole("status").filter({ hasText: "No single provider offers all these services." })).toBeVisible()
    await expect(continueBooking).toBeDisabled()
    await bookingPage.getByRole("button", { name: "Remove Focused massage · 15 minutes" }).click()
    await expect(continueBooking).toBeEnabled()
    await prisma.bookingPolicy.update({ where: { practiceId }, data: { teamSequencingEnabled: true } })

    await reviewVisit(bookingPage, true)
    await expect(bookingPage.getByText("Massage provider · $65.00", { exact: true })).toBeVisible()
    await expect(bookingPage.getByText("Stretch provider · $35.00", { exact: true })).toBeVisible()
    await expect(bookingPage.getByText("Visit total $100.00", { exact: true })).toBeVisible()

    // The later price changes after the client selects the itinerary.
    await prisma.serviceVariant.update({ where: { id: stretch }, data: { priceCents: 4000 } })
    await bookingPage.getByRole("button", { name: "Request selected time" }).click()
    await expect(bookingPage.getByText(/selected appointment is no longer available/)).toBeVisible()
    const availability = await bookingPage.request.post(`/api/book/${practiceId}/sequence-options`, { data: {
      primaryServiceVariantId: massage, preferredProviderId: providers[0].id, fixedLocationId: locationId, requestedPressureLevel: 3,
      successiveServices: [{ serviceVariantId: stretch, providerId: providers[1].id }],
    } })
    expect(availability.ok()).toBe(true)
    const options = await availability.json() as { options: { startsAt: string }[] }
    expect(options.options.map(({ startsAt }) => startsAt)).toContain(start.toISOString())
    expect(JSON.stringify(options)).not.toContain("resourceIds")

    await reviewVisit(bookingPage)
    await expect(bookingPage.getByText("Visit total $105.00", { exact: true })).toBeVisible()
    await bookingPage.getByRole("button", { name: "Request selected time" }).click()
    const receipt = bookingPage.getByRole("status").filter({ hasText: "Multi-service visit requested" })
    await expect(receipt).toBeVisible()
    const management = await receipt.getByRole("link", { name: "Manage booking" }).getAttribute("href")
    if (!management) throw new Error("Expected one management link for the visit.")

    await installSignedInSessionCookie(page.context(), baseURL, providers[0])
    await page.goto(`/calendar/requests?practice=${practiceId}`)
    const requests = page.locator("main:visible")
    const visit = requests.getByText("Multi-service visit", { exact: true })
    await expect(visit).toBeVisible()
    await expect(requests.getByText(/Stretch with Stretch provider/)).toBeVisible()
    await expect(requests.getByRole("button", { name: "Confirm", exact: true })).toHaveCount(1)
    await requests.getByRole("button", { name: "Confirm", exact: true }).press("Enter")
    await expect(visit).toHaveCount(0)

    await bookingPage.goto(management)
    await expect(bookingPage.getByText("Multi-service visit", { exact: true })).toBeVisible()
    const bookedMassage = bookingPage.locator("li").filter({ hasText: "Massage · 30 minutes" })
    const bookedStretch = bookingPage.locator("li").filter({ hasText: "Stretch · 20 minutes" })
    await expect(bookedMassage).toContainText("Confirmed")
    await expect(bookedMassage).toContainText("3:30")
    await expect(bookedStretch).toContainText("Confirmed")
    await expect(bookedStretch).toContainText("3:45")
    await expect(bookedStretch).toContainText("$40.00")

    await page.goto(`/calendar?practice=${practiceId}&date=${date}`)
    await page.getByRole("button", { name: "View Only me" }).click()
    await page.getByRole("menuitem", { name: "Combined" }).click()
    await expect(page.locator(".fc-event").filter({ hasText: "Massage room" })).toBeVisible()
    await expect(page.locator(".fc-event").filter({ hasText: "Stretch room" })).toBeVisible()
  } finally {
    await guest.close()
    await prisma.calendarEvent.deleteMany({ where: { practiceId } })
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: providers.map((provider) => provider.id) } } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: providers[0].id } })
    await prisma.user.deleteMany({ where: { id: { in: providers.map((provider) => provider.id) } } })
  }
})

for (const payment of ["PAY_AT_APPOINTMENT", "FULL_PREPAYMENT"] as const) {
  test(`a signed-in purchaser changes one service with ${payment.toLowerCase().replaceAll("_", " ")}`, async ({ page, baseURL }) => {
    test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires a disposable Browser-QA database.")
    if (!baseURL) throw new Error("Itinerary change Browser-QA requires a base URL.")
    test.setTimeout(150_000)

    const id = randomUUID()
    const practiceId = `itinerary-${id}`
    const seller = "Itinerary practice"
    const people = ["Booking provider", "Itinerary client", "Other client"].map((name, index) => ({
      name, id: `itinerary-person-${index}-${id}`, email: `itinerary-person-${index}-${id}@example.invalid`, authSessionVersion: 0,
    }))
    const [provider, buyer, outsider] = people
    const [massage, stretch, longer, competingPrice, shorter] = ["Massage", "Stretch", "Extended care", "Other price", "Shorter care"].map((name, index) => ({
      name, typeId: `itinerary-type-${index}-${id}`, variantId: `itinerary-variant-${index}-${id}`,
      duration: index < 2 ? 30 : index === 4 ? 20 : 45, price: index === 1 ? 3500 : index === 3 ? 8000 : 6500,
    }))
    const [firstRoom, secondRoom] = ["First room", "Second room"].map((name, index) => ({
      id: `itinerary-room-${index}-${id}`, name, practiceId,
    }))
    const [firstId, secondId] = ["a", "b"].map((component) => `itinerary-${component}-${id}`)
    const groupId = `itinerary-group-${id}`
    const clientId = `itinerary-client-${id}`
    const merchantId = `itinerary-stripe-${id}`
    const merchantAccountId = `acct_inert_${id}`
    const fixedLocationId = `itinerary-office-${id}`
    const paid = payment === "FULL_PREPAYMENT"
    const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
    const at = (time: string) => new Date(`${date}T${time}:00Z`)
    const weekday = at("15:00").getUTCDay()
    const path = `/calendar/my-bookings?appointment=${firstId}`
    const changedSection = page.getByRole("region", { name: "Change Massage" })
    const massageRow = page.locator("li").filter({ has: page.getByText("Massage · 30 minutes", { exact: true }) })
    const stretchRow = page.locator("li").filter({ has: page.getByText("Stretch · 30 minutes", { exact: true }) })
    const holdRows = () => prisma.bookingGroup.findUniqueOrThrow({ where: { id: groupId }, include: {
      prepayment: true, appointments: { orderBy: { bookingGroupOrder: "asc" }, include: {
        event: { include: { resourceBookings: true } }, stripePayment: true, serviceItems: true,
      } },
    } })

    try {
      await prisma.$transaction(async (tx) => {
        for (const person of people) await tx.user.create({ data: {
          ...person, emailVerified: new Date(),
          legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map(({ key, version }) => ({
            documentKey: key, documentVersion: version,
          })) },
        } })
        await tx.practice.create({ data: {
          id: practiceId, name: seller, slug: practiceId, timezone: "UTC", bookingPaymentMode: payment,
          bookingPolicy: { create: { enabled: true, approvalMode: "AUTO_CONFIRM", maxAdvanceDays: 5 } },
          memberships: { create: { userId: provider.id, role: "OWNER" } },
          clients: { create: { id: clientId, userId: buyer.id, displayName: buyer.name } },
          fixedLocations: { create: { id: fixedLocationId, name: "Itinerary office", timezone: "UTC", published: true,
            weeklyHours: [{ dayOfWeek: weekday, startMinute: 840, endMinute: 1110 }] } },
          availabilityRules: { create: { therapistId: provider.id, dayOfWeek: weekday, startMinute: 840, endMinute: 1110, timezone: "UTC" } },
          ...(paid && { stripeMerchant: { create: { id: merchantId, accountId: merchantAccountId, livemode: false,
            kind: "EXISTING_STANDARD", sellerIdentityKey: "inert-itinerary-seller", sellerConfirmedById: provider.id } } }),
        } })
        await tx.calendarResource.createMany({ data: [firstRoom, secondRoom] })
        for (const service of [massage, stretch, longer, competingPrice, shorter]) {
          await tx.serviceType.create({ data: {
            id: service.typeId, practiceId, name: service.name, durationMinutes: service.duration,
            cancellationPolicy: service === longer ? "Contact us at least 12 hours before the appointment." : "Accepted original terms.",
            variants: { create: { id: service.variantId, name: `${service.duration} minutes`, durationMinutes: service.duration,
              priceCents: service.price, resourceRequirements: { create: { resourceId: service === stretch ? secondRoom.id : firstRoom.id } } } },
          } })
        }
        await tx.bookingGroup.create({ data: {
          id: groupId, practiceId, practiceClientId: clientId, requestedPressureLevel: 3, status: "CONFIRMED",
          successiveVisitOptionKey: "original itinerary acceptance",
        } })
        for (const [index, appointmentId] of [firstId, secondId].entries()) {
          const service = index === 0 ? massage : stretch
          const startsAt = at(index === 0 ? "15:00" : "15:30")
          const endsAt = at(index === 0 ? "15:30" : "16:00")
          const snapshot = { serviceTypeId: service.typeId, serviceVariantId: service.variantId,
            serviceName: service.name, serviceVariantName: "30 minutes", serviceDurationMinutes: 30,
            servicePriceCents: service.price, serviceCurrency: "USD", requestedPressureLevel: 3 }
          await tx.calendarEvent.create({ data: {
            id: `event-${appointmentId}`, practiceId, ownerUserId: provider.id, kind: "APPOINTMENT", title: service.name,
            startsAt, endsAt, timezone: "UTC", status: "CONFIRMED",
            resourceBookings: { create: { id: `reservation-${appointmentId}`,
              resourceId: index === 0 ? firstRoom.id : secondRoom.id, startsAt, endsAt } },
            appointment: { create: {
              id: appointmentId, practiceId, bookingGroupId: groupId, bookingGroupOrder: index, startsAt, endsAt,
              therapistId: provider.id, practiceClientId: clientId, status: "CONFIRMED", fixedLocationId,
              bookingTimezone: "UTC", bookingLocation: "Itinerary office", originalMerchantPracticeId: practiceId,
              originalMerchantLabel: seller, originalStripeMerchantId: paid ? merchantId : null,
              serviceCancellationPolicy: "Accepted original terms.", ...snapshot,
              serviceItems: { create: { sortOrder: index, ...snapshot } },
              ...(paid && index === 0 && { stripePayment: { create: {
                merchantAccountId, livemode: false, amountCents: 10000, currency: "usd", paymentIntentId: `pi_inert_${id}`,
                paidAt: new Date(), sellerName: seller,
              } } }),
            } },
          } })
        }
        if (paid) await tx.bookingPrepayment.create({ data: {
          bookingGroupId: groupId, anchorAppointmentId: firstId, itemCount: 2, state: "CONFIRMED",
          paymentProvider: "STRIPE", policyVersion: "full-prepayment-v1", merchantRef: merchantId, merchantAccountId,
          sellerIdentityKey: "inert-itinerary-seller", livemode: false, amountCents: 10000,
        } })
      })

      const original = await holdRows()
      await installSignedInSessionCookie(page.context(), baseURL, outsider)
      await page.goto(path)
      await expect(page.locator("main:visible").getByText("This booking is unavailable", { exact: true })).toBeVisible()
      await installSignedInSessionCookie(page.context(), baseURL, buyer)
      await page.goto(path)
      await page.getByRole("button", { name: "Change Massage", exact: true }).click()
      await changedSection.getByRole("button", { name: "Show replacement services" }).click()
      const select = changedSection.getByLabel("Replacement service")
      if (paid) await expect(select.getByRole("option", { name: /Other price/ })).toHaveCount(0)
      await select.selectOption(longer.variantId)
      const review = () => changedSection.getByRole("button", { name: "Review revised itinerary" }).click()
      const accept = () => changedSection.getByRole("button", { name: "Accept and save itinerary" }).click()
      await review()
      await expect(changedSection.getByRole("heading", { name: "Revised itinerary" })).toBeVisible()
      await expect(changedSection.getByText("Arrival", { exact: false }).last()).toContainText("3:45")

      // A second room contention can invalidate a previously accepted sequence.
      const conflictId = `itinerary-conflict-${id}`
      await prisma.calendarEvent.create({ data: {
        id: conflictId, practiceId, kind: "PERSONAL", title: "Private resource reservation", status: "CONFIRMED",
        startsAt: at("16:00"), endsAt: at("16:10"),
        resourceBookings: { create: { resourceId: secondRoom.id, startsAt: at("16:00"), endsAt: at("16:10") } },
      } })
      await accept()
      await expect(changedSection.getByRole("status")).toContainText("does not fit")
      expect(await holdRows()).toEqual(original)
      await expect(page.getByText("Private resource reservation")).toHaveCount(0)
      await prisma.calendarEvent.delete({ where: { id: conflictId } })

      await review()
      await expect(changedSection.getByText("Contact us at least 12 hours before the appointment.")).toBeVisible()
      await prisma.serviceType.update({ where: { id: longer.typeId }, data: {
        cancellationPolicy: "Contact us at least 24 hours before the appointment.",
      } })
      await prisma.serviceVariant.update({ where: { id: longer.variantId }, data: { priceCents: 7900 } })
      await accept()
      await expect(changedSection.getByRole("status")).toContainText(paid ? "service is unavailable" : "itinerary terms changed")
      expect(await holdRows()).toEqual(original)
      if (paid) await prisma.serviceVariant.update({ where: { id: longer.variantId }, data: { priceCents: 6500 } })

      await review()
      await expect(changedSection.getByText("Contact us at least 24 hours before the appointment.")).toBeVisible()
      await expect(changedSection.getByText(paid ? "$65.00" : "$79.00", { exact: true })).toBeVisible()
      if (paid) await expect(changedSection.getByText(/Already paid/)).toBeVisible()

      const stale = await page.context().newPage()
      await stale.goto(path)
      await stale.getByRole("button", { name: "Change Massage", exact: true }).click()
      await stale.getByRole("button", { name: "Show replacement services" }).click()
      await stale.getByLabel("Replacement service").selectOption(shorter.variantId)
      await stale.getByRole("button", { name: "Review revised itinerary" }).click()
      await expect(stale.getByRole("heading", { name: "Revised itinerary" })).toBeVisible()

      // Repeating the accepted action models a lost response. Another tab with an older quote may not write.
      let releaseSave!: () => void
      const pendingSave = new Promise<void>((resolve) => { releaseSave = resolve })
      await page.route((url) => url.pathname === "/calendar/my-bookings", async (route) => {
        if (route.request().method() === "POST" && route.request().headers()["next-action"]) await pendingSave
        await route.continue()
      })
      const submission = page.waitForRequest((request) => request.method() === "POST" && Boolean(request.headers()["next-action"]))
      const cancelBooking = page.getByRole("button", { name: "Cancel booking", exact: true })
      const confirmCancellation = page.getByRole("button", { name: "Yes, cancel booking" })
      if (!paid) {
        await cancelBooking.click()
        await expect(confirmCancellation).toBeVisible()
      }
      try {
        await accept()
        await expect(changedSection.getByRole("status")).toHaveText("Working on your itinerary…")
        await expect(stretchRow.getByRole("button", { name: "Change Stretch", exact: true })).toBeDisabled()
      } finally {
        releaseSave()
      }
      const request = await submission
      await expect(page.getByRole("status").filter({ hasText: "Your itinerary was updated." })).toBeVisible()
      if (!paid) {
        await expect(confirmCancellation).toHaveCount(0)
        await expect(cancelBooking).toBeVisible()
      }
      await expect(massageRow).toHaveCount(0)
      await expect(stretchRow).toContainText("3:45")
      const headers = Object.fromEntries(Object.entries(request.headers()).filter(([name]) => name !== "content-length"))
      const replay = await page.request.post(request.url(), { headers, data: request.postData() ?? "" })
      expect(replay.ok()).toBe(true)
      expect(await replay.text()).toContain("Extended care")
      await stale.getByRole("button", { name: "Accept and save itinerary" }).click()
      await expect(stale.getByRole("status").filter({ hasText: "This visit changed." })).toBeVisible()

      const revised = await holdRows()
      expect(revised.prepayment).toEqual(original.prepayment)
      expect(revised.appointments[0].stripePayment).toEqual(original.appointments[0].stripePayment)
      expect(revised.successiveVisitOptionKey).toBe(original.successiveVisitOptionKey)
      expect(revised.appointments.map(({ id, eventId }) => [id, eventId])).toEqual(original.appointments.map(({ id, eventId }) => [id, eventId]))
      expect(revised.appointments[0].serviceCancellationPolicy).toContain("24 hours")
      expect(revised.appointments[1].serviceItems).toEqual(original.appointments[1].serviceItems)
      expect(revised.appointments[1].event.resourceBookings[0].id).toEqual(original.appointments[1].event.resourceBookings[0].id)
      const history = await prisma.calendarAuditLog.findMany({ where: { practiceId, action: "calendar.appointment.itinerary_change" } })
      expect(history).toHaveLength(1)
      expect(JSON.stringify(history[0].metadata)).toContain("Accepted original terms.")
    } finally {
      await prisma.appointmentStripePayment.deleteMany({ where: { appointmentId: firstId } })
      await prisma.bookingPrepayment.deleteMany({ where: { bookingGroupId: groupId } })
      await prisma.calendarEvent.deleteMany({ where: { practiceId } })
      await prisma.practiceStripeMerchant.deleteMany({ where: { practiceId } })
      await prisma.practice.deleteMany({ where: { id: practiceId } })
      await prisma.legalAcceptance.deleteMany({ where: { userId: { in: people.map(({ id }) => id) } } })
      await prisma.user.deleteMany({ where: { id: { in: people.map(({ id }) => id) } } })
    }
  })
}
