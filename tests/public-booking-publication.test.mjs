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
  variants,
  options = [{ startsAt: "2026-12-01T15:00:00.000Z" }],
  publiclyBookable = true,
  schedulingAccess = true,
} = {}) {
  const practice = { id: "practice-1", slug: "practice-1", bookingPolicy: bookingPolicy && { ...bookingPolicy } }
  const serviceType = {
    practiceId: practice.id, active: true, clientVisible: true, bookingRole: "PRIMARY", eligibleProviderIds: [],
    variants: [{ eligibleProviderIds: [] }], publicEntryAction: null, publicCallPhone: null,
  }
  const tx = {
    $queryRaw: async () => [{ id: "practice-1" }],
    practice: {
      findUnique: async () => practice,
      update: async () => {},
    },
    practiceFixedLocation: { findMany: async () => [] },
    // Publication sees the same service row saved by the owner action.
    serviceVariant: { findMany: async ({ where }) => (variants ?? [{ id: "primary", eligibleProviderIds: [], serviceType }])
      .filter((variant) => !where.serviceType?.practiceId || variant.serviceType.practiceId === where.serviceType.practiceId) },
    serviceType: {
      findFirst: async ({ where }) => where.id === "primary" && where.practiceId === practice.id ? serviceType : null,
      update: async ({ data }) => Object.assign(serviceType, data),
    },
    practiceMembership: { findMany: async () => [{ userId: "owner" }] },
    providerBookingPolicy: { findMany: async () => [{ providerUserId: "owner", publiclyBookable, practitionerSlug: "owner" }] },
    bookingPolicy: {
      async upsert({ update }) { practice.bookingPolicy = { ...practice.bookingPolicy, ...update } },
    },
  }
  const actions = load(source, "booking-publication.test.ts", {
    "next/navigation": {
      notFound: () => { throw new Error("not found") },
      redirect: (path) => { throw new Error(path) },
    },
    "@prisma/client": { Prisma: { TransactionIsolationLevel: { Serializable: "Serializable" } } },
    "@/lib/booking-policy": bookingPolicyRules,
    "@/lib/public-service-entry": publicServiceEntry,
    "@/lib/service-catalog": serviceCatalog,
    "@/lib/calendar-readiness": { assertCalendarDatabaseReady: async () => {} },
    "@/lib/prisma": { prisma: { $transaction: (mutate) => mutate(tx) } },
    "@/lib/public-practice-discovery": {},
    "@/lib/practice-scheduling-access": { hasPracticeClientScheduling: async () => schedulingAccess },
    "@/lib/public-booking-sequences": {
      publicBookingSequenceOptions: async () => ({ options }),
    },
    "@/lib/public-booking-url": { publicBookingPathForPractice: () => "/book/practice-1" },
    "@/lib/practice-booking-address-lock": {},
    "@/lib/practitioner-calendar-lock": {},
    "./access": { currentUserId: async () => "owner", fieldString: (form, key) => form.get(key) },
    "./revalidation": { revalidateCalendarRoutes: () => {} },
  })
  const form = new FormData()
  form.set("practiceId", "practice-1")
  form.set("publish", "yes")
  return {
    publish: () => actions.setPublicBookingPublication(form),
    enabled: () => practice.bookingPolicy?.enabled === true,
    save: (action, phone) => {
      const settings = new FormData()
      settings.set("practiceId", practice.id)
      settings.set("serviceId", "primary")
      settings.set("publicEntryAction", action)
      if (phone) settings.set("publicCallPhone", phone)
      return actions.savePublicServiceEntryAction(settings)
    },
  }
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

test("a draft practice can save an eligible Call action and first publish with no online times", async () => {
  const action = publicationAction({ enabled: false, publicRosterConfigured: true, approvalMode: "AUTO_CONFIRM" }, { options: [] })
  await assert.rejects(action.save("REQUEST"), /publication=service-action-approval$/)
  await assert.rejects(action.publish(), /publication=needs-time$/)
  await assert.rejects(action.save("CALL", "+1 (202) 555-0102"), /publication=service-action-saved$/)
  assert.equal(action.enabled(), false)
  await assert.rejects(action.publish(), /publication=published$/)
  assert.equal(action.enabled(), true)
})

test("draft action settings require a saved roster, scheduling access, and an eligible public provider", async () => {
  const policy = { enabled: false, publicRosterConfigured: true }
  for (const action of [
    publicationAction({ ...policy, publicRosterConfigured: false }),
    publicationAction(policy, { schedulingAccess: false }),
    publicationAction(policy, { publiclyBookable: false }),
  ]) {
    await assert.rejects(action.save("CALL", "+12025550102"), /publication=service-action-unavailable$/)
  }
})

test("an eligible Call-only practice can republish and an invalid contact or unlisted roster cannot", async () => {
  const policy = { enabled: false, publicRosterConfigured: true }
  const serviceType = { practiceId: "practice-1", publicEntryAction: "CALL", publicCallPhone: "+12025550102", eligibleProviderIds: [] }
  const variantsFor = (type) => [{ id: "call", eligibleProviderIds: [], serviceType: type }]
  const eligible = publicationAction(policy, { variants: variantsFor(serviceType), options: [] })
  await assert.rejects(eligible.publish(), /publication=published$/)
  assert.equal(eligible.enabled(), true)
  const otherPractice = publicationAction(policy, { variants: variantsFor({ ...serviceType, practiceId: "other-practice" }), options: [] })
  await assert.rejects(otherPractice.publish(), /publication=needs-service$/)
  assert.equal(otherPractice.enabled(), false)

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
