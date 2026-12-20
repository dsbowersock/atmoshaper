import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'

/** Parent directories may be shared. The final campaign directory is claimed
 * atomically so a previous or simultaneous run can never mix receipts. */
export async function makeRunDirectory(path) {
  await mkdir(dirname(path), { recursive: true })
  await mkdir(path)
}

/** The App Router embeds its build ID in the escaped initial Flight payload.
 * Require a unique actual identifier, not a substring anywhere in the HTML. */
export function readServedBuildId(html) {
  const ids = new Set([...html.matchAll(/\\"b\\":\\"([A-Za-z0-9_-]+)\\"/g)].map(match => match[1]))
  if (ids.size !== 1) throw new Error('The served Music HTML did not identify one Next build.')
  return [...ids][0]
}

/** The local build ID must match each measured page. A source revision becomes
 * proven only with the same-build receipt from the clean local build wrapper. */
export function bindBuildProof(servedBuildId, localBuildId, proof) {
  if (!localBuildId || servedBuildId !== localBuildId) throw new Error('Serving Next build differs from the expected local build.')
  if (proof && proof.buildId !== servedBuildId) throw new Error('The local source build proof does not match the served build.')
  const provenSourceRevision = proof?.cleanSource && /^[a-f0-9]{40}$/.test(proof.sourceRevision)
    ? proof.sourceRevision : null
  return { servedBuildId, provenSourceRevision }
}
