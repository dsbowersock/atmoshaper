import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { neon } from "@neondatabase/serverless"
import { requireDirectProductionMigrationUrl } from "./assert-production-migrations-current.mjs"
import { parsePostgresTargetIdentity } from "./postgres-target-identity.mjs"

const productionHost = "www.atmoshaper.com"

function required(env, name) {
  const value = env[name]?.trim()
  if (!value) throw new Error(`Set ${name} in the private Production preflight environment.`)
  return value
}

async function readProvider(url, token, provider, fetchImpl) {
  try {
    const response = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) return { status: response.status }
    return { data: await response.json() }
  } catch {
    throw new Error(`${provider} target lookup failed. Check service access and try again.`)
  }
}

/** Check catalog objects only, in a transaction PostgreSQL enforces as read-only. */
async function checkHandoffSchema(directUrl) {
  const sql = neon(directUrl, { fetchOptions: { signal: AbortSignal.timeout(15_000) } })
  const [[row]] = await sql.transaction([
    sql`SELECT current_database() AS database,
      to_regclass('public."PracticeAppointmentDeparture"') IS NOT NULL
        AND to_regclass('public."PracticeAppointmentDepartureNotice"') IS NOT NULL
        AND to_regclass('public."BookingWaitlistTimedReservation"') IS NOT NULL
        AND to_regclass('public."PractitionerBookingAddress"') IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM pg_catalog.pg_constraint
          WHERE conrelid = to_regclass('public."CalendarEvent"')
            AND conname = 'CalendarEvent_no_active_owner_overlap' AND contype = 'x'
        ) AS ready`,
  ], { readOnly: true })
  return row
}

/** Compare the live alias and the operator-approved database target before any fixture work. */
export async function assertProductionTarget({
  expectedCommit,
  env = process.env,
  fetchImpl = fetch,
  readSchema = checkHandoffSchema,
} = {}) {
  if (!/^[a-f0-9]{40}$/.test(expectedCommit ?? "")) {
    throw new Error("Use --commit=<full lowercase commit SHA of the intended live release>.")
  }

  const projectId = required(env, "VERCEL_PROJECT_ID")
  const teamId = required(env, "VERCEL_TEAM_ID")
  const vercelToken = required(env, "VERCEL_TOKEN")
  const neonProject = required(env, "ATMO_PRODUCTION_NEON_PROJECT_ID")
  const neonBranch = required(env, "ATMO_PRODUCTION_NEON_BRANCH_ID")
  const neonKey = required(env, "NEON_API_KEY")
  const directUrl = requireDirectProductionMigrationUrl(env)
  const direct = parsePostgresTargetIdentity(directUrl, { label: "Production maintenance database", requireDirectNeon: true })
  const runtime = parsePostgresTargetIdentity(env.DATABASE_URL, { label: "Production runtime database" })
  const endpointId = direct.host.match(/^(ep-[a-z0-9-]+)\./)?.[1]
  const pooledHost = direct.host.replace(/^([^.]+)\./, "$1-pooler.")
  if (!endpointId || runtime.host !== pooledHost || runtime.database !== direct.database
    || runtime.port !== "5432" || direct.port !== "5432") {
    throw new Error("Production runtime and maintenance URLs must select the same Neon database using pooled and direct hosts.")
  }

  const deploymentUrl = new URL(`https://api.vercel.com/v13/deployments/${productionHost}`)
  deploymentUrl.search = new URLSearchParams({ teamId, withGitRepoInfo: "true" }).toString()
  const deploymentResponse = await readProvider(deploymentUrl, vercelToken, "Vercel", fetchImpl)
  if (!deploymentResponse.data) throw new Error(`Vercel deployment lookup failed (HTTP ${deploymentResponse.status}).`)
  const deployment = deploymentResponse.data
  const sha = deployment.gitSource?.sha ?? deployment.meta?.githubCommitSha
  const ref = deployment.gitSource?.ref ?? deployment.meta?.githubCommitRef
  if ((deployment.projectId ?? deployment.project?.id) !== projectId || deployment.target !== "production"
    || deployment.readyState !== "READY" || sha !== expectedCommit || ref !== "main") {
    throw new Error("The live AtmoShaper alias does not select the intended ready Production commit from main.")
  }

  const endpointUrl = new URL(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(neonProject)}/endpoints/${endpointId}`)
  const endpointResponse = await readProvider(endpointUrl, neonKey, "Neon", fetchImpl)
  if (!endpointResponse.data) throw new Error(`Neon endpoint lookup failed (HTTP ${endpointResponse.status}). Check access to the Vercel-managed Neon project.`)
  const endpoint = endpointResponse.data.endpoint
  if (endpoint?.id !== endpointId || endpoint.host !== direct.host || endpoint.project_id !== neonProject
    || endpoint.branch_id !== neonBranch || endpoint.type !== "read_write") {
    throw new Error("The Neon endpoint does not match the approved Production project and branch.")
  }

  let schema
  try {
    schema = await readSchema(directUrl)
  } catch {
    throw new Error("Production schema could not be checked. Verify the direct read-only database access.")
  }
  if (schema?.database !== direct.database || schema.ready !== true) {
    throw new Error("The connected database does not have the expected booking and handoff schema.")
  }
  return { deployment: "verified", databaseBranch: "verified", schema: "verified" }
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : null
if (invokedPath === import.meta.url) {
  try {
    const args = process.argv.slice(2)
    const expectedCommit = args.length === 1 && args[0].startsWith("--commit=") ? args[0].slice("--commit=".length) : undefined
    await assertProductionTarget({ expectedCommit })
    console.log("Verified the live Production commit, approved Neon branch, and booking and handoff schema.")
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Production target check failed.")
    process.exitCode = 1
  }
}
