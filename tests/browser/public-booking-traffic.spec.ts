import { expect, test, type Page, type Route } from "@playwright/test"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import type { PublicBookingActionState } from "../../app/calendar/actions/public-booking-state"
import { appointmentMerchantReviewKey, appointmentMerchantTerms } from "../../lib/practice-appointment-ownership"

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const require = createRequire(import.meta.url)
const fixturePath = "/__public-booking-traffic-fixture"
const fixtureBundlePath = `${fixturePath}.js`
const availabilityPath = "/api/book/browser-qa/sequence-options"
const fixedNow = new Date("2026-09-01T12:00:00.000Z")
let fixtureRoot: string | null = null
let fixtureBundle: string | null = null

const host = { id: "booking-practice", name: "Practice Studio" }
const stripe = { id: "practice-stripe", accountId: "acct_fixture" }
const square = { id: "practice-square", practiceId: host.id, sellerName: "Square Studio", useForNewAppointments: true }
const merchantFixtures = {
  neither: appointmentMerchantTerms(host, null),
  stripe: appointmentMerchantTerms({ ...host, stripeMerchant: stripe }, null),
  square: appointmentMerchantTerms({ ...host, squareMerchant: square }, null),
  both: appointmentMerchantTerms({ ...host, stripeMerchant: stripe, squareMerchant: square }, null),
}
const merchantModels = Object.fromEntries(Object.entries(merchantFixtures).map(([mode, terms]) => [mode, {
  label: terms.originalMerchantLabel,
  reviewKey: appointmentMerchantReviewKey(terms),
  processor: terms.originalSquareMerchantId ? "Square" : terms.originalStripeMerchantId ? "Stripe" : undefined,
}]))

type ActionResponse =
  | { delayMs?: number; state: PublicBookingActionState; throws?: false }
  | { delayMs?: number; throws: true }

type BrowserQaBridge = {
  actionResponses: { booking: ActionResponse[]; waitlist: ActionResponse[] }
  actionCalls: Array<{ kind: "booking" | "waitlist"; fields: Record<string, string> }>
  pushes: string[]
}

declare global {
  interface Window {
    __publicBookingQa: BrowserQaBridge
  }
}

function transpile(source: string) {
  return ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText
}

/**
 * Bundles the real BookingPicker against presentation and transport stubs. The
 * fixture exercises production state/effect/form code without rendering a
 * database-backed public page or invoking a real Server Action.
 */
