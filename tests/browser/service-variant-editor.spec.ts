import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

test("a practice owner corrects an incomplete variant and reopens the saved service catalog choices", async ({ page, context, baseURL }) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an explicitly approved disposable Browser-QA database.")
  if (!baseURL) throw new Error("Service editor browser QA needs a base URL.")

  const run = randomUUID()
  const owner = {
    id: `service-variants-${run}`,
    name: "Synthetic service owner",
    email: `service-variants-${run}@example.invalid`,
    authSessionVersion: 0,
  }

  const practiceId = `practice-${run}`
  try {
    await prisma.$transaction([
      prisma.user.create({
        data: {
          ...owner,
          emailVerified: new Date(),
          legalAcceptances: {
            create: requiredLegalDocumentsForEvent("registration").map((document) => ({
              documentKey: document.key,
              documentVersion: document.version,
            })),
          },
        },
      }),
      prisma.practice.create({
        data: { id: practiceId, slug: practiceId, name: "Synthetic service practice" },
      }),
      prisma.practiceMembership.create({ data: { practiceId, userId: owner.id, role: "OWNER" } }),
      prisma.calendarResource.create({ data: { practiceId, name: "Room 1" } }),
    ])
    await installSignedInSessionCookie(context, baseURL, owner)
    await page.goto(`/calendar/services/new?practice=${practiceId}`)
    await page.getByLabel("Service name", { exact: true }).fill("Synthetic massage")
    const category = page.getByRole("searchbox", { name: "Category (optional)" })
    const resources = page.getByRole("group", { name: "Required resources" })
    const resourceSearch = resources.getByLabel("Search resources")
    await category.fill("Massage")
    await page.getByRole("button", { name: "Create category “Massage”" }).press("Enter")
    await resourceSearch.fill(" room ")
    await resources.getByRole("checkbox", { name: "Room 1" }).press("Space")
    await resourceSearch.fill("Table warmer")
    await resources.getByRole("button", { name: "Create resource “Table warmer”" }).press("Enter")

    const variant = (index: number) => page.getByRole("group", { name: `Variant ${index}`, exact: true })
    const field = (index: number, label: string) => variant(index).getByLabel(label, { exact: true })
    const timing = (index: number, group: string, unit: string) =>
      variant(index).getByRole("group", { name: group, exact: true }).getByLabel(unit, { exact: true })
    const add = page.getByRole("button", { name: "Add variant", exact: true })

    await field(1, "Variant name").fill("30 minutes")
    await timing(1, "Service duration", "Hours").fill("0")
    await timing(1, "Service duration", "Minutes").fill("30")
    await timing(1, "Buffer after", "Minutes").fill("45")
    await field(1, "Price (USD)").fill("0")
    await add.click()
    await field(2, "Variant name").fill("60 minutes")
    await timing(2, "Service duration", "Hours").press("1")
    await field(2, "Currency code").fill("CAD")
    await field(2, "Price (CAD)").fill("85.75")
    await add.click()
    await field(3, "Variant name").fill("90 minutes")
    const save = page.getByRole("button", { name: "Create service" })
    await save.click()
    await expect(timing(3, "Service duration", "Minutes")).toBeFocused()
    await expect(timing(3, "Service duration", "Minutes")).toHaveAccessibleDescription(/Enter a service duration greater than zero/)
    await expect(field(2, "Price (CAD)")).toHaveValue("85.75")
    await expect(page.getByLabel("Service name", { exact: true })).toHaveValue("Synthetic massage")

    await variant(3).getByRole("button", { name: "Remove variant 3" }).click()
    await expect(variant(3)).toHaveCount(0)
    await add.click()
    await field(3, "Variant name").fill("90 minutes")
    await timing(3, "Service duration", "Hours").fill("1")
    await timing(3, "Service duration", "Minutes").fill("30")
    await field(3, "Hide from client booking").check()
    await save.click()
    await expect(page.getByRole("button", { name: "Update service" })).toBeVisible()
    await page.reload()

    await expect(field(1, "Variant name")).toHaveValue("30 minutes")
    await expect(field(1, "Price (USD)")).toHaveValue("0")
    await expect(timing(1, "Buffer after", "Minutes")).toHaveValue("45")
    await expect(field(2, "Variant name")).toHaveValue("60 minutes")
    await expect(field(2, "Price (CAD)")).toHaveValue("85.75")
    await expect(timing(2, "Service duration", "Hours")).toHaveValue("1")
    await expect(field(3, "Variant name")).toHaveValue("90 minutes")
    await expect(field(3, "Price (USD)")).toHaveValue("")
    await expect(timing(3, "Service duration", "Hours")).toHaveValue("1")
    await expect(timing(3, "Service duration", "Minutes")).toHaveValue("30")
    await expect(field(3, "Hide from client booking")).toBeChecked()
    await expect(page.getByRole("status").filter({ hasText: /^Massage$/ })).toBeVisible()
    await expect(resources.getByRole("checkbox", { name: "Room 1" })).toBeChecked()
    await expect(resources.getByRole("checkbox", { name: "Table warmer" })).toBeChecked()

    await category.fill("Sports")
    await page.getByRole("button", { name: "Create “Sports” under Massage" }).press("Enter")
    const update = page.getByRole("button", { name: "Update service" })
    const submitUpdate = async () => {
      const saved = page.waitForResponse((response) =>
        response.request().method() === "POST" && new URL(response.url()).pathname === new URL(page.url()).pathname,
      )
      await update.click()
      expect((await saved).ok()).toBe(true)
      await page.reload()
    }
    await submitUpdate()
    await expect(page.getByRole("status").filter({ hasText: /^Massage \/ Sports$/ })).toBeVisible()

    await category.fill(" sports ")
    const suggestions = page.getByRole("list", { name: "Category suggestions" })
    await suggestions.getByRole("button", { name: "Massage / Sports" }).press("Enter")
    await page.getByLabel("Service name", { exact: true }).fill("Synthetic massage updated")
    await submitUpdate()
    await expect(page.getByLabel("Service name", { exact: true })).toHaveValue("Synthetic massage updated")
    await expect(page.getByRole("status").filter({ hasText: /^Massage \/ Sports$/ })).toBeVisible()
    await expect(resources.getByRole("checkbox", { name: "Room 1" })).toBeChecked()
    await expect(resources.getByRole("checkbox", { name: "Table warmer" })).toBeChecked()
  } finally {
    await prisma.practice.deleteMany({ where: { id: practiceId } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: owner.id } })
  }
})
