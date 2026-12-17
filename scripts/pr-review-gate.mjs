import { appendFile, readFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import { readCodeRabbitGitHubReceipts } from "./coderabbit-github-receipts.mjs"
import {
  isGitAncestor, readGit, readGitDiffPaths, readGitTree, reachableReviewedBlobs,
} from "./coderabbit-coverage-proof.mjs"

const repository = "dsbowersock/atmoshaper"
const context = "AtmoShaper review coverage"
const codexApp = "chatgpt-codex-connector"
const codex = `${codexApp}[bot]`
const rabbit = "coderabbitai[bot]"
const snapshotProofInputs = new Set([
  ".github/workflows/ci.yml",
  "package.json",
  "package-lock.json",
  "playwright.config.ts",
  "scripts/assert-browser-qa-database-target.mjs",
  "scripts/browser-qa-environment.mjs",
  "tests/browser/carousel-test-helpers.ts",
  "tests/browser/ci-lanes.mjs",
  "tests/browser/phase6-preview-rebrand.spec.ts",
])
const clockSnapshotPaths = new Set([
  "tests/browser/phase6-preview-rebrand.spec.ts-snapshots/background-labels-desktop-chromium-linux.png",
  "tests/browser/phase6-preview-rebrand.spec.ts-snapshots/background-labels-mobile-chromium-linux.png",
])

function isOwnerComment(comment) {
  return comment.author_association === "OWNER"
    && comment.user?.type === "User" && comment.user.login === repository.split("/")[0]
}

function reusableSnapshotApprovals(pr, comments) {
  return comments.filter(isOwnerComment).flatMap((comment) => {
    const match = /^@atmoshaper-review approve-clock-snapshots-for-pr ([1-9]\d*) ([a-f0-9]{40})$/.exec(comment.body?.trim())
    return match?.[1] === String(pr.number) ? [{ comment, commit: match[2] }] : []
  })
}

/** Carry an opt-in receipt only across an identical full tree with successful current snapshot CI. */
function clockSnapshotApproval(pr, comments, snapshotQa, git) {
  const head = pr.head.sha
  if (pr.number === 262) {
    const command = `@atmoshaper-review approve-clock-snapshots ${head}`
    const legacy = comments.find((comment) => isOwnerComment(comment) && comment.body?.trim() === command)
    if (legacy) return { comment: legacy, commit: head }
  }
  if (snapshotQa?.head !== head || snapshotQa?.base !== pr.base?.sha || !snapshotQa.runId) return null
  const accepted = reusableSnapshotApprovals(pr, comments).find(({ commit }) =>
    commit === head || (git.tree(commit) && git.isAncestor(commit, head) && git.sameTree?.(commit, head)),
  )
  return accepted ? { ...accepted, snapshotQa } : null
}

function sameGitTree(from, to) {
  return readGit(["rev-parse", `${from}^{tree}`]).trim() === readGit(["rev-parse", `${to}^{tree}`]).trim()
}

function isBot(item, login) {
  return item.user?.type === "Bot" && item.user.login === login
}

function codexReviewFor(comments, head) {
  const ordered = comments.filter((comment) => isBot(comment, codex))
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
  for (const comment of ordered) {
    const marker = /<!-- codex-review-state:v1 (\{[^\n]+\}) -->/.exec(comment.body ?? "")
    if (!marker) continue
    const review = JSON.parse(marker[1]).code_review
    if (review?.commit_sha === head) return { review, comment }
  }
  return null
}

function isCodexAppComment(comment) {
  return isBot(comment, codex) && comment.performed_via_github_app?.slug === codexApp
}

function needsCodexPublicReceipt(state) {
  return state?.review.status === "completed" && state.review.has_unresolved_findings === null
    && state.review.has_any_findings === null && isCodexAppComment(state.comment)
}

/** Corroborate a missing disposition with the same app's fresh, unedited receipt.
 * The machine comment supplies the full commit and the public comment must
 * resolve to that exact commit. Any exact-commit Codex finding blocks this path.
 */
function codexPublicReceipt({ state, head, comments, reviews, reviewThreads, resolveCommit }) {
  if (!needsCodexPublicReceipt(state) || !Array.isArray(reviewThreads)) return null
  const hasInlineFinding = reviewThreads.some((thread) => {
    const first = thread.comments.nodes[0]
    if (first?.author?.__typename !== "Bot" || first.author.login !== codexApp) return false
    // GitHub can attach an old comment to the current diff. Its original
    // commit and the thread's resolution describe the actual finding.
    const original = first.originalCommit?.oid
    return thread.isResolved !== true || !original || original === head
  })
  const hasReviewFinding = reviews.some((item) =>
    isBot(item, codex) && item.commit_id === head && (item.state === "CHANGES_REQUESTED" || item.body?.trim()))
  if (hasInlineFinding || hasReviewFinding) return null

  const completedAt = Date.parse(state.comment.updated_at)
  // The connector publishes the public receipt immediately before updating
  // machine state. Bind receipts from retries of the same SHA to that completion.
  const maximumPublicationDelayMs = 60_000
  const candidates = []
  for (const comment of comments) {
    if (!isCodexAppComment(comment)) continue
    const delay = completedAt - Date.parse(comment.created_at)
    if (!(delay >= 0 && delay <= maximumPublicationDelayMs)) continue
    const blocks = comment.body?.trim().split(/\r?\n\r?\n/)
    if (blocks?.[0] !== "<!-- codex-review-receipt:v1 -->") continue
    const receiptHead = /^\*\*Reviewed commit:\*\* `([a-f0-9]{10})`$/.exec(blocks[2])?.[1]
    if (receiptHead !== head.slice(0, 10)) continue
    candidates.push({ comment, conclusion: blocks[1] })
  }
  // Two receipts inside the same short window cannot be paired to this
  // completion because the connector does not expose a shared review ID.
  if (candidates.length !== 1 || resolveCommit?.(head.slice(0, 10)) !== head) return null
  const [{ comment, conclusion }] = candidates
  return comment.created_at === comment.updated_at
    && /^Codex Review: Didn't find any major issues\.[^\r\n]*$/.test(conclusion) ? comment : null
}

function resolveCommit(prefix) {
  return readGit(["rev-parse", "--verify", `${prefix}^{commit}`]).trim()
}

function isProse(path) {
  return /^docs\/.+\.md$|^(?:README|GLOSSARY|CHANGELOG)\.md$/.test(path)
}

/** Compare reviewed file transitions from the actual merge base to PR head. */
export function evaluateReviews({ pr, mergeBase, paths, comments, reviews, reviewThreads, snapshotQa }, git = {
  isAncestor: isGitAncestor,
  tree: (sha) => readGitTree(sha, { states: true, optional: true }),
  resolveCommit, sameTree: sameGitTree,
}) {
  const head = pr.head.sha
  const sourcePaths = paths.filter((path) => !isProse(path))
  if (!sourcePaths.length) return { passed: true, code: "prose-only", uncovered: [] }

  const currentCodex = codexReviewFor(comments, head)
  if (currentCodex?.review.status !== "completed") {
    return { passed: false, code: "Codex review missing or unfinished for this head", uncovered: [] }
  }
  const unresolved = currentCodex.review.has_unresolved_findings
  if (unresolved === true) {
    return { passed: false, code: "Codex still reports unresolved findings", uncovered: [] }
  }
  const publicReceipt = unresolved === false ? null : codexPublicReceipt({
    state: currentCodex, head, comments, reviews, reviewThreads, resolveCommit: git.resolveCommit,
  })
  if (unresolved !== false && !publicReceipt) {
    return { passed: false, code: "Codex review conclusion unverified for this head", uncovered: [] }
  }

  const trees = new Map()
  function tree(sha) {
    if (!trees.has(sha)) trees.set(sha, git.tree(sha))
    return trees.get(sha)
  }
  const baseline = tree(mergeBase)
  const current = tree(head)
  if (!baseline || !current) throw new Error("The PR source or merge-base tree is unavailable")
  const rejectedCodeRabbitReceipts = []
  const receipts = readCodeRabbitGitHubReceipts(
    pr.number, reviews.filter((item) => isBot(item, rabbit)),
    comments.filter((item) => isBot(item, rabbit)),
    (receipt) => rejectedCodeRabbitReceipts.push(receipt),
  )
  const shippingPaths = new Set(sourcePaths)
  const transitions = new Map()
  const reviewedRanges = new Set()
  for (const receipt of receipts) {
    const noteReceipt = (reason) => rejectedCodeRabbitReceipts.push({
      id: Number.isSafeInteger(receipt.id) ? receipt.id : null,
      base: receipt.base,
      head: receipt.head,
      reason,
    })
    if (receipt.selected !== receipt.parsed) {
      noteReceipt("Selected-file count does not match the parsed list (" + receipt.selected + " selected, " + receipt.parsed + " parsed)")
      continue
    }
    const before = tree(receipt.base)
    const after = tree(receipt.head)
    if (!before || !after) {
      noteReceipt("Commit tree unavailable")
      continue
    }
    if (!git.isAncestor(receipt.base, receipt.head) || !git.isAncestor(receipt.head, head)) {
      noteReceipt("Commit range is out of order or outside this PR head’s ancestry")
      continue
    }
    if (receipt.unavailable.some((path) => shippingPaths.has(path))) {
      noteReceipt("Some changed files were reported as not fully reviewed")
    }
    for (const path of receipt.paths) {
      if (!shippingPaths.has(path)) continue
      const from = before.get(path) ?? null
      const to = after.get(path) ?? null
      if (from === to) continue
      const edges = transitions.get(path) ?? []
      edges.push({ from, to })
      transitions.set(path, edges)
      reviewedRanges.add(`${receipt.base} → ${receipt.head}`)
    }
  }
  const approval = clockSnapshotApproval(pr, comments, snapshotQa, git)
  const visuallyReviewed = []
  const uncovered = sourcePaths.filter((path) => {
    if (reachableReviewedBlobs(baseline.get(path) ?? null, transitions.get(path) ?? []).has(current.get(path) ?? null)) {
      return false
    }
    if (approval && clockSnapshotPaths.has(path) && current.has(path)) {
      visuallyReviewed.push(path)
      return false
    }
    return true
  })
  return {
    passed: uncovered.length === 0,
    code: uncovered.length ? "CodeRabbit coverage incomplete" : "Review coverage verified",
    uncovered,
    reviewedRanges: [...reviewedRanges].sort(),
    ...(rejectedCodeRabbitReceipts.length ? { rejectedCodeRabbitReceipts } : {}),
    ...(publicReceipt ? { codexReviewCommentId: publicReceipt.id } : {}),
    ...(visuallyReviewed.length ? {
      visuallyReviewed, visualReviewPr: pr.number, visualReviewCommentId: approval.comment.id,
      visualApprovalCommit: approval.commit,
      ...(approval.snapshotQa ? { visualSnapshotQa: approval.snapshotQa } : {}),
    } : {}),
  }
}

/** Use HTML escaping so a path from an untrusted PR stays plain text in the Actions summary. */
function textBlock(lines) {
  const content = lines.join("\n").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  return `<pre>${content}</pre>`
}

/** Describe the gate decision without crediting unfinished or unusable receipts. */
export function formatReviewSummary({ head, mergeBase, result, evidenceError = false }) {
  const lines = [
    "## AtmoShaper review coverage",
    "",
    `- PR head: \`${head}\``,
    `- Merge base: ${mergeBase ? `\`${mergeBase}\`` : "unavailable"}`,
    "",
  ]
  if (evidenceError) {
    lines.push("Review evidence could not be checked. Open the failed step for details, then rerun the review coverage workflow.")
  } else if (!result) {
    lines.push("The pull request changed during the check. Open the coverage run for the updated pull request.")
  } else if (result.code === "prose-only") {
    lines.push("This pull request only changes prose. Application review receipts are exempt.")
  } else if (!result.reviewedRanges) {
    const nextAction = result.code === "Codex still reports unresolved findings"
      ? "Resolve the Codex findings and request a review of the final head."
      : result.code === "Codex review conclusion unverified for this head"
        ? "Check the current Codex receipt and review conversations, then rerun the trusted workflow."
        : "Request a Codex review of the current head and wait for its completed receipt."
    lines.push(result.code + ".", "", nextAction, "CodeRabbit coverage is evaluated after Codex clears this gate.")
  } else {
    const { uncovered, reviewedRanges } = result
    lines.push(
      `Uncovered source paths: **${uncovered.length}**. These paths lack a complete chain of CodeRabbit-reviewed changes from the merge base to this head.`,
      "",
      `Accepted CodeRabbit commit ranges: **${reviewedRanges.length}**.`,
    )
    if (result.codexReviewCommentId) {
      lines.push("", `Codex completed state corroborated by its exact-commit review receipt (comment ${result.codexReviewCommentId}).`)
    }
    if (reviewedRanges.length) lines.push("", textBlock(reviewedRanges.slice(0, 20)))
    if (result.visuallyReviewed?.length) {
      lines.push("", `Owner visual review on PR #${result.visualReviewPr} (comment ${result.visualReviewCommentId}) for \`${result.visualApprovalCommit}\`.`)
      if (result.visualSnapshotQa) {
        const { runId, merge } = result.visualSnapshotQa
        lines.push(`[Browser QA run ${runId}](https://github.com/${repository}/actions/runs/${runId}) verified test merge \`${merge}\`.`)
      }
      lines.push(textBlock(result.visuallyReviewed))
    }
    if (uncovered.length) {
      lines.push("", textBlock(uncovered.slice(0, 40)))
      const rejected = result.rejectedCodeRabbitReceipts ?? []
      if (rejected.length) {
        lines.push("", "### CodeRabbit evidence rejected or incomplete", "", textBlock(rejected.slice(-20).map((receipt) => {
          const item = receipt.id === null ? "Bot item" : "Bot item " + receipt.id
          const range = receipt.base && receipt.head ? " (" + receipt.base + " → " + receipt.head + ")" : ""
          return item + range + " — " + receipt.reason
        })))
      }
      if (uncovered.length > 40 || reviewedRanges.length > 20 || rejected.length > 20) {
        lines.push("", "The step log contains the complete evidence lists.")
      }
      lines.push(
        "",
        "If earlier source has complete review coverage and only a correction is missing, request \`@coderabbitai review\` for that correction.",
        "Otherwise, request \`@coderabbitai full review\` for the displayed merge base through this head.",
        "Rerun the coverage workflow if the finished receipt does not trigger a check.",
      )
    }
  }
  return lines.concat("").join("\n")
}

