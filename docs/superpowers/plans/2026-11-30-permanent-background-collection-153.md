# Permanent background collection, issue #153

The web Clock and Chimer background cart can present a one-time collection once
the operator approves the price and eligible premium backgrounds. The collection
requires the existing U.S. background purchasing, legal, Stripe Tax, webhook,
and reconciliation readiness controls. New collection purchases default off.

## Checkout and source lifecycle

1. Provide the approved USD amount in cents and the comma-separated stable
   premium background IDs with `BACKGROUND_COLLECTION_PRICE_CENTS` and
   `BACKGROUND_COLLECTION_BACKGROUND_IDS`. An empty, duplicate, disabled, free,
   or unknown entry makes the whole offer unavailable. Enable the offer with
   `BACKGROUND_COLLECTION_PURCHASING_ENABLED=true` after release approval.
2. Let a verified account open the collection review to see every included
   background, the subtotal, and the terms before accepting. Send the reviewed
   revision with consent. Reject a stale revision before reserving or opening
   Checkout. Existing cart items can be reviewed separately.
3. Freeze the displayed scope and price as one order line before Stripe Checkout.
   Bind its revision to the Stripe line. Verify a signed event and retrieve the
   Stripe Session, payment, and tax evidence. Grant the frozen scope by activating
   that order line once. Later releases and offer changes leave existing grants
   intact.
4. Apply tracked refunds and payment disputes to the exact collection line.
   Each background remains usable when another purchase, credit redemption,
   collection, or active entitlement supplies access. The account checkout
   return confirms the buyer's own order source.

## Verification and release

Use synthetic accounts and Stripe-shaped local evidence for stale offers, signed
payment, duplicate events, added catalog entries, and source-specific reversals.
Use the Clock browser fixture for the reviewed scope, price, and consent. Check
the additive Prisma migration and exact batch integration before publication.
The price, eligible list, deployment, migration rollout, and payment-provider
activation require the owner's separate release decisions.
