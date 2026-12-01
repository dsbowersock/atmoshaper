# Practice invitations and permanent background collection, batch 2

Continue `codex/web-practice-138` from `1b558840`. The live `main` ref is `366e90eceaac1c67476f8dbccccc26485c7af576`. The tracker has 18 open sub-issues. #139 and #151 remain open on GitHub and are integrated locally as the prerequisites for this batch. [Spec #138](https://github.com/dsbowersock/atmoshaper/issues/138) · [Invitations #140](https://github.com/dsbowersock/atmoshaper/issues/140) · [Permanent collection #153](https://github.com/dsbowersock/atmoshaper/issues/153)

## Practice invitations and selection

1. Reuse current Calendar role checks and account identity. Scope issuing, resending and revoking to the inviting practice owner. Bind acceptance to the intended verified address and consume the invitation with membership creation in one transaction.
2. Validate the selected practice against current membership and carry it through Calendar and management navigation. Verify an existing membership, stale or wrong accounts, missing roles, revoked and expired invites, duplicate acceptance and cross-practice access.
3. Exercise synthetic owners, therapists and staff through the real flow and an inert delivery fixture. Retain existing role grants until the release role and entitlement decisions are made.

## Background collection

1. Present the approved offer contents and price before checkout. Use synthetic pricing and catalog fixtures until release configuration is approved. Freeze the displayed item set with the pending commerce order.
2. Use signed fulfillment to grant the exact paid snapshot. Verify that catalog additions, duplicate events and retries leave the acquired set intact. Exercise canonical background access before and after a membership change.
3. Reverse only the affected collection grants. Cover overlaps with individual purchase, credits, membership and any other collection purchases that provide the same background. Preserve exact order and price reconciliation.

## Integration checkpoint

Integrate both local ticket branches, verify migrations and combined runtime behavior, and review the full batch diff for repository standards and spec fidelity. Record the test evidence and the new local dependency frontier. Draft publication, merge to `main`, deployment and live provider operations require separate authorization.

## Verification and release decisions

- The reviewed code at `b9ff522e` passed 1,108 focused tests and six Playwright cases on desktop and mobile Chromium for the collection review, individual checkout, and cancellation return. The Calendar process harness passed 46 cases with one platform skip. Prisma generation and validation, TypeScript, changed-file ESLint, diff checks, and the provider-inert Browser QA build passed. Independent Standards and Spec re-review cleared the scoped corrections.
- The local PostgreSQL upgrade applied both migrations after the 47-migration baseline. It preserved a synthetic practice, its owner role and pay-at-appointment setting, and a prior individual background purchase. Concurrent acceptance of one invitation produced one Staff membership after checks for a wrong account, withdrawn email verification, expiration and revocation.
- The local database exercised a frozen offer and a newer overlapping collection, payment and refund replay, continued ownership from the other collection and an independent purchase, and access through a paid-through membership until it expired. Retirement produced one replacement credit and preserved access to the collection’s other backgrounds. The temporary database was stopped and the synthetic data removed.
- Practice invitation mail defaults off. The provisional invitation lifetime is seven days, and the provisional mail limit is ten attempts per account per day within the existing public email ceiling. The signed-out invitation handoff uses a short-lived encrypted browser cookie and a token-free authentication callback. Local browser verification uses synthetic sign-in and mail delivery.
- The collection defaults off until its eligible background IDs and price are approved. Existing reserved orders resume with their accepted contents and price. Local checkout and settlement use synthetic processor responses. Hosted review and the deployment migration remain release gates.
- #141 and #150 can start from this local branch. GitHub still shows #140 as their blocker. #152 also needs #150. [Booking pages #141](https://github.com/dsbowersock/atmoshaper/issues/141) · [Supporter access #150](https://github.com/dsbowersock/atmoshaper/issues/150) · [Background subscription #152](https://github.com/dsbowersock/atmoshaper/issues/152)
