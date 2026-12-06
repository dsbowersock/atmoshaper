import { appointmentSeriesPath } from "../lib/appointment-series-display.ts"
import * as mobilePracticeVisits from "../lib/mobile-practice-visits.ts"
import * as calendarPermissions from "../lib/calendar-location-permissions.js"
import assert from "node:assert/strict"
import * as publicBookingUrl from "../lib/public-booking-url.js"
import { isPracticeBookingAddressHeld } from "../lib/practice-booking-address-lock.ts"
import { listTransferredPracticeCalendarAppointments } from "../lib/practice-departure-calendar.ts"
import { readFile } from "node:fs/promises"
import { createServer } from "node:http"
import test from "node:test"
import { chromium, expect } from "@playwright/test"
import { renderToStaticMarkup } from "react-dom/server"
import { jsx, jsxs } from "react/jsx-runtime"
import { loadAppointmentPilotAccess, withAppointmentPilot } from "./helpers/appointment-pilot.mjs"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"
import * as waitlist from "../lib/booking-waitlist.ts"
import * as bookingPrepayment from "../lib/practice-payments/booking-prepayment.js"
import * as calendar from "../lib/calendar.js"
import * as flows from "../lib/calendar-flows.js"
import * as membership from "../lib/membership.js"
import * as catalog from "../lib/service-catalog.js"
import * as appointmentProgress from "../lib/appointment-progress.js"
import * as creditCancellation from "../lib/practice-payments/booking-credit-cancellation.ts"
import * as calendarPreferences from "../lib/calendar-preferences.js"
import * as savedViews from "../lib/calendar-saved-views.ts"
import * as calendarWorkspace from "../lib/calendar-workspace.js"
import * as timedOccupancy from "../lib/waitlist-timed-occupancy.js"

const load = createCompiledModuleLoader(import.meta.url)
const pilotAccess = loadAppointmentPilotAccess()
const [source, accessSource, actionsSource, pageSource, selectionSource] = await Promise.all([
  ...["actions/setup.ts", "actions/access.ts", "actions.ts", "page.tsx"].map((file) =>
    readFile(new URL(`../app/calendar/${file}`, import.meta.url), "utf8")),
  readFile(new URL("../lib/independent-practice-setup.ts", import.meta.url), "utf8"),
])
const selection = load(selectionSource, "lib/independent-practice-setup.ts", {})
const actorId = "example-practitioner"
const otherId = "example-team-owner"
const teamId = "example-team"

class Redirect extends Error {}
const navigation = { redirect(path) { throw new Redirect(path) } }

