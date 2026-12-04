import { readFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import { readCodeRabbitGitHubReceipts } from "./coderabbit-github-receipts.mjs"
import {
  isGitAncestor, readGit, readGitDiffPaths, readGitTree, reachableReviewedBlobs,
} from "./coderabbit-coverage-proof.mjs"

const repository = "dsbowersock/atmoshaper"
const context = "AtmoShaper review coverage"
const codex = "chatgpt-codex-connector[bot]"
const rabbit = "coderabbitai[bot]"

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
  const transitions = new Map()
  for (const receipt of receipts) {
    if (receipt.selected !== receipt.parsed) continue
    const before = tree(receipt.base)
    const after = tree(receipt.head)
    if (!before || !after || !git.isAncestor(receipt.base, receipt.head)
      || !git.isAncestor(receipt.head, head)) continue
    for (const path of receipt.paths) {
      const edges = transitions.get(path) ?? []
      edges.push({ from: before.get(path) ?? null, to: after.get(path) ?? null })
      transitions.set(path, edges)
    }
  }
  const uncovered = sourcePaths.filter((path) =>
    !reachableReviewedBlobs(baseline.get(path) ?? null, transitions.get(path) ?? []).has(current.get(path) ?? null),
  )
  return { passed: uncovered.length === 0, code: uncovered.length ? "CodeRabbit coverage incomplete" : "Review coverage verified", uncovered }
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
    if (result) await write(result.passed ? "success" : "failure", result.code)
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

  const result = await reportReviewStatus(writeStatus, async () => {
    // Fetch Git objects only. The trusted checkout keeps its base files and
    // never checks out, imports, or runs content from the pull request.
    readGit(["fetch", "--no-tags", "--filter=blob:none", "origin", "refs/heads/main", `refs/pull/${number}/head`])
    const [comments, reviews] = await Promise.all([
      pages(`issues/${number}/comments`, token),
      pages(`pulls/${number}/reviews`, token),
    ])
    const evidence = evaluateReviews(gitEvidence(pr, comments, reviews))
    const latest = await github(`pulls/${number}`, { token })
    if (latest.head.sha !== pr.head.sha || latest.base.sha !== pr.base.sha || latest.state !== "open") {
      console.log("Pull request changed during the check. A fresh event will check the new source.")
      return null
    }
    return evidence
  })
  if (!result) return
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = result.passed ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run()
}
