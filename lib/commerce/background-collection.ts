import { createHash } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { backgroundRegistry } from "../../components/backgrounds/backgroundRegistry.ts"
import { getBackgroundCommercePurchaseReadiness } from "./catalog.ts"
import {
  BACKGROUND_COLLECTION_MAX_PRICE_CENTS,
  COMMERCE_CURRENCY,
  COMMERCE_PRODUCT_BACKGROUND_COLLECTION,
} from "./constants.js"

export type BackgroundCollectionOffer = {
  revision: string
  unitAmount: number
  currency: typeof COMMERCE_CURRENCY
  backgrounds: Array<{ id: string; label: string }>
}

/** Scope permanent collection access to the exact owner and active source. */
export function activeBackgroundCollections(userId: string) {
  return {
    userId,
    productType: COMMERCE_PRODUCT_BACKGROUND_COLLECTION,
    collectionAccessStatus: "ACTIVE",
  } as const satisfies Prisma.CommerceOrderItemWhereInput
}

/**
 * Requires an explicit operator-approved allowlist and price. A typo, retired
 * background or free background disables the entire offer until corrected.
 */
export function getBackgroundCollectionOffer(
  env: NodeJS.ProcessEnv = process.env,
): BackgroundCollectionOffer | null {
  if (env.BACKGROUND_COLLECTION_PURCHASING_ENABLED !== "true"
    || !getBackgroundCommercePurchaseReadiness(env).ready) return null

  const rawAmount = env.BACKGROUND_COLLECTION_PRICE_CENTS?.trim() ?? ""
  const unitAmount = Number(rawAmount)
  if (!/^\d+$/.test(rawAmount) || !Number.isInteger(unitAmount)
    || unitAmount < 50 || unitAmount > BACKGROUND_COLLECTION_MAX_PRICE_CENTS) return null

  const ids = (env.BACKGROUND_COLLECTION_BACKGROUND_IDS ?? "").split(",").map((id) => id.trim())
  const distinctIds = new Set(ids)
  const backgrounds = backgroundRegistry
    .filter((entry) => entry.enabled && entry.requiresSubscription && distinctIds.has(entry.id))
    .map(({ id, label }) => ({ id, label }))
  if (backgrounds.length !== ids.length) return null

  backgrounds.sort((a, b) => a.id.localeCompare(b.id, "en"))
  const disclosure = { unitAmount, currency: COMMERCE_CURRENCY, backgrounds } as const
  const revision = createHash("sha256").update(JSON.stringify(disclosure)).digest("hex")
  return { revision, ...disclosure }
}
