# Stripe card reservations and no-show fees

[Acceptance issue #165](https://github.com/dsbowersock/atmoshaper/issues/165) · [Private pilot verification plan](../superpowers/plans/2026-12-01-private-appointment-pilot-158.md)

## Hosted Stripe sandbox

Manual acceptance and waiver used hosted revision `954b7e57`. The later automatic reservation and fee, duplicate setup, stale terms and abandoned-session checks used `0216a591`. Preflight matched the Vercel-managed Free Neon project and its sole root branch to the isolated runtime. The synthetic Stripe Connect seller had active cards and payouts, a public seller name and statement descriptor confirmed by the synthetic Owner, and collection enabled. The dedicated sandbox webhook was enabled with the setup-session and fee events.

| Case | Observed outcome |
| --- | --- |
| Manual approval and card setup | The Owner enabled card to reserve. The synthetic buyer saw the approval gate before the Owner approved the request. Approval opened the setup hold and kept the appointment pending. The buyer reviewed the original seller and descriptor, $0 due, and the $0.65 fee cap before opening one Stripe Setup Session. The official Stripe sandbox success card was submitted once and returned to app sign-in. Independent readback found the completed Setup Session, a matching successful off-session SetupIntent, and no pending deliveries for the Stripe completion event. The appointment and hold were confirmed with the original seller, consent and saved-card references. There were zero PaymentIntents or charges for the reservation. |
| Authorized waiver | The isolated synthetic appointment's start and matching original timing were moved to just after card verification to exercise the elapsed no-show path. The hosted Owner recorded the no-show and then separately waived the original $0.65 fee. Readback found one waived fee operation and zero Stripe PaymentIntents or paid charges for this reservation. |
| Automatic acceptance and duplicate setup | The buyer started a new reservation after the short-window booking limit elapsed. Automatic acceptance opened the hold and left the appointment pending. The buyer saw the same seller and $0 setup terms. Reopening returned the original single Stripe Setup Session, with zero PaymentIntents. The browser approval check initially denied Save as a possible duplicate. Readback verified the session was untouched. The user authorized and submitted one manual Save on that exact session. Stripe verified the matching off-session SetupIntent and the completion event had no pending deliveries. The appointment and hold confirmed with the original consent and saved-card reference, with zero PaymentIntents or charges. |
| Staff authorization and separate no-show charge | The isolated synthetic appointment's start and matching original timing were moved to just after card verification. The hosted Owner recorded a no-show, which left zero payment attempts. Reception staff with no fee grant could view the appointment but had neither Charge nor Waive controls. The Owner separately reviewed and charged the $0.65 fee. Readback found one paid fee operation and one captured sandbox charge under the original seller, customer and saved-card reference, matching the approved amount and operation. |
| Stale booking terms | Submission of the previous $0.64 fee terms while the published cap was $0.65 returned the selection-unavailable notice. The original synthetic calendar slot had no new appointment. |
| Abandonment and expiry | The original signed-in cancel return exposed the resumable setup on a separate appointment. The pilot then requested expiry of that exact untouched test session through Stripe. A signed expiry event had no pending deliveries. The app released the hold, canceled the pending appointment and discarded its resource reservations. There was no saved card, fee operation or Stripe PaymentIntent. |

The original synthetic Stripe booking mode and approval setting were restored and read back after creating the two later holds. Setup decline, verification required, and fee decline are covered by the simulations below. The hosted browser used successful test cards for setup.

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

The card-setup flow persists the customer, Checkout session, SetupIntent and payment-method references alongside the seller and consent evidence. Stripe's expanded card result is read only to verify setup. Both sandbox cases confirmed that the application kept the expected references and consent evidence and exposed no raw card fields in the consent record.
