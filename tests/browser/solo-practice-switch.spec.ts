import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { devices, expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test"
import { calendarDateParts, dateAtMinute } from "../../lib/calendar.js"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"
import { startSoloPracticePaymentFixture } from "./solo-practice-switch-payment"

const timeZone = "America/New_York"
const service = "Synthetic recovery massage"
const variant = "Focused visit"
const policy = "Please give one day’s notice if you need to cancel."

test.use({ timezoneId: timeZone, locale: "en-US" })

async function previewImport(page: Page, type: string, rows: string[]) {
  await page.getByLabel("Record type").selectOption(type)
  const file = page.getByLabel("CSV file")
  await expect(file).toBeEnabled()
  await file.setInputFiles({ name: type + ".csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) })
  await page.getByRole("button", { name: "Preview import" }).click()
  return page.getByRole("table", { name: "Import preview" })
}

async function applyImport(page: Page, receipt: string) {
  await page.getByRole("button", { name: "Import ready rows" }).click()
  await expect(page.getByRole("status").filter({ hasText: receipt })).toBeVisible()
}

/** The booking picker renders before its controls hydrate. Wait for observable selection. */
async function bookingTimes(page: Page, day: string) {
  const serviceChoice = page.getByRole("button", { name: /Focused visit.*\$72\.00/ })
  await expect(async () => {
    if (await serviceChoice.getAttribute("aria-pressed") !== "true") await serviceChoice.click()
    await expect(serviceChoice).toHaveAttribute("aria-pressed", "true", { timeout: 500 })
  }).toPass({ timeout: 8000 })
  await page.getByRole("button", { name: "Continue", exact: true }).click()
  await page.getByRole("button", { name: "Choose time", exact: true }).click()
  const datePicker = page.getByRole("button", { name: "Choose availability date" })
  const dayColumn = page.locator(`[data-public-booking-day="${day}"]`)
  await expect(datePicker).toBeVisible()
  if (!(await dayColumn.isVisible())) {
    await datePicker.click()
    await page.locator(`[role="gridcell"][data-day="${day}"] button`).click()
  }
  await expect(dayColumn).toBeVisible()
  const dayIndex = await dayColumn.evaluate((header) => Array.from(header.parentElement!.children).indexOf(header))
  // The header and time slots use two adjacent grids with the same column order.
  return dayColumn.locator("..").locator("xpath=following-sibling::div[1]").locator(":scope > div").nth(dayIndex)
}

async function chooseSlot(day: Locator, range: RegExp) {
  await day.getByRole("button", { name: range }).click()
}

async function openAccountBooking(page: Page) {
  await page.getByRole("link", { name: "Manage booking" }).click()
  await expect(page).toHaveURL(/\/calendar\/my-bookings\?appointment=/)
  return page.url()
}

function bookingDetails(page: Page) {
  return page.getByRole("list").filter({ hasText: /Arrival /, visible: true })
}

async function readSwitchMail(mailbox: string, run: string) {
  const contents = await readFile(mailbox, "utf8").catch((error: NodeJS.ErrnoException) => {
    // The mail sink creates its capture file on the first delivery.
    if (error.code === "ENOENT") return ""
    throw error
  })
  return contents.trim().split("\n").filter(Boolean)
    .map((line) => JSON.parse(line) as { recipient: string; data: string })
    .filter(({ recipient }) => recipient.includes(run))
}

/** Compare the staff event on the day grid with the rendered hour markers. */
async function expectCalendarReservation(page: Page, event: Locator, startsAt: string, endsAt: string) {
  const reservation = event.locator("..")
  const slot = (time: string) => page.locator(`.fc-timegrid-slot-lane[data-time="${time}:00"]`).filter({ visible: true })
  await expect(event).toBeVisible()
  await expect.poll(async () => {
    const [box, from, until] = await Promise.all([reservation.boundingBox(), slot(startsAt).boundingBox(), slot(endsAt).boundingBox()])
    return box && from && until ? Math.max(Math.abs(box.y - from.y), Math.abs(box.y + box.height - until.y)) : Infinity
  }).toBeLessThanOrEqual(3)
}

test("an independent practice switches its scheduling and booking to a practice-owned link", async ({ page, context, browser, baseURL, isMobile }) => {
  const authorized = isBrowserQaDatabaseTargetAuthorized()
  const mailbox = process.env.ATMO_WAITLIST_QA_MAILBOX?.trim()
  // Running this spec with either payment input opts into the complete local journey.
  const requireFull = process.env.ATMO_SOLO_SWITCH_REQUIRE_FULL === "1"
    || Boolean(process.env.ATMO_SOLO_SWITCH_STRIPE_PORT || process.env.ATMO_SOLO_SWITCH_CLOCK)
  if (requireFull) {
    const web = baseURL && new URL(baseURL)
    if (!authorized || !web || web.protocol !== "http:" || web.hostname !== "127.0.0.1"
      || new URL(process.env.DATABASE_URL!).hostname !== "127.0.0.1"
      || new URL(process.env.DIRECT_URL!).hostname !== "127.0.0.1") {
      throw new Error("The complete solo practice switch requires authorized loopback Browser QA.")
    }
    if (!mailbox || !process.env.ATMO_SOLO_SWITCH_STRIPE_PORT || !process.env.ATMO_SOLO_SWITCH_CLOCK) {
      throw new Error("The complete solo practice switch requires the SMTP mailbox, Stripe fixture port, and fixture clock.")
    }
  } else {
    test.skip(!authorized, "Requires an explicitly approved disposable Browser-QA database.")
    test.info().annotations.push({ type: "coverage", description: "Partial solo practice switch without synthetic reception payment." })
  }
  if (!baseURL) throw new Error("Solo practice switch QA needs a base URL.")
  test.setTimeout(240_000)

  const run = randomUUID()
  const studio = "Synthetic Solo Studio " + run
  const owner = { id: `owner-${run}`, name: "Synthetic sole practitioner", email: `owner-${run}@example.invalid`, authSessionVersion: 0 }
  const buyer = { id: `buyer-${run}`, name: "Synthetic returning client", email: `buyer-${run}@example.invalid`, authSessionVersion: 0 }
  const waiters = [1, 2, 3].map((number) => ({
    id: `waiter-${number}-${run}`, name: `Synthetic waitlist client ${number}`,
    email: `waiter-${number}-${run}@example.invalid`, authSessionVersion: 0,
  }))
  const users = [owner, buyer, ...waiters]
  const legacyEmail = `legacy-${run}@example.invalid`
  // Anchor to the practice date, then advance calendar days across DST changes.
  const today = new Date(`${calendarDateParts(new Date(), timeZone).date}T00:00:00.000Z`)
  const date = (offset: number) => {
    const day = new Date(today)
    day.setUTCDate(day.getUTCDate() + offset)
    return day.toISOString().slice(0, 10)
  }
  const firstDay = date(2)
  const movedDay = date(3)
  const rebookDay = date(5)
  const iso = (day: string, minutes: number) => dateAtMinute(day, minutes, timeZone).toISOString()
  const profile = {
    ...devices[isMobile ? "Pixel 7" : "Desktop Chrome"], viewport: page.viewportSize(), locale: "en-US", timezoneId: timeZone,
  }
  const customer = await browser.newContext(profile)
  const waiterContexts: BrowserContext[] = []
  let paymentFixture: Awaited<ReturnType<typeof startSoloPracticePaymentFixture>> = null
  let practiceId: string | null = null

  try {
    const payments = await startSoloPracticePaymentFixture()
    paymentFixture = payments
    if (requireFull && !payments) throw new Error("The complete solo practice switch requires the Stripe fixture.")
    const sessionAge = payments ? 7 * 24 * 60 * 60 : undefined
    const client = await customer.newPage()
    await prisma.$transaction([
      ...users.map((actor) => prisma.user.create({ data: {
        ...actor, emailVerified: new Date(),
        legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
          documentKey: document.key, documentVersion: document.version,
        })) },
      } })),
      prisma.membershipSubscription.create({ data: {
        userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
        membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      } }),
      prisma.userPreference.create({ data: { userId: owner.id, calendarPreferences: { defaultRange: "day", showCancelledEvents: true } } }),
    ])
    await installSignedInSessionCookie(context, baseURL, owner, sessionAge)
    await installSignedInSessionCookie(customer, baseURL, buyer, sessionAge)

    await test.step("Create a solo workspace with pay at appointment", async () => {
      await page.goto("/calendar?setup=independent")
      await page.getByLabel("Practice name", { exact: true }).fill(studio)
      await page.getByLabel("Professional name", { exact: true }).fill(owner.name)
      await page.getByRole("radio", { name: "Pay at the appointment, including cash" }).check()
      await page.getByRole("button", { name: "Finish setup" }).click()
      await expect(page.getByText("Practice setup saved. Clients can pay at the appointment, including cash.")).toBeVisible()
    })
    practiceId = new URL(page.url()).searchParams.get("practice")
    if (!practiceId) throw new Error("Practice setup did not select the new workspace.")
    const workspace = "?practice=" + encodeURIComponent(practiceId)
    const calendarPath = (day: string) => `/calendar${workspace}&view=practice&date=${day}`
    const importPath = "/calendar/import" + workspace
    const settingsPath = "/calendar/booking" + workspace

    await test.step("Preview and import clients, a service, dated shifts, and an upcoming appointment", async () => {
      const entry = page.getByRole("link", { name: "Import records", exact: true })
      await page.evaluate(() => document.fonts.ready.then(() => {}))
      if (isMobile) await entry.tap()
      else await entry.click()
      await expect(page).toHaveURL(importPath)

      const clients = await previewImport(page, "clients", [
        "name,email,phone",
        `Synthetic migration client,${legacyEmail},202-555-0101`,
        `Duplicate client,${legacyEmail},`,
        "Invalid client,bad-email,",
      ])
      await expect(clients.getByRole("row", { name: /^2 / })).toContainText("Ready")
      await expect(clients.getByRole("row", { name: /^3 / })).toContainText("Duplicate in this file")
      await expect(clients.getByRole("row", { name: /^4 / })).toContainText("Invalid email")
      await applyImport(page, "Imported 1 client")

      const services = await previewImport(page, "services", [
        "service,variant,duration_minutes,processing_minutes,buffer_before_minutes,buffer_after_minutes,price,currency",
        `${service},${variant},30,0,15,15,72.00,USD`,
      ])
      await expect(services.getByRole("row", { name: /^2 / })).toContainText("72.00 USD")
      await applyImport(page, "Imported 1 service variant")

      const shifts = await previewImport(page, "schedules", [
        "provider_email,date,start_time,end_time",
        `${owner.email},${firstDay},09:00,15:00`,
        `${owner.email},${movedDay},09:00,15:00`,
        `${owner.email},${rebookDay},09:00,15:00`,
      ])
      await expect(shifts.getByText("Ready", { exact: true })).toHaveCount(3)
      await applyImport(page, "Imported 3 staff shifts")

      await page.goto("/calendar/services" + workspace)
      const imported = page.getByRole("link", { name: new RegExp(service, "i") })
      await expect(imported).toContainText("Inactive · Internal")
      await imported.click()
      await page.getByRole("checkbox", { name: "Inactive", exact: true }).uncheck()
      await page.getByRole("checkbox", { name: "Bookable by clients" }).check()
      await page.getByRole("checkbox", { name: "Inactive variant" }).uncheck()
      await page.getByRole("checkbox", { name: "Hide from client booking" }).uncheck()
      await page.getByPlaceholder("Cancellation policy", { exact: true }).fill(policy)
      const saved = page.waitForResponse((response) => response.request().method() === "POST"
        && new URL(response.url()).pathname.startsWith("/calendar/services/"))
      await page.getByRole("button", { name: "Update service" }).click()
      expect((await saved).ok()).toBe(true)
      await page.goto("/calendar/services" + workspace)
      await expect(imported).toContainText("Active · Bookable")

      await page.goto(importPath)
      const legacyAppointment = [
        owner.email, legacyEmail, service, variant,
        iso(firstDay, 9 * 60 + 15), iso(firstDay, 9 * 60 + 45),
        iso(firstDay, 9 * 60), iso(firstDay, 10 * 60),
      ].join(",")
      const rows = [
        "provider_email,client_email,service,variant,starts_at,ends_at,reserved_from,reserved_until",
        legacyAppointment, legacyAppointment,
      ]
      const appointments = await previewImport(page, "appointments", rows)
      await expect(appointments.getByRole("row", { name: /^2 / })).toContainText("Ready")
      await expect(appointments.getByRole("row", { name: /^3 / })).toContainText("Duplicate")
      await expect(page.getByRole("checkbox", { name: "Send appointment notices" })).not.toBeChecked()
      await applyImport(page, "Imported 1 appointment")
      await previewImport(page, "appointments", rows.slice(0, 2))
      await expect(appointments.getByRole("row", { name: /^2 / })).toContainText("Already in this practice")
      await expect(page.getByRole("button", { name: "Import ready rows" })).toHaveCount(0)
      if (mailbox) expect(await readSwitchMail(mailbox, run)).toHaveLength(0)
      const additionalAppointment = [
        owner.email, legacyEmail, service, variant,
        iso(rebookDay, 9 * 60 + 15), iso(rebookDay, 9 * 60 + 45),
        iso(rebookDay, 9 * 60), iso(rebookDay, 10 * 60),
      ].join(",")
      await previewImport(page, "appointments", [rows[0], additionalAppointment])
      await page.getByRole("checkbox", { name: "Send appointment notices" }).check()
      await applyImport(page, "Queued 0 in-app and 1 email notices.")
      if (mailbox && payments) {
        await expect.poll(async () => (await readSwitchMail(mailbox, run)).map(({ recipient }) => recipient)).toEqual([legacyEmail])
      }
      await page.goto(calendarPath(firstDay))
      await expectCalendarReservation(page, page.locator(".fc-event").filter({ hasText: "Synthetic migration client" }), "09:00", "10:00")
    })

    if (payments) {
      await prisma.practiceStripeMerchant.create({ data: {
        practiceId, kind: "EXISTING_STANDARD", accountId: payments.accountId, livemode: false,
        sellerConfirmedById: owner.id, sellerIdentityKey: payments.sellerIdentityKey,
      } })
    }
    const published = await test.step("Publish the practice-owned booking page", async () => {
      await page.goto(settingsPath)
      await expect(page.getByLabel("Payment required when booking")).toHaveValue("PAY_AT_APPOINTMENT")
      const bookingRules = page.getByRole("tabpanel", { name: "Booking rules" })
      const approval = bookingRules.locator("select[name=approvalMode]")
      if (await approval.inputValue() !== "AUTO_CONFIRM") {
        await page.getByRole("combobox").filter({ hasText: "Manual approval" }).click()
        await page.getByRole("option", { name: "Auto-confirm" }).click()
        await page.getByRole("button", { name: "Save booking policy" }).click()
        await expect(approval).toHaveValue("AUTO_CONFIRM")
      }
      await page.getByRole("tab", { name: "Public page" }).click()
      await page.getByRole("checkbox", { name: owner.name }).check()
      await page.getByRole("button", { name: "Save public page settings" }).click()
      await expect(page.getByText("Public page settings saved.", { exact: true })).toBeVisible()
      await page.getByRole("button", { name: "Publish booking page", exact: true }).click()
      await expect(page.getByText("Booking page published.", { exact: true })).toBeVisible()
      const sharePath = await page.getByRole("link", { name: "Open", exact: true }).getAttribute("href")
      expect(sharePath).toMatch(/^\/book\/synthetic-solo-studio-/)
      return sharePath!
    })

    const moved = await test.step("Book without prepayment, confirm attendance, and move the booking", async () => {
      await client.goto(published)
      const day = await bookingTimes(client, firstDay)
      await expect(day.getByRole("button", { name: /^9:15\sAM–9:45\sAM$/ })).toHaveCount(0)
      await chooseSlot(day, /^11:15\sAM–11:45\sAM$/)
      await expect(client.getByText(`${service} · Payment to ${studio}`, { exact: true })).toBeVisible()
      await expect(client.getByText(new RegExp(policy))).toBeVisible()
      await client.getByRole("button", { name: "Book selected time" }).click()
      await expect(client.getByRole("heading", { name: "Appointment confirmed" })).toBeVisible()
      const original = await openAccountBooking(client)
      await expect(bookingDetails(client).getByText(/Arrival.*11:15\sAM/)).toBeVisible()
      await expect(bookingDetails(client).getByText(/Finish.*11:45\sAM/)).toBeVisible()
      await client.getByRole("button", { name: "Confirm attendance" }).click()
      await expect(client.getByText("Your confirmation was saved.")).toBeVisible()

      await page.goto(calendarPath(firstDay))
      const initialEvent = page.locator(".fc-event").filter({ hasText: buyer.name })
      await expect(initialEvent).toContainText("Client confirmed attendance")
      await expectCalendarReservation(page, initialEvent, "11:00", "12:00")
      await client.getByRole("link", { name: "Reschedule booking" }).click()
      await chooseSlot(await bookingTimes(client, movedDay), /^10:15\sAM–10:45\sAM$/)
      await client.getByRole("button", { name: "Confirm replacement" }).click()
      await expect(client.getByText("Your original appointment was released.")).toBeVisible()
      const moved = await openAccountBooking(client)
      await expect(bookingDetails(client).getByText(/Arrival.*10:15\sAM/)).toBeVisible()
      await expect(bookingDetails(client).getByText(/Finish.*10:45\sAM/)).toBeVisible()
      await client.goto(original)
      await expect(bookingDetails(client).getByText("Cancelled", { exact: true })).toBeVisible()
      await page.goto(calendarPath(movedDay))
      await expectCalendarReservation(page, page.locator(".fc-event").filter({ hasText: buyer.name }), "10:00", "11:00")
      await client.goto(moved)
      await expect(client.getByRole("link", { name: "Book again", exact: true })).toHaveCount(0)
      return moved
    })

    let nextBooking = moved
    if (payments) {
      nextBooking = await test.step("Settle the moved appointment at reception and book again after the visit", async () => {
        const appointmentId = new URL(moved).searchParams.get("appointment")
        if (!appointmentId) throw new Error("The replacement did not open its account booking.")
        const arrival = new Date(iso(movedDay, 10 * 60 + 15))
        await payments.moveClockTo(arrival)
        await client.clock.setFixedTime(arrival)
        await payments.settleAtReception(page, client, baseURL, workspace, appointmentId)
        const afterVisit = new Date(iso(movedDay, 11 * 60 + 1))
        await payments.moveClockTo(afterVisit)
        await client.clock.setFixedTime(afterVisit)
        const bookAgain = client.getByRole("link", { name: "Book again", exact: true })
        // Reload until the web process observes the fixture clock and renders the past visit.
        await expect(async () => {
          await client.goto(moved)
          await expect(bookAgain).toBeVisible({ timeout: 1000 })
        }).toPass({ timeout: 8000 })
        await bookAgain.click()
        await expect(client.getByRole("button", { name: /Focused visit.*\$72\.00/ })).toHaveAttribute("aria-pressed", "true")
        await chooseSlot(await bookingTimes(client, rebookDay), /^11:15\sAM–11:45\sAM$/)
        await client.getByRole("button", { name: "Book selected time" }).click()
        await expect(client.getByRole("heading", { name: "Appointment confirmed" })).toBeVisible()
        const rebooked = await openAccountBooking(client)
        await expect(bookingDetails(client).getByText(/Arrival.*11:15\sAM/)).toBeVisible()
        return rebooked
      })
    } else {
      await test.step.skip("Settle the moved appointment at reception and book again after the visit", () => {})
    }

    if (mailbox) {
      await test.step("Email only matching waitlist clients and let simultaneous claims secure one exact opening", async () => {
        const openingDay = payments ? rebookDay : movedDay
        const windowStart = payments ? "11:15" : "10:15"
        const windowEnd = payments ? "11:45" : "10:45"
        const timeLabel = payments ? "11:15" : "10:15"
        const registered: Page[] = []
        for (const [index, actor] of waiters.entries()) {
          const waiter = await browser.newContext(profile)
          waiterContexts.push(waiter)
          await installSignedInSessionCookie(waiter, baseURL, actor, sessionAge)
          const claimant = await waiter.newPage()
          if (payments) await claimant.clock.setFixedTime(new Date(iso(movedDay, 11 * 60 + 1)))
          await claimant.goto(published)
          await bookingTimes(claimant, openingDay)
          await claimant.getByLabel("Window 1 starts").fill(`${openingDay}T${index === 2 ? "13:15" : windowStart}`)
          await claimant.getByLabel("Window 1 ends").fill(`${openingDay}T${index === 2 ? "13:45" : windowEnd}`)
          await claimant.getByRole("button", { name: "Join waitlist" }).click()
          await expect(claimant).toHaveURL(/\/appointment-waitlist\//)
          await expect(claimant.getByText("Active", { exact: true })).toBeVisible()
          registered.push(claimant)
        }

        const claimants = registered.slice(0, 2)
        const messages = async () => (await readSwitchMail(mailbox, run)).filter(({ recipient }) => recipient !== legacyEmail)
        const cancellations = async (tab: Page) => {
          await tab.goto(nextBooking)
          const open = tab.getByRole("button", { name: "Cancel booking", exact: true })
          const confirm = tab.getByRole("button", { name: "Yes, cancel booking", exact: true })
          await expect(async () => {
            if (!(await confirm.isVisible())) await open.click()
            await expect(confirm).toBeVisible({ timeout: 500 })
          }).toPass({ timeout: 8000 })
          return confirm
        }
        const stale = await customer.newPage()
        const [cancel, replay] = await Promise.all([cancellations(client), cancellations(stale)])
        await cancel.click()
        await expect(client.getByText("Your booking was cancelled.")).toBeVisible()
        await replay.click()
        await expect(bookingDetails(stale).getByText("Cancelled", { exact: true })).toBeVisible()
        await expect.poll(async () => (await messages()).map(({ recipient }) => recipient).sort())
          .toEqual(waiters.slice(0, 2).map(({ email }) => email).sort())
        const mail = await messages()
        await Promise.all(claimants.map(async (claimant, index) => {
          const link = mail.find(({ recipient }) => recipient === waiters[index].email)?.data
            .match(/https?:\/\/[^\s]+\/appointment-waitlist\/openings\/[0-9a-f-]+/)?.[0]
          if (!link) throw new Error("The waitlist notice did not include its exact opening link.")
          const target = new URL(link)
          expect(target.origin).toBe(new URL(baseURL).origin)
          await claimant.goto(target.href)
          await expect(claimant.getByText(new RegExp(timeLabel + " AM")).first()).toBeVisible()
          await expect(claimant.getByText(policy, { exact: false }).first()).toBeVisible()
        }))
        await Promise.all(claimants.map((claimant) => claimant.getByRole("button", { name: "Book selected time" }).click()))
        for (const message of ["Appointment confirmed", "The selected appointment is no longer available"]) {
          await expect.poll(async () => (await Promise.all(claimants.map((claimant) =>
            claimant.getByText(message, { exact: false }).first().isVisible(),
          ))).filter(Boolean).length).toBe(1)
        }
        const accounts = await Promise.all(claimants.map(async (claimant) => {
          await claimant.goto("/calendar/my-bookings")
          await expect(claimant.getByRole("heading", { name: "My bookings" })).toBeVisible()
          return claimant.getByRole("link", { name: `${service} at ${studio}`, exact: true })
        }))
        const accountCounts = await Promise.all(accounts.map((booking) => booking.count()))
        expect([...accountCounts].sort()).toEqual([0, 1])
        const winnerIndex = accountCounts.indexOf(1)
        await accounts[winnerIndex].click()
        const winner = claimants[winnerIndex]
        await expect(winner).toHaveURL(/\/calendar\/my-bookings\?appointment=/)
        await expect(bookingDetails(winner).getByText(new RegExp("Arrival.*" + timeLabel))).toBeVisible()
        await page.goto(calendarPath(openingDay))
        await expect(page.locator(".fc-event").filter({ hasText: /Synthetic waitlist client/ })).toHaveCount(1)
        expect(await messages()).toHaveLength(2)
      })
    } else {
      await test.step.skip("Email only matching waitlist clients and let simultaneous claims secure one exact opening", () => {})
    }
  } finally {
    // The fixture can report a saved Stripe error after closing. Always remove synthetic rows.
    const teardown = await Promise.allSettled([customer.close(), ...waiterContexts.map((waiter) => waiter.close()), paymentFixture?.close()])
    const errors = teardown.flatMap((result) => result.status === "rejected" ? [result.reason] : [])
    try {
      const ownedPractice = practiceId ?? (await prisma.practice.findFirst({ where: { createdById: owner.id }, select: { id: true } }))?.id
      if (ownedPractice) {
        await prisma.appointmentStripeCheckoutAttempt.deleteMany({ where: { payment: { appointment: { practiceId: ownedPractice } } } })
        await prisma.appointmentStripePayment.deleteMany({ where: { appointment: { practiceId: ownedPractice } } })
        await prisma.calendarEvent.deleteMany({ where: { practiceId: ownedPractice } })
        await prisma.practiceStripeMerchant.deleteMany({ where: { practiceId: ownedPractice } })
        await prisma.practice.delete({ where: { id: ownedPractice } })
      }
      const userIds = users.map(({ id }) => id)
      await prisma.legalAcceptance.deleteMany({ where: { userId: { in: userIds } } })
      await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
      await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    } catch (error) {
      errors.push(error)
    }
    if (errors.length) throw new AggregateError(errors, "Solo practice fixture cleanup failed.")
  }
})
