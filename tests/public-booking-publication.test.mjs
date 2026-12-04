import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import { createAppointmentPilotModuleLoader } from "./helpers/appointment-pilot.mjs"

import * as bookingPolicyRules from "../lib/booking-policy.js"
import * as publicServiceEntry from "../lib/public-service-entry.js"
import * as serviceCatalog from "../lib/service-catalog.js"

const source = await readFile(new URL("../app/calendar/actions/booking-publication.ts", import.meta.url), "utf8")
const load = createAppointmentPilotModuleLoader(import.meta.url)

function publicationAction(bookingPolicy, {
  variants = [{ id: "primary", serviceType: { publicEntryAction: null } }],
  options = [{ startsAt: "2026-12-01T15:00:00.000Z" }],
  publiclyBookable = true,
} = {}) {
  let enabled = bookingPolicy?.enabled === true
  const tx = {
    $queryRaw: async () => [{ id: "practice-1" }],
    practice: {
      async findUnique() {
        return { id: "practice-1", slug: "practice-1", bookingPolicy }
      },
    },
    practiceFixedLocation: { findMany: async () => [] },
    serviceVariant: { findMany: async () => variants },
    practiceMembership: { findMany: async () => [{ userId: "owner" }] },
    providerBookingPolicy: { findMany: async () => [{ providerUserId: "owner", publiclyBookable, practitionerSlug: "owner" }] },
    bookingPolicy: {
      async upsert({ update }) { enabled = update.enabled },
    },
  }
  const actions = load(source, "booking-publication.test.ts", {
    "next/navigation": { redirect: (path) => { throw new Error(path) } },
    "@prisma/client": { Prisma: { TransactionIsolationLevel: { Serializable: "Serializable" } } },
    "@/lib/booking-policy": bookingPolicyRules,
    "@/lib/public-service-entry": publicServiceEntry,
    "@/lib/service-catalog": serviceCatalog,
    "@/lib/calendar-readiness": { assertCalendarDatabaseReady: async () => {} },
    "@/lib/prisma": { prisma: { $transaction: (mutate) => mutate(tx) } },
    "@/lib/public-practice-discovery": {},
    "@/lib/practice-scheduling-access": { hasPracticeClientScheduling: async () => true },
    "@/lib/public-booking-sequences": {
      publicBookingSequenceOptions: async () => ({ options }),
    },
    "@/lib/public-booking-url": { publicBookingPathForPractice: () => "/book/practice-1" },
    "./access": { currentUserId: async () => "owner", fieldString: (form, key) => form.get(key) },
    "./revalidation": { revalidateCalendarRoutes: () => {} },
  })
  const form = new FormData()
  form.set("practiceId", "practice-1")
  form.set("publish", "yes")
  return { publish: () => actions.setPublicBookingPublication(form), enabled: () => enabled }
}

test("an unpublished practice must save the public roster before enabling the public page", async () => {
  for (const policy of [null, { enabled: false, publicRosterConfigured: false }]) {
    const action = publicationAction(policy)
    await assert.rejects(action.publish(), /publication=needs-roster$/)
    assert.equal(action.enabled(), false)
  }
})

test("a saved roster can publish and an already-live legacy booking stays enabled", async () => {
  for (const policy of [
    { enabled: false, publicRosterConfigured: true },
    { enabled: true, publicRosterConfigured: false },
  ]) {
    const action = publicationAction(policy)
    await assert.rejects(action.publish(), /publication=published$/)
    assert.equal(action.enabled(), true)
  }
})

test("an eligible Call-only practice can republish and an invalid contact or unlisted roster cannot", async () => {
  const policy = { enabled: false, publicRosterConfigured: true }
  const serviceType = { publicEntryAction: "CALL", publicCallPhone: "+12025550102", eligibleProviderIds: [] }
  const variantsFor = (type) => [{ id: "call", eligibleProviderIds: [], serviceType: type }]
  const eligible = publicationAction(policy, { variants: variantsFor(serviceType), options: [] })
  await assert.rejects(eligible.publish(), /publication=published$/)
  assert.equal(eligible.enabled(), true)

  for (const input of [
    { variants: variantsFor({ ...serviceType, publicCallPhone: null }) },
    { variants: variantsFor(serviceType), publiclyBookable: false },
    { variants: variantsFor({ ...serviceType, eligibleProviderIds: ["unlisted"] }) },
  ]) {
    const action = publicationAction(policy, { ...input, options: [] })
    await assert.rejects(action.publish(), /publication=needs-time$/)
    assert.equal(action.enabled(), false)
  }
})