async function buildPublicBookingFixtureBundle() {
  if (fixtureBundle) return fixtureBundle

  const bundleRoot = mkdtempSync(path.join(tmpdir(), "massagelab-public-booking-traffic-"))
  fixtureRoot = bundleRoot
  const outputRoot = path.join(fixtureRoot, "dist")
  const pickerPath = path.join(fixtureRoot, "booking-picker.js")
  const statePath = path.join(fixtureRoot, "public-booking-state.js")
  const actionsPath = path.join(fixtureRoot, "actions.js")
  const navigationPath = path.join(fixtureRoot, "navigation.js")
  const linkPath = path.join(fixtureRoot, "link.js")
  const uiPath = path.join(fixtureRoot, "ui.js")
  const utilsPath = path.join(fixtureRoot, "utils.js")
  const entryPath = path.join(fixtureRoot, "entry.js")

  writeFileSync(pickerPath, transpile(readFileSync(
    path.join(projectRoot, "app/book/[practiceSlug]/booking-picker.tsx"),
    "utf8",
  )))
  // Compile the picker's TypeScript dependencies into the same temporary fixture.
  const sourceDependencies = {
    "../fixed-location-details$": "app/book/fixed-location-details.tsx",
    "../booking-credit-choice$": "app/book/booking-credit-choice.tsx",
    "@/app/book/booking-attendee-fields$": "app/book/booking-attendee-fields.tsx",
    "../appointment-notice-fields$": "app/book/appointment-notice-fields.tsx",
    "./waitlist-notice-fields$": "app/book/[practiceSlug]/waitlist-notice-fields.tsx",
    "@/lib/fixed-practice-locations$": "lib/fixed-practice-locations.ts",
    "@/lib/mobile-practice-visits$": "lib/mobile-practice-visits.ts",
    "@/lib/practice-payments/booking-credit-terms$": "lib/practice-payments/booking-credit-terms.ts",
    "./booking-credit-cancellation.ts$": "lib/practice-payments/booking-credit-cancellation.ts",
  }
  const pickerDependencies = Object.fromEntries(Object.entries(sourceDependencies).map(([specifier, source]) => {
    const compiledPath = path.join(bundleRoot, `${path.basename(source, path.extname(source))}.js`)
    writeFileSync(compiledPath, transpile(readFileSync(path.join(projectRoot, source), "utf8")))
    return [specifier, compiledPath]
  }))
  writeFileSync(statePath, transpile(readFileSync(
    path.join(projectRoot, "app/calendar/actions/public-booking-state.ts"),
    "utf8",
  )))
  writeFileSync(actionsPath, `
    async function run(kind, formData) {
      const bridge = window.__publicBookingQa;
      const fields = {};
      for (const [name, value] of formData.entries()) fields[name] = String(value);
      bridge.actionCalls.push({ kind, fields });
      const response = bridge.actionResponses[kind].shift();
      if (!response) throw new Error("Missing intercepted action response for " + kind);
      if (response.delayMs) await new Promise((resolve) => window.setTimeout(resolve, response.delayMs));
      if (response.throws) throw new Error("Intercepted ambiguous action transport failure");
      return response.state;
    }
    export async function requestBookingSequenceAction(_previousState, formData) {
      return run("booking", formData);
    }
    export async function joinBookingWaitlistAction(_previousState, formData) {
      return run("waitlist", formData);
    }
  `)
  writeFileSync(navigationPath, `
    const router = {
      push(href) {
        window.__publicBookingQa.pushes.push(href);
        window.history.pushState({}, "", href);
        window.dispatchEvent(new PopStateEvent("popstate"));
      },
    };
    export function usePathname() { return window.location.pathname; }
    export function useRouter() { return router; }
  `)
  writeFileSync(linkPath, `
    import React from "react";
    export default function Link({ href, children, ...props }) {
      return React.createElement("a", { ...props, href }, children);
    }
  `)
  writeFileSync(uiPath, `
    import React from "react";
    const div = (name) => function Component({ children, asChild, ...props }) {
      if (asChild && React.isValidElement(children)) return React.cloneElement(children, props);
      return React.createElement("div", { ...props, "data-qa-ui": name }, children);
    };
    export function AppSurface({ title, description, icon, children, contentClassName, ...props }) {
      return React.createElement("section", props,
        title ? React.createElement("h2", null, icon, title) : null,
        description ? React.createElement("p", null, description) : null,
        children,
      );
    }
    export const Badge = div("badge");
    export const Card = div("card");
    export const CardContent = div("card-content");
    export const CardDescription = div("card-description");
    export const CardHeader = div("card-header");
    export function CardTitle({ children, ...props }) { return React.createElement("h2", props, children); }
    export const Dialog = div("dialog");
    export const DialogContent = div("dialog-content");
    export const DialogDescription = div("dialog-description");
    export const DialogFooter = div("dialog-footer");
    export const DialogHeader = div("dialog-header");
    export const DialogTitle = div("dialog-title");
    export const DialogTrigger = div("dialog-trigger");
    export const DialogClose = div("dialog-close");
    export const Popover = div("popover");
    export const PopoverContent = div("popover-content");
    export const PopoverTrigger = div("popover-trigger");
    export const Separator = () => React.createElement("hr");
    export const Calendar = () => React.createElement("div", { "data-qa-ui": "calendar" });
    export const Label = ({ htmlFor, children, ...props }) => React.createElement("label", { ...props, htmlFor }, children);
    export const Input = React.forwardRef((props, ref) => React.createElement("input", { ...props, ref }));
    export const Button = React.forwardRef(({ asChild, children, variant, size, ...props }, ref) => {
      if (asChild && React.isValidElement(children)) return React.cloneElement(children, { ...props, ref });
      return React.createElement("button", { ...props, ref }, children);
    });
  `)
  writeFileSync(utilsPath, "export function cn(...values) { return values.filter(Boolean).join(' '); }\n")
  writeFileSync(entryPath, `
    import React from "react";
    import { createRoot } from "react-dom/client";
    import { BookingPicker } from ${JSON.stringify(pickerPath)};

    window.__publicBookingQa = {
      actionResponses: { booking: [], waitlist: [] },
      actionCalls: [],
      pushes: [],
    };
    const params = new URLSearchParams(window.location.search);
    const signedIn = params.get("signedIn") === "1";
    const anyProvider = params.get("anyProvider") === "1";
    const merchant = ${JSON.stringify(merchantModels)}[params.get("merchant")];
    const previewOptionsAction = params.get("preview") === "1"
      ? async () => ${JSON.stringify([option("2026-09-02T10:00:00.000Z")])}
      : undefined;
    const variant = (id, name, durationMinutes) => ({
      id,
      serviceId: "service-1",
      serviceName: "Massage",
      name,
      durationMinutes,
      priceCents: 9000,
      currency: "USD",
      providerIds: anyProvider ? ["provider-1", "provider-2"] : ["provider-1"],
    });
    const model = {
      practiceId: "practice-browser-qa",
      practiceSlug: "browser-qa",
      practiceName: "Browser QA Practice",
      timeZone: "UTC",
      fixedLocations: params.get("fixedLocations") === "1" ? [
        { id: "studio-east", name: "East studio", address: null, timezone: "UTC", weeklyHours: [] },
        { id: "studio-west", name: "West studio", address: null, timezone: "UTC", weeklyHours: [] },
      ] : undefined,
      policy: { approvalMode: "AUTO_CONFIRM", anyProviderEnabled: true, requireClientAccount: false, teamSequencingEnabled: true,
        prepaymentPolicyVersion: params.get("prepayment") === "1" ? "full-prepayment-v1" : undefined },
      viewer: { isSignedIn: signedIn },
      primaryServices: [{
        id: "service-1",
        name: "Massage",
        description: "A deterministic browser-only fixture.",
        variants: [variant("variant-1", "Restorative", 60), variant("variant-2", "Deep reset", 75)],
      }],
      addOnServices: [],
      providers: [
        ...(anyProvider ? [{ id: "", label: "Any available provider" }] : []),
        { id: "provider-1", label: "QA Provider" },
        ...(anyProvider ? [{ id: "provider-2", label: "Other Provider" }] : []),
      ],
      merchants: merchant ? { "provider-1": merchant } : undefined,
      proximity: { enabled: false, label: null, latitude: null, longitude: null, radiusMiles: 50 },
    };
    createRoot(document.getElementById("root")).render(React.createElement(BookingPicker, { model, previewOptionsAction }));
  `)

  const webpack = require("next/dist/compiled/webpack/webpack").webpack
  await new Promise<void>((resolve, reject) => {
    webpack({
      mode: "development",
      context: projectRoot,
      entry: entryPath,
      devtool: false,
      output: { path: outputRoot, filename: "fixture.js" },
      resolve: {
        extensions: [".js"],
        alias: {
          ...pickerDependencies,
          "./fixed-practice-locations.ts$": pickerDependencies["@/lib/fixed-practice-locations$"],
          "./calendar.js$": path.join(projectRoot, "lib/calendar.js"),
          "@/app/calendar/actions$": actionsPath,
          "@/app/calendar/actions/public-booking-state$": statePath,
          "@/components/ui/app-surface$": uiPath,
          "@/components/ui/badge$": uiPath,
          "@/components/ui/button$": uiPath,
          "@/components/ui/calendar$": uiPath,
          "@/components/ui/card$": uiPath,
          "@/components/ui/dialog$": uiPath,
          "@/components/ui/input$": uiPath,
          "@/components/ui/label$": uiPath,
          "@/components/ui/popover$": uiPath,
          "@/components/ui/separator$": uiPath,
          "@/lib/practice-payments/booking-prepayment$": path.join(projectRoot, "lib/practice-payments/booking-prepayment.js"),
          "@/lib/practice-payments/booking-card-reserve$": path.join(projectRoot, "lib/practice-payments/booking-card-reserve.js"),
          "@/lib/practice-payments/domain$": path.join(projectRoot, "lib/practice-payments/domain.js"),
          "@/lib/public-booking-constants$": path.join(projectRoot, "lib/public-booking-constants.js"),
          "@/lib/public-booking-picker$": path.join(projectRoot, "lib/public-booking-picker.js"),
          "@/lib/utils$": utilsPath,
          "next/link$": linkPath,
          "next/navigation$": navigationPath,
        },
        modules: require.resolve.paths("react") ?? ["node_modules"],
      },
    }, (error: Error | null, stats: { hasErrors(): boolean; toString(options: object): string } | undefined) => {
      if (error) return reject(error)
      if (!stats) return reject(new Error("The public-booking fixture build produced no stats."))
      if (stats.hasErrors()) return reject(new Error(stats.toString({ errors: true, warnings: false })))
      resolve()
    })
  })

  fixtureBundle = readFileSync(path.join(outputRoot, "fixture.js"), "utf8")
  return fixtureBundle
}

