import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import * as management from "../lib/booking-waitlist-management.ts"
import { closeConfirmedBookingWaitlistEntries } from "../lib/booking-waitlist-resolution.ts"
import * as waitlist from "../lib/booking-waitlist.ts"
import { createCompiledModuleLoader, createElement, findElements } from "./helpers/compiled-module.mjs"

const { leaveManagedWaitlistEntry, managedWaitlistScope, managedWaitlistStatus } = management
const { appointmentMatchesWaitlistRequirements, waitlistLocationChoices } = waitlist

const entryId = "cm0waitlist1234567890123456"
const guestToken = "a9".repeat(32)
const guestHash = createHash("sha256").update(guestToken).digest("hex")
const now = new Date("2026-12-03T12:00:00.000Z")

test("waitlist management scopes reads and leave to the same account or guest proof", async () => {
  const active = { id: entryId, status: "OPEN", expiresAt: new Date("2026-12-04T12:00:00.000Z") }
  const accountEntry = { ...active, createdById: "client-1", practiceClient: { userId: "client-1" } }
  const guestEntry = { ...active, createdById: null, guestManagementTokenHash: guestHash }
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
  const database = (entry) => ({ bookingWaitlistEntry: { async updateMany(query) {
    const { where, data } = query
    updates.push(query)
    if (!matchesWaitlistWhere(entry, where)) return { count: 0 }
    Object.assign(entry, data)
    return { count: 1 }
  } } })
  assert.equal(await leaveManagedWaitlistEntry(database(accountEntry), other, now), false)
  assert.equal(managedWaitlistStatus(accountEntry, now), "OPEN")
  assert.equal(await leaveManagedWaitlistEntry(database(accountEntry), account, now), true)
  assert.equal(managedWaitlistStatus(accountEntry, now), "CANCELLED")
  assert.equal(await leaveManagedWaitlistEntry(database(guestEntry), { ...guest, guestToken: other.guestToken }, now), false)
  assert.equal(await leaveManagedWaitlistEntry(database(guestEntry), guest, now), true)
  assert.equal(await leaveManagedWaitlistEntry(database(guestEntry), guest, now), false)
  assert.doesNotMatch(JSON.stringify(updates), new RegExp(guestToken))
  assert.equal(managedWaitlistStatus(guestEntry, now), "CANCELLED")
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

/** Filter synthetic records using the query shapes involved in management and confirmation. */
function matchesWaitlistWhere(row, where) {
  if (!row) return false
  return Object.entries(where).every(([key, value]) => {
    if (key === "AND") return value.every((condition) => matchesWaitlistWhere(row, condition))
    if (key === "OR") return value.some((condition) => matchesWaitlistWhere(row, condition))
    if (key === "NOT") return !matchesWaitlistWhere(row, value)
    if (value && typeof value === "object") {
      if ("gt" in value) return row[key] > value.gt
      if ("in" in value) return value.in.includes(row[key])
      if ("not" in value) return row[key] != null && row[key] !== value.not
      return matchesWaitlistWhere(row[key], value)
    }
    return row[key] === value
  })
}

test("account management retains controls for an older active entry alongside recent history", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const practice = {
    id: "practice", name: "Studio", timezone: "UTC", fixedLocations: [], providerBookingPolicies: [], memberships: [],
  }
  const active = {
    id: entryId, createdById: "client-1", practiceClient: { userId: "client-1" }, status: "OPEN", expiresAt: null,
    smsConsentedAt: now, smsWithdrawnAt: null, emailNotices: true, addOnServiceVariantIds: [], practice,
  }
  const expired = { ...active, id: "expired", expiresAt: now }
  const history = [expired, ...Array.from({ length: 51 }, (_, index) => ({ ...active, id: `closed-${index}`, status: "BOOKED" }))]
  const rows = [{ ...active, id: "other-client", practiceClient: { userId: "client-2" } }, ...history, active]
  const source = await readFile(new URL("../app/appointment-waitlist/waitlist-entries.tsx", import.meta.url), "utf8")
  const load = createCompiledModuleLoader(import.meta.url)
  const { WaitlistEntries } = load(source, "app/appointment-waitlist/waitlist-entries.tsx", {
    "react/jsx-runtime": { jsx: createElement, jsxs: createElement },
    "next/link": "link",
    "next/headers": { cookies: async () => new Map() },
    "@/lib/rsc-session": { getCurrentRscSession: async () => ({ user: { id: "client-1" } }) },
    "@/lib/prisma": { prisma: {
      bookingWaitlistEntry: { async findMany({ where, take }) {
        return rows.filter((row) => matchesWaitlistWhere(row, where)).slice(0, take)
      } },
      $transaction: (queries) => Promise.all(queries),
    } },
    "@/lib/booking-waitlist-management": management,
    "@/lib/booking-waitlist": waitlist,
    "@/lib/public-booking-url": { publicBookingPathForPractice: () => null },
    "@/components/ui/app-surface": { AppSurface: "surface" },
    "@/components/ui/button": { Button: "button" },
    "./actions": {},
  })
  const tree = await WaitlistEntries({})
  const cards = findElements(tree, ({ type }) => type === "surface")
  assert.deepEqual(cards.map(({ key }) => key), [active.id, ...history.slice(0, 50).map(({ id }) => id)])
  assert.equal(cards[1].props.description, "Expired")
  assert.deepEqual(findElements(tree, ({ type }) => type === "button").map(({ props }) => props.children), [
    "Leave waitlist", "Turn off SMS notices",
  ])
})

function confirmedWaitlistFixture({ replacement = false, claim = replacement, guest = false, guestProof = false, fixedLocationId = null, publicLocationLabel = null, bookingLocation = null } = {}) {
  const appointment = {
    id: "appointment", practiceId: "practice", practiceClientId: "client", createdById: "client-1",
    bookingGroupId: claim ? "group" : null, source: "CLIENT_REQUEST", status: "CONFIRMED",
    serviceVariantId: "primary", event: { status: "CONFIRMED" }, serviceType: { categoryId: null }, serviceItems: [],
    therapistId: "provider", startsAt: new Date("2026-12-04T15:00:00Z"), endsAt: new Date("2026-12-04T16:00:00Z"),
    fixedLocationId, bookingLocation, practice: { id: "practice", publicLocationLabel },
  }
  const entry = {
    practiceId: "practice", practiceClientId: "client", createdById: "client-1", practiceClient: { userId: "client-1" },
    status: "OPEN", expiresAt: null, primaryServiceVariantId: "primary", addOnServiceVariantIds: [], requestWindows: null,
  }
  const rows = []
  const tx = {
    appointment: { findUnique: async () => appointment },
    $queryRaw: async () => [],
    bookingGroup: { findUnique: async () => ({
      practiceId: "practice", practiceClientId: "client", createdById: guest ? null : "client-1",
      verifiedGuestWaitlistEntryIds: guestProof ? ["claimed"] : [],
      waitlistOpeningClaim: claim ? { entryId: "claimed" } : null,
      replacement: replacement ? { bookingGroupId: "group" } : null, appointments: [appointment],
    }) },
    bookingWaitlistEntry: {
      findMany: async ({ where }) => rows.filter((row) => matchesWaitlistWhere(row, where)),
      async updateMany({ where, data }) {
        for (const row of rows.filter((entry) => matchesWaitlistWhere(entry, where))) Object.assign(row, data)
      },
    },
  }
  return { appointment, entry, rows, tx }
}

test("a confirmed replacement closes the claimed staff entry and excludes expired entries", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const { appointment, entry, rows, tx } = confirmedWaitlistFixture({ replacement: true })
  rows.push(
    { ...entry, id: "claimed", createdById: null },
    { ...entry, id: "account" },
    { ...entry, id: "expired", expiresAt: now },
    { ...entry, id: "other-staff-entry", createdById: null },
  )
  await closeConfirmedBookingWaitlistEntries(tx, appointment.id)
  assert.deepEqual(rows.map(({ status }) => status), ["BOOKED", "BOOKED", "OPEN", "OPEN"])
})

