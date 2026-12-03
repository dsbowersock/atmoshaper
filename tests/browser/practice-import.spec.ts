import { randomUUID } from "node:crypto"
import { expect, test, type Route } from "@playwright/test"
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
    const importLink = page.getByRole("link", { name: "Import records" })
    if (isMobile) await importLink.tap({ timeout: 7000 })
    else await importLink.click({ timeout: 7000 })
    await expect(page).toHaveURL(`/calendar/import?practice=${practiceId}`)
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

    const appointment = await context.newPage()
    await appointment.goto(`/calendar/new/appointment?practice=${practiceId}`)
    const customers = appointment.getByRole("combobox").nth(1)
    await customers.click()
    await expect(appointment.getByRole("option", { name: "Existing client" })).toBeVisible()
    await expect(appointment.getByRole("option", { name: "Synthetic, Client" })).toHaveCount(0)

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
    await appointment.reload()
    await customers.click()
    await expect(appointment.getByRole("option", { name: "Synthetic, Client" })).toBeVisible()
    await expect(appointment.getByRole("option", { name: "Synthetic, Client" })).toHaveCount(1)
    await expect(appointment.getByRole("option", { name: "Second ready client" })).toHaveCount(0)
    await expect(appointment.getByRole("option", { name: "Other practice client" })).toHaveCount(0)
    await expect(appointment.getByRole("option", { name: "Repeated client" })).toHaveCount(0)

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
