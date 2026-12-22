import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"

const source = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), "../lib/atmosphere/tone-proof-runtime.ts"),
  "utf8",
)

const outputSource = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../lib/atmosphere/station-output.ts"), "utf8")

test("the proof drone accepts a typed optional destination without changing lazy runtime imports", () => {
  assert.match(source, /import\s+type\s+\{\s*InputNode\s*\}/)
  assert.match(source, /destination\?:\s*InputNode/)
  assert.match(outputSource, /if\s*\(destination\)\s*output\.connect\(destination\)/)
  assert.match(outputSource, /else\s*output\.toDestination\(\)/)
})

test("the proof drone returns a callable handle with private ramped volume control", () => {
  assert.match(source, /type\s+ToneProofDronePlaybackHandle\s*=\s*\(\(\)\s*=>\s*void\)\s*&/)
  assert.match(source, /dispose\(seconds\?: number\):\s*Promise<void>/)
  assert.match(source, /stopPlayback\.setVolume\s*=\s*\(nextVolume[^)]*seconds\s*=\s*0\.08\)/)
  assert.match(outputSource, /user\.gain\.rampTo\(musicGain\(nextVolume\), seconds,/)
  assert.match(source, /stopPlayback\.dispose\s*=\s*beginCleanup/)
  assert.match(source, /return\s+stopPlayback\b/)
})

test("the proof drone keeps global volume updates and disposes its complete graph once", () => {
  assert.match(source, /for \(const node of volumeNodes\) node\.setVolume\(volume\)/)
  for (const node of ["baseOscillator", "detunedOscillator", "lowOscillator", "filter"]) {
    assert.match(source, new RegExp(`disposeToneNode\\(${node}\\)`), `missing disposal for ${node}`)
  }
  assert.match(source, /if\s*\(disposed\s*\|\|\s*scheduled\)\s*return/)
  assert.match(source, /if\s*\(cleanupPromise\)\s*\{[\s\S]*?return cleanupPromise\s*\}/)
  assert.match(source, /disposed\s*=\s*true/)
  assert.match(source, /output\.dispose\(\)/)
  assert.match(outputSource, /window\.setTimeout/)
  assert.match(source, /fadeWait\?\.reschedule\(seconds\)/)
  assert.match(source, /await fadeWait\.promise/)
  assert.match(source, /createStationOutput\([^\n]*readVolume\?\.\(\) \?\? volume, destination\)/)
  assert.match(source, /output\.setVolume\(readVolume\(\), 0\)/)
})