test("a verified new opening claim closes exactly the staff entry for its practice client", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  for (const [fixture, expected] of [
    [{ claim: true }, "BOOKED"],
    [{ claim: true, guest: true, guestProof: true }, "BOOKED"],
    [{ claim: true, guest: true }, "OPEN"],
    [{ claim: true, guest: true, guestProof: true, otherClient: true }, "OPEN"],
    [{ claim: true, otherClient: true }, "OPEN"],
  ]) {
    const { appointment, entry, rows, tx } = confirmedWaitlistFixture(fixture)
    const practiceClient = { userId: fixture.guest ? null : "client-1" }
    rows.push(
      { ...entry, id: "claimed", createdById: null, practiceClient, practiceClientId: fixture.otherClient ? "other-client" : entry.practiceClientId },
      { ...entry, id: "other-staff-entry", createdById: null, practiceClient },
    )
    await closeConfirmedBookingWaitlistEntries(tx, appointment.id)
    assert.deepEqual(rows.map(({ status }) => status), [expected, "OPEN"])
  }
})

test("confirmation closes a verified category claim after the selected variant leaves its category", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const { appointment, entry, rows, tx } = confirmedWaitlistFixture({ claim: true })
  const category = { ...entry, primaryServiceVariantId: null, requestedCategoryId: "original-category" }
  rows.push({ ...category, id: "claimed" }, { ...category, id: "unclaimed-category" })
  await closeConfirmedBookingWaitlistEntries(tx, appointment.id)
  assert.deepEqual(rows.map(({ status }) => status), ["BOOKED", "OPEN"])
})

test("confirmation resolves a required practice venue from its saved or current label", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  for (const [fixture, expected] of [
    [{ publicLocationLabel: "Public studio" }, ["BOOKED", "OPEN"]],
    [{ bookingLocation: "Previously accepted studio" }, ["BOOKED", "OPEN"]],
    [{ fixedLocationId: "fixed", bookingLocation: "Fixed studio", publicLocationLabel: "Public studio" }, ["OPEN", "BOOKED"]],
    [{}, ["OPEN", "OPEN"]],
  ]) {
    const { appointment, entry, rows, tx } = confirmedWaitlistFixture(fixture)
    rows.push(
      { ...entry, id: "practice-wide", preferredLocationId: "practice", locationPreference: "REQUIRED" },
      { ...entry, id: "fixed-venue", preferredLocationId: "fixed", locationPreference: "REQUIRED" },
    )
    await closeConfirmedBookingWaitlistEntries(tx, appointment.id)
    assert.deepEqual(rows.map(({ status }) => status), expected)
  }
})
