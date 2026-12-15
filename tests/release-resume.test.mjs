import assert from "node:assert/strict"
import { createServer } from "node:net"
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { issueCloseout, resumeRelease, validateRelease, reviewCoverageRunId, isTrustedReviewCoverageRun } from "../scripts/release-resume.mjs"
import { readDevice, summarizeDevice } from "../scripts/clock-device-preflight.mjs"
import { publishReviewReceipt } from "../scripts/archive-review-receipts.mjs"
import { inspectBatchArtifacts, validBatchMetadata } from "../scripts/release-batch.mjs"
import { productionState } from "../scripts/verify-release-production.mjs"

const head = "a".repeat(40)
const commit = "b".repeat(40)
const proof = "https://github.com/example/clock/actions/runs/42"
const requirement = {
  id: "device-1", issue: 20, scope: "Older browser Clock", status: "passed", head,
  result: "Held steady through minute 20.", evidence: [proof],
}
const record = {
  version: 1, repo: "example/clock", pr: 42, parent: 19, head, requirements: [requirement],
}
const open = {
  headRefOid: head, state: "OPEN", isDraft: false, mergeable: "MERGEABLE", mergeStateStatus: "CLEAN",
  checks: [{ name: "qa", bucket: "pass" }, { name: "AtmoShaper review coverage", bucket: "pass" }],
}
const merged = {
  ...open, state: "MERGED", mergeCommit: { oid: commit },
  parentIssue: { number: 19, state: "open" },
  childIssues: [{ number: 20, state: "open" }],
  runs: ["CI", "Android"].map(name => ({ name, headSha: commit, event: "push", status: "completed", conclusion: "success" })),
}
const production = { commit, domain: "www.example.org", evidence: [proof] }

test("a new head or a stale requirement gives a concrete acceptance step without claiming completion", () => {
  assert.equal(resumeRelease(record, { ...open, headRefOid: commit }).phase, "head changed")
  const changed = { ...record, requirements: [{ ...requirement, head: commit }] }
  assert.deepEqual(resumeRelease(changed, open).open, [{ issue: 20, id: "device-1", next: "Revalidate the evidence for this head" }])
  const pending = { ...record, requirements: [{ ...requirement, status: "pending", next: "Measure on an older browser" }] }
  assert.equal(resumeRelease(pending, open).open[0].next, "Measure on an older browser")
})

test("an approved exception requires measured scope, evidence and a linked owner decision", () => {
  const exception = { ...requirement, status: "exception", limit: "This browser profile only", approval: proof }
  assert.throws(() => validateRelease({ ...record, requirements: [{ ...exception, approval: undefined }] }), /owner approval/)
  assert.throws(() => validateRelease({ ...record, requirements: [{ ...exception, evidence: [] }] }), /evidence/)
  const accepted = { ...record, requirements: [exception], production }
  assert.match(issueCloseout(accepted, merged, 20), /This browser profile only.*Owner approval/)
  assert.throws(() => issueCloseout(accepted, merged, 21), /currently open/)
  assert.throws(() => issueCloseout(accepted, merged, 19), /children/)
})

test("PR checks, open conversations, and exact-head merge approval are independent", () => {
  assert.equal(resumeRelease(record, { ...open, checks: [] }).phase, "review and CI")
  assert.equal(resumeRelease(record, { ...open, mergeStateStatus: "BLOCKED" }).phase, "PR status")
  assert.equal(resumeRelease(record, open).phase, "merge approval")
  assert.equal(resumeRelease({ ...record, mergeApproval: { head: commit, evidence: proof } }, open).phase, "merge approval")
  assert.equal(resumeRelease({ ...record, mergeApproval: { head, evidence: proof } }, open).phase, "ready to merge")
})

