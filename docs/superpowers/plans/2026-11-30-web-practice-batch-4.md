# Cross-practice availability and member handoff

Batch 4 continues the local integration branch from `6e37b5c3`. Live `origin/main` is `366e90eceaac1c67476f8dbccccc26485c7af576` and GitHub lists all 18 sub-issues as open. #141 is the recorded blocker for both tickets and is present in the local integration. [Spec #138](https://github.com/dsbowersock/atmoshaper/issues/138) · [Availability #142](https://github.com/dsbowersock/atmoshaper/issues/142) · [Member handoff #143](https://github.com/dsbowersock/atmoshaper/issues/143)

## Availability

1. Preserve the distinct service and availability rules for each practice. Share only the busy intervals needed to prevent overlaps for the same practitioner.
2. Verify by-time assignment, direct therapist selection, and the final date, service and practitioner used to create an appointment.
3. Exercise ordinary and concurrent booking on disposable PostgreSQL and independently verify that availability responses and practice workspaces omit private details from other practices.

## Member handoff

1. Verify current Owner authorization for removing a member and current membership when accessing the workspace or publishing an appointment.
2. Keep practice-owned appointments in the original practice for owner resolution. Transfer practitioner-owned appointments to the independent workspace when available, with a pending path when setup is incomplete.
3. Preserve the original appointment and merchant records. Carry the minimum operational details and verify client notices and confirmation when terms change.

## Checkpoint

Use synthetic data and inert providers for tests, review the combined diff, and integrate only these tickets locally. Draft publication, merge to main, deployment, and live provider changes each need approval. #144 depends on both tickets. #156 also depends on #155.

## Local database evidence

- PostgreSQL 17 applied the 50-migration baseline and seeded two practices with separate hours for one therapist. Before #142, the second practice offered a time that an appointment had already occupied in the first.
- After #142 and its retry follow-up, the real public booking action accepted exactly one overlapping request and accepted both simultaneous requests at distinct times. The raw Prisma adapter surfaces this lock contention as a structured SQLSTATE 40001 inside P2010. The transaction now retries that exact outcome. The other practice's availability omitted the occupied interval and the booked client's details.
- The second migration preserved the original appointment and defaults existing bookings to practice ownership. In a native database clone, the actual actions exercised mutual ownership, immediate membership and roster removal, owner resolution, pending independent setup, a stale venue proposal, account confirmation, and guest confirmation with a synthetic delivery adapter.
- Independent Spec and Standards review identified gaps in transferred request approval, in-flight staff authorization, guest receipts, and pre-dispatch notice recovery. A native test reproduced an unauthorized member action advancing the therapist's schedule revision. Corrections are verified separately against the final code.

## Review disposition

- Transfer confirmation and appointment approval are separate. The independent practitioner can approve or decline a transferred request or cancel a confirmed appointment from its handoff. This milestone preserves the original appointment time. The receipt shows the accepted time in UTC, venue, and charging business without re-enabling confirmation.
- Authorization checks precede any write-producing practitioner lock. The transaction rechecks current access, and a denied recheck rolls back. The affected staff booking, class, reminder, and public booking settings paths recheck their permissions under the practice lock used by removal.
- Reassignment checks provider eligibility and the original appointment's resources. Historical room rows remain linked to the original event, and a confirmed transfer releases their active source hold. The shared therapist remains busy.
- Handoff mail uses a durable claim and can retry only when the prior attempt is known to have stopped before dispatch. Live email is disabled pending release approval. Same-owner cancellation uses the established Google Calendar mirror path. Cross-owner Google Calendar reconciliation remains a separate provider gate.

## Final local verification

- Code at `a557ddaa` passed 816 focused tests across 63 files, changed-file ESLint for all 42 JavaScript and TypeScript files, and Git diff checks. The independent Spec and Standards reviewers cleared the scoped follow-up.
- Prisma generation and schema validation passed. A disposable upgrade applied all three Batch 4 migrations and reached 53 migrations. The final database exercise checked overlapping and non-overlapping booking races, exact staff revocation during an in-flight write, mutual booking ownership, pending setup, venue changes, destination approval, source-room release with history, provider-inert notice recovery, and an exact guest receipt after approval. The disposable cluster and clones were removed.
- The separate Calendar process harness passed 46 checks with one Windows platform skip.
- The provider-inert production build and TypeScript check passed. Playwright passed all 12 desktop and mobile Chromium booking cases. Loopback smoke checks verified the guest route cannot show a spoofed confirmation and the account handoff view requires sign-in.
