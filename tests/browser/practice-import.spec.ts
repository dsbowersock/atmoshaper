import { randomUUID } from "node:crypto"
import { expect, test, type Route } from "@playwright/test"
import { deliverCalendarImportNotice } from "../../lib/calendar-import-notices"
import { dateAtMinute } from "../../lib/calendar.js"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { prisma } from "../../lib/prisma"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("staff preview clients and services before importing them to their practice", async ({ page, context, baseURL, isMobile }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Practice import browser QA needs a base URL.")

  const run = randomUUID()
  const staff = { id: `staff-${run}`, name: "Synthetic receptionist", email: `staff-${run}@example.invalid`, authSessionVersion: 0 }
  const owner = { id: `owner-${run}`, name: "Synthetic owner" }
  const practiceId = `practice-${run}`
  const otherPracticeId = `other-${run}`
  try {
    await prisma.$transaction([
      prisma.user.create({ data: {
        ...staff,
        emailVerified: new Date(),
        legalAcceptances: {
          create: requiredLegalDocumentsForEvent("registration").map((document) => ({
            documentKey: document.key,
            documentVersion: document.version,
          })),
        },
      } }),
      prisma.user.create({ data: owner }),
      prisma.practice.create({ data: { id: practiceId, slug: practiceId, name: "Synthetic import practice", timezone: "UTC" } }),
      prisma.practice.create({ data: { id: otherPracticeId, slug: otherPracticeId, name: "Other synthetic practice" } }),
      prisma.practiceMembership.create({ data: { practiceId, userId: staff.id, role: "STAFF" } }),
      prisma.practiceMembership.create({ data: { practiceId, userId: owner.id, role: "OWNER" } }),
      prisma.practiceClient.create({ data: { practiceId, email: "existing@example.invalid", displayName: "Existing client" } }),
      prisma.practiceClient.create({ data: { practiceId: otherPracticeId, email: "new@example.invalid", displayName: "Other practice client" } }),
      prisma.serviceType.create({ data: {
        practiceId,
        name: "Staff service",
        durationMinutes: 30,
        variants: { create: { name: "30 minutes", durationMinutes: 30 } },
      } }),
    ])
    await installSignedInSessionCookie(context, baseURL, staff)
    const today = new Date().toISOString().slice(0, 10)
    await page.goto(`/calendar?practice=${practiceId}&view=practice&date=${today}`)
    const importLink = page.getByRole("link", { name: "Import records", exact: true })
    await expect(importLink).toHaveAttribute("href", `/calendar/import?practice=${practiceId}`)
    if (isMobile) {
      // Wait for layout and the touch target to settle across Calendar hydration.
      await page.evaluate(() => document.fonts.ready.then(() => {}))
      await importLink.scrollIntoViewIfNeeded()
      await expect.poll(() => importLink.evaluate(async (link) => {
        const initial = link.getBoundingClientRect()
        const x = initial.left + initial.width / 2
        const y = initial.top + initial.height / 2
        for (let frame = 0; frame < 4; frame += 1) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
          const current = link.getBoundingClientRect()
          if (current.left !== initial.left || current.top !== initial.top
            || !link.contains(document.elementFromPoint(x, y))) return false
        }
        return true
      })).toBe(true)
      await importLink.tap({ timeout: 7000 })
    } else {
      await importLink.click({ timeout: 7000 })
    }
    const importPath = `/calendar/import?practice=${practiceId}`
    const appointmentPath = `/calendar/new/appointment?practice=${practiceId}`
    await expect(page).toHaveURL(importPath)
    for (const search of ["practice=", `practice=${practiceId}&practice=${otherPracticeId}`]) {
      await page.goto(`/calendar/import?${search}`)
      await expect(page.getByText("Choose one practice to import records", { exact: true })).toBeVisible()
      await expect(page.getByLabel("CSV file")).toHaveCount(0)
    }
    await page.goto(appointmentPath)
    const customers = page.getByRole("combobox").nth(1)
    await customers.click()
    await expect(page.getByRole("option", { name: "Existing client" })).toBeVisible()
    await expect(page.getByRole("option", { name: "Synthetic, Client" })).toHaveCount(0)

    await page.goto(importPath)
    const csv = page.getByLabel("CSV file")
    await expect(csv).toBeEnabled()
    const importPosts: string[] = []
    page.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname === "/calendar/import") {
        importPosts.push(request.postData() ?? "")
      }
    })
    await csv.setInputFiles({
      name: "clinical-columns.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("name,email,clinical_notes\nSynthetic client,new@example.invalid,Local-only clinical fixture\n"),
    })
    await page.getByRole("button", { name: "Preview import" }).click()
    await expect(page.getByRole("alert").filter({ hasText: /columns outside the import template/ })).toBeVisible()
    expect(importPosts).toHaveLength(0)
    await expect(page.getByRole("button", { name: "Import ready rows" })).toHaveCount(0)

    const clientCsv = {
      name: "clients.csv",
      mimeType: "text/csv",
      buffer: Buffer.from([
        "name,email,phone",
        '\"Synthetic, Client\",NEW@example.invalid,(212) 555-0100',
        "Already here,EXISTING@example.invalid,",
        "Repeated client,new@example.invalid,",
        "Broken client,no-address,",
      ].join("\r\n")),
    }
    await csv.setInputFiles(clientCsv)
    await page.getByRole("button", { name: "Preview import" }).click()
    const review = page.getByRole("table", { name: "Import preview" })
    await expect(review.getByRole("row").filter({ hasText: "Synthetic, Client" })).toContainText("Ready")
    await expect(review.getByRole("row").filter({ hasText: "Already here" })).toContainText("Already in this practice")
    await expect(review.getByRole("row").filter({ hasText: "Repeated client" })).toContainText("Duplicate in this file")
    await expect(review.getByRole("row").filter({ hasText: /^5\b/ })).toContainText("Invalid email")
    expect(importPosts).toHaveLength(1)
    expect(importPosts.every((body) => !body.includes("no-address") && !body.includes("Local-only clinical fixture"))).toBe(true)

    const staleReview = await context.newPage()
    await staleReview.goto(page.url())
    const staleCsv = staleReview.getByLabel("CSV file")
    await expect(staleCsv).toBeEnabled()
    await staleCsv.setInputFiles({
      name: "second-review.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("name,email\nSynthetic client,new@example.invalid\nSecond ready client,second@example.invalid\n"),
    })
    await staleReview.getByRole("button", { name: "Preview import" }).click()
    await expect(staleReview.getByText("Ready to import.", { exact: true })).toHaveCount(2)
    expect(await prisma.practiceClient.count({
      where: { practiceId, email: { equals: "new@example.invalid", mode: "insensitive" } },
    })).toBe(0)

    // The server commits the first request and the browser loses that response.
    const matchesImport = (url: URL) => url.pathname === "/calendar/import"
    const loseApplyResponse = async (route: Route) => {
      if (route.request().method() !== "POST") return route.fallback()
      const response = await route.fetch()
      expect(response.ok()).toBe(true)
      await route.abort("failed")
    }
    await page.route(matchesImport, loseApplyResponse)
    await page.getByRole("button", { name: "Import ready rows" }).click()
    await expect(page.getByRole("alert").filter({ hasText: "The import result could not be confirmed." })).toBeVisible()
    await page.unroute(matchesImport, loseApplyResponse)

    await staleReview.getByRole("button", { name: "Import ready rows" }).click()
    await expect(staleReview.getByRole("alert").filter({ hasText: "The import review has changed or expired." })).toBeVisible()
    await expect(staleReview.getByRole("button", { name: "Import ready rows" })).toHaveCount(0)
    await staleReview.close()

    await page.getByRole("button", { name: "Import ready rows" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Imported 1 client" })).toBeVisible()
    await page.goto(appointmentPath)
    await customers.click()
    await expect(page.getByRole("option", { name: "Synthetic, Client" })).toBeVisible()
    await expect(page.getByRole("option", { name: "Synthetic, Client" })).toHaveCount(1)
    await expect(page.getByRole("option", { name: "Second ready client" })).toHaveCount(0)
    await expect(page.getByRole("option", { name: "Other practice client" })).toHaveCount(0)
    await expect(page.getByRole("option", { name: "Repeated client" })).toHaveCount(0)

    await page.goto(importPath)
    await csv.setInputFiles(clientCsv)
    await page.getByRole("button", { name: "Preview import" }).click()
    await expect(review.getByRole("row").filter({ hasText: "Synthetic, Client" })).toContainText("Already in this practice")
    await expect(page.getByRole("button", { name: "Import ready rows" })).toHaveCount(0)

    await page.getByLabel("Record type").selectOption("services")
    const serviceCsv = {
      name: "services.csv",
      mimeType: "text/csv",
      buffer: Buffer.from([
        "service,variant,duration_minutes,processing_minutes,buffer_before_minutes,buffer_after_minutes,price,currency",
        "STAFF SERVICE,30 minutes,30,0,0,0,100.00,USD",
        "Staff service,Long visit,75,10,5,15,92.50,CAD",
        "Work recovery,Standard visit,30,,,,0,USD",
        "work recovery,STANDARD VISIT,45,,,,10,USD",
        "Invalid service,Invalid variant,0,,,,25,USD",
      ].join("\r\n")),
    }
    await csv.setInputFiles(serviceCsv)
    await page.getByRole("button", { name: "Preview import" }).click()
    await expect(review.getByRole("row").filter({ hasText: "30 minutes" })).toContainText("Already in this practice")
    await expect(review.getByRole("row").filter({ hasText: "Long visit" })).toContainText("Ready")
    await expect(review.getByRole("row").filter({ hasText: "Long visit" })).toContainText("92.50 CAD")
    await expect(review.getByRole("row").filter({ hasText: "STANDARD VISIT" }).filter({ hasText: "Duplicate" })).toContainText("Duplicate in this file")
    await expect(review.getByRole("row").filter({ hasText: /^6\b/ })).toContainText("Duration must be")

    const services = await context.newPage()
    await services.goto(`/calendar/services?practice=${practiceId}`)
    const savedService = services.getByRole("link", { name: /Staff service/ })
    await expect(savedService).toContainText("1 variant")
    await expect(services.getByRole("link", { name: /Work recovery/ })).toHaveCount(0)

    await page.getByRole("button", { name: "Import ready rows" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Imported 2 service variants" })).toBeVisible()
    await services.reload()
    await expect(savedService).toContainText("2 variants")
    await expect(services.getByRole("link", { name: /Work recovery/ })).toContainText("Inactive · Internal")
    await savedService.click()
    const originalVariant = services.getByRole("group", { name: "Variant 1", exact: true })
    const savedVariant = services.getByRole("group", { name: "Variant 2", exact: true })
    await expect(originalVariant.getByLabel("Price (USD)")).toHaveValue("")
    await expect(savedVariant.getByLabel("Variant name")).toHaveValue("Long visit")
    await expect(savedVariant.getByLabel("Price (CAD)")).toHaveValue("92.5")
    await expect(savedVariant.getByText("1 hr 45 min", { exact: true })).toBeVisible()
    await expect(savedVariant.getByRole("checkbox", { name: "Inactive variant" })).toBeChecked()
    await expect(savedVariant.getByRole("checkbox", { name: "Hide from client booking" })).toBeChecked()
    await services.close()

    await page.getByRole("button", { name: "Preview import" }).click()
    await expect(review.getByRole("row").filter({ hasText: "Long visit" })).toContainText("Already in this practice")
    await expect(page.getByRole("button", { name: "Import ready rows" })).toHaveCount(0)
    await page.goto(`/calendar/import?practice=${otherPracticeId}`)
    await expect(page.getByText("No access to practice import")).toBeVisible()
    await expect(csv).toHaveCount(0)
  } finally {
    await prisma.practice.deleteMany({ where: { id: { in: [practiceId, otherPracticeId] } } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: staff.id } })
    await prisma.user.deleteMany({ where: { id: { in: [staff.id, owner.id] } } })
  }
})

