# Practice service editing and booking time

[Issue #171](https://github.com/dsbowersock/atmoshaper/issues/171) covers the practice catalog and the existing public booking flow. The integration base is `366e90ec`. Keep this candidate local for owner review.

## Implementation order

- [#172](https://github.com/dsbowersock/atmoshaper/issues/172) owns variant input, validation, the shared 30-variant ceiling, stable identity, and save-and-reopen behavior.
- [#174](https://github.com/dsbowersock/atmoshaper/issues/174) owns workspace-scoped category search, creation, normalized name reuse, and existing assignments.
- [#175](https://github.com/dsbowersock/atmoshaper/issues/175) owns resource selection by identity, normalized creation, and booking conflicts across all required resources.
- Start these three tickets in parallel. Integrate #172 before starting [#173](https://github.com/dsbowersock/atmoshaper/issues/173), which owns the editor timing preview and the client arrival and finish semantics across the picker, booking validation, summaries, and existing confirmations.

## Client and provider timing for #173

- Place the offered start on the practice's client arrival grid. Availability checks begin before the arrival by the prep buffer and end after service, processing, and cleanup. Keep add-ons in their existing reserved sequence and send only the client intervals through the public availability endpoint.
- Save the new public appointment's arrival and finish in its appointment row. Its provider event and each required resource booking carry the full occupied interval. Final booking reuses the availability calculation and rechecks the occupied interval under scheduling locks. Manual approval and calendar moves continue to check the full reserved interval. Existing rows and service snapshots retain their saved times.
- Show the arrival and finish in the existing request response, exact replay, and client Wellness summary. Keep the immediate confirmation on the viewed booking route so alias navigation does not lose it. The per-variant editor preview shows the same duration and total reservation in whole minutes. Changes require no database migration.

## Verification

Use synthetic data to save and reopen 30-, 60-, and 90-minute options. Check the 30-row limit for both entitlements, rejected and recoverable saves, explicit zero versus blank price, and workspace isolation. Verify category and resource choices survive an unrelated edit. Exercise client booking with a 30-minute service, a 45-minute cleanup buffer, prep and processing conflicts, and an existing add-on. Check stale availability for each required resource and preserve existing appointment snapshots and reservation times.

Run focused catalog, availability, booking, and browser coverage alongside repository lint, type checking, and build checks. Review the integrated diff against the spec and repository standards, group supported fixes, and rerun affected checks. Record verification gaps for owner review. Any schema migration belongs in the local candidate and requires separate approval to apply to a hosted database.

## December 3 local verification

The reviewed application source is `dbc5a8fc`. Independent Codex Standards and Spec passes reviewed the integrated range from `366e90ec`, and a follow-up reviewed the corrections. The changes preserve legacy reservation lengths, distinguish partial resource assignments, keep drafts after an expected save rejection, and reconcile saved identities on consecutive edits. Booking checks cover before-buffer and processing occupancy, two required resources, existing sequence grid rules, midnight, and both occurrences of a repeated local hour.

The local build, TypeScript, ESLint, Prisma validation, and all 304 focused tests passed. The exact-head desktop and mobile Chromium run passed all ten cases, including the owner-to-buyer journey and rejected-save recovery. The synthetic action fixture ran the save-and-reopen path for 30 variants with both free and full scheduling access and rejected row 31. The authorized loopback PostgreSQL migration check preserved a long legacy label through backfill. Earlier disposable migration checks covered historical snapshots, workspace isolation, and concurrent category creation. The database-backed Chromium fixture uses a temporary PostgreSQL adapter in a separate local worktree. The application retains its production adapter.

The broad repository run started from `a8c4a103` while the final review corrections were being prepared. It finished with 6,002 passes, ten skips, and zero failures. The final application commit has its own focused checks, build, and browser run recorded above.

For owner review, the source, application checks, and category migration are local. No hosted checks, external CodeRabbit review, hosted migration, or release was requested for this private candidate.

## December 3 pull request reconciliation

[CodeRabbit's completed review](https://github.com/dsbowersock/atmoshaper/pull/176#issuecomment-7381482827) on the original draft raised four fixes. A new booking clears the prior receipt. A declined request replay returns a conflict. An inactive inherited resource blocks the addition of a variant with recoverable feedback. A rejected editor request preserves the draft for retry.

The integration uses the current payment pilot access, selection checks, frozen merchant terms, and prepayment redirects. It keeps client times on appointments and the full reservation on calendar events and resource bookings. Scheduling locks, prepayment sweeps, and overlap checks use the reserved interval.

The follow-up keeps payment authorization windows, expired hold sweeps, and connected calendar checks aligned with the occupied calendar event. Exact payment retries continue to the recorded payment page. Booking results carry their own request ID so a previous success cannot reappear during a later failed submission. The synthetic browser owner has the scheduling entitlement now required by main.
