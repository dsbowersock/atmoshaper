import assert from "node:assert/strict"
import test from "node:test"
import { evaluateReviews, formatReviewSummary, reportReviewStatus, selectSnapshotRun, verifiedSnapshotJob, clockSnapshotAssertionsPassed, browserQaStepLog } from "../scripts/pr-review-gate.mjs"

const base = "a".repeat(40)
const skipped = "b".repeat(40)
const head = "c".repeat(40)
const path = "app/calendar/handoffs/actions.ts"
const git = {
  tree: (sha) => new Map([[path, sha === base ? "before" : sha === skipped ? "unreviewed" : "after"]]),
  isAncestor: (from, to) => [base, skipped, head].indexOf(from) <= [base, skipped, head].indexOf(to),
  resolveCommit: (prefix) => [base, skipped, head].find((sha) => sha.startsWith(prefix)),
}
const codexUser = { login: "chatgpt-codex-connector[bot]", type: "Bot" }
const rabbitUser = { login: "coderabbitai[bot]", type: "Bot" }

const codexApp = { slug: "chatgpt-codex-connector" }

function codexComment({ sha = head, unresolved = false, anyFindings, status = "completed", user = codexUser } = {}) {
  const state = { code_review: { commit_sha: sha, has_unresolved_findings: unresolved, has_any_findings: anyFindings, status } }
  return {
    user,
    performed_via_github_app: codexApp,
    updated_at: "2026-12-03T16:39:00Z",
    body: `<!-- codex-review-state:v1 ${JSON.stringify(state)} -->`,
  }
}

function codexPublicComment({ sha = head, ...metadata } = {}) {
  return {
    id: 401,
    user: codexUser,
    performed_via_github_app: codexApp,
    created_at: "2026-12-03T16:38:58Z",
    updated_at: "2026-12-03T16:38:58Z",
    body: [
      "<!-- codex-review-receipt:v1 -->",
      "Codex Review: Didn't find any major issues. Keep it up!",
      "**Reviewed commit:** `" + sha.slice(0, 10) + "`",
      "<details><summary>About Codex</summary></details>",
    ].join("\n\n"),
    ...metadata,
  }
}

function rabbitComment({ from = base, to = head, note = "" } = {}) {
  const risk = { sourceCommitId: to, coveredCommitId: to, kind: "reviewed" }
  return {
    user: rabbitUser,
    body: [
      `<!-- final_review_risk_coverage:${JSON.stringify(risk)} -->`,
      `Reviewing files that changed between ${from} and ${to}.`,
      '<details><summary>Files selected for processing (1)</summary>',
      `* \`${path}\``,
      "</details>",
      note,
    ].join("\n"),
  }
}

function verify(comments, paths = [path], { reviewThreads, reviews = [], evidenceGit = git } = {}) {
  return evaluateReviews({
    pr: { number: 176, head: { sha: head } }, mergeBase: base, paths, comments, reviews, reviewThreads,
  }, evidenceGit)
}

test("an unresolved current Codex finding blocks a PR despite completed CodeRabbit", () => {
  assert.deepEqual(verify([codexComment({ unresolved: true }), rabbitComment()]), {
    passed: false, code: "Codex still reports unresolved findings", uncovered: [],
  })
})

test("stale or impersonated Codex metadata cannot clear the gate", () => {
  assert.equal(verify([codexComment({ sha: skipped }), rabbitComment()]).passed, false)
  assert.equal(verify([codexComment({ user: { ...codexUser, type: "User" } }), rabbitComment()]).passed, false)
})

test("a fresh authenticated public Codex receipt corroborates a null exact machine disposition", () => {
  const machine = codexComment({ unresolved: null, anyFindings: null })
  const receipt = codexPublicComment()
  const result = verify([machine, receipt, rabbitComment()], [path], { reviewThreads: [] })
  assert.equal(result.passed, true)
  assert.equal(result.codexReviewCommentId, receipt.id)
  assert.match(formatReviewSummary({ head, mergeBase: base, result }), /Codex completed state corroborated/)
  const gap = verify([machine, receipt], [path], { reviewThreads: [] })
  assert.equal(gap.passed, false)
  assert.deepEqual(gap.uncovered, [path])
})

