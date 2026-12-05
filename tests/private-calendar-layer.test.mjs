import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { runInNewContext } from "node:vm"
import { compileCommonJsModule, createElement, findElement, findElements, passThroughElement } from "./helpers/compiled-module.mjs"
import { buildPrivateCalendarEvents, isPrivateCalendarEvent } from "../lib/private-calendar-layer.js"
import { normalizeCalendarPreferences } from "../lib/calendar-preferences.js"
import { matchesCalendarView } from "../lib/calendar-saved-views.ts"
import * as display from "../lib/calendar-display.js"
import { parsePersonalCalendarRequest } from "../lib/wellness-calendar-view.js"

const start = "2026-11-01T00:00:00.000Z", end = "2026-12-13T00:00:00.000Z"
const record = (id) => ({ id, category: "activity", occurredAt: "2026-11-20T10:00:00.000Z", summary: "PRIVATE_SENTINEL", metadata: { private: "PRIVATE_SENTINEL" }, regions: ["PRIVATE_SENTINEL"], sensations: [], contexts: [], intensity: null, persisted: true })
const data = (ids = [], patch = {}) => ({ records: ids.map(record), appointments: [], schedules: [], recordCursor: null, appointmentCursor: null, ...patch })
const result = (ids = [], patch = {}, ownerKey = "owner-a") => ({ ok: true, ownerKey, data: data(ids, patch) })
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const hookSource = await readFile(new URL("../components/wellness/use-private-calendar-layer.ts", import.meta.url), "utf8")

/** Deterministic hooks execute the production controller, including cleanups,
 * actor/range render gates and held network completions, without any database. */
function hooks() {
  const slots = [], effects = []; let cursor = 0
  return { api: {
    useState(initial) { const at = cursor++; if (!(at in slots)) slots[at] = typeof initial === "function" ? initial() : initial; return [slots[at], (value) => { slots[at] = typeof value === "function" ? value(slots[at]) : value }] },
    useRef(initial) { const at = cursor++; return slots[at] ??= { current: initial } },
    useEffect(callback, deps) { const at = cursor++, previous = slots[at]; if (!previous || deps.some((value, index) => !Object.is(value, previous.deps[index]))) effects.push(() => { previous?.cleanup?.(); slots[at] = { deps, cleanup: callback() } }) },
    useMemo: (callback) => callback(), useCallback: (callback) => callback, useTransition: () => [false, (callback) => callback()],
  }, begin() { cursor = 0; effects.length = 0 }, commit() { for (const effect of effects.splice(0)) effect() } }
}
function compile(source, file, dependencies, globals = {}) {
  const compiled = { exports: {} }
  runInNewContext(compileCommonJsModule(source, file), { module: compiled, exports: compiled.exports, require: (name) => { assert.ok(Object.hasOwn(dependencies, name), name); return dependencies[name] }, ...globals })
  return compiled.exports
}
function controller() {
  const host = hooks(), pending = [], calls = []
  const readLayer = compile(hookSource, "private-layer.ts", { react: host.api, "@/app/wellness/calendar-actions": { loadPersonalWellnessCalendarAction: (input) => { calls.push(input); const task = deferred(); pending.push(task); return task.promise } } }).usePrivateCalendarLayer
  let props = { enabled: true, ownerKey: "owner-a", start, end }, state
  function render(patch = {}, commit = true) { props = { ...props, ...patch }; host.begin(); state = readLayer(props); if (commit) host.commit(); return state }
  render(); render()
  return { pending, calls, render, get state() { return state }, async flush() { for (let i = 0; i < 12; i++) await Promise.resolve(); render(); render() } }
}

