# CI and PR Checks

This guide explains the checks that run for a pull request and for a push to
`main`. It is an operator guide for the repository-owned CI workflow, not a
replacement for reviewing a change or its external provider statuses.

## What happens on a pull request

All CI jobs use Ubuntu 24.04 explicitly. The pinned Playwright 1.60 package
cannot install Chromium dependencies on Ubuntu 26.04, which `ubuntu-latest`
selected in the November 18 run. Keep the supported runner until a separately
validated browser upgrade changes that requirement.

The CI workflow has three independent starting jobs. **Code quality** installs
dependencies, validates and generates Prisma, then runs lint, typecheck, and
the CI Node suite. **Offline background browser** runs the signed renderer
acceptance fixture in its own job and captures synthetic diagnostics when a
renderer fails to mount. **Browser build** independently installs dependencies, restores the
Next.js build cache, generates Prisma, builds the application, and uploads the
runtime output as an artifact.

After **Browser build** succeeds, **Browser QA** starts a four-lane matrix. Each
lane downloads that same build artifact and runs only its assigned Playwright
project/spec pairs. `tests/browser/ci-lanes.mjs` is the canonical lane owner:
it validates that the four lanes cover every ordinary desktop- and
mobile-Chromium project/spec pair exactly once. Keep that manifest as the source
of truth for project/spec assignments, and keep the workflow matrix lane IDs
synchronized with its validated lanes without duplicating the assignment map.
The 40-minute lane cap covers hosted setup, the rerun-only fallback build, and
diagnostic upload.

The final `qa` job runs after `code_quality`, `offline_background_browser`,
`browser_build`, and the four-lane `browser_qa` matrix have concluded. It succeeds only when every
upstream result succeeded, giving pull requests one stable repository-owned QA
result.

## Repository-owned checks

| Check | Owner | Purpose | Local command | A failure usually means |
| --- | --- | --- | --- | --- |
| Dependency install | `code_quality`, `browser_build`, and each `browser_qa` lane | Reproduce the lockfile dependency graph. | `npm ci` | The lockfile, package manifest, registry access, or platform dependency setup is inconsistent. |
| Prisma validation | `code_quality` | Validate the Prisma schema before code-quality checks. | `npm run prisma:validate` | The schema is invalid or the checked-in Prisma configuration is inconsistent. |
| Prisma generation | `code_quality`, `browser_build`, and each `browser_qa` lane | Generate the Prisma client needed by following commands. | `npm run prisma:generate` | Prisma generation cannot produce the client from the current schema and dependencies. |
| Lint | `code_quality` | Enforce repository lint rules. | `npm run lint` | A source or configuration lint rule is violated. |
| Typecheck | `code_quality` | Check TypeScript without emitting output. | `npm run typecheck` | A type contract or TypeScript configuration is invalid. |
| Node tests | `code_quality` | Run Node tests apart from the isolated offline renderer fixture. | `npm run test:ci-node` | A tested behavior or test environment assumption failed. |
| Offline background browser | `offline_background_browser` | Mount all bundled renderers and verify signed offline access, expiry, revocation, and replay. | `npm run test:offline-background-browser` | For renderer-loop failures, check the renderer ID, console errors, and screenshot in the artifact. For setup, receipt, reload, and expiry failures, check the job log. |
| Next build | `browser_build` | Build the production application used by browser QA. | `npm run build` | A production build, static generation, or build-time dependency failed. |
| Browser QA | `browser_qa` matrix | Run the exact Playwright partition against the built runtime. | `npm run test:browser` | The assigned browser behavior failed, the lane mapping is invalid, or browser/runtime setup failed. |
| Final `qa` | `qa` | Aggregate Code quality, Offline background browser, Browser build, and all Browser QA lanes. | Run the preceding commands and all four lane discoveries described below. | At least one upstream repository-owned result was not successful. |
| Native Android build and Home journey | `native_home` in the Android workflow | Lint and assemble the debug and test APKs, then exercise native Home and legacy-link Back on a fresh Android 35 emulator. | `npm run android:build` and target the synthetic emulator for installed-app instrumentation. | Android build, lint, emulator setup, or an installed-app navigation assertion failed. |
| Native Android installed tools | `native_home` in the Android workflow | Lint and assemble the debug and test APKs, then run the installed-tool instrumentation on a separate Android 35 emulator. | `npm run android:build` and target the synthetic emulator for installed-app instrumentation. | Android build, lint, emulator setup, or an installed-tool assertion failed. |

