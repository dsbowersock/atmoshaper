import { execFileSync, spawnSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'

/** Run the existing inert Browser QA build and retain an exact source-identity
 * receipt only when the Git worktree is clean before and after that build. */
function sourceState() {
  return {
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    clean: !execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], { encoding: 'utf8' }).trim(),
  }
}
const before = sourceState()
const result = spawnSync(process.execPath, ['--run', 'build:browser-qa'], { stdio: 'inherit' })
if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status ?? 1)
const after = sourceState()
const buildId = (await readFile(new URL('../../.next/BUILD_ID', import.meta.url), 'utf8')).trim()
const proof = {
  schemaVersion: 1, buildId, sourceRevision: before.revision,
  cleanSource: before.clean && after.clean && before.revision === after.revision,
  builtAt: new Date().toISOString(),
}
await writeFile(new URL('../../.next/music-performance-build-proof.json', import.meta.url), JSON.stringify(proof, null, 2))
console.log(JSON.stringify(proof))
