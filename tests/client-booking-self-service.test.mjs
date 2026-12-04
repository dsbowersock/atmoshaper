import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import {
  clientBookingActions,
  createClientBookingToken,
  verifyClientBookingToken,
} from "../lib/client-booking-access.ts"
import { createCompiledModuleLoader, findElement } from "./helpers/compiled-module.mjs"

const startsAt = new Date("2027-01-02T16:00:00Z")
const occupiedFrom = new Date("2027-01-02T15:45:00Z")
const now = new Date("2027-01-01T16:00:00Z")
const slot = { startsAt, occupiedFrom, status: "CONFIRMED", clientConfirmed: false }
const booking = { id: "appointment-1", practiceId: "practice-1", practiceClientId: "client-1" }

test("a guest capability grants access to one booking and expires at its deadline", () => {
  const secret = "synthetic-test-secret"
  const token = createClientBookingToken(booking, startsAt, secret)
  assert.equal(verifyClientBookingToken(token, booking, secret, now), true)
  assert.equal(verifyClientBookingToken(token, { ...booking, id: "appointment-2" }, secret, now), false)
  assert.equal(verifyClientBookingToken(token, { ...booking, practiceId: "practice-2" }, secret, now), false)
  assert.equal(verifyClientBookingToken(token, { ...booking, practiceClientId: "client-2" }, secret, now), false)
  assert.equal(verifyClientBookingToken(token + "x", booking, secret, now), false)
  assert.equal(verifyClientBookingToken(token, booking, secret, startsAt), false)
})

test("clients acknowledge approved visits and respect reserved time and accepted notice", () => {
  const acceptedCardDeadline = clientBookingActions([slot], { now, cancelHours: 24 })
  assert.equal(acceptedCardDeadline.canConfirm, true)
  assert.equal(acceptedCardDeadline.canCancel, true)
  assert.equal(acceptedCardDeadline.cancelBy.toISOString(), "2027-01-01T16:00:00.000Z")
  assert.equal(clientBookingActions([slot], { now: new Date(+now + 1), cancelHours: 24 }).canCancel, false)
  assert.equal(clientBookingActions([slot], { now: occupiedFrom, cancelHours: null }).canCancel, false)
  assert.equal(clientBookingActions([slot], { now: startsAt, cancelHours: null }).canConfirm, false)
  assert.equal(clientBookingActions([{ ...slot, status: "REQUESTED" }], { now, cancelHours: null }).canConfirm, false)
  assert.equal(clientBookingActions([{ ...slot, status: "REQUESTED" }], { now, cancelHours: null }).canCancel, true)
  assert.equal(clientBookingActions([{ ...slot, clientConfirmed: true }], { now, cancelHours: null }).canConfirm, false)
})

test("revoked card terms on one item leave a second item's notice in effect", () => {
  const secondSlot = { ...slot, startsAt: new Date("2027-01-02T17:00:00Z") }
  const actions = clientBookingActions([{ ...slot, cardNoticeApplies: false }, secondSlot], {
    now: new Date("2027-01-01T17:00:01Z"), cancelHours: 24,
  })
  assert.equal(actions.cancelBy.toISOString(), "2027-01-01T17:00:00.000Z")
  assert.equal(actions.canCancel, false)
})