/** Synthetic persistence and session boundaries for the real authenticated setup action. */
function fixture({ signedIn = true, profileFailure = false, existingOwner = false, existingFounder = null, selfFounded = false, subscriptions = [],
  teamRole = existingOwner ? "OWNER" : "THERAPIST", calendarAccessOverride } = {}) {
  const getCurrentSession = async () => signedIn ? { user: { id: actorId } } : null
  let state = {
    practices: [{ id: teamId, name: "Example Team", slug: "example-team", publicBookingSlug: "existing-public-booking",
      bookingPaymentMode: null, createdById: existingFounder }],
    memberships: [{ userId: actorId, practiceId: teamId, role: teamRole, calendarAccessOverride },
      { userId: otherId, practiceId: teamId, role: "OWNER" }],
    profiles: { [actorId]: { therapistName: "Previous profile", licenseNumber: "EXAMPLE-LICENSE" } },
    availability: [],
  }
  if (selfFounded) {
    state.practices.push({ id: "self-founded", name: "Example Solo", slug: "example-solo",
      publicBookingSlug: null, bookingPaymentMode: null, createdById: actorId })
    state.memberships.push({ userId: actorId, role: "OWNER", practiceId: "self-founded" })
  }
  const matches = (rows, where) => rows.filter((row) => Object.entries(where).every(([key, value]) => row[key] === value))
  const readEntitlements = {
    membershipSubscription: { findMany: async () => subscriptions },
    studentAccess: { findUnique: async () => null },
    temporaryFeatureGrant: { findMany: async () => [] },
    userRole: { findFirst: async () => null },
  }
  const repository = (data) => ({
    ...readEntitlements,
    $queryRaw: async (strings, slug, claimingPracticeId) => strings.join(" ").includes('FROM "PracticeBookingAddress"')
      ? [{ held: matches(data.practices, { slug }).some(({ id }) => id !== claimingPracticeId) }]
      : [],
    bookingWaitlistTimedReservation: { findMany: async () => [] },
    practiceMembership: {
      findUnique: async ({ where: { practiceId_userId: where } }) => matches(data.memberships, where)[0] ?? null,
      findFirst: async ({ where: { role, ...where } }) => matches(data.memberships, where).find((row) => role.in.includes(row.role)) ?? null,
      findMany: async ({ where }) => matches(data.memberships, where).map((row) => ({
        ...row, practice: data.practices.find(({ id }) => id === row.practiceId),
      })),
      count: async ({ where }) => matches(data.memberships, where).length,
    },
    therapistAvailabilityRule: { create: async ({ data: rule }) => {
      data.availability.push(rule)
      return { id: "new-rule" }
    } },
    practice: {
      findUnique: async ({ where }) => matches(data.practices, where)[0] ?? null,
      update: async ({ where: { memberships, ...where }, data: update }) => {
        const practice = matches(data.practices, where).find(({ id: practiceId }) =>
          matches(data.memberships, { practiceId, ...memberships.some }).length)
        if (!practice) throw new Error("Synthetic practice access denied")
        Object.assign(practice, update)
        return practice
      },
      create: async ({ data: input }) => {
        const { memberships, serviceTypes, ...fields } = input
        const practice = { id: `example-practice-${data.practices.length}`, publicBookingSlug: null,
          ...fields, bookingPaymentMode: fields.bookingPaymentMode ?? null }
        assert.ok(serviceTypes.create.variants.create.name)
        data.practices.push(practice)
        data.memberships.push({ ...memberships.create, practiceId: practice.id })
        return practice
      },
    },
    userProfile: {
      upsert: async ({ where, create, update }) => {
        if (profileFailure) throw new Error("Synthetic profile write failed")
        const profile = data.profiles[where.userId]
        data.profiles[where.userId] = profile ? { ...profile, ...update } : create
      },
    },
  })
  const emptyRows = { findMany: async () => [] }
  const prisma = {
    practiceMembership: {
      findMany: async ({ where }) => where.userId ? matches(state.memberships, where).map((row) => ({
        ...row, practice: state.practices.find(({ id }) => id === row.practiceId),
      })) : [],
      findFirst: async ({ where: { role, ...where } }) => {
        const row = matches(state.memberships, where).find((candidate) => role.in.includes(candidate.role))
        return row && { ...row, practice: state.practices.find(({ id }) => id === row.practiceId) }
      },
    },
    appointment: emptyRows,
    bookingWaitlistEntry: emptyRows,
    serviceVariant: emptyRows,
    userProfile: { findUnique: async ({ where }) => state.profiles[where.userId] ?? null },
    userPreference: { findUnique: async () => null },
    calendarEvent: emptyRows,
    practiceAppointmentDeparture: emptyRows,
    therapistAvailabilityRule: emptyRows,
    calendarAvailabilityScheduleInterval: emptyRows,
    async $transaction(run) {
      const draft = structuredClone(state)
      const result = await run(repository(draft))
      state = draft
      return result
    },
  }
  const access = load(accessSource, "app/calendar/actions/access.ts", {
    "server-only": {}, "next/navigation": navigation, "@/auth": { getCurrentSession },
    "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma }, "@/lib/calendar-flows": flows,
  })
  const setup = load(source, "app/calendar/actions/setup.ts", {
    "server-only": {}, "next/navigation": navigation, "next/cache": { revalidatePath() {} },
    "@/lib/prisma": { prisma }, "@/lib/calendar": calendar, "@/lib/membership": membership,
    "@/lib/calendar-location-permissions": calendarPermissions,
    "@/lib/service-catalog": catalog, "@/lib/calendar-readiness": { assertCalendarDatabaseReady: async () => {} },
    "@/lib/independent-practice-setup": selection, "@/lib/practitioner-calendar-lock": { lockPractitionerCalendar: async () => {} },
    "@/lib/practice-booking-address-lock": { isPracticeBookingAddressHeld, lockPracticeSlugAllocation: async () => {} },
    "@/lib/public-booking-url": publicBookingUrl,
    "@/lib/booking-waitlist-working-hours": { captureWaitlistWorkingHours: async () => [], queueWaitlistWorkingHoursRelease: async () => null },
    "@/lib/booking-waitlist-mail": {},
    "@/lib/account-surface-data": { clearAccountSurfaceDataCache() {} }, "./access": access,
  })
  const actions = load(actionsSource, "app/calendar/actions.ts", {
    "./actions/setup": setup, "./actions/booking": {}, "./actions/public-booking": {}, "./actions/preferences": {},
    "./actions/events": {}, "./actions/appointment-series": {}, "./actions/services": {}, "./actions/reschedule": {}, "./actions/cancel-personal": {},
    "@/lib/service-variant-editor": {},
  })
  return { prisma, access, actions, getCurrentSession, get state() { return structuredClone(state) } }
}