test("staff review dated schedule conflicts before importing a provider shift", async ({ page, context, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Practice import browser QA needs a base URL.")

  const run = randomUUID()
  const owner = { id: `owner-${run}`, name: "Synthetic provider", email: `owner-${run}@example.invalid`, authSessionVersion: 0 }
  const staff = { id: `staff-${run}`, name: "Synthetic receptionist", email: `staff-${run}@example.invalid`, authSessionVersion: 0 }
  const practiceId = `practice-${run}`
  const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
  const closed = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10)
  try {
    await prisma.$transaction([
      ...[owner, staff].map((actor) => prisma.user.create({ data: {
        ...actor,
        email: actor.id === owner.id ? ` ${actor.email.toUpperCase()} ` : actor.email,
        emailVerified: new Date(),
        legalAcceptances: {
          create: requiredLegalDocumentsForEvent("registration").map((document) => ({
            documentKey: document.key,
            documentVersion: document.version,
          })),
        },
      } })),
      prisma.practice.create({ data: { id: practiceId, slug: practiceId, name: "Synthetic import practice", timezone: "America/New_York" } }),
      prisma.practiceMembership.create({ data: { practiceId, userId: staff.id, role: "STAFF" } }),
      prisma.practiceMembership.create({ data: { practiceId, userId: owner.id, role: "OWNER" } }),
      prisma.calendarAvailabilityOverride.create({ data: {
        practiceId, therapistId: owner.id, date: dateAtMinute(closed, 0, "America/New_York"), timezone: "America/New_York", kind: "CLOSED",
      } }),
    ])
    await installSignedInSessionCookie(context, baseURL, staff)
    await page.goto(`/calendar/import?practice=${practiceId}`)
    await page.getByLabel("Record type").selectOption("schedules")
    await page.getByLabel("CSV file").setInputFiles({
      name: "schedules.csv",
      mimeType: "text/csv",
      buffer: Buffer.from([
        "provider_email,date,start_time,end_time",
        `${owner.email},${date},09:00,16:00`,
        `${owner.email},${date},09:00,16:00`,
        `${owner.email},${closed},09:00,16:00`,
        `${staff.email},${date},09:00,16:00`,
      ].join("\n")),
    })
    const preview = page.getByRole("button", { name: "Preview import" })
    const review = page.getByRole("table", { name: "Import preview" })
    await preview.click()
    await expect(review.getByRole("row", { name: /^2 / })).toContainText("Ready")
    await expect(review.getByRole("row", { name: /^3 / })).toContainText("Duplicate")
    await expect(review.getByRole("row", { name: /^4 / })).toContainText("Conflict")
    await expect(review.getByRole("row", { name: /^5 / })).toContainText("No unique provider in this practice")
    await page.getByRole("button", { name: "Import ready rows" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Imported 1 staff shift" })).toBeVisible()
    await preview.click()
    await expect(review.getByRole("row", { name: /^2 / })).toContainText("Already in this practice")
    await expect(page.getByRole("button", { name: "Import ready rows" })).toHaveCount(0)

    // Use a new signed-in identity in the same tab for the owner-only readback.
    await context.clearCookies()
    await installSignedInSessionCookie(context, baseURL, owner)
    await page.goto(`/calendar/availability?practice=${practiceId}`)
    const history = page.getByRole("tab", { name: "History" })
    await expect(async () => {
      await history.click()
      await expect(history).toHaveAttribute("aria-selected", "true", { timeout: 1_000 })
    }).toPass({ timeout: 10_000 })
    await expect(page.getByText(/Synthetic provider.*9:00 AM-4:00 PM/)).toBeVisible()
  } finally {
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [staff.id, owner.id] } } })
    await prisma.user.deleteMany({ where: { id: { in: [staff.id, owner.id] } } })
  }
})