test("a direct My bookings link and the booking lists recover independently", async () => {
  const load = createCompiledModuleLoader(import.meta.url)
  const source = await readFile(new URL("../app/calendar/my-bookings/page.tsx", import.meta.url), "utf8")
  let listFails = true
  let detailsFail = false
  const { default: MyBookingsPage } = load(source, "my-bookings-page.tsx", {
    "@/components/ui/app-surface": { AppSurface: "app-surface" },
    "@/lib/rsc-session": { getCurrentRscSession: async () => ({ user: { id: "client-account" } }) },
    "@/lib/client-booking-access": {},
    "@/lib/client-bookings": {
      async listClientBookings(userId) {
        assert.equal(userId, "client-account")
        if (listFails) throw new Error("list failed")
        return { upcoming: [], recent: [] }
      },
      async getClientBooking(credential) {
        assert.deepEqual(credential, { userId: "client-account", appointmentId: booking.id })
        if (detailsFail) throw new Error("details failed")
        return booking
      },
    },
    "./client-booking-details": { ClientBookingDetails: "booking-details" },
    "./display": {},
  })
  const render = () => MyBookingsPage({ searchParams: Promise.resolve({ appointment: booking.id }) })
  const detailsOnly = await render()
  assert.equal(findElement(detailsOnly, ({ type }) => type === "booking-details")?.props.booking, booking)
  assert.ok(findElement(detailsOnly, ({ props }) => props.title === "Bookings are temporarily unavailable"))

  listFails = false
  detailsFail = true
  const listsOnly = await render()
  assert.ok(findElement(listsOnly, ({ props }) => props.title === "Upcoming bookings"))
  assert.ok(findElement(listsOnly, ({ props }) => props.title === "Recent bookings"))
  assert.ok(findElement(listsOnly, ({ props }) => props.title === "This booking is temporarily unavailable"))
})

test("returning to a guest link hides the past result before the current lookup effect", async () => {
  const storedStates = []
  const requests = []
  let stateIndex
  let effect
  let cleanup
  let unsubscribe
  const guestWindow = new EventTarget()
  guestWindow.location = { hash: "#first" }
  const previousWindow = globalThis.window
  globalThis.window = guestWindow
  try {
    const load = createCompiledModuleLoader(import.meta.url)
    const source = await readFile(new URL("../app/book/manage/guest/guest-booking.tsx", import.meta.url), "utf8")
    const { GuestBooking } = load(source, "guest-booking.tsx", {
      react: {
        useState(initial) {
          const index = stateIndex++
          if (!(index in storedStates)) storedStates[index] = typeof initial === "function" ? initial() : initial
          return [storedStates[index], (value) => { storedStates[index] = value }]
        },
        useSyncExternalStore(subscribe, snapshot) {
          unsubscribe ??= subscribe(snapshot)
          return snapshot()
        },
        useEffect(callback) { effect = callback },
      },
      "@/components/ui/app-surface": {},
      "@/app/calendar/my-bookings/client-booking-details": { ClientBookingDetails: "booking-details" },
      "@/app/calendar/my-bookings/actions": {
        openGuestClientBooking: (token) => new Promise((resolve) => requests.push({ token, resolve })),
      },
    })
    const render = () => {
      stateIndex = 0
      return GuestBooking()
    }
    const navigate = (token) => {
      guestWindow.location.hash = `#${token}`
      guestWindow.dispatchEvent(Object.assign(new Event("hashchange"), {
        newURL: `https://booking.example/book/manage/guest#${token}`,
      }))
    }
    const finishEffects = () => {
      cleanup?.()
      cleanup = effect()
    }
    const details = (page) => findElement(page, ({ type }) => type === "booking-details")

    assert.equal(details(render()), null)
    finishEffects()
    assert.equal(requests[0].token, "first")
    requests[0].resolve({ id: "previous-details" })
    await Promise.resolve()
    assert.equal(details(render()).props.booking.id, "previous-details")

    navigate("second")
    assert.equal(details(render()), null)
    finishEffects()
    assert.equal(requests[1].token, "second")
    navigate("first")
    assert.equal(details(render()), null)
    finishEffects()
    assert.equal(requests[2].token, "first")

    requests[1].resolve({ id: "other-booking" })
    await Promise.resolve()
    assert.equal(details(render()), null)
    requests[2].resolve({ id: "current-details" })
    await Promise.resolve()
    assert.equal(details(render()).props.booking.id, "current-details")
  } finally {
    cleanup?.()
    unsubscribe?.()
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
})
