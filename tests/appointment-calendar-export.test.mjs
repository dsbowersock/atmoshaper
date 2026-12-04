import assert from "node:assert/strict"
import { test } from "node:test"
import { appointmentCalendar } from "../lib/appointment-calendar-export.ts"

test("a personal calendar receives the accepted appointment instants across a daylight saving change", () => {
  const file = appointmentCalendar({
    id: "synthetic-appointment",
    startsAt: "2030-11-03T05:30:00.000Z",
    endsAt: "2030-11-03T06:30:00.000Z",
  }, new Date("2030-10-01T18:00:00.000Z"))

  assert.match(file, /^BEGIN:VCALENDAR\r\n/)
  assert.match(file, /\r\nVERSION:2\.0\r\n/)
  assert.match(file, /\r\nBEGIN:VEVENT\r\n/)
  assert.match(file, /\r\nDTSTART:20301103T053000Z\r\nDTEND:20301103T063000Z\r\n/)
  assert.match(file, /\r\nDTSTAMP:20301001T180000Z\r\n/)
  assert.match(file, /\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n$/)
})

test("the same appointment has a stable opaque UID and the artifact contains only generic details", () => {
  const slot = {
    id: "synthetic-private-appointment-id",
    startsAt: "2030-11-03T05:30:00.000Z",
    endsAt: "2030-11-03T06:30:00.000Z",
    notes: "Private booking notes",
    serviceName: "Private service name",
    billing: "Private payment details",
  }
  const file = appointmentCalendar(slot)
  const readUid = (calendar) => calendar.replaceAll("\r\n ", "").match(/\r\nUID:([^\r\n]+)/)?.[1]
  assert.ok(file.split("\r\n").every((line) => Buffer.byteLength(line) <= 75))
  assert.match(file, /\r\nUID:[^\r\n]+\r\n [^\r\n]+\r\n/)
  assert.ok(readUid(file))
  assert.equal(readUid(file), readUid(appointmentCalendar({ ...slot, startsAt: "2030-11-03T06:00:00.000Z" })))
  assert.notEqual(readUid(file), readUid(appointmentCalendar({ ...slot, id: "different-appointment" })))
  assert.match(file, /\r\nSUMMARY:Appointment\r\nDESCRIPTION:Scheduled with AtmoShaper\.\r\nCLASS:PRIVATE\r\n/)
  assert.doesNotMatch(file, /synthetic-private-appointment-id|Private booking notes|Private service name|Private payment details|\r\n(?:ATTENDEE|LOCATION|ORGANIZER|URL):/)
})

test("invalid intervals cannot produce a calendar file", () => {
  const id = "synthetic-invalid-time"
  const startsAt = "2030-11-03T05:30:00.000Z"
  assert.equal(appointmentCalendar({ id, startsAt, endsAt: "invalid" }), null)
  assert.equal(appointmentCalendar({ id, startsAt, endsAt: startsAt }), null)
  assert.equal(appointmentCalendar({ id, startsAt, endsAt: "2030-11-03T05:29:59.000Z" }), null)
})
