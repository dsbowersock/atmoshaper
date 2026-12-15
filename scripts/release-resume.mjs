#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"

const shaPattern = /^[a-f0-9]{40}$/
const repoPattern = /^[\w.-]+\/[\w.-]+$/
const requirementStates = new Set(["pending", "failed", "passed", "exception"])
const reviewContext = "AtmoShaper review coverage"

function positiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0
}

function link(value) {
  try {
    const url = new URL(value)
    return url.protocol === "https:" && !url.username && !url.password
  } catch {
    return false
  }
}

function evidence(value) {
  return Array.isArray(value) && value.length > 0 && value.every(link)
}

function nonempty(value) {
  return typeof value === "string" && value.trim().length > 0
}

/** Validate the record structure and evidence links. Live acceptance is assessed separately. */
export function validateRelease(record) {
  if (record?.version !== 1 || !repoPattern.test(record.repo) || !positiveInteger(record.pr)
      || !shaPattern.test(record.head) || !positiveInteger(record.parent)
      || !Array.isArray(record.requirements) || record.requirements.length === 0) {
    throw new Error("Expected a version 1 release record with repository, PR, full head, parent, and requirements")
  }
  const ids = new Set()
  for (const row of record.requirements) {
    if (!nonempty(row?.id) || ids.has(row.id) || row.issue === record.parent
        || !positiveInteger(row.issue) || !nonempty(row.scope) || !requirementStates.has(row.status)) {
      throw new Error("Requirements need a unique ID, child issue, scope, and supported status")
    }
    ids.add(row.id)
    if (["passed", "exception"].includes(row.status)) {
      if (!shaPattern.test(row.head) || !evidence(row.evidence) || !nonempty(row.result)) {
        throw new Error(`${row.id}: acceptance needs an exact head, a result, and evidence links`)
      }
      if (row.status === "exception" && (!link(row.approval) || !nonempty(row.limit))) {
        throw new Error(`${row.id}: an exception needs a scoped limit and owner approval link`)
      }
    } else if (!nonempty(row.next)) {
      throw new Error(`${row.id}: an open requirement needs a specific next action`)
    }
  }
  for (const field of ["mergeApproval", "promotionApproval"]) {
    if (record[field] !== undefined && (!shaPattern.test(record[field]?.head) || !link(record[field].evidence))) {
      throw new Error(`${field} needs an exact revision and approval link`)
    }
  }
  if (record.review !== undefined && (!shaPattern.test(record.review?.head) || !evidence(record.review.evidence))) {
    throw new Error("Review verification needs the exact PR head and evidence links")
  }
  if (record.production !== undefined && (!shaPattern.test(record.production?.commit)
      || !evidence(record.production.evidence) || !nonempty(record.production.domain))) {
    throw new Error("Production verification needs the deployed commit, domain, and evidence")
  }
  return record
}

