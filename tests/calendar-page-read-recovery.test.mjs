import { appointmentSeriesPath } from "../lib/appointment-series-display.ts"
import * as mobilePracticeVisits from "../lib/mobile-practice-visits.ts"
import * as calendarPermissions from "../lib/calendar-location-permissions.js"
import * as timedOccupancy from "../lib/waitlist-timed-occupancy.js"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { loadAppointmentPilotAccess } from "./helpers/appointment-pilot.mjs"
import { createCompiledModuleLoader, createElement, elementText, findElement, renderFunctionComponents } from "./helpers/compiled-module.mjs"
import { normalizeCalendarPreferences } from "../lib/calendar-preferences.js"
import { selectIndependentSetupPractice } from "../lib/independent-practice-setup.ts"
import { listTransferredPracticeCalendarAppointments } from "../lib/practice-departure-calendar.ts"
import * as appointmentProgress from "../lib/appointment-progress.js"
import * as creditCancellation from "../lib/practice-payments/booking-credit-cancellation.ts"
import { CALENDAR_BLOCKING_STATUSES } from "../lib/calendar-flows.js"
import * as calendarWorkspace from "../lib/calendar-workspace.js"
import * as savedViews from "../lib/calendar-saved-views.ts"
const { calendarWorkspaceOwnerKey } = calendarWorkspace

const load = createCompiledModuleLoader(import.meta.url)
const pilotAccess = loadAppointmentPilotAccess()
const source = await readFile(new URL("../app/calendar/page.tsx", import.meta.url), "utf8")
const unavailableTitle = "Calendar is temporarily unavailable"
const privateFailure = "invented backend failure detail must never appear in the page"
const practiceId = "invented-owned-practice"
const userId = "invented-owner"
const provider = { userId, user: { name: "Invented provider", email: "provider@example.test" } }

