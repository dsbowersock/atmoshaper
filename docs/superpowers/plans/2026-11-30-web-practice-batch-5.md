# Stripe checkout for confirmed appointments

Batch 5 continues `codex/web-practice-138` from `cba033b6`. The live `main` ref is `366e90eceaac1c67476f8dbccccc26485c7af576`. GitHub lists all 18 sub-issues as open. #142 and #143 are the recorded prerequisites for #144 and are integrated locally. [Spec #138](https://github.com/dsbowersock/atmoshaper/issues/138) · [Stripe appointment checkout #144](https://github.com/dsbowersock/atmoshaper/issues/144)

1. Verify the correct connected merchant from authoritative Stripe account data. Support the documented compatible existing-account path and guided hosted onboarding for new merchants.
2. Use an appointment's recorded merchant and amount for a signed-in client's checkout on a confirmed appointment. Create a direct charge on that connected account.
3. Match signed Stripe evidence to the exact merchant, environment, session and payment. Preserve confirmed payment on duplicate, delayed or out-of-order delivery and keep retry recovery bounded.
4. Exercise baseline migration preservation, permission boundaries, provider request/response shapes and concurrent retries with local synthetic fixtures. Keep appointment payments gated from release.

#145 is the next dependency after #144. The approved verification uses synthetic data. Stripe sandbox acceptance, live pilot activation, publishing a draft PR, merging to main, and deploying each require separate authorization.

[Stripe direct charges](https://docs.stripe.com/connect/direct-charges) · [Existing-account OAuth](https://docs.stripe.com/connect/oauth-reference) · [Stripe-hosted onboarding links](https://docs.stripe.com/api/v2/core/account-links/create) · [Connected account webhooks](https://docs.stripe.com/connect/webhooks)

## Local review and verification

- The disposable database began at 53 migrations with confirmed, requested, and legacy appointments plus an existing Supporter subscription. The appointment-payment migration applied and preserved the appointment snapshots and separate membership billing record.
- The initial candidate passed 1,013 focused checks and the provider-inert production build. A native PostgreSQL fixture exercised the actual hosted and existing merchant enrollment routes. It used Stripe's SDK with an intercepted HTTP transport and signed synthetic Checkout events.
- The first database run covered unready merchants, wrong buyers, unconfirmed appointments, merchant and amount matching, a lost Checkout response, delayed payment, duplicate events, and a failed attempt followed by a successful replacement. The lost-response replay reused the original idempotency key and Stripe Session.
- Independent Spec and Standards review identified an open Checkout handoff race, ambiguous OAuth re-enrollment, and the need to verify the public seller and statement identity. A disposable clone reproduced the initial ambiguous re-enrollment behavior. The grouped correction and the final verification are recorded below.

## Review disposition

- The Owner's confirmation binds one eligible connected merchant to the public Stripe seller and statement descriptor. Checkout rechecks those terms against buyer consent and freezes them for the successful receipt. The pilot uses US merchants, USD, and signed-in clients.
- An explicit, matching OAuth denial releases an unclaimed setup. A committed ambiguous exchange retains its one-shot claim pending reconciliation. A fresh enrollment cannot silently replace it.
- Checkout rechecks authority before committing its dispatch claim. Cancellation and a merchant-changing handoff can void an undispatched preparation under the same practice lock. A claimed attempt keeps the original Stripe key and fences those changes until reconciliation. Verified paid receipts remain attached to their original merchant.

## Final local verification

- Prisma generation and validation passed. Disposable PostgreSQL upgraded from 53 to 56 migrations, preserving the existing appointment snapshots and the separate membership billing record.
- On code `9092c8bc`, the actual enrollment, checkout, and Connect ingress paths used Stripe's SDK with an intercepted transport. Hosted setup and Standard OAuth both ran through Owner-only application actions. Explicit denial reopened enrollment, while a lost OAuth response stayed claimed and blocked re-enrollment.
- The fixture verified the connected public seller, statement descriptor, and buyer authorization. Seller drift, an unready merchant, an unconfirmed appointment, and a different buyer could not start payment. An exact lost-response retry reused the Session. Delayed and duplicate signed events converged to one receipt. A provider-confirmed failed attempt could be replaced safely.
- A real cancellation between the preparation commit and the dispatch claim voided the local attempt with zero Stripe Checkout POSTs. A separate issued Checkout delayed a merchant-changing handoff until an exact signed expiry. An appointment cancelled after confirmed payment retained its original receipt and merchant.
- Both independent reviewers cleared the scoped corrections. The local tests verify application behavior through provider-shaped fixtures. Stripe sandbox acceptance and the contractor-business pilot remain separate approval gates.
- The final code passed 1,018 focused tests, ESLint across 18 changed source and test files, and the provider-disabled production build including TypeScript. Desktop and mobile Chromium passed 14 booking and membership regression cases. Six private membership cases require a persisted browser fixture and were skipped.
- With the feature disabled and receipt settings absent, the two payment pages rendered the streamed not-found fallback without payment controls. The unconfigured Connect ingress returned HTTP 503.
