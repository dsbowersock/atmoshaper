# Deployment And Environment

Read [project state](../project-state.md) and the
[activation receipt](../superpowers/plans/2026-10-01-atmoshaper-supporter-public-activation.md)
for current AtmoShaper deployment evidence. Public registration and recurring
Supporter Checkout are open under the 2026-10-01 approval; both pause flags are
`false`. One-time support and background purchases remain disabled. The
completed provider bootstrap, controlled live payment/refund, and activation
receipts below are not instructions to repeat those operations. A new build,
deployment, provider write, or pause change requires its own exact authority.

Latest October 7 hosting receipt: the separately approved
[Calendar credential and public rollout](../superpowers/plans/2026-10-07-atmoshaper-calendar-production-credentials.md)
is complete. Exact reviewed PR #40 merge
`38d0deddea484938e13df61927d07a7b21f92071` is the READY public target and all
six saved live aliases point to it. Seven anonymous public GETs, the Calendar
sign-in guard and canonical apex redirect pass. No rebuild or rollback was
needed. All 60 settings remain Production-only, including the four Calendar
keys; original configuration metadata, manual promotion, normal build/Git and
protection are retained. Registration/Supporter Checkout stay open and excluded
purchases disabled. Stable private key recovery and the saved PR #37 rollback
are retained. No real Production OAuth exchange or live sync was initiated.
The dated PR #37–40 merge/build receipts below describe their earlier checkpoints;
absent-key/unpromoted statements there do not override this latest public state.

## Private Appointment Payments Pilot

The server reads `ATMO_APPOINTMENT_PILOT_WORKSPACE_ID`,
`ATMO_APPOINTMENT_PILOT_OWNER_USER_ID`, and `ATMO_APPOINTMENT_PILOT_BUYER_USER_ID`
together. Use the approved practice ID, a current Owner's account ID and a
different buyer account ID with no membership in the pilot practice. Keep the
pilot practice unpublished so its booking page stays private when the settings
are removed. The approved buyer can use the practice's existing booking URL
after signing in, including when both processors are disabled.

With these settings, new electronic activity requires the exact pilot actor,
practice and recorded seller workspace. Signed settlement and authenticated
expiry continue under their existing authorization. Live Stripe and production
Square creation require a complete pilot configuration. For the separate,
isolated test-mode exercise with synthetic reception and multiple sellers, omit
all three pilot settings to use the ordinary merchant-grant rules.

For a separately approved Stripe enrollment release, set
`ATMO_APPOINTMENT_STRIPE_SETUP_ONLY=1` with the full pilot scope, a dedicated
live restricted key in `ATMO_APPOINTMENT_STRIPE_SETUP_KEY`, and the approved
HTTPS origin. Keep the Stripe and Square collection switches
off. The current nominated Owner can start or resume Stripe-hosted setup and
confirm the seller. Setup-only takes precedence over the Stripe collection switch
and keeps buyer booking, Stripe Checkout, card saving and new Stripe fee charges
closed. Existing-account OAuth stays closed in this mode. The signed settlement
route continues to use its existing settlement credentials. The setup key cannot
substitute for the collection or settlement key. Omit the setup-only setting
outside the enrollment release. Before release, check whether any active
booking policies outside the pilot would be affected by its scope.

