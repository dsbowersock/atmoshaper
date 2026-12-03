# Public booking and Supporter practice access, batch 3

Continue `codex/web-practice-138` from `100fcc62` after verifying live `origin/main` at `366e90ec`. GitHub shows all 18 sub-issues open. #140 is still the tracker blocker for #141 and #150, and the local integration already contains #140. [Spec #138](https://github.com/dsbowersock/atmoshaper/issues/138) · [Booking pages #141](https://github.com/dsbowersock/atmoshaper/issues/141) · [Supporter practice access #150](https://github.com/dsbowersock/atmoshaper/issues/150)

## Public booking and roster

1. Reuse the existing Calendar booking policy, service, availability and appointment submission paths. Check current ownership on preview and publication, and require a bookable service and a real open slot before publishing.
2. Bind published practitioner pages to selected current practice members. Keep practice and practitioner links stable through display-name edits and keep existing branded booking addresses working.
3. Verify public or private visibility, draft preview, roster selection, and both automatic acceptance and manual review through synthetic booking journeys.

## Supporter practice access

1. Use feature keys for current and new active Supporters. Keep Clock, premium backgrounds and existing permanent purchases available under their established access rules.
2. Let people use personal features before enabling client scheduling. Preserve existing basic and legacy capabilities and paid billing reconciliation.
3. Check the relevant owner's feature and the acting account's role independently where shared practice actions require both. Verify inactive memberships and denied roles with synthetic accounts.

## Integration checkpoint

Integrate the two ticket branches, verify any schema changes on disposable local data, and review the combined diff against the repository standards and both tickets. Verify application routes, entitlement behavior, local browser journeys, and the separate role and ownership boundaries. Draft PR publication, merge to `main`, deployments and live provider changes require separate authorization.

The owner confirmed a seven-day invitation lifetime. Resending creates a new link with its own seven-day lifetime. The provisional mail cap allows ten new-send or resend email attempts by the same sending account within one 24-hour rate-limit window. The cap and the permanent collection offer configuration are separate release decisions. For the collection, the price is the one-time amount charged for the bundle, and the eligible backgrounds are the specific titles included in it at checkout.

## Implementation and review

- #141 uses the existing booking sequence planner and Calendar appointment transaction. Owners choose and save the public roster before first publication. A private preview can use real availability before the page is published. The migration preserves explicit legacy booking settings and enables the compatibility policy only for previously configured branded addresses that had no policy.
- #150 gives active current and new Supporters separate feature keys for client scheduling and practice invitations. A shared practice uses the practice creator's membership while that person is an Owner. When the creator is no longer an Owner, a sole current Owner can qualify the practice. Ambiguous ownership leaves the shared paid feature unavailable. The invitation sender also needs the invitation feature and the Owner role.
- The qualifying membership controls new online appointments, including conversion from waitlist interest. Basic and manual Calendar flows and management of existing appointments retain their existing permission checks.
- The first review correction binds a submitted selection to the ordered therapist, service and time for each item and preserves exact committed replays. It also requires an explicit roster on new publication and looks up the full saved practice slug on legal and therapist URLs.
- The follow-up requires newly submitted bookings to match the approval status displayed by the picker. An exact committed request can still replay after staff changes its status. Refresh suppresses only the rejected assignment and approval status for that selection while the old result may remain in cache. If no other option is visible, the picker offers a recheck until it can report actual availability.
- The availability outage fallback can reuse a previously cached option for a service whose visibility changed. That service-visibility behavior predates this batch and remains open separately from the new stale-selection recovery.

## Verification

- The final code at 867ecb21 passed 1,050 focused tests across 68 files, plus 22 admin and mail-ceiling checks. Changed-file ESLint passed for all 40 changed JavaScript and TypeScript files. The earlier full repository lint passed on the first grouped review commit. Prisma generation and schema validation passed, and the schema was unchanged by the review follow-ups.

- The provider-inert Browser QA production build and its TypeScript check passed on the final code. Playwright passed 14 desktop and mobile Chromium cases. Six private database-backed membership return cases were skipped under the provider-inert configuration. The two independent review passes verified the scoped corrections.
- A disposable localhost PostgreSQL 17 instance applied the publication migration after the 49-migration baseline. Synthetic fixtures preserved configured legacy branded addresses and established billing IDs. The fixture covered current and new Supporters, legacy Therapist and Practice memberships, basic accounts, and lapse and restored access. The public booking actions verified owner-only draft preview, saved roster and service prerequisites, real available times, stable URLs, persisted automatic and manual outcomes, and exact replay without a second appointment. External provider adapters were inert. The disposable cluster was stopped and removed.
- The separate Calendar process harness passed 46 cases with one platform skip.

## Local dependency checkpoint

GitHub still shows all 18 sub-issues open. #141 unlocks #142 and #143 on the integration branch. #150 unlocks #154 and, with #151 already integrated, #152. Those four tickets need a separate batch decision. Draft PR publication also needs separate authorization because a push can trigger Vercel Preview. [#142](https://github.com/dsbowersock/atmoshaper/issues/142) · [#143](https://github.com/dsbowersock/atmoshaper/issues/143) · [#152](https://github.com/dsbowersock/atmoshaper/issues/152) · [#154](https://github.com/dsbowersock/atmoshaper/issues/154)