/** Runs the actual async page with explicit read doubles; no DB, request, action or provider starts. */
function fixture(options = {}) {
  const calls = []
  const nodes = {
    AppSurface: ({ title, description, children }) => createElement("section", { children: [title, description, children] }),
    CalendarWorkspace: (props) => createElement("workspace", props),
  }
  const read = async (name, value, args) => {
    calls.push({ name, args })
    if (options.fail === name) throw new Error(privateFailure)
    return value
  }
  const prisma = {
    bookingWaitlistTimedReservation: { findMany: (args) => read("waitlistBusy",
      typeof options.waitlistBusy === "function" ? options.waitlistBusy(args) : options.waitlistBusy ?? [], args) },
    practiceMembership: {
      findMany: (args) => args.where.userId
        ? read("membership", options.memberships ?? [{ practiceId, role: "OWNER", practice: { id: practiceId } }], args)
        : read("providers", options.providers ?? [provider], args),
    },
    calendarEvent: { findMany: (args) => args.where.practiceId?.not
      ? read("crossPracticeBusy", options.crossPracticeBusy ?? [], args)
      : read("events", options.events ?? [], args) },
    practiceAppointmentDeparture: {
      findMany: (args) => read("transferredAppointments", options.transferredAppointments ?? [], args),
    },
    userProfile: { findUnique: (args) => read("profile", options.profile ?? null, args) },
    userPreference: { findUnique: (args) => read("preferences", options.preferences ?? null, args) },
    therapistAvailabilityRule: { findMany: (args) => read("availability", options.availability ?? [], args) },
    calendarAvailabilityScheduleInterval: { findMany: (args) => read("intervals", options.intervals ?? [], args) },
    externalCalendarBusyBlock: { findMany: (args) => read("busy", options.busy ?? [], args) },
  }
  const pass = (props) => createElement("div", props)
  const page = load(source, "app/calendar/page.tsx", {
    "react/jsx-runtime": { jsx: createElement, jsxs: createElement, Fragment: "fragment" },
    "next/link": { default: pass },
    "lucide-react": { Plus: pass },
    "@/lib/rsc-session": { getCurrentRscSession: async () => options.anonymous ? null : { user: { id: userId } } },
    "@/app/calendar/actions": { completePracticeSetupAction: () => { throw new Error("WRITES_ARE_FORBIDDEN_IN_THIS_FIXTURE") } },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => read("readiness", options.ready !== false) },
    "@/lib/calendar-preferences": { normalizeCalendarPreferences },
    "@/lib/independent-practice-setup": { selectIndependentSetupPractice },
    "@/lib/practice-departure-calendar": { listTransferredPracticeCalendarAppointments },
    "@/lib/calendar-workspace": calendarWorkspace,
    "@/lib/calendar-saved-views": savedViews,
    "@/lib/calendar-saved-view-options": { loadSavedCalendarViewOptions: async (_db, _practiceId, _scope, providers) => ({
      providers, locations: [], resources: [],
    }) },
    "@/lib/appointment-series-display": { appointmentSeriesPath },
    "@/lib/mobile-practice-visits": mobilePracticeVisits,
    "@/lib/appointment-progress": appointmentProgress,
    "@/lib/practice-payments/booking-credit-cancellation": creditCancellation,
    "@/lib/practice-payments/pilot-access": pilotAccess,
    "@/lib/calendar-flows": { CALENDAR_BLOCKING_STATUSES },
    "@/lib/waitlist-timed-occupancy.js": timedOccupancy,
    "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma },
    "@/components/ui/app-surface": { AppSurface: nodes.AppSurface, appSurfaceClassName: "" },
    "@/components/ui/button": { Button: pass },
    "@/components/ui/card": { Card: pass, CardContent: pass, CardDescription: pass, CardHeader: pass, CardTitle: pass },
    "@/components/ui/input": { Input: pass },
    "@/components/ui/label": { Label: pass },
    "./actions/access": { PRACTICE_SCHEDULING_ROLES: ["OWNER", "STAFF"] },
    "./calendar-guidance-notice": { CalendarGuidanceNotice: pass },
    "./calendar-operator-shell": { CalendarOperatorShell: pass },
    "./calendar-workspace": { CalendarWorkspace: nodes.CalendarWorkspace },
    "@/components/wellness/personal-calendar-home": { PersonalCalendarHome: (props) => createElement("personal-calendar",props) },
    "@/components/wellness/calendar-view-navigation": { CalendarViewNavigation: pass },
  }).default
  return {
    calls,
    async run(params = {}) {
      const tree = await page({ searchParams: Promise.resolve(params) })
      const rendered = renderFunctionComponents(tree)
      return {
        text: elementText(rendered),
        setupLink: findElement(tree, (node) => node.props.href === "/calendar?setup=independent")?.props.href ?? null,
        professionalName: findElement(rendered, (node) => node.props.name === "therapistName")?.props.defaultValue ?? null,
        workspace: findElement(tree, (node) => node.type === nodes.CalendarWorkspace)?.props ?? null,
        workspaceKey: findElement(tree, (node) => node.type === nodes.CalendarWorkspace)?.key ?? null,
        personal: findElement(rendered, (node) => node.type === "personal-calendar")?.props ?? null,
      }
    },
  }
}

/** A failed required read must not present partial data as an empty, bookable calendar. */
function assertUnavailable(result) {
  assert.equal(result.workspace, null)
  assert.match(result.text, new RegExp(unavailableTitle))
  assert.match(result.text, /Please try again later or contact support/)
  assert.equal(result.text.includes(privateFailure), false)
}

test("anonymous visitors keep the sign-in gate without reading calendar data", async () => {
  const input = fixture({ anonymous: true })
  const result = await input.run()
  assert.match(result.text, /Sign in to use practice scheduling/)
  assert.equal(result.workspace, null)
  assert.deepEqual(input.calls, [])
})

test("signed-in users without a practice get a personal view without creating a practice", async () => {
  const input = fixture({memberships:[]}), result = await input.run({date:"2026-11-20"})
  assert.equal(result.personal.isSignedIn,true); assert.equal(result.personal.initialDay,"2026-11-20")
  assert.equal(result.workspace,null)
  assert.deepEqual(input.calls.map((call) => call.name),["readiness","membership"])
  const setup = await fixture({memberships:[]}).run({setup:"practice"})
  assert.match(setup.text,/Create a practice calendar/); assert.equal(setup.personal,null)
})

