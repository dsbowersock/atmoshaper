import { fingerprintPostgresTargetIdentities, parsePostgresTargetIdentity } from "./postgres-target-identity.mjs"

export const productionDatabaseTargetPrefix = "Production database target v1: "

function parseCanonicalTarget(url, options) {
  const identity = parsePostgresTargetIdentity(url, options)
  // Prisma uses the path as the database name and can retain extra separators.
  if (!/^\/[^/]+$/.test(new URL(url.trim()).pathname)) {
    throw new Error("Production database target requires one canonical database name in the connection URL.")
  }
  return identity
}

/** Identify the runtime database independently of its connection role and credentials. */
export function parseProductionRuntimeTarget(runtimeUrl) {
  const runtime = parseCanonicalTarget(runtimeUrl, { label: "Production runtime database" })
  const pooler = runtime.host.match(/^(ep-[a-z0-9-]+)-pooler(\..+\.neon\.tech)$/)
  if (!pooler || runtime.port !== "5432") {
    throw new Error("Production runtime database requires a pooled Neon connection.")
  }
  const [, endpointId, suffix] = pooler
  const host = endpointId + suffix
  const { database } = runtime
  const fingerprint = fingerprintPostgresTargetIdentities([{ host, database }], "atmoshaper-production-deployment-database")
  return { endpointId, host, database, fingerprint }
}

/** Bind both URLs to one compute and database while allowing separate connection roles. */
export function parseProductionDatabaseTarget(runtimeUrl, directUrl) {
  const runtime = parseProductionRuntimeTarget(runtimeUrl)
  const direct = parseCanonicalTarget(directUrl, { label: "Production maintenance database", requireDirectNeon: true })
  if (runtime.host !== direct.host || runtime.database !== direct.database || direct.port !== "5432") {
    throw new Error("Production runtime and maintenance URLs must select the same Neon database using pooled and direct hosts.")
  }
  return runtime
}
