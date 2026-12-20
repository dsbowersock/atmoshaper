import { execFileSync, spawnSync } from 'node:child_process'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
import { nativeMeasurementBuildProof } from './provenance.mjs'

/** Run the existing Browser QA or Android preview build and retain an exact
 * source-identity receipt only when the Git worktree stays clean. */
function sourceState() {
  return {
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    clean: !execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], { encoding: 'utf8' }).trim(),
  }
}
const { values } = parseArgs({ options: { native: { type: 'boolean' } } })
const proofPath = new URL(values.native ? '../../output/android/music-performance-build-proof.json' : '../../.next/music-performance-build-proof.json', import.meta.url)
await rm(proofPath, { force: true })
const before = sourceState()
const result = spawnSync(process.execPath, ['--run', values.native ? 'android:build' : 'build:browser-qa'], { stdio: 'inherit' })
if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status ?? 1)
const after = sourceState()
let proof
if (values.native) {
  const original = await readFile(new URL('../../output/android/build-proof.json', import.meta.url))
  const apk = await readFile(new URL('../../output/android/AtmoShaper-preview.apk', import.meta.url))
  proof = nativeMeasurementBuildProof(original, createHash('sha256').update(apk).digest('hex'), before, after)
} else {
  const buildId = (await readFile(new URL('../../.next/BUILD_ID', import.meta.url), 'utf8')).trim()
  proof = {
    schemaVersion: 1, buildId, sourceRevision: before.revision,
    cleanSource: before.clean && after.clean && before.revision === after.revision,
    builtAt: new Date().toISOString(),
  }
}
await writeFile(proofPath, JSON.stringify(proof, null, 2))
console.log(JSON.stringify(proof))
