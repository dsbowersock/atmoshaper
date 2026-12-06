import { fingerprintPostgresTargetIdentities, parsePostgresTargetIdentity } from "./postgres-target-identity.mjs"

export const productionDatabaseTargetPrefix = "Production database target v1: "

/** Bind both URLs to one compute and database without using role names or credentials in the evidence. */
export function parseProductionDatabaseTarget(runtimeUrl, directUrl) {
  const direct = parsePostgresTargetIdentity(directUrl, { label: "Production maintenance database", requireDirectNeon: true })
  const runtime = parsePostgresTargetIdentity(runtimeUrl, { label: "Production runtime database" })
  const endpointId = direct.host.match(/^(ep-[a-z0-9-]+)\./)?.[1]
  const pooledHost = direct.host.replace(/^([^.]+)\./, "$1-pooler.")
  // The driver does not normalize extra path separators the way the identity parser does.
  const canonicalPath = /^\/[^/]+$/
  if (![runtimeUrl, directUrl].every((url) => canonicalPath.test(new URL(url.trim()).pathname))
    || !endpointId || runtime.host !== pooledHost || runtime.database !== direct.database
    || runtime.port !== "5432" || direct.port !== "5432") {
    throw new Error("Production runtime and maintenance URLs must select the same Neon database using pooled and direct hosts.")
  }
  const { host, database } = direct
  const fingerprint = fingerprintPostgresTargetIdentities([{ host, database }], "atmoshaper-production-deployment-database")
  return { endpointId, host, database, fingerprint }
}
