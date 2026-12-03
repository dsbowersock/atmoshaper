# Supporter sponsorship initial enrollment

This branch implements [issue #154](https://github.com/dsbowersock/atmoshaper/issues/154) under the [web practice specification](https://github.com/dsbowersock/atmoshaper/issues/138).

## Enrollment and access

- An Owner can sponsor a Therapist while sending a practice invitation. A current Owner or explicitly delegated sponsorship billing administrator can also attach an offer to a pending Therapist invitation or offer cover to an enrolled Therapist.
- A matching verified account consents to the practice role through the invitation. The same practitioner separately accepts sponsorship under their own account. The funding claim selects one offer across practices and detects a self-paid membership or reserved Checkout.
- The practice payer must hold current billing authority, explicitly authorize the displayed amount and cadence, and accept the current billing terms. Before new Checkout the server checks Stripe's expanded recurring business-use Price against the frozen USD amount, cadence, tax behavior, and catalog identity.
- Each offer has its own platform Stripe Customer and stable dispatch keys. The Checkout payload carries the sponsorship purpose and offer reference. Appointment merchant connections, saved appointment payment terms, personal Customers and other product payers use their existing paths.
- The signed billing webhook retrieves the original invoice and subscription from the platform Stripe account. A matching first successful payment activates coverage and the invited role in one database transaction. Both the new and existing Therapist enrollment paths use the standard Supporter feature keys.
- A failed first payment records a payer-only recovery state and hosted invoice link. The practitioner sees the practice sponsor and, after payment, the coverage dates. Other administrators see a pending confirmation status. The payer's signed-in practice billing page provides recovery details. Stripe's configurable billing email behavior requires separate provider verification.
- An ambiguous dispatch keeps its original identifiers. A provider-confirmed expired Checkout with no subscription can release the local claim. A pending payment or a provider identity mismatch keeps the claim for reconciliation.

## Test seams

Use the invitation actions and funding claim for role consent and duplicate payer protection. Use the sponsored Checkout entry point and hosted invoice lookup for legal consent, payer identity, and privacy. Use signed billing ingress and the settlement service for first-invoice validation and replay. Check coverage through the regular feature entitlement and background-access surfaces. Run the ordinary self-paid billing and appointment merchant suites alongside the sponsorship checks.

## Migration and release boundary

The additive source migration is `20261201032000_supporter_sponsorship`. It adds a default-false marker to practice invitations, a member-scoped billing grant, immutable recurring purchase terms and separate payer/beneficiary fields, and one funding claim per practitioner. Partial unique indexes limit each practice to one open offer per invitation or member. Existing invitation records retain standard acceptance.

After authorization, exercise that exact migration on a disposable PostgreSQL image with existing practice and billing fixtures. Verify legacy records, ordinary invitation acceptance, two concurrent funding claims, winning invitation activation, and restriction of payout records to the practice payer. Apply to deployed environments only through the separately authorized release.

Enrollment is off by default. Before setting `ATMOSHAPER_SUPPORTER_SPONSORSHIP_ENABLED=1`, complete the payer lifecycle in [#155](https://github.com/dsbowersock/atmoshaper/issues/155), approve use of the existing business classification for a practice payer, and verify restricted-key access to the necessary invoice and subscription reads. Verify the two exact added invoice events, `invoice.payment_succeeded` and `invoice.payment_failed`, alongside the pinned membership and commerce events through the signed endpoint. Keep the first-payment route available to settle sessions already opened during any enrollment pause.

The provider sandbox journey should cover a declined card or failed first invoice, recovery by the authorized payer, a paid first invoice arriving before other Stripe events, duplicate delivery, a previously opened self-paid Checkout, and continuing access to each appointment's recorded merchant. Confirm the hosted invoice link and provider email routing on the practice payer's customer. This branch uses synthetic provider evidence. [Stripe Checkout session parameters](https://docs.stripe.com/api/checkout/sessions/create) · [Stripe subscription webhook behavior](https://docs.stripe.com/billing/subscriptions/webhooks)
