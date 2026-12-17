# Signed-in browser CI and review evidence

## Implementation

1. Reuse the existing loopback PostgreSQL container, migration and proxy for
   transferred approval and the signed-in Settings and Calendar journeys.
   Select desktop and phone runs from the existing Playwright lane manifest.
   Keep the focused transferred-approval command available for local callers.
2. Verify the JSON result for each assigned journey. The disposable step must
   fail if a journey is missing, duplicated, skipped or fails its final attempt.
   Keep the existing QA aggregation and database target guard in place.
3. Report rejected CodeRabbit evidence with the exact range when available, a
   bot item ID and a fixed reason. Keep source transitions limited to completed
   receipts with matching range and file evidence. Check the PR #273 architecture
   summary, skipped and rate-limited receipts, and successful coverage chains.

## Verification

Run the CI harness and review gate unit tests. Exercise the focused runner on
desktop and phone using the authorized disposable database. Confirm hosted jobs
report the expected cases and the same QA aggregate requires their success.
Review this PR through the existing coverage policy. Merge and deployment
require separate authorization.