async function github(path, { token, method = "GET", payload } = {}) {
  const response = await fetch(`https://api.github.com/repos/${repository}/${path}`, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2026-03-10",
      ...(payload ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: payload ? JSON.stringify(payload) : undefined,
  })
  if (!response.ok) throw new Error(`GitHub ${method} ${path} failed (${response.status})`)
  return response.json()
}

async function pages(path, token) {
  const result = []
  for (let page = 1; ; page++) {
    const items = await github(`${path}?per_page=100&page=${page}`, { token })
    result.push(...items)
    if (items.length < 100) return result
  }
}

/** Read the actual conversation resolution and original commit for Codex findings. */
async function codexReviewThreads(number, head, token) {
  const query = `query CodexReviewThreads($owner: String!, $name: String!, $number: Int!, $cursor: String) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        headRefOid
        reviewThreads(first: 100, after: $cursor) {
          pageInfo { hasNextPage endCursor }
          nodes { isResolved comments(first: 1) { nodes { author { __typename login } originalCommit { oid } } } }
        }
      }
    }
  }`
  const [owner, name] = repository.split("/")
  const threads = []
  let cursor = null
  for (;;) {
    const response = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables: { owner, name, number: Number(number), cursor } }),
    })
    if (!response.ok) throw new Error(`GitHub review thread lookup failed (${response.status})`)
    const { data, errors } = await response.json()
    const pullRequest = data?.repository?.pullRequest
    if (errors?.length || pullRequest?.headRefOid !== head || !pullRequest.reviewThreads) {
      throw new Error("Could not verify Codex review threads for the exact head")
    }
    const { nodes, pageInfo } = pullRequest.reviewThreads
    threads.push(...nodes)
    if (!pageInfo.hasNextPage) return threads
    if (!pageInfo.endCursor || pageInfo.endCursor === cursor) throw new Error("Invalid GitHub review thread cursor")
    cursor = pageInfo.endCursor
  }
}

