import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { createAsyncTtlCache } from "../lib/async-ttl-cache.js"
import { isBrowserQaDatabaseTargetAuthorized } from "../scripts/assert-browser-qa-database-target.mjs"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const options = {
  skip: !isBrowserQaDatabaseTargetAuthorized() && "Requires an authorized disposable PostgreSQL database.",
}
const source = await readFile(new URL("../lib/calendar-readiness.ts", import.meta.url), "utf8")
const load = createCompiledModuleLoader(import.meta.url)

function readinessFor(prisma) {
  return load(source, "lib/calendar-readiness.ts", {
    "@/lib/async-ttl-cache": { createAsyncTtlCache },
    "@/lib/prisma": { prisma },
  }).isCalendarDatabaseReady()
}

function readinessClient({ missingDelegate, query }) {
  return new Proxy({ $queryRaw: query }, {
    get(client, name) {
      if (name === missingDelegate) return undefined
      return Reflect.get(client, name) ?? {}
    },
  })
}

test("Calendar readiness rejects a Prisma client without the walk-in delegate before querying", async () => {
  let queries = 0
  const prisma = readinessClient({
    missingDelegate: "practiceWalkIn",
    query: async () => { queries++; return [{ ready: true }] },
  })
  assert.equal(await readinessFor(prisma), false)
  assert.equal(queries, 0)
})

test("Calendar readiness includes the walk-in table in the schema probe", async () => {
  let probedTables
  const prisma = readinessClient({
    query: async (_sql, tables) => { probedTables = tables; return [{ ready: true }] },
  })
  assert.equal(await readinessFor(prisma), true)
  assert.ok(probedTables.includes("PracticeWalkIn"))
})

test("Calendar readiness reports missing saved view, couples booking, location permission, and walk-in schema objects", options, async (t) => {
  const { prisma } = await import("../lib/prisma.ts")
  const warn = t.mock.method(console, "warn", () => {})
  const previous = process.env.NODE_ENV
  process.env.NODE_ENV = "test"
  const rollback = new Error("Restore the disposable schema after testing its readiness.")
  try {
    assert.equal(await readinessFor(prisma), true)
    await assert.rejects(prisma.$transaction(async (tx) => {
      await tx.$executeRaw`ALTER TABLE "PracticeMembership" RENAME COLUMN "savedCalendarViews" TO "fixtureSavedCalendarViews"`
      assert.equal(await readinessFor(tx), false)
      assert.deepEqual(warn.mock.calls.at(-1).arguments[1].missingColumns, ["PracticeMembership.savedCalendarViews"])
      await tx.$executeRaw`ALTER TABLE "PracticeMembership" RENAME COLUMN "fixtureSavedCalendarViews" TO "savedCalendarViews"`

      await tx.$executeRaw`ALTER TABLE "BookingGroup" RENAME COLUMN "couplesBooking" TO "fixtureCouplesBooking"`
      await tx.$executeRaw`ALTER TABLE "ServiceType" RENAME COLUMN "couplesBooking" TO "fixtureCouplesBooking"`
      assert.equal(await readinessFor(tx), false)
      assert.deepEqual(warn.mock.calls.at(-1).arguments[1].missingColumns, ["BookingGroup.couplesBooking", "ServiceType.couplesBooking"])
      await tx.$executeRaw`ALTER TABLE "BookingGroup" RENAME COLUMN "fixtureCouplesBooking" TO "couplesBooking"`
      await tx.$executeRaw`ALTER TABLE "ServiceType" RENAME COLUMN "fixtureCouplesBooking" TO "couplesBooking"`

      await tx.$executeRaw`ALTER TABLE "Practice" RENAME COLUMN "calendarRoleDefaults" TO "fixtureCalendarRoleDefaults"`
      await tx.$executeRaw`ALTER TABLE "Practice" RENAME COLUMN "calendarAccessRevision" TO "fixtureCalendarAccessRevision"`
      await tx.$executeRaw`ALTER TABLE "PracticeMembership" RENAME COLUMN "calendarAccessOverride" TO "fixtureCalendarAccessOverride"`
      assert.equal(await readinessFor(tx), false)
      assert.deepEqual(warn.mock.calls.at(-1).arguments[1].missingColumns, [
        "Practice.calendarAccessRevision", "Practice.calendarRoleDefaults", "PracticeMembership.calendarAccessOverride",
      ])

      await tx.$executeRaw`ALTER TABLE "PracticeFixedLocation" RENAME TO "FixturePracticeFixedLocation"`
      await tx.$executeRaw`ALTER TABLE "PracticeMobileVisitSettings" RENAME TO "FixturePracticeMobileVisitSettings"`
      await tx.$executeRaw`ALTER TABLE "PracticeWalkIn" RENAME TO "FixturePracticeWalkIn"`
      assert.equal(await readinessFor(tx), false)
      assert.deepEqual(warn.mock.calls.at(-1).arguments[1].missingTables, ["PracticeFixedLocation", "PracticeMobileVisitSettings", "PracticeWalkIn"])
      throw rollback
    }), (error) => error === rollback)
    assert.equal(await readinessFor(prisma), true)
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previous
    await prisma.$disconnect()
  }
})
