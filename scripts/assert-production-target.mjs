import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { neon } from "@neondatabase/serverless"
import { productionTargetAttestationPath } from "../lib/production-target-attestation.mjs"
import { requireDirectProductionMigrationUrl } from "./assert-production-migrations-current.mjs"
import { parseProductionDatabaseTarget, productionDatabaseTargetPrefix } from "./production-database-target.mjs"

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
          SELECT 1 FROM pg_catalog.pg_attribute
          WHERE attrelid = to_regclass('public."PracticeFixedLocation"')
            AND attname = 'bookingSlug' AND NOT attisdropped
        )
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
  const runtimeSecret = required(env, "ATMO_PRODUCTION_TARGET_CHECK_SECRET")
  const neonOrganization = required(env, "ATMO_PRODUCTION_NEON_ORG_ID")
  const neonProject = required(env, "ATMO_PRODUCTION_NEON_PROJECT_ID")
  const neonBranch = required(env, "ATMO_PRODUCTION_NEON_BRANCH_ID")
  const neonKey = required(env, "NEON_API_KEY")
  const directUrl = requireDirectProductionMigrationUrl(env)
  const target = parseProductionDatabaseTarget(env.DATABASE_URL, directUrl)

  const aliasUrl = new URL(`https://api.vercel.com/v4/aliases/${productionHost}`)
  aliasUrl.search = new URLSearchParams({ teamId, projectId }).toString()
  const readAlias = () => readProvider(aliasUrl, vercelToken, "Vercel alias", fetchImpl)
  const alias = (await readAlias()).data
  if (alias?.alias !== productionHost || alias.projectId !== projectId || alias.redirect
    || !/^dpl_[a-zA-Z0-9]+$/.test(alias.deploymentId ?? "")) {
    throw new Error("Could not resolve the live AtmoShaper alias to a deployment in the approved Vercel project.")
  }
  const deploymentUrl = new URL(`https://api.vercel.com/v13/deployments/${alias.deploymentId}`)
  deploymentUrl.search = new URLSearchParams({ teamId, withGitRepoInfo: "true" }).toString()
  const deploymentResponse = await readProvider(deploymentUrl, vercelToken, "Vercel", fetchImpl)
  if (!deploymentResponse.data) throw new Error(`Vercel deployment lookup failed (HTTP ${deploymentResponse.status}).`)
  const deployment = deploymentResponse.data
  // For Git-integrated builds, Vercel can return source identity in GitHub metadata.
  const fromRepository = deployment.source === "git" && deployment.meta?.githubOrg === "dsbowersock"
    && deployment.meta?.githubRepo === "atmoshaper"
  const sha = deployment.gitSource?.sha ?? (fromRepository ? deployment.meta.githubCommitSha : null)
  const ref = deployment.gitSource?.ref ?? (fromRepository ? deployment.meta.githubCommitRef : null)
  if ((deployment.projectId ?? deployment.project?.id) !== projectId || deployment.target !== "production"
    || deployment.readyState !== "READY" || sha !== expectedCommit || ref !== "main"
    || deployment.id !== alias.deploymentId) {
    throw new Error("The live AtmoShaper alias does not select the intended ready Production commit from main.")
  }

  const eventsUrl = new URL(`https://api.vercel.com/v3/deployments/${deployment.id}/events`)
  eventsUrl.search = new URLSearchParams({ teamId, builds: "1", direction: "forward", limit: "1000" }).toString()
  const eventsResponse = await readProvider(eventsUrl, vercelToken, "Vercel build", fetchImpl)
  if (!Array.isArray(eventsResponse.data)) throw new Error("Could not read database target evidence for the live Vercel deployment.")
  const records = eventsResponse.data.flatMap((event) => {
    const text = event?.text ?? event?.payload?.text
    return typeof text === "string" && text.trim().startsWith(productionDatabaseTargetPrefix) ? [text.trim()] : []
  })
  if (records.length === 0) {
    throw new Error("The live Vercel build has no database target evidence. Verify a build that records its database target.")
  }
  if (records.some((line) => line !== productionDatabaseTargetPrefix + target.fingerprint)) {
    throw new Error("The supplied database does not match the live Vercel build's database target.")
  }

  let runtimeStatus
  try {
    const runtime = await fetchImpl(new URL(productionTargetAttestationPath, `https://${productionHost}`), {
      headers: {
        Authorization: `Bearer ${runtimeSecret}`,
        "x-atmoshaper-deployment": deployment.id,
        "x-atmoshaper-database-target": target.fingerprint,
      },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    })
    runtimeStatus = runtime.status
  } catch {
    throw new Error("Could not reach the live Production target verifier.")
  }
  if (runtimeStatus !== 204) {
    throw new Error(`The running deployment did not confirm its database target (HTTP ${runtimeStatus}). Check the verifier credential and runtime connection.`)
  }

  const projectUrl = new URL(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(neonProject)}`)
  const projectResponse = await readProvider(projectUrl, neonKey, "Neon project", fetchImpl)
  const project = projectResponse.data?.project
  if (project?.id !== neonProject || project.org_id !== neonOrganization) {
    throw new Error("Could not confirm the Neon project in the approved Vercel-managed organization.")
  }
  const endpointUrl = new URL(`${projectUrl.href}/endpoints/${target.endpointId}`)
  const endpointResponse = await readProvider(endpointUrl, neonKey, "Neon endpoint", fetchImpl)
  const endpoint = endpointResponse.data?.endpoint
  if (endpoint?.id !== target.endpointId || endpoint.host !== target.host || endpoint.project_id !== neonProject
    || endpoint.branch_id !== neonBranch || endpoint.type !== "read_write") {
    throw new Error("Could not confirm the Neon endpoint on the approved Production project and branch.")
  }

  let schema
  try {
    schema = await readSchema(directUrl)
  } catch {
    throw new Error("Production schema could not be checked. Verify the direct read-only database access.")
  }
  if (schema?.database !== target.database || schema.ready !== true) {
    throw new Error("The connected database does not have the expected booking and handoff schema.")
  }
  const currentAlias = (await readAlias()).data
  if (currentAlias?.deploymentId !== deployment.id || currentAlias.projectId !== projectId || currentAlias.redirect) {
    throw new Error("The live AtmoShaper alias changed during the check. Verify the new target before writing.")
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