function gitEvidence(pr, comments, reviews, reviewThreads) {
  const base = pr.base.sha
  const head = pr.head.sha
  if (![base, head].every((sha) => /^[a-f0-9]{40}$/.test(sha))) throw new Error("Invalid PR commit identity")
  const mergeBase = readGit(["merge-base", base, head]).trim()
  return { pr, mergeBase, paths: readGitDiffPaths(mergeBase, head), comments, reviews, reviewThreads }
}

/** A failed evidence read must not leave a head waiting on a finished job. */
export async function reportReviewStatus(write, evaluate) {
  await write("pending", "Checking review receipts")
  try {
    const result = await evaluate()
    if (result) {
      const description = result.uncovered?.length
        ? `CodeRabbit coverage incomplete (${result.uncovered.length} uncovered). See Details.`
        : result.code
      await write(result.passed ? "success" : "failure", description)
    }
    return result
  } catch (error) {
    try {
      await write("error", "Review evidence could not be checked")
    } catch (statusError) {
      console.error("Could not publish the review error status.", statusError)
    }
    throw error
  }
}

/** Use GitHub's own CI run and job metadata, never a PR-supplied claim or artifact. */
export function selectSnapshotRun(pr, runs) {
  if (!pr.head.ref || !pr.head.repo?.full_name) return undefined
  return runs.find((run) => run.event === "pull_request" && run.head_sha === pr.head.sha
    && run.path === ".github/workflows/ci.yml"
    && run.head_branch === pr.head.ref && run.head_repository?.full_name === pr.head.repo?.full_name
    && (!run.pull_requests?.length || run.pull_requests.some((associated) => associated.number === pr.number
      && associated.head.sha === pr.head.sha && associated.base.sha === pr.base.sha)))
}