test("a null disposition blocks on missing evidence, wrong app, edits, stale receipts or ambiguous commits", () => {
  const machine = codexComment({ unresolved: null, anyFindings: null })
  const receipt = codexPublicComment()
  const evidence = { reviewThreads: [] }
  const cases = [
    [machine, null],
    [codexComment({ unresolved: null }), receipt],
    [codexComment({ unresolved: null, anyFindings: true }), receipt],
    [codexComment({ unresolved: null, anyFindings: null, status: "running" }), receipt],
    [{ ...machine, performed_via_github_app: undefined }, receipt],
    [machine, codexPublicComment({ sha: skipped })],
    [machine, codexPublicComment({ performed_via_github_app: { slug: "other-app" } })],
    [machine, codexPublicComment({ user: { ...codexUser, type: "User" } })],
    [machine, codexPublicComment({ updated_at: "2026-12-03T16:38:59Z" })],
    [machine, codexPublicComment({ created_at: "2026-12-03T16:31:00Z", updated_at: "2026-12-03T16:31:00Z" })],
    [machine, codexPublicComment({ body: receipt.body.replace("Didn't find any major issues.", "Found an issue.") })],
  ]
  for (const [state, publicComment] of cases) {
    assert.equal(verify([state, ...(publicComment ? [publicComment] : []), rabbitComment()], [path], evidence).passed, false)
  }
  assert.equal(verify([machine, receipt, rabbitComment()]).passed, false, "Inline review evidence was never collected")
  assert.equal(verify([machine, receipt, rabbitComment()], [path], {
    ...evidence, evidenceGit: { ...git, resolveCommit: () => undefined },
  }).passed, false)
})

test("two recent same-head receipts cannot supply a unique Codex conclusion", () => {
  const machine = codexComment({ unresolved: null, anyFindings: null })
  const receipt = codexPublicComment()
  const conflicting = codexPublicComment({
    id: 402,
    created_at: "2026-12-03T16:38:57Z",
    updated_at: "2026-12-03T16:38:57Z",
    body: receipt.body.replace("Didn't find any major issues.", "Found an issue."),
  })
  for (const other of [conflicting, { ...conflicting, body: receipt.body }]) {
    const result = verify([machine, receipt, other, rabbitComment()], [path], { reviewThreads: [] })
    assert.equal(result.passed, false)
    assert.match(formatReviewSummary({ head, mergeBase: base, result }), /Check the current Codex receipt/)
  }
})

test("an exact Codex finding cannot be overridden by an otherwise valid public receipt", () => {
  const receipt = codexPublicComment()
  const machine = codexComment({ unresolved: null, anyFindings: null })
  assert.equal(verify([codexComment({ unresolved: true }), receipt, rabbitComment()], [path], {
    reviewThreads: [],
  }).passed, false)
  const thread = (original, isResolved) => ({
    isResolved,
    comments: { nodes: [{ author: { __typename: "Bot", login: codexApp.slug }, originalCommit: { oid: original } }] },
  })
  for (const finding of [thread(head, false), thread(head, true), thread(skipped, false)]) {
    assert.equal(verify([machine, receipt, rabbitComment()], [path], { reviewThreads: [finding] }).passed, false)
  }
  assert.equal(verify([machine, receipt, rabbitComment()], [path], {
    reviewThreads: [], reviews: [{ user: codexUser, commit_id: head, state: "CHANGES_REQUESTED" }],
  }).passed, false)
  assert.equal(verify([machine, receipt, rabbitComment()], [path], {
    reviewThreads: [thread(skipped, true)],
  }).passed, true)
})

test("pending CodeRabbit and a correction with an unreviewed starting blob leave gaps", () => {
  assert.deepEqual(verify([codexComment(), rabbitComment({ note: "<!-- review_in_progress -->" })]).uncovered, [path])
  assert.deepEqual(verify([codexComment(), rabbitComment({ from: skipped })]).uncovered, [path])
})


