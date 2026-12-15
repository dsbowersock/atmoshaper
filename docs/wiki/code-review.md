# Code review before publication

Codex and CodeRabbit provide separate review perspectives. Require substantive
review of the application source being shipped, then ordinary tests and release
verification. A green CI run or a skipped CodeRabbit check does not establish
that second review.

## Ordinary pull requests

Receipt-only closeout can reuse unchanged application coverage. Record authentication and quota blockers, and use the configured reviewers for any missing source range. See [release resume and receipt archiving](release-workflow.md#review-and-ci) for the commands and the scoped Clock snapshot policy.

1. Identify the current PR head and changes. Read the actual review receipt,
   reviewed commit range, selected paths and any unavailable files.
2. If CodeRabbit skips automatic review and no completed initial PR-range review
   exists, explicitly request `@coderabbitai full review` through its existing
   GitHub app. Use `review` for a later correction range only when the earlier
   PR changes already have completed evidence. Do not interpret a skipped check as approval.
   The owner has requested this review workflow; requesting a review does not
   authorize CodeRabbit Autofix or provider changes.
3. Check that the completed receipt covers the current source files. An old review
   may support unchanged reviewed changes, but it does not cover later edits. Keep missing
   or partially processed files as gaps. Preserve the actual receipt and source
   identity in the release evidence.
   A zero-issue review can finish by updating the bot's walkthrough comment rather
   than creating a PR review submission. Accept its explicit completed outcome,
   range and file list, supported by the finished acknowledgement or exact-head
   reviewed-coverage metadata. Do not count in-progress or rate-limited comments
   merely because they already contain a selected-file list. When comparing
   receipts, a matching head blob is insufficient if its review base already
   contained unreviewed code. Retrospective proof needs a complete chain of
   reviewed content transitions from the inherited pre-change baseline, or a
   wider reviewed range covering the gap. A newer comment about an older
   version does not revoke an otherwise complete reviewed chain.
4. Consolidate Codex and CodeRabbit issues. Verify each against current behavior,
   fix supported problems with focused tests, and record why others are deferred.
5. Obtain one bounded correction follow-up and current-head CI before merge.
   Report a new serious blocker explicitly; retain unrelated or speculative
   suggestions in a backlog. Avoid an automatic review/rewrite loop.

The GitHub `AtmoShaper main PR checks` ruleset requires a pull request,
resolved review conversations, and passing `qa` on main. The
`AtmoShaper review coverage` workflow uses trusted main code and posts a
status to the checked PR head. It verifies a completed Codex receipt for that
head and CodeRabbit's reviewed source transitions starting at the actual merge
base. Open **Details** on the status for the Actions summary with the checked
head and merge base, any uncovered paths and the next action. If a completed
Codex machine receipt leaves both findings fields null, the check requires the
same GitHub app’s fresh public receipt for the exact commit and verifies that
Codex left no findings on that commit or unresolved review threads. Missing or conflicting evidence keeps
the gate closed. The step log
has the full lists. Rerun from GitHub Actions if a receipt or correction has
arrived without triggering a check. Prose-only changes are exempt from app receipts
under this check.

After this workflow reaches main, verify a passing reviewed PR and a failing
stale or incomplete receipt before adding `AtmoShaper review coverage` as a
required status in the ruleset. Until then, confirm both reviewers' receipts
using the ordinary PR steps above. Existing CLI review receipts remain eligible
for manual evidence under the documented coverage procedure. Verify how those
receipts will be recorded in GitHub before requiring the automated status on a
PR that relies on them.

CodeRabbit's [official manual-review guidance](https://kb.coderabbit.ai/articles/8856795235-how-do-i-activate-coderabbit-pro-for-my-open-source-project)
explains why a public repository with fewer than ten stars can require manual
triggering. This was the observed skip reason on recent AtmoShaper PRs. No billing
upgrade or settings change is needed merely to request that existing app's review.

## Retrospective batches and CLI

Use the existing Ubuntu CLI through WSL; a Windows linked-worktree Git pointer
requires an isolated Linux clone. Confirm authentication and use the relevant
`AGENTS.md` as review context. A saved login may still return
`reauthentication_required` when the service starts a review. That is an unfinished
review, not a successful zero-issue result. Complete private authentication before
retrying; never reuse an expired callback or ask for tokens in chat.

The [bounded coverage campaign](../superpowers/plans/2026-11-21-bounded-coderabbit-coverage.md)
freezes the shipped source, identifies missing reviewed versions, and prepares
five exact-diff cohorts. Keep review-only commits local and never deploy them.
Verify completion and actual reviewed paths against each manifest. Keep inherited
baseline code separate from later shipped changes, and distinguish coverage from
a guarantee that the code contains no bugs. Quota or authentication problems must
remain visible; they do not authorize paid credits or a new key.

Review approval is one release gate. It does not itself authorize publication,
database/provider changes, live email or payment activity.

CodeRabbit's [command reference](https://docs.coderabbit.ai/reference/review-commands)
distinguishes incremental `review` from a fresh `full review` of the PR. See the
[finite range-proof correction](../superpowers/plans/2026-11-21-coderabbit-range-proof.md)
for the November 21 audit correction and its fixed 60-path backfill.

## Owner review of the two Clock snapshots

PR #262 includes two picker PNGs that CodeRabbit excludes. After inspecting both
snapshot diffs and the browser QA evidence, the repository owner can post
`@atmoshaper-review approve-clock-snapshots FULL_HEAD_SHA` as the entire PR
comment. The trusted check records the comment for the desktop and mobile
`background-labels` snapshots at that exact head. A new head needs a fresh
approval, and deleting the comment withdraws its evidence. Existing Codex and
CodeRabbit requirements apply to the rest of the PR.