The Android workflow reports a separate result for each check. The retained-APK upgrade with
downloads, settings, and a planner draft runs through the
[guarded local Android fixture](../../native/android/README.md#build-and-acceptance).

## External checks

| Check or signal | What it covers | Relationship to repository QA |
| --- | --- | --- |
| CodeQL | GitHub's default analysis of Actions and JavaScript/TypeScript. | Valuable security analysis, but not a replacement for repository QA. |
| Vercel | Preview deployment build and preview status. | Deployment feedback, not a replacement for repository QA. |
| CodeRabbit | Automated code-review status and findings. | Review feedback, not a replacement for repository QA. |
| Dependabot | Dependency update and security-update signal. | Informational for this lane; it is not a current `qa` gate. |
| `npm audit` | Dependency advisory signal that can be run locally. | Informational for this lane; it is not a current `qa` gate. |

### CodeRabbit review for an exact commit range

1. Finish the relevant local checks and note the GitHub PR, repository visibility,
   base SHA, and candidate head SHA. Verify that the base is an ancestor of the
   head and confirm that the source-transfer approval covers that committed range.
2. Make a clean checkout of the approved head from GitHub. On Windows, use the
   authenticated CodeRabbit CLI in Ubuntu WSL and a checkout on the WSL
   filesystem. Confirm the checked-out SHA, comparison base, and clean status
   before running `coderabbit review --agent --committed --base-commit "$review_base"`,
   with `review_base` set to the approved base SHA. If the CLI needs a branch
   name, set `coderabbit.baseBranch` in this checkout to a local branch pinned
   to that SHA. Keep review output outside the checkout and save it before the
   temporary checkout is retired.
3. Record the exact range, exit status, and terminal review result. A successful
   CLI review has a `review_completed` result. Verify each issue against the
   code, then link the disposition and relevant checks from the PR. When the
   hosted bot shows **Skipped**, identify the completed CLI review and its range
   in the PR. [Stage 1 example](https://github.com/dsbowersock/atmoshaper/pull/136)
4. If corrections change the head, name the range from the last covered commit
   through the corrected head. Confirm the approval covers that range before
   submitting it and record the outcome alongside the original review.

## Caching, artifacts, retries, and cancellation

- **Next.js cache:** Browser build restores and saves `.next/cache` using the
  lockfile and relevant application/configuration sources in its cache key. The
  cache speeds builds; it is not the browser runtime artifact.
- **Runtime artifact:** Browser build uploads `.next` excluding `.next/cache`.
  The artifact is named for the commit and run attempt, retained for one day,
  and downloaded by every Browser QA lane. GitHub can make artifacts from an
  earlier attempt unavailable when a rerun starts. The first attempt therefore
  remains fail-closed on download failure, while a later attempt may run the
  existing `npm run build:browser-qa` owner only when its current-attempt
  download fails. A successful download never rebuilds.
- **Diagnostics:** Every Browser QA lane uploads `test-results` even on
  failure. These diagnostics are retained for seven days when present.
- **Retries:** Playwright retries a failed test once in CI and captures a trace
  on the first retry; local runs do not retry by default.
- **Cancellation:** A newer run for the same pull request cancels the earlier
  in-progress pull-request run. Pushes to `main` execute the identical workflow
  without that pull-request cancellation behavior.

## Verified hosted proof

PR [#185](https://github.com/dsbowersock/massagelab/pull/185) proved the
four-lane workflow on **2026-08-17**. The measured and substantively reviewed
implementation head was
`728eaa405e5e1a00730ece36dd0a43b2db460547`; its hosted CodeRabbit review
reported no actionable comments, and all six earlier review threads were
resolved.

The accepted window is one genuine cold-cache attempt plus two exact-primary
warm-cache attempts of workflow run `32039251082`. Runner-to-`qa` time starts
at the earliest runner job start and ends when the final `qa` job completes.
Created-to-completed time is included separately so GitHub scheduling overhead
is not hidden.

| Sample | Cache truth | Runner to `qa` | Created to completed | Lane 1 | Lane 2 | Lane 3 | Lane 4 | Discovery | Playwright retries/flaky |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| [Cold attempt 4](https://github.com/dsbowersock/massagelab/actions/runs/32039251082/attempts/4) | Exact primary miss, then saved | 8m 58s | 9m 03s | 242s | 297s | 316s | 325s | 64 + 94 + 61 + 91 = 310 | None |
| [Warm attempt 5](https://github.com/dsbowersock/massagelab/actions/runs/32039251082/attempts/5) | Exact primary hit; restored; not saved again | 8m 50s | 8m 55s | 288s | 291s | 284s | 322s | 64 + 94 + 61 + 91 = 310 | None |
| [Warm attempt 6](https://github.com/dsbowersock/massagelab/actions/runs/32039251082/attempts/6) | Exact primary hit; restored; not saved again | 9m 00s | 9m 05s | 294s | 289s | 291s | 328s | 64 + 94 + 61 + 91 = 310 | None |

The cold attempt saved cache ID `6717066121` on
`refs/pull/185/merge` with exact key
`Linux-nextjs-v2-ea0d7ec4cf282d6484fea20f7dac1c509262bb552d7edb51a478fae207f58a6d-80155ab642316c11edc611aa7901b1ae4429682099990c5451ff34881e5cec7c`.
Both warm attempts restored that complete primary key. Per-lane browser-step
medians across the accepted window are `288 / 291 / 291 / 325s`; the approved
spread calculation is `(325 - 288) / 288 = 12.85%`, below the 20% limit. Every
sample was green, preserved all 310 ordinary tests in nine spec files, stayed
below 13 minutes, and contained no Playwright retry or flaky marker. Compared
with the observed roughly 25-minute sequential baseline, the verified healthy
runner-to-`qa` window is 8m 50s to 9m 00s.

Two earlier cold attempts are deliberately excluded from the accepted window:

- [Attempt 2](https://github.com/dsbowersock/massagelab/actions/runs/32039251082/attempts/2)
  failed before lane 4 could start Playwright because GitHub codeload returned
  HTTP 429 while downloading the pinned `actions/download-artifact` archive.
- [Attempt 3](https://github.com/dsbowersock/massagelab/actions/runs/32039251082/attempts/3)
  failed at the same hosted setup boundary for lane 2 after three HTTP 429
  responses. A 37-minute cooldown preceded accepted cold attempt 4.

Those were GitHub-hosted infrastructure failures, not application or test
failures. Each was a real cache miss/save but lacked full 310-test execution,
so neither is labeled as an accepted cold sample. Their created caches were
deleted individually with explicit authorization before the next cold attempt.

## 2026-09-06 rerun-resilience maintenance

Layer D main run `34025979327` supplied the current maintenance evidence. Its
first attempt lost about five minutes to hosted checkout retries and lane 1 hit
the 20-minute whole-job cap without an application assertion failure. A
failed-job-only second attempt retained the successful Browser build but
advanced `github.run_attempt` for the consumer, so the lane requested an
artifact its skipped producer had never created. The authorized full third
attempt rebuilt the matching artifact and all jobs passed.

The maintenance candidate keeps attempt-qualified artifacts, makes only later
attempts eligible for a fallback `build:browser-qa`, and raises the whole-job
cap to 25 minutes. Exact hosted browser-step timings on the successful third
attempt were `17m50s / 13m07s / 15m58s / 8m11s`; lane 1 owned both mobile App
Shell and desktop Anatomime. The canonical manifest therefore moves only mobile
App Shell to lane 4. Local exact-once and discovery evidence is green, but
hosted proof remains required: first pass normal PR CI, then explicitly rerun a
successful Browser QA job and confirm that the skipped producer leads to one
fallback build followed by passing Browser QA and aggregate `qa`.

## Diagnosing a browser-lane failure

Start with the failing lane number and its `browser-diagnostics` artifact in
the workflow run. The lane ID maps to its projects and spec filenames only
through `tests/browser/ci-lanes.mjs`; inspect that file to identify the exact
assignment. Then reproduce the project/spec locally. For example:

```powershell
$env:PLAYWRIGHT_CI_LANE = "3"; npm run test:browser
Remove-Item Env:PLAYWRIGHT_CI_LANE
npx playwright test tests/browser/background-commerce.spec.ts --project=mobile-chromium
```

Use `npx playwright test --list` before an expensive run when confirming a
partition. Always remove `PLAYWRIGHT_CI_LANE` after a lane-scoped command so
ordinary local discovery returns to the full project matrix.

## Current enforcement

This is a verified snapshot dated **2026-08-16**, not a permanent guarantee:
the current GitHub repository ruleset blocks deletion of the default branch and
non-fast-forward updates, but does not currently require status checks. In
particular, it does not require `qa`, CodeQL, Vercel, or CodeRabbit to pass
before merge. Changing that enforcement is a separate repository-governance
decision after the workflow has proven stable.

## Local Calendar acceptance process control on Windows

The receipt-bound Calendar acceptance launcher requires PowerShell 7 (`pwsh` on
`PATH`) on Windows. It checks the .NET descendant-termination capability before
starting an owned worker; unavailable control fails before worker launch. The
fixed local helper receives only the owned PID, excludes application/provider
credentials and has a three-second execution bound. Existing five-second
cancellation and cleanup-watchdog tests remain unchanged. POSIX hosts retain
their owned process-group termination and escalation path.

Run `npm run test:calendar-application-acceptance` with invented fixtures for
local verification. This command does not authorize live Calendar/provider work.
The [October 23 shutdown audit](../audits/2026-10-23-calendar-windows-shutdown.md)
records the Windows reproduction, repair, scope and remaining Linux evidence.