function option(startsAt: string) {
  const endsAt = new Date(new Date(startsAt).getTime() + 60 * 60_000).toISOString()
  return {
    startsAt,
    endsAt,
    status: "CONFIRMED",
    totalMassageCapacityMinutes: 60,
    items: [{
      sortOrder: 0,
      providerUserId: "provider-1",
      providerLabel: "QA Provider",
      serviceVariantId: "variant-1",
      serviceName: "Massage",
      serviceVariantName: "Restorative",
      startsAt,
      endsAt,
      massageCapacityMinutes: 60,
    }],
  }
}

async function fulfillJson(route: Route, status: number, payload: unknown, headers: Record<string, string> = {}) {
  await route.fulfill({
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
    body: JSON.stringify(payload),
  })
}

async function openFixture({
  page,
  signedIn = false,
  preview = false,
  anyProvider = false,
  merchant,
  prepayment = false,
  fixedLocations = false,
  availability,
}: {
  page: Page
  signedIn?: boolean
  preview?: boolean
  anyProvider?: boolean
  merchant?: keyof typeof merchantFixtures
  prepayment?: boolean
  fixedLocations?: boolean
  availability: (route: Route, call: number) => Promise<void>
}) {
  const bundle = await buildPublicBookingFixtureBundle()
  const unexpectedRequests: string[] = []
  const availabilityBodies: Array<Record<string, unknown>> = []
  let availabilityCalls = 0

  await page.route("**/*", async (route) => {
    unexpectedRequests.push(route.request().url())
    await route.abort()
  })
  await page.route((url) => url.pathname === availabilityPath, async (route) => {
    availabilityCalls += 1
    availabilityBodies.push(route.request().postDataJSON() as Record<string, unknown>)
    await availability(route, availabilityCalls)
  })
  await page.route((url) => url.pathname === fixtureBundlePath, async (route) => {
    await route.fulfill({ status: 200, contentType: "text/javascript; charset=utf-8", body: bundle })
  })
  await page.route((url) => url.pathname === fixturePath, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: `<main><div id="public-booking-step-indicators"></div><div id="root"></div></main><script src="${fixtureBundlePath}"></script>`,
    })
  })

  const params = new URLSearchParams({ signedIn: signedIn ? "1" : "0", preview: preview ? "1" : "0",
    anyProvider: anyProvider ? "1" : "0", prepayment: prepayment ? "1" : "0" })
  if (fixedLocations) params.set("fixedLocations", "1")
  if (merchant) params.set("merchant", merchant)
  await page.goto(`${fixturePath}?${params}`, { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("heading", { name: "Services and add-ons" })).toBeVisible()
  return {
    availabilityCalls: () => availabilityCalls,
    availabilityBodies,
    unexpectedRequests,
  }
}

