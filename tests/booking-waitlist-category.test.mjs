import assert from "node:assert/strict"
import test from "node:test"
import { selectCategoryWaitlistMatch } from "../lib/booking-waitlist-category-ranking.ts"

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
  const west = { ...classic, locationId: "west", startsAt: express.startsAt }
  assert.equal(selectCategoryWaitlistMatch([west, east], "SHORTEST_DURATION", {
    ...preference, preferredLocationId: "east",
  }), east)
})
