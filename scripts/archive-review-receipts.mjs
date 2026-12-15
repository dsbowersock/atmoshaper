#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { link, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { readCodeRabbitGitHubReceipts } from "./coderabbit-github-receipts.mjs"

function githubPages(repo, resource) {
  const data = execFileSync("gh", ["api", "--paginate", `repos/${repo}/${resource}?per_page=100`, "--jq", ".[] | @json"], {
    encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
  }).trim()
  return data ? data.split("\n").map(line => JSON.parse(line)) : []
}

/** Publish a complete receipt without replacing an existing content-addressed file. */
export async function publishReviewReceipt(root, receiptId, payload) {
  if (!Number.isSafeInteger(receiptId) || receiptId <= 0) throw new Error("Invalid review receipt ID")
  const digest = createHash("sha256").update(payload).digest("hex")
  const name = `${receiptId}-${digest}.json`
  const directory = await mkdtemp(join(root, ".pending-"))
  const pending = join(directory, "receipt.json")
  const target = join(root, name)
  try {
    await writeFile(pending, payload, { flag: "wx", mode: 0o600 })
    try {
      // Link on the same filesystem publishes the complete content or reports EEXIST.
      await link(pending, target)
      return true
    } catch (error) {
      if (error.code !== "EEXIST") throw error
      const existing = await readFile(target)
      if (createHash("sha256").update(existing).digest("hex") !== digest) {
        throw new Error(`Archived review receipt failed its digest check: ${name}. Preserve it separately before retrying.`)
      }
      return false
    }
  } finally {
    await rm(directory, { recursive: true })
  }
}

/** Preserve normalized completed review ranges as local evidence without granting these files gate authority. */
async function main([repo, pr, folder, extra]) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "") || !/^[1-9]\d*$/.test(pr ?? "") || !folder || extra) {
    throw new Error("Usage: review:archive -- <owner/repo> <pr-number> <evidence-directory>")
  }
  const comments = githubPages(repo, `issues/${pr}/comments`)
  const reviews = githubPages(repo, `pulls/${pr}/reviews`)
  const receipts = readCodeRabbitGitHubReceipts(Number(pr), reviews, comments)
    .filter(receipt => receipt.selected === receipt.parsed && Number.isSafeInteger(receipt.id))
  const root = join(resolve(folder), repo.replace("/", "--"), `pr-${pr}`)
  await mkdir(root, { recursive: true, mode: 0o700 })
  let added = 0
  for (const receipt of receipts) {
    const payload = JSON.stringify({ version: 1, repo, ...receipt }, null, 2) + "\n"
    if (await publishReviewReceipt(root, receipt.id, payload)) added += 1
  }
  console.log(JSON.stringify({ receipts: receipts.length, added, directory: root }, null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