async function pauseClock(page: Page) {
  await page.clock.install({ time: fixedNow })
  await page.clock.pauseAt(fixedNow)
}

async function goToTimeStep(page: Page, { signedIn = false }: { signedIn?: boolean } = {}) {
  await page.getByRole("button", { name: "Continue", exact: true }).click()
  if (!signedIn) {
    await page.getByLabel("Name", { exact: true }).fill("Guest Person")
    await page.getByLabel("Email", { exact: true }).fill("guest@example.test")
    await page.getByLabel("Phone", { exact: true }).fill("555-0100")
  }
  await page.getByRole("button", { name: "Choose time", exact: true }).click()
}

async function setActionResponses(page: Page, kind: "booking" | "waitlist", responses: ActionResponse[]) {
  await page.evaluate(({ actionKind, values }) => {
    window.__publicBookingQa.actionResponses[actionKind] = values
  }, { actionKind: kind, values: responses })
}

async function actionSnapshot(page: Page) {
  return page.evaluate(() => ({
    calls: window.__publicBookingQa.actionCalls,
    pushes: window.__publicBookingQa.pushes,
  }))
}

test.afterAll(() => {
  if (fixtureRoot) rmSync(fixtureRoot, { recursive: true, force: true })
})

for (const [merchant, seller] of [
  ["neither", "Practice Studio"], ["stripe", "Practice Studio"], ["square", "Square Studio"], ["both", "Square Studio"],
] as const) {
  test(`pay at the appointment with ${merchant} configured submits the shown business and no card consent`, async ({ page }) => {
    await pauseClock(page)
    const fixture = await openFixture({ page, signedIn: true, merchant,
      availability: (route) => fulfillJson(route, 200, { options: [option("2026-09-02T10:00:00.000Z")] }) })
    await page.clock.fastForward(350)
    await goToTimeStep(page, { signedIn: true })
    await page.getByRole("button", { name: "10:00 AM–11:00 AM", exact: true }).click()
    await expect(page.getByText(`Massage · Payment to ${seller}`)).toBeVisible()
    await expect(page.getByRole("group", { name: "Card to reserve" })).toHaveCount(0)
    await setActionResponses(page, "booking", [{ state: { status: "SUCCESS", redirectTo: "/book/browser-qa/success" } }])
    await page.getByRole("button", { name: "Book selected time" }).click()
    await expect(page).toHaveURL(/\/book\/browser-qa\/success$/)
    const { calls } = await actionSnapshot(page)
    expect(calls).toHaveLength(1)
    expect(calls[0].fields.merchantTerms).toBe(appointmentMerchantReviewKey(merchantFixtures[merchant]))
    expect(calls[0].fields).not.toHaveProperty("cardReserveAccepted")
    expect(fixture.unexpectedRequests).toEqual([])
  })
}

test("an online prepayment selection without a processor never offers checkout", async ({ page }) => {
  await pauseClock(page)
  await openFixture({ page, signedIn: true, merchant: "neither", prepayment: true,
    availability: (route) => fulfillJson(route, 200, { options: [option("2026-09-02T10:00:00.000Z")] }) })
  await page.clock.fastForward(350)
  await goToTimeStep(page, { signedIn: true })
  await page.getByRole("button", { name: "10:00 AM–11:00 AM", exact: true }).click()
  await expect(page.getByRole("button", { name: "Continue to payment" })).toBeDisabled()
  expect((await actionSnapshot(page)).calls).toEqual([])
})

test("owner preview can select a time without exposing public availability or submission controls", async ({ page }) => {
  await pauseClock(page)
  const fixture = await openFixture({
    page,
    signedIn: true,
    preview: true,
    availability: async (route) => route.abort(),
  })
  await page.clock.fastForward(350)
  await goToTimeStep(page, { signedIn: true })
  await page.getByRole("button", { name: "10:00 AM–11:00 AM", exact: true }).click()
  await expect(page.getByText("Appointment submission is disabled in preview.")).toBeVisible()
  await expect(page.locator("form")).toHaveCount(0)
  expect(fixture.availabilityCalls()).toBe(0)
  expect((await actionSnapshot(page)).calls).toEqual([])
})

