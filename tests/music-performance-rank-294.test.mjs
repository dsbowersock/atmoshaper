import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { GENERATIVE_FM_PIECES } from '../lib/atmosphere/generative-fm-catalog.js'
import { buildPriorityStageDescriptors } from '../scripts/music-performance/priority-stage-recipe.mjs'

const load = relative => JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'))
const recipes = load('../scripts/music-performance/priority-rank-294.json')
const ranking = load('../docs/qa/music-performance-285-ranking.json')

test('the rank 12–19 recipes retain the frozen individual station assignment', () => {
  const selected = ranking.stations.filter(station => station.optimizationIssue === 294)
  assert.deepEqual(selected.map(station => station.rank), [12, 13, 14, 15, 16, 17, 18, 19])
  assert.deepEqual(Object.keys(recipes).map(piece => 'generative-fm-' + piece), selected.map(station => station.id))
})

test('each prepared recipe covers the station runtime alternatives and authored role counts', () => {
  const expected = {
    'agua-ravine': [13, 6], 'documentary-films': [8, 4, 1], townsend: [4, 25], 'return-to-form': [16],
    apoapsis: [12, 12], moment: [9, 9, 9], 'timbral-oscillations': [14], remembering: [13],
  }
  for (const [piece, recipe] of Object.entries(recipes)) {
    const groups = GENERATIVE_FM_PIECES.find(station => station.id === piece).sampleNameGroups
    const index = Object.fromEntries(recipe.rendered.map(group => [group.source, group.notes ? { C3: 'c3.wav' } : Array.from({ length: 25 }, (_, i) => `${i}.wav`)]))
    const result = buildPriorityStageDescriptors(recipe, index, groups, url => '/source/' + url, 11)
    assert.deepEqual(recipe.rendered.map(group => result.descriptors.filter(descriptor => descriptor.group === group.group).length), expected[piece])
  }
})

test('Moment retains the two distinct rendered hum layers using the actual pinned first hum source', () => {
  const [first, second] = recipes.moment.rendered.slice(1)
  assert.equal(first.source, 'alex-hum-1')
  assert.equal(second.source, 'alex-hum-1')
  assert.notEqual(first.group, second.group)
  const groups = GENERATIVE_FM_PIECES.find(station => station.id === 'moment').sampleNameGroups
  const fixture = buildPriorityStageDescriptors(recipes.moment, { 'acoustic-guitar': { C3: 'g.wav' }, 'alex-hum-1': { C3: 'first.wav' }, 'alex-hum-2': { C3: 'second.wav' } }, groups, url => url, 11)
  const rendered = fixture.descriptors.filter(descriptor => /hum-/.test(descriptor.group) && descriptor.note === 'C3')
  assert.deepEqual(rendered.map(descriptor => descriptor.sources.C3), ['first.wav', 'first.wav'])
  assert.notEqual(rendered[0].seed, rendered[1].seed)
})
