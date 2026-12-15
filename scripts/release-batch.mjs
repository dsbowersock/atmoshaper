#!/usr/bin/env node
import { createWriteStream } from "node:fs"
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises"
import { spawn, execFileSync } from "node:child_process"
import { once } from "node:events"
import { isAbsolute, join, sep } from "node:path"
import { pathToFileURL } from "node:url"

function disk(scratchRoot, evidenceDir) {
  const filesystems = ["/", scratchRoot, evidenceDir]
  return {
    blocks: execFileSync("df", ["-B1", ...filesystems], { encoding: "utf8" }).trim(),
    inodes: execFileSync("df", ["-i", ...filesystems], { encoding: "utf8" }).trim(),
  }
}

/** Count durable artifacts without following links back into disposable scratch. */
export async function inspectBatchArtifacts(directory, isRoot = true) {
  let count = 0
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (isRoot && ["run.log", "result.json", "batch.json"].includes(entry.name)) continue
    const file = join(directory, entry.name)
    const info = await lstat(file)
    if (info.isDirectory()) {
      const nested = await inspectBatchArtifacts(file, false)
      if (nested === null) return null
      count += nested
    } else if (info.isFile()) {
      if (info.size > 0) count += 1
    } else {
      return null
    }
  }
  return count
}

/** Confirm both identity and type after a child has finished writing. */
async function assertOwnedDirectory(path, original) {
  const current = await lstat(path)
  if (!current.isDirectory() || current.dev !== original.dev || current.ino !== original.ino
      || await realpath(path) !== path) {
    throw new Error("A batch directory was replaced. Scratch was preserved.")
  }
}

export function validBatchMetadata(metadata) {
  return typeof metadata?.commit === "string" && /^[a-f0-9]{40}$/.test(metadata.commit)
    && typeof metadata.buildId === "string" && metadata.buildId.trim().length > 0
    && metadata.settings !== null && typeof metadata.settings === "object" && !Array.isArray(metadata.settings)
}

async function main([scratchRoot, evidenceDir, separator, command, ...args]) {
  if (!isAbsolute(scratchRoot ?? "") || !isAbsolute(evidenceDir ?? "") || separator !== "--" || !command) {
    throw new Error("Usage: release:batch -- <persistent-scratch-root> <new-evidence-directory> -- <command> [args]")
  }
  const root = await realpath(scratchRoot)
  if (root === "/tmp" || root.startsWith("/tmp" + sep)) throw new Error("Use a persistent scratch root")
  await mkdir(evidenceDir)
  const evidencePath = await realpath(evidenceDir)
  const before = disk(root, evidencePath)
  const scratch = await mkdtemp(join(root, "release-"))
  const [evidenceIdentity, scratchIdentity] = await Promise.all([lstat(evidencePath), lstat(scratch)])
  const output = createWriteStream(join(evidencePath, "run.log"), { flags: "wx" })
  const finished = once(output, "finish")
  const child = spawn(command, args, {
    env: { ...process.env, TMPDIR: scratch, RELEASE_SCRATCH: scratch, RELEASE_EVIDENCE: evidencePath },
    stdio: ["inherit", "pipe", "pipe"],
  })
  child.stdout.pipe(output, { end: false })
  child.stderr.pipe(output, { end: false })
  let exitCode
  let signal
  try {
    [exitCode, signal] = await once(child, "close")
  } catch (error) {
    output.write(error.message + "\n")
    exitCode = 1
  }
  output.end()
  await finished
  await Promise.all([assertOwnedDirectory(evidencePath, evidenceIdentity), assertOwnedDirectory(scratch, scratchIdentity)])
  const after = disk(root, evidencePath)
  const usedBytes = Number(execFileSync("du", ["-s", "-B1", scratch], { encoding: "utf8" }).split(/\s+/)[0])
  // Evidence is supplied by the test runner. A zero code alone cannot justify removing the build.
  let metadata
  try {
    const file = join(evidencePath, "result.json")
    if ((await lstat(file)).isFile()) metadata = JSON.parse(await readFile(file, "utf8"))
  } catch (error) {
    if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error
  }
  const retainedFiles = await inspectBatchArtifacts(evidencePath)
  const verified = exitCode === 0 && !signal && retainedFiles > 0 && validBatchMetadata(metadata)
  const report = { evidence: evidencePath, before, after, afterCleanup: after, scratch, usedBytes, retainedFiles, cleaned: false, exitCode, signal }
  const receipt = join(evidencePath, "batch.json")
  // Reserve the tool-owned receipt before cleanup. A child-created collision must keep scratch.
  await writeFile(receipt, JSON.stringify(report, null, 2) + "\n", { flag: "wx" })
  if (verified) {
    await assertOwnedDirectory(scratch, scratchIdentity)
    await rm(scratch, { recursive: true })
    report.cleaned = true
    report.afterCleanup = disk(root, evidencePath)
    await writeFile(receipt, JSON.stringify(report, null, 2) + "\n")
  }
  console.log(JSON.stringify(report, null, 2))
  process.exitCode = exitCode || (verified ? 0 : 2)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
