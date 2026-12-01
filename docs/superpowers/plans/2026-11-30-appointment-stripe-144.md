# Stripe Checkout for confirmed appointments

[Issue #144](https://github.com/dsbowersock/atmoshaper/issues/144) · [Web practice specification](https://github.com/dsbowersock/atmoshaper/issues/138)

## Owner and buyer flow

- The selected practice Owner opens Stripe payments from Calendar. Guided setup creates an Accounts v2 merchant with the full Dashboard and Stripe-managed fees, losses and identity collection. Compatible existing US Standard accounts connect through Stripe's documented OAuth flow. Each callback claims one short-lived state under the current Owner's authority before consuming the code. The practice keeps its first verified Stripe connection.
- A signed-in client can review payment for their confirmed appointment. The screen displays the appointment's recorded charging business and full saved USD price. The action checks the same appointment, client, business, consent and current verified merchant again before creating or resuming Checkout. A proposed change of charging business blocks new online collection. Guest bookings and pay at the appointment remain available.
- The payment record freezes total, currency, Stripe mode and merchant before dispatch. Stripe Checkout creates a direct charge in that account without an application fee. The Checkout item and metadata carry a generic description and an opaque operation reference.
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

The Connect snapshot destination is `/api/appointments/stripe/webhook` for completed, async succeeded, async failed and expired Checkout sessions. Apply the additive migration before enabling creation. Release review must verify destination signatures, loss and fee responsibilities, account eligibility, an existing-account OAuth connection, and direct funds routing in the separately authorized processor sandbox. The contractor-business pilot requires independent approval.

## Local receipt

Run `node --test tests/stripe-appointment-checkout.test.mjs tests/stripe-appointment-ingress.test.mjs` for synthetic direct-charge scope, amount and intent matching, Connect signature and delivery retry, OAuth lost-response replay protection, terminal failure and expiry, out-of-order completion, and duplicate paid events.

[Stripe Accounts v2](https://docs.stripe.com/api/v2/core/accounts/create) · [Hosted account links](https://docs.stripe.com/api/v2/core/account-links/create) · [Standard OAuth](https://docs.stripe.com/connect/oauth-reference) · [Stripe direct charges with Checkout](https://docs.stripe.com/connect/direct-charges?platform=web&ui=stripe-hosted) · [Connect webhook scope](https://docs.stripe.com/connect/webhooks)