test("a carried architecture summary explains the rejected receipt and leaves exact source uncovered", () => {
  const receipt = {
    ...rabbitComment({ note: [
      "<!-- recent_review_status_start -->",
      "Architecture findings still apply to this revision. See Security Architecture Review.",
      "<script>untrusted receipt content</script>",
      "<!-- recent_review_status_end -->",
    ].join("\n") }),
    id: 273,
  }
  const result = verify([codexComment(), receipt])
  assert.equal(result.passed, false)
  assert.deepEqual(result.uncovered, [path])
  assert.deepEqual(result.rejectedCodeRabbitReceipts, [{
    id: 273, base, head, reason: "Architecture-findings summary does not establish completed source review",
  }])
  const summary = formatReviewSummary({ head, mergeBase: base, result })
  assert.match(summary, /Bot item 273.*Architecture-findings summary/)
  assert.doesNotMatch(summary, /untrusted receipt content/)
  assert.equal(verify([codexComment(), rabbitComment(), receipt]).passed, true)
})

test("CodeRabbit explains unfinished, skipped, rate-limited and incomplete file evidence", () => {
  for (const [receipt, reason] of [
    [rabbitComment({ note: "<!-- This is an auto-generated comment: review in progress by coderabbit.ai -->" }), /still in progress/],
    [rabbitComment({ note: "Review skipped" }), /Review skipped/],
    [rabbitComment({ note: "<!-- This is an auto-generated comment: rate limited by coderabbit.ai -->" }), /rate-limited/],
    [{ ...rabbitComment(), body: rabbitComment().body.replace("processing (1)", "processing (2)") }, /2 selected, 1 parsed/],
    [{ ...rabbitComment(), body: rabbitComment().body.replace(/<!-- final_review_risk_coverage:.* -->\n/, "") }, /Missing completion evidence/],
  ]) {
    const result = verify([codexComment(), receipt])
    assert.equal(result.passed, false)
    assert.deepEqual(result.uncovered, [path])
    assert.match(result.rejectedCodeRabbitReceipts[0].reason, reason)
  }
})

test("full coverage or a complete reviewed delta chain passes", () => {
  assert.equal(verify([codexComment(), rabbitComment()]).passed, true)
  assert.equal(verify([codexComment(), rabbitComment({ to: skipped }), rabbitComment({ from: skipped })]).passed, true)
})

test("prose-only receipts can pass, while executable docs still require review", () => {
  assert.equal(verify([], ["docs/audits/receipt.md"]).passed, true)
  assert.equal(verify([], ["docs/example.mjs"]).passed, false)
})

test("an evidence error replaces the pending status and propagates the original problem", async () => {
  const states = []
  const error = new Error("Receipt lookup failed")
  await assert.rejects(
    reportReviewStatus(async (state) => { states.push(state) }, async () => { throw error }),
    (caught) => caught === error,
  )
  assert.deepEqual(states, ["pending", "error"])
})

test("completed evaluations still publish success or failure", async () => {
  for (const passed of [true, false]) {
    const states = []
    const evaluation = { passed, code: "Example" }
    assert.equal(await reportReviewStatus(async (state) => { states.push(state) }, async () => evaluation), evaluation)
    assert.deepEqual(states, ["pending", passed ? "success" : "failure"])
  }
})

test("the status link points to actionable gap details without changing the gate", async () => {
  const result = { ...verify([codexComment()]), uncovered: [path, "app/<script>&weird.ts"] }
  const summary = formatReviewSummary({ head, mergeBase: base, result })
  assert.match(summary, new RegExp(head))
  assert.match(summary, new RegExp(base))
  assert.match(summary, /Uncovered source paths: \*\*2\*\*/)
  assert.match(summary, /app\/&lt;script&gt;&amp;weird\.ts/)
  assert.match(summary, /@coderabbitai full review/)
  const published = []
  await reportReviewStatus(async (state, description) => published.push([state, description]), async () => result)
  assert.deepEqual(published.at(-1), ["failure", "CodeRabbit coverage incomplete (2 uncovered). See Details."])
})

test("the summary distinguishes unfinished Codex, a missing range, and an evidence error", () => {
  const codexMissing = verify([])
  assert.match(formatReviewSummary({ head, mergeBase: base, result: codexMissing }), /Request a Codex review/)
  const deltaMissing = verify([codexComment(), rabbitComment({ to: skipped })])
  const summary = formatReviewSummary({ head, mergeBase: base, result: deltaMissing })
  assert.match(summary, new RegExp(`${base} → ${skipped}`))
  assert.match(summary, /@coderabbitai review/)
  assert.match(summary, /@coderabbitai full review/)
  assert.match(formatReviewSummary({ head, evidenceError: true }), /evidence could not be checked/)
})