export function verifiedSnapshotJob(run, jobs) {
  if (run?.status !== "completed" || run.conclusion !== "success") return null
  const lane = jobs.find((job) => job.name === "Browser QA (lane 3)")
  return lane?.conclusion === "success" && lane.steps?.some((step) =>
    step.name === "Browser QA" && step.conclusion === "success") ? lane : null
}

/** The CI lane must actually run both assertions; a successful lane can contain skips. */
export function clockSnapshotAssertionsPassed(log) {
  const sameTest = "shows the three approved background labels without changing free or premium ownership"
  const lines = log.split("\n")
  return ["desktop-chromium", "mobile-chromium"].every((project) =>
    lines.some((line) => line.trimEnd().endsWith(`ATMO_CLOCK_SNAPSHOT_VERIFIED background-labels.png ${project}`))
    && lines.some((line) => line.includes(`[${project}] › tests/browser/phase6-preview-rebrand.spec.ts:`)
      && /(?:^|\s)✓\s+\d+\s+\[/.test(line) && line.includes(` › ${sameTest} (`)),
  )
}

/** Ignore output from setup, build, upload, and other steps in the same job. */
export function browserQaStepLog(log, step) {
  const start = Date.parse(step?.started_at)
  const end = Date.parse(step?.completed_at)
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return ""
  return log.split("\n").filter((line) => {
    const timestamp = Date.parse(line.split(" ", 1)[0])
    // GitHub job steps record whole seconds, while the log records fractions.
    return timestamp >= start && timestamp < end + 1_000
  }).join("\n")
}

async function readSnapshotQa(pr, token) {
  const response = await github(`actions/workflows/ci.yml/runs?event=pull_request&head_sha=${pr.head.sha}&per_page=50`, { token })
  const run = selectSnapshotRun(pr, response.workflow_runs)
  if (!run) return null
  if (!/^[a-f0-9]{40}$/.test(pr.merge_commit_sha ?? "")) return null
  const [{ jobs }, { artifacts }] = await Promise.all([
    github(`actions/runs/${run.id}/jobs?filter=latest&per_page=100`, { token }),
    github(`actions/runs/${run.id}/artifacts?per_page=100`, { token }),
  ])
  // Lane diagnostics identify the actual test merge, including a lane-only retry.
  const lane = verifiedSnapshotJob(run, jobs)
  if (!Number.isSafeInteger(lane?.id) || !Number.isSafeInteger(lane.run_attempt)) return null
  const expectedDiagnostics = `browser-diagnostics-${pr.merge_commit_sha}-${lane.run_attempt}-lane-3`
  if (!artifacts.some(({ name }) => name === expectedDiagnostics)) return null
  const logResponse = await fetch(`https://api.github.com/repos/${repository}/actions/jobs/${lane.id}/logs`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  })
  if (logResponse.status === 404 || logResponse.status === 410) return null
  if (!logResponse.ok) throw new Error(`GitHub snapshot job log lookup failed (${logResponse.status})`)
  const step = lane.steps.find((item) => item.name === "Browser QA" && item.conclusion === "success")
  const stepLog = browserQaStepLog(await logResponse.text(), step)
  return clockSnapshotAssertionsPassed(stepLog)
    ? { head: pr.head.sha, base: pr.base.sha, merge: pr.merge_commit_sha, runId: run.id } : null
}

