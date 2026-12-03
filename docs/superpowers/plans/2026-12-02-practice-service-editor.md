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