test("a receipt with no usable shipping-path transitions contributes no accepted range", () => {
  const result = verify([codexComment(), rabbitComment({
    from: skipped,
    note: '<details><summary>Files not fully reviewed (1)</summary>\n* `' + path + '`\n</details>',
  })])
  assert.deepEqual(result.reviewedRanges, [])
  assert.deepEqual(result.uncovered, [path])
})

const clockSnapshotPaths = ["desktop", "mobile"].map((platform) =>
  `tests/browser/phase6-preview-rebrand.spec.ts-snapshots/background-labels-${platform}-chromium-linux.png`,
)
const anotherSnapshot = "tests/browser/another.spec.ts-snapshots/other-chromium-linux.png"
const ownerApproval = {
  id: 247,
  author_association: "OWNER",
  user: { login: "dsbowersock", type: "User" },
  body: `@atmoshaper-review approve-clock-snapshots ${head}`,
}

function verifyWithSnapshotApproval({
  approval = ownerApproval, number = 262, paths = [path, ...clockSnapshotPaths],
  comments = [codexComment(), rabbitComment()], missingPath,
} = {}) {
  const fixtureGit = {
    ...git,
    tree: (sha) => new Map([
      ...git.tree(sha),
      ...[...clockSnapshotPaths, anotherSnapshot]
        .filter((file) => sha !== head || file !== missingPath)
        .map((file) => [file, sha]),
    ]),
  }
  return evaluateReviews({
    pr: { number, head: { sha: head } },
    mergeBase: base, paths, comments: [...comments, approval], reviews: [],
  }, fixtureGit)
}

test("owner visual approval covers only the two existing Clock snapshots at the approved head", () => {
  const result = verifyWithSnapshotApproval()
  assert.equal(result.passed, true)
  assert.deepEqual(result.visuallyReviewed, clockSnapshotPaths)
  assert.equal(result.visualReviewCommentId, 247)
  assert.match(formatReviewSummary({ head, mergeBase: base, result }), /Owner visual review/)
  assert.deepEqual(verifyWithSnapshotApproval({
    paths: [path, ...clockSnapshotPaths, anotherSnapshot],
    comments: [codexComment()],
  }).uncovered, [path, anotherSnapshot])
  assert.deepEqual(verifyWithSnapshotApproval({ missingPath: clockSnapshotPaths[0] }).uncovered, [clockSnapshotPaths[0]])
})

test("snapshot approval cannot cross heads or PRs, impersonate an owner, or override Codex", () => {
  const invalid = [
    { approval: { ...ownerApproval, body: ownerApproval.body.replace(head, skipped) } },
    { number: 263 },
    { approval: { ...ownerApproval, author_association: "MEMBER" } },
    { approval: { ...ownerApproval, user: { login: "someone-else", type: "User" } } },
    { approval: { ...ownerApproval, user: { ...ownerApproval.user, type: "Bot" } } },
    { approval: { ...ownerApproval, body: `> ${ownerApproval.body}` } },
  ]
  for (const input of invalid) {
    assert.deepEqual(verifyWithSnapshotApproval(input).uncovered, clockSnapshotPaths)
  }
  assert.equal(verifyWithSnapshotApproval({
    comments: [codexComment({ unresolved: true }), rabbitComment()],
  }).code, "Codex still reports unresolved findings")
})