For the setup key, verify its permissions in Stripe Sandbox before provisioning
the live key. Start with platform Write on **Accounts v2** and **Account Links**, and
platform Read on **Accounts** for the v1 seller display details. Stripe's editor
describes **Account Links** using the v1 route. Exercise the actual v2 link
request with the restricted key to confirm the grant covers it. Leave payment,
payout, refund, and unrelated permissions unset. [Stripe restricted keys](https://docs.stripe.com/keys/restricted-api-keys)

`ATMO_APPOINTMENT_STRIPE_SECRET_KEY` accepts a matching-mode restricted key for
appointment payments and signed settlement. Store it separately from the setup
key with the dedicated appointment signing secret. With restricted collection,
use setup-only mode for new hosted seller enrollment. Existing seller verification
and payment recovery continue through the collection credential. Verify the
collection key's grants in Stripe Sandbox before provisioning a live key.

## Current Project Name And Repository Connection

The existing project is named `atmoshaper`, its custom-domain auto-assignment is
disabled, and its Build Command is explicitly `npm run build`. Direct
authenticated project readback verifies GitHub repository `dsbowersock/atmoshaper`
and Production branch `main`. The user's earlier screenshots and the superseded
repository-discovery response are historical preflight evidence in the
[Vercel integration plan](../superpowers/plans/2026-10-02-atmoshaper-vercel-git-integration.md).
Do not reconnect, request another App grant or Git-status observation, or create
a replacement project. Future Git pushes/merges may trigger builds; preserve
manual public promotion and verify assignments before any separately approved
hosting change.

The earlier Supporter activation used CLI deployments. PR #36's and PR #37's
source-only merges and the subsequent Dashboard Git connection triggered no
build. One separately approved staged Production candidate from merged PR #37
reached `READY` at `2026-10-02T23:56:01Z`. After separate exact promotion
approval, that existing artifact was promoted without rebuilding. At that
checkpoint the live target and all six recorded live aliases used it, preserving every
original alias name, all verified project domains, and the apex redirect. Its reviewed source is
`f184fc1d2ea9cf0adfeff7d810d9db408fc6970e`; the earlier activation runtime
`7756080c3bc650bdbcff33013ff67728a3f97efa` is the saved rollback source.
All seven protected candidate GET checks now pass with application content,
open registration inputs, no pause copy, and a `null` signed-out session.
The user also supplied a screenshot of the candidate's registration form and
reported successful partial browser checks. All seven post-promotion public GET
checks also pass, with the same open-registration and signed-out-session
results. Public Pricing assets match the checked candidate. No rollback or
further manual page check was needed. These receipts verify the approved
settings and exact-artifact promotion. Later Calendar completion and remaining
migration scope are owned by the latest receipt and project state.

The five operator closeout docs merged in
[PR #38](https://github.com/dsbowersock/atmoshaper/pull/38) after final-head
checks and full reviews passed. Its separately approved automatic Production
candidate from `c26e2f7b4c977a09f82f1eb83d1bde8f797f6bed` passed both actual
readiness gates and seven authenticated GETs. It moved two saved convenience
aliases; both were restored under explicit approval. All six saved live
assignments, public target, domains/apex redirect, protection, and manual
promotion remain intact on PR #37. PR #38's documentation-only candidate is
unpromoted. Preserve Preview's existing configuration; no Production
credentials were copied and no additional public promotion is authorized.
Git publication added an ordinary Preview branch alias. These Preview aliases
are outside the promotion receipt's six recorded live assignments.

The separately approved [PR #39](https://github.com/dsbowersock/atmoshaper/pull/39)
merge is `2e01e8509b42ab73c85d286f2725c824770aeeec`. Final-head full reviews,
all seven CI jobs, and Vercel passed. Its automatic Production candidate reached
`READY` at `2026-10-03T17:05:28.696Z`, with actual migration-status and Supporter
readiness gates and all seven normal authenticated GET checks passing. The
registration form is open, Checkout pause copy is absent, and signed-out session
is `null`. All six saved live assignments and public target remain on PR #37;
no alias restoration or public promotion occurred. Manual promotion, standard
build command, apex redirect, protection, empty Preview configuration, and
absent Calendar keys remain verified. Both pause flags read `false`; excluded
purchase switches remain unset. This build does not establish Calendar provider
acceptance or authorize Google settings, credentials, or activation.

The initial separately approved [PR #40](https://github.com/dsbowersock/atmoshaper/pull/40)
merge is `38d0deddea484938e13df61927d07a7b21f92071`, after exact-head full
CodeRabbit coverage of all 20 files, clean Codex review, all seven CI jobs and
Vercel Preview passed. Its one automatic Production candidate reached `READY`
at `2026-10-07T05:17:34.607Z`. Actual migration-status and live Supporter gates
and all seven normal authenticated candidate GETs pass; registration is open,
Checkout pause copy is absent, and signed-out session is `null`. All six saved
live aliases and the public target remain on PR #37, so no restoration was
needed. Post-build readbacks preserve manual promotion, standard build,
GitHub/`main`, verified domains/apex redirect and protection. Fresh inventory has
56 Production-only variables and none in Preview/Development; both public
pause flags remain false, excluded purchase switches are unset and all four
Calendar keys are absent. The candidate is unpromoted. Production Google
settings, Calendar provider acceptance, credentials and activation remain
separate gates; no manual build or completed live test was repeated.

## Production Readiness In The Standard Build

[PR #37](https://github.com/dsbowersock/atmoshaper/pull/37), merged as
`f184fc1d2ea9cf0adfeff7d810d9db408fc6970e`, wires
`npm run production:stripe-readiness:check`
between migration status and Prisma generation in `npm run build`. In Vercel
Production it runs the existing read-only live Supporter checker using inherited
configuration and `--no-dotenv`, with a two-minute child deadline. Rejected or
unverified readiness fails the build. Local/development/Preview builds skip
provider access. All seven hosted CI jobs and final full CodeRabbit/Codex reviews
passed at the unchanged reviewed head. The separately approved staged Production
build now provides actual remote execution evidence: migration status passed,
both live Portal catalogs were API-verified, and the Supporter gate passed before
the app build reached `READY`. This read-only check did not repeat a transaction
test or apply a schema migration.

Normal CLI authentication is restored. Current settings use the explicit
standard Build Command, Next.js/Node 24 at the repository root, and disabled
automatic custom-domain assignment and a verified GitHub/`main` link. All four
original aliases point to the approved live deployment. Project variables target
only Production; Preview and Development have none. Direct Production URLs and
Preview deployments require Vercel sign-in. The initial authenticated fetch
was rejected, but a later normal authenticated retry succeeded and all seven
candidate GET checks passed. Do not treat the earlier fetch failure as a current
block or repeat hosting setup. The checked artifact is now live after separate
approval and verified public readback. Keep the previous live artifact as saved
rollback; future builds remain staged until separately approved for promotion.

Before each new Production candidate, verify that the already-connected
project's Build Command still uses `npm run build` so both gates execute. A
custom `next build` command bypasses npm's prebuild; reconcile any concrete drift
before approving a candidate. A passing readiness
build never grants public promotion, activates Calendar, enables other purchase
flows, or repeats the live transaction test.

### Preparing the full-payment build scope

The independent-launch source branch adds `STRIPE_PRODUCTION_READINESS_SCOPE`
to the build wrapper. An unset value preserves `supporter-only`; explicit
`supporter-only` has the same behavior. Exact `all-payments` runs the existing
full checker, with `--live --verify-stripe --no-dotenv` and the same two-minute
deadline. Empty or unknown values reject the Production build before spawning
the checker, without printing the invalid value. Non-Production builds still
skip provider access. This source preparation is not a deployed activation.

Selecting `all-payments` does not set any runtime switch or satisfy readiness:
both additional flows must independently pass their enablement, tax, catalog,
webhook and reconciliation requirements, while all recurring Supporter, Price,
Portal, credential and pinned-webhook checks remain mandatory. Setting runtime
switches alone cannot select this wider scope; the default still rejects them.
There is no intermediate bypass mode or fallback after full readiness fails.

For activation, prepare the exact source-pinned candidate, verified provider
prerequisites, new-flow acceptance/cleanup and saved alias rollback packet in
the [independent launch plan](../superpowers/plans/2026-10-08-atmoshaper-independent-launch-readiness.md).
Obtain exact deployment/configuration authority before changing the hosted scope
or either runtime switch. Rollback is the saved approved artifact with its saved
configuration; changing only the selector while purchase switches remain true
will correctly fail the Supporter-only build. Never repeat the completed live
recurring payment test as part of this preparation.

## Core Environment

Use Neon's pooled connection string for runtime Prisma Client connections:

```text
DATABASE_URL=
```

Use Neon's direct connection string for migrations:

```text
DIRECT_URL=
```

`DATABASE_URL_UNPOOLED` can be used as the direct-url fallback when Vercel's Neon integration provides it.

Production startup validates that a Neon runtime `DATABASE_URL` uses the pooled `-pooler` host. If the app needs a direct Neon URL for migrations, `pg_dump`, Prisma Studio, or bounded maintenance scripts, keep that URL in `DIRECT_URL` or another script-only variable and do not use it as the runtime `DATABASE_URL`.

For public-alpha sharing windows:

- Monitor Neon transfer, compute, and connection graphs before and after the share.
- Avoid running Prisma Studio, seed scripts, full-table exports, or anatomy/media maintenance scripts against production unless there is a specific need.
- Keep runtime traffic on the pooled connection string. Neon documents pooled connections as the fit for serverless/web clients, and direct connections as the fit for migrations, exports, logical replication, and other session-level/admin work.
- Treat a temporary plan upgrade as quota headroom, not a reason to browse or export large production tables.

Auth configuration:

```text
AUTH_SECRET=
AUTH_URL=https://<verified-production-auth-host>
AUTH_GOOGLE_ID=
AUTH_GOOGLE_SECRET=
TOTP_ENCRYPTION_KEY=
ADMIN_EMAILS=
```

The concrete Production `AUTH_URL` host is intentionally not fixed in this repository example. Set it only after the external callback/origin readback below proves the exact canonical Production auth host.

SMTP configuration:

```text
SMTP_HOST=
SMTP_PORT=465
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=AtmoShaper <no-reply@atmoshaper.com>
```

## Family-And-Friends Launch Cost Controls

Use these independent, server-enforced emergency pause controls for a sharing
window. They are separate controls and must be reviewed separately:

```text
MASSAGELAB_PUBLIC_REGISTRATION_PAUSED=false
MASSAGELAB_SUPPORTER_CHECKOUT_PAUSED=false
```

Only the exact lowercase value `true` pauses its path. An absent flag, `false`,
or any other value leaves that path open, and changing one flag does not change
the other. A registration pause blocks only new account creation; existing
email/password and Google login, verification, password reset, and account
recovery remain available. A Supporter Checkout pause blocks only new
membership Checkout; existing subscriptions, feature-key entitlements,
membership status, and billing Portal access remain available. The server is
the enforcement boundary; disabled client controls and pause copy are only the
user-facing explanation.

Capture each local route-timing receipt from a fresh Production build with:

```bash
npm run readiness:timing-receipt -- --base-url=http://127.0.0.1:3010 --samples=3
```

The `first` sample for each route is only the first measured sample for that
route after the fresh Production server passes readiness. It is not proof of a
provider or platform cold start; subsequent samples for that route are `warm`.
Compare baseline and final receipts only when they use the same machine,
loopback port, sample count, and environment shape.

The repeatable server-workload receipt records these exact final boundaries for
an ordinary non-practice shell:

| Owner | Exact measured boundary |
| --- | --- |
| Auth snapshot | One underlying auth snapshot, one user-graph read, one temporary-grant read, and one entitlement build |
| Account shell | One preference read, one practice-role read, and zero separate entitlement reads |
| Total server data work | Four logical ORM operations |
| Client bootstrap | Zero client bootstrap endpoints |
| Background commerce | Zero ordinary commerce snapshots when no guest-cart merge or commerce consumer is active |
| Public pricing | Six concurrent cold logical Price reads shared across callers; zero warm logical Price reads |
| Explicit billing actions | One Checkout create for an explicit valid Checkout; one Portal create for an explicit valid Portal action; zero of either during the tested launch/pricing ordinary-render slice |

The root server projection owns the initial preferences and practice-role read.
Settings and Music receive its sanitized owner-keyed app settings; they make one
shared fallback request only after a server preference-read failure. Owner
changes abort and reset old work. Therapist local hydration remains immediate,
but its cloud GET is lazy and deduplicated until an actual consumer appears.
Zero-practice users skip the calendar endpoint; practice members retain it.
Background commerce loads only for an actual carousel, Chimer, checkout-return,
cart, or pending guest-cart-merge consumer. Focus and online recovery may retry
a snapshot after the current owner demanded it, including after failed initial
hydration; established hydration and explicit mutation intent remain eligible.

Pricing caches the public display catalog only. The owner is process-local and
single-flight: stable results use a five-minute TTL whether every slot is
configured or some slots are exactly unconfigured; configured lookup or
malformed projection failures use a fifteen-second retry TTL. Each read-only Stripe
Price request has a 2.5-second timeout and one SDK network retry. This cache is
not payment, customer, membership, or access authority. Checkout, Portal, entitlements, customers, and webhooks remain uncached and must continue to use
their current server-owned validation and persistence paths. An incomplete
display catalog may show `Price unavailable`; an unconfigured slot remains
release-not-ready even though its absence is stable, and display state must
never make Checkout trust a displayed value. Each server instance owns its own display cache, so there is
no cross-instance manual flush requirement for access or payment correctness.

This workload does not establish site-wide absence of Stripe or email calls;
Admin Billing preview is outside this row, and provider-wide/email render
verification remains `NOT RUN`. PHI-bearing workflows remain local-first.

**BLOCKED HISTORICAL CONTEXT:** The HTTP `200` observation for 21/21 samples
across seven fixed routes with three samples per route was reported from runtime
base `706c52167466f984f3e405986af11ff3d2343a02` plus an uncommitted dirty Task 9
working-tree delta whose patch identity was not recorded. It is unreproducible
and is not completion, release, or exact-candidate evidence. The local timing
`first` label is not platform cold evidence. The deployed exact commit still
requires a separate read-only Vercel aggregate that distinguishes observed
platform cold-start latency from warm invocation latency; this remains an
operational gate. When the platform cannot expose that distinction, record the
cold row as `NOT RUN`; never infer it from the local `first` sample.

Before a sharing window, review these provider surfaces read-only and retain
only aggregate, count, or status evidence without identifiers or secret values:

- Neon: confirm the runtime uses the pooled host, then review connection,
  compute, and transfer graphs.
- Vercel: confirm the exact deployed commit, then review usage, invocation
  latency, error rates, and WAF Log mode.
- SMTP: review send volume plus bounce, complaint, suppression, and delivery
  health without sending a message.
- Stripe: review webhook delivery failures without creating a Checkout,
  payment, event, replay, refund, cancellation, or Portal session.
- Cloudflare R2: review the public custom-domain cache headers and aggregate
  Class A/Class B operation counts without changing or enumerating objects.
- Sentry: review quota use and the approved privacy posture without exposing
  event or user identifiers.

These checks do not authorize an environment, provider, WAF, cache, quota,
alert, billing, or privacy-setting change. Authorize every such change
separately from its read-only review.

## Identity, Membership Schema, And Writer Rollout

Do not print auth, database, OAuth, SMTP, target, or fingerprint configuration values in release evidence. The completed identity/membership rollout used expand, pause/cut over, drain, unpause, and only then clean up. Layer A does not repeat that bridge ceremony; its remaining schema and runtime sequence is recorded separately below:

1. **Completed under separate authorization for the identity/membership baseline:** the count-only normalized-email preflight ran against the selected direct, non-pooler maintenance target, and the five identity/membership migrations applied in their reviewed order: `20260828120000_identity_method_safety`; `20260828121000_identity_normalized_email_index`; `20260828130000_membership_subscription_convergence`; `20260901100000_auth_method_intent_two_factor_purposes`; then `20260901101000_auth_method_intent_registration_callback`. Production deployment `06a730fcc6b7ed54f91e7d6330c023f9e06262c8` verified all 45 baseline migrations current. Preserve that evidence; do not repeat the preflight or reapply those migrations as though they remain pending. As completed-history and current incident guidance, the normalized-email migration contains only PostgreSQL `CREATE UNIQUE INDEX CONCURRENTLY` for `User_normalized_email_key`. If a concurrent build fails, stop the migration and runtime rollout; do not deploy, mark the migration applied, or assume the index exists, because an invalid index may remain. Inspect only count/status catalog evidence, then use a separately reviewed recovery to resolve collisions, remove the invalid index, recreate and verify the concurrent index, and reconcile Prisma's failed-migration record only after every expansion object is proven correct.
2. **Completed under separate authorization for Layer A:** the count-only Production `AdminEmailIntent` row-count preflight ran against the separately authorized direct maintenance target immediately before applying `20260831120000_operational_rate_limit_bucket`. The gate's required wording was: the current read-only aggregate evidence is `0`, but it must be refreshed for that exact authorized target; proceed only when the exact count is `0`; any nonzero count must stop migration and trigger re-review. The migration closed the post-count writer race inside its one transaction by taking an access-exclusive `AdminEmailIntent` lock, atomically validating an intentionally false temporary constraint to prove the table was still empty, dropping that temporary constraint, and holding the lock through commit. PostgreSQL permits multiple `NULL` values in the unique claim-operation-key index, so nullable expansion values do not collide. The exact-zero gate was deliberately stronger than that uniqueness prerequisite: it verified the expected pre-claim-aware rollout state and forced non-concurrent index lock/application-plan re-review if any row existed. Only this migration applied, all 46 committed migrations verified current, and Layer A subsequently deployed. Preserve this procedure and receipt as completed audit/incident evidence; do not repeat the query or reapply the migration as though it remains pending.
3. The identity/membership bridge and Layers A-D are serving with membership webhook writes enabled and `MASSAGELAB_MEMBERSHIP_WEBHOOK_WRITES_PAUSED=0`. Preserve their separately authorized rollout evidence. Layer D added no migration and did not change membership writer authority or routing.
4. Keep `AuthAttempt` through the bridge-capable rollback window. Read-only target fingerprinting with `npm run auth:cleanup-legacy-attempts -- --print-fingerprint` and any cleanup are later release actions, not part of deployment. The fingerprint is purpose-bound and includes the database username, host, port, and database; never reuse a fingerprint from another command. Any parser, namespace, role, or target change invalidates earlier fingerprints, so regenerate it within the newly authorized read-only preflight. After cutover/drain evidence, separately authorize the exact production fingerprint and bounded mutation scope before each approved invocation of `npm run auth:cleanup-legacy-attempts -- --expected-fingerprint=<64 lowercase hex> --max-rows=<1..100>`. Record only `legacy_auth_attempt_rows_deleted=<number>`; never record target values, row identifiers, raw keys, email addresses, or network identifiers. No cleanup or future table-drop contract migration occurred in Task 7. Dropping `AuthAttempt` requires its own reviewed migration and authorization after rollback is retired.

The active limiter uses one 15-minute window and persists only a domain-separated HMAC-SHA-256 `keyHash`, purpose, scope, counts, times, and block state. Thresholds are `REGISTER` 5/account and 12/network, `PASSWORD_RESET` 5/account and 20/network, `LOGIN` 8/account and 30/network, `TWO_FACTOR` 8/account and 30/network, and `GOOGLE_INTENT` 30/network. Successful credential proof clears only that account's `LOGIN` and `TWO_FACTOR` buckets, not the network buckets. Best-effort stale cleanup is sampled once per 64 limiter operations, selects at most 100 buckets inactive for 24 hours, and repeats the inactive/non-blocked predicates when deleting so a bucket reactivated after selection survives; it never changes the already-committed limiter decision.

Every MassageLab-owned Google entry point must first consume the `GOOGLE_INTENT` network quota, create a 10-minute `AuthMethodIntent`, and bind it to the initiating browser through the `ml-auth-method-binding` HttpOnly, SameSite=Lax cookie (Secure in Production). Only the cookie contains the opaque intent id plus binding token; persistence contains the binding hash. Intent ids, binding tokens, provider ids, provider email hashes, and OAuth tokens must not appear in URLs, local/session storage, client-rendered data, logs, or release evidence. `allowDangerousEmailAccountLinking` must remain absent. A matching Google email may link to an existing password account only after provider proof and an explicit fresh Credentials confirmation; signed-in cross-account proof and provider collisions fail closed, and removing a method must leave another sign-in credential.

Before publishing or changing the Google OAuth application, reconcile one exact Production host across `AUTH_URL`, the canonical Vercel alias/redirect behavior, the Google authorized JavaScript origin, and the corresponding Auth.js `/api/auth/callback/google` redirect URI. Do not assume the apex and `www` hosts are interchangeable. Read back the saved consent-screen publishing status, authorized origin, redirect URI, support/contact fields, required scopes, and intended real-account/test-user access before a separately authorized real Google flow. Provider-setting changes and real-account proof are separate gates; Task 7 performed neither.

Before Production security mail, verify the configured sender identity without exposing its values: SMTP authentication/transport, the visible From domain, SPF authorization for the sending provider, DKIM signing and alignment, DMARC alignment/policy, and the provider's bounce/complaint or suppression handling. Complete a separately authorized production delivery and controlled bounce test, then review only count/status/kind/allowlisted failure-code/age summaries. Account-security notices are durable and at-least-once: a five-minute claim lease can be retried after ambiguous provider acceptance, so duplicate notices are possible and the fixed copy says so. Never mark an ambiguous attempt delivered, expose recipient/copy/provider diagnostics, or retry by creating a second intent.

Operational retry is a separate release action, never an implicit application queue. First authorize the exact direct non-pooler database target and run only `npm run auth:retry-security-notices -- --print-fingerprint`; this read-only mode does not connect and may print only the 64-lowercase-hex target fingerprint. The fingerprint is purpose-bound and includes the database username, host, port, and database; never reuse another command's fingerprint, and regenerate it after any parser, namespace, role, or target change. A sending run additionally requires separate database-access and SMTP/send authorization, the exact approved fingerprint, and one bounded `--max-rows=1..100` scope. Only then set the exact `AUTH_SECURITY_NOTICE_RETRY_DATABASE=1` and `AUTH_SECURITY_NOTICE_RETRY_SEND=1` gates and invoke `npm run auth:retry-security-notices -- --expected-fingerprint=<64 lowercase hex> --max-rows=<1..100>`. The command scans only bounded `PENDING`, `FAILED`, and expired `PROCESSING` rows and delegates each to the existing claim/lease/CAS delivery owner. Evidence may contain only its selected/delivered/failed/ambiguous/busy counts; never record URLs, recipients, copy, row or claim ids, or provider diagnostics. Creating this command sent no SMTP or provider mail and authorized no live run.

## SEO And Indexing

The app generates public SEO metadata, `robots.txt`, and `sitemap.xml` from `lib/seo.js`.

- Production deployments are allowed to index public marketing, education, tool, wellness, legal, and trust pages.
- Vercel preview deployments and local development return noindex metadata and disallow all crawling in `robots.txt`.
- APIs, auth flows, account/admin surfaces, public booking links, shared Anatomime game-code URLs, and local professional-record subroutes stay out of the sitemap and are disallowed by `robots.txt`.
- The canonical SEO host is `https://www.atmoshaper.com`, matching the current production host.

## Stripe

```text
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
NEXT_PUBLIC_STRIPE_DONATION_URL=
# Public enrollment Price IDs:
STRIPE_SUPPORTER_1_PERSONAL_MONTHLY_PRICE_ID=
STRIPE_SUPPORTER_1_PERSONAL_YEARLY_PRICE_ID=
STRIPE_SUPPORTER_1_BUSINESS_MONTHLY_PRICE_ID=
STRIPE_SUPPORTER_1_BUSINESS_YEARLY_PRICE_ID=
STRIPE_SUPPORTER_2_PERSONAL_MONTHLY_PRICE_ID=
STRIPE_SUPPORTER_2_PERSONAL_YEARLY_PRICE_ID=
STRIPE_SUPPORTER_2_BUSINESS_MONTHLY_PRICE_ID=
STRIPE_SUPPORTER_2_BUSINESS_YEARLY_PRICE_ID=
STRIPE_SUPPORTER_5_PERSONAL_MONTHLY_PRICE_ID=
STRIPE_SUPPORTER_5_PERSONAL_YEARLY_PRICE_ID=
STRIPE_SUPPORTER_5_BUSINESS_MONTHLY_PRICE_ID=
STRIPE_SUPPORTER_5_BUSINESS_YEARLY_PRICE_ID=
STRIPE_SUPPORTER_PERSONAL_PORTAL_CONFIGURATION_ID=
STRIPE_SUPPORTER_BUSINESS_PORTAL_CONFIGURATION_ID=
# Pre-classification reconciliation-only Price IDs:
STRIPE_SUPPORTER_1_MONTHLY_PRICE_ID=
STRIPE_SUPPORTER_1_YEARLY_PRICE_ID=
STRIPE_SUPPORTER_2_MONTHLY_PRICE_ID=
STRIPE_SUPPORTER_2_YEARLY_PRICE_ID=
STRIPE_SUPPORTER_5_MONTHLY_PRICE_ID=
STRIPE_SUPPORTER_5_YEARLY_PRICE_ID=
# Legacy webhook reconciliation-only Price mappings:
STRIPE_SUPPORTER_MONTHLY_PRICE_ID=
STRIPE_SUPPORTER_YEARLY_PRICE_ID=
STRIPE_THERAPIST_MONTHLY_PRICE_ID=
STRIPE_THERAPIST_YEARLY_PRICE_ID=
STRIPE_PRACTICE_MONTHLY_PRICE_ID=
STRIPE_PRACTICE_YEARLY_PRICE_ID=
# Independent one-time-support Automatic Tax gates:
STRIPE_ONE_TIME_SUPPORT_AUTOMATIC_TAX_ENABLED=false
STRIPE_ONE_TIME_SUPPORT_TAX_PRODUCT_CODE=
STRIPE_ONE_TIME_SUPPORT_TAX_PROVIDER_READY=false
STRIPE_ONE_TIME_SUPPORT_TAX_REGISTRATIONS_READY=false
STRIPE_ONE_TIME_SUPPORT_TAX_CLASSIFICATION_CONFIRMED=false
```

Free and Student are internal access states. Do not create a Stripe Free product.
Student is not a Stripe-backed subscription tier. If a Student product or price exists in Stripe, archive or disable it and do not place its Price ID in application configuration.

Legacy runtime Price mappings remain webhook-only compatibility inputs and cannot satisfy public catalog readiness.
Keep them configured until the database and Stripe subscriber inventories prove
no historical subscription remains and signed webhook reconciliation is final.
`stripe:readiness` validates the twelve amount/use Supporter Price IDs for new
public enrollment; a Price duplicated in any current, pre-classification, or
historical mapping namespace fails closed. With `--verify-stripe`, it also
retrieves both configured Customer Portals and verifies the selected Stripe
mode, AtmoShaper v2 metadata, and exact personal or business Product/Price
allowlist before activation. Each managed Portal must retain Price-only
updates, an unchanged billing-cycle anchor, no proration, no scheduled-at-
period-end conditions, and trial termination on change. The Portal must also
permit address, email, and name updates, invoice history, payment-method
updates, and cancel-at-period-end without proration, with the exact approved
cancellation-reason set.

In sandbox/test-mode readiness, both managed v2 Portals must remain non-default
and inherit the retained v1 default Portal's headline, privacy and terms URLs,
and return URL. The retained default remains reserved for historical v1
compatibility and must preserve its exact three-Product/six-Price allowlist
under the same reviewed transition policy. Readiness retrieves that default and
all six retained v1 Prices to prove the catalog identities, topology, profile,
transition policy, and billing-management contract.

In dedicated live readiness (`--live`), retained v1 Price mappings are neither
required nor read. The configured managed personal Portal must occupy Stripe's
single account-default slot, the configured managed business Portal must remain
non-default, and the business Portal must inherit the personal default's
headline, privacy and terms URLs, and return URL. Any other default topology
fails closed before activation.

For the approved recurring-Supporter-only scope, run the read-only command:

```bash
npm run stripe:readiness -- --supporter-only --live --verify-stripe --no-dotenv
```

Use a trusted operator process with the exact intended deployment configuration
and securely injected credentials, or an explicitly selected protected env file
outside the repository (omit `--no-dotenv` and supply `--env-file=...` for that
case). Vercel cannot export write-only secret values; an unavailable local
export does not prove a deployed secret is missing. Do not substitute a key-
presence assertion for the actual credential and Stripe retrieval checks,
print secrets, or commit a credential holder. Running this check during a
deployment still needs separate deployment authorization.

`--supporter-only` requires `STRIPE_ONE_TIME_SUPPORT_AUTOMATIC_TAX_ENABLED` and
`BACKGROUND_COMMERCE_PURCHASING_ENABLED` to be false or unset. These switches
disable the corresponding runtime Checkout paths even if other tax/catalog
settings exist. True or ambiguous values fail; the checker never changes them.
The excluded sections report `not_applicable (disabled)`, not ready. All
recurring-tax, Price, Portal, reconciliation, credential, and pinned-webhook
checks remain required, including all fifteen pinned events. Readiness retrieves
both managed Portals with `expand: ["features.subscription_update.products"]`
so their exact allowlists can be validated from Stripe rather than inferred
from an ordinary response. Without the flag, readiness checks all payment flows.

The scoped check does not activate registration or public Checkout, authorize a
deployment, or require repetition of the completed controlled live Supporter
payment/refund test. The separately authorized activation has completed; both
public pause flags are `false`. Preserve that open state. Readiness alone does
not authorize changing either pause flag or enabling excluded purchasing flows.

The completed launch verified the following recurring Supporter contract.
Use these requirements for routine read-only checks or an approved future
billing change; do not treat activation or the live Supporter test as pending:

- `AtmoShaper Supporter Membership` is the only user-facing membership. Stripe
  represents it as six amount/use Products. Personal Products use
  `txcd_10103000`; business Products use `txcd_10103001`; each has identical
  Supporter entitlement metadata and one monthly plus one annual Price.
- The twelve exclusive USD recurring Prices are exactly $1, $2, or $5 monthly
  and $10, $20, or $50 yearly for both use choices, with `interval_count=1`, no trial, licensed usage,
  per-unit billing, no quantity transform, and no additional currencies.
- Repeated or concurrent enrollment requests reuse only an exact
  `supporter_membership_v2_checkout_v1` Session whose current configured Price,
  classified Product, Automatic Tax, and billing-address contract verify.
  Recognized incompatible historical open Sessions must be confirmed expired;
  completed historical Sessions with a relevant subscription still block with
  billing-management guidance until webhook persistence catches up.
- The Stripe Customer Portal permits subscription Price changes only among
  approved compatible Prices for the subscription's persisted buyer-use class
  while preserving cancellation, payment-method updates, billing
  address/name/email updates, and invoice history. Personal and business use
  have separate Portal configuration IDs; runtime selection is based on the
  current configured Price, not request input. Cross-Product amount changes
  keep the billing-cycle anchor unchanged, create no proration, and are not
  scheduled for period end.
- `https://www.atmoshaper.com/api/billing/webhook` is registered with the
  Stripe webhook signing secret.
- Local and Vercel environments contain the same required Stripe keys and Price IDs for their respective test or live mode.
- Production uses a live `STRIPE_SECRET_KEY`, a live webhook signing secret, and live recurring Price IDs. Test-mode keys or empty production Price IDs are launch blockers.
- Use `npm run stripe:readiness -- --supporter-only --live --verify-stripe --no-dotenv`
  with actual Production configuration in a trusted process. The protected
  env-file alternative above remains available; a new deployment is a separate
  operation. The full-payment checker is for a separately approved wider scope.
- Keep one-time support fail-closed until its five independent gates are
  explicit, including exact code `txcd_90000001`. Only a future separately
  approved one-time-support launch may authorize its deployment and live
  Checkout proof, including Session/line-item tax evidence, `/pricing` return,
  and absence of membership or background entitlement. That excluded flow
  remains disabled; this requirement does not repeat the completed Supporter test.

### Supporter v2 sandbox catalog migration

The dedicated sandbox bootstrap and controlled QA are complete. Preserve this
sequence as setup/history reference; it does not authorize another apply or
test transaction. Current verification is owned by scoped readiness above.

The reviewed migration command owns only the dedicated AtmoShaper test account.
It creates or verifies six amount/use Products, twelve recurring Prices, and
two buyer-use-specific Portal configurations while preserving the retained v1
catalog. It refuses live keys, a Stripe account mismatch, relevant
subscriptions, open Checkout Sessions, pinned-webhook drift, partial managed
metadata, or an unsafe default Portal.
An acceptable retained default Portal must still expose exactly the complete
v1 three-Product/six-Price transition topology, with quantity adjustment off,
and the reviewed Price-only, unchanged-cycle, non-prorated, unscheduled,
trial-ending transition policy. The two managed v2 Portals inherit its business
profile and default return URL, which readiness verifies after retrieving all
Portal configurations without unsupported expansion parameters. Readiness also
retrieves each configured retained v1 Price so the default allowlist is checked
against provider-owned Product and Price identities rather than only its shape.
Each retained Price and expanded Product must remain active in the selected
mode and match the exact v1 recurring, Product, tax-code, and metadata contract;
archived or semantically unrelated catalog objects fail closed.

Run the read-only modes first with the expected test-account ID supplied only
in the operator shell:

```bash
npm run stripe:migrate-supporter-v2-sandbox -- --mode=plan
npm run stripe:migrate-supporter-v2-sandbox -- --mode=verify
```

Stripe can omit the Dashboard-managed default Portal's
`features.subscription_update.products` field even though the Dashboard shows
the saved catalog. If that field is absent, manually verify that the default
Portal shows exactly the retained v1 three Products and six Prices with
quantity changes disabled, then set
`ATMOSHAPER_STRIPE_DEFAULT_PORTAL_CATALOG_CONFIRMATION` to
`CONFIRM_RETAINED_V1_SUPPORTER_CATALOG_3_PRODUCTS_6_PRICES` for that operator
process only. Never persist this value in Vercel or a shared environment. It is
accepted only when the field is absent; an API-visible empty or mismatched
catalog still fails closed. The same process-local confirmation is required by
`stripe:readiness -- --verify-stripe` while Stripe continues omitting the
field.

Stripe can also omit `features.subscription_update.products` from both managed
v2 Portal responses. When it does, an apply may create the missing Portal(s)
and then stop at the final completion gate until the operator checks both
managed configurations independently. Retrieve each configuration with
`expand: ["features.subscription_update.products"]` and verify that the
personal and business Portals each contain exactly their three use-specific
Products and six Prices, with quantity changes disabled. Stripe's Dashboard
only manages the default configuration; it cannot verify the non-default
business Portal. Then set
`ATMOSHAPER_STRIPE_MANAGED_PORTAL_CATALOG_CONFIRMATION` to
`CONFIRM_MANAGED_V2_SUPPORTER_PORTALS_3_PRODUCTS_6_PRICES_EACH` for that
operator process only and rerun `--mode=verify`. Never persist this value in
Vercel, `.env` files, or a shared environment. The confirmation applies only to
an omitted field; API-visible empty or mismatched catalogs still fail closed.
Stripe readiness requests the expansion itself and uses API evidence when
returned. Its existing omission-only confirmation boundary remains unchanged;
never confirm an unverified catalog or use a default-only Dashboard view as
evidence for both managed Portals.

`plan` inventories and reports only safe checklist/count output. `verify`
requires the completed target and performs no writes. Do not persist
`ATMOSHAPER_STRIPE_V2_APPLY_CONFIRMATION`; after reviewing the exact plan and
receiving separate provider-write authorization, set it only for the apply
process to `CREATE_SUPPORTER_V2_SANDBOX_CATALOG`, run `--mode=apply`, then rerun
`--mode=verify`. Apply uses deterministic idempotency and lookup keys, rereads
every API-visible mutation field, and is designed to converge safely after an
exact partial run. An omitted managed catalog remains incomplete until the
independent expanded inspection and process-local confirmation above.
Copy the twelve Price IDs and the two Portal configuration IDs into the secure
sandbox deployment environment only after this command is reviewed and the
provider state verifies completed.

### Supporter v2 live catalog migration

The dedicated live bootstrap, tax/provider configuration, actual-credential
readiness, controlled payment/refund, and separately approved public activation
are complete. The following sequence is historical bootstrap mechanics, not
routine post-launch verification or authority to repeat those operations.
Its `plan` and `verify` inventory guards reject nonterminal subscriptions and
open subscription Checkout Sessions, which can be normal after launch.
Expected enrollment inventory does not imply catalog damage or authorize
recovery/`apply`; routine checks use the Supporter-only readiness command above.

The live command is a separate orchestrator for the dedicated AtmoShaper live
account. It shares the immutable six-Product/twelve-Price and two-Portal
contract with the accepted sandbox migration, but it does not require or
create the retained v1 sandbox catalog. It accepts only `sk_live_` or
`rk_live_` credentials, proves the expected account through a live-mode
Balance, and rejects any unowned Product or Price, any unowned Portal that is
not the single account default, target
lookup-key collision, nonterminal subscription, open subscription Checkout
Session, managed metadata drift, or pinned live-webhook mismatch.

Stripe can make the first API-created Portal configuration the account default
when a fresh account has no existing default. The live migrator therefore
accepts one exact managed personal-use Portal in the single default slot; the
managed business-use Portal must remain non-default. It never treats a default
business Portal as valid and never recreates the accepted personal Portal when
resuming an interrupted apply.

The live pinned webhook must exist and match the exact URL, API version, and
15-event set before even the read-only plan succeeds. After the code is
reviewed and merged, supply the live key and
`ATMOSHAPER_STRIPE_LIVE_EXPECTED_ACCOUNT_ID` through approved local secret
management and run:

```bash
npm run stripe:migrate-supporter-v2-live -- --mode=plan
npm run stripe:migrate-supporter-v2-live -- --mode=verify
```

`plan` is read-only and reports only checklist and object-count output.
`verify` is also read-only and requires the complete target. Do not persist
`ATMOSHAPER_STRIPE_LIVE_APPLY_CONFIRMATION`. After reviewing the plan and
receiving fresh authorization for its exact live writes, establish an exclusive
catalog-writer window: no operator or automation may edit Products, Prices,
lookup keys, or Portal configurations between the final plan and apply. Rerun
`--mode=plan` inside that window and stop if any inventory changed. Then set the
confirmation only for the apply process to
`CREATE_SUPPORTER_V2_LIVE_CATALOG`, run `--mode=apply`, remove the confirmation,
and rerun `--mode=verify`. Keeping Checkout paused does not replace this
exclusive-writer requirement.

If Stripe omits each managed Portal's Product catalog from API responses, the
apply deliberately stops at the final evidence gate. Retrieve both live Portal
configurations with `expand: ["features.subscription_update.products"]`, verify
exactly three Products and six Prices for the matching personal or business use
with quantity changes disabled, then
set `ATMOSHAPER_STRIPE_MANAGED_PORTAL_CATALOG_CONFIRMATION` to
`CONFIRM_MANAGED_V2_SUPPORTER_PORTALS_3_PRODUCTS_6_PRICES_EACH` for that single
verify process. The confirmation cannot override any API-visible empty or
mismatched catalog and must never be persisted.

Creating live catalog objects does not authorize live Checkout. Configure and
verify the live Ohio tax registration, live webhook secret, Vercel catalog and
Portal IDs, deployment, final readiness, and the controlled live
transaction/refund before public activation. The MassageLab account's tax
settings may guide the choice, but its Stripe registration object cannot be
reused in the dedicated AtmoShaper account.

### Retained v1 Supporter catalog migration

This historical migration owns only the retained three-Product, six-Price v1
catalog used for reconciliation. Do not use it to create or authorize the v2
public enrollment catalog. Follow the separately reviewed
[`Supporter v2 Sandbox Catalog Migration Plan`](../superpowers/plans/2026-09-27-supporter-v2-sandbox-catalog-migration.md)
before enabling public Checkout.

The v1 catalog migration is a separately controlled operation. It does not read a
database or print customer, subscriber, secret, or payment details. Supply every
legacy Product, Price, coupon, portal-configuration, and allowed test-subscription
ID through the `MASSAGELAB_STRIPE_MIGRATION_*` variables documented in
`.env.example`. Set `MASSAGELAB_STRIPE_MIGRATION_MODE` to `test` or `live`; the
command refuses a mismatch with both the secret-key prefix and Stripe account
mode. Use the exact existing Supporter Product ID for the $1/$10 amount when it
should be renamed and reused. Configure the $2/$20 and $5/$50 Product slots
separately. `CREATE_NEW` is explicit authorization for that amount slot; a
managed Product is reused only when its amount-choice metadata and complete
Product contract match. Duplicate, unassigned, partially managed, or
misidentified candidates are rejected; normal legacy $1/$10 Product reuse
still requires its exact Product ID instead. Test mode accepts the exact
reviewed test-subscription ID only when it is the sole retained relevant
subscription; `none` is allowed only after a complete inventory proves no
active, trialing, past-due, unpaid, paused, incomplete, or canceling
subscription exists. Live mode rejects every concrete subscription ID and
requires `none` after the same empty-inventory proof.

Fresh or repaired target Products and Prices receive current AtmoShaper
metadata. The command continues to recognize only complete current metadata,
complete exact legacy MassageLab metadata, or complete agreeing dual schemas;
partial or contradictory ownership fails closed. Existing lookup-key and
idempotency namespaces remain unchanged for retry and reconciliation safety.
They are not eligible for removal until post-cutover provider and database
inventories prove no historical dependency remains.

Run verification first:

```bash
npm run stripe:migrate-supporter-membership -- --mode=verify
```

Verify mode performs Stripe GET/list requests only. It checks the exact
subscriber inventory, live/test mode, legacy and approved Price
ownership/amounts/recurring semantics, every Price listed under the managed
Products, zero-redemption coupon contracts, and portal preservation settings.
Reuse mode accepts only the validated normal legacy `MassageLab Supporter`
Product for the $1/$10 amount before migration even though an older installation may omit the
optional `app` metadata and the Product has not yet received
`txcd_10000000` or target catalog metadata; apply writes both and re-retrieves
the Product. Therapist and Practice retirement also requires the exact legacy
Product names, and any optional app or membership-level metadata must not
contradict the expected MassageLab identity. Completed-state verification
requires the exact classification and metadata. The reviewed pre-migration
Customer Portal may either expose the exact legacy Product topology or have
subscription switching disabled with no Product allowlist; apply enables
Price-only switching among the six new Supporter Prices across three Products.
Approved Prices must have no default trial period. Verify reports
either `PRE_MIGRATION` or `COMPLETED`; mixed states, unrecognized Prices,
incomplete or malformed pagination, and unknown portal subsets are blockers.
An otherwise completed catalog whose amount Products retain their exact private
classification and amount ownership but differ only in public name or
description also reports `PRE_MIGRATION`. That narrow result permits a
read-only gate before a separately authorized display-copy repair; metadata,
Price, Portal, coupon, or retirement drift remains fail-closed.

Only after reviewing the safe PASS checklist, run:

```bash
npm run stripe:migrate-supporter-membership -- --mode=apply
npm run stripe:migrate-supporter-membership -- --mode=verify
```

Apply first creates or reuses three managed amount-specific Supporter Products
and six Prices. Target Price preparation may transfer a managed lookup key from
a verified retiring Price to its selected replacement before the Portal update;
the source Price remains active, and this narrowly fingerprinted intermediate
state is recoverable on rerun. Apply then updates the Portal to expose only the
selected Prices and successfully rereads the explicitly expanded
`features.subscription_update.products` allowlist as the exact
three-Product/six-Price configuration. That successful expanded reread is the
gate before destructive cleanup begins: a failed reread stops apply without
deactivating a legacy Price, archiving a Therapist or Practice Product, or
deleting a coupon. A managed lookup-key transfer that already succeeded remains
safely resumable.

Only after the Portal gate succeeds does apply perform cleanup in this order:
it retires the legacy $9/$90, $29/$279, and $79/$759 Prices; the older $1/$10,
$2/$20, and $5/$50 Price objects only when they remain on the wrong legacy tier
Products; and any partially created $2/$20 or $5/$50 Prices misplaced on the
$1/$10 Product before Stripe's duplicate-interval Portal constraint was
identified. The valid $1/$10 Prices on the classified support-1 Product remain
active. Retirement candidates are accepted only when their Product ownership
and recurring semantics match the reviewed catalog. After dependency
verification, that Price phase retires the Therapist and Practice Prices before
apply retires their Products and deletes the two verified zero-redemption
coupons. It re-retrieves every mutation.

If apply is interrupted after the Portal gate, a subsequent apply rereads
Stripe and resumes that same ordered Price, Product, then coupon cleanup. Apply
is a read-only no-op only after final cleanup and post-apply verification both
complete. Portal quantity adjustment is
explicitly disabled, while cancellation and billing-management behavior is
preserved through semantic response validation. Amount changes preserve the
current billing-cycle anchor, use no proration, and are not scheduled for
period end. Apply can resume only an ordered, individually verified forward
transition caused by an accepted Stripe mutation;
Product and Price creates use deterministic Stripe idempotency keys so an
ambiguous accepted request can be retried without creating a duplicate.
Arbitrary mixed states still fail closed. Do not run apply until the deployed
Supporter-only application, subscriber decision, recurring-tax classification,
and migration inputs have all been independently reviewed. Remove the
migration-only variables after the operation. Retain its six Price mappings
only as webhook/reconciliation compatibility inputs under the separate
subscriber-inventory gate; they cannot satisfy v2 public enrollment readiness.

Portal verification must retrieve
`features.subscription_update.products` with an explicit expansion; Stripe
omits that expandable allowlist from an ordinary configuration response.
Clearing the dormant downgrade schedule also requires Stripe's empty-value
encoding for `schedule_at_period_end.conditions`. A JavaScript empty array is
not sufficient because the Stripe SDK omits it from the form request and leaves
the prior condition unchanged. Cleanup remains blocked until an expanded reread
shows the exact three-Product/six-Price allowlist and canonical empty schedule
conditions.

An interrupted pre-recovery apply may therefore expose the exact target
three-Product/six-Price allowlist while the dormant
`decreasing_item_amount` condition remains. Verify mode continues to reject
that intermediate. Apply mode may resume it only when every target dependency
matches, every cleanup Price and Product is still active, and both verified
zero-redemption coupons are still present. Any partial cleanup remains an
arbitrary mixed state. The resumed apply must update and canonically reread the
Portal before the first destructive cleanup mutation.

## Sentry

The October 22 reviewed local source candidate captures anonymous operational
errors and privacy-safe diagnostic reports only. Performance collection is
disabled; source publication and hosted activation remain separate gates.
This is anonymous operational monitoring, not product analytics.
Do not use Sentry to infer background popularity, user journeys, retention, or
conversion.

The [operational runbook](sentry-operations.md) records independent destination,
privacy, source-map and owner-alert gates. Local source disables browser and
process session integrations because session envelopes bypass event scrubbing.
An error reference does not itself establish provider ingestion or delivery.

Merged PR #43 disables vendor build-plugin telemetry in all build modes. That plugin uses its own destination, separate from the application
DSN and project scrubbing. Keep explicit source-map/release uploads under their
separate approved scope; disabling plugin telemetry does not authorize uploads
or application collection. Its automatic candidate remains unpromoted; the public artifact is preserved.

```text
NEXT_PUBLIC_SENTRY_DSN=
NEXT_PUBLIC_SENTRY_ENVIRONMENT=production
SENTRY_ORG=
SENTRY_PROJECT=
SENTRY_AUTH_TOKEN=
MASSAGELAB_ENABLE_SENTRY_TEST_ROUTE=false
```

Production Sentry setup should keep alerting focused on:

- New production issues.
- Production regressions.
- Error or failure-rate spikes on important product routes.
- Release/deploy issues once source-map uploads and releases are configured.

### Anonymous operational boundary

| Keep | Remove or disable |
| --- | --- |
| release and environment | account, user, visitor, and session identifiers |
| sanitized stack traces | request/response bodies, headers, cookies, and query strings |
| coarse route/API families | full URLs and dynamic route values |
| event-scoped trace and diagnostic IDs | automatic click, input, navigation, console, and network breadcrumbs |
| sanitized operational error details | performance transactions, spans and Web Vitals; Session Replay, User Feedback, attachments, Logs, and product metrics |

No account, user, visitor, or session identifier is sent to Sentry. Automatic
click, input, navigation, console, and network breadcrumbs are disabled.
`sentry.server.config.ts` keeps `includeServerName: false` to disable SDK
server-name capture, and provider advanced scrubbing removes server-name tags
from new events.
Event-scoped trace and diagnostic IDs may correlate one operational failure,
not a person or browser history.

Before enabling or changing the SDK, confirm that:

- server-side data scrubbing is enabled;
- default scrubbers are enabled;
- `Prevent Storing of IP Addresses` is enabled;
- sensitive-field rules are reviewed;
- public issue sharing is disabled;
- Replay, User Feedback, attachments, and Logs are disabled or unused;
- retention is recorded; and
- one enum-only synthetic event is inspected after SDK changes.

`/api/support/problem-report` is the approved user-initiated diagnostic path. It sends only known issue categories, coarse product areas, safe route buckets, browser family, display mode, network state, viewport bucket, and an optional linked Sentry event id. It must not send screenshots, typed support messages, full URLs, query strings, local vault contents, SOAP text, intake answers, journal text, ROM notes, wellness entries, account contact details, or user-provided freeform descriptions.

Replay, standard Sentry User Feedback, screenshots/attachments, and Logs are
prohibited by this current Sentry contract. Any future proposal for Replay,
standard Sentry User Feedback, screenshots/attachments, or Logs requires a separately approved scoped design/privacy contract and disclosure review; it is not authorized by this workstream.

## Public Media R2

The [independent media cutover map](media-independence.md) owns the current
AtmoShaper migration. The existing names, defaults and commands below describe
compatibility/publication contracts; they are not current provider ownership
proof or authority to rerun setup/upload. Preserve legacy delivery until the
user's working Clock/tools and rollback have been verified. October 8 R2 metadata
now verifies the three existing media classes and retained public/anatomy domains,
with no private custom domain and public development access disabled on all three.
The [compatible media plan](../superpowers/plans/2026-10-08-atmoshaper-compatible-media-cutover.md)
owns the remaining DNS onboarding, consumer, administration/billing and acceptance
gates; the corrected storage credential no longer blocks these reads.

Use separate Cloudflare R2 buckets for media classes:

- `massagelab-anatomy-media`: anatomy image/media workflow.
- `massagelab-private-media`: reserved for private media workflows.
- `massagelab-public-media`: public non-PHI files such as Atmosphere audio samples.

Atmosphere audio samples should target `massagelab-public-media` with an explicit public delivery base URL. The uploader can share R2 access keys and account/endpoint settings with the anatomy uploader, but it uses separate public-media variables so public samples are not accidentally written to the anatomy bucket.

```text
CLOUDFLARE_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
MASSAGELAB_PUBLIC_MEDIA_BUCKET=massagelab-public-media
MASSAGELAB_PUBLIC_MEDIA_R2_ENDPOINT=
MASSAGELAB_PUBLIC_MEDIA_PUBLIC_BASE_URL=https://media.massagelab.app
MASSAGELAB_PUBLIC_MEDIA_OBJECT_PREFIX=atmosphere/observable-streams-vsco-adaptation
MASSAGELAB_PUBLIC_MEDIA_CACHE_CONTROL=public, max-age=31536000, immutable
MASSAGELAB_PUBLIC_MEDIA_METADATA_CACHE_CONTROL=public, max-age=300, must-revalidate
```

The public media bucket is connected to `media.massagelab.app` with minimum TLS 1.2. Its CORS policy is tracked in [../cloudflare/massagelab-public-media-cors.json](../cloudflare/massagelab-public-media-cors.json) and can be applied with:

```bash
wrangler r2 bucket domain add massagelab-public-media --domain media.massagelab.app --zone-id "<massagelab-zone-id>" --min-tls 1.2 --force
wrangler r2 bucket cors set massagelab-public-media --file docs/cloudflare/massagelab-public-media-cors.json --force
```

Readiness and dry-run commands:

```bash
npm run atmosphere:samples:r2:check
npm run atmosphere:samples:r2:upload -- "<audio-sample-root>" --dry-run --public-base-url "<public-media-base-url>"
```

The approved Chimer full-catalog preview release uses the same public-media R2
credentials but has a fixed, immutable object prefix:
`chimer/background-preview-catalog/catalog-approved-1`. Its planner derives
the 1,728-object allowlist only from the approved schema-v3 catalog's rendition
and poster URLs; it never scans local directories, so generation checkpoints
and validation artifacts cannot be published. It validates every referenced
local file's byte count and SHA-256 before either a dry run or a live upload.

```bash
npm run chimer:preview:catalog:r2:check
npm run chimer:preview:catalog:r2:upload -- --dry-run --public-base-url https://media.massagelab.app
```

The dry run is credential-free and emits an exact no-upload summary. A live
upload is intentionally separately gated with `--confirm-live-upload`, must be
explicitly authorized, and cannot override the catalog release prefix.

## Operational Abuse And Email Ceilings

The operational limiter is deployment-wide database state, not an in-memory
per-instance counter. Production and the repository have all 46 migrations
current, including `20260831120000_operational_rate_limit_bucket`; Layers A-C
already serve on that foundation.
The additive migration creates the operational bucket table, adds three
nullable Admin email claim fields, and creates the append-only hashed retry-key
owner. Any future pending or unavailable migration status must stop a new
Production build through the existing gate; never deploy a dependent runtime
first or substitute the pooled runtime URL for the direct maintenance target.

Outbound mail has a mandatory private class. Verification, verification
resend, password reset, password setup, and the fixed existing-account
registration notice consume `70` public-auth attempts per fixed 24-hour window
and the `90` total-email attempts per fixed 24-hour window. Security and
account-change notices consume the total `90` only, preserving at least 20
attempts when public-auth traffic reaches its cap. Missing/invalid policy,
database unavailability, and exhausted quota stop before transporter creation.
Provider failure or timeout after an allowed decision remains charged.

Admin email claims use a five-minute lease and at-least-once delivery semantics.
An ambiguous provider acceptance may be retried after expiry and can produce a
duplicate fixed notice. Retry operation-key hashes remain permanently bound to
one intent even when a regenerated Activity form recovers an expired claim;
raw keys enter only the existing finalized `AdminAction.idempotencyKey` audit.
Do not expose claim values, key hashes, recipients, message copy, or provider
diagnostics in release evidence. This foundation does not itself apply a
migration, send mail, change SMTP settings, or authorize a Production retry.

## Public Provider Ingress Hardening

Layer D builds on the deployed operational limiter and adds no schema or
migration. One-time support Checkout accepts only a trusted request with an
exact supported media type, a declared and actually streamed body of at most
4,096 bytes, fatal UTF-8 decoding, one fixed catalog amount, and one canonical
UUIDv4 attempt. Authenticated requests consume account, network, and global
limits; anonymous requests consume network and global limits. Denial or
limiter unavailability occurs before Stripe construction. An accepted call
passes only the non-identifying
`massagelab-donation-v1:<canonical UUID>` idempotency key to Checkout.

The browser stores the donation attempt in first-party `sessionStorage` for
less than 23 hours 55 minutes. That age is only a browser recovery boundary, not a server-wide
deduplication window. Bounded, unavailable, generic, and ambiguous responses
retain the attempt for a visible user-initiated retry. Amount changes,
conflicts, success, cancellation, and an explicit new attempt rotate it. Never
automatically replay an uncertain Checkout request.

The voluntary problem-report route requires a trusted Origin, JSON media type,
a streamed object body of at most 2,048 bytes, fatal UTF-8, the established
privacy normalization, enabled Sentry, and trusted network identification
before consuming the durable deployment-wide `PROBLEM_REPORT` policy. Invalid,
disabled, denied, or limiter-unavailable requests perform no Sentry capture or
flush. An allowed request attempts one `captureMessage` and, only when capture
returns, one bounded `flush(2000)`; failure after quota remains charged and
returns generic guidance.

The diagnostic client owns one 10-second deadline across fetch and response-body
consumption. A timeout, transport loss, malformed success body, or generic
response leaves delivery uncertain, never triggers an automatic replay, and
offers only an explicit manual retry. Keep the visible retry countdown outside
the stable polite live announcement so assistive technology hears one waiting
message and one readiness change instead of a per-second stream. After success,
the support-email link must use the taxonomy submitted with that diagnostic,
not any selector values changed while the request was pending.

Local tests inject Stripe, Sentry, and limiter fakes, while Browser QA
intercepts the exact app routes. Those receipts prove application ordering and
manual recovery, not live provider traffic. Layer D completed its repository
and Production release gate through PR #204 and exact main commit
`5e5601fef23ad3b8b7281107d5e9469b6102f5a8`. The final full GitHub Actions
rerun passed every repository-owned job; Vercel served that exact SHA from all
five Production aliases; the homepage, Pricing, and Support returned HTTP 200;
all 46 migrations remained current; membership webhook writes remained enabled
at exact flag `0`; and the checked Vercel/Sentry windows contained no Production
error. Provider-setting changes, live or test Checkout/payment/event/capture
actions, and email delivery remain separate manual/provider gates and were not
performed by the Layer D release.

## Sentry build prerequisite validation

The October 23 local candidate passes the full webpack build with normal
TypeScript checks after route factories were moved out of Next route entry
exports and browser audio imports were separated from Node signing code. This
validates compilation, not hosted Sentry collection or release activation.
The [Sentry runbook](sentry-operations.md#october-23-build-prerequisites-and-offline-source-map-checks)
records the generated-map/debug-ID checks and corrected upload preparation.
Keep source-map submission, the protected diagnostic event, owner notification
and Production promotion behind their separate approvals.

## Production Target Preflight

Run this read-only check before any separately approved production booking or
handoff fixture writes. Start with the full commit SHA of the intended live
release and the approved target from the private operator record.

```sh
npm run production:target:check -- --commit=<full-live-commit-sha>
```

Load the following inputs through your private operator environment.

- `VERCEL_TOKEN`, `VERCEL_TEAM_ID` and `VERCEL_PROJECT_ID` for the Production
  project that owns `www.atmoshaper.com`.
- `ATMO_PRODUCTION_TARGET_CHECK_SECRET` matching the dedicated verifier secret
  on the approved Production deployment. Set a strong random value in Vercel
  during an authorized deployment and retain it in the private operator
  environment. Enable the standard `VERCEL_DEPLOYMENT_ID` system variable for
  that deployment.
- `NEON_API_KEY`, `ATMO_PRODUCTION_NEON_ORG_ID`,
  `ATMO_PRODUCTION_NEON_PROJECT_ID` and `ATMO_PRODUCTION_NEON_BRANCH_ID`
  for the approved branch in the Vercel-managed Neon organization. Personal or legacy MassageLab projects
  serve different databases.
- `DATABASE_URL` and either `DIRECT_URL` or `DATABASE_URL_UNPOOLED` from the
  approved Production connection configuration for this release. The pooled
  and direct URLs must select the same database. Use a direct credential with
  only the read access needed for the catalog query.

The check resolves the live Vercel alias and compares its build-recorded
database fingerprint to the supplied URLs. The live runtime independently
checks its own Prisma connection and deployment ID before the CLI confirms
the Neon project, branch, and database schema. The direct connection checks
catalog access in a read-only transaction. The runtime verifier compares
the application's configuration and replies with a status code. The direct
catalog check is the only PostgreSQL query in this preflight.

The Production migration gate records the fingerprint after Prisma confirms
migration status and the build URLs identify the same Neon database. If the
build log reports that target evidence is unavailable, correct the pooled
and direct build configuration before rebuilding. Older deployments without
this check also need an approved replacement that records the fingerprint
before fixture writes.

## Production Migrations

Run migrations as a deploy step before serving new code:

```bash
npm run prisma:migrate:deploy
```

Do not run migrations from `next build`.

Every build runs `npm run production:migrations:check` before Prisma client
generation. The command is a no-op unless `VERCEL_ENV=production`. In Vercel
Production it requires `DIRECT_URL` or `DATABASE_URL_UNPOOLED` and runs only
`prisma migrate status`; it never applies or resolves a migration. A missing
direct connection, status failure, or pending migration fails the new build so
the previous healthy Production deployment remains active.

When the gate fails:

1. Review the exact committed pending migrations.
2. Obtain explicit authorization for the Production database write.
3. Confirm that `DIRECT_URL` or `DATABASE_URL_UNPOOLED` contains the direct
   maintenance connection, then run the deploy without allowing Prisma's
   pooled `DATABASE_URL` fallback:

   ```bash
   DIRECT_URL="${DIRECT_URL:-$DATABASE_URL_UNPOOLED}" npm run prisma:migrate:deploy
   ```

   Stop if both direct variables are empty; never substitute the pooled
   runtime `DATABASE_URL` for this recovery procedure.
4. Run `npm run production:migrations:check` with the Vercel Production
   environment and confirm it passes.
5. Redeploy the same reviewed commit and complete authentication plus affected
   feature smoke checks.
