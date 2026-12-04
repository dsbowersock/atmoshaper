import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { createServer } from "node:http"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import { devices, expect, test, type Locator, type Page } from "@playwright/test"
import { prisma } from "../../lib/prisma"
import { requiredLegalDocumentsForEvent } from "../../lib/legal-documents.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

/** Optionally scan the actual rendered PNG with a pinned test-only decoder without a runtime dependency. */
async function scanQr(image: Locator) {
  const pixels = await image.evaluate(async (node: HTMLImageElement) => {
    await node.decode()
    const canvas = document.createElement("canvas")
    canvas.width = node.naturalWidth
    canvas.height = node.naturalHeight
    const context = canvas.getContext("2d")!
    context.drawImage(node, 0, 0)
    return { data: Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data), width: canvas.width, height: canvas.height }
  })
  expect(pixels.width).toBe(320)
  expect(pixels.height).toBe(320)
  const decoderPath = process.env.ATMO_QA_QR_DECODER
  if (!decoderPath) return null
  const decode = createRequire(resolve("package.json"))(decoderPath) as
    (data: Uint8ClampedArray, width: number, height: number) => { data: string } | null
  const result = decode(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height)
  expect(result, "The downloaded booking QR must decode").not.toBeNull()
  return result!.data
}

test("published practice and practitioner embeds and QR codes follow current public booking", async ({
  page, context, browser, baseURL,
}) => {
  test.skip(!isBrowserQaDatabaseTargetAuthorized(), "Requires an authorized disposable Browser-QA database.")
  if (!baseURL) throw new Error("Booking sharing Browser QA requires a base URL.")
  test.setTimeout(150_000)
  const run = randomUUID()
  const owner = { id: `sharing-owner-${run}`, name: "Synthetic owner", email: `sharing-owner-${run}@example.invalid`, authSessionVersion: 0 }
  const practiceId = `sharing-practice-${run}`
  const otherPracticeId = `sharing-private-${run}`
  const brandedSlug = `sharing-brand-${run}`
  const publicPath = `/book/ohio/${brandedSlug}`
  const practitionerPath = `/book/${practiceId}/therapists/provider`
  const practiceEmbedPath = `/api/booking-embed/ohio/${brandedSlug}`
  const practitionerEmbedPath = `/api/booking-embed/${practiceId}/therapists/provider`
  const settingsPath = `/calendar/booking?practice=${practiceId}&tab=public-page`
  const primaryService = `sharing-service-${run}`
  const otherService = `sharing-other-service-${run}`
  const primaryLocation = `sharing-location-${run}`
  const laterLocation = `sharing-later-${run}`
  const privateLocation = `sharing-unpublished-${run}`
  const otherPracticeLocation = `sharing-foreign-${run}`
  const start = new Date()
  start.setUTCDate(start.getUTCDate() + 2)
  start.setUTCHours(15, 0, 0, 0)
  const date = start.toISOString().slice(0, 10)
  const dayOfWeek = start.getUTCDay()
  const visitor = await browser.newContext({
    ...(test.info().project.name === "mobile-chromium" ? devices["Pixel 7"] : devices["Desktop Chrome"]),
    locale: "en-US", timezoneId: "UTC",
  })
  const guest = await visitor.newPage()
  const websitePages = new Map<string, string>()
  const website = createServer((request, response) => {
    const code = websitePages.get(request.url ?? "")
    response.writeHead(code ? 200 : 404, { "Content-Type": "text/html; charset=utf-8" })
    response.end(code
      ? `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main>${code}</main>`
      : "Page not found")
  })
  website.listen(0, "127.0.0.1")


  // Both handoffs use the real picker through the last step before reservation submission.
  async function reviewAvailableTime(booking: Page, timeLabel: RegExp) {
    const proceed = booking.getByRole("button", { name: "Continue", exact: true })
    const name = booking.getByLabel("Name", { exact: true })
    await expect(async () => {
      if (await proceed.isVisible()) await proceed.click()
      await expect(name).toBeVisible({ timeout: 1_500 })
    }).toPass({ timeout: 10_000 })
    await name.fill("Synthetic visitor")
    await booking.getByLabel("Email", { exact: true }).fill("synthetic-visitor@example.invalid")
    await booking.getByLabel("Phone", { exact: true }).fill("202-555-0100")
    await booking.getByRole("button", { name: "Choose time", exact: true }).click()
    const datePicker = booking.getByRole("button", { name: "Choose availability date" })
    await expect(datePicker).toBeVisible()
    if (!await booking.locator(`[data-public-booking-day="${date}"]`).isVisible()) {
      await datePicker.click()
      await booking.locator(`[role="gridcell"][data-day="${date}"] button`).click()
    }
    await booking.getByRole("button", { name: timeLabel }).click()
    await expect(booking.getByRole("button", { name: "Book selected time" })).toBeEnabled()
  }

  try {
    await once(website, "listening")
    const address = website.address()
    if (!address || typeof address === "string") throw new Error("Synthetic website has no loopback port.")
    const websiteOrigin = `http://127.0.0.1:${address.port}`
    await prisma.user.create({ data: {
      ...owner, emailVerified: new Date(),
      legalAcceptances: { create: requiredLegalDocumentsForEvent("registration").map((document) => ({
        documentKey: document.key, documentVersion: document.version,
      })) },
    } })
    await prisma.membershipSubscription.create({ data: {
      userId: owner.id, stripeSubscriptionId: `synthetic-subscription-${run}`, stripeCustomerId: `synthetic-customer-${run}`,
      membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: new Date(Date.now() + 3_600_000),
    } })
    await prisma.practice.create({ data: {
      id: practiceId, slug: practiceId, name: "Synthetic sharing practice", timezone: "UTC",
      publicBookingStateSlug: "ohio", publicBookingSlug: brandedSlug,
      bookingPolicy: { create: { enabled: true, approvalMode: "AUTO_CONFIRM", publicRosterConfigured: true, maxAdvanceDays: 4 } },
      memberships: { create: { userId: owner.id, role: "OWNER" } },
      providerBookingPolicies: { create: { providerUserId: owner.id, displayLabel: "Synthetic public provider", practitionerSlug: "provider" } },
      availabilityRules: { create: { therapistId: owner.id, dayOfWeek, startMinute: 900, endMinute: 1080, timezone: "UTC" } },
      fixedLocations: { create: [
        { id: primaryLocation, name: "A First public venue", timezone: "UTC", published: true,
          weeklyHours: [{ dayOfWeek, startMinute: 900, endMinute: 960 }] },
        { id: laterLocation, name: "B Later public venue", timezone: "UTC", published: true,
          weeklyHours: [{ dayOfWeek, startMinute: 1020, endMinute: 1080 }] },
        { id: privateLocation, name: "Unpublished venue", timezone: "UTC", published: false, weeklyHours: [] },
      ] },
    } })
    await prisma.practice.create({ data: {
      id: otherPracticeId, slug: otherPracticeId, name: "Unpublished other practice", timezone: "UTC",
      bookingPolicy: { create: { enabled: false, publicRosterConfigured: true } },
      memberships: { create: { userId: owner.id, role: "OWNER" } },
      providerBookingPolicies: { create: { providerUserId: owner.id, displayLabel: "Unpublished provider", practitionerSlug: "provider" } },
      fixedLocations: { create: { id: otherPracticeLocation, name: "Other practice venue", timezone: "UTC", published: true, weeklyHours: [] } },
    } })
    await prisma.serviceType.createMany({ data: [
      { id: primaryService, practiceId, name: "A Published massage", durationMinutes: 30, cancellationPolicy: "Give 48 hours’ notice." },
      { id: otherService, practiceId, name: "B Published massage", durationMinutes: 30 },
      { id: `hidden-${run}`, practiceId, name: "Unpublished service", durationMinutes: 30, clientVisible: false },
    ] })
    await prisma.serviceVariant.createMany({ data: [
      { id: primaryService, serviceTypeId: primaryService, name: "Original session", durationMinutes: 30, priceCents: 5500 },
      { id: otherService, serviceTypeId: otherService, name: "Other session", durationMinutes: 30, priceCents: 7500 },
      { id: `hidden-${run}`, serviceTypeId: `hidden-${run}`, name: "Private draft", durationMinutes: 30 },
    ] })

    await installSignedInSessionCookie(context, baseURL, owner)
    await page.goto(settingsPath)
    const shares = [
      { card: "Public booking page", name: "Synthetic sharing practice", target: publicPath, draft: practiceEmbedPath },
      { card: "Synthetic public provider booking page", name: "Synthetic public provider", target: practitionerPath, draft: practitionerEmbedPath },
    ]
    for (const [index, share] of shares.entries()) {
      const card = page.getByRole("region", { name: share.card, exact: true })
      await expect(card.getByRole("button", { name: "Copy", exact: true })).toBeEnabled()
      const disclosure = card.getByText("Website embed and QR code", { exact: true })
      if (test.info().project.name === "mobile-chromium") await disclosure.tap()
      else await disclosure.click()
      const source = card.getByRole("textbox", { name: "Website embed code" })
      await expect(source).toHaveValue(new RegExp(share.draft))
      const code = await source.inputValue()
      expect(code).not.toContain(owner.id)
      expect(code).not.toContain(otherPracticeId)
      await card.getByRole("button", { name: "Show QR code" }).click()
      const image = card.getByRole("img", { name: `QR code to book with ${share.name}` })
      await expect(image).toBeVisible()
      const scanned = await scanQr(image)
      if (scanned) expect(scanned).toBe(`${baseURL}${share.target}`)
      await expect(card.getByRole("link", { name: "Download QR code" })).toHaveAttribute("href", /^data:image\/png;base64,/)
      await guest.goto(scanned ?? `${baseURL}${share.target}`)
      await expect(guest.getByRole("heading", { name: share.name, exact: true })).toBeVisible()
      await expect(guest.getByText("A Published massage", { exact: true })).toBeVisible()
      await reviewAvailableTime(guest, /^3:00\sPM–3:30\sPM$/)
      await expect(guest.getByText("Give 48 hours’ notice.", { exact: false })).toBeVisible()

      const hostPath = `/synthetic-booking-host/${index}`
      websitePages.set(hostPath, code)
      await guest.goto(websiteOrigin + hostPath)
      const frame = guest.frameLocator("iframe")
      await expect(frame.getByRole("heading", { name: `Book with ${share.name}` })).toBeVisible()
      await expect(frame.getByLabel("Service")).toHaveValue(primaryService)
      await expect(frame.getByLabel("Location")).toHaveValue(primaryLocation)
      await expect(frame.getByText("Give 48 hours’ notice.", { exact: false })).toBeVisible()
      await expect(frame.getByText("Eligible appointments are confirmed automatically.")).toBeVisible()
      await expect(frame.locator(`time[datetime="${date}T15:00:00.000Z"]`)).toBeVisible()
      await expect(frame.getByText("Unpublished service")).toHaveCount(0)
      await expect(frame.getByText("Unpublished venue")).toHaveCount(0)
      await expect(frame.locator("script, input, [name=appointment], [name=reschedule]")).toHaveCount(0)
      await frame.getByLabel("Service").selectOption(otherService)
      await frame.getByLabel("Location").selectOption(laterLocation)
      await frame.getByRole("button", { name: "Check times" }).click()
      await expect(frame.locator(`time[datetime="${date}T17:00:00.000Z"]`)).toBeVisible()
      await expect(frame.locator(`time[datetime="${date}T15:00:00.000Z"]`)).toHaveCount(0)
      const embeddedDocument = frame.locator("html")
      expect(await embeddedDocument.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      const [booking] = await Promise.all([
        visitor.waitForEvent("page"), frame.getByRole("link", { name: "Continue to booking" }).click(),
      ])
      await expect(booking).toHaveURL(`${baseURL}${share.target}?service=${otherService}&location=${laterLocation}`)
      await expect(booking.getByRole("button", { name: /B Published massage/ })).toHaveAttribute("aria-pressed", "true")
      await expect(booking.getByLabel("Booking location", { exact: true })).toHaveValue(laterLocation)
      await reviewAvailableTime(booking, /^5:00\sPM–5:30\sPM$/)
      await booking.close()
    }

    for (const location of [privateLocation, otherPracticeLocation]) {
      await guest.goto(`${baseURL}${publicPath}?location=${location}`)
      await expect(guest.getByLabel("Booking location", { exact: true })).toHaveValue(primaryLocation)
    }

    await prisma.providerBookingPolicy.updateMany({ where: { practiceId }, data: { requireClientAccount: true } })
    const accountPath = `${practitionerPath}?service=${otherService}&location=${laterLocation}`
    await guest.goto(`${baseURL}${practitionerEmbedPath}?service=${otherService}&location=${laterLocation}`)
    await expect(guest.getByText("Continue to booking and sign in to see available times.")).toBeVisible()
    await expect(guest.locator("time")).toHaveCount(0)
    await expect(guest.getByRole("link", { name: "Continue to booking" })).toHaveAttribute("href", accountPath)
    await guest.goto(`${baseURL}${accountPath}`)
    const bookingContent = guest.getByRole("main")
    await expect(bookingContent.getByText("Sign in to request an appointment", { exact: true })).toBeVisible()
    await expect(bookingContent.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute(
      "href", `/login?callbackUrl=${encodeURIComponent(accountPath)}`,
    )
    await prisma.providerBookingPolicy.updateMany({ where: { practiceId }, data: { requireClientAccount: false } })

    const legal = await guest.request.get(`${baseURL}/api/booking-embed/${practiceId}`)
    expect(legal.ok()).toBe(true)
    expect(legal.headers()["cache-control"]).toBe("private, no-store")
    expect(legal.headers()["content-security-policy"]).toContain("default-src 'none'")
    const draft = await page.request.get(`${baseURL}/api/booking-embed/${otherPracticeId}/therapists/provider?reschedule=synthetic-secret`)
    expect(draft.status()).toBe(404)
    expect(await draft.text()).not.toMatch(/Unpublished provider|synthetic-secret/)

    await prisma.bookingPolicy.update({ where: { practiceId }, data: { approvalMode: "MANUAL", staffVisibility: "HIDE_STAFF" } })
    await prisma.serviceType.update({ where: { id: primaryService }, data: { cancellationPolicy: "Give 24 hours’ notice." } })
    await prisma.therapistAvailabilityRule.updateMany({ where: { practiceId }, data: { startMinute: 915 } })
    await guest.goto(`${baseURL}${practiceEmbedPath}`)
    await expect(guest.getByText("Give 24 hours’ notice.", { exact: false })).toBeVisible()
    await expect(guest.getByText("The practice reviews appointment requests before confirming.")).toBeVisible()
    await expect(guest.locator(`time[datetime="${date}T15:15:00.000Z"]`)).toBeVisible()
    await expect(guest.locator(`time[datetime="${date}T15:00:00.000Z"]`)).toHaveCount(0)
    expect((await guest.request.get(`${baseURL}${practitionerEmbedPath}`)).status()).toBe(404)
    await page.reload()
    await expect(page.getByText("Website embed and QR code", { exact: true })).toHaveCount(1)

    await prisma.bookingPolicy.update({ where: { practiceId }, data: { enabled: false } })
    for (const path of [practiceEmbedPath, practitionerEmbedPath, `/api/booking-embed/${practiceId}`]) {
      expect((await guest.request.get(`${baseURL}${path}`)).status()).toBe(404)
    }
    await guest.goto(`${baseURL}${publicPath}`)
    await expect(guest.getByText("Online booking is temporarily unavailable", { exact: true })).toBeVisible()
    await page.reload()
    await expect(page.getByText("Website embed and QR code", { exact: true })).toHaveCount(0)
  } finally {
    website.close()
    await visitor.close()
    await prisma.practice.deleteMany({ where: { id: { in: [practiceId, otherPracticeId] } } })
    await prisma.legalAcceptance.deleteMany({ where: { userId: owner.id } })
    await prisma.membershipSubscription.deleteMany({ where: { userId: owner.id } })
    await prisma.user.deleteMany({ where: { id: owner.id } })
  }
})
