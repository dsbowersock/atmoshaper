import { createHash, timingSafeEqual } from "node:crypto"
import { parseProductionRuntimeTarget } from "../scripts/production-database-target.mjs"

export const productionTargetAttestationPath = "/api/operations/production-target"

function equal(left, right) {
  const hash = (value) => createHash("sha256").update(value).digest()
  return timingSafeEqual(hash(left), hash(right))
}

/** Compare the running deployment and configured Prisma URL. The operator performs the direct catalog probe separately. */
export function attestProductionRuntimeTarget(headers, env = process.env) {
  const secret = env.ATMO_PRODUCTION_TARGET_CHECK_SECRET?.trim()
  if (env.VERCEL_ENV !== "production" || !secret) return 404
  if (!equal(headers.get("authorization") ?? "", `Bearer ${secret}`)) return 401

  const expectedDeployment = headers.get("x-atmoshaper-deployment")
  if (!expectedDeployment || expectedDeployment !== env.VERCEL_DEPLOYMENT_ID) return 409
  try {
    const { fingerprint } = parseProductionRuntimeTarget(env.DATABASE_URL)
    return equal(headers.get("x-atmoshaper-database-target") ?? "", fingerprint) ? 204 : 409
  } catch {
    return 409
  }
}