test("explicit PR-scoped snapshot receipts carry forward only with identical tree and exact CI", () => {
  const approval = { ...ownerApproval, body: `@atmoshaper-review approve-clock-snapshots-for-pr 263 ${skipped}` }
  const pr = { number: 263, head: { sha: head }, base: { sha: base } }
  const snapshotQa = { head, base, merge: "d".repeat(40), runId: 42 }
  const evaluate = (input = {}, sameTree = true) => evaluateReviews({
    pr, snapshotQa, mergeBase: base, paths: [path, ...clockSnapshotPaths],
    reviews: [], comments: [codexComment(), rabbitComment(), approval], ...input,
  }, {
    ...git,
    sameTree: (from, to) => sameTree && from === skipped && to === head,
    tree: (sha) => new Map([...git.tree(sha), ...clockSnapshotPaths.map(file => [file, sha === base ? "old-image" : "image"])]),
  })
  const result = evaluate()
  assert.equal(result.passed, true)
  assert.equal(result.visualApprovalCommit, skipped)
  const summary = formatReviewSummary({ head, mergeBase: base, result })
  assert.match(summary, /Owner visual review on PR #263/)
  assert.match(summary, /actions\/runs\/42/)
  assert.match(summary, new RegExp(snapshotQa.merge))
  assert.equal(evaluate({}, false).passed, false)
  assert.equal(evaluate({ snapshotQa: { ...snapshotQa, head: skipped } }).passed, false)
  assert.equal(evaluate({ snapshotQa: { ...snapshotQa, base: skipped } }).passed, false)
  assert.equal(evaluate({ pr: { ...pr, number: 264 } }).passed, false)
  assert.equal(evaluate({ comments: [codexComment({ unresolved: true }), rabbitComment(), approval] }).passed, false)
})

test("snapshot CI identity requires the PR workflow, head, repository, and completed snapshot job", () => {
  const repositoryName = "dsbowersock/atmoshaper"
  const pr = { number: 263, head: { sha: head, ref: "codex/visual", repo: { full_name: repositoryName } }, base: { sha: base } }
  const run = {
    path: ".github/workflows/ci.yml", head_sha: head, event: "pull_request", head_branch: pr.head.ref,
    head_repository: pr.head.repo, status: "completed", conclusion: "success",
    pull_requests: [{ number: pr.number, base: pr.base, head: pr.head }],
  }
  const jobs = [{ name: "Browser QA (lane 3)", conclusion: "success", steps: [{ name: "Browser QA", conclusion: "success" }] }]
  assert.equal(selectSnapshotRun(pr, [run]), run)
  assert.equal(selectSnapshotRun(pr, [{ ...run, event: "push" }]), undefined)
  assert.equal(selectSnapshotRun(pr, [{ ...run, head_sha: skipped }]), undefined)
  assert.equal(selectSnapshotRun(pr, [{ ...run, pull_requests: [{ ...run.pull_requests[0], base: { sha: skipped } }] }]), undefined)
  assert.equal(verifiedSnapshotJob(run, jobs), jobs[0])
  assert.equal(verifiedSnapshotJob(run, [{ ...jobs[0], steps: [] }]), null)
  assert.equal(verifiedSnapshotJob({ ...run, status: "in_progress" }, jobs), null)
})

test("a successful snapshot lane must have both actual assertions, excluding skips", () => {
  const suffix = "› tests/browser/phase6-preview-rebrand.spec.ts:488:1 › shows the three approved background labels without changing free or premium ownership (2.6s)"
  const desktop = `2026-12-15T02:39:06Z   ✓  112 [desktop-chromium] ${suffix}`
  const mobile = `2026-12-15T02:45:58Z   ✓  216 [mobile-chromium] ${suffix}`
  const marker = "ATMO_CLOCK_SNAPSHOT_VERIFIED background-labels.png "
  const verified = (line, project) => marker + project + "\n" + line
  const desktopVerified = verified(desktop, "desktop-chromium")
  const withMobile = (line) => desktopVerified + "\n" + line
  assert.equal(clockSnapshotAssertionsPassed(withMobile(verified(mobile, "mobile-chromium"))), true)
  assert.equal(clockSnapshotAssertionsPassed(withMobile(mobile)), false)
  assert.equal(clockSnapshotAssertionsPassed(withMobile(verified(mobile.replace("✓", "-"), "mobile-chromium"))), false)
  assert.equal(clockSnapshotAssertionsPassed(withMobile(verified(mobile.replace("phase6-preview-rebrand", "another"), "mobile-chromium"))), false)
})

test("only output timed inside the Browser QA step feeds snapshot verification", () => {
  const log = "2026-12-15T12:00:00.100Z setup\n2026-12-15T12:00:01.500Z assert\n2026-12-15T12:00:03.200Z final assertion\n2026-12-15T12:00:04.000Z after"
  const step = { started_at: "2026-12-15T12:00:01Z", completed_at: "2026-12-15T12:00:03Z" }
  assert.equal(browserQaStepLog(log, step), "2026-12-15T12:00:01.500Z assert\n2026-12-15T12:00:03.200Z final assertion")
  assert.equal(browserQaStepLog(log, {}), "")
})