test("availability rules require view and change access to unassigned Calendar work", async () => {
  const unassigned = { allLocations: false, locationIds: ["venue"], unassigned: true }
  const assignedOnly = { ...unassigned, unassigned: false }
  const data = new FormData()
  for (const [key, value] of Object.entries({
    practiceId: teamId, therapistId: actorId, dayOfWeek: "1", startTime: "09:00", endTime: "10:00",
  })) data.set(key, value)
  for (const calendarAccessOverride of [{ view: assignedOnly, change: unassigned }, { view: unassigned, change: assignedOnly }]) {
    const app = fixture({ calendarAccessOverride })
    await assert.rejects(app.actions.createAvailabilityRuleAction(data),
      { message: "You need access to view and change unassigned Calendar items to edit availability." })
    assert.deepEqual(app.state.availability, [])
  }
  const app = fixture({ calendarAccessOverride: { view: unassigned, change: unassigned } })
  await app.actions.createAvailabilityRuleAction(data)
  assert.deepEqual(app.state.availability, [{ practiceId: teamId, therapistId: actorId, dayOfWeek: 1, startMinute: 540, endMinute: 600 }])
})

function form(fields = {}) {
  const input = new FormData()
  for (const [key, value] of Object.entries({
    name: "Example Solo", therapistName: "Example Therapist", therapistLocation: "Example City",
    bookingPaymentMode: "PAY_AT_APPOINTMENT", ...fields,
  })) input.set(key, value)
  return input
}

test("a member elsewhere can complete private independent setup with payment at the appointment", async () => {
  const app = fixture()
  await assert.rejects(app.actions.completePracticeSetupAction(form({ practiceId: teamId, userId: otherId })), {
    name: "Error", message: "/calendar?practice=example-practice-1&setup=complete",
  })
  assert.deepEqual(app.state.profiles[actorId], {
    therapistName: "Example Therapist", therapistLocation: "Example City", licenseNumber: "EXAMPLE-LICENSE",
  })
  assert.equal(app.state.profiles[otherId], undefined)
  assert.equal(app.state.practices[0].publicBookingSlug, "existing-public-booking")
  assert.equal(app.state.practices[1].publicBookingSlug, null)
  assert.equal(app.state.practices[1].bookingPaymentMode, "PAY_AT_APPOINTMENT")
  assert.ok(app.state.memberships.some(({ userId, role, practiceId }) => userId === actorId && role === "OWNER" && practiceId === "example-practice-1"))
})

test("a legacy owned workspace is reused without changing its public address, and replay does not create another", async () => {
  const app = fixture({ existingOwner: true })
  const redirected = { message: `/calendar?practice=${teamId}&setup=complete` }
  await assert.rejects(app.actions.completePracticeSetupAction(form({ reusePracticeId: teamId })), /Confirm the workspace/)
  await assert.rejects(app.actions.completePracticeSetupAction(form({ reusePracticeId: teamId, confirmLegacyReuse: "yes" })), redirected)
  await assert.rejects(app.actions.completePracticeSetupAction(form({ name: "Different name", reusePracticeId: teamId, confirmLegacyReuse: "yes" })), redirected)
  assert.deepEqual(app.state.practices, [{
    id: teamId, name: "Example Team", slug: "example-team", publicBookingSlug: "existing-public-booking",
    bookingPaymentMode: "PAY_AT_APPOINTMENT", createdById: null, independentOwnerId: actorId,
  }])
  await assert.rejects(app.actions.createPracticeAction(form()), /Free calendars include one solo workspace/)
})

