import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { GENERATIVE_FM_PIECES } from '../lib/atmosphere/generative-fm-catalog.js'
import { buildPriorityStageDescriptors } from '../scripts/music-performance/priority-stage-recipe.mjs'

const load = relative => JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'))

test('Last Transit prepares only the authored first recording at natural duration', () => {
  const recipes = load('../scripts/music-performance/priority-rank-298.json')
  const piece = GENERATIVE_FM_PIECES.find(station => station.id === 'last-transit')
  const source = ['truck-first.wav', 'truck-unused.wav']
  const result = buildPriorityStageDescriptors(recipes['last-transit'], { 'idling-truck': source }, piece.sampleNameGroups, url => url, 17)
  assert.deepEqual(result, { descriptors: [{ group: 'last-transit__idling-truck', ordinal: 0, source: 'truck-first.wav', seed: 17,
    effect: { type: 'reverb', decay: 5, wet: .5 } }], direct: [] })
  assert.deepEqual(source, ['truck-first.wav', 'truck-unused.wav'])
})

test('only Last Transit has a new render recipe among the exact frozen rank 44–51 stations', () => {
  const recipes = load('../scripts/music-performance/priority-rank-298.json')
  const selected = load('../docs/qa/music-performance-285-ranking.json').stations.filter(station => station.optimizationIssue === 298)
  assert.deepEqual(selected.map(station => station.rank), [44,45,46,47,48,49,50,51])
  assert.deepEqual(selected.map(station => station.id), ['generative-fm-drones', 'generative-fm-meditation', 'generative-fm-uun', 'generative-fm-zed',
    'generative-fm-last-transit', 'generative-fm-at-sunrise', 'generative-fm-sevenths', 'generative-fm-no-refrain'])
  assert.deepEqual(Object.keys(recipes), ['last-transit'])
})
