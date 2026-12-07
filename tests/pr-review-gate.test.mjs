import assert from "node:assert/strict"
import test from "node:test"
import { evaluateReviews, formatReviewSummary, reportReviewStatus } from "../scripts/pr-review-gate.mjs"

const base = "a".repeat(40)
const skipped = "b".repeat(40)
const head = "c".repeat(40)
const path = "app/calendar/handoffs/actions.ts"
const git = {
  tree: (sha) => new Map([[path, sha === base ? "before" : sha === skipped ? "unreviewed" : "after"]]),
  isAncestor: (from, to) => [base, skipped, head].indexOf(from) <= [base, skipped, head].indexOf(to),
}
const codexUser = { login: "chatgpt-codex-connector[bot]", type: "Bot" }
const rabbitUser = { login: "coderabbitai[bot]", type: "Bot" }

function codexComment({ sha = head, unresolved = false, user = codexUser } = {}) {
  const state = { code_review: { commit_sha: sha, has_unresolved_findings: unresolved, status: "completed" } }
  return { user, updated_at: "2026-12-03T16:39:00Z", body: `<!-- codex-review-state:v1 ${JSON.stringify(state)} -->` }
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

function verify(comments, paths = [path]) {
  return evaluateReviews({ pr: { number: 176, head: { sha: head } }, mergeBase: base, paths, comments, reviews: [] }, git)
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

test("pending CodeRabbit and a correction with an unreviewed starting blob leave gaps", () => {
  assert.deepEqual(verify([codexComment(), rabbitComment({ note: "<!-- review_in_progress -->" })]).uncovered, [path])
  assert.deepEqual(verify([codexComment(), rabbitComment({ from: skipped })]).uncovered, [path])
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