test("six-week month grids are accepted but larger unbounded windows are rejected", () => {
  assert.ok(parsePersonalCalendarRequest({ start, end }))
  assert.equal(parsePersonalCalendarRequest({ start, end: "2027-01-01" }), null)
})
test("private projection carries only read-only display fields and deduplicates an already visible appointment", () => {
  const visits = [{ id: "same", at: start, end, title: "Visit", practiceName: "Example", status: "CONFIRMED" }, { id: "cancelled", at: start, end, title: "Cancelled", practiceName: "Example", status: "CANCELLED" }]
  const events = buildPrivateCalendarEvents(data(["record"], { appointments: visits }), { start, end, practiceAppointmentIds: ["same"] })
  assert.equal(events.length, 1)
  assert.equal(JSON.stringify(events).includes("PRIVATE_SENTINEL"), false)
  assert.equal(Date.parse(events[0].end) - Date.parse(events[0].start), 1000)
  for (const event of events) { assert.ok(isPrivateCalendarEvent(event.id)); assert.equal(event.editable, false); assert.equal(event.startEditable, false); assert.equal(event.durationEditable, false) }
  assert.equal(buildPrivateCalendarEvents(data([], { appointments: visits }), { start, end, showCancelledEvents: true }).length, 2)
})
test("late ranges and owner mismatches cannot appear in the private layer", async () => {
  const page = controller()
  page.render({ start: "2026-12-01", end: "2027-01-01" }); page.render()
  page.pending[1].resolve(result(["current"])); await page.flush()
  page.pending[0].resolve(result(["stale"])); await page.flush()
  assert.equal(page.state.data.records[0].id, "current")
  assert.equal(page.render({ ownerKey: "owner-b" }, false).data, null)
  page.render(); page.render()
  page.pending[2].resolve(result(["wrong-owner"])); await page.flush()
  assert.equal(page.state.data, null); assert.match(page.state.error, /Could not load/)
  assert.ok(page.calls.every((input) => !Object.hasOwn(input, "ownerKey")))
})
test("switching the private layer off hides data before effects and rejects late pages", async () => {
  const page = controller(); page.pending[0].resolve(result(["first"], { recordCursor: "cursor" })); await page.flush()
  void page.state.more("records")
  assert.equal(page.render({ enabled: false }, false).data, null)
  page.render(); page.pending[1].resolve(result(["late-page"])); await page.flush()
  assert.equal(page.state.data, null)
  page.render({ enabled: true }); page.render()
  assert.equal(page.state.data, null); assert.equal(page.calls.length, 3)
})
test("failed reads and pages stay explicit; retries deduplicate instead of silently truncating", async () => {
  const page = controller(); page.pending[0].reject(new Error("PRIVATE_SENTINEL")); await page.flush()
  assert.equal(page.state.data, null); assert.doesNotMatch(page.state.error, /PRIVATE_SENTINEL/)
  page.state.refresh(); page.render(); page.render(); page.pending[1].resolve(result(["first"], { recordCursor: "position" })); await page.flush()
  void page.state.more("records"); void page.state.more("records"); assert.equal(page.calls.length, 3)
  page.pending[2].resolve({ ok: false }); await page.flush()
  assert.equal(page.state.data.records.length, 1); assert.equal(page.state.data.recordCursor, "position"); assert.match(page.state.error, /already shown/)
  void page.state.more("records"); page.pending[3].resolve(result(["first", "second"])); await page.flush()
  assert.deepEqual(Array.from(page.state.data.records, (row) => row.id), ["first", "second"])
  assert.equal(page.state.data.recordCursor, null)
})

test("a next page reporting sign-out or another actor clears the previously owned snapshot", async () => {
  for (const reply of [{ok:false,reason:"sign-in-required"},result(["other"],{},"owner-b")]) {
    const page=controller();page.pending[0].resolve(result(["first"],{recordCursor:"position"}));await page.flush()
    void page.state.more("records");page.pending[1].resolve(reply);await page.flush()
    assert.equal(page.state.data,null)
  }
})

async function workspaceFixture() {
  const host = hooks(), writes = [], routes = [], FullCalendar = passThroughElement("full-calendar"), SourceControls = passThroughElement("sources")
  const AppointmentProgressDialog = passThroughElement("appointment-progress")
  const pass = new Proxy({}, { get: (_target, key) => passThroughElement(String(key)) })
  const deps = {
    react: host.api, "react/jsx-runtime": { jsx: createElement, jsxs: createElement }, "next/navigation": { useRouter: () => ({ push: (url) => routes.push(url) }) },
    "next/link": { __esModule: true, default: passThroughElement("a") },
    "@fullcalendar/react": { __esModule: true, default: FullCalendar }, "@fullcalendar/daygrid": {}, "@fullcalendar/timegrid": {}, "@fullcalendar/interaction": {}, "lucide-react": pass,
    "@/app/calendar/actions": { rescheduleCalendarEventAction: (input) => writes.push(input), saveCalendarPreferencesAction: (input) => writes.push(input) },
    "@/components/wellness/use-private-calendar-layer": { usePrivateCalendarLayer: ({ enabled }) => ({ key: "current", data: enabled ? data(["private"]) : null, loading: false, error: null }) },
    "@/components/wellness/private-calendar-record-details": pass, "@/lib/private-calendar-layer": { buildPrivateCalendarEvents, isPrivateCalendarEvent }, "./calendar-source-controls": { CalendarSourceControls: SourceControls },
    "./saved-calendar-views": pass, "@/lib/calendar-saved-views": { matchesCalendarView },
    "@/lib/appointment-progress": {}, "./appointment-progress-dialog": { AppointmentProgressDialog }, "./mobile-visit-calendar-details": pass,
    "@/lib/calendar-display": display, "@/lib/utils": { cn: (...values) => values.filter(Boolean).join(" ") },
  }
  for (const name of ["badge", "button", "calendar", "card", "dropdown-menu", "input", "label", "popover", "select", "toggle-control"]) deps[`@/components/ui/${name}`] = pass
  const Workspace = compile(await readFile(new URL("../app/calendar/calendar-workspace.tsx", import.meta.url), "utf8"), "workspace.tsx", deps, { URLSearchParams, window: { location: {}, requestAnimationFrame:()=>0 } }).CalendarWorkspace
  const props = { events: [{ id: "practice-event", start, end, title: "Practice", extendedProps: { ownerUserId: "owner-a" } }], providers: [{ id: "owner-a", label: "Me" }, {id:"provider-b",label:"Another provider"}], providerAvailability: [], preferences: normalizeCalendarPreferences({providerViewMode:"split"}), currentUserId: "owner-a", selectedPracticeId: "practice-a" }
  let tree
  const render = () => { host.begin(); tree = Workspace(props); return tree }
  const calendar = () => findElement(tree, (node) => node.type === FullCalendar).props
  const sources = () => findElement(tree, (node) => node.type === SourceControls).props
  const toolbar = () => findElement(tree, (node) => node.type?.name === "CalendarToolbarControls").props
  return { props, FullCalendar, AppointmentProgressDialog, writes, routes, render, calendar, sources, toolbar, get tree() { return tree } }
}