test("independent setup prefers the self-founded workspace and rejects stale or cross-owner reuse", async () => {
  const app = fixture({ existingOwner: true, selfFounded: true })
  const before = app.state
  for (const reusePracticeId of [teamId, "missing"]) {
    await assert.rejects(app.actions.completePracticeSetupAction(form({ reusePracticeId, confirmLegacyReuse: "yes" })), /workspace is no longer available/)
    assert.deepEqual(app.state, before)
  }
  await assert.rejects(app.actions.completePracticeSetupAction(form({ reusePracticeId: "self-founded" })), {
    message: "/calendar?practice=self-founded&setup=complete",
  })
  assert.equal(app.state.practices[0].bookingPaymentMode, null)
  assert.equal(app.state.practices[1].bookingPaymentMode, "PAY_AT_APPOINTMENT")
})

test("another founder’s workspace cannot receive the independent setup write, and the basic ownership quota still applies", async () => {
  const app = fixture({ existingOwner: true, existingFounder: otherId })
  const before = app.state
  await assert.rejects(app.actions.completePracticeSetupAction(form({ reusePracticeId: teamId, confirmLegacyReuse: "yes" })), /workspace is no longer available/)
  await assert.rejects(app.actions.completePracticeSetupAction(form()), /Free calendars include one solo workspace/)
  assert.deepEqual(app.state, before)
})

test("existing full scheduling access can create an independent practice alongside a workspace founded by someone else", async () => {
  const app = fixture({ existingOwner: true, existingFounder: otherId, subscriptions: [{ status: "active", membershipLevel: "THERAPIST" }] })
  await assert.rejects(app.actions.completePracticeSetupAction(form()), { message: "/calendar?practice=example-practice-1&setup=complete" })
  assert.equal(app.state.practices[0].bookingPaymentMode, null)
  assert.equal(app.state.practices[1].createdById, actorId)
})

test("missing authentication, invalid payment choice and a failed profile write cannot finish setup", async () => {
  for (const [options, input, message] of [
    [{ signedIn: false }, form(), "/login"],
    [{}, form({ bookingPaymentMode: "FULL_PREPAYMENT" }), "Choose payment at the appointment to complete setup."],
    [{ existingOwner: true, profileFailure: true }, form({ reusePracticeId: teamId, confirmLegacyReuse: "yes" }), "Synthetic profile write failed"],
  ]) {
    const app = fixture(options)
    const before = app.state
    await assert.rejects(app.actions.completePracticeSetupAction(input), { message })
    assert.deepEqual(app.state, before)
  }
})

/** Renders the real Calendar page and exercises its real action over local HTTP with a synthetic session and repository. */
function fixturePage(app) {
  const container = (props) => jsx("div", props)
  const button = ({ asChild, children, type }) => asChild ? children : jsx("button", { type, children })
  const renderElement = (render) => (type, props, key) => type === "form" && props.action === app.actions.completePracticeSetupAction
    ? render(type, { ...props, action: "/calendar/setup", method: "post" }, key)
    : render(type, props, key)
  return load(pageSource, "app/calendar/page.tsx", {
    "react/jsx-runtime": { jsx: renderElement(jsx), jsxs: renderElement(jsxs) },
    "next/link": (props) => jsx("a", props),
    "@/lib/rsc-session": { getCurrentRscSession: app.getCurrentSession },
    "@/app/calendar/actions": app.actions,
    "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: app.prisma },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
    "@/lib/appointment-progress": appointmentProgress,
    "@/lib/practice-payments/booking-credit-cancellation": creditCancellation,
    "@/lib/calendar-preferences": calendarPreferences,
    "@/lib/calendar-saved-views": savedViews,
    "@/lib/calendar-saved-view-options": { loadSavedCalendarViewOptions: async (_db, _practiceId, _scope, providers) => ({
      providers, locations: [], resources: [],
    }) },
    "@/lib/calendar-workspace": calendarWorkspace,
    "@/lib/appointment-series-display": { appointmentSeriesPath },
    "@/lib/mobile-practice-visits": mobilePracticeVisits,
    "@/lib/practice-payments/pilot-access": pilotAccess,
    "@/lib/practice-departure-calendar": { listTransferredPracticeCalendarAppointments },
    "@/lib/calendar-flows": flows,
    "@/lib/waitlist-timed-occupancy.js": timedOccupancy,
    "@/lib/independent-practice-setup": selection,
    "./actions/access": app.access,
    "@/components/ui/app-surface": { AppSurface: ({ title, children }) => jsx("main", { children: [title, children] }) },
    "@/components/ui/button": { Button: button },
    "@/components/ui/card": { Card: container, CardHeader: container, CardTitle: container, CardDescription: container, CardContent: container },
    "@/components/ui/label": { Label: (props) => jsx("label", props) },
    "@/components/ui/input": { Input: (props) => jsx("input", props) },
    "./calendar-guidance-notice": { CalendarGuidanceNotice: () => null },
    "./calendar-operator-shell": { CalendarOperatorShell: ({ children }) => jsx("main", { children }) },
    "./calendar-workspace": { CalendarWorkspace: ({ practiceOptions, selectedPracticeId }) => jsx("h1", {
      children: practiceOptions.find(({ id }) => id === selectedPracticeId)?.name,
    }) },
    "@/components/wellness/personal-calendar-home": { PersonalCalendarHome: () => null },
  }).default
}