test("unready schema keeps the existing unavailable surface without workspace reads", async () => {
  const input = fixture({ ready: false })
  assertUnavailable(await input.run())
  assert.deepEqual(input.calls.map((call) => call.name), ["readiness"])
})

test("membership read failure preserves the existing unavailable surface", async () => {
  const input = fixture({ fail: "membership" })
  assertUnavailable(await input.run())
  assert.deepEqual(input.calls.map((call) => call.name), ["readiness", "membership"])
})

for (const stage of ["events", "providers", "preferences", "availability", "intervals", "transferredAppointments", "busy", "crossPracticeBusy", "waitlistBusy"]) {
  test(`${stage} read failure shows generic unavailability and never a partial workspace`, async () => {
    const input = fixture({ fail: stage })
    assertUnavailable(await input.run())
    assert.ok(input.calls.some((call) => call.name === stage))
    if (!["busy", "crossPracticeBusy", "waitlistBusy"].includes(stage)) assert.equal(input.calls.some((call) => call.name === "busy"), false)
  })
}

test("explicit practice setup still offers creation without workspace queries", async () => {
  const input = fixture({ memberships: [] })
  const result = await input.run({ setup: "practice" })
  assert.match(result.text, /Create a practice calendar/)
  assert.equal(result.workspace, null)
  assert.deepEqual(input.calls.map((call) => call.name), ["readiness", "membership", "profile"])
})

test("members can open independent setup from Calendar and reuse their account profile", async () => {
  const input = fixture({
    memberships: [{ practiceId, role: "THERAPIST", practice: { id: practiceId, name: "Example Team" } }],
    profile: { therapistName: "Example Professional Name" },
  })
  const calendar = await input.run({ practice: practiceId, setup: "practice" })
  assert.ok(calendar.workspace)
  assert.equal(calendar.setupLink, "/calendar?setup=independent")
  const setup = await input.run({ setup: "independent" })
  assert.equal(setup.workspace, null)
  assert.equal(setup.professionalName, "Example Professional Name")
  assert.match(setup.text, /Pay at the appointment, including cash/)
  assert.doesNotMatch(setup.text, /Example Team/)
})

test("a successful genuinely empty calendar still renders with normalized preferences", async () => {
  const input = fixture({ providers: [] })
  const result = await input.run()
  assert.ok(result.workspace)
  assert.deepEqual(result.workspace.events, [])
  assert.deepEqual(result.workspace.providers, [])
  assert.deepEqual(result.workspace.providerAvailability, [])
  assert.deepEqual(result.workspace.preferences, normalizeCalendarPreferences({}))
  assert.equal(input.calls.some((call) => call.name === "busy"), false)
})

test("a requested distant day bounds both practice events and external busy reads", async () => {
  const input = fixture(), day = new Date("2030-02-12T12:00:00")
  const result = await input.run({ date: "2030-02-12" })
  assert.equal(result.workspace.initialDate, "2030-02-12")
  for (const name of ["events", "busy", "crossPracticeBusy"]) {
    const query = input.calls.find((call) => call.name === name).args.where
    assert.ok(query.startsAt.lt > day, `${name} must include the displayed day`)
    assert.ok(query.endsAt.gt <= day, `${name} must begin before the displayed day`)
    assert.ok(query.startsAt.lt - query.endsAt.gt <= 226 * 86400000, "the read remains bounded")
    assert.deepEqual(result.workspace.loadedPracticeWindow, {
      start: query.endsAt.gt.toISOString(), end: query.startsAt.lt.toISOString(),
    })
  }
})

test("the actual page key retains date intent across source changes but isolates practice ownership", async () => {
  const practice = await fixture().run({ date: "2030-02-12", view: "practice" })
  const together = await fixture().run({ date: "2026-11-20", view: "together" })
  assert.equal(practice.workspaceKey, calendarWorkspaceOwnerKey(userId, practiceId))
  assert.equal(together.workspaceKey, practice.workspaceKey)
  const second = "fictional-second-practice"
  const switched = await fixture({ memberships: [{ practiceId: second, practice: { id: second } }] }).run({ practice: second })
  assert.notEqual(switched.workspaceKey, practice.workspaceKey)
  assert.notEqual(calendarWorkspaceOwnerKey("fictional-second-owner", practiceId), practice.workspaceKey)
})

