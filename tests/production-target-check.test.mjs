import assert from "node:assert/strict"
import test from "node:test"
import { assertProductionTarget } from "../scripts/assert-production-target.mjs"

const expectedCommit = "a".repeat(40)
const host = "ep-test.region.example.neon.tech"
const baseEnv = {
  VERCEL_PROJECT_ID: "prj_test",
  VERCEL_TEAM_ID: "team_test",
  VERCEL_TOKEN: "vercel-fixture-token",
  ATMO_PRODUCTION_NEON_PROJECT_ID: "project-test",
  ATMO_PRODUCTION_NEON_BRANCH_ID: "br-test",
  NEON_API_KEY: "neon-fixture-token",
  DATABASE_URL: "postgresql://runtime:fixture@ep-test-pooler.region.example.neon.tech/neondb?sslmode=require",
  DATABASE_URL_UNPOOLED: `postgresql://owner:fixture@${host}/neondb?sslmode=require`,
}

function fixture({ env = {}, deployment = {}, endpoint = {}, schema } = {}) {
  const activity = []
  const options = {
    expectedCommit,
    env: { ...baseEnv, ...env },
    async fetchImpl(url, init) {
      assert.equal(init.method, undefined)
      assert.equal(init.redirect, "error")
      if (url.hostname === "api.vercel.com") {
        assert.equal(url.pathname, "/v13/deployments/www.atmoshaper.com")
        assert.equal(url.searchParams.get("teamId"), "team_test")
        assert.equal(init.headers.Authorization, "Bearer vercel-fixture-token")
        activity.push("Vercel")
        return Response.json({
          projectId: "prj_test", readyState: "READY", target: "production",
          gitSource: { sha: expectedCommit, ref: "main" }, ...deployment,
        })
      }
      assert.equal(url.origin, "https://console.neon.tech")
      assert.equal(url.pathname, "/api/v2/projects/project-test/endpoints/ep-test")
      assert.equal(init.headers.Authorization, "Bearer neon-fixture-token")
      activity.push("Neon")
      return Response.json({
        endpoint: { host, id: "ep-test", branch_id: "br-test", project_id: "project-test", type: "read_write", ...endpoint },
      })
    },
    async readSchema(url) {
      assert.equal(url, options.env.DIRECT_URL ?? options.env.DATABASE_URL_UNPOOLED)
      activity.push("schema")
      return schema ?? { database: "neondb", ready: true }
    },
  }
  return { activity, options }
}

test("checks the public alias and approved branch before reading the schema", async () => {
  const { activity, options } = fixture()
  assert.deepEqual(await assertProductionTarget(options), {
    deployment: "verified", databaseBranch: "verified", schema: "verified",
  })
  assert.deepEqual(activity, ["Vercel", "Neon", "schema"])
})

test("refuses mismatched URLs before any network access", async () => {
  for (const url of [
    baseEnv.DATABASE_URL_UNPOOLED,
    baseEnv.DATABASE_URL.replace("ep-test-pooler", "ep-other-pooler"),
    baseEnv.DATABASE_URL.replace("neondb", "otherdb"),
  ]) {
    const { activity, options } = fixture({ env: { DATABASE_URL: url } })
    await assert.rejects(assertProductionTarget(options), /same Neon database/)
    assert.deepEqual(activity, [])
  }
})

test("refuses an unexpected live commit, project, or deployment environment", async () => {
  for (const deployment of [
    { gitSource: { sha: "b".repeat(40), ref: "main" } },
    { target: "preview" },
    { projectId: "prj_other" },
  ]) {
    const { activity, options } = fixture({ deployment })
    await assert.rejects(assertProductionTarget(options), /intended ready Production commit/)
    assert.deepEqual(activity, ["Vercel"])
  }
})

test("refuses the wrong Neon target before querying PostgreSQL", async () => {
  for (const endpoint of [{ branch_id: "br-other" }, { project_id: "other" }, { type: "read_only" }]) {
    const { activity, options } = fixture({ endpoint })
    await assert.rejects(assertProductionTarget(options), /approved Production project and branch/)
    assert.deepEqual(activity, ["Vercel", "Neon"])
  }
})

test("refuses an unexpected database or missing schema and sanitizes lookup failures", async () => {
  const mismatched = fixture({ schema: { database: "legacy", ready: true } })
  const missing = fixture({ schema: { database: "neondb", ready: false } })
  for (const { options } of [mismatched, missing]) {
    await assert.rejects(assertProductionTarget(options), /expected booking and handoff schema/)
  }

  const { options } = fixture()
  await assert.rejects(assertProductionTarget({
    ...options,
    readSchema: async (url) => { throw new Error(url) },
  }), { message: "Production schema could not be checked. Verify the direct read-only database access." })
  await assert.rejects(assertProductionTarget({
    ...options,
    fetchImpl: async () => { throw new Error("unexpected Authorization value") },
  }), { message: "Vercel target lookup failed. Check service access and try again." })
})
