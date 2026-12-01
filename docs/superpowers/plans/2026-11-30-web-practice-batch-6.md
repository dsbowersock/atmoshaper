# Appointment payment at reception

Batch 6 continues [#138](https://github.com/dsbowersock/atmoshaper/issues/138) from `cd60eec4` on `codex/web-practice-138`. Live `origin/main` was `366e90eceaac1c67476f8dbccccc26485c7af576`. GitHub lists all 18 child issues as open. [#145](https://github.com/dsbowersock/atmoshaper/issues/145) depends on #144, which is already on the local integration branch.

1. Save the charging business with each booking, using the practice by default and the practitioner’s independent merchant only with an accepted route. Show the charging business at booking and reception.
2. Authorize reception through the current selected-practice role and recorded merchant. Verify the selected appointment, amount and seller again before opening Stripe Checkout. Disable collection on an unusable merchant without changing the appointment’s destination.
3. Settle the exact account’s direct charge through the existing signed Connect receipt flow. Keep one operation for the customer and reception paths. Keep refunds, no-show fees, required payment policies, and Square in their own tickets.
4. Verify actual application logic on disposable PostgreSQL with synthetic people, merchant accounts and signed provider events. Use an intercepted Stripe SDK transport. Include a practice-paid and a practitioner-paid booking at the same front desk and preserve existing receipts through the migration.

The at-reception web flow uses the same Stripe-hosted direct charge as client Checkout. Reception presents Checkout to the client for payment. Native readers and Tap to Pay use separate integrations. [Stripe Checkout direct charges](https://docs.stripe.com/connect/direct-charges.md?platform=web&ui=stripe-hosted) · [Stripe Terminal setup](https://docs.stripe.com/terminal/payments/setup-integration)

## Frontier

#146 (full prepayment), #147 (card to reserve and no-show review), and #148 (Square Checkout) depend on #145. #149 requires those three. #152 and #154 are independently available from previously integrated work. Batch 6 authorizes only #145. Publishing a draft PR, merge, deployment, and provider-backed verification require separate authorization.

## Review and local verification

- The integrated code is `08b28762`. Independent Spec and Standards reviews cleared the grouped correction on that commit. An exclusive first-dispatch claim allows a provably undispatched attempt to be voided. A sent or uncertain Checkout keeps its original idempotency key and request parameters.
- The shared Checkout return keeps the appointment context through cancellation and sign-in for authorized reception staff. Existing sessions retain their original cancel URLs. A pause on new collection leaves access to receipts scoped to the current merchant grant and mode. The query selecting appointment details also checks current reception permissions.
- Prisma generation and validation passed. A disposable loopback PostgreSQL clone upgraded from 56 to 58 migrations and preserved an existing appointment destination, a confirmed receipt and the separate Supporter subscription.
- The actual reception page, settings and collection actions ran against the disposable database and intercepted Stripe SDK responses. Separate merchant grants let one front desk settle the practice and practitioner amounts on their respective accounts. The fixture verified zero fallback, disabled-provider checks, ordinary payments only, same-key reuse across buyer and reception, exact-account receipt matching and idempotent signed events.
- For the revocation race, the fixture changed local collection authority after the durable claim and before the Stripe request. The attempt was voided with no Stripe POST. A separate simulated lost provider response retained its original attempt and resolved on the same key.
- All 1,024 tests across 67 selected booking, calendar, membership and payments files passed. Modified-file ESLint passed for 19 files.
- The provider-disabled production build passed TypeScript and generated 128 static pages. Desktop and mobile Chromium passed 14 booking and membership regressions. Six private membership cases require a persisted membership browser fixture and were skipped.
- A signed-in Chromium journey on the final build exercised the actual Owner offer, practitioner acceptance, separate grant actions and Calendar-to-reception navigation. The client saw the practitioner’s amount and seller. Limited staff saw no Checkout control. The granted receptionist observed the disabled merchant, resumed after its Owner re-enabled it, and collected the two displayed balances through synthetic hosted Checkout. Signed webhook receipts matched the original accounts. Cancellation kept the appointment after sign-in. The browser fixture intercepted the Stripe SDK transport and allowed local network access only.
