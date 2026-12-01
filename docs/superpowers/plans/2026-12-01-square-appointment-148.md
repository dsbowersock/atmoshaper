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


## Local review follow-up

The dispatch-fence migration preserves existing dispatch timestamps. New
operations start with a nullable timestamp so interrupted authorization and
preflight can be retried against the same operation. Only the authorized
caller that commits a dispatch timestamp can send the create request. The
caller rechecks current authority under the source and original seller locks
before sending. A crash or ambiguous create after the fence leaves a single
operation for reconciliation.

Handoff confirmation and cancellation check the fence before changing the
appointment. Roster removal always ends access. When it would automatically
transfer an appointment with an unresolved checkout, the transfer stays
pending and the audit records the deferred handoff. A settled receipt remains
with the original appointment and seller. Switching to either Stripe booking
policy requires the practice Owner to clear explicit Square destinations from
Booking payment settings. Existing appointments keep their original route.

The appointment status action uses the recorded seller and reads an exact
known order and its tenders. If a link response was lost, the action searches
a bounded window of Square payment links and verifies candidate orders before
saving an original link. A missing result leaves the existing fence intact.
Matching failed and canceled tenders leave the appointment unpaid and keep
the original operation available for a later receipt. Pending provider reads
remain retryable. The signed revocation uses Square's actual revocation time
to avoid revoking newer authorization. Fixed checkout requests disable tips,
coupons, and loyalty and verify the order total before opening the hosted URL.

See Square's [Checkout options](https://developer.squareup.com/reference/square/objects/CheckoutOptions),
[link listing](https://developer.squareup.com/reference/square/checkout-api/list-payment-links),
[read-only batch order retrieval](https://developer.squareup.com/reference/square/orders-api/batch-retrieve-orders),
[payment retrieval](https://developer.squareup.com/docs/payments-api/retrieve-payments), and
[OAuth revocation event](https://developer.squareup.com/reference/square/o-auth-api/webhooks/oauth.authorization.revoked).


The follow-up recovery migration stores a server-side search cursor and offset
on the original operation. Each status check reads up to two pages and two
batches of up to 100 orders each. Square's page size is advisory, so oversized
pages resume at their saved offset. An explicitly invalid cursor restarts the
scan on the next check. A positive match clears the search progress.

Square documents a canceled order as terminal and unpaid. When the original
seller's read verifies the exact order reference, location and USD total and
reports a canceled order with no tenders, AtmoShaper records the terminal
observation and releases the scheduling fence. The original operation stays
in history and its link cannot be opened or replaced. A missing link, failed
payment, or a canceled order with a tender keeps the scheduling fence until
there is separate authoritative payment evidence. Late signed events retain
their existing receipt verification path.

See Square's [pagination limits](https://developer.squareup.com/docs/build-basics/common-api-patterns/pagination),
[OrderState reference](https://developer.squareup.com/reference/square/objects/OrderState), and
[checkout behavior](https://developer.squareup.com/docs/checkout-api/common-pitfalls).

## December 1 local verification

The integration began at `bb6f8ce1`. The local tracking ref and live main matched at `366e90eceaac1c67476f8dbccccc26485c7af576`. Independent specification and standards reviews ran on `21996363`. The grouped correction `1bb35b2d` and the final pagination and canceled-order correction `1a181973` were integrated locally with an independent re-review.

- The exact application passed all 1,068 selected Node tests across 71 files, changed-file ESLint, TypeScript, Prisma generation and validation, and the provider-disabled production-mode build. The focused independent review passed all 30 checkout and departure tests. An optional full suite stopped after unrelated browser helper failures under concurrent load. Its standalone helper rerun passed all 13 cases.
- Exact desktop and mobile public booking and membership browser regressions passed 14 cases. Six private membership cases were skipped because their separate fixture database was absent.
- The earlier `1bb35b2d` schema upgrade applied on disposable PostgreSQL and preserved the seeded Stripe appointment, full-prepayment, card-consent and Supporter records. Signed-in Chromium with intercepted Square traffic verified owner-only OAuth, eligible location confirmation, explicit routing, merchant-scoped staff grants, original-link recovery and settlement, receipt replay, and delayed revocation.
- After explicit approval, all three Batch 9 migrations applied to disposable localhost PostgreSQL databases `batch9verify05` and `batch9verify06`. Both advanced from 60 to 63 applied migrations. The Stripe appointment receipt, full-prepayment receipt, card-reservation consent and Supporter membership fixtures remained intact.
- Signed-in Chromium on exact application commit `1a181973` verified recovery of the original Square link beyond the first two pages with simulated oversized results. It also verified that an exact canceled order keeps its original operation and link history, leaves the balance unpaid, and prevents reopening or replacing the old checkout. The run covered owner authorization, explicit routing, scoped grants and revocation, settlement, and duplicate receipt protection. Square responses were intercepted locally. The harness was corrected for the current order-batch limit and continuation label, then resumed from saved pagination state. The final readback found two paid receipts and one canceled, unpaid operation across three distinct orders and links.

The provider sandbox remains a separate verification step. GitHub still lists #146, #147 and #148 as open blockers for #149. Their code is present locally.
