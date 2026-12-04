import assert from "node:assert/strict"
import { test } from "node:test"
import { appointmentProgress, canManageAppointmentProgress } from "../lib/appointment-progress.js"

const arrival = new Date("2027-01-02T16:00:00Z")
const finish = new Date("2027-01-02T16:50:00Z")
const confirmed = {
  startsAt: arrival, endsAt: finish, status: "CONFIRMED", checkedInAt: null, serviceStartedAt: null,
  event: { status: "CONFIRMED", blocksAvailability: true }, departures: [],
}

test("check-in opens 30 minutes before client arrival and closes at client finish", () => {
  const opens = new Date("2027-01-02T15:30:00Z")
  assert.equal(appointmentProgress(confirmed, new Date(+opens - 1)).canCheckIn, false)
  assert.equal(appointmentProgress(confirmed, opens).canCheckIn, true)
  assert.equal(appointmentProgress(confirmed, new Date(+finish - 1)).canCheckIn, true)
  assert.equal(appointmentProgress(confirmed, finish).canCheckIn, false)
})

test("progress requires check-in before service and shows the furthest recorded state", () => {
  assert.deepEqual(appointmentProgress(confirmed, arrival), { state: "SCHEDULED", canCheckIn: true, canStartService: false })
  const checkedIn = { ...confirmed, checkedInAt: arrival }
  assert.deepEqual(appointmentProgress(checkedIn, arrival), { state: "CHECKED_IN", canCheckIn: false, canStartService: true })
  assert.deepEqual(appointmentProgress({ ...checkedIn, serviceStartedAt: arrival }, arrival), {
    state: "IN_SERVICE", canCheckIn: false, canStartService: false,
  })
})

test("inactive, releasing, and unpaid reservations cannot advance or show active progress", () => {
  for (const override of [
    { status: "REQUESTED" }, { status: "CANCELLED" }, { status: "COMPLETED" }, { status: "NO_SHOW" },
    { event: { status: "CANCELLED", blocksAvailability: false } },
    { event: { status: "CONFIRMED", blocksAvailability: false } },
    { departures: [{ id: "pending" }] },
    { bookingGroup: { prepayment: { state: "AWAITING_PAYMENT" } } },
  ]) assert.equal(appointmentProgress({ ...confirmed, checkedInAt: arrival, ...override }, arrival), null)
})

test("owners and staff manage practice visits while therapists manage only assigned visits", () => {
  for (const role of ["OWNER", "STAFF"]) assert.equal(canManageAppointmentProgress(role, "operator", "provider"), true)
  assert.equal(canManageAppointmentProgress("THERAPIST", "provider", "provider"), true)
  assert.equal(canManageAppointmentProgress("THERAPIST", "other", "provider"), false)
  assert.equal(canManageAppointmentProgress("CLIENT", "provider", "provider"), false)
})
