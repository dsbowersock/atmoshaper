import "server-only"

import { createHash } from "node:crypto"
import { cardReservePolicy } from "./booking-card-reserve"
import { paymentPolicyKey } from "./domain"

/** The routed seller's agreement applies to one merchant, policy and accepted set of fee terms. */
export function practitionerCardReserveKey(
  merchant: { id: string; accountId: string | null; sellerIdentityKey: string | null; livemode: boolean },
  terms: { feeCents: number | null; cancelHours: number | null; graceMinutes: number | null },
) {
  const policy = cardReservePolicy(terms)
  return policy && merchant.accountId && merchant.sellerIdentityKey
    ? createHash("sha256").update(JSON.stringify([merchant.id, merchant.accountId, merchant.livemode,
      merchant.sellerIdentityKey, paymentPolicyKey(policy)])).digest("hex")
    : null
}
