# Square appointment checkout (#148)

Base is the #138 integration checkpoint `bb6f8ce1`. #145 supplies the
appointment merchant and reception permission rules. #149 owns Square
booking prepayment, card reservation and reviewed fees.

1. Use seller-authorized Square OAuth under a current workspace Owner, with
   an expiring one-shot claim and dedicated encrypted credentials. Verify the
   application's scopes, active USD location ownership and credit card
   capability before the owner can confirm the intended location.
2. Capture the seller route when booking. Apply the current owner or
   merchant-specific reception grant and preserve prior appointments when
   a connection is paused or unavailable. Show the recorded seller and amount.
3. Under booking and appointment locks, commit one operation before creating a
   Square-hosted payment link. Put only an opaque UUID, neutral item name,
   location and money in the Square order. A lost create response leaves the
   operation waiting for reconciliation and blocks replacement.
4. Verify the Square signature against the exact configured webhook URL and
   original body. Use the seller's grant for separate provider reads of the
   order and payment. Persist one receipt only for the original operation,
   seller, location, completed payment, currency and amount.
5. Test the provider contract and route behavior with synthetic fixtures.
   Validate Prisma with isolated dependencies. Actual Square seller setup,
   provider sandbox operations and enabling production require separate approval.

Provider references include [OAuth](https://developer.squareup.com/docs/oauth-api/overview),
[token status](https://developer.squareup.com/reference/square/o-auth-api/retrieve-token-status),
[locations](https://developer.squareup.com/reference/square/locations-api/list-locations),
[Checkout](https://developer.squareup.com/reference/square/checkout-api/create-payment-link),
[GetPayment](https://developer.squareup.com/reference/square/payments-api/get-payment),
and [webhook signatures](https://developer.squareup.com/docs/webhooks/step3validate).

## Runtime boundaries

The Square credentials use the separate ATMO_APPOINTMENT_SQUARE environment
namespace. Set the MODE to sandbox or production, and supply APPLICATION_ID,
APPLICATION_SECRET, ENCRYPTION_KEY, WEBHOOK_SIGNATURE_KEY and ORIGIN in the
server environment. Use a dedicated high-entropy encryption key. Register the
OAuth callback at /calendar/square-payments/callback and the exact webhook URL
at /api/appointments/square/webhook, both on that origin. Subscribe to
payment.created, payment.updated and oauth.authorization.revoked. A configured
endpoint can still verify existing receipts when ENABLED is unset. New setup
and Checkout require ENABLED=1.

Location verification and the choice to route future practice bookings are
separate owner actions. Existing appointments retain their recorded collecting
business. A later pause or revocation blocks new opens and retains settled
receipts. A request that may have reached Square keeps its original attempt
even when the link reply goes missing. A signed event can recover settlement
using the order reference. Replacement checkout is blocked until the original
result is understood. The browser return only locates the existing attempt for
its currently authorized viewer.

Square support in this branch is for settling confirmed appointments and
reception balances. Booking payment policies remain with #149.

## Local verification

The new Square fixture failed on the missing implementation, then passed.
The seven fixture tests cover sold amount and order references, Square
location ownership and capability, mode-specific OAuth consent, signed raw
ingress, oversized input, exact completed payment proof, and routing across
the practice and practitioner. The combined appointment, Stripe ingress,
reception, card-reserve, public-booking, and Calendar regression run passed
89 tests. Prisma validation and client generation passed using this
worktree's physical dependencies. Actual Square sandbox acceptance remains
separately scoped.
