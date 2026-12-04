import assert from "node:assert/strict"
import { test } from "node:test"
import { appointmentCalendar } from "../lib/appointment-calendar-export.ts"

test("a personal calendar receives the accepted appointment instants across a daylight saving change", () => {
  const file = appointmentCalendar({
    id: "synthetic-appointment",
    startsAt: new Date("2030-11-03T05:30:00.000Z"),
    endsAt: new Date("2030-11-03T06:30:00.000Z"),
    updatedAt: new Date("2030-10-01T18:00:00.000Z"),
  })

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
    startsAt: new Date("2030-11-03T05:30:00.000Z"),
    endsAt: new Date("2030-11-03T06:30:00.000Z"),
    updatedAt: new Date("2030-10-01T18:00:00.000Z"),
    notes: "Private booking notes",
    serviceName: "Private service name",
    billing: "Private payment details",
  }
  const file = appointmentCalendar(slot)
  const readUid = (calendar) => calendar.replaceAll("\r\n ", "").match(/\r\nUID:([^\r\n]+)/)?.[1]
  assert.ok(file.split("\r\n").every((line) => Buffer.byteLength(line) <= 75))
  assert.match(file, /\r\nUID:[^\r\n]+\r\n [^\r\n]+\r\n/)
  assert.ok(readUid(file))
  const revised = appointmentCalendar({
    ...slot,
    startsAt: new Date("2030-11-03T06:00:00.000Z"),
    updatedAt: new Date("2030-10-02T18:00:00.000Z"),
  })
  assert.equal(file, appointmentCalendar(slot))
  assert.equal(readUid(file), readUid(revised))
  assert.match(revised, /\r\nDTSTAMP:20301002T180000Z\r\n/)
  assert.notEqual(readUid(file), readUid(appointmentCalendar({ ...slot, id: "different-appointment" })))
  assert.match(file, /\r\nSUMMARY:Appointment\r\nDESCRIPTION:Scheduled with AtmoShaper\.\r\nCLASS:PRIVATE\r\n/)
  assert.doesNotMatch(file, /synthetic-private-appointment-id|Private booking notes|Private service name|Private payment details|\r\n(?:ATTENDEE|LOCATION|ORGANIZER|URL):/)
})

test("invalid intervals cannot produce a calendar file", () => {
  const id = "synthetic-invalid-time"
  const startsAt = new Date("2030-11-03T05:30:00.000Z")
  const updatedAt = new Date("2030-10-01T18:00:00.000Z")
  assert.equal(appointmentCalendar({ id, startsAt, endsAt: new Date("invalid"), updatedAt }), null)
  assert.equal(appointmentCalendar({ id, startsAt, endsAt: startsAt, updatedAt }), null)
  assert.equal(appointmentCalendar({ id, startsAt, endsAt: new Date("2030-11-03T05:29:59.000Z"), updatedAt }), null)
})