test("month-end replacement snapshots contain every leading and trailing grid day", async () => {
  for (const date of ["2027-01-31", "2027-05-31", "2028-02-29", "2030-03-31"]) {
    const result = await fixture().run({ date })
    const first = new Date(`${date.slice(0, 7)}-01T00:00:00`)
    first.setDate(first.getDate() - first.getDay())
    const end = new Date(first); end.setDate(end.getDate() + 42)
    assert.ok(Date.parse(result.workspace.loadedPracticeWindow.start) <= first.getTime())
    assert.ok(Date.parse(result.workspace.loadedPracticeWindow.end) >= end.getTime())
  }
})

test("successful reads preserve event mapping, provider availability and generic external busy privacy", async () => {
  const input = fixture({
    events: [{ id: "invented-event", kind: "APPOINTMENT", title: "Invented appointment", status: "CONFIRMED", ownerUserId: userId, startsAt: "2026-10-25T13:00:00.000Z", endsAt: "2026-10-25T14:00:00.000Z", blocksAvailability: true }],
    availability: [{ therapistId: userId, startMinute: 480, endMinute: 1020 }],
    intervals: [{ schedule: { therapistId: userId }, startMinute: 600, endMinute: 720 }],
    busy: [
      { id: "invented-busy", ownerUserId: userId, provider: "GOOGLE", startsAt: new Date("2026-10-25T15:00:00.000Z"), endsAt: new Date("2026-10-25T16:00:00.000Z") },
      { id: "invented-outlook-busy", ownerUserId: userId, provider: "OUTLOOK", startsAt: new Date("2026-10-25T16:00:00.000Z"), endsAt: new Date("2026-10-25T17:00:00.000Z") },
    ],
  })
  const result = await input.run({ date: "2026-10-25" })
  assert.equal(result.workspace.initialDate, "2026-10-25")
  assert.equal(result.workspace.currentUserId, userId)
  assert.equal(result.workspace.events.length, 3)
  assert.equal(result.workspace.events[0].title, "Invented appointment")
  assert.deepEqual(result.workspace.events.slice(1).map(({ title }) => title), ["Google busy", "Outlook busy"])
  for (const busyEvent of result.workspace.events.slice(1)) {
    assert.equal(busyEvent.editable, false)
    assert.equal(busyEvent.extendedProps.clientLabel, null)
    assert.equal(busyEvent.extendedProps.providerLabel, null)
  }
  assert.deepEqual(result.workspace.providers, [{ id: userId, label: "Invented provider" }])
  assert.deepEqual(result.workspace.providerAvailability, [{ providerId: userId, startMinute: 480, endMinute: 1020 }, { providerId: userId, startMinute: 600, endMinute: 720 }])
  const busyQuery = input.calls.find((call) => call.name === "busy").args
  assert.deepEqual(busyQuery.where.ownerUserId, { in: [userId] })
  assert.equal(busyQuery.where.connection.status, "ACTIVE")
  assert.equal(busyQuery.where.source.selectedForBusySync, true)
  assert.deepEqual(Object.keys(busyQuery.select).sort(), ["endsAt", "id", "ownerUserId", "provider", "startsAt"])
  assert.equal(busyQuery.take, 501)
})

test("the selected calendar sees only intervals for its providers' other practice bookings", async () => {
  const input = fixture({
    crossPracticeBusy: [{
      id: "private-origin-id", practiceId: "private-origin-practice", title: "Private service",
      ownerUserId: userId, startsAt: new Date("2026-10-25T15:00:00Z"), endsAt: new Date("2026-10-25T16:00:00Z"),
    }],
  })
  const result = await input.run({ date: "2026-10-25", view: "practice" })
  const [event] = result.workspace.events
  assert.equal(event.title, "Busy")
  assert.equal(event.extendedProps.ownerUserId, userId)
  assert.equal(event.start, "2026-10-25T15:00:00.000Z")
  assert.equal(event.end, "2026-10-25T16:00:00.000Z")
  assert.doesNotMatch(JSON.stringify(event), /private-origin|Private service/)
  const query = input.calls.find((call) => call.name === "crossPracticeBusy").args
  assert.deepEqual(query.where.practiceId, { not: practiceId })
  assert.deepEqual(query.where.ownerUserId, { in: [userId] })
  assert.deepEqual(query.select, { ownerUserId: true, startsAt: true, endsAt: true })
})

