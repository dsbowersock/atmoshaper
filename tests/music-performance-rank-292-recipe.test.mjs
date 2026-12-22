import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { getPlayableAtmosphereStations } from '../lib/atmosphere/stations.js'
import { buildPriorityStageDescriptors } from '../scripts/music-performance/priority-stage-recipe.mjs'

const recipes = JSON.parse(readFileSync(new URL('../scripts/music-performance/priority-rank-292.json', import.meta.url)))
const ranking = JSON.parse(readFileSync(new URL('../docs/qa/music-performance-285-ranking.json', import.meta.url)))

test('priority rank 4–11 local render recipes cover exactly the frozen station assignments and runtime instrument groups', () => {
  const assigned = ranking.stations.filter(station => station.optimizationIssue === 292)
  assert.deepEqual(Object.keys(recipes).map(piece => 'generative-fm-' + piece), assigned.map(station => station.id))
  // Full original array counts from the frozen source manifest; note maps are
  // resolved independently by the pinned nearest-note utility at preparation.
  const arrays = { 'snare-brush-stir': 28, 'guitar-coil-spank': 11, 'guitar-dusty': 11 }
  const expected = [11, 28, 43, 22, 15, 32, 24, 40]
  for (const [i, station] of assigned.entries()) {
    const runtime = getPlayableAtmosphereStations().find(item => item.id === station.id).runtime
    const recipe = recipes[runtime.pieceId]
    const index = Object.fromEntries([...recipe.rendered.map(group => group.source), ...recipe.direct].map(name => [
      name, arrays[name] ? Array.from({ length: arrays[name] }, (_, ordinal) => `${name}/${ordinal}`) : { C3: `${name}/C3` },
    ]))
    const compiled = buildPriorityStageDescriptors(recipe, index, runtime.sampleNameGroups, value => value, 1)
    assert.equal(compiled.descriptors.length, expected[i], station.id)
  }
})

test('prepared source recipes preserve the direct instruments and exact authored sparse note keys at the score boundary', () => {
  assert.deepEqual(recipes['spring-again'].direct, ['vsco2-violins-susvib', 'vsco2-cello-susvib-f'])
  assert.deepEqual(recipes['stream-of-consciousness'].direct, ['snare-brush-hit-p', 'ride-brush-p'])
  assert.deepEqual(recipes['spring-again'].rendered[0].notes, ['C3', 'E3', 'G3', 'B3', 'D4', 'F4', 'A4', 'C5', 'E5', 'G5', 'B5'])
  assert.deepEqual(recipes.soundtrack.rendered[0].notes, ['C2', 'Eb2', 'G2', 'C3', 'Eb3', 'G3', 'C4', 'Eb4', 'G4'])
  assert.deepEqual(recipes.soundtrack.rendered[1].notes, ['C5', 'Eb5', 'G5', 'C6', 'Eb6', 'G6'])
  assert.deepEqual(recipes['a-viable-system'].rendered[1].notes, ['G0', 'B0', 'D1', 'F1', 'A1', 'C2', 'E2', 'G2', 'B2'])
})
