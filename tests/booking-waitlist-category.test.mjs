import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { selectCategoryWaitlistMatch } from "../lib/booking-waitlist-category-ranking.ts"
import * as reservationChecks from "../lib/booking-waitlist-reservations.ts"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const classic = {
  variantId: "classic", providerId: "provider-a", startsAt: "2026-12-10T12:00:00.000Z",
  durationMinutes: 60, price: { cents: 7000, currency: "USD" },
}
const express = {
  variantId: "express", providerId: "provider-b", startsAt: "2026-12-10T11:00:00.000Z",
  durationMinutes: 30, price: { cents: 9000, currency: "USD" },
}
const preference = { preferredProviderId: "provider-a", preferredStartsAt: null }

test("a category ranks only eligible service choices by the configured primary price or duration", () => {
  const matches = [classic, express]
  for (const [ranking, expected] of [
    ["HIGHEST_PRICE", express], ["LOWEST_PRICE", classic],
    ["SHORTEST_DURATION", express], ["LONGEST_DURATION", classic],
  ]) {
    assert.equal(selectCategoryWaitlistMatch(matches, ranking, preference), expected)
  }
  assert.equal(selectCategoryWaitlistMatch([classic], "HIGHEST_PRICE", preference), classic)
  assert.equal(selectCategoryWaitlistMatch([], "HIGHEST_PRICE", preference), null)
})

test("incomparable prices and metric ties honor preferred provider, then earlier time and stable variant ID", () => {
  const mixed = { ...express, price: { cents: 9000, currency: "CAD" } }
  for (const alternative of [mixed, { ...express, price: null }, { ...express, price: classic.price }]) {
    assert.equal(selectCategoryWaitlistMatch([alternative, classic], "HIGHEST_PRICE", preference), classic)
    assert.equal(selectCategoryWaitlistMatch([classic, alternative], "LOWEST_PRICE", preference), classic)
  }
  const sameDuration = { ...express, durationMinutes: classic.durationMinutes }
  const noPreference = { preferredProviderId: null, preferredStartsAt: null }
  assert.equal(selectCategoryWaitlistMatch([classic, sameDuration], "LONGEST_DURATION", noPreference), sameDuration)
  const sameTime = { ...sameDuration, startsAt: classic.startsAt }
  assert.equal(selectCategoryWaitlistMatch([sameTime, classic], "SHORTEST_DURATION", noPreference), classic)
})

test("when the ranked service terms tie, a preferred venue wins before the earlier alternative", () => {
  const east = { ...classic, locationId: "east" }
  const west = { ...classic, providerId: "preferred-provider", locationId: "west", startsAt: express.startsAt }
  assert.equal(selectCategoryWaitlistMatch([west, east], "SHORTEST_DURATION", {
    ...preference, preferredLocationId: "east", preferredProviderId: "preferred-provider",
  }), east)
})

test("draft reservations recheck the current category, while exact entries and issued holds stay scoped", async () => {
  const source = await readFile(new URL("../lib/booking-waitlist-openings.ts", import.meta.url), "utf8")
  const startsAt = new Date("2026-12-10T12:00:00.000Z")
  const endsAt = new Date("2026-12-10T12:30:00.000Z")
  const option = { startsAt: startsAt.toISOString(), items: [{ sortOrder: 0,
    providerUserId: "provider", serviceVariantId: "variant", occupiedStartsAt: startsAt.toISOString(),
    occupiedEndsAt: endsAt.toISOString(), resourceIds: ["room-a"],
  }] }
  const reservation = { sortOrder: 0, ownerUserId: "provider", startsAt, endsAt, resourceIds: ["room-a"] }
  const reservations = [reservation]
  const { queryWaitlistOpening } = createCompiledModuleLoader(import.meta.url)(source, "booking-waitlist-openings.ts", {
    "@/lib/fixed-practice-locations": {},
    "server-only": {}, "@/lib/auth-security": {}, "@/lib/calendar": {}, "@/lib/booking-policy": {},
    "@/lib/booking-waitlist-category-ranking": { selectCategoryWaitlistMatch },
    "@/lib/booking-waitlist": { appointmentMatchesWaitlistRequirements: () => true, waitlistLocationId: () => "" },
    "@/lib/booking-waitlist-sms": {}, "@/lib/booking-waitlist-guest-proof": {}, "@/lib/practice-scheduling-access": {},
    "@/lib/practice-payments/booking-prepayment": { requiresOnlineBookingPayment: () => false },
    "@/lib/practice-payments/pilot-access": { appointmentPilotBookingAccess: async () => "public" },
    "@/lib/public-booking-picker": {},
    "./booking-waitlist-reservations": reservationChecks,
    "@/lib/public-booking-sequences": { publicBookingSequenceOptions: async () => ({
      options: [option], practice: { id: "practice" }, policy: {},
    }) },
  })
  let category = "wellness"
  let categoryChecks = 0
  const db = {
    $queryRaw: async (query, variant, practice, expectedCategory) => {
      categoryChecks += 1
      assert.match(query.join("?"), /FOR SHARE OF service/)
      assert.deepEqual([variant, practice, expectedCategory], ["variant", "practice", "wellness"])
      return category === expectedCategory ? [{ id: "service" }] : []
    },
  }
  const entry = { practiceId: "practice", requestedCategoryId: "wellness", primaryServiceVariantId: null, practiceClient: { userId: "client" } }
  const notice = { entry, startsAt, optionKey: "reviewed", providerUserId: "provider", primaryServiceVariantId: "variant" }
  const now = new Date("2026-12-10T10:00:00.000Z")

  assert.equal((await queryWaitlistOpening(db, notice, now, reservations))?.option, option)
  category = "different-category"
  assert.equal(await queryWaitlistOpening(db, notice, now, reservations), null)
  assert.equal(await queryWaitlistOpening(db, { ...notice, entry: { ...entry, requestedCategoryId: null } }, now, reservations), null)
  assert.equal((await queryWaitlistOpening(db, { ...notice, timedOffer: { reservations } }, now))?.option, option)
  assert.equal(await queryWaitlistOpening(db, {
    ...notice, timedOffer: { reservations: [{ ...reservation, resourceIds: ["room-b"] }] },
  }, now), null)
  assert.equal((await queryWaitlistOpening(db, { ...notice, entry: { ...entry, requestedCategoryId: null, primaryServiceVariantId: "variant" } }, now, reservations))?.option, option)
  assert.equal(categoryChecks, 2)
})