test("authorized venues show their own timed holds while foreign holds stay anonymous", async () => {
  const otherPractice = "private-origin-practice"
  const startsAt = new Date("2028-01-15T15:00:00Z")
  const endsAt = new Date("2028-01-15T16:00:00Z")
  const visibleLocation = "assigned-venue"
  const blocks = [
    { practiceId, fixedLocationId: visibleLocation },
    { practiceId, fixedLocationId: "unauthorized-venue" },
    { practiceId, fixedLocationId: null },
    { practiceId: otherPractice, fixedLocationId: "private-origin-venue" },
  ].map(({ practiceId, fixedLocationId }) => ({
    startsAt, endsAt, ownerUserId: userId, offer: { practiceId, notice: { fixedLocationId } },
  }))

  for (const unassigned of [false, true]) {
    const view = { allLocations: false, locationIds: [visibleLocation], unassigned }
    const locationIdWhere = { fixedLocationId: { in: [visibleLocation] } }
    const input = fixture({
      memberships: [{ practiceId, role: "STAFF", calendarAccessOverride: { view }, practice: { id: practiceId } }],
      waitlistBusy: ({ where, select }) => {
        assert.deepEqual(where.offer.OR, [
          { practiceId, notice: unassigned ? { OR: [{ fixedLocationId: null }, locationIdWhere] } : locationIdWhere },
          ...(unassigned ? [{ practiceId: { not: practiceId } }] : []),
        ])
        assert.deepEqual(Object.keys(select).sort(), ["endsAt", "offer", "ownerUserId", "startsAt"])
        assert.deepEqual(select.offer.select, { practiceId: true, notice: { select: { fixedLocationId: true } } })
        return blocks.filter(({ offer }) => offer.practiceId === practiceId
          ? calendarPermissions.allowsCalendarLocation(view, offer.notice.fixedLocationId) : unassigned)
      },
    })
    const result = await input.run({ date: "2028-01-15" })
    const events = result.workspace.events
    assert.deepEqual(events.map(({ title, extendedProps }) => [title, extendedProps.fixedLocationId]), [
      ["Waitlist hold", visibleLocation], ...(unassigned ? [["Waitlist hold", null], ["Busy", undefined]] : []),
    ])
    assert.ok(events.every(({ editable, extendedProps }) => !editable && extendedProps.clientLabel === null))
    assert.doesNotMatch(JSON.stringify(events), /unauthorized-venue|private-origin/)
  }
})

test("the independent Calendar displays a transferred booking without source identifiers or duplicate busy time", async () => {
  const input = fixture({ transferredAppointments: [{
    id: "handoff-projection", practitionerId: userId, serviceName: "Massage appointment", clientName: "Synthetic guest",
    proposedStartsAt: new Date("2026-10-25T15:00:00Z"), proposedEndsAt: new Date("2026-10-25T16:00:00Z"),
    appointment: { eventId: "private-origin", status: "CONFIRMED" },
  }] })
  const result = await input.run({ date: "2026-10-25", view: "practice" })
  assert.equal(result.workspace.events.length, 1)
  const [event] = result.workspace.events
  assert.equal(event.title, "Massage appointment")
  assert.equal(event.editable, false)
  assert.equal(event.extendedProps.clientLabel, "Synthetic guest")
  assert.doesNotMatch(JSON.stringify(event), /private-origin/)
  assert.deepEqual(input.calls.find((call) => call.name === "crossPracticeBusy").args.where.id, { notIn: ["private-origin"] })
  assert.equal(input.calls.find((call) => call.name === "transferredAppointments").args.where.independentPractice.independentOwnerId, userId)
})