test("actual calendar hides disabled private sources and prevents their drag callback from scheduling writes", async () => {
  const view = await workspaceFixture()
  const { FullCalendar, writes, routes, render, calendar, sources, toolbar } = view
  render(); assert.equal(calendar().events.length, 1)
  assert.equal(findElements(view.tree,(node)=>node.type===FullCalendar).length,2)
  const viewedDate=new Date(2027,0,15,23,0,0)
  calendar().datesSet({start:new Date("2027-01-01"),end:new Date("2027-02-01"),view:{title:"January 2027",calendar:{getDate:()=>viewedDate}}});render()
  sources().changeScope("together"); render()
  assert.equal(calendar().events.length, 2)
  assert.equal(findElements(view.tree,(node)=>node.type===FullCalendar).length,1)
  assert.equal(calendar().initialDate,viewedDate)
  let reverted = false
  calendar().eventDrop({ event: { id: "private:record:private", start: new Date(start), end: new Date(end) }, revert: () => { reverted = true } })
  assert.equal(reverted, true); assert.equal(writes.length, 0)
  toolbar().onRangeChange("month");render()
  assert.deepEqual(Object.keys(writes[0]),["defaultRange"])
  assert.equal(writes[0].defaultRange,"month")
  assert.doesNotMatch(JSON.stringify(writes),/PRIVATE_SENTINEL|private:record/)
  writes.length=0
  sources().changeScope("personal"); render(); assert.equal(calendar().events.length, 1)
  toolbar().onRangeChange("day");render();assert.equal(writes.length,0)
  sources().changeScope("practice"); render(); assert.equal(calendar().events.length, 1)
  assert.equal(calendar().initialDate,viewedDate)
  toolbar().onShowStatusBadgesChange(false);render()
  assert.deepEqual(Object.keys(writes[0]),["showStatusBadges"])
  assert.equal(writes[0].showStatusBadges,false)
  sources().changePractice("practice-b")
  assert.equal(routes.length,1)
  const target=new URL(routes[0],"https://example.test").searchParams
  assert.equal(target.get("practice"),"practice-b");assert.equal(target.get("view"),"practice");assert.equal(target.get("date"),"2027-01-15")
})

test("a late appointment outcome leaves the newly opened appointment dialog available", async () => {
  const view = await workspaceFixture()
  const events = ["Appointment A", "Appointment B"].map((title, index) => ({
    id: `appointment-${index}`, start, end, title,
    extendedProps: { ownerUserId: "owner-a", appointmentProgress: { state: "SCHEDULED" } },
  }))
  view.props.events = events
  view.props.preferences.showCancelledEvents = false
  view.render()
  const focus = []
  view.toolbar().todayButton.current = { focus: () => focus.push("calendar") }
  const open = (event) => {
    const grid = view.calendar()
    assert.equal(findElement(grid.eventContent({ event }), (node) => node.type === "button"), null)
    const attributes = new Map()
    const el = { isConnected: true, setAttribute: (key, value) => attributes.set(key, value), focus: () => focus.push(event.id) }
    grid.eventDidMount({ event, el })
    assert.equal(attributes.get("role"), "button")
    assert.equal(attributes.get("aria-label"), `Appointment progress for ${event.title}`)
    grid.eventClick({ event, el, jsEvent: { preventDefault() {} } })
    view.render()
    return el
  }
  const dialog = () => findElement(view.tree, (node) => node.type === view.AppointmentProgressDialog)?.props

  open(events[0])
  dialog().restoreFocus()
  assert.deepEqual(focus, [events[0].id])
  const closeFirst = dialog().close
  closeFirst()
  view.render()
  const secondTrigger = open(events[1])
  closeFirst()
  view.render()
  assert.equal(dialog().eventId, events[1].id)
  dialog().restoreFocus(true)
  secondTrigger.isConnected = false
  dialog().restoreFocus()
  assert.deepEqual(focus, [events[0].id, "calendar", "calendar"])
  dialog().close()
  view.render()
  assert.equal(dialog(), undefined)
})

