# Stripe card reservations and no-show fees

[Acceptance issue #165](https://github.com/dsbowersock/atmoshaper/issues/165) · [Private pilot verification plan](../superpowers/plans/2026-12-01-private-appointment-pilot-158.md)

## Hosted Stripe sandbox

The read-only preflight matched the exact Vercel-managed Free Neon project and its sole root branch to the isolated runtime. The synthetic Stripe Connect seller had active cards and payouts, a public seller name and statement descriptor confirmed by the synthetic Owner, and collection enabled. The dedicated sandbox webhook was enabled with the setup-session and fee events. A signed-in browser verified that the Owner could view the card-reserve setting and the buyer could access booking. Hosted card setup and fee outcomes are pending.

## Local simulation

The six new Stripe cases ran with the actual booking, fee and signed ingress handlers against simulated database and Stripe API boundaries. The focused run passed 59 tests, with zero failures and zero skips. Changed-file ESLint and the staged diff check passed.

| Case | Observed outcome |
| --- | --- |
| Card setup before approval or Stripe verification | Manual approval and a still-active hold were required. An open setup, a declined setup or one requiring verification left the appointment unconfirmed. An untouched open setup followed by signed expiry released the hold. |
| Stale seller terms and repeated setup | The old descriptor was rejected before a Stripe customer or consent claim was created. Submitting the current seller terms and reopening returned the same setup URL with one customer, one setup session, and no payment. |
| Missing or revoked consent and ungranted staff | Each failed both the charge and waiver calls. The attempt created zero fee operations and issued zero Stripe payment requests. |
| Charge, ambiguous response and retry | The first response was lost after one simulated charge. The app retained the reserved operation. Waiver was blocked pending reconciliation. The retry used the same Stripe account, consent customer, card reference, terms amount and idempotency key. A further repeat left one paid operation and one charge. |
| Simultaneous charge and waiver | The first decision committed under the appointment lock. Charge first left one paid operation and one processor charge. Waiver first left one waived operation and zero processor requests. |
| Processor decline and merchant waiver | A Stripe card decline left one original intent requiring recovery and no paid receipt. In separate waiver cases, Stripe cancellation was verified on the original intent before the waiver was recorded. |

The local card-setup flow persists the customer, Checkout session, SetupIntent and payment-method references alongside the seller and consent evidence. Stripe's expanded card result is read only to verify setup. Source inspection and local simulations cover this storage boundary. Hosted readback of a successful card setup is pending.