/** Recompute the next step each time so stale receipts and checks cannot advance a release. */
export function resumeRelease(input, live) {
  const record = validateRelease(input)
  if (live.headRefOid !== record.head) return { phase: "head changed", next: ["Reconcile evidence against the current PR head"], liveHead: live.headRefOid }
  const open = record.requirements.filter(row => row.head !== record.head || !["passed", "exception"].includes(row.status))
    .map(row => ({ issue: row.issue, id: row.id, next: ["passed", "exception"].includes(row.status)
      ? "Revalidate the evidence for this head" : row.next }))
  if (open.length) return { phase: "acceptance", open }
  if (live.state === "MERGED") {
    const commit = live.mergeCommit?.oid
    if (!shaPattern.test(commit)) return { phase: "merged", next: ["Read the exact merge commit"] }
    const missing = ["CI", "Android"].filter(name => {
      const latest = live.runs?.find(run => run.name === name && run.headSha === commit && run.event === "push")
      return latest?.status !== "completed" || latest.conclusion !== "success"
    })
    if (missing.length) return {
      phase: "post-merge checks",
      next: missing.map(name => `Verify ${name} for ${commit}`),
      runs: live.runs,
    }
    if (record.production?.commit !== commit) {
      return { phase: "production verification", next: ["Verify the public domain serves the merge commit and record the smoke test"],
        promotionApproval: record.promotionApproval?.head === commit ? record.promotionApproval.evidence : undefined }
    }
    if (!live.parentIssue || live.parentIssue.number !== record.parent || !Array.isArray(live.childIssues)) {
      return { phase: "issue reconciliation", next: ["Read the native parent and sub-issue states"] }
    }
    const recorded = new Set(record.requirements.map(row => row.issue))
    const actual = new Set(live.childIssues.map(issue => issue.number))
    if ([...recorded].some(number => !actual.has(number)) || [...actual].some(number => !recorded.has(number))) {
      return { phase: "issue reconciliation", next: ["Reconcile the requirements with the native sub-issue list"],
        missingRequirements: [...actual].filter(number => !recorded.has(number)),
        missingSubIssues: [...recorded].filter(number => !actual.has(number)) }
    }
    const issues = [...live.childIssues, live.parentIssue]
    const invalid = issues.filter(issue => issue.state === "closed" && issue.state_reason !== "completed")
    if (invalid.length) {
      return { phase: "issue reconciliation", next: ["Verify why these issues closed without a completed disposition"],
        issues: invalid.map(issue => issue.number) }
    }
    const blockers = live.parentBlockers?.filter(issue => issue.state !== "closed") ?? []
    if (blockers.length) return { phase: "issue reconciliation", next: ["Resolve native blocking links before parent closeout"],
      issues: blockers.map(issue => issue.number) }
    const remaining = issues.filter(issue => issue.state !== "closed").map(issue => issue.number)
    return remaining.length
      ? { phase: "closeout", next: ["Post the verified issue evidence with authorization, closing the parent after its children"], remaining }
      : { phase: "complete", next: [] }
  }
  if (live.state !== "OPEN") return { phase: "closed", next: ["Verify the PR disposition before continuing"] }
  const missingChecks = ["qa", reviewContext].filter(name => {
    const matches = live.checks?.filter(check => check.name === name) ?? []
    return matches.length !== 1 || matches[0].bucket !== "pass"
  })
  if (missingChecks.length) return { phase: "review and CI", next: missingChecks.map(name => `Verify ${name}`), checks: live.checks }
  if (live.isDraft || live.mergeable !== "MERGEABLE" || live.mergeStateStatus !== "CLEAN") {
    return { phase: "PR status", next: ["Investigate GitHub's merge status and resolve remaining conversations"], mergeable: live.mergeable, mergeState: live.mergeStateStatus, draft: live.isDraft }
  }
  return record.mergeApproval?.head === record.head
    ? { phase: "ready to merge", next: ["Use the recorded exact-head authorization in a separate merge operation"] }
    : { phase: "merge approval", next: ["Get approval to merge this exact head"] }
}

/** Generate comment text for a verified open issue. This helper does not write to GitHub. */
export function issueCloseout(input, live, issue) {
  const record = validateRelease(input)
  const state = resumeRelease(record, live)
  if (state.phase !== "closeout" || !state.remaining.includes(issue)) {
    throw new Error("Issue closeout requires a verified release and a currently open issue")
  }
  if (issue === record.parent && state.remaining.length > 1) throw new Error("Close the verified children before drafting parent closeout")
  const rows = record.requirements.filter(row => issue === record.parent || row.issue === issue)
  if (!rows.length) throw new Error("No acceptance requirements for that issue")
  const pr = `https://github.com/${record.repo}/pull/${record.pr}`
  const lines = [`Accepted in [PR #${record.pr}](${pr}).`, "", ...rows.map(row => {
    const links = row.evidence.map((url, index) => `[Evidence ${index + 1}](${url})`).join(" · ")
    const result = row.status === "exception"
      ? `Approved exception — ${row.limit} [Owner approval](${row.approval}). ` : ""
    return `- **${row.id}** (${row.scope}). ${result}${row.result} ${links}`
  }), "", ...record.production.evidence.map(url => `[Production verification](${url})`)]
  return lines.join("\n") + "\n"
}

function gh(args, acceptedExit = [0]) {
  try {
    return JSON.parse(execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }))
  } catch (error) {
    // gh pr checks exits nonzero for pending or failed checks while still returning JSON.
    if (acceptedExit.includes(error.status) && error.stdout?.trim()) return JSON.parse(error.stdout)
    if (args[0] === "pr" && args[1] === "checks" && /^no (?:required )?checks reported /m.test(error.stderr ?? "")) return []
    throw new Error(error.stderr?.trim() || error.message)
  }
}

