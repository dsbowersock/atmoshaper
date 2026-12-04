import assert from "node:assert/strict"
import { test } from "node:test"
import { appointmentNoticeChoice, appointmentNoticeTiming } from "../lib/appointment-notice-preferences.ts"

test("notice preferences require an explicit opt-in to the chosen SMS number", () => {
  assert.deepEqual(appointmentNoticeChoice("OFF", "+12025550100", "yes", () => true), { channel: null, phone: null })
  assert.deepEqual(appointmentNoticeChoice("EMAIL", "", "", () => false), { channel: "EMAIL", phone: null })
  assert.equal(appointmentNoticeChoice("SMS", "+12025550100", "", () => true), null)
  assert.equal(appointmentNoticeChoice("SMS", "+12025550100", "yes", () => false), null)
  assert.deepEqual(appointmentNoticeChoice("SMS", "202-555-0100", "yes", () => true),
    { channel: "SMS", phone: "+12025550100" })
})

test("a blank timing turns a notice off while zero minutes confirms as soon as possible", () => {
  assert.equal(appointmentNoticeTiming("", 0), null)
  assert.equal(appointmentNoticeTiming("0", 0), 0)
  assert.equal(appointmentNoticeTiming("0", 1), undefined)
  assert.equal(appointmentNoticeTiming("61", 1), 61)
  assert.equal(appointmentNoticeTiming("-3", 0), undefined)
  assert.equal(appointmentNoticeTiming("10081", 0), undefined)
})