for (const kind of ["events", "busy", "crossPracticeBusy", "transferredAppointments"]) {
  test(`${kind} sentinel refuses a truncated snapshot but permits exactly 500 rows`, async () => {
    const rows = Array.from({ length: 501 }, (_, i) => {
      const startsAt = new Date("2026-11-20T13:00:00Z")
      const endsAt = new Date("2026-11-20T14:00:00Z")
      return {
        id: `fictional-${i}`, kind: "APPOINTMENT", status: "CONFIRMED", ownerUserId: userId, startsAt, endsAt,
        practitionerId: userId, serviceName: "Synthetic service", proposedStartsAt: startsAt, proposedEndsAt: endsAt,
        appointment: { eventId: `synthetic-source-${i}`, status: "CONFIRMED" },
      }
    })
    const complete = fixture({ [kind]: rows.slice(0, 500) })
    const result = await complete.run()
    assert.ok(result.workspace.loadedPracticeWindow)
    assert.equal(result.workspace.events.length, 500)
    assert.equal(complete.calls.find(call => call.name === kind).args.take, 501)
    const truncated = fixture({ [kind]: rows })
    assertUnavailable(await truncated.run())
    const personal = await fixture({ [kind]: rows }).run({ view: "together" })
    assert.equal(personal.workspace, null)
    assert.ok(personal.personal, "private local calendar remains available without partial practice data")
  })
}

test("an unowned requested practice never changes the authorized workspace query target", async () => {
  const input = fixture()
  assertUnavailable(await input.run({ practice: "invented-unowned-practice" }))
  assert.equal(input.calls.find((call) => call.name === "membership").args.where.userId, userId)
  assert.deepEqual(input.calls.map((call) => call.name), ["readiness", "membership"])
})

test("a stale or unowned practice cannot block the independently owned personal layer", async () => {
  for (const view of ["personal","together"]) {
    const input=fixture(),result=await input.run({practice:"invented-unowned-practice",view})
    assert.equal(result.workspace,null)
    assert.equal(result.personal.ownerId,userId)
    assert.equal(result.personal.practiceUnavailable,true)
    assert.deepEqual(input.calls.map((call)=>call.name),["readiness","membership"])
  }
})

test("personal and together views retain the owner when practice reads fail", async () => {
  for (const view of ["personal", "together"]) {
    assert.equal((await fixture().run({ view })).workspace.initialScope, view)
    for (const fail of ["membership", "events", "providers", "preferences", "availability", "intervals", "busy", "crossPracticeBusy"]) {
      const result = await fixture({ fail }).run({ view })
      assert.equal(result.workspace, null)
      assert.equal(result.personal.ownerId, userId)
      assert.equal(result.personal.practiceUnavailable, true)
      assert.doesNotMatch(result.text, new RegExp(privateFailure))
    }
  }
})

test("switching workspaces reads only the selected verified membership", async () => {
  const second = "invented-second-practice"
  const input = fixture({ memberships: [practiceId, second].map((id) => ({ practiceId: id, role: "OWNER", practice: { id, name: id } })) })
  const result = await input.run({ practice: second, view: "together" })
  assert.equal(result.workspace.selectedPracticeId, second)
  assert.equal(result.workspace.practiceOptions.length, 2)
  for (const name of ["events", "providers", "availability"]) assert.equal(input.calls.find((call) => call.name === name).args.where.practiceId, second)
})

test("invalid requested dates retain the existing safe default", async () => {
  for (const date of ["2026-02-30", "not-a-date", "2026-10-25T12:00:00Z"]) {
    assert.equal((await fixture().run({ date })).workspace.initialDate, undefined)
  }
})

test("calendar-only leap dates are preserved through the actual page initialDate", async () => {
  const accepted = ["0000-02-29", "0004-02-29", "0096-02-29", "0400-02-29", "2000-02-29", "0099-01-15"]
  const rejected = ["0100-02-29", "1900-02-29", "2026-02-30", "0000-13-01"]
  const acceptedResults = await Promise.all(accepted.map(async (date) => (await fixture().run({ date })).workspace.initialDate))
  const rejectedResults = await Promise.all(rejected.map(async (date) => (await fixture().run({ date })).workspace.initialDate))

  assert.deepEqual(acceptedResults, accepted)
  assert.deepEqual(rejectedResults, rejected.map(() => undefined))
})
