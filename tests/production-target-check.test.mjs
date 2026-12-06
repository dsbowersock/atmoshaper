import assert from "node:assert/strict"
import test from "node:test"
import { attestProductionRuntimeTarget, productionTargetAttestationPath } from "../lib/production-target-attestation.mjs"
import { assertProductionTarget } from "../scripts/assert-production-target.mjs"
import { parseProductionDatabaseTarget, productionDatabaseTargetPrefix } from "../scripts/production-database-target.mjs"

const expectedCommit = "a".repeat(40)
const host = "ep-test.region.example.neon.tech"
const baseEnv = {
  VERCEL_PROJECT_ID: "prj_test",
  VERCEL_TEAM_ID: "team_test",
  VERCEL_TOKEN: "vercel-fixture-token",
  ATMO_PRODUCTION_TARGET_CHECK_SECRET: "handoff-verifier-fixture",
  ATMO_PRODUCTION_NEON_ORG_ID: "org-test",
  ATMO_PRODUCTION_NEON_PROJECT_ID: "project-test",
  ATMO_PRODUCTION_NEON_BRANCH_ID: "br-test",
  NEON_API_KEY: "neon-fixture-token",
  DATABASE_URL: "postgresql://runtime:fixture@ep-test-pooler.region.example.neon.tech/neondb?sslmode=require",
  DATABASE_URL_UNPOOLED: `postgresql://owner:fixture@${host}/neondb?sslmode=require`,
}

const { fingerprint } = parseProductionDatabaseTarget(baseEnv.DATABASE_URL, baseEnv.DATABASE_URL_UNPOOLED)
const defaultEvents = [{ text: productionDatabaseTargetPrefix + fingerprint }]

function fixture({ env = {}, deployment = {}, endpoint = {}, project = {}, events = defaultEvents, nextAlias = {}, runtimeStatus = 204, schema } = {}) {
  const activity = []
  const options = {
    expectedCommit,
    env: { ...baseEnv, ...env },
    async fetchImpl(url, init) {
      assert.equal(init.method, undefined)
      assert.equal(init.redirect, "error")
      if (url.hostname === "api.vercel.com") {
        assert.equal(url.searchParams.get("teamId"), "team_test")
        assert.equal(init.headers.Authorization, "Bearer vercel-fixture-token")
        if (url.pathname === "/v4/aliases/www.atmoshaper.com") {
          assert.equal(url.searchParams.get("projectId"), "prj_test")
          const replacement = activity.includes("alias") ? nextAlias : {}
          activity.push("alias")
          return Response.json({ alias: "www.atmoshaper.com", projectId: "prj_test", deploymentId: "dpl_Test", ...replacement })
        }
        if (url.pathname === "/v3/deployments/dpl_Test/events") {
          assert.equal(url.searchParams.get("limit"), "-1")
          activity.push("build evidence")
          return Response.json(events)
        }
        assert.equal(url.pathname, "/v13/deployments/dpl_Test")
        activity.push("deployment")
        return Response.json({
          id: "dpl_Test", projectId: "prj_test", readyState: "READY", target: "production",
          gitSource: { sha: expectedCommit, ref: "main" }, ...deployment,
        })
      }
      if (url.hostname === "www.atmoshaper.com") {
        assert.equal(url.pathname, productionTargetAttestationPath)
        assert.equal(init.headers.Authorization, "Bearer handoff-verifier-fixture")
        assert.equal(init.headers["x-atmoshaper-deployment"], "dpl_Test")
        assert.equal(init.headers["x-atmoshaper-database-target"], fingerprint)
        assert.equal(init.cache, "no-store")
        activity.push("runtime")
        return new Response(null, { status: runtimeStatus })
      }
      assert.equal(url.origin, "https://console.neon.tech")
      assert.equal(init.headers.Authorization, "Bearer neon-fixture-token")
      if (url.pathname === "/api/v2/projects/project-test") {
        activity.push("Neon project")
        return Response.json({ project: { id: "project-test", org_id: "org-test", ...project } })
      }
      assert.equal(url.pathname, "/api/v2/projects/project-test/endpoints/ep-test")
      activity.push("Neon endpoint")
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
  assert.deepEqual(activity, ["alias", "deployment", "build evidence", "runtime", "Neon project", "Neon endpoint", "schema", "alias"])
})

test("refuses mismatched URLs before any network access", async () => {
  for (const url of [
    baseEnv.DATABASE_URL_UNPOOLED,
    baseEnv.DATABASE_URL.replace("ep-test-pooler", "ep-other-pooler"),
    baseEnv.DATABASE_URL.replace("/neondb", "//neondb"),
    baseEnv.DATABASE_URL.replace("neondb", "neondb/"),
    baseEnv.DATABASE_URL.replace("neondb", "otherdb"),
  ]) {
    const { activity, options } = fixture({ env: { DATABASE_URL: url } })
    await assert.rejects(assertProductionTarget(options), /same Neon database|pooled Neon connection|canonical database name/)
    assert.deepEqual(activity, [])
  }
})

test("refuses an unexpected live commit, project, or deployment environment", async () => {
  for (const deployment of [
    { gitSource: { sha: "b".repeat(40), ref: "main" } },
    { target: "preview" },
    { projectId: "prj_other" },
    { gitSource: null, source: "cli", meta: { githubCommitSha: expectedCommit, githubCommitRef: "main" } },
  ]) {
    const { activity, options } = fixture({ deployment })
    await assert.rejects(assertProductionTarget(options), /intended ready Production commit/)
    assert.deepEqual(activity, ["alias", "deployment"])
  }
})

test("refuses the wrong Neon target before querying PostgreSQL", async () => {
  for (const endpoint of [{ branch_id: "br-other" }, { project_id: "other" }, { type: "read_only" }]) {
    const { activity, options } = fixture({ endpoint })
    await assert.rejects(assertProductionTarget(options), /approved Production project and branch/)
    assert.deepEqual(activity, ["alias", "deployment", "build evidence", "runtime", "Neon project", "Neon endpoint"])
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
  }), { message: "Vercel alias target lookup failed. Check service access and try again." })
})