test("availability waits 350ms and ignores an aborted stale response", async ({ page }) => {
  await pauseClock(page)
  let releaseFirst!: () => void
  const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve })
  const fixture = await openFixture({
    page,
    availability: async (route, call) => {
      if (call === 1) {
        await firstGate
        await fulfillJson(route, 200, { options: [option("2026-09-02T10:00:00.000Z")] }).catch(() => {})
        return
      }
      await fulfillJson(route, 200, { options: [option("2026-09-02T11:00:00.000Z")] })
    },
  })

  await page.clock.fastForward(349)
  expect(fixture.availabilityCalls()).toBe(0)
  await page.getByRole("button", { name: /Deep reset · 75 min/ }).click()
  await page.clock.fastForward(349)
  expect(fixture.availabilityCalls()).toBe(0)
  await page.clock.fastForward(1)
  await expect.poll(fixture.availabilityCalls).toBe(1)
  expect(fixture.availabilityBodies).toHaveLength(1)
  expect(fixture.availabilityBodies[0].primaryServiceVariantId).toBe("variant-2")

  await page.getByRole("button", { name: /Restorative · 60 min/ }).click()
  await page.clock.fastForward(349)
  expect(fixture.availabilityCalls()).toBe(1)
  await page.clock.fastForward(1)
  await expect.poll(fixture.availabilityCalls).toBe(2)
  expect(fixture.availabilityBodies).toHaveLength(2)
  expect(fixture.availabilityBodies[1].primaryServiceVariantId).toBe("variant-1")

  await goToTimeStep(page)
  await expect(page.getByRole("button", { name: "11:00 AM–12:00 PM", exact: true })).toBeVisible()
  releaseFirst()
  await page.clock.runFor(1_000)
  await expect(page.getByRole("button", { name: "10:00 AM–11:00 AM", exact: true })).toHaveCount(0)
  expect(fixture.unexpectedRequests).toEqual([])
})

test("availability honors Retry-After and 503 without automatic replay", async ({ page }) => {
  await pauseClock(page)
  let releaseFinal!: () => void
  const finalGate = new Promise<void>((resolve) => { releaseFinal = resolve })
  const fixture = await openFixture({
    page,
    availability: async (route, call) => {
      if (call === 1) {
        await fulfillJson(route, 429, { error: "Slow down." }, { "Retry-After": "1.5" })
        return
      }
      if (call === 2) {
        await fulfillJson(route, 429, { error: "Slow down." }, { "Retry-After": "3" })
        return
      }
      if (call === 3) {
        await fulfillJson(route, 503, { error: "Temporarily unavailable." })
        return
      }
      await finalGate
      await fulfillJson(route, 200, { options: [option("2026-09-02T10:00:00.000Z")] })
    },
  })
  await page.clock.fastForward(350)
  await expect.poll(fixture.availabilityCalls).toBe(1)
  await goToTimeStep(page)

  const retry = page.getByRole("button", { name: "Try again", exact: true })
  await expect(page.locator('p:not([role="status"])').filter({
    hasText: "Unable to load available times. Try again when you're ready.",
  })).toBeVisible()
  await expect(retry).toBeEnabled()
  await retry.click()
  await page.clock.fastForward(349)
  expect(fixture.availabilityCalls()).toBe(1)
  await page.clock.fastForward(1)
  await expect.poll(fixture.availabilityCalls).toBe(2)

  const retryCountdown = page.getByRole("button", { name: /^Try again in \d+s$/ })
  await expect(retryCountdown).toBeDisabled()
  const availabilityStatus = page.locator('p[role="status"].sr-only')
  await expect(availabilityStatus).toHaveText("Too many availability requests. Please wait before trying again.")
  await expect(page.locator('p:not([role="status"])').filter({
    hasText: "Too many availability requests. Please wait before trying again. Try again in 3 seconds.",
  })).toBeVisible()
  await page.clock.runFor(1_000)
  await expect(availabilityStatus).toHaveText("Too many availability requests. Please wait before trying again.")
  await expect(page.locator('p:not([role="status"])').filter({
    hasText: "Too many availability requests. Please wait before trying again. Try again in 2 seconds.",
  })).toBeVisible()
  await page.clock.runFor(1_999)
  expect(fixture.availabilityCalls()).toBe(2)
  await expect(retryCountdown).toBeDisabled()
  await page.clock.runFor(1)
  expect(fixture.availabilityCalls()).toBe(2)

  await expect(availabilityStatus).toHaveText("You can try again now.")
  await expect(retry).toBeEnabled()
  await retry.click()
  await page.clock.fastForward(350)
  await expect.poll(fixture.availabilityCalls).toBe(3)
  await expect(page.locator('p:not([role="status"])').filter({
    hasText: "Booking availability is temporarily unavailable. Try again when you're ready.",
  })).toBeVisible()
  await expect(retry).toBeEnabled()

  await retry.click()
  await page.clock.fastForward(350)
  await expect.poll(fixture.availabilityCalls).toBe(4)
  await expect(page.getByText("Loading available times...", { exact: true })).toBeVisible()
  releaseFinal()
  await expect(page.getByText("Weekly availability", { exact: true })).toBeVisible()
  expect(fixture.unexpectedRequests).toEqual([])
})

