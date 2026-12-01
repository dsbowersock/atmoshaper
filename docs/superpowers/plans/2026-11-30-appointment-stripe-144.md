# Stripe Checkout for confirmed appointments

[Issue #144](https://github.com/dsbowersock/atmoshaper/issues/144) · [Web practice specification](https://github.com/dsbowersock/atmoshaper/issues/138)

## Owner and buyer flow

- The selected practice Owner opens Stripe payments from Calendar. Guided setup creates an Accounts v2 merchant with the full Dashboard and Stripe-managed fees, losses and identity collection. Compatible existing US Standard accounts connect through Stripe's documented OAuth flow. Each callback claims one short-lived state under the current Owner's authority before consuming the code. A matching Stripe authorization denial can release an unclaimed setup so the Owner can select guided setup. An exchange with an ambiguous outcome remains reserved for reconciliation.
- Stripe supplies the public business name and default statement descriptor for both account paths. The practice Owner explicitly confirms those terms for the exact connected account. A signed-in client can review their confirmed appointment's full saved USD price, verified Stripe seller, and statement descriptor. A change in the account, seller terms, or current confirming Owner requires verification before another Checkout. The server refreshes Stripe's public seller and readiness before reserving dispatch.
- The payment record freezes total, currency, Stripe mode and merchant before dispatch. The attempt stores the buyer-facing seller and descriptor. Stripe Checkout creates a direct charge in that account without an application fee. The Checkout item and metadata carry a generic description and an opaque operation reference. A paid receipt uses the successful attempt's saved public terms.
- A proposed change of charging business blocks new online collection. A Checkout preparation has no authority to call Stripe. After refreshing the authority and seller under the source practice and appointment locks, the app commits a dispatch claim before it contacts Stripe. Cancellation and a confirmed change of charging business block while a claimed Checkout is unresolved and void any preparation that never reached Stripe. A proposal alone still permits recovery using the claimed Checkout's original key while the booked business and verified seller are current. Confirmed receipts and other terminal attempts do not block either operation. Calendar handoffs work before the payment tables are installed. The guard continues to cover issued sessions when Stripe creation is disabled.
- The Connect destination verifies the exact raw payload's signature using its own signing secret. A signed signal or an authenticated matching return prompts a connected-account Checkout and PaymentIntent read. A paid receipt requires a matching session, amount, currency and succeeded intent. Pending, failed, expired and repeated deliveries preserve one durable receipt. Definitively failed or expired attempts permit a new session. A lost create response can reuse its original Stripe key for up to 23 hours and then requires reconciliation.
- This slice covers full payment after confirmation. Reception collection, card-to-reserve, booking holds, destination reassignment, refunds and Square have their own work items.

## Configuration and release gates

The application uses the following settings for this separate ingress and provider client. Preserve the existing membership endpoint and settings.

| Setting | Purpose |
| --- | --- |
| `ATMO_APPOINTMENT_STRIPE_ENABLED` | Exact `1` enables new enrollment and Checkout. The default is off. |
| `ATMO_APPOINTMENT_STRIPE_MODE` | Explicit `test` or `live`, matching the API key and received Stripe objects. |
| `ATMO_APPOINTMENT_STRIPE_SECRET_KEY` | Server-side Stripe Connect platform key in the selected mode. |
| `ATMO_APPOINTMENT_STRIPE_WEBHOOK_SECRET` | Dedicated signing secret for connected-account Checkout snapshots. Keep available to confirm issued sessions when creation is disabled. |
| `ATMO_APPOINTMENT_STRIPE_ORIGIN` | Approved HTTPS application origin for hosted returns. |
| `ATMO_APPOINTMENT_STRIPE_CONNECT_CLIENT_ID` | Enables the existing Standard account path with the registered `/calendar/stripe-payments/callback` URL. |

The Connect snapshot destination is `/api/appointments/stripe/webhook` for completed, async succeeded, async failed and expired Checkout sessions. Apply the appointment payment migrations through the dispatch-claim migration before enabling creation. That migration treats earlier active attempts as claimed because the earlier application may have sent them to Stripe. Release review must verify destination signatures, loss and fee responsibilities, account eligibility, the public seller identity for each account kind, an existing-account OAuth connection, and direct funds routing in the separately authorized processor sandbox. The contractor-business pilot requires independent approval.

## Local receipt

Run `node --test tests/stripe-appointment-checkout.test.mjs tests/stripe-appointment-ingress.test.mjs tests/practice-departure.test.mjs` for synthetic direct-charge and seller scope, amount and intent matching, Connect signatures and delivery retries, OAuth denial and lost-response protection, terminal failure and expiry, out-of-order completion, duplicate paid events, and the departure checks.

[Stripe Accounts v2](https://docs.stripe.com/api/v2/core/accounts/create) · [Accounts v1 projection](https://docs.stripe.com/connect/accounts-v2) · [Statement descriptors](https://docs.stripe.com/get-started/account/statement-descriptors) · [Hosted account links](https://docs.stripe.com/api/v2/core/account-links/create) · [Standard OAuth](https://docs.stripe.com/connect/oauth-reference) · [Stripe direct charges with Checkout](https://docs.stripe.com/connect/direct-charges?platform=web&ui=stripe-hosted) · [Connect webhook scope](https://docs.stripe.com/connect/webhooks)