test("closeout requires both exact push workflows and verification on the merge commit", () => {
  assert.equal(resumeRelease({ ...record, production }, { ...merged, runs: [] }).phase, "post-merge checks")
  const unrelated = merged.runs.map(run => ({ ...run, event: "pull_request" }))
  assert.equal(resumeRelease({ ...record, production }, { ...merged, runs: unrelated }).phase, "post-merge checks")
  const pending = [{ ...merged.runs[0], status: "queued" }, ...merged.runs]
  assert.equal(resumeRelease(record, { ...merged, runs: pending }).phase, "post-merge checks")
  assert.equal(resumeRelease({ ...record, production: { ...production, commit: head } }, merged).phase, "production verification")
  assert.match(issueCloseout({ ...record, production }, merged, 20), /Accepted in.*PR #42/)
})

test("a ready production build can still be staged behind the public alias", () => {
  const build = { readyState: "READY", target: "production", url: "new.vercel.app", id: "new" }
  assert.equal(productionState({ id: "old" }, build, build.url), "production build staged")
  assert.equal(productionState({ id: "new" }, build, build.url), "serving requested commit")
  assert.equal(productionState({ id: "new" }, build, "other.vercel.app"), "wrong deployment URL")
})

test("device preflight distinguishes missing charge, excess temperature and foreground state", () => {
  assert.deepEqual(summarizeDevice("USB powered: true\nlevel: 55\ntemperature: 351", "mResumedActivity: com.android.chrome/.Main", 55, 36), {
    charge: 55, temperature: 35.1, powered: true, foreground: "com.android.chrome", blockers: [],
  })
  assert.equal(summarizeDevice("level: 12\ntemperature: 432", "", 55, 36).blockers.length, 3)
})

test("preflight uses only the forwarded, explicit device transport and handles fragmented replies", async (t) => {
  if (process.platform === "win32") return t.skip("Unix forward is hosted on DAKS")
  const directory = await mkdtemp(join(tmpdir(), "clock-preflight-test-"))
  const path = join(directory, "adb.sock")
  const services = []
  const server = createServer((client) => {
    let input = Buffer.alloc(0)
    client.on("data", (data) => {
      input = Buffer.concat([input, data])
      if (input.length < 4) return
      const size = Number.parseInt(input.subarray(0, 4).toString(), 16)
      if (input.length < size + 4) return
      services.push(input.subarray(4, size + 4).toString())
      input = input.subarray(size + 4)
      if (services.length === 1) {
        client.write("OK")
        setImmediate(() => client.write("AY"))
      } else {
        client.end("OKAYSM-N950U1\n")
      }
    })
  })
  await new Promise(resolve => server.listen(path, resolve))
  try {
    assert.equal(await readDevice(path, "device-123", "getprop ro.product.model"), "SM-N950U1")
    assert.deepEqual(services, ["host:transport:device-123", "shell:getprop ro.product.model"])
    await assert.rejects(readDevice(join(directory, "absent.sock"), "device-123", "getprop ro.product.model"), /ENOENT/)
  } finally {
    await new Promise(resolve => server.close(resolve))
    await rm(directory, { recursive: true })
  }
})


test("resume ends when every native issue is completed and reports catalog mismatches", () => {
  const complete = { ...merged, parentIssue: { number: 19, state: "closed", state_reason: "completed" },
    childIssues: [{ number: 20, state: "closed", state_reason: "completed" }] }
  assert.equal(resumeRelease({ ...record, production }, complete).phase, "complete")
  assert.throws(() => issueCloseout({ ...record, production }, complete, 20), /currently open/)
  assert.deepEqual(resumeRelease({ ...record, production }, { ...complete, childIssues: [] }).missingSubIssues, [20])
  assert.equal(resumeRelease({ ...record, production }, {
    ...complete, childIssues: [{ number: 20, state: "closed", state_reason: "not_planned" }],
  }).phase, "issue reconciliation")
})

test("an ADB preflight classifies a fragmented server failure without printing the device serial", async (t) => {
  if (process.platform === "win32") return t.skip("Unix forward is hosted on DAKS")
  const directory = await mkdtemp(join(tmpdir(), "clock-preflight-failure-"))
  const path = join(directory, "adb.sock")
  const server = createServer((client) => {
    client.once("data", () => {
      const reason = "device device-123 unauthorized"
      client.write("FAIL" + Buffer.byteLength(reason).toString(16).padStart(4, "0"))
      setImmediate(() => client.end(reason))
    })
  })
  await new Promise(resolve => server.listen(path, resolve))
  try {
    await assert.rejects(readDevice(path, "device-123", "getprop ro.product.model"), {
      message: "Device authorization is pending. Unlock it and accept the debugging prompt.",
    })
  } finally {
    await new Promise(resolve => server.close(resolve))
    await rm(directory, { recursive: true })
  }
})

test("batch artifacts require a nonempty retained file and no link to disposable data", async (t) => {
  if (process.platform === "win32") return t.skip("The DAKS runner checks Unix artifact links")
  const directory = await mkdtemp(join(tmpdir(), "batch-evidence-test-"))
  try {
    const nested = join(directory, "captures")
    await mkdir(nested)
    await writeFile(join(directory, "run.log"), "runner output")
    assert.equal(await inspectBatchArtifacts(directory), 0)
    await writeFile(join(nested, "frame.png"), "retained trace")
    assert.equal(await inspectBatchArtifacts(directory), 1)
    await symlink(join(nested, "frame.png"), join(directory, "trace-link.png"))
    assert.equal(await inspectBatchArtifacts(directory), null)
    await rm(join(directory, "trace-link.png"))
    await rm(join(directory, "run.log"))
    await symlink(join(nested, "frame.png"), join(directory, "run.log"))
    assert.equal(await inspectBatchArtifacts(directory), null)
  } finally {
    await rm(directory, { recursive: true })
  }
})

test("review archives preserve a valid receipt and surface corruption rather than ignoring it", async () => {
  const directory = await mkdtemp(join(tmpdir(), "review-archive-test-"))
  try {
    const content = '{"example":"complete receipt"}\n'
    assert.equal(await publishReviewReceipt(directory, 42, content), true)
    assert.equal(await publishReviewReceipt(directory, 42, content), false)
    const files = await readdir(directory)
    assert.equal(files.length, 1)
    const receipt = join(directory, files[0])
    assert.equal(await readFile(receipt, "utf8"), content)
    await writeFile(receipt, "partial")
    await assert.rejects(publishReviewReceipt(directory, 42, content), /digest check/)
    assert.equal(await readFile(receipt, "utf8"), "partial")
  } finally {
    await rm(directory, { recursive: true })
  }
})

test("release cleanup requires typed, nonblank build metadata", () => {
  const metadata = { commit: head, buildId: "fixture", settings: {} }
  assert.equal(validBatchMetadata(metadata), true)
  assert.equal(validBatchMetadata({ ...metadata, commit: [head] }), false)
  assert.equal(validBatchMetadata({ ...metadata, buildId: "  " }), false)
  assert.equal(validBatchMetadata({ ...metadata, settings: [] }), false)
})

test("the exact trusted coverage workflow is required independently of passing named check runs", () => {
  const target = "https://github.com/example/clock/actions/runs/123"
  const status = { context: "AtmoShaper review coverage", state: "success", target_url: target }
  assert.equal(reviewCoverageRunId(record.repo, head, { sha: head, statuses: [status] }), "123")
  assert.equal(reviewCoverageRunId(record.repo, head, { sha: commit, statuses: [status] }), null)
  assert.equal(reviewCoverageRunId(record.repo, head, { sha: head, statuses: [{ ...status, target_url: "https://example.org/123" }] }), null)
  const repository = { full_name: record.repo }
  const run = { id: 123, path: ".github/workflows/review-coverage.yml", repository, head_repository: repository,
    head_branch: "main", event: "workflow_dispatch", status: "completed", conclusion: "success" }
  assert.equal(isTrustedReviewCoverageRun(record.repo, "123", run, record.pr), true)
  assert.equal(isTrustedReviewCoverageRun(record.repo, "123", { ...run, path: ".github/workflows/ci.yml" }, record.pr), false)
  assert.equal(isTrustedReviewCoverageRun(record.repo, "123", { ...run, head_branch: "codex/release" }, record.pr), false)
  const targetRun = { ...run, event: "pull_request_target", head_branch: "codex/release",
    pull_requests: [{ number: record.pr, base: { ref: "main", repo: { url: `https://api.github.com/repos/${record.repo}` } } }] }
  assert.equal(isTrustedReviewCoverageRun(record.repo, "123", targetRun, record.pr), true)
  assert.equal(isTrustedReviewCoverageRun(record.repo, "123", targetRun, record.pr + 1), false)
})