test("a pending booking keeps the submitted venue and receipt if the client tries to go back", async ({ page }) => {
  await pauseClock(page)
  const slot = option("2026-09-02T10:00:00.000Z")
  await openFixture({ page, signedIn: true, fixedLocations: true,
    availability: (route) => fulfillJson(route, 200, { options: [{ ...slot, fixedLocationId: "studio-east" }] }) })
  await page.clock.fastForward(350)
  await goToTimeStep(page, { signedIn: true })
  await page.getByRole("button", { name: "10:00 AM–11:00 AM", exact: true }).click()
  await setActionResponses(page, "booking", [{
    delayMs: 1_000,
    state: { status: "SUCCESS", redirectTo: "/book/browser-qa/success",
      receipt: { startsAt: slot.startsAt, endsAt: slot.endsAt, confirmed: true,
        location: { name: "East studio", address: null, timezone: "UTC", weeklyHours: [] } } },
  }])
  const bookingForm = page.locator('form:has(input[name="startsAt"])')
  const requestId = await bookingForm.locator('input[name="requestId"]').inputValue()
  await bookingForm.getByRole("button", { name: "Book selected time" }).click()
  await expect(bookingForm).toHaveAttribute("aria-busy", "true")

  const back = bookingForm.locator("..").getByRole("button", { name: "Back", exact: true })
  if (await back.isEnabled()) {
    await back.click()
    await page.getByRole("button", { name: "Back", exact: true }).click()
    await page.getByLabel("Booking location").selectOption("studio-west")
  }

  await page.clock.runFor(1_000)
  await expect(page.getByRole("status").filter({ hasText: "Appointment confirmed" })).toContainText("East studio")
  const { calls, pushes } = await actionSnapshot(page)
  expect(calls).toHaveLength(1)
  expect(calls[0].fields).toMatchObject({ requestId, fixedLocationId: "studio-east" })
  expect(pushes).toEqual(["/book/browser-qa/success"])
})

