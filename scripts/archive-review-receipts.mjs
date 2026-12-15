#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { readCodeRabbitGitHubReceipts } from "./coderabbit-github-receipts.mjs"

function githubPages(repo, resource) {
  const data = execFileSync("gh", ["api", "--paginate", `repos/${repo}/${resource}?per_page=100`, "--jq", ".[] | @json"], {
    encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
  }).trim()
  return data ? data.split("\n").map(line => JSON.parse(line)) : []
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
    const digest = createHash("sha256").update(payload).digest("hex")
    try {
      await writeFile(join(root, `${receipt.id}-${digest}.json`), payload, { flag: "wx", mode: 0o600 })
      added += 1
    } catch (error) {
      if (error.code !== "EEXIST") throw error
    }
  }
  console.log(JSON.stringify({ receipts: receipts.length, added, directory: root }, null, 2))
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
