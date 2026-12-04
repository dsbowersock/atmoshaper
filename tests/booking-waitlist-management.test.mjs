import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { test } from "node:test"
import { leaveManagedWaitlistEntry, managedWaitlistScope, managedWaitlistStatus } from "../lib/booking-waitlist-management.ts"
import { appointmentMatchesWaitlistRequirements, waitlistLocationChoices } from "../lib/booking-waitlist.ts"

const entryId = "cm0waitlist1234567890123456"
const guestToken = "a9".repeat(32)
const guestHash = createHash("sha256").update(guestToken).digest("hex")
const now = new Date("2026-12-03T12:00:00.000Z")

test("waitlist management scopes reads and leave to the same account or guest proof", async () => {
  const entry = { id: entryId, status: "OPEN", expiresAt: new Date("2026-12-04T12:00:00.000Z") }
  const account = { userId: "client-1", entryId, guestToken: undefined }
  const guest = { userId: null, entryId, guestToken }
  const other = { userId: "client-2", entryId, guestToken: "ff".repeat(32) }

  assert.deepEqual(managedWaitlistScope(account), {
    id: entryId,
    OR: [{ createdById: "client-1", practiceClient: { userId: "client-1" } }],
  })
  assert.deepEqual(managedWaitlistScope(guest), {
    id: entryId,
    OR: [{ createdById: null, guestManagementTokenHash: guestHash }],
  })
  assert.equal(managedWaitlistScope({ userId: null, entryId, guestToken: undefined }), null)
  assert.equal(managedWaitlistScope({ userId: null, guestToken }), null, "guest proof never lists records")

  const updates = []
  const database = { bookingWaitlistEntry: { async updateMany(query) {
    updates.push(query)
    const { where: { AND: [ownership, active] }, data } = query
    const owns = ownership.OR.some((condition) => (
      condition.createdById === null && condition.guestManagementTokenHash === guestHash
    ))
    const unexpired = active.OR.some((condition) => condition.expiresAt?.gt < entry.expiresAt)
    if (ownership.id !== entry.id || !owns || active.status !== entry.status || !unexpired) return { count: 0 }
    entry.status = data.status
    return { count: 1 }
  } } }
  assert.equal(await leaveManagedWaitlistEntry(database, other, now), false)
  assert.equal(await leaveManagedWaitlistEntry(database, guest, now), true)
  assert.equal(await leaveManagedWaitlistEntry(database, guest, now), false)
  assert.doesNotMatch(JSON.stringify(updates), new RegExp(guestToken))
  assert.equal(managedWaitlistStatus(entry, now), "CANCELLED")
})

test("the last window ends precisely at expiry and legacy entries keep their prior status", () => {
  assert.equal(managedWaitlistStatus({ status: "OPEN", expiresAt: now }, now), "EXPIRED")
  assert.equal(managedWaitlistStatus({ status: "OPEN", expiresAt: null }, now), "OPEN")
  assert.equal(managedWaitlistStatus({ status: "BOOKED", expiresAt: now }, now), "BOOKED")
})

test("a staff conversion respects required choices and the whole client-facing window", () => {
  const startsAt = "2026-12-03T15:00:00.000Z"
  const endsAt = "2026-12-03T16:00:00.000Z"
  const entry = {
    requestWindows: [{ startsAt, endsAt }],
    preferredProviderId: "provider-a", providerPreference: "REQUIRED",
    preferredLocationId: "studio-a", locationPreference: "PREFERRED",
  }
  const opening = { startsAt, endsAt, providerId: "provider-a", locationId: "studio-b" }
  assert.equal(appointmentMatchesWaitlistRequirements(entry, opening), true)
  assert.equal(appointmentMatchesWaitlistRequirements(entry, { ...opening, providerId: "provider-b" }), false)
  assert.equal(appointmentMatchesWaitlistRequirements(entry, { ...opening, endsAt: "2026-12-03T16:15:00.000Z" }), false)
  assert.equal(appointmentMatchesWaitlistRequirements({ ...entry, locationPreference: "REQUIRED" }, opening), false)
  assert.equal(appointmentMatchesWaitlistRequirements({ ...entry, requestWindows: null, providerPreference: null }, {
    ...opening, providerId: "provider-b",
  }), true)
})

test("available venue choices enforce required locations and retain the practice-wide legacy choice", () => {
  const practice = { id: "practice", publicLocationLabel: "Original studio", fixedLocations: [{ id: "east" }, { id: "west" }] }
  assert.deepEqual(waitlistLocationChoices({ preferredLocationId: "west", locationPreference: "REQUIRED" }, practice), ["west"])
  assert.deepEqual(waitlistLocationChoices({ preferredLocationId: "west", locationPreference: "PREFERRED" }, practice), ["east", "west"])
  assert.deepEqual(waitlistLocationChoices({ preferredLocationId: "unpublished", locationPreference: "REQUIRED" }, practice), [])
  assert.deepEqual(waitlistLocationChoices({ preferredLocationId: "practice", locationPreference: "REQUIRED" }, practice), [null])
})

test("removing the historical public label leaves only published venues for new offers", () => {
  const practice = { id: "practice", publicLocationLabel: null, fixedLocations: [{ id: "east" }] }
  assert.deepEqual(waitlistLocationChoices({ preferredLocationId: "practice", locationPreference: "PREFERRED" }, practice), ["east"])
  assert.deepEqual(waitlistLocationChoices({ preferredLocationId: "practice", locationPreference: "REQUIRED" }, practice), [])
})