test("guest booking keeps one request identity through pending and recovery, then rotates deliberately", async ({ page }) => {
  await pauseClock(page)
  const fixture = await openFixture({
    page,
    availability: async (route) => fulfillJson(route, 200, {
      options: [option("2026-09-02T10:00:00.000Z")],
    }),
  })
  await page.clock.fastForward(350)
  await goToTimeStep(page)
  await page.getByRole("button", { name: "10:00 AM–11:00 AM", exact: true }).click()
  await setActionResponses(page, "booking", [
    {
      delayMs: 1_000,
      state: { status: "RATE_LIMITED", message: "Too many requests. Please wait before trying again.", retryAfterSeconds: 3 },
    },
    { state: { status: "CONFLICT", message: "This request could not be completed. Start a new request and try again." } },
    { state: { status: "CONFLICT", message: "This request could not be completed. Start a new request and try again." } },
    { delayMs: 500, throws: true },
    { state: {
      status: "SUCCESS",
      redirectTo: "/book/browser-qa/success",
      receipt: {
        startsAt: "2026-09-02T10:00:00.000Z",
        endsAt: "2026-09-02T11:00:00.000Z",
        confirmed: true,
      },
    } },
  ])

  const bookingForm = page.locator('form:has(input[name="startsAt"])')
  const requestIdInput = bookingForm.locator('input[name="requestId"]')
  const originalRequestId = await requestIdInput.inputValue()
  expect(originalRequestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  await bookingForm.getByRole("button", { name: "Book selected time" }).click()
  await expect(bookingForm).toHaveAttribute("aria-busy", "true")
  await expect(bookingForm.getByRole("button", { name: "Submitting request..." })).toBeDisabled()
  await page.clock.runFor(999)
  expect((await actionSnapshot(page)).calls).toHaveLength(1)
  await page.clock.runFor(1)
  await expect(bookingForm.getByRole("button", { name: "Try again in 3s" })).toBeDisabled()
  const bookingStatus = bookingForm.getByRole("status")
  await expect(bookingStatus).toHaveText("Too many requests. Please wait before trying again.")
  await expect(bookingForm.locator('p:not([role="status"])').filter({ hasText: "Try again in 3 seconds." })).toBeVisible()
  expect(await requestIdInput.inputValue()).toBe(originalRequestId)
  await page.clock.runFor(1_000)
  await expect(bookingStatus).toHaveText("Too many requests. Please wait before trying again.")
  await expect(bookingForm.locator('p:not([role="status"])').filter({ hasText: "Try again in 2 seconds." })).toBeVisible()
  await page.clock.runFor(1_999)
  expect((await actionSnapshot(page)).calls).toHaveLength(1)
  await page.clock.runFor(1)

  await expect(bookingStatus).toHaveText("You can try again now.")
  await bookingForm.getByRole("button", { name: "Book selected time" }).click()
  await expect(page.getByRole("alert")).toHaveText("This request could not be completed. Start a new request and try again.")
  expect(await requestIdInput.inputValue()).toBe(originalRequestId)
  await bookingForm.getByRole("button", { name: "Start a new booking request" }).click()
  const deliberateRequestId = await requestIdInput.inputValue()
  expect(deliberateRequestId).not.toBe(originalRequestId)
  await expect(page.getByRole("alert")).toHaveCount(0)

  await bookingForm.getByRole("button", { name: "Book selected time" }).click()
  await expect(bookingForm.getByRole("alert")).toHaveText("This request could not be completed. Start a new request and try again.")
  await bookingForm.getByRole("button", { name: "Book selected time" }).click()
  await expect(bookingForm.getByRole("button", { name: "Start a new booking request" })).toBeDisabled()
  await page.clock.runFor(500)
  await expect(bookingForm.getByRole("status")).toContainText("Booking is temporarily unavailable")
  expect(await requestIdInput.inputValue()).toBe(deliberateRequestId)
  await bookingForm.getByRole("button", { name: "Book selected time" }).click()
  await expect.poll(async () => (await actionSnapshot(page)).pushes).toEqual(["/book/browser-qa/success"])
  await expect(page).toHaveURL(/\/book\/browser-qa\/success$/)
  const receipt = page.getByRole("status").filter({ hasText: "Appointment confirmed" })
  await expect(receipt).toContainText(/Arrival .*10:00 AM/)
  await expect(receipt).toContainText(/Finish .*11:00 AM/)
  await page.clock.fastForward(350)
  await goToTimeStep(page)
  expect(await requestIdInput.inputValue()).not.toBe(deliberateRequestId)

  const snapshot = await actionSnapshot(page)
  expect(snapshot.calls.map((call) => call.fields.requestId)).toEqual([
    originalRequestId,
    originalRequestId,
    deliberateRequestId,
    deliberateRequestId,
    deliberateRequestId,
  ])
  expect(snapshot.calls[0].fields).toMatchObject({
    guestName: "Guest Person",
    guestEmail: "guest@example.test",
    guestPhone: "555-0100",
  })
  expect(snapshot.pushes).toHaveLength(1)
  expect(fixture.unexpectedRequests).toEqual([])
})

test("a stale appointment requires a fresh selection and submits the newly chosen therapist", async ({ page }) => {
  await pauseClock(page)
  const original = option("2026-09-02T10:00:00.000Z")
  const replacement = {
    ...original,
    items: original.items.map((item) => ({ ...item, providerUserId: "provider-2", providerLabel: "Other Provider" })),
  }
  const cachedOptions = [[original], [original], [original, replacement]]
  const fixture = await openFixture({
    page,
    signedIn: true,
    anyProvider: true,
    availability: async (route, call) => fulfillJson(route, 200, {
      options: cachedOptions[call - 1] ?? [{ ...replacement, status: "REQUESTED" }],
    }),
  })
  await page.clock.fastForward(350)
  await goToTimeStep(page, { signedIn: true })
  await setActionResponses(page, "booking", [
    { state: { status: "SELECTION_UNAVAILABLE", message: "Refresh times and choose another appointment." } },
    { state: { status: "SUCCESS", redirectTo: "/book/browser-qa/success" } },
  ])

  const time = page.getByRole("button", { name: "10:00 AM–11:00 AM", exact: true })
  const book = page.getByRole("button", { name: "Book selected time" })
  await time.click()
  await expect(page.getByRole("paragraph").filter({ hasText: /^QA Provider$/ })).toBeVisible()
  await book.click()
  await expect(page.getByRole("alert")).toHaveText("Refresh times and choose another appointment.")
  await expect(book).toBeDisabled()
  await page.getByRole("button", { name: "Refresh times", exact: true }).click()
  await page.clock.fastForward(350)
  const checkAgain = page.getByRole("button", { name: "Check availability again" })
  await expect(checkAgain).toBeVisible()
  await expect(page.getByRole("status").filter({ hasText: "Updated times are still pending." })).toBeVisible()
  await expect(page.getByText(/No available time fits/)).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Join waitlist" })).toHaveCount(0)
  await expect(time).toHaveCount(0)
  await page.getByRole("button", { name: "Back", exact: true }).click()
  await page.getByRole("button", { name: "Choose time", exact: true }).click()
  await expect(time).toHaveCount(0)
  await checkAgain.click()
  await page.clock.fastForward(350)
  await expect(time).toHaveCount(1)
  await expect(time).toBeVisible()
  await expect(time).toHaveAttribute("aria-pressed", "false")
  await expect(page.getByRole("button", { name: "Request selected time" })).toBeDisabled()
  await time.click()
  await expect(page.getByRole("paragraph").filter({ hasText: /^Other Provider$/ })).toBeVisible()
  await checkAgain.click()
  await page.clock.fastForward(350)
  await expect(page.getByText("These times are sent as appointment requests.")).toBeVisible()
  await expect(checkAgain).toHaveCount(0)
  await time.click()
  await page.getByRole("button", { name: "Request selected time" }).click()
  await expect(page).toHaveURL(/\/book\/browser-qa\/success$/)

  const { calls } = await actionSnapshot(page)
  expect(calls.map(({ fields }) => fields.sequenceOptionKey)).toEqual([
    '["2026-09-02T10:00:00.000Z",[["provider-1","variant-1","2026-09-02T10:00:00.000Z","2026-09-02T11:00:00.000Z"]]]',
    '["2026-09-02T10:00:00.000Z",[["provider-2","variant-1","2026-09-02T10:00:00.000Z","2026-09-02T11:00:00.000Z"]]]',
  ])
  expect(calls.map(({ fields }) => fields.expectedBookingStatus)).toEqual(["CONFIRMED", "REQUESTED"])
  expect(calls[1].fields.requestId).not.toBe(calls[0].fields.requestId)
  expect(fixture.unexpectedRequests).toEqual([])
})

test("signed-in clients can join the waitlist for a different window while a time is bookable", async ({ page }) => {
  await pauseClock(page)
  const fixture = await openFixture({
    page,
    signedIn: true,
    availability: async (route) => fulfillJson(route, 200, { options: [option("2026-09-02T10:00:00.000Z")] }),
  })
  await page.clock.fastForward(350)
  await goToTimeStep(page, { signedIn: true })
  await expect(page.getByLabel("Email", { exact: true })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "10:00 AM–11:00 AM", exact: true })).toBeVisible()
  await setActionResponses(page, "waitlist", [{
    delayMs: 750,
    state: { status: "SUCCESS", redirectTo: "/book/browser-qa/waitlist" },
  }])

  const waitlistForm = page.locator('form:has(input[name="requestId"]):not(:has(input[name="startsAt"]))')
  const requestIdInput = waitlistForm.locator('input[name="requestId"]')
  await waitlistForm.getByLabel("Window 1 starts").fill("2026-09-04T13:00")
  await waitlistForm.getByLabel("Window 1 ends").fill("2026-09-04T17:00")
  const requestId = await requestIdInput.inputValue()
  await waitlistForm.getByRole("button", { name: "Join waitlist" }).click()
  await expect(waitlistForm).toHaveAttribute("aria-busy", "true")
  await expect(waitlistForm.getByRole("button", { name: "Joining waitlist..." })).toBeDisabled()
  await page.clock.runFor(750)
  await expect(page).toHaveURL(/\/book\/browser-qa\/waitlist$/)
  expect(await requestIdInput.inputValue()).not.toBe(requestId)

  const snapshot = await actionSnapshot(page)
  expect(snapshot.calls).toHaveLength(1)
  expect(snapshot.calls[0].fields.requestId).toBe(requestId)
  expect(snapshot.calls[0].fields.guestName).toBeUndefined()
  expect(snapshot.calls[0].fields.guestEmail).toBeUndefined()
  expect(snapshot.calls[0].fields.guestPhone).toBeUndefined()
  expect(snapshot.calls[0].fields.windowStartsAt).toBe("2026-09-04T13:00")
  expect(snapshot.calls[0].fields.windowEndsAt).toBe("2026-09-04T17:00")
  expect(snapshot.pushes).toEqual(["/book/browser-qa/waitlist"])
  expect(fixture.unexpectedRequests).toEqual([])
})

