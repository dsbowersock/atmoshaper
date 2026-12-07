import { appendFile, readFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import { readCodeRabbitGitHubReceipts } from "./coderabbit-github-receipts.mjs"
import {
  isGitAncestor, readGit, readGitDiffPaths, readGitTree, reachableReviewedBlobs,
} from "./coderabbit-coverage-proof.mjs"

const repository = "dsbowersock/atmoshaper"
const context = "AtmoShaper review coverage"
const codex = "chatgpt-codex-connector[bot]"
const rabbit = "coderabbitai[bot]"
const clockSnapshotPaths = new Set([
  "tests/browser/phase6-preview-rebrand.spec.ts-snapshots/background-labels-desktop-chromium-linux.png",
  "tests/browser/phase6-preview-rebrand.spec.ts-snapshots/background-labels-mobile-chromium-linux.png",
])

/** The owner can attest to the two visual fixtures for PR #262 at one exact commit. */
function clockSnapshotApproval(pr, comments) {
  if (pr.number !== 262) return null
  const command = `@atmoshaper-review approve-clock-snapshots ${pr.head.sha}`
  return comments.find((comment) =>
    comment.author_association === "OWNER"
    && comment.user?.type === "User"
    && comment.user.login === repository.split("/")[0]
    && comment.body?.trim() === command,
  ) ?? null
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
    if (review?.commit_sha === head) return review
  }
  return null
}

function isProse(path) {
  return /^docs\/.+\.md$|^(?:README|GLOSSARY|CHANGELOG)\.md$/.test(path)
}

/** Compare reviewed file transitions from the actual merge base to PR head. */
export function evaluateReviews({ pr, mergeBase, paths, comments, reviews }, git = {
  isAncestor: isGitAncestor,
  tree: (sha) => readGitTree(sha, { states: true, optional: true }),
}) {
  const head = pr.head.sha
  const sourcePaths = paths.filter((path) => !isProse(path))
  if (!sourcePaths.length) return { passed: true, code: "prose-only", uncovered: [] }

  const currentCodex = codexReviewFor(comments, head)
  if (currentCodex?.status !== "completed") {
    return { passed: false, code: "Codex review missing or unfinished for this head", uncovered: [] }
  }
  if (currentCodex.has_unresolved_findings !== false) {
    return { passed: false, code: "Codex still reports unresolved findings", uncovered: [] }
  }

  const trees = new Map()
  function tree(sha) {
    if (!trees.has(sha)) trees.set(sha, git.tree(sha))
    return trees.get(sha)
  }
  const baseline = tree(mergeBase)
  const current = tree(head)
  if (!baseline || !current) throw new Error("The PR source or merge-base tree is unavailable")
  const receipts = readCodeRabbitGitHubReceipts(
    pr.number, reviews.filter((item) => isBot(item, rabbit)),
    comments.filter((item) => isBot(item, rabbit)),
  )
  const shippingPaths = new Set(sourcePaths)
  const transitions = new Map()
  const reviewedRanges = new Set()
  for (const receipt of receipts) {
    if (receipt.selected !== receipt.parsed) continue
    const before = tree(receipt.base)
    const after = tree(receipt.head)
    if (!before || !after || !git.isAncestor(receipt.base, receipt.head)
      || !git.isAncestor(receipt.head, head)) continue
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
  const approval = clockSnapshotApproval(pr, comments)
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
    ...(visuallyReviewed.length ? { visuallyReviewed, visualReviewCommentId: approval.id } : {}),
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
      : "Request a Codex review of the current head and wait for its completed receipt."
    lines.push(result.code + ".", "", nextAction, "CodeRabbit coverage is evaluated after Codex clears this gate.")
  } else {
    const { uncovered, reviewedRanges } = result
    lines.push(
      `Uncovered source paths: **${uncovered.length}**. These paths lack a complete chain of CodeRabbit-reviewed changes from the merge base to this head.`,
      "",
      `Accepted CodeRabbit commit ranges: **${reviewedRanges.length}**.`,
    )
    if (reviewedRanges.length) lines.push("", textBlock(reviewedRanges.slice(0, 20)))
    if (result.visuallyReviewed?.length) {
      lines.push("", `Owner visual review on PR #262 (comment ${result.visualReviewCommentId}).`, textBlock(result.visuallyReviewed))
    }
    if (uncovered.length) {
      lines.push("", textBlock(uncovered.slice(0, 40)))
      if (uncovered.length > 40 || reviewedRanges.length > 20) {
        lines.push("", "The step log contains the complete path and range lists.")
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

function gitEvidence(pr, comments, reviews) {
  const base = pr.base.sha
  const head = pr.head.sha
  if (![base, head].every((sha) => /^[a-f0-9]{40}$/.test(sha))) throw new Error("Invalid PR commit identity")
  const mergeBase = readGit(["merge-base", base, head]).trim()
  return { pr, mergeBase, paths: readGitDiffPaths(mergeBase, head), comments, reviews }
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

async function run() {
  const [mode, filename] = process.argv.slice(2)
  if (mode === "--evidence" && filename) {
    const { pr, comments, reviews } = JSON.parse(await readFile(filename, "utf8"))
    const result = evaluateReviews(gitEvidence(pr, comments, reviews))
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
    const inputs = gitEvidence(pr, comments, reviews)
    mergeBase = inputs.mergeBase
    const evidence = evaluateReviews(inputs)
    const latest = await github(`pulls/${number}`, { token })
    if (latest.head.sha !== pr.head.sha || latest.base.sha !== pr.base.sha || latest.state !== "open") {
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
