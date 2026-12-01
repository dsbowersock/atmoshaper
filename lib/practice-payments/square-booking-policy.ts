import "server-only"

import { createHash } from "node:crypto"
import type { PracticeSquareMerchant } from "@prisma/client"
import { cardReservePolicy } from "./booking-card-reserve"
import { FULL_PREPAYMENT_POLICY } from "./booking-prepayment"
import { paymentPolicyKey } from "./domain"
import type { SquareConfig } from "./square-appointment-provider"

type SquareBookingMerchant = Pick<PracticeSquareMerchant, "id" | "applicationId" | "mode" | "merchantId" | "locationId"
  | "locationName" | "sellerName">
type ReserveTerms = Parameters<typeof cardReservePolicy>[0]

/** Bind the seller, its location, and the app whose grant can read the original payment. */
export function squareBookingSellerKey(merchant: SquareBookingMerchant) {
  if (!merchant.merchantId || !merchant.locationId || !merchant.sellerName || !merchant.locationName) return null
  return createHash("sha256").update(JSON.stringify([merchant.id, merchant.applicationId, merchant.mode,
    merchant.merchantId, merchant.locationId, merchant.sellerName, merchant.locationName])).digest("hex")
}

export function squarePractitionerPolicyKey(merchant: SquareBookingMerchant, terms?: ReserveTerms) {
  const sellerKey = squareBookingSellerKey(merchant)
  const policy = terms && cardReservePolicy(terms)
  if (!sellerKey || (terms && !policy)) return null
  return createHash("sha256").update(JSON.stringify([sellerKey, policy ? paymentPolicyKey(policy) : FULL_PREPAYMENT_POLICY])).digest("hex")
}

/** A previously authorized seller remains usable for ordinary Checkout after a scope expansion. */
export function squareBookingRouteReady(merchant: PracticeSquareMerchant, config: SquareConfig | null, card: boolean) {
  return Boolean(config?.enabled && merchant.applicationId === config.applicationId && merchant.mode === config.mode
    && merchant.collectionEnabled && !merchant.revokedAt && merchant.confirmedById && squareBookingSellerKey(merchant)
    && (!card || (config.cardReserveEnabled && merchant.cardReserveAuthorized)))
}