async function run() {
  const [mode, filename] = process.argv.slice(2)
  if (mode === "--evidence" && filename) {
    const { pr, comments, reviews, reviewThreads } = JSON.parse(await readFile(filename, "utf8"))
    const result = evaluateReviews(gitEvidence(pr, comments, reviews, reviewThreads))
    console.log(JSON.stringify(result, null, 2))
    process.exitCode = result.passed ? 0 : 1
    return
  }
  if (mode !== "--publish-status" || !process.env.GITHUB_EVENT_PATH || process.env.GITHUB_REPOSITORY !== repository) {
    throw new Error("Use --evidence FILE locally or run the trusted GitHub workflow")
  }
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, "utf8"))
  const number = event.pull_request?.number ?? event.issue?.number ?? event.inputs?.pr
  if (!/^[1-9]\d*$/.test(String(number))) throw new Error("Invalid pull request number")
  const token = process.env.GH_TOKEN
  const pr = await github(`pulls/${number}`, { token })
  if (pr.state !== "open" || pr.base.ref !== "main") return
  const statusPath = `statuses/${pr.head.sha}`
  const target = `https://github.com/${repository}/actions/runs/${process.env.GITHUB_RUN_ID}`
  const writeStatus = (state, description) => github(statusPath, {
    token, method: "POST", payload: {
      context, state, description, target_url: target,
    },
  })

  let mergeBase
  const writeSummary = (result, evidenceError = false) => process.env.GITHUB_STEP_SUMMARY
    ? appendFile(process.env.GITHUB_STEP_SUMMARY, formatReviewSummary({
      head: pr.head.sha, mergeBase, result, evidenceError,
    }))
    : Promise.resolve()
  const result = await reportReviewStatus(writeStatus, async () => {
    // Fetch Git objects only. The trusted checkout keeps its base files and
    // never checks out, imports, or runs content from the pull request.
    readGit(["fetch", "--no-tags", "--filter=blob:none", "origin", "refs/heads/main", `refs/pull/${number}/head`])
    const [comments, reviews] = await Promise.all([
      pages(`issues/${number}/comments`, token),
      pages(`pulls/${number}/reviews`, token),
    ])
    const reviewThreads = needsCodexPublicReceipt(codexReviewFor(comments, pr.head.sha))
      ? await codexReviewThreads(number, pr.head.sha, token)
      : undefined
    const inputs = gitEvidence(pr, comments, reviews, reviewThreads)
    mergeBase = inputs.mergeBase
    const hasReusableApproval = inputs.paths.some((path) => clockSnapshotPaths.has(path))
      && reusableSnapshotApprovals(pr, comments).length > 0
    // A changed proof producer cannot attest to itself. The exact legacy receipt remains separate.
    if (hasReusableApproval && !readGitDiffPaths(pr.base.sha, pr.head.sha).some(path => snapshotProofInputs.has(path))) {
      inputs.snapshotQa = await readSnapshotQa(pr, token)
    }
    const evidence = evaluateReviews(inputs)
    const latest = await github(`pulls/${number}`, { token })
    if (latest.head.sha !== pr.head.sha || latest.base.sha !== pr.base.sha || latest.state !== "open"
      || (inputs.snapshotQa && latest.merge_commit_sha !== pr.merge_commit_sha)) {
      console.log("Pull request changed during the check. A fresh event will check the new source.")
      return null
    }
    return evidence
  }).catch(async (error) => {
    try {
      await writeSummary(null, true)
    } catch (summaryError) {
      console.error("Could not write the review error summary.", summaryError)
    }
    throw error
  })
  await writeSummary(result)
  if (!result) return
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = result.passed ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run()
}