/** Renders the production management route with the same session and membership store as Calendar. */
async function requestsFixturePage(app, sweep = async () => {}) {
  const path = "app/calendar/requests/page.tsx"
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8")
  const container = (props) => jsx("div", props)
  return load(source, path, {
    "next/link": (props) => jsx("a", props),
    "@/app/calendar/actions": app.actions,
    "@/lib/rsc-session": { getCurrentRscSession: app.getCurrentSession },
    "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: { ...app.prisma, practiceFixedLocation: { findMany: async () => [] } } },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
    "@/lib/practice-payments/booking-prepayment": bookingPrepayment,
    "@/lib/practice-payments/booking-prepayment-service": { sweepExpiredBookingPrepayments: sweep },
    "@/lib/booking-waitlist": waitlist,
    "@/lib/practice-payments/pilot-access": pilotAccess,
    "@/components/ui/app-surface": {
      AppSurface: ({ title, description }) => jsx("div", { children: [title, description] }),
      AppInset: container,
    },
    "@/components/ui/button": { Button: ({ children }) => children },
    "@/components/ui/card": { Card: container, CardHeader: container, CardTitle: container, CardDescription: container, CardContent: container },
    "@/components/ui/input": {},
    "@/components/ui/label": {},
    "@/lib/booking-waitlist-staff": { withdrawableWaitlistOpeningWhere: () => ({}) },
    "./waitlist-opening-controls": {},
    "../calendar-operator-shell": { CalendarOperatorShell: container },
  }).default
}

test("Requests opens the private pilot only for its designated current Owner", async () => {
  const searchParams = Promise.resolve({ practice: teamId })
  const buyerId = "example-pilot-buyer"

  for (const [teamRole, ownerId, allowed] of [
    ["OWNER", actorId, true],
    ["OWNER", otherId, false],
    ["STAFF", otherId, false],
    ["THERAPIST", actorId, false],
  ]) {
    const app = fixture({ teamRole })
    const calls = []
    app.prisma.appointment = { findMany: async () => { calls.push("appointments"); return [] } }
    app.prisma.bookingWaitlistEntry = { findMany: async () => { calls.push("waitlist"); return [] } }
    const page = await requestsFixturePage(app, async () => { calls.push("expiry") })

    await withAppointmentPilot({ practiceId: teamId, ownerId, buyerId }, async () => {
      const html = renderToStaticMarkup(await page({ searchParams }))
      if (allowed) assert.match(html, /No open appointment requests/)
      else assert.match(html, /No request review access/)
      assert.deepEqual(calls, allowed ? ["expiry", "appointments", "waitlist"] : [], `${teamRole}, designated Owner ${ownerId}`)
    })
  }
})

test("Requests retains a non-pilot therapist's schedule filter", async () => {
  const app = fixture()
  const request = app.prisma.appointment
  let where
  app.prisma.appointment = { findMany: async (args) => { where = args.where; return request.findMany(args) } }
  const page = await requestsFixturePage(app)

  await withAppointmentPilot({ practiceId: "example-private-practice", ownerId: otherId, buyerId: "example-pilot-buyer" }, async () => {
    const html = renderToStaticMarkup(await page({ searchParams: Promise.resolve({ practice: teamId }) }))
    assert.match(html, /No open appointment requests/)
    assert.equal(where.practiceId, teamId)
    assert.equal(where.therapistId, actorId)
  })
})

