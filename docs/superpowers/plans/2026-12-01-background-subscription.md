# Background-only subscription implementation

[Issue #152](https://github.com/dsbowersock/atmoshaper/issues/152) implements the background-only offer in [the web-practice specification](https://github.com/dsbowersock/atmoshaper/issues/138).

## Account and access

1. Start purchase and management in signed-in Account → Orders and invoices. Checkout requires verified email and the current billing and refund acceptance. An account with active premium coverage sees the inclusion notice. A standalone subscriber with an open billing relationship manages it in the dedicated Customer Portal.
2. The canonical premium feature grants every enabled premium background, including future catalog additions. Background-only coverage has its own source and finite paid-through period. Existing Supporter coverage, temporary access, per-item ownership, and collection ownership have independent records and retain their own rules.
3. Create the dedicated Stripe Customer before creating Checkout. Reuse an open Checkout Session and derive a stable create key from the latest terminal Session. Check for any nonterminal subscription on that customer before returning or creating a payable session. Delayed application reconciliation prompts the account owner to wait or manage billing.
4. Route signed Checkout completion and subscription lifecycle events to the existing membership receipt, ordering and reconciliation service through the product-specific Stripe customer and Price binding. Use the provider's current subscription state when reconciling. Cancellation scheduled through the paid period preserves that period. A nonactive or expired standalone subscription stops granting premium access. Verified recovery restores the grant.

## Remaining release decisions

Confirm the recurring price, interval, currency, tax classification, release catalog and required legal review before publishing an offer. The source defaults leave background subscription enrollment closed. The subscription Product must carry purpose metadata for the background-only offer. The dedicated Portal must enable invoices, payment-method recovery and cancellation at period end while disabling plan changes. Background and Supporter customers have separate Portal scopes.

Verify a signed-in synthetic browser journey and separate processor sandbox acceptance covering amount display, tax, concurrent Checkout, cancellation, failed renewal and verified recovery. Use the existing signed webhook endpoint and event list. The source migration is 20261201031000_background_subscription. Apply it only through the approved deployment lifecycle.