test("a failed second booking clears the first booking receipt", async ({ page }) => {
  await pauseClock(page)
  await openFixture({ page, signedIn: true, merchant: "neither",
    availability: (route) => fulfillJson(route, 200, { options: [option("2026-09-02T10:00:00.000Z")] }),
  })
  await setActionResponses(page, "booking", [
    { state: { status: "SUCCESS", redirectTo: "/book/browser-qa?booking=requested",
      receipt: { confirmed: true, startsAt: "2026-09-02T10:00:00.000Z", endsAt: "2026-09-02T11:00:00.000Z" } } },
    { state: { status: "CONFLICT", message: "That appointment is no longer available." } },
  ])
  const bookTime = async () => {
    await page.clock.fastForward(350)
    await goToTimeStep(page, { signedIn: true })
    await page.getByRole("button", { name: "10:00 AM–11:00 AM", exact: true }).click()
    await page.getByRole("button", { name: "Book selected time" }).click()
  }
  await bookTime()
  const receipt = page.getByRole("heading", { name: "Appointment confirmed" })
  await expect(receipt).toBeVisible()
  await bookTime()
  await expect.poll(async () => (await actionSnapshot(page)).calls.length).toBe(2)
  await expect(page.getByRole("alert")).toHaveText("That appointment is no longer available.")
  await expect(receipt).toHaveCount(0)
})