test("an open appointment dialog offers no-show recording when the scheduled start arrives", async () => {
  const host = hooks()
  const button = passThroughElement("button")
  const pass = new Proxy({}, { get: (_target, key) => passThroughElement(String(key)) })
  const noShowFrom = "2027-03-09T17:00:00.000Z"
  let now = Date.parse(noShowFrom) - 1_000
  let timer
  const { AppointmentProgressDialog } = compile(await readFile(new URL("../app/calendar/appointment-progress-dialog.tsx", import.meta.url), "utf8"), "appointment-progress-dialog.tsx", {
    react: host.api, "react/jsx-runtime": { jsx: createElement, jsxs: createElement },
    "next/link": { __esModule: true, default: passThroughElement("a") },
    "@/components/ui/button": { Button: button }, "@/components/ui/dialog": pass,
    "@/lib/appointment-progress": { appointmentProgressLabel: () => "Scheduled" },
    "./actions/appointment-progress": {}, "@/app/book/booking-credit-choice": pass, "./mobile-visit-calendar-details": pass,
  }, { Date: { now: () => now, parse: Date.parse }, window: {
    setTimeout(callback, delay) { timer = { callback, delay }; return 1 }, clearTimeout() {},
  } })
  const render = () => {
    host.begin()
    const tree = AppointmentProgressDialog({
      progress: { state: "SCHEDULED", noShowFrom, creditCancellation: { cancellationHours: 12, ordinary: true, late: false, noShow: false } },
      title: "Exact credit booking", eventId: "appointment", practiceId: "practice", close() {}, restoreFocus() {},
    })
    host.commit()
    return findElement(tree, (node) => node.type === button && node.props.children === "Record no-show")
  }
  assert.equal(render(), null)
  assert.equal(timer.delay, 1_000)
  now += timer.delay
  timer.callback()
  assert.ok(render())
})

test("every creation entry binds a chosen practice to the authenticated actor and existing eligible roles", async () => {
  const pass = new Proxy({}, { get: (_target, key) => passThroughElement(String(key)) })
  for (const route of ["", "appointment/", "personal/", "class/", "reminder/"]) {
    const source=await readFile(new URL(`../app/calendar/new/${route}page.tsx`,import.meta.url),"utf8"),calls=[]
    const deps=Object.fromEntries([...source.matchAll(/from "([^"]+)"/g)].map((match)=>[match[1],pass]))
    Object.assign(deps,{
      "react/jsx-runtime":{jsx:createElement,jsxs:createElement},
      "@/lib/rsc-session":{getCurrentRscSession:async()=>({user:{id:"owner-a"}})},
      "@/lib/calendar-readiness":{isCalendarDatabaseReady:async()=>true},
      "@/lib/prisma":{prisma:{practiceMembership:{findFirst:async(input)=>{calls.push(input);return null}}}},
    })
    const page=compile(source,"creation.tsx",deps,{URLSearchParams}).default
    await page({searchParams:Promise.resolve({practice:"unowned-practice"})})
    assert.equal(calls.length,1);assert.equal(calls[0].where.userId,"owner-a");assert.equal(calls[0].where.practiceId,"unowned-practice")
    assert.ok(calls[0].where.role.in.includes("OWNER"))
    if(route==="") {
      deps["@/lib/prisma"].prisma.practiceMembership.findFirst=async()=>({practiceId:"owned-practice",practice:{name:"Example"}})
      const tree=await page({searchParams:Promise.resolve({practice:"owned-practice",startsAt:"2026-11-20T10:00"})})
      const links=findElements(tree,(node)=>typeof node.props.href==="string"&&node.props.href.startsWith("/calendar/new/"))
      assert.equal(links.length,4)
      for(const link of links){const url=new URL(link.props.href,"http://example.test");assert.equal(url.searchParams.get("practice"),"owned-practice");assert.equal(url.searchParams.get("startsAt"),"2026-11-20T10:00")}
    }
  }
})