test("signed-in browser flow creates and reopens an independent cash-ready workspace", { timeout: 30_000 }, async () => {
  const app = fixture()
  const pageRoute = fixturePage(app)
  const requestsRoute = await requestsFixturePage(app)
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://localhost")
      if (request.method === "GET" && url.pathname === "/calendar") {
        const page = await pageRoute({ searchParams: Promise.resolve(Object.fromEntries(url.searchParams)) })
        response.setHeader("Content-Type", "text/html; charset=utf-8")
        response.end(renderToStaticMarkup(page))
      } else if (request.method === "GET" && url.pathname === "/calendar/requests") {
        const page = await requestsRoute({ searchParams: Promise.resolve(Object.fromEntries(url.searchParams)) })
        response.setHeader("Content-Type", "text/html; charset=utf-8")
        response.end(renderToStaticMarkup(page))
      } else if (request.method === "POST" && url.pathname === "/calendar/setup") {
        const body = []
        for await (const chunk of request) body.push(chunk)
        const fields = new FormData()
        for (const [key, value] of new URLSearchParams(Buffer.concat(body).toString())) fields.append(key, value)
        await app.actions.completePracticeSetupAction(fields)
      } else {
        response.writeHead(404).end()
      }
    } catch (error) {
      if (error instanceof Redirect) response.writeHead(303, { Location: error.message }).end()
      else response.writeHead(500).end(String(error))
    }
  })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  let browser
  try {
    browser = await chromium.launch()
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    const origin = `http://127.0.0.1:${server.address().port}`
    await page.route("**/*", (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    await page.goto(`${origin}/calendar?setup=practice`)
    await expect(page.getByRole("heading", { name: "Example Team" })).toBeVisible()
    await page.getByRole("link", { name: "Independent practice setup" }).click()
    await expect(page.getByRole("heading", { name: "Create a practice calendar" })).toBeVisible()
    await expect(page.getByLabel("Professional name")).toHaveValue("Previous profile")
    await page.getByLabel("Practice name").fill("Example Solo")
    await page.getByLabel("Professional name").fill("Example Therapist")
    await page.getByLabel("Professional location (optional)").fill("Example City")
    const cash = page.getByRole("radio", { name: "Pay at the appointment, including cash" })
    await expect(cash).not.toBeChecked()
    await cash.check()
    await page.getByRole("button", { name: "Finish setup" }).click()
    await expect(page.getByRole("heading", { name: "Example Solo" })).toBeVisible()
    await expect(page.getByRole("status")).toContainText("Practice setup saved")
    await page.getByRole("link", { name: "Independent practice setup" }).click()
    await expect(page.getByText("You’ll use your existing workspace, Example Solo.")).toBeVisible()
    await expect(page.getByLabel("Professional name")).toHaveValue("Example Therapist")
    await expect(cash).toBeChecked()
    await page.getByRole("button", { name: "Finish setup" }).click()
    await expect(page.getByRole("heading", { name: "Example Solo" })).toBeVisible()
    assert.equal(app.state.practices.length, 2)
    await expect(page.getByLabel("Selected practice management")).toContainText("Example Solo · Owner")
    await page.getByRole("link", { name: "Requests", exact: true }).click()
    await expect(page).toHaveURL(`${origin}/calendar/requests?practice=example-practice-1`)
    await expect(page.getByText("No open appointment requests.")).toBeVisible()
    await page.getByRole("link", { name: "Back to calendar" }).click()
    await expect(page).toHaveURL(`${origin}/calendar?practice=example-practice-1`)
    await page.goto(`${origin}/calendar?practice=${teamId}`)
    await expect(page.getByLabel("Selected practice management")).toContainText("Example Team · Therapist")
    await page.getByRole("link", { name: "Requests", exact: true }).click()
    await expect(page).toHaveURL(`${origin}/calendar/requests?practice=${teamId}`)
    await page.goto(`${origin}/calendar/requests?practice=unrelated-practice`)
    await expect(page.getByText("No request review access")).toBeVisible()
    await expect(page.getByText("No open appointment requests.")).toHaveCount(0)
  } finally {
    try { await browser?.close() } finally { await new Promise((resolve) => server.close(resolve)) }
  }
})