test("requires the exact live deployment's database evidence", async () => {
  const olderBuild = fixture({ events: [] })
  await assert.rejects(assertProductionTarget(olderBuild.options), /no database target evidence/)
  const differentDatabase = fixture({ events: [{ text: productionDatabaseTargetPrefix + "a".repeat(64) }] })
  await assert.rejects(assertProductionTarget(differentDatabase.options), /does not match the live Vercel build/)
  for (const { activity } of [olderBuild, differentDatabase]) {
    assert.deepEqual(activity, ["alias", "deployment", "build evidence"])
  }
})

test("requires the approved organization and rechecks the live alias at completion", async () => {
  const personalTarget = fixture({ project: { org_id: "org-personal" } })
  await assert.rejects(assertProductionTarget(personalTarget.options), /approved Vercel-managed organization/)
  assert.deepEqual(personalTarget.activity, ["alias", "deployment", "build evidence", "runtime", "Neon project"])
  const changed = fixture({ nextAlias: { deploymentId: "dpl_Replaced" } })
  await assert.rejects(assertProductionTarget(changed.options), /alias changed during the check/)
})

test("accepts repository metadata backed by a Vercel Git deployment", async () => {
  const { options } = fixture({ deployment: {
    gitSource: null, source: "git", meta: {
      githubOrg: "dsbowersock", githubRepo: "atmoshaper", githubCommitSha: expectedCommit, githubCommitRef: "main",
    },
  } })
  assert.equal((await assertProductionTarget(options)).deployment, "verified")
})

test("refuses to query the approved database when the live runtime disagrees", async () => {
  const { activity, options } = fixture({ runtimeStatus: 409 })
  await assert.rejects(assertProductionTarget(options), /running deployment did not confirm/)
  assert.deepEqual(activity, ["alias", "deployment", "build evidence", "runtime"])
})

test("the runtime verifier authenticates the operator and compares the deployment and runtime URL", () => {
  const env = { ...baseEnv, VERCEL_ENV: "production", VERCEL_DEPLOYMENT_ID: "dpl_Test" }
  const headers = new Headers({
    authorization: "Bearer handoff-verifier-fixture",
    "x-atmoshaper-deployment": "dpl_Test",
    "x-atmoshaper-database-target": fingerprint,
  })
  assert.equal(attestProductionRuntimeTarget(headers, env), 204)
  assert.equal(attestProductionRuntimeTarget(new Headers(), env), 401)
  assert.equal(attestProductionRuntimeTarget(headers, { ...env, VERCEL_ENV: "preview" }), 404)
  assert.equal(attestProductionRuntimeTarget(headers, { ...env, VERCEL_DEPLOYMENT_ID: "dpl_Wrong" }), 409)
  assert.equal(attestProductionRuntimeTarget(headers, { ...env, DATABASE_URL: env.DATABASE_URL.replace("neondb", "wrong") }), 409)
})