test("staff import upcoming appointments with distinct client and reservation times", async ({ page, context, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Practice import browser QA needs a base URL.")

  const run = randomUUID()
  const staff = { id: `staff-${run}`, name: "Synthetic receptionist", email: `staff-${run}@example.invalid`, authSessionVersion: 0 }
  const owner = { id: `owner-${run}`, name: "Synthetic provider", email: `owner-${run}@example.invalid` }
  const client = { id: `account-${run}`, name: "Synthetic linked client", email: `account-${run}@example.invalid`, authSessionVersion: 0 }
  const practiceId = `practice-${run}`
  const clientId = `client-${run}`
  const roomId = `room-${run}`
  const timezone = "Asia/Tokyo"
  const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
  const fixed = (time: string) => `${date}T${time}:00+09:00`
  try {
    await prisma.$transaction([
      prisma.user.create({ data: {
        ...staff,
        emailVerified: new Date(),
        legalAcceptances: {
          create: requiredLegalDocumentsForEvent("registration").map((document) => ({
            documentKey: document.key,
            documentVersion: document.version,
          })),
        },
      } }),
      prisma.user.create({ data: owner }),
      prisma.userPreference.create({ data: { userId: staff.id, calendarPreferences: { defaultRange: "day" } } }),
      prisma.user.create({ data: {
        ...client, emailVerified: new Date(),
        legalAcceptances: {
          create: requiredLegalDocumentsForEvent("registration").map((document) => ({
            documentKey: document.key, documentVersion: document.version,
          })),
        },
      } }),
      prisma.practice.create({ data: { id: practiceId, slug: practiceId, name: "Synthetic import practice", timezone } }),
      prisma.practiceMembership.create({ data: { practiceId, userId: staff.id, role: "STAFF" } }),
      prisma.practiceMembership.create({ data: { practiceId, userId: owner.id, role: "OWNER" } }),
      prisma.practiceClient.create({ data: { id: clientId, practiceId, displayName: "Synthetic guest", email: "guest@example.invalid" } }),
      prisma.practiceClient.create({ data: { practiceId, userId: client.id, displayName: client.name, email: client.email } }),
      prisma.calendarResource.create({ data: { id: roomId, practiceId, name: "Synthetic room" } }),
      prisma.serviceType.create({ data: {
        practiceId, name: "Staff service", durationMinutes: 30,
        variants: { create: { name: "30 minutes", durationMinutes: 30, resourceRequirements: { create: { resourceId: roomId } } } },
      } }),
      prisma.calendarAvailabilityOverride.create({ data: {
        practiceId, therapistId: owner.id, date: dateAtMinute(date, 0, timezone), timezone, kind: "OPEN",
        intervals: { create: { startMinute: 8 * 60, endMinute: 17 * 60 } },
      } }),
      prisma.calendarEvent.create({ data: {
        practiceId, ownerUserId: owner.id, kind: "PERSONAL", title: "Existing busy time",
        startsAt: new Date(fixed("11:00")), endsAt: new Date(fixed("12:00")), timezone,
      } }),
      prisma.calendarEvent.create({ data: {
        practiceId, kind: "CLASS", title: "Existing room reservation",
        startsAt: new Date(fixed("15:00")), endsAt: new Date(fixed("15:45")), timezone,
        resourceBookings: { create: { resourceId: roomId, startsAt: new Date(fixed("15:00")), endsAt: new Date(fixed("15:45")) } },
      } }),
    ])
    await installSignedInSessionCookie(context, baseURL, staff)
    await page.goto(`/calendar/import?practice=${practiceId}`)
    await page.getByLabel("Record type").selectOption("appointments")
    const file = page.getByLabel("CSV file")
    const upload = async (rows: string[]) => {
      await file.setInputFiles({
        name: "appointments.csv", mimeType: "text/csv",
        buffer: Buffer.from(["provider_email,client_email,service,variant,starts_at,ends_at,reserved_from,reserved_until", ...rows].join("\n")),
      })
      await page.getByRole("button", { name: "Preview import" }).click()
    }
    const row = (start: string, end: string, reserveStart: string, reserveEnd: string, email = "guest@example.invalid") =>
      [owner.email, email, "Staff service", "30 minutes", fixed(start), fixed(end), fixed(reserveStart), fixed(reserveEnd)].join(",")
    const first = row("10:15", "10:45", "10:00", "10:55")
    const duringBusyTime = row("10:50", "11:00", "10:50", "11:15")
    const review = page.getByRole("table", { name: "Import preview" })
    const importButton = page.getByRole("button", { name: "Import ready rows" })
    const notices = page.getByRole("checkbox", { name: /notice/i })
    await upload([
      first, first, duringBusyTime,
      row("13:00", "13:30", "13:00", "13:30", "outside@example.invalid"),
      row("14:30", "14:50", "14:30", "15:05"),
    ])
    await expect(review.getByRole("row", { name: /^2 / })).toContainText("Ready")
    await expect(review.getByRole("row", { name: /^2 / })).toContainText("10:15:00")
    await expect(review.getByRole("row", { name: /^2 / })).toContainText("10:55:00")
    await expect(review.getByRole("row", { name: /^2 / })).toContainText(`Provider ${owner.email}`)
    await expect(review.getByRole("row", { name: /^3 / })).toContainText("Duplicate")
    await expect(review.getByRole("row", { name: /^4 / })).toContainText("Conflict")
    await expect(review.getByRole("row", { name: /^5 / })).toContainText("No unique client in this practice")
    await expect(review.getByRole("row", { name: /^6 / })).toContainText("A required room or resource is no longer available.")
    await expect(notices).not.toBeChecked()

    const guardedImport = (url: URL) => url.pathname === "/calendar/import"
    const loseApplyResponse = async (route: Route) => {
      if (route.request().method() !== "POST") return route.fallback()
      const response = await route.fetch()
      expect(response.ok()).toBe(true)
      await route.abort("failed")
    }
    await page.route(guardedImport, loseApplyResponse)
    await importButton.click()
    await expect(page.getByRole("alert").filter({ hasText: "The import result could not be confirmed." })).toBeVisible()
    await page.unroute(guardedImport, loseApplyResponse)
    await importButton.click()
    await expect(page.getByRole("status").filter({ hasText: "Imported 1 appointment" })).toBeVisible()

    await upload([first])
    await expect(review.getByRole("row", { name: /^2 / })).toContainText("Already in this practice")
    await expect(importButton).toHaveCount(0)
    const importPath = `/calendar/import?practice=${practiceId}`
    await page.goto(`/calendar?practice=${practiceId}&view=practice&date=${date}`)
    await expect(page.getByText(/Staff service/)).toBeVisible({ timeout: 15_000 })
    const saved = await prisma.appointment.findMany({
      where: { practiceId },
      select: { startsAt: true, endsAt: true, event: { select: {
        startsAt: true, endsAt: true, notificationIntents: true,
        resourceBookings: { select: { startsAt: true, endsAt: true, resourceId: true } },
      } } },
    })
    expect(saved).toEqual([{
      startsAt: new Date(fixed("10:15")), endsAt: new Date(fixed("10:45")),
      event: {
        startsAt: new Date(fixed("10:00")), endsAt: new Date(fixed("10:55")), notificationIntents: [],
        resourceBookings: [{ resourceId: roomId, startsAt: new Date(fixed("10:00")), endsAt: new Date(fixed("10:55")) }],
      },
    }])
    expect(await prisma.calendarImportNotice.count({ where: { event: { practiceId } } })).toBe(0)

    await page.goto(importPath)
    await page.getByLabel("Record type").selectOption("appointments")
    await upload([
      row("13:00", "13:30", "13:00", "13:30"),
      row("14:00", "14:30", "14:00", "14:30", client.email),
    ])
    await expect(review.getByText(/Email notice available/)).toBeVisible()
    await expect(review.getByText(/In-app notice available/)).toBeVisible()
    await notices.check()
    await page.route(guardedImport, loseApplyResponse)
    await importButton.click()
    await expect(page.getByRole("alert").filter({ hasText: "The import result could not be confirmed." })).toBeVisible()
    await page.unroute(guardedImport, loseApplyResponse)
    await importButton.click()
    await expect(page.getByRole("status").filter({ hasText: "Queued 1 in-app and 1 email notices" })).toBeVisible()
    const queued = await prisma.calendarImportNotice.findMany({ where: { event: { practiceId } } })
    expect(queued).toHaveLength(1)
    expect(queued[0].attemptedAt).toBeNull()
    expect(queued[0].deliveredAt).toBeNull()
    expect(await prisma.calendarNotificationIntent.count({ where: { event: { practiceId }, recipientUserId: client.id } })).toBe(1)

    const sent: string[] = []
    const secret = process.env.AUTH_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim()
    if (!secret) throw new Error("An authentication secret is required for browser QA.")
    const send = async (address: string, _actorId: string, beforeDispatch: () => Promise<boolean>) => {
      if (!await beforeDispatch()) return "not-attempted" as const
      sent.push(address)
      return true
    }
    const deliveries = await Promise.all([
      deliverCalendarImportNotice(prisma, queued[0].eventId, { secret, send }),
      deliverCalendarImportNotice(prisma, queued[0].eventId, { secret, send }),
    ])
    expect(deliveries.sort()).toEqual(["deferred", "delivered"])
    expect(sent).toEqual(["guest@example.invalid"])

    await context.clearCookies()
    await installSignedInSessionCookie(context, baseURL, client)
    await page.goto("/calendar/my-bookings")
    await expect(page.getByText("Your practice imported this appointment.")).toHaveCount(1)
  } finally {
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: { in: [staff.id, client.id] } } })
    await prisma.user.deleteMany({ where: { id: { in: [staff.id, owner.id, client.id] } } })
  }
})
