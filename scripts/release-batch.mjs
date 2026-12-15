#!/usr/bin/env node
import { createWriteStream } from "node:fs"
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises"
import { spawn, execFileSync } from "node:child_process"
import { once } from "node:events"
import { isAbsolute, join, sep } from "node:path"

function disk() {
  return {
    blocks: execFileSync("df", ["-B1", "/"], { encoding: "utf8" }).trim(),
    inodes: execFileSync("df", ["-i", "/"], { encoding: "utf8" }).trim(),
  }
}

async function main([scratchRoot, evidenceDir, separator, command, ...args]) {
  if (!isAbsolute(scratchRoot ?? "") || !isAbsolute(evidenceDir ?? "") || separator !== "--" || !command) {
    throw new Error("Usage: release:batch -- <persistent-scratch-root> <new-evidence-directory> -- <command> [args]")
  }
  const root = await realpath(scratchRoot)
  if (root === "/tmp" || root.startsWith("/tmp" + sep)) throw new Error("Use a persistent scratch root")
  const before = disk()
  await mkdir(evidenceDir)
  const evidencePath = await realpath(evidenceDir)
  const scratch = await mkdtemp(join(root, "release-"))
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
  const after = disk()
  const usedBytes = Number(execFileSync("du", ["-s", "-B1", scratch], { encoding: "utf8" }).split(/\s+/)[0])
  // Evidence is supplied by the test runner. A zero code alone cannot justify removing the build.
  let metadata
  try {
    metadata = JSON.parse(await readFile(join(evidencePath, "result.json"), "utf8"))
  } catch (error) {
    if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error
  }
  const files = await readdir(evidencePath)
  const retained = files.some(name => !["run.log", "result.json"].includes(name))
  const verified = exitCode === 0 && !signal && retained && /^[a-f0-9]{40}$/.test(metadata?.commit)
    && typeof metadata.buildId === "string" && metadata.buildId.length > 0
    && typeof metadata.settings === "object" && metadata.settings !== null
  if (verified) await rm(scratch, { recursive: true })
  const report = { evidence: evidencePath, before, after, afterCleanup: disk(), scratch, usedBytes, cleaned: verified, exitCode, signal }
  await writeFile(join(evidencePath, "batch.json"), JSON.stringify(report, null, 2) + "\n", { flag: "wx" })
  console.log(JSON.stringify(report, null, 2))
  process.exitCode = exitCode || (verified ? 0 : 2)
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