/** Read all pages as individual JSON objects with older GitHub CLI versions. */
function ghIssuePages(resource) {
  const lines = execFileSync("gh", ["api", "--paginate", `${resource}?per_page=100`, "--jq", ".[] | @json"], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }).trim()
  return lines ? lines.split("\n").map(line => JSON.parse(line)) : []
}

/** Only a commit status targeting this repository's trusted coverage run is evidence. */
export function reviewCoverageRunId(repo, head, combined) {
  if (combined.sha !== head) return null
  const status = combined.statuses?.find(item => item.context === reviewContext)
  if (status?.state !== "success") return null
  const prefix = `https://github.com/${repo}/actions/runs/`
  if (!status.target_url?.startsWith(prefix)) return null
  const id = status.target_url.slice(prefix.length)
  return /^[1-9]\d*$/.test(id) ? id : null
}

export function isTrustedReviewCoverageRun(repo, id, run, prNumber) {
  if (String(run.id) !== id || run.path !== ".github/workflows/review-coverage.yml"
      || run.repository?.full_name !== repo || run.status !== "completed" || run.conclusion !== "success") return false
  if (run.event === "pull_request_target") {
    // GitHub exposes the PR source as head_branch even though this trigger uses the base workflow.
    return run.pull_requests?.some(pr => pr.number === prNumber
      && pr.base?.ref === "main" && pr.base.repo?.url === `https://api.github.com/repos/${repo}`) ?? false
  }
  return ["issue_comment", "workflow_dispatch"].includes(run.event)
    && run.head_branch === "main" && run.head_repository?.full_name === repo
}

/** Read the PR, its checks, and relevant native issues, then confirm the PR identity still matches. */
export function readReleaseGitHub(record) {
  const { repo, pr } = validateRelease(record)
  const live = gh(["pr", "view", String(pr), "-R", repo, "--json", "headRefOid,state,isDraft,mergeable,mergeStateStatus,mergeCommit"])
  if (live.headRefOid !== record.head) return live
  if (live.state === "OPEN") {
    // Workflow checks and the separately posted trusted commit status can share names.
    // Read the exact-head commit status directly so an advisory check cannot impersonate it.
    live.checks = gh(["pr", "checks", String(pr), "-R", repo, "--json", "name,bucket"], [1, 8])
      .filter(check => check.name !== reviewContext)
    const status = gh(["api", `repos/${repo}/commits/${record.head}/status`])
    const runId = reviewCoverageRunId(repo, record.head, status)
    if (runId && isTrustedReviewCoverageRun(repo, runId, gh(["api", `repos/${repo}/actions/runs/${runId}`]), pr)) {
      live.checks.push({ name: reviewContext, bucket: "pass" })
    }
  } else if (live.state === "MERGED" && shaPattern.test(live.mergeCommit?.oid)) {
    live.runs = gh(["run", "list", "-R", repo, "--commit", live.mergeCommit.oid, "--limit", "40",
      "--json", "name,event,headSha,status,conclusion,databaseId,url"])
    if (record.production?.commit === live.mergeCommit.oid) {
      const issuePath = `repos/${repo}/issues/${record.parent}`
      live.parentIssue = gh(["api", issuePath])
      live.childIssues = ghIssuePages(`${issuePath}/sub_issues`)
      live.parentBlockers = ghIssuePages(`${issuePath}/dependencies/blocked_by`)
    }
  }
  const final = gh(["pr", "view", String(pr), "-R", repo, "--json", "headRefOid,state,mergeCommit"])
  if (final.headRefOid !== live.headRefOid || final.state !== live.state
      || final.mergeCommit?.oid !== live.mergeCommit?.oid) {
    throw new Error("The PR changed during verification. Resume against the updated PR.")
  }
  return live
}

async function main([mode, filename, issue, extra]) {
  if (!["resume", "validate", "closeout"].includes(mode) || !filename || extra
      || (mode !== "closeout" && issue) || (mode === "closeout" && !/^\d+$/.test(issue ?? ""))) {
    throw new Error("Usage: release:resume -- <validate|resume|closeout> <record.json> [issue]")
  }
  const record = validateRelease(JSON.parse(await readFile(filename, "utf8")))
  if (mode === "validate") return console.log(`Valid release record for PR #${record.pr}`)
  const live = readReleaseGitHub(record)
  if (mode === "closeout") return process.stdout.write(issueCloseout(record, live, Number(issue)))
  console.log(JSON.stringify({ pr: record.pr, head: record.head, ...resumeRelease(record, live) }, null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
